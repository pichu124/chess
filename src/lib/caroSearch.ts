import type { Line } from './engine.ts'
import { ALL, CELLS, FOUR, type Grid, ONEFOUR, SHUT3, WIN, WINFOUR, cellAt, cellName, replayCaro } from './caro.ts'

const WON = 30_000, MAX_PLY = 60
const LINES = [1, 25, 26, 24]

const rnd = (() => { let s = 0x1f123bb5; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s >>> 0 } })()
const Z = [0, 1].map(() => Uint32Array.from({ length: 625 * 2 }, rnd))
const BITS = 17, SLOTS = 1 << BITS
const ttKey = new Uint32Array(SLOTS), ttMove = new Int16Array(SLOTS), ttScore = new Int16Array(SLOTS), ttInfo = new Uint8Array(SLOTS)
/** Positions where a run of fours is known to lead nowhere. */
const noRun = new Uint32Array(1 << 15)

export interface CaroLimits {
  /** Positions to look at. Counting them, not seconds, keeps strength equal on slow and fast devices. */
  nodes: number
  depth: number
  /** Score this many of the best moves. */
  top?: number
  /** Leave out the hunt for long runs of fours. */
  plain?: boolean
}
export interface CaroThought { best: string; lines: Line[]; nodes: number }

/** Leading by one good shape is worth about this much of the raw total. Fitted by scripts/caro/curve.mjs. */
export const SCALE = 2.2

class Search {
  nodes = 0
  private out = false
  private lo = 0
  private hi = 0
  private readonly pv: number[][] = Array.from({ length: MAX_PLY + 2 }, () => [])
  private readonly good = [new Int32Array(625), new Int32Array(625)]
  readonly g: Grid
  private readonly limit: number
  private readonly plain: boolean
  constructor(g: Grid, limits: CaroLimits) {
    this.g = g; this.limit = limits.nodes; this.plain = !!limits.plain
    for (const c of ALL) if (g.at[c]) this.flip(c, g.at[c]! - 1)
  }
  private flip(c: number, s: number) { this.lo = (this.lo ^ Z[0]![c + 625 * s]!) >>> 0; this.hi = (this.hi ^ Z[1]![c + 625 * s]!) >>> 0 }
  put(c: number) { this.flip(c, this.g.side); this.g.put(c) }
  take(c: number) { this.g.take(c); this.flip(c, this.g.side) }

  private value() { const { total, side } = this.g; return Math.round((total[side]! * 1.15 - total[1 - side]!) / SCALE) }

  /** Wins by an unbroken run of fours, each of which has to be answered. Returns the line, or null. */
  run(depth: number, budget: { n: number }): number[] | null {
    const { g } = this, me = g.side as 0 | 1, them = 1 - me as 0 | 1
    if (g.count[me][WIN]) return [g.spots(me, WIN)[0]!]
    const pressed = g.count[them][WIN] > 0
    if (!pressed && g.count[me][WINFOUR]) return [g.spots(me, WINFOUR)[0]!]
    this.nodes++
    if (depth <= 0 || --budget.n < 0) return null
    const slot = this.lo & 32767, sign = (this.hi ^ (me ? 0x9e3779b9 : 0)) >>> 0
    if (noRun[slot] === sign) return null
    let list = g.spots(me, ONEFOUR)
    if (pressed) { const must = g.parries(); list = list.filter((c) => must.includes(c)) }
    list.sort((a, b) => g.worth[me][b]! - g.worth[me][a]!)
    for (const c of list) {
      this.put(c)
      let line: number[] | null = null
      for (const r of g.parries()) {
        this.put(r)
        const more = this.run(depth - 1, budget)
        this.take(r)
        if (!more) { line = null; break }
        if (!line || more.length + 2 > line.length) line = [c, r, ...more]
      }
      this.take(c)
      if (line) return line
      if (budget.n < 0) return null
    }
    noRun[slot] = sign
    return null
  }

