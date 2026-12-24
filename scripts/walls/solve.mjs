// Proves who wins a Vượt Tường position when few walls are left.
// A win is only claimed when every legal answer of the other side has been refuted, so a claim is
// always true; "not proven" can also mean that the budget or the depth ran out.
import { DOWN, FAR, Field, LEFT, RIGHT, UP, Walls, cellName, slotName } from '../../src/lib/walls.ts'

const STEP = [[UP, 9], [RIGHT, 1], [DOWN, -9], [LEFT, -1]]
let seed = 0x1b56c4e9
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0 }
const table = (n) => [Uint32Array.from({ length: n }, rnd), Uint32Array.from({ length: n }, rnd)]
const Z = { cell: table(162), wall: table(128), left: table(22), side: table(1) }
export const nameOf = (m) => (m < 100 ? cellName(m) : slotName(m % 100, m >= 200))
export class Budget extends Error {}

/** Both hands empty: the exact result for every placing of the two pawns, worked out backwards from the goals. */
function race(f) {
  const N = 81 * 81 * 2, plies = new Int16Array(N), left = new Int8Array(N), queue = new Int32Array(N)
  let head = 0, tail = 0
  const at = (w, b, side) => 2 * (81 * w + b) + side
  const save = [f.cell[0], f.cell[1]], out = []
  // plies: 0 unknown or drawn, +n the side to move wins in n, -n it loses in n (-1000 = already lost).
  for (let w = 0; w < 81; w++) for (let b = 0; b < 81; b++) {
    if (w === b || (w >= 72 && b < 9)) continue
    if (w >= 72 || b < 9) { const s = at(w, b, w >= 72 ? 1 : 0); plies[s] = -1000; queue[tail++] = s; continue }
    f.cell[0] = w; f.cell[1] = b
    left[at(w, b, 0)] = f.steps(0, out).length; left[at(w, b, 1)] = f.steps(1, out).length
  }
  while (head < tail) {
    const s = queue[head++], side = s & 1, b = (s >> 1) % 81, w = ((s >> 1) - b) / 81, me = 1 - side
    // `me` just moved to `to`; the other pawn stands on `o`. Where did `me` come from?
    const to = me ? b : w, o = me ? w : b, n = plies[s] === -1000 ? 0 : Math.abs(plies[s])
    const from = (a) => {
      if (a === o || (me ? a < 9 : a >= 72)) return
      const p = me ? at(w, a, me) : at(a, b, me)
      if (plies[p]) return
      if (plies[s] < 0) { plies[p] = n + 1; queue[tail++] = p }
      else if (--left[p] === 0) { plies[p] = -(n + 1); queue[tail++] = p }
    }
    let near = 0
    for (const [way, d] of STEP) { if (f.shut[to] & way) continue; if (to + d === o) near = 1; else from(to + d) }
    if (near) for (const [way, d] of STEP) {
      const a = o - d
      if (f.shut[o] & ({ [UP]: DOWN, [DOWN]: UP, [LEFT]: RIGHT, [RIGHT]: LEFT })[way] || a === to) continue
      if (!(f.shut[o] & way)) { if (o + d === to) from(a) } else from(a)
    }
  }
  f.cell[0] = save[0]; f.cell[1] = save[1]
  return plies
}

