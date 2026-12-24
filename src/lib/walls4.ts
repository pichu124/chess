import { FAR, Field, SIZE, type WallProblem, cellAt, cellName, isWall, slotAt, slotName } from './walls.ts'

/** Vượt Tường for four. Seats go clockwise from the bottom: 0 Xanh, 1 Tím, 2 Cam, 3 Hồng. */
export type Seat = 0 | 1 | 2 | 3
export const SEATS = [0, 1, 2, 3] as const
export const WALLS4_EACH = 5
const HOME = [4, 36, 76, 44]
const WAYS = [[1, 9], [2, 1], [4, -9], [8, -1]] as const
/** Said when someone is boxed in and has no wall left. */
export const PASS = 'pass'
export const leaves = (s: Seat) => `-${s}`

/** Row 9 for Xanh, column i for Tím, row 1 for Cam, column a for Hồng. */
export const isGoal = (s: number, c: number) => (s === 0 ? c >= 72 : s === 1 ? c % SIZE === 8 : s === 2 ? c < 9 : c % SIZE === 0)
const GOALS = SEATS.map((s) => Array.from({ length: 81 }, (_, c) => c).filter((c) => isGoal(s, c)))

export interface FourOutcome { winner: Seat | null; reason: 'goal' | 'last' | 'threefold' }

/** In two against two partners sit across, and a win is a win for both. */
export const partner = (s: number) => ((s + 2) % 4) as Seat
export const wonBy = (winner: Seat | null, s: Seat | null, teams = false) => winner !== null && s !== null && (winner === s || (teams && winner === partner(s)))

const QUEUE = new Uint8Array(81), SCRATCH = new Uint8Array(81)

/** The bare board the rules and the machine work on. */
export class Yard {
  readonly grid = new Field()
  cell = [...HOME]
  left = [WALLS4_EACH, WALLS4_EACH, WALLS4_EACH, WALLS4_EACH]
  out = [false, false, false, false]
  side = 0

  private taken(c: number) { for (let s = 0; s < 4; s++) if (!this.out[s] && this.cell[s] === c) return true; return false }
  /** Where the pawn of `s` may go: next door, over one neighbour, or beside a neighbour that cannot be jumped. */
  steps(s: number, to: number[] = []): number[] {
    to.length = 0
    const from = this.cell[s]!, shut = this.grid.shut
    const add = (c: number) => { if (!this.taken(c) && !to.includes(c)) to.push(c) }
    for (const [way, d] of WAYS) {
      if (shut[from]! & way) continue
      const next = from + d
      if (!this.taken(next)) { add(next); continue }
      if (!(shut[next]! & way) && !this.taken(next + d)) { add(next + d); continue }
      for (const [turn, e] of WAYS) if (e !== d && e !== -d && !(shut[next]! & turn)) add(next + e)
    }
    return to
  }
  /** Steps from every cell to the goal of `s`, pawns ignored. */
  fill(s: number, dist: Uint8Array): Uint8Array {
    dist.fill(FAR)
    const shut = this.grid.shut
    let head = 0, tail = 0
    for (const c of GOALS[s]!) { dist[c] = 0; QUEUE[tail++] = c }
    while (head < tail) {
      const c = QUEUE[head++]!, open = ~shut[c]!, d = dist[c]! + 1
      if (open & 1 && dist[c + 9] === FAR) { dist[c + 9] = d; QUEUE[tail++] = c + 9 }
      if (open & 2 && dist[c + 1] === FAR) { dist[c + 1] = d; QUEUE[tail++] = c + 1 }
      if (open & 4 && dist[c - 9] === FAR) { dist[c - 9] = d; QUEUE[tail++] = c - 9 }
      if (open & 8 && dist[c - 1] === FAR) { dist[c - 1] = d; QUEUE[tail++] = c - 1 }
    }
    return dist
  }
  distance(s: number) { return this.fill(s, SCRATCH)[this.cell[s]!]! }
  /** Would leave someone still playing without a way. Call with the wall already up. */
  sealed() { for (let s = 0; s < 4; s++) if (!this.out[s] && this.distance(s) === FAR) return true; return false }
  next(s = this.side) { for (let i = 1; i <= 4; i++) { const n = (s + i) % 4; if (!this.out[n]) return n } return s }
}

export class Four {
  readonly yard = new Yard()
  private names: string[] = []
  private who: Seat[] = []
  private seen = new Map<string, number>()
  private repeated = false

  constructor(first: Seat = 0) { this.yard.side = first; this.remember() }