  /** Cells worth a look, best first. */
  private moves(width: number, first: number): number[] {
    const { g } = this, me = g.side as 0 | 1, them = 1 - me as 0 | 1
    if (g.count[them][WIN]) return g.parries()
    if (!g.stones) return [cellAt('h8')]
    const mine = g.worth[me], theirs = g.worth[them], hist = this.good[me]!
    let list: number[]
    if (g.count[them][WINFOUR]) {
      // About to face an open four: fours of my own, or something in its way.
      const use = new Set(g.spots(me, ONEFOUR))
      for (const c of g.spots(them, WINFOUR)) {
        use.add(c)
        for (let w = 0; w < 4; w++) if (g.line(them, c, w) >= FOUR) for (let d = -5; d <= 5; d++) { const q = c + d * LINES[w]!; if (d && g.at[q] === 0 && (g.line(them, q, w) >= SHUT3 || Math.abs(d) < 5)) use.add(q) }
      }
      list = [...use]
      width = Math.max(width, 14)
    } else {
      list = []
      for (let i = 0; i < CELLS; i++) { const c = ALL[i]!; if (g.at[c] === 0 && mine[c]! + theirs[c]! > 0 && this.near(c)) list.push(c) }
    }
    // Late in the game no cell may lead anywhere any more, yet somebody has to move.
    if (!list.length) return ALL.filter((c) => g.at[c] === 0).slice(0, width)
    const key = (c: number) => (c === first ? 1e9 : mine[c]! * 1.2 + theirs[c]! + Math.min(40, hist[c]! / 16))
    const keyed = list.map((c) => [key(c), c] as const).sort((a, b) => b[0] - a[0])
    if (keyed.length > width) keyed.length = width
    return keyed.map((x) => x[1])
  }
  /** Within two cells of a stone. */
  private near(c: number) { const { at } = this.g; for (const w of LINES) for (let d = -2; d <= 2; d++) { const v = at[c + d * w]!; if (v === 1 || v === 2) return true } return false }

  look(depth: number, alpha: number, beta: number, ply: number): number {
    const { g } = this, me = g.side as 0 | 1, them = 1 - me as 0 | 1
    const line = this.pv[ply]!
    line.length = 0
    if (++this.nodes > this.limit) { this.out = true; return 0 }
    if (g.stones === CELLS) return 0
    if (g.count[me][WIN]) { line.push(g.spots(me, WIN)[0]!); return WON - ply - 1 }
    const pressed = g.count[them][WIN] > 0
    if (!pressed && g.count[me][WINFOUR]) { line.push(g.spots(me, WINFOUR)[0]!); return WON - ply - 3 }
    if (ply >= MAX_PLY) return this.value()
    if (depth <= 0 && !pressed) {
      if (!this.plain && g.count[me][ONEFOUR] + g.count[me][ONEFOUR + 2] > 1) {
        const run = this.run(6, { n: 24 })
        if (run) { line.push(...run); return WON - ply - run.length - 2 }
      }
      return this.value()
    }
    const slot = this.lo & (SLOTS - 1), sign = (this.hi ^ (me ? 0x9e3779b9 : 0)) >>> 0
    let first = -1
    if (ttKey[slot] === sign) {
      first = ttMove[slot]!
      const info = ttInfo[slot]!, s = ttScore[slot]!
      if (ply && info >> 2 >= depth && Math.abs(s) < WON - 400) {
        const kind = info & 3
        if (kind === 0 || (kind === 1 && s >= beta) || (kind === 2 && s <= alpha)) return s
      }
    }
    const list = this.moves(ply < 2 ? 22 : 14, first)
    if (!list.length) { line.push(g.spots(them, WIN)[0]!); return -(WON - ply - 2) }
    // An answer that has to be given costs no depth.
    const next = pressed && list.length < 3 ? depth : depth - 1
    let best = -Infinity, bestMove = -1, low = alpha
    for (const c of list) {
      this.put(c)
      let s: number
      if (best === -Infinity) s = -this.look(next, -beta, -low, ply + 1)
      else {
        s = -this.look(next, -low - 1, -low, ply + 1)
        if (!this.out && s > low && s < beta) s = -this.look(next, -beta, -low, ply + 1)
      }
      this.take(c)
      if (this.out) return 0
      if (s > best) { best = s; bestMove = c; line.length = 0; line.push(c, ...this.pv[ply + 1]!) }
      if (s > low) low = s
      if (low >= beta) { this.good[me]![c]! += depth * depth; break }
    }
    ttKey[slot] = sign; ttMove[slot] = bestMove; ttScore[slot] = Math.max(-WON, Math.min(WON, best)); ttInfo[slot] = (Math.min(Math.max(depth, 0), 60) << 2) | (best >= beta ? 1 : best <= alpha ? 2 : 0)
    return best
  }