export class Solver {
  nodes = 0
  limit = Infinity
  constructor(fen) {
    const f = (this.f = new Walls(fen).field)
    this.known = [new Map(), new Map()]; this.races = new Map()
    this.dist = Array.from({ length: 80 }, () => [new Uint8Array(81), new Uint8Array(81)])
    this.reach = new Uint8Array(81); this.good = new Int32Array(300)
    this.lo = this.hi = this.wlo = this.whi = 0
    for (const s of [0, 1]) { this.flip('cell', 81 * s + f.cell[s]); this.flip('left', 11 * s + f.left[s]) }
    for (let s = 0; s < 64; s++) { if (f.flat[s]) this.flip('wall', s); if (f.tall[s]) this.flip('wall', 64 + s) }
    if (f.side) this.flip('side', 0)
  }
  flip(kind, n) {
    this.lo = (this.lo ^ Z[kind][0][n]) >>> 0; this.hi = (this.hi ^ Z[kind][1][n]) >>> 0
    if (kind === 'wall') { this.wlo = (this.wlo ^ Z.wall[0][n]) >>> 0; this.whi = (this.whi ^ Z.wall[1][n]) >>> 0 }
  }
  play(m) {
    const f = this.f, me = f.side, from = f.cell[me]
    if (m < 100) { this.flip('cell', 81 * me + from); f.cell[me] = m; this.flip('cell', 81 * me + m) }
    else { const slot = m % 100, tall = m >= 200; f.toggle(slot, tall); this.flip('wall', slot + (tall ? 64 : 0)); this.flip('left', 11 * me + f.left[me]); f.left[me]--; this.flip('left', 11 * me + f.left[me]) }
    f.side = 1 - me; this.flip('side', 0)
    return from
  }
  undo(m, from) {
    const f = this.f, me = 1 - f.side
    f.side = me; this.flip('side', 0)
    if (m < 100) { this.flip('cell', 81 * me + m); f.cell[me] = from; this.flip('cell', 81 * me + from) }
    else { const slot = m % 100, tall = m >= 200; f.toggle(slot, tall); this.flip('wall', slot + (tall ? 64 : 0)); this.flip('left', 11 * me + f.left[me]); f.left[me]++; this.flip('left', 11 * me + f.left[me]) }
  }
  key() { return this.lo + (this.hi & 0x1fffff) * 2 ** 32 }

  /** Exact plies to the end with no walls in hand: +n for the side to move, -n against it, 0 for a draw. */
  race() {
    const f = this.f, k = this.wlo + (this.whi & 0x1fffff) * 2 ** 32
    let r = this.races.get(k)
    // A table costs as much time as a few hundred positions.
    if (!r) { this.nodes += 300; if (this.races.size > 3000) this.races.clear(); this.races.set(k, (r = race(f))) }
    return r[2 * (81 * f.cell[0] + f.cell[1]) + f.side]
  }

  /** `side` walks a shortest way that the other pawn can never reach in time: the race needs no table. */
  clear(side, maps) {
    const f = this.f, other = 1 - side, map = maps[side], reach = this.reach
    const first = f.side === side ? 0 : 1, n = map[f.cell[side]]
    if (maps[other][f.cell[other]] < n + first) return false
    reach.fill(FAR)
    const q = [f.cell[other]]; reach[q[0]] = 0
    for (let i = 0; i < q.length; i++) { const c = q[i]; for (const [way, d] of STEP) if (!(f.shut[c] & way) && reach[c + d] === FAR) { reach[c + d] = reach[c] + 1; q.push(c + d) } }
    let c = f.cell[side]
    for (let j = 0; ; j++) {
      if (reach[c] <= j + 1 + first) return false
      if (!map[c]) return true
      let next = -1
      for (const [way, d] of STEP) if (!(f.shut[c] & way) && map[c + d] === map[c] - 1 && (next < 0 || reach[c + d] > reach[next])) next = c + d
      c = next
    }
  }

  /** Walls worth trying for the side that wants to win: on the rival's shortest ways, on its own, or joined to others nearby. */
  walls(all, maps) {
    const f = this.f, out = []
    if (all) { for (let s = 0; s < 64; s++) { if (f.fits(s, false)) out.push(100 + s); if (f.fits(s, true)) out.push(200 + s) } return out }
    const use = new Uint8Array(128)
    for (const side of [0, 1]) {
      const map = maps[side], seen = new Uint8Array(81), q = [f.cell[side]]
      seen[q[0]] = 1
      for (let i = 0; i < q.length; i++) {
        const c = q[i], x = c % 9, y = (c - x) / 9
        for (const [way, d] of STEP) {
          if (f.shut[c] & way || map[c + d] !== map[c] - 1) continue
          if (!seen[c + d]) { seen[c + d] = 1; q.push(c + d) }
          const w = side === 1 - f.side ? 2 : 1, add = (sx, sy, tall) => { if (sx >= 0 && sx < 8 && sy >= 0 && sy < 8) use[sx + 8 * sy + 64 * tall] = Math.max(use[sx + 8 * sy + 64 * tall], w) }
          if (d === 9 || d === -9) { const r = d > 0 ? y : y - 1; add(x, r, 0); add(x - 1, r, 0); if (w === 1) { add(x, r, 1); add(x - 1, r, 1) } }
          else { const r = d > 0 ? x : x - 1; add(r, y, 1); add(r, y - 1, 1); if (w === 1) { add(r, y, 0); add(r, y - 1, 0) } }
        }
      }
    }
    for (const w of [2, 1]) for (let i = 0; i < 128; i++) if (use[i] === w && f.fits(i & 63, i > 63)) out.push((i > 63 ? 200 : 100) + (i & 63))
    return out
  }

