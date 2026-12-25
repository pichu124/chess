import type { Line } from './engine.ts'
import { QUANS, Yard, moveOf, replayQuan } from './quan.ts'

/** A machine for Ô ăn quan: it plays every sowing out in its head, several moves deep. */
export interface QuanLimits {
  depth: number; nodes: number
  /** How many moves to report, best first. */
  top?: number
}
export interface QuanThought { best: string; lines: Line[]; nodes: number }

/** Scores above this are won at the end of the game, whatever the other side does. Below it one small stone counts 10. */
export const WON = 100_000
const STONE = 10
/** One stone of the lead in the machine's judgement, as the app's winning-chance curve wants it. Fitted by scripts/quan/curve.mjs. */
export const SCALE = 30

const SIZE = 1 << 17, MASK = SIZE - 1
const ttKey = new Int32Array(SIZE), ttMove = new Int8Array(SIZE), ttInfo = new Int16Array(SIZE), ttScore = new Int32Array(SIZE)
let lo = 0, hi = 0
function hash(y: Yard) {
  let a = 0x9e3779b9 ^ (y.side | (y.big[0] ? 2 : 0) | (y.big[1] ? 4 : 0) | ((y.score[0] + 200) << 4)), b = 0x7f4a7c15 ^ (y.score[1] + 200)
  for (let c = 0; c < 12; c++) { a = Math.imul(a ^ y.n[c]!, 0x85ebca6b); a ^= a >>> 13; b = Math.imul(b + y.n[c]! + c, 0xc2b2ae35); b ^= b >>> 15 }
  lo = (a ^ (b >>> 7)) & MASK; hi = (b ^ Math.imul(a, 0x27d4eb2f)) | 0
}
/** The board alone, as the repetition rule sees it. */
const boardOf = (y: Yard) => `${y.n}${y.big}${y.side}`

/** For the side to move: stones won, and a little for stones and choices on its own side and for a quan that is ripe. */
function judge(y: Yard): number {
  const me = y.side * 6, you = 6 - me
  let s = (y.score[y.side] - y.score[1 - y.side as 0 | 1]) * STONE, mine = 0, theirs = 0
  for (let i = 0; i < 5; i++) { if (y.n[me + i]) mine++; if (y.n[you + i]) theirs++; s += y.n[me + i]! - y.n[you + i]! }
  return s + (mine - theirs) * 4 + 6
}
const final = (y: Yard, side: 0 | 1) => { const d = y.score[side] - y.score[1 - side as 0 | 1]; return d > 0 ? WON + d * STONE : d < 0 ? -WON + d * STONE : 0 }

class Search {
  nodes = 0
  out = false
  readonly pv: string[][] = Array.from({ length: 70 }, () => [])
  private readonly path = new Set<string>()
  private readonly limit: number
  private readonly before: Map<string, number>
  constructor(limit: number, before: Map<string, number>) { this.limit = limit; this.before = before }

