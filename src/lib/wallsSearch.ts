import type { Line } from './engine.ts'
import { FAR, type Field, RIGHT, UP, DOWN, LEFT, cellName, replayWalls, slotName } from './walls.ts'

/** A move as a number: a cell to step to, or 100 + slot (lying wall), or 200 + slot (standing wall). */
type M = number
const nameOf = (m: M) => (m < 100 ? cellName(m) : slotName(m % 100, m >= 200))
const WON = 9000
const MAX_PLY = 40

/** What walls in hand are worth, in hundredths of a step: the first few matter most. Found by self-play. */
const HAND = [0, 270, 480, 645, 780, 900, 1005, 1095, 1170, 1230, 1275]

const rnd = (() => { let s = 0x2545f491; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s >>> 0 } })()
const Z = { cell: [new Uint32Array(162), new Uint32Array(162)], wall: [new Uint32Array(128), new Uint32Array(128)], left: [new Uint32Array(22), new Uint32Array(22)], side: [rnd(), rnd()] }
for (const part of [Z.cell, Z.wall, Z.left]) for (const a of part) for (let i = 0; i < a.length; i++) a[i] = rnd()

const BITS = 17, SLOTS = 1 << BITS
const ttKey = new Uint32Array(SLOTS), ttMove = new Int16Array(SLOTS), ttScore = new Int16Array(SLOTS), ttInfo = new Uint8Array(SLOTS)

export interface Limits {
  /** Positions to look at. Counting them, not seconds, keeps strength equal on slow and fast devices. */
  nodes: number
  depth: number
  /** Score every sensible move, not just the best one. */
  all?: boolean
  /** Score this many of the best moves, and call a position lost only after a look at every legal move. */
  top?: number
}
export interface Thought { best: string; lines: Line[]; nodes: number }

class Search {
  nodes = 0
  private out = false
  private readonly f: Field
  /** Distance to the goal from every cell, for both sides, one pair per ply. */
  private readonly maps: Uint8Array[][] = Array.from({ length: MAX_PLY + 2 }, () => [new Uint8Array(81), new Uint8Array(81)])
  private readonly pv: M[][] = Array.from({ length: MAX_PLY + 2 }, () => [])
  private readonly good = new Int32Array(300)
  private lo = 0
  private hi = 0
  private limit: number
  private readonly past: Set<string>
  private readonly fen: () => string
  constructor(f: Field, limit: number, past: Set<string>, fen: () => string) {
    this.f = f; this.limit = limit; this.past = past; this.fen = fen
    f.fill(0, this.maps[0]![0]!); f.fill(1, this.maps[0]![1]!)
    for (const i of [0, 1]) {
      let h = Z.cell[i]![f.cell[0]!]! ^ Z.cell[i]![81 + f.cell[1]!]! ^ Z.left[i]![f.left[0]!]! ^ Z.left[i]![11 + f.left[1]!]! ^ (f.side ? Z.side[i]! : 0)
      for (let s = 0; s < 64; s++) { if (f.flat[s]) h ^= Z.wall[i]![s]!; if (f.tall[s]) h ^= Z.wall[i]![64 + s]! }
      if (i) this.hi = h >>> 0; else this.lo = h >>> 0
    }
  }
  private flip(kind: 'cell' | 'wall' | 'left', n: number) { this.lo = (this.lo ^ Z[kind][0]![n]!) >>> 0; this.hi = (this.hi ^ Z[kind][1]![n]!) >>> 0 }

  /** Plays a move and works out the next ply's distance maps. False when a wall would seal someone off. */
  private play(m: M, ply: number): boolean {
    const f = this.f, me = f.side, now = this.maps[ply]!, next = this.maps[ply + 1]!
    if (m < 100) {
      this.from[ply] = f.cell[me]!
      this.flip('cell', 81 * me + f.cell[me]!); this.flip('cell', 81 * me + m)
      f.cell[me] = m
      next[0]!.set(now[0]!); next[1]!.set(now[1]!)
    } else {
      const slot = m % 100, tall = m >= 200
      f.toggle(slot, tall)
      if (f.fill(0, next[0]!)[f.cell[0]!] === FAR || f.fill(1, next[1]!)[f.cell[1]!] === FAR) { f.toggle(slot, tall); return false }
      this.flip('left', 11 * me + f.left[me]!); f.left[me]!--; this.flip('left', 11 * me + f.left[me]!)
      this.flip('wall', (tall ? 64 : 0) + slot)
    }
    f.side = 1 - me
    this.lo = (this.lo ^ Z.side[0]!) >>> 0; this.hi = (this.hi ^ Z.side[1]!) >>> 0
    return true
  }
  private readonly from = new Int16Array(MAX_PLY + 2)
  private undo(m: M, ply: number) {
    const f = this.f, me = 1 - f.side
    f.side = me
    this.lo = (this.lo ^ Z.side[0]!) >>> 0; this.hi = (this.hi ^ Z.side[1]!) >>> 0
    if (m < 100) { this.flip('cell', 81 * me + m); f.cell[me] = this.from[ply]!; this.flip('cell', 81 * me + f.cell[me]!); return }
    const slot = m % 100, tall = m >= 200
    this.flip('wall', (tall ? 64 : 0) + slot)
    this.flip('left', 11 * me + f.left[me]!); f.left[me]!++; this.flip('left', 11 * me + f.left[me]!)
    f.toggle(slot, tall)
  }