  turn(): Seat { return this.yard.side as Seat }
  cell(s: Seat) { return cellName(this.yard.cell[s]!) }
  left(s: Seat) { return this.yard.left[s]! }
  gone(s: Seat) { return this.yard.out[s]! }
  distance(s: Seat) { return this.yard.distance(s) }
  walls(): string[] {
    const list: string[] = [], { flat, tall } = this.yard.grid
    for (let s = 0; s < 64; s++) { if (flat[s]) list.push(slotName(s, false)); if (tall[s]) list.push(slotName(s, true)) }
    return list
  }
  /** Everything that decides how the game goes on. */
  key() { return `${SEATS.map((s) => (this.gone(s) ? 'x' : this.cell(s) + this.left(s))).join(' ')} ${this.turn()} ${this.walls().join(',')}` }
  steps(): string[] { return this.outcome() ? [] : this.yard.steps(this.yard.side).map(cellName) }
  wallProblem(name: string): WallProblem | null {
    const { grid, left, side } = this.yard, slot = slotAt(name), tall = name[2] === 'v'
    if (!left[side]) return 'none-left'
    if (!grid.fits(slot, tall)) return 'blocked'
    grid.toggle(slot, tall)
    const sealed = this.yard.sealed()
    grid.toggle(slot, tall)
    return sealed ? 'sealed' : null
  }
  /** Every legal move; passing only when there is nothing else. */
  moves(): string[] {
    if (this.outcome()) return []
    const list = this.steps()
    if (this.yard.left[this.yard.side]) for (let s = 0; s < 64; s++) for (const tall of [false, true]) { const n = slotName(s, tall); if (!this.wallProblem(n)) list.push(n) }
    return list.length ? list : [PASS]
  }
  move(name: string): void {
    const y = this.yard
    if (this.outcome()) throw new Error('The game is over')
    if (/^-[0-3]$/.test(name)) {
      // Leaving can happen at any moment, not just on one's own turn.
      const s = Number(name[1]) as Seat
      if (y.out[s]) throw new Error('Already gone')
      y.out[s] = true
      if (y.side === s) y.side = y.next()
      this.names.push(name); this.who.push(s)
      this.remember()
      return
    }
    if (isWall(name)) {
      if (this.wallProblem(name)) throw new Error(`Illegal wall ${name}`)
      y.grid.toggle(slotAt(name), name[2] === 'v'); y.left[y.side]!--
    } else if (name === PASS) {
      if (this.moves()[0] !== PASS) throw new Error('There is a move to play')
    } else {
      if (!this.steps().includes(name)) throw new Error(`Illegal step ${name}`)
      y.cell[y.side] = cellAt(name)
    }
    this.names.push(name); this.who.push(this.turn())
    y.side = y.next()
    this.remember()
  }
  private remember() {
    const key = this.key(), n = (this.seen.get(key) ?? 0) + 1
    this.seen.set(key, n)
    if (n >= 3) this.repeated = true
  }
  outcome(): FourOutcome | null {
    const { cell, out } = this.yard
    for (const s of SEATS) if (!out[s] && isGoal(s, cell[s]!)) return { winner: s, reason: 'goal' }
    const here = SEATS.filter((s) => !out[s])
    if (here.length < 2) return { winner: here[0] ?? null, reason: 'last' }
    return this.repeated ? { winner: null, reason: 'threefold' } : null
  }
  isGameOver() { return !!this.outcome() }
  /** Who did what, in words. */
  history(): { seat: Seat; name: string }[] {
    return this.names.map((n, i) => ({ seat: this.who[i]!, name: isWall(n) ? `${n[2] === 'h' ? 'Ngang' : 'Dọc'} ${n.slice(0, 2)}` : n === PASS ? 'bỏ lượt' : n[0] === '-' ? 'rời ván' : n }))
  }
  /** What the app plays for someone who ran out of time: one step along the shortest way. */
  amble(): string {
    const map = this.yard.fill(this.yard.side, new Uint8Array(81))
    return this.steps().sort((a, b) => map[cellAt(a)]! - map[cellAt(b)]!)[0] ?? this.moves()[0]!
  }
}

export function replayFour(moves: readonly string[], first: Seat = 0): Four {
  const pos = new Four(first)
  for (const m of moves) pos.move(m)
  return pos
}
/** The server does not know the rules, so each browser checks the moves it receives. */
export function legalFour(moves: readonly string[], first: Seat): string[] {
  const pos = new Four(first), ok: string[] = []
  for (const m of moves) { try { pos.move(m) } catch { break } ok.push(m) }
  return ok
}