  look(y: Yard, depth: number, alpha: number, beta: number, ply: number): number {
    this.pv[ply]!.length = 0
    if (y.over) return final(y, y.side)
    if (++this.nodes > this.limit) { this.out = true; return 0 }
    // Coming back to the same board ends the game sooner or later: count it as it would be then.
    const quiet = y.n[0]! + y.n[1]! + y.n[2]! + y.n[3]! + y.n[4]! + y.n[6]! + y.n[7]! + y.n[8]! + y.n[9]! + y.n[10]! < 14
    let board = ''
    if (quiet) {
      board = boardOf(y)
      if (this.path.has(board) || (this.before.get(board) ?? 0) > 1) { const z = y.copy(); z.sweep(); return final(z, y.side) }
    }
    if (depth <= 0 || ply > 60) return judge(y)
    hash(y)
    const slot = lo, key = hi
    let first = -1
    if (ttKey[slot] === key) {
      first = ttMove[slot]!
      const info = ttInfo[slot]!, s = ttScore[slot]!, kind = info & 3
      if ((info >> 2 >= depth || Math.abs(s) > WON) && ply && (kind === 0 || (kind === 1 && s >= beta) || (kind === 2 && s <= alpha))) return s
    }
    if (quiet) this.path.add(board)
    const start = alpha
    let best = -Infinity, bestMove = -1
    for (const m of this.order(y, first)) {
      const z = m.z
      const s = z.over ? final(z, y.side) : -this.look(z, depth - 1, -beta, -alpha, ply + 1)
      if (this.out) break
      if (s > best) {
        best = s; bestMove = m.id
        const line = this.pv[ply]!; line.length = 0; line.push(m.name, ...(z.over ? [] : this.pv[ply + 1]!))
      }
      if (s > alpha) alpha = s
      if (alpha >= beta) break
    }
    if (quiet) this.path.delete(board)
    if (this.out) return 0
    ttKey[slot] = key; ttMove[slot] = bestMove; ttScore[slot] = best; ttInfo[slot] = (depth << 2) | (best >= beta ? 1 : best <= start ? 2 : 0)
    return best
  }
  /** Every move played out, the one remembered first and then the ones that win most. */
  order(y: Yard, first: number) {
    const list = []
    for (const c of y.own()) for (const way of [1, -1] as const) {
      const z = y.copy(), id = c * 2 + (way === 1 ? 1 : 0)
      z.play(c, way)
      list.push({ id, z, name: moveOf(c, way), gain: id === first ? 1e6 : z.score[y.side] - y.score[y.side] - z.score[z.side] + y.score[z.side] })
    }
    return list.sort((a, b) => b.gain - a.gain)
  }
  run(y: Yard, limits: QuanLimits) {
    let found: { name: string; score: number; pv: string[]; depth: number }[] = [], list = this.order(y, -1)
    const want = Math.min(limits.top ?? 1, list.length)
    if (!quietless(y)) this.path.add(boardOf(y))
    for (let depth = 1; depth <= limits.depth; depth++) {
      const now: typeof found = []
      for (const m of list) {
        const low = now.length >= want ? now[want - 1]!.score : -Infinity
        const s = m.z.over ? final(m.z, y.side) : -this.look(m.z, depth - 1, -Infinity, -low, 1)
        if (this.out) break
        if (s <= low) continue
        now.push({ name: m.name, score: s, pv: [m.name, ...(m.z.over ? [] : this.pv[1]!)], depth })
        now.sort((a, b) => b.score - a.score)
        if (now.length > want) now.length = want
      }
      // A half-finished depth still counts when it began with the old best move and found something better.
      if (this.out) { if (!found.length) found = now; else if (now.length && now[0]!.name !== found[0]!.name && now.some((x) => x.name === found[0]!.name || x.score > found[0]!.score)) found = [...now, ...found.filter((x) => !now.some((z) => z.name === x.name))].slice(0, want); break }
      found = now
      list = [...now.map((x) => list.find((m) => m.name === x.name)!), ...list.filter((m) => !now.some((x) => x.name === m.name))]
      // Everything asked for has been followed to the end of the game.
      if (found.every((x) => Math.abs(x.score) > WON)) break
    }
    return found
  }
}
const quietless = (y: Yard) => y.n.reduce((s, n, c) => s + (QUANS.includes(c as 5) ? 0 : n), 0) >= 14

export function thinkQuan(moves: readonly string[], limits: QuanLimits, fen?: string): QuanThought {
  const pos = replayQuan(moves, fen)
  if (pos.isGameOver()) throw new Error('No moves')
  ttKey.fill(0)
  const search = new Search(limits.nodes, pos.visits()), found = search.run(pos.yard, limits)
  if (!found.length) { const y = search.order(pos.yard, -1)[0]!; found.push({ name: y.name, score: 0, pv: [y.name], depth: 0 }) }
  return {
    best: found[0]!.name, nodes: search.nodes,
    lines: found.map((l, i) => {
      const sure = Math.abs(l.score) > WON
      return { depth: l.depth, multipv: i + 1, pv: l.pv, cp: sure ? null : Math.round((l.score / STONE) * SCALE), mate: sure ? Math.max(1, Math.ceil(l.pv.length / 2)) * Math.sign(l.score) : null }
    }),
  }
}