  /** From the side to move, in hundredths of a step. */
  private value(ply: number): number {
    const f = this.f, me = f.side, map = this.maps[ply]!
    const mine = map[me]![f.cell[me]!]!, theirs = map[1 - me]![f.cell[1 - me]!]!
    const wm = f.left[me]!, wt = f.left[1 - me]!
    // With no walls left it is a plain race, once a jump can no longer change who is ahead.
    if (!wm && !wt && (Math.floor(f.cell[0]! / 9) > Math.floor(f.cell[1]! / 9) || Math.abs(mine - theirs) > 2)) return mine <= theirs ? WON - 200 - 2 * mine : -(WON - 200 - 2 * theirs)
    return 100 * (theirs - mine) + 50 + HAND[wm]! - HAND[wt]!
  }

  /** Steps, then walls that lengthen the other side's shortest ways or build on walls already near them. */
  moves(ply: number, wide = false): M[] {
    const f = this.f, me = f.side
    const out: M[] = f.steps(me)
    if (!f.left[me]) return out
    const map = this.maps[ply]![1 - me]!
    const seen = new Uint8Array(81), use = new Uint8Array(128)
    const queue = [f.cell[1 - me]!]
    seen[queue[0]!] = 1
    const add = (slot: number, tall: number) => { if (slot >= 0) use[slot + 64 * tall] = 1 }
    for (let i = 0; i < queue.length; i++) {
      const c = queue[i]!, x = c % 9, y = (c - x) / 9
      for (const [way, d] of [[UP, 9], [RIGHT, 1], [DOWN, -9], [LEFT, -1]] as const) {
        if (f.shut[c]! & way || map[c + d]! !== map[c]! - 1) continue
        if (!seen[c + d]) { seen[c + d] = 1; queue.push(c + d) }
        if (way === UP || way === DOWN) { const r = way === UP ? y : y - 1; if (x < 8) add(x + 8 * r, 0); if (x > 0) add(x - 1 + 8 * r, 0) }
        else { const q = way === RIGHT ? x : x - 1; if (y < 8) add(q + 8 * y, 1); if (y > 0) add(q + 8 * (y - 1), 1) }
      }
    }
    // Walls that carry on from another wall close to either pawn: how traps get built.
    for (let s = 0; s < 64; s++) {
      if (!wide && !f.flat[s] && !f.tall[s]) continue
      const x = s & 7, y = s >> 3
      const near = (c: number) => Math.abs((c % 9) - x - 0.5) + Math.abs(Math.floor(c / 9) - y - 0.5) <= 4
      if (!wide && !near(f.cell[0]!) && !near(f.cell[1]!)) continue
      if (wide) { add(s, 0); add(s, 1); continue }
      if (f.flat[s]) { if (x < 6) add(s + 2, 0); if (x > 1) add(s - 2, 0); if (x < 7) add(s + 1, 1); if (x > 0) add(s - 1, 1); if (y < 7) add(s + 8, 1); if (y > 0) add(s - 8, 1) }
      else { if (y < 6) add(s + 16, 1); if (y > 1) add(s - 16, 1); if (y < 7) add(s + 8, 0); if (y > 0) add(s - 8, 0); if (x < 7) add(s + 1, 0); if (x > 0) add(s - 1, 0) }
    }
    for (let i = 0; i < 128; i++) if (use[i] && f.fits(i & 63, i > 63)) out.push(i > 63 ? 200 + (i & 63) : 100 + i)
    return out
  }

  private order(list: M[], first: M, ply: number): M[] {
    const f = this.f, map = this.maps[ply]![f.side]!
    const key = (m: M) => (m === first ? -1e9 : m < 100 ? (map[m]! - map[f.cell[f.side]!]!) * 1e6 : -this.good[m]!)
    return list.map((m) => [key(m), m] as const).sort((a, b) => a[0] - b[0]).map((x) => x[1])
  }

