import { type Color, type Outcome, opposite, winFor } from './game.ts'

/** Cờ caro on 15×15 squared paper, by the rule people play in Vietnam: five in a row wins unless the other
 *  side blocks both ends; six or more always win; the edge of the paper blocks nothing. */
export const SIDE = 15
export const CELLS = SIDE * SIDE
/** The board sits inside a margin, so lines can be read without looking out for the edge. */
const PAD = 5, ROW = SIDE + 2 * PAD
const WAYS = [1, ROW, ROW + 1, ROW - 1] as const
const EDGE = 3
const inner = Array.from({ length: CELLS }, (_, i) => (Math.floor(i / SIDE) + PAD) * ROW + (i % SIDE) + PAD)
export const ALL: readonly number[] = inner

/** What a move makes along one line. "Open" means the other side cannot stop it with one reply. */
export const NONE = 0, SHUT2 = 1, OPEN2 = 2, SHUT3 = 3, OPEN3 = 4, FOUR = 5, OPEN4 = 6, FIVE = 7

/** Five cells either way of the move, two bits each: 0 empty, 1 mine, 2 theirs, 3 edge. */
const known = new Uint8Array(1 << 20)
const slotOf = (d: number) => 2 * (d < 0 ? d + 5 : d + 4)
const see = (key: number, d: number) => (d === 0 ? 1 : (key >> slotOf(d)) & 3)
function wins(key: number): boolean {
  let a = 0, b = 0
  while (a > -5 && see(key, a - 1) === 1) a--
  while (b < 5 && see(key, b + 1) === 1) b++
  const n = b - a + 1
  return n > 5 || (n === 5 && !(see(key, a - 1) === 2 && see(key, b + 1) === 2))
}
/** After the move and an own stone at `d`, is there a winning row through both? */
function winsWith(key: number, d: number): boolean {
  const k = key | (1 << slotOf(d)), step = Math.sign(d)
  for (let i = step; i !== d; i += step) if (see(k, i) !== 1) return false
  return wins(k)
}
const hasWin = (key: number) => { for (let d = -4; d <= 4; d++) if (d && see(key, d) === 0 && winsWith(key, d)) return true; return false }
/** The strongest thing a move makes along one line, exact for this rule. */
export function lineOf(key: number): number {
  const hit = known[key]!
  if (hit) return hit - 1
  let best = NONE
  if (wins(key)) best = FIVE
  else if (hasWin(key)) {
    best = OPEN4
    // One stone can also spoil a five by blocking its far end.
    for (let d = -5; d <= 5 && best === OPEN4; d++) if (d && see(key, d) === 0 && !hasWin(key | (2 << slotOf(d)))) best = FOUR
  } else for (let d = -4; d <= 4; d++) {
    if (!d || see(key, d) !== 0) continue
    const next = lineOf(key | (1 << slotOf(d)))
    best = Math.max(best, next === OPEN4 ? OPEN3 : next === FOUR ? SHUT3 : next === OPEN3 ? OPEN2 : next === SHUT3 ? SHUT2 : NONE)
  }
  known[key] = best + 1
  return best
}
const swapSides = (k: number) => ((k & 0x55555) << 1) | ((k >> 1) & 0x55555)
/** The same for both sides at once, seen from X: X's answer in the low bits, O's above. 255 means not worked out yet. */
const both = new Uint8Array(1 << 20).fill(255)
const learn = (key: number) => (both[key] = lineOf(key) | (lineOf(swapSides(key)) << 3))

/** What a move makes, all four lines together. */
export const QUIET = 0, THREE = 1, ONEFOUR = 2, TWOTHREES = 3, FOURTHREE = 4, WINFOUR = 5, WIN = 6
const LINE_VALUE = [0, 1, 6, 7, 26, 30, 90, 200]
const KIND_BONUS = [0, 0, 0, 60, 130, 260, 500]

/** The bare board the rules, the machine and the puzzle maker work on. Side 0 is X, side 1 is O. */
export class Grid {
  /** 0 empty, 1 X, 2 O, 3 outside. */
  readonly at = new Uint8Array(ROW * ROW).fill(EDGE)
  private readonly keys = new Int32Array(ROW * ROW * 4)
  private readonly lines = [new Uint8Array(ROW * ROW * 4), new Uint8Array(ROW * ROW * 4)] as const
  /** What each side would make by playing in a cell. */
  readonly kind = [new Uint8Array(ROW * ROW), new Uint8Array(ROW * ROW)] as const
  readonly worth = [new Int32Array(ROW * ROW), new Int32Array(ROW * ROW)] as const
  /** How many empty cells there are of each kind, per side. */
  readonly count = [new Int32Array(7), new Int32Array(7)] as const
  readonly total = [0, 0]
  stones = 0
  side = 0

