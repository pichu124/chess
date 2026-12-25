// Proves results in Ô ăn quan by playing every line to the end of the game.
import { replayQuan } from '../../src/lib/quan.ts'

const board = (y) => String.fromCharCode(...y.n, (y.big[0] ? 1 : 0) | (y.big[1] ? 2 : 0) | (y.side << 2))
/** What has been proven, for every board met: the smallest lead a side needs there to reach its aim, and the largest
 *  that was not enough within some depth. A larger lead never hurts: the same play ends no later and no worse. */
const maps = () => [[new Map(), new Map()], [new Map(), new Map()]]
const sure = maps(), tried = maps()
/** Proves that a side reaches its aim against any play. A board that comes back counts against that side,
 *  so what is proven never leans on the repetition rule. What is not proven stays open. */
export class Solver {
  constructor(budget = 200_000) { this.budget = budget; this.nodes = 0; this.path = new Set() }
  /** Can `side` end the game at least `least` ahead (1: a win, 0: a win or a draw), within `depth` moves of both together? */
  reach(y, side, least, depth) {
    const lead = (z) => z.score[side] - z.score[1 - side], now = lead(y)
    if (y.over) return now >= least
    const b = board(y), yes = sure[least][side], no = tried[least][side]
    if (yes.get(b) <= now) return true
    if (depth <= 0 || ++this.nodes > this.budget || this.path.has(b)) return false
    const t = no.get(b)
    if (t && t[0] >= now && t[1] >= depth) return false
    this.path.add(b)
    const mine = y.side === side, next = []
    for (const c of y.own()) for (const w of [1, -1]) { const z = y.copy(); z.play(c, w); next.push(z) }
    next.sort((p, q) => (mine ? lead(q) - lead(p) : lead(p) - lead(q)))
    let ok = !mine
    for (const z of next) if (this.reach(z, side, least, depth - 1) === mine) { ok = mine; break }
    this.path.delete(b)
    if (ok) yes.set(b, Math.min(now, yes.get(b) ?? Infinity)); else if (this.nodes <= this.budget) no.set(b, [now, depth])
    return ok
  }
  /** Deeper and deeper, until proven or out of time. */
  prove(y, side, least, longest = 40) {
    for (let d = 2; d <= longest && this.nodes < this.budget; d += 2) if (this.reach(y, side, least, d)) return true
    return false
  }
}
/** Forgets what was proven, when it takes too much room. */
export function tidy(most = 1_500_000) { for (const m of [...sure, ...tried].flat()) if (m.size > most) m.clear() }
const sideOf = (c) => (c === 'w' ? 0 : 1)
/** The one winning move here, when after every other move the rival is proven not to lose; otherwise null.
 *  `likely` is tried first. */
export function onlyWin(fen, budget = 200_000, likely = '') {
  const pos = replayQuan([], fen), me = sideOf(pos.turn()), win = [], open = []
  const list = pos.moves().sort((a, b) => Number(b === likely) - Number(a === likely)).map((m) => [m, replayQuan([m], fen).yard])
  // Quick answers first, so that a position with two wins is given up early.
  for (const spend of [budget / 20, budget]) {
    for (const x of spend === budget ? open.splice(0) : list) {
      if (new Solver(spend).prove(x[1], me, 1)) { if (win.push(x[0]) > 1) return null } else if (!new Solver(spend).prove(x[1], 1 - me, 0)) { if (spend === budget) return null; open.push(x) }
    }
  }
  return win[0] ?? null
}