  search(limits: CaroLimits): { c: number; score: number; pv: number[]; depth: number }[] {
    type Found = { c: number; score: number; pv: number[]; depth: number }
    const { g } = this, me = g.side as 0 | 1, them = 1 - me as 0 | 1, want = limits.top ?? 1
    if (!this.plain) {
      const run = this.run(20, { n: 4000 })
      if (run && want === 1) return [{ c: run[0]!, score: WON - run.length - (g.count[me][WIN] ? 0 : 2), pv: run, depth: 1 }]
      if (run) this.sure = { c: run[0]!, score: WON - run.length - (g.count[me][WIN] ? 0 : 2), pv: run, depth: 1 }
    }
    let list = [...new Set([...g.spots(me, WIN), ...this.moves(want > 3 ? 40 : 26, -1)])]
    if (!list.length) list = g.spots(them, WIN)
    let found: Found[] = []
    for (let depth = 1; depth <= limits.depth; depth++) {
      const now: Found[] = []
      let low = -Infinity
      for (const c of list) {
        const wins = g.kind[me][c] === WIN
        let s: number
        this.pv[1]!.length = 0
        if (wins) s = WON - 1
        else {
          this.put(c)
          if (low === -Infinity) s = -this.look(depth - 1, -40_000, 40_000, 1)
          else {
            s = -this.look(depth - 1, -low - 1, -low, 1)
            if (!this.out && s > low) s = -this.look(depth - 1, -40_000, -low, 1)
          }
          this.take(c)
        }
        if (this.out) break
        if (s <= low) continue
        now.push({ c, score: s, pv: [c, ...this.pv[1]!], depth })
        now.sort((a, b) => b.score - a.score)
        if (now.length > want) now.length = want
        if (now.length === want) low = now[want - 1]!.score
      }
      if (this.out) {
        // Out of budget before finishing even the first look: what was seen, else the best-looking cell.
        if (!found.length) found = now.length ? now : [{ c: list[0]!, score: this.value(), pv: [list[0]!], depth: 1 }]
        // A half-finished depth still counts when it began with the old best move and found something better.
        else if (now.length && now[0]!.c !== found[0]!.c && now[0]!.score > -WON + 400) found = [...now, ...found.filter((x) => !now.some((y) => y.c === x.c))].sort((a, b) => b.score - a.score).slice(0, want)
        break
      }
      found = now
      list = [...now.map((x) => x.c), ...list.filter((c) => !now.some((x) => x.c === c))]
      if (Math.abs(found[0]!.score) > WON - 400 && (want === 1 || found.every((x) => Math.abs(x.score) > WON - 400))) break
    }
    const { sure } = this
    if (sure && (found[0]?.score ?? -Infinity) < sure.score) found = [sure, ...found.filter((x) => x.c !== sure.c)].slice(0, want)
    return found
  }
  private sure: { c: number; score: number; pv: number[]; depth: number } | null = null
}

/** Finds the best move after `moves` from `fen`. */
export function thinkCaro(moves: readonly string[], limits: CaroLimits, fen?: string): CaroThought {
  const { grid } = replayCaro(moves, fen)
  ttKey.fill(0); noRun.fill(0)
  const search = new Search(grid, limits), found = search.search(limits)
  if (!found.length) throw new Error('No moves')
  return {
    best: cellName(found[0]!.c), nodes: search.nodes,
    lines: found.map((l, i) => {
      const plies = WON - Math.abs(l.score), sure = plies < 400
      return { depth: l.depth, multipv: i + 1, pv: l.pv.map(cellName), cp: sure ? null : l.score, mate: sure ? Math.sign(l.score) * Math.max(1, l.score > 0 ? Math.ceil(plies / 2) : Math.floor(plies / 2)) : null }
    }),
  }
}

/** What every cell near the game is worth to someone who only looks at the board, both sides' plans together. */
export function glance(moves: readonly string[], fen?: string): { move: string; mine: number; theirs: number; urgent: number; foe: number }[] {
  const { grid: g } = replayCaro(moves, fen), me = g.side as 0 | 1, them = 1 - me as 0 | 1
  if (!g.stones) return [{ move: 'h8', mine: 1, theirs: 0, urgent: 0, foe: 0 }]
  const free = ALL.filter((c) => g.at[c] === 0), live = free.filter((c) => g.worth[me][c]! + g.worth[them][c]! > 0)
  return (live.length ? live : free).map((c) => ({ move: cellName(c), mine: g.worth[me][c]!, theirs: g.worth[them][c]!, urgent: g.kind[me][c]!, foe: g.kind[them][c]! }))
}