  /** Negamax. Scores near WON mean a forced win, sooner being higher. */
  look(depth: number, alpha: number, beta: number, ply: number): number {
    const f = this.f
    this.pv[ply]!.length = 0
    if (++this.nodes > this.limit) { this.out = true; return 0 }
    const other = 1 - f.side
    if (this.maps[ply]![other]![f.cell[other]!] === 0) return -(WON - ply)
    // Going back to where the game has already been leads nowhere.
    if (ply && ply < 3 && this.past.has(this.fen())) return 0
    if (depth <= 0 || ply >= MAX_PLY) return this.value(ply)
    const slot = this.lo & (SLOTS - 1)
    let first = -1
    if (ttKey[slot] === this.hi) {
      first = ttMove[slot]!
      const info = ttInfo[slot]!, s = ttScore[slot]!
      if (ply && info >> 2 >= depth && Math.abs(s) < WON - 300) {
        const kind = info & 3
        if (kind === 0 || (kind === 1 && s >= beta) || (kind === 2 && s <= alpha)) return s
      }
    }
    let best = -Infinity, bestMove = -1, low = alpha
    for (const m of this.order(this.moves(ply), first, ply)) {
      if (!this.play(m, ply)) continue
      let s: number
      if (best === -Infinity) s = -this.look(depth - 1, -beta, -low, ply + 1)
      else {
        s = -this.look(depth - 1, -low - 1, -low, ply + 1)
        if (!this.out && s > low && s < beta) s = -this.look(depth - 1, -beta, -low, ply + 1)
      }
      this.undo(m, ply)
      if (this.out) return 0
      if (s > best) {
        best = s; bestMove = m
        const line = this.pv[ply]!; line.length = 0; line.push(m, ...this.pv[ply + 1]!)
      }
      if (s > low) low = s
      if (low >= beta) { if (m >= 100) this.good[m]! += depth * depth; break }
    }
    if (bestMove >= 0) { ttKey[slot] = this.hi; ttMove[slot] = bestMove; ttScore[slot] = best; ttInfo[slot] = (Math.min(depth, 60) << 2) | (best >= beta ? 1 : best <= alpha ? 2 : 0) }
    return best
  }

  run(limits: Limits): { lines: { m: M; score: number; pv: M[]; depth: number }[] } {
    let found: { m: M; score: number; pv: M[]; depth: number }[] = []
    let list = this.order(this.moves(0, limits.all), -1, 0)
    const want = limits.top ?? 1
    let every = limits.all || !limits.top, lost: typeof found | null = null, lostAt = 0
    for (let depth = 1; depth <= limits.depth; depth++) {
      const now: typeof found = []
      let low = -Infinity
      for (const m of list) {
        if (!this.play(m, 0)) continue
        let s: number
        if (limits.all || low === -Infinity) s = -this.look(depth - 1, -20_000, 20_000, 1)
        else {
          s = -this.look(depth - 1, -low - 1, -low, 1)
          if (!this.out && s > low) s = -this.look(depth - 1, -20_000, -low, 1)
        }
        this.undo(m, 0)
        if (this.out) break
        if (limits.all || s > low) now.push({ m, score: s, pv: [m, ...this.pv[1]!], depth })
        if (limits.all || s <= low) continue
        now.sort((a, b) => b.score - a.score)
        if (now.length > want) now.length = want
        // A move has to beat the last one on the list to join it.
        if (now.length === want) low = now[want - 1]!.score
      }
      now.sort((a, b) => b.score - a.score)
      // A half-finished depth still counts when it began with the old best move and found something better.
      if (this.out) { if (!limits.all && now.length && now[0]!.m !== found[0]?.m) found = [...now, ...found.filter((x) => x.score <= now.at(-1)!.score && !now.some((y) => y.m === x.m))].slice(0, want); break }
      found = now
      list = [...now.map((x) => x.m), ...list.filter((m) => !now.some((x) => x.m === m))]
      if (!every && found[0]!.score < 300 - WON) {
        // Lost, as far as the likely moves go. An unlikely wall may still save the day: start over with all of them.
        every = true; lost = found; lostAt = depth
        list = [...list, ...this.moves(0, true).filter((m) => !list.includes(m))]
        this.limit += limits.nodes; depth = 0
        continue
      }
      if (Math.abs(found[0]!.score) > WON - 100) break
    }
    // No win among them, and not all could be followed as far: the first answer stands.
    return { lines: lost && found[0]!.depth < lostAt && found[0]!.score < WON - 300 ? lost : found }
  }
}

/** The winner's own moves to the goal, or null while the game is open. */
function movesLeft(score: number, line: number): number | null {
  const s = Math.abs(score), mine = score > 0 ? Math.ceil(line / 2) : Math.floor(line / 2)
  if (s <= WON - 300) return null
  // Either the line ends in the goal, or it ends in a race whose steps the score holds.
  return Math.max(1, s > WON - 150 ? Math.ceil((WON - s) / 2) : mine + Math.round((WON - 200 - s) / 2))
}

/** Finds the best move after `moves` from `fen`. */
export function think(moves: readonly string[], limits: Limits, fen?: string): Thought {
  const pos = replayWalls(moves, fen)
  const past = new Set<string>()
  const earlier = replayWalls([], fen)
  past.add(earlier.fen())
  for (const m of moves) { earlier.move(m); past.add(earlier.fen()) }
  ttKey.fill(0)
  const search = new Search(pos.field, limits.nodes, past, () => pos.fen())
  const { lines } = search.run(limits)
  if (!lines.length) throw new Error('No moves')
  return {
    best: nameOf(lines[0]!.m), nodes: search.nodes,
    lines: lines.map((l, i) => {
      const left = movesLeft(l.score, l.pv.length)
      return { depth: l.depth, multipv: i + 1, pv: l.pv.map(nameOf), cp: left ? null : l.score, mate: left && left * Math.sign(l.score) }
    }),
  }
}
