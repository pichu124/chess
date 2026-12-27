import type { Line } from './engine.ts'
import { PASS, type Side, can, cellName, cellsFor, replayFlip, turned } from './flip.ts'

/** A machine for Cờ lật: it looks a few moves ahead, and plays the end out exactly. */
export interface FlipLimits {
  depth: number; nodes: number
  /** With no more empty cells than this, the rest of the game is played out in full. */
  solve: number
  /** How many moves to report, best first. */
  top?: number
}
export interface FlipThought { best: string; lines: Line[]; nodes: number }

/** Scores above this are proven wins, with the lead in discs on top. */
export const WON = 100_000
/** The machine's points as the app's winning-chance curve wants them. Fitted by scripts/flip/curve.mjs. */
export const SCALE = 1.6

const SIZE = 1 << 17, MASK = SIZE - 1
const ttKey = new Int32Array(SIZE), ttMove = new Int8Array(SIZE), ttInfo = new Int16Array(SIZE), ttScore = new Int32Array(SIZE)
const Z = new Int32Array(256)
{ let s = 0x2545f491; for (let i = 0; i < 256; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; Z[i] = s } }
const SIDE_LO = 0x5bd1e995, SIDE_HI = 0x1b873593 | 0
const lo = (c: number, side: Side) => Z[c + (side === 1 ? 0 : 64)]!, hi = (c: number, side: Side) => Z[128 + c + (side === 1 ? 0 : 64)]!

/** What a cell is worth to hold in the middle of the game, one quarter of the board. */
const Q = [100, -22, 10, 5, -22, -45, -3, -3, 10, -3, 2, 1, 5, -3, 1, 1]
const WORTH = Int8Array.from({ length: 64 }, (_, c) => { const x = c & 7, y = c >> 3; return Q[(x < 4 ? x : 7 - x) + (y < 4 ? y : 7 - y) * 4]! })
/** Cells to try first. */
const ORDER = Array.from({ length: 64 }, (_, c) => c).sort((a, b) => WORTH[b]! - WORTH[a]!)
const CORNERS = [[0, 1, 8, 9], [7, 6, 15, 14], [56, 57, 48, 49], [63, 62, 55, 54]] as const
const NEAR = Array.from({ length: 64 }, (_, c) => { const x = c & 7, y = c >> 3, out: number[] = []; for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) if ((dx || dy) && x + dx >= 0 && x + dx < 8 && y + dy >= 0 && y + dy < 8) out.push(c + dx + dy * 8); return out })

function judge(b: Int8Array, side: Side): number {
  let place = 0, mine = 0, theirs = 0, open = 0
  for (let c = 0; c < 64; c++) {
    const v = b[c]!
    if (v) {
      place += v * side * WORTH[c]!
      // A disc beside an empty cell gives the other side something to turn over.
      for (const n of NEAR[c]!) if (!b[n]) { open -= v * side; break }
    } else { if (can(b, c, side)) mine++; if (can(b, c, -side as Side)) theirs++ }
  }
  // Next to a corner already taken there is nothing left to fear.
  for (const [k, ...by] of CORNERS) if (b[k]) for (const c of by) if (b[c]) place += side * (b[c] === b[k] ? b[c]! * (12 - WORTH[c]!) : -b[c]! * WORTH[c]!)
  return place + 9 * (mine - theirs) + 5 * open + (mine + theirs ? Math.round((60 * (mine - theirs)) / (mine + theirs + 2)) : 0)
}
const lead = (b: Int8Array, side: Side) => { let n = 0; for (let c = 0; c < 64; c++) n += b[c]!; return n * side }
/** What a finished game is worth. */
const final = (d: number) => (d > 0 ? WON + d : d < 0 ? -WON + d : 0)

