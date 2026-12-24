import { FAR, cellName, slotName } from './walls.ts'
import { PASS, type Seat, type Yard, isGoal, replayFour } from './walls4.ts'

/** The machine for four. Everyone is taken to play for their own chance of winning, so the machine also sees
 *  that somebody else will stop the leader, and stops the leader itself when nobody after it can. */
export interface FourSetup {
  /** Moves looked ahead, everyone's counted. */
  depth: number
  /** Best-looking moves followed at each step. */
  width: number
  /** How much worse a move may look and still be played, as a share of winning chances. */
  slack: number
}
export const FOUR_LEVELS = [{ value: 1, label: 'Dễ' }, { value: 2, label: 'Vừa' }, { value: 3, label: 'Khó' }]
/** Looking further ahead hardly pays with four at the table: three others decide what comes next.
 *  So the levels differ mostly in how carefully they choose. Checked by scripts/walls/calibrate4.mjs. */
const SETUP: Record<number, FourSetup> = {
  1: { depth: 1, width: 1, slack: 0.12 },
  2: { depth: 1, width: 1, slack: 0.045 },
  3: { depth: 3, width: 8, slack: 0.004 },
}

/** A move as a number: a cell, 100 + slot (lying wall), 200 + slot (standing wall), -1 to pass. */
type M = number
const nameOf = (m: M) => (m < 0 ? PASS : m < 100 ? cellName(m) : slotName(m % 100, m >= 200))
/** Steps ahead that make a clear favourite. */
const SPREAD = 1.1

class Look {
  private maps = [0, 1, 2, 3].map(() => new Uint8Array(81))
  readonly y: Yard
  private readonly teams: boolean
  constructor(y: Yard, teams = false) { this.y = y; this.teams = teams }
  /** What counts for `s`: one's own chance, and in two against two the partner's as well. */
  private good(c: number[], s: number) { return this.teams ? c[s]! + c[(s + 2) % 4]! : c[s]! }

