// Proves wins in caro: "the side to move makes five within n of its own moves, whatever the other side does".
import { ALL, CELLS, Caro, WIN, WINFOUR, cellAt, cellName } from '../../src/lib/caro.ts'

const rnd = (() => { let s = 0x6d2b79f5; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s >>> 0 } })()
const Z = Array.from({ length: 2 }, () => Uint32Array.from({ length: 1300 }, rnd))
export class TooHard extends Error {}

export class Solver {
  constructor(fen, budget = 400_000) {
    this.g = new Caro(fen).grid; this.budget = budget; this.nodes = 0; this.lo = 0; this.hi = 0
    /** For each position: the longest win ruled out, and the shortest one proven. */
    this.known = new Map(); this.killer = []
    for (const c of ALL) if (this.g.at[c]) this.flip(c, this.g.at[c] - 1)
  }
  flip(c, s) { this.lo = (this.lo ^ Z[0][c + 625 * s]) >>> 0; this.hi = (this.hi ^ Z[1][c + 625 * s]) >>> 0 }
  put(c) { this.flip(c, this.g.side); this.g.put(c) }
  take(c) { this.g.take(c); this.flip(c, this.g.side) }
  play(name) { this.put(cellAt(name)) }
  /** Can the side to move win within n moves? */
  can(n) {
    const { g } = this, me = g.side, them = 1 - me
    if (n < 1) return false
    if (g.count[me][WIN]) return true
    const pressed = g.count[them][WIN] > 0
    if (n === 1) return false
    if (!pressed && g.count[me][WINFOUR]) return true
    if (n === 2 && !pressed) return false
    if (++this.nodes > this.budget) throw new TooHard()
    const key = (this.hi & 0xfffff) * 4294967296 * 2 + this.lo * 2 + me, k = this.known.get(key)
    if (k) { if (k.no >= n) return false; if (k.yes <= n) return true }
    const list = pressed ? g.parries() : this.tries(me)
    let won = false
    for (const c of list) if (this.wins(c, n)) { won = true; break }
    const now = this.known.get(key) ?? { no: 0, yes: 99 }
    if (won) now.yes = Math.min(now.yes, n); else now.no = Math.max(now.no, n)
    this.known.set(key, now)
    return won
  }
  /** Any move that could matter to either side, best-looking first. */
  tries(me) {
    const { g } = this, them = 1 - me, list = []
    for (const c of ALL) if (g.at[c] === 0 && g.worth[0][c] + g.worth[1][c] > 0) list.push(c)
    return list.sort((a, b) => g.worth[me][b] - g.worth[me][a] || g.worth[them][b] - g.worth[them][a])
  }
  /** Does playing c win within n moves, c included? */
  wins(c, n) {
    const { g } = this, me = g.side, them = 1 - me
    if (g.kind[me][c] === WIN) return true
    if (n < 2) return false
    this.put(c)
    try {
      // The other side makes five first.
      if (g.count[them][WIN]) return false
      if (g.count[me][WIN]) {
        for (const r of g.parries()) { this.put(r); const ok = this.can(n - 1); this.take(r); if (!ok) return false }
        return true
      }
      if (n < 3) return false
      // Unless it threatens something the other side can play anywhere.
      g.side = me; const threat = this.can(n - 1); g.side = them
      if (!threat) return false
      const all = []
      for (const r of ALL) if (g.at[r] === 0) all.push(r)
      const kill = this.killer[n], w = (r) => (r === kill ? 1e6 : 0) + g.worth[0][r] + g.worth[1][r]
      all.sort((a, b) => w(b) - w(a))
      for (const r of all) { this.put(r); const ok = this.can(n - 1); this.take(r); if (!ok) { this.killer[n] = r; return false } }
      return all.length > 0
    } finally { this.take(c) }
  }
  /** Fewest moves to win, up to max; 0 when there is no such win. */
  within(max) { for (let n = 1; n <= max; n++) if (this.can(n)) return n; return 0 }
  /** Every move that wins within n. */
  winners(n, stop = 99) {
    const { g } = this, out = [], me = g.side
    const list = g.count[me][WIN] ? g.spots(me, WIN) : g.count[1 - me][WIN] ? g.parries() : this.tries(me)
    for (const c of list) if (this.wins(c, n)) { out.push(cellName(c)); if (out.length >= stop) break }
    return out
  }
  get full() { return this.g.stones === CELLS }
}