export class Search {
  nodes = 0
  out = false
  limit: number
  readonly b: Int8Array
  private l = 0
  private h = 0
  readonly pv: number[][] = Array.from({ length: 80 }, () => [])
  constructor(b: Int8Array, side: Side, limit: number) {
    this.b = b; this.limit = limit
    for (let c = 0; c < 64; c++) if (b[c]) { this.l ^= lo(c, b[c] as Side); this.h ^= hi(c, b[c] as Side) }
    if (side < 0) { this.l ^= SIDE_LO; this.h ^= SIDE_HI }
  }
  play(c: number, side: Side, flips: readonly number[]) {
    const { b } = this, o = -side as Side
    if (c >= 0) { b[c] = side; this.l ^= lo(c, side); this.h ^= hi(c, side) }
    for (const f of flips) { b[f] = side; this.l ^= lo(f, side) ^ lo(f, o); this.h ^= hi(f, side) ^ hi(f, o) }
    this.l ^= SIDE_LO; this.h ^= SIDE_HI
  }
  back(c: number, side: Side, flips: readonly number[]) { this.play(c, side, flips); if (c >= 0) this.b[c] = 0; for (const f of flips) this.b[f] = -side }
  /** How far ahead `side` is in the end with best play, when `depth` is as large as the number of empty cells; a judgement otherwise. */
  look(side: Side, depth: number, empties: number, alpha: number, beta: number, ply: number, passed = false): number {
    const { b } = this, line = this.pv[ply]!
    line.length = 0
    if (++this.nodes > this.limit) { this.out = true; return 0 }
    if (!empties) return final(lead(b, side))
    if (depth <= 0) return judge(b, side)
    const whole = depth >= empties, slot = (this.l ^ (this.l >>> 17)) & MASK, key = this.h, level = whole ? 100 : depth
    let first = -1
    if (ttKey[slot] === key) {
      first = ttMove[slot]!
      const info = ttInfo[slot]!, s = ttScore[slot]!, kind = info & 3
      if (info >> 2 >= level && ply && (kind === 0 || (kind === 1 && s >= beta) || (kind === 2 && s <= alpha))) return s
    }
    const list: { c: number; flips: number[]; rank: number }[] = []
    for (let i = 0; i < 64; i++) {
      const c = ORDER[i]!
      if (b[c]) continue
      const flips = turned(b, c, side)
      if (!flips.length) continue
      let rank = c === first ? 1e6 : WORTH[c]!
      // Near the end, moves that leave the other side little choice are the quickest to settle.
      if (whole && empties > 5 && c !== first) { this.play(c, side, flips); rank -= cellsFor(b, -side as Side).length * 18; this.back(c, side, flips) }
      list.push({ c, flips, rank })
    }
    if (!list.length) {
      if (passed) return final(lead(b, side))
      this.play(-1, side, [])
      const s = -this.look(-side as Side, depth, empties, -beta, -alpha, ply + 1, true)
      this.back(-1, side, [])
      line.push(-1, ...this.pv[ply + 1]!)
      return s
    }
    list.sort((x, y) => y.rank - x.rank)
    const start = alpha
    let best = -Infinity, bestMove = -1
    for (const { c, flips } of list) {
      this.play(c, side, flips)
      const s = -this.look(-side as Side, depth - 1, empties - 1, -beta, -alpha, ply + 1)
      this.back(c, side, flips)
      if (this.out) return 0
      if (s > best) { best = s; bestMove = c; line.length = 0; line.push(c, ...this.pv[ply + 1]!) }
      if (s > alpha) alpha = s
      if (alpha >= beta) break
    }
    ttKey[slot] = key; ttMove[slot] = bestMove; ttScore[slot] = best; ttInfo[slot] = (level << 2) | (best >= beta ? 1 : best <= start ? 2 : 0)
    return best
  }
}
export const forget = () => { ttKey.fill(0); ttInfo.fill(0) }
const emptiesOf = (b: Int8Array) => b.reduce((n, v) => n + (v ? 0 : 1), 0)

/** 1 when `side`, to move, wins with best play, 0 for a draw, -1 for a loss; null when that takes too long to find out. */
export function settle(b: Int8Array, side: Side, budget: number): number | null {
  const s = new Search(Int8Array.from(b), side, budget), n = emptiesOf(b), v = s.look(side, n, n, -1, 1, 1)
  return s.out ? null : Math.sign(v) + 0
}

export function thinkFlip(moves: readonly string[], limits: FlipLimits, fen?: string): FlipThought {
  const pos = replayFlip(moves, fen)
  if (pos.isGameOver()) throw new Error('No moves')
  const side = pos.sideNow(), b = Int8Array.from(pos.b), empties = emptiesOf(b), search = new Search(b, side, limits.nodes)
  forget()
  let list = pos.mustPass() ? [{ c: -1, flips: [] as number[] }] : ORDER.filter((c) => can(b, c, side)).map((c) => ({ c, flips: turned(b, c, side) }))
  const want = Math.min(limits.top ?? 1, list.length)
  type Found = { c: number; score: number; pv: number[]; depth: number }
  let found: Found[] = []
  const run = (depth: number) => {
    const now: Found[] = []
    for (const { c, flips } of list) {
      const low = now.length >= want ? now[want - 1]!.score : -Infinity, left = empties - (c < 0 ? 0 : 1)
      search.play(c, side, flips)
      const s = -search.look(-side as Side, depth - (c < 0 ? 0 : 1), left, -Infinity, -low, 1, c < 0)
      search.back(c, side, flips)
      if (search.out) break
      if (s <= low) continue
      now.push({ c, score: s, pv: [c, ...search.pv[1]!], depth })
      now.sort((p, q) => q.score - p.score)
      if (now.length > want) now.length = want
    }
    if (search.out) {
      // A half-finished depth still counts when it began with the old best move and found something better.
      if (!found.length) found = now
      else if (now.length && now[0]!.c !== found[0]!.c && now.some((x) => x.c === found[0]!.c || x.score > found[0]!.score)) found = [...now, ...found.filter((x) => !now.some((z) => z.c === x.c))].slice(0, want)
      return
    }
    found = now
    list = [...now.map((x) => list.find((m) => m.c === x.c)!), ...list.filter((m) => !now.some((x) => x.c === m.c))]
  }
  for (let d = 1; d <= Math.min(limits.depth, empties) && !search.out; d++) run(d)
  if (empties <= limits.solve && limits.depth < empties) {
    // The machine sees the end from here, on a budget of its own.
    const guess = found
    search.out = false; search.limit = search.nodes + 1_500_000
    run(empties)
    if (search.out) found = guess
  }
  if (!found.length) found = [{ c: list[0]!.c, score: 0, pv: [list[0]!.c], depth: 0 }]
  const name = (c: number) => (c < 0 ? PASS : cellName(c))
  return {
    best: name(found[0]!.c), nodes: search.nodes,
    lines: found.map((l, i) => {
      const sure = Math.abs(l.score) > WON
      return { depth: l.depth, multipv: i + 1, pv: l.pv.map(name), cp: sure ? null : Math.round(l.score * SCALE), mate: sure ? Math.max(1, Math.ceil(l.pv.length / 2)) * Math.sign(l.score) : null }
    }),
  }
}