  /** Everyone's chance of winning, or null when someone has no way left. */
  chances(): number[] | null {
    const y = this.y, w = [0, 0, 0, 0]
    let sum = 0, wait = 0
    for (let i = 0; i < 4; i++) {
      const s = (y.side + i) % 4
      if (y.out[s]) continue
      const d = y.fill(s, this.maps[s]!)[y.cell[s]!]!
      if (d === FAR) return null
      // Turns until home, counting whose move it is. Walls in hand are left out: valuing them made it hoard them and lose.
      w[s] = Math.exp(-(d + wait * 0.25) / SPREAD); sum += w[s]!; wait++
    }
    // With a partner far ahead every move looks as good as won: a little for each step keeps both pawns coming home.
    return this.teams ? w.map((x, s) => (y.out[s] ? 0 : x / sum - 0.01 * this.maps[s]![y.cell[s]!]!)) : w.map((x) => x / sum)
  }
  /** Walls across the shortest ways of the others, and next to walls there. */
  private walls(): M[] {
    const y = this.y, me = y.side, use = new Set<M>()
    if (!y.left[me]) return []
    const add = (sx: number, sy: number, tall: boolean) => { if (sx >= 0 && sx < 8 && sy >= 0 && sy < 8 && y.grid.fits(sx + 8 * sy, tall)) use.add((tall ? 200 : 100) + sx + 8 * sy) }
    const map = new Uint8Array(81)
    for (let s = 0; s < 4; s++) {
      if (s === me || y.out[s]) continue
      y.fill(s, map)
      const seen = new Set([y.cell[s]!])
      for (const c of seen) {
        const cx = c % 9, cy = (c - cx) / 9
        for (const [way, d] of [[1, 9], [2, 1], [4, -9], [8, -1]] as const) {
          if (y.grid.shut[c]! & way || map[c + d]! !== map[c]! - 1) continue
          // Far along the way there will be time for a wall later.
          if (map[y.cell[s]!]! - map[c]! < 4) seen.add(c + d)
          if (way === 1 || way === 4) { const r = way === 1 ? cy : cy - 1; add(cx, r, false); add(cx - 1, r, false) }
          else { const q = way === 2 ? cx : cx - 1; add(q, cy, true); add(q, cy - 1, true) }
        }
      }
    }
    return [...use]
  }
  private play(m: M) {
    const y = this.y, me = y.side, from = y.cell[me]!
    if (m >= 100) { y.grid.toggle(m % 100, m >= 200); y.left[me]!-- } else if (m >= 0) y.cell[me] = m
    y.side = y.next()
    return () => { y.side = me; if (m >= 100) { y.grid.toggle(m % 100, m >= 200); y.left[me]!++ } else y.cell[me] = from }
  }
  /** Moves worth a look for the side to move, best first by their immediate look. */
  ranked(): { m: M; now: number[] }[] {
    const y = this.y, me = y.side, list: { m: M; now: number[] }[] = []
    const steps = y.steps(me)
    const home = steps.find((c) => isGoal(me, c))
    // Lost is clearly worse than hardly any chance, or the machine would now and then let the leader through.
    if (home !== undefined) return [{ m: home, now: [0, 1, 2, 3].map((s) => (s === me ? 1 : this.teams && s === (me + 2) % 4 ? 0 : -1)) }]
    for (const m of [...steps, ...this.walls()]) {
      const undo = this.play(m), now = this.chances()
      undo()
      if (now) list.push({ m, now })
    }
    if (!list.length) list.push(...this.anything())
    return list.sort((a, b) => this.good(b.now, me) - this.good(a.now, me))
  }
  private anything() {
    const y = this.y
    if (y.left[y.side]) for (let slot = 0; slot < 64; slot++) for (const m of [100 + slot, 200 + slot]) {
      if (!y.grid.fits(slot, m >= 200)) continue
      const undo = this.play(m), now = this.chances()
      undo()
      if (now) return [{ m, now }]
    }
    const undo = this.play(-1), now = this.chances()!
    undo()
    return [{ m: -1, now }]
  }
  /** Chances after everyone has played their own best for `depth` moves. */
  value(depth: number, width: number): number[] {
    const me = this.y.side
    let best: number[] | null = null
    for (const { m, now } of this.ranked().slice(0, width)) {
      let v = now
      if (depth > 1 && now[me] !== 1) { const undo = this.play(m); v = this.value(depth - 1, width); undo() }
      if (!best || this.good(v, me) > this.good(best, me)) best = v
    }
    return best!
  }
  best(setup: FourSetup, random: () => number): M {
    const me = this.y.side
    let all = this.ranked()
    if (this.teams) {
      // Even a careless machine does not wall in its own partner.
      const pal = (me + 2) % 4, way = () => (this.y.out[pal] ? 0 : this.y.fill(pal, this.maps[pal]!)[this.y.cell[pal]!]!), was = way()
      const kind = all.filter(({ m }) => { if (m < 100) return true; const undo = this.play(m), ok = way() <= was; undo(); return ok })
      if (kind.length) all = kind
    }
    let list = all.map(({ m, now }) => ({ m, v: this.good(now, me) }))
    if (list[0]!.v === 1 || list.length === 1) return list[0]!.m
    if (setup.depth > 1) {
      list = list.slice(0, setup.width * 2).map(({ m }) => { const undo = this.play(m), v = this.good(this.value(setup.depth - 1, setup.width), me); undo(); return { m, v } }).sort((a, b) => b.v - a.v)
    }
    // Nearly equal moves are chosen between by chance; far worse ones never.
    const weights = list.map((x) => Math.exp((x.v - list[0]!.v) / setup.slack))
    let r = random() * weights.reduce((a, b) => a + b, 0)
    for (let i = 0; i < list.length; i++) if ((r -= weights[i]!) <= 0) return list[i]!.m
    return list[0]!.m
  }
}

export function thinkFour(moves: readonly string[], first: Seat, level: number, random: () => number = Math.random, teams = false): string {
  const pos = replayFour(moves, first)
  return nameOf(new Look(pos.yard, teams).best(SETUP[level] ?? SETUP[2]!, random))
}