  constructor() {
    for (const c of inner) this.at[c] = 0
    for (const c of inner) for (let w = 0; w < 4; w++) {
      let key = 0
      for (let d = -5; d <= 5; d++) if (d && this.at[c + d * WAYS[w]!] === EDGE) key |= EDGE << slotOf(d)
      this.keys[c * 4 + w] = key
      this.lines[0][c * 4 + w] = this.lines[1][c * 4 + w] = lineOf(key)
    }
    for (const c of inner) for (const s of [0, 1] as const) { this.weigh(s, c); this.tally(s, c, 1) }
  }
  private weigh(s: 0 | 1, c: number) {
    const l = this.lines[s], i = c * 4
    let fours = 0, threes = 0, top = 0, sum = 0
    for (let w = 0; w < 4; w++) { const k = l[i + w]!; sum += LINE_VALUE[k]!; if (k > top) top = k; if (k === FOUR) fours++; else if (k === OPEN3) threes++ }
    const kind = top === FIVE ? WIN : top === OPEN4 || fours > 1 ? WINFOUR : fours && threes ? FOURTHREE : threes > 1 ? TWOTHREES : fours ? ONEFOUR : threes ? THREE : QUIET
    this.kind[s][c] = kind
    this.worth[s][c] = sum + KIND_BONUS[kind]!
  }
  private tally(s: 0 | 1, c: number, sign: 1 | -1) { this.count[s][this.kind[s][c]!]! += sign; this.total[s]! += sign * this.worth[s][c]! }
  /** Tells the cells around `c` that it changed from or to `value`. */
  private spread(c: number, value: number) {
    const { at, keys } = this, lx = this.lines[0], lo = this.lines[1]
    for (let w = 0; w < 4; w++) {
      const step = WAYS[w]!
      for (let d = -5; d <= 5; d++) {
        const q = c + d * step
        if (!d || at[q] === EDGE) continue
        const i = q * 4 + w, key = (keys[i]! ^ (value << (d > 0 ? 2 * (5 - d) : 2 * (4 - d))))
        keys[i] = key
        let two = both[key]!
        if (two === 255) two = learn(key)
        const x = two & 7, o = two >> 3
        if (lx[i] !== x) { lx[i] = x; this.change(0, q) }
        if (lo[i] !== o) { lo[i] = o; this.change(1, q) }
      }
    }
  }
  private change(s: 0 | 1, q: number) {
    if (this.at[q] !== 0) return this.weigh(s, q)
    this.tally(s, q, -1); this.weigh(s, q); this.tally(s, q, 1)
  }
  /** Puts a stone of the side to move. */
  put(c: number) {
    this.tally(0, c, -1); this.tally(1, c, -1)
    this.at[c] = this.side + 1
    this.spread(c, this.side + 1)
    this.stones++; this.side = 1 - this.side
  }
  take(c: number) {
    this.stones--; this.side = 1 - this.side
    const v = this.at[c]!
    this.at[c] = 0
    this.spread(c, v)
    this.tally(0, c, 1); this.tally(1, c, 1)
  }
  line(s: number, c: number, way: number) { return this.lines[s as 0 | 1][c * 4 + way]! }
  /** Empty cells where `s` would make at least `kind`. */
  spots(s: number, kind: number): number[] {
    const n = this.count[s as 0 | 1], k = this.kind[s as 0 | 1], out: number[] = []
    let left = 0
    for (let i = kind; i <= WIN; i++) left += n[i]!
    for (let i = 0; left && i < CELLS; i++) { const c = inner[i]!; if (this.at[c] === 0 && k[c]! >= kind) { out.push(c); left-- } }
    return out
  }
  /** Would a stone of the other side on `q` keep `s` from making five on `c`? */
  private spoils(s: 0 | 1, c: number, q: number): boolean {
    if (q === c) return true
    let on = false
    for (let w = 0; w < 4; w++) {
      if (this.lines[s][c * 4 + w] !== FIVE) continue
      const d = (q - c) / WAYS[w]!
      if (!Number.isInteger(d) || Math.abs(d) > 5) return false
      const own = this.keys[c * 4 + w]! ^ ((2 - s) << slotOf(d))
      if (lineOf(s ? swapSides(own) : own) === FIVE) return false
      on = true
    }
    return on
  }
  /** Replies that leave the other side no five, when it is about to make one. */
  parries(): number[] {
    const them = 1 - this.side as 0 | 1, all = this.spots(them, WIN), out: number[] = []
    if (!all.length) return out
    const c = all[0]!
    if (all.every((x) => this.spoils(them, x, c))) out.push(c)
    // Otherwise only a cell on the line through the threatened one can help.
    const w = [0, 1, 2, 3].find((i) => this.lines[them][c * 4 + i] === FIVE)!
    for (let d = -5; d <= 5; d++) { const q = c + d * WAYS[w]!; if (d && this.at[q] === 0 && all.every((x) => this.spoils(them, x, q))) out.push(q) }
    return out
  }
  /** The winning row through a stone, or null. */
  row(c: number): number[] | null {
    const v = this.at[c]!
    if (v !== 1 && v !== 2) return null
    for (const step of WAYS) {
      let a = c, b = c
      while (this.at[a - step] === v) a -= step
      while (this.at[b + step] === v) b += step
      const n = (b - a) / step + 1, foe = 3 - v
      if (n > 5 || (n === 5 && !(this.at[a - step] === foe && this.at[b + step] === foe))) return Array.from({ length: n }, (_, i) => a + i * step)
    }
    return null
  }
}