  /** Can side `x` force its way home within `depth` plies? */
  prove(x, depth, ply = 0) {
    const f = this.f, y = 1 - x, me = f.side, maps = this.dist[ply]
    if (y ? f.cell[y] < 9 : f.cell[y] >= 72) return false
    if (x ? f.cell[x] < 9 : f.cell[x] >= 72) return true
    if (depth <= 0) return false
    if (++this.nodes > this.limit) throw new Budget()
    const k = this.key(), was = this.known[x].get(k)
    if (was) { if (depth >= was >> 8) return true; if (depth <= (was & 255)) return false }
    const learn = (won) => { const w = was ? was >> 8 : 255, l = was ? was & 255 : 0; if (this.known[x].size > 3e6) this.known[x].clear(); this.known[x].set(k, won ? (depth << 8) | l : (w << 8) | depth); return won }
    f.fill(0, maps[0]); f.fill(1, maps[1])
    const dx = maps[x][f.cell[x]], dy = maps[y][f.cell[y]], mine = me === x ? (depth + 1) >> 1 : depth >> 1
    if (dx > mine + 1) return false
    if (!f.left[0] && !f.left[1]) {
      if (this.clear(x, maps)) return dx <= mine
      if (this.clear(y, maps)) return false
      const r = this.race()
      return r !== 0 && (r > 0) === (me === x) && Math.abs(r) <= depth
    }
    const map = maps[me], steps = f.steps(me).sort((a, b) => map[a] - map[b])
    if (me === x) {
      if (dx <= 1 && steps.some((m) => map[m] === 0)) return true
      // About to lose at once: only a wall can help. Otherwise walk first, then try walls.
      const list = [...(dy > 1 ? steps : steps.filter((m) => map[m] < dx)), ...(f.left[x] ? this.walls(false, maps) : [])]
      const wallFirst = dx > dy
      if (wallFirst) list.sort((a, b) => (a < 100) - (b < 100))
      for (const m of list) {
        if (m >= 100) { f.toggle(m % 100, m >= 200); const bad = f.fill(y, this.reach)[f.cell[y]] === FAR || f.fill(x, this.reach)[f.cell[x]] === FAR; f.toggle(m % 100, m >= 200); if (bad) continue }
        const from = this.play(m), won = this.prove(x, depth - 1, ply + 1)
        this.undo(m, from)
        if (won) return learn(true)
      }
      return learn(false)
    }
    // The defender: every legal move, the ones that refuted something before first.
    let list = steps
    if (f.left[y]) {
      const near = new Set(this.walls(false, maps)), good = this.good
      list = [...steps, ...this.walls(true, maps).map((m) => [near.has(m) ? 1e6 + good[m] : good[m], m]).sort((a, b) => b[0] - a[0]).map((p) => p[1])]
    }
    for (const m of list) {
      if (m >= 100) { f.toggle(m % 100, m >= 200); const bad = f.fill(y, this.reach)[f.cell[y]] === FAR || f.fill(x, this.reach)[f.cell[x]] === FAR; f.toggle(m % 100, m >= 200); if (bad) continue }
      const from = this.play(m), won = this.prove(x, depth - 1, ply + 1)
      this.undo(m, from)
      if (!won) { if (m >= 100) this.good[m] += depth; return learn(false) }
    }
    return learn(true)
  }

  /** Plies within which `x` surely wins, trying deeper step by step; 0 when not proven. */
  within(x, max = 40, limit = 200_000) {
    this.nodes = 0; this.limit = limit
    const cells = [...this.f.cell], keep = [this.lo, this.hi, this.wlo, this.whi], left = [...this.f.left], side = this.f.side, shut = this.f.shut.slice(), flat = this.f.flat.slice(), tall = this.f.tall.slice()
    try {
      for (let d = this.f.side === x ? 1 : 2; d <= max; d += 2) if (this.prove(x, d)) return d
    } catch (e) {
      if (!(e instanceof Budget)) throw e
      // Stopped half way down: put the position back as it was.
      this.f.cell.set(cells); this.f.left.set(left); this.f.side = side; this.f.shut.set(shut); this.f.flat.set(flat); this.f.tall.set(tall)
      ;[this.lo, this.hi, this.wlo, this.whi] = keep
    }
    return 0
  }
}