export const cellName = (c: number) => String.fromCharCode(97 + (c % ROW) - PAD) + (Math.floor(c / ROW) - PAD + 1)
export const cellAt = (name: string) => (Number(name.slice(1)) - 1 + PAD) * ROW + name.charCodeAt(0) - 97 + PAD
export const isCell = (name: string) => /^[a-o]([1-9]|1[0-5])$/.test(name)
/** Column and row from 0, counted from the bottom left. */
export const placeOf = (name: string): [number, number] => [name.charCodeAt(0) - 97, Number(name.slice(1)) - 1]
export const nameOf = (x: number, y: number) => String.fromCharCode(97 + x) + (y + 1)

export const CARO_START = '- - w'

export class Caro {
  readonly grid = new Grid()
  private readonly cells: number[] = []
  private won: number[] | null = null
  /** Whether each move had to be there: finishing, or stopping a five. */
  private readonly plain: boolean[] = []

  /** A position is written as X's cells, O's cells and who is to move: `h8,i9 h9 b`. */
  constructor(fen: string = CARO_START) {
    const [x, o, turn] = fen.trim().split(/\s+/), g = this.grid
    const lists = [x, o].map((l) => (l === '-' ? [] : (l ?? '').split(',')))
    if (!/^[wb]$/.test(turn ?? '') || !lists.flat().every(isCell)) throw new Error('Bad position')
    for (const s of [0, 1]) for (const name of lists[s]!) { const c = cellAt(name); if (g.at[c]) throw new Error('Taken twice'); g.side = s; g.put(c) }
    g.side = turn === 'b' ? 1 : 0
    for (const c of ALL) if ((this.won ??= g.row(c))) break
  }
  turn(): Color { return this.grid.side ? 'b' : 'w' }
  stones(c: Color): string[] { const v = c === 'w' ? 1 : 2; return ALL.filter((i) => this.grid.at[i] === v).map(cellName) }
  fen() { return `${this.stones('w').join(',') || '-'} ${this.stones('b').join(',') || '-'} ${this.turn()}` }
  free(name: string) { return isCell(name) && this.grid.at[cellAt(name)] === 0 }
  moves(): string[] { return this.outcome() ? [] : ALL.filter((i) => this.grid.at[i] === 0).map(cellName) }
  move(name: string): void {
    if (this.outcome()) throw new Error('The game is over')
    if (!this.free(name)) throw new Error(`Illegal move ${name}`)
    const c = cellAt(name), g = this.grid
    this.plain.push(!!(g.count[0][WIN]! + g.count[1][WIN]!))
    g.put(c); this.cells.push(c)
    this.won = g.row(c)
  }
  outcome(): Outcome | null {
    if (this.won) return { result: winFor(opposite(this.turn())), reason: 'five' }
    return this.grid.stones === CELLS ? { result: '1/2-1/2', reason: 'full' } : null
  }
  /** The cells of the winning row. */
  row(): string[] { return (this.won ?? []).map(cellName) }
  history() { return this.cells.map(cellName) }
  last() { const c = this.cells.at(-1); return c === undefined ? null : { name: cellName(c), plain: this.plain.at(-1)! } }
  inCheck() { return false }
  isCheckmate() { return !!this.won }
  isGameOver() { return !!this.outcome() }
}

export function replayCaro(moves: readonly string[], fen?: string): Caro {
  const pos = new Caro(fen)
  for (const m of moves) pos.move(m)
  return pos
}
