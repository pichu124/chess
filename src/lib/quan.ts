import type { Color, Outcome } from './game.ts'

/** Ô ăn quan. Twelve cells in a ring: 0-4 belong to the first side from its left to its right, 5 is a quan cell,
 *  6-10 belong to the second side from its own left to its right, 11 is the other quan cell. */
export const CELLS = 12, QUANS = [5, 11] as const, QUAN = 10, YOUNG = 5
/** Everything on the board and everything won, counted in small stones. Nothing is ever lost. */
export const TOTAL = 70
/** More than half of it: nobody can catch up, so the game stops instead of dragging on. */
export const MOST = TOTAL / 2 + 1
export const isQuan = (c: number) => c === 5 || c === 11
/** Sowing that comes round forever would be the end of the app; no real position gets near this. */
const LAPS = 400

/** What happens on the board during a move, in order, for showing it. */
export type Event =
  | { kind: 'lift'; cell: number; n: number } | { kind: 'drop'; cell: number }
  | { kind: 'eat'; cell: number; n: number; quan: boolean } | { kind: 'young'; cell: number }
  /** A side without stones puts one back in each of its cells. */
  | { kind: 'fill'; side: 0 | 1 }
  /** The game is over: what lies in front of a side is its own. */
  | { kind: 'sweep' }

/** The position by itself, small enough to be copied often. */
export class Yard {
  /** Small stones in each cell. */
  n: number[]
  /** Whether the quan is still in cell 5 and in cell 11. */
  big: [boolean, boolean]
  score: [number, number]
  side: 0 | 1
  over: boolean
  constructor(n: number[], big: [boolean, boolean], score: [number, number], side: 0 | 1) { this.n = n; this.big = big; this.score = score; this.side = side; this.over = false }
  copy() { const y = new Yard([...this.n], [...this.big], [...this.score], this.side); y.over = this.over; return y }
  hasQuan(c: number) { return c === 5 ? this.big[0] : c === 11 && this.big[1] }
  empty(c: number) { return !this.n[c] && !this.hasQuan(c) }
  worth(c: number) { return this.n[c]! + (this.hasQuan(c) ? QUAN : 0) }
  /** Cells of the side to move that hold stones. */
  own() { const at = this.side * 6, out: number[] = []; for (let c = at; c < at + 5; c++) if (this.n[c]) out.push(c); return out }

  /** Sows from `cell`; `way` is 1 towards the higher cell, -1 the other way. The cell must be one of `own()`. */
  play(cell: number, way: 1 | -1, log?: Event[]) {
    const { n } = this, step = way + CELLS
    let at = cell
    for (let lap = 0; lap < LAPS; lap++) {
      let hand = n[at]!
      n[at] = 0
      log?.push({ kind: 'lift', cell: at, n: hand })
      while (hand--) { at = (at + step) % CELLS; n[at]!++; log?.push({ kind: 'drop', cell: at }) }
      at = (at + step) % CELLS
      if (isQuan(at) || !n[at]) break
    }
    // An empty cell and then a full one: that one is taken, and so on.
    while (this.empty(at)) {
      const prey = (at + step) % CELLS
      if (this.empty(prey)) break
      const quan = this.hasQuan(prey)
      if (quan && n[prey]! < YOUNG) { log?.push({ kind: 'young', cell: prey }); break }
      log?.push({ kind: 'eat', cell: prey, n: n[prey]!, quan })
      this.score[this.side] += this.worth(prey)
      n[prey] = 0
      if (quan) this.big[prey === 5 ? 0 : 1] = false
      at = (prey + step) % CELLS
    }
    this.side = (1 - this.side) as 0 | 1
    if ((this.empty(5) && this.empty(11)) || Math.max(...this.score) >= MOST) this.sweep(log)
    else if (!this.own().length) this.fill(log)
  }
  /** Five stones come back from what was won. Without enough of them the rest is borrowed, so the score may drop below nought. */
  private fill(log?: Event[]) {
    for (let c = this.side * 6; c < this.side * 6 + 5; c++) this.n[c] = 1
    this.score[this.side] -= 5
    log?.push({ kind: 'fill', side: this.side })
  }
  /** Each side takes what lies in front of it. A quan left standing goes to nobody. */
  sweep(log?: Event[]) {
    for (let c = 0; c < CELLS; c++) if (!isQuan(c)) { this.score[c < 5 ? 0 : 1] += this.n[c]!; this.n[c] = 0 }
    this.over = true
    log?.push({ kind: 'sweep' })
  }
}

/** The numbers painted on the board: 1-5 for the first side, 6-10 for the second. */
export const labelOf = (c: number) => (c < 5 ? c + 1 : c)
export const cellOf = (label: number) => (label < 6 ? label - 1 : label)
/** A move is the number of the cell and r (towards the higher number) or l. */
export const moveOf = (cell: number, way: 1 | -1) => `${labelOf(cell)}${way === 1 ? 'r' : 'l'}`
export function partsOf(move: string): { cell: number; way: 1 | -1 } {
  if (!/^(10|[1-9])[lr]$/.test(move)) throw new Error(`Bad move ${move}`)
  return { cell: cellOf(Number(move.slice(0, -1))), way: move.endsWith('r') ? 1 : -1 }
}
/** As people write it: from this cell towards that one. */
export function nameOf(move: string): string {
  const { cell, way } = partsOf(move), next = (cell + way + CELLS) % CELLS
  return `${labelOf(cell)}→${isQuan(next) ? 'quan' : labelOf(next)}`
}
export function readName(text: string): string | null {
  const m = /^(10|[1-9])(?:→|->|>)(10|[1-9]|quan)/i.exec(text)
  return m && ([1, -1] as const).map((w) => moveOf(cellOf(Number(m[1])), w)).find((x) => nameOf(x).split('→')[1] === m[2]!.toLowerCase()) || null
}

export const startYard = () => new Yard([5, 5, 5, 5, 5, 0, 5, 5, 5, 5, 5, 0], [true, true], [0, 0], 0)
export const QUAN_START = '5,5,5,5,5,Q0,5,5,5,5,5,Q0 0 0 w'
/** The same stones in the same cells this often, and the game would go round for ever. */
const AGAIN = 3

export interface Ply { move: string; before: Yard; events: Event[]; won: number }

export class Quan {
  yard: Yard
  readonly plies: Ply[] = []
  readonly start: string
  /** Ended because the board kept coming back, not because both quan were taken. */
  still = false
  /** Ended because one side had won more than half. */
  half = false
  private readonly seen = new Map<string, number>()
  constructor(fen = QUAN_START) {
    this.start = fen
    const [cells, w, b, turn, ...rest] = fen.split(' '), list = cells?.split(',') ?? []
    const n = list.map((x, c) => (/^\d{1,2}$/.test(isQuan(c) ? x.replace(/^Q/, '') : x) ? Number(x.replace('Q', '')) : NaN)), big: [boolean, boolean] = [!!list[5]?.startsWith('Q'), !!list[11]?.startsWith('Q')]
    if (n.length !== CELLS || n.some(Number.isNaN) || rest.length || !/^[wb]$/.test(turn ?? '') || !/^-?\d{1,2}$/.test(w ?? '') || !/^-?\d{1,2}$/.test(b ?? '')) throw new Error('Bad position')
    this.yard = new Yard(n, big, [Number(w), Number(b)], turn === 'w' ? 0 : 1)
    if (n.reduce((x, y) => x + y, 0) + (big[0] ? QUAN : 0) + (big[1] ? QUAN : 0) + Number(w) + Number(b) !== TOTAL) throw new Error('Stones are missing')
    if ((this.yard.empty(5) && this.yard.empty(11)) || Math.max(...this.yard.score) >= MOST) throw new Error('Already over')
    if (!this.yard.own().length) throw new Error('Nothing to sow')
    this.seen.set(this.key(), 1)
  }
  private key() { const y = this.yard; return `${y.n}${y.big}${y.side}` }
  turn(): Color { return this.yard.side ? 'b' : 'w' }
  fen() { const y = this.yard; return `${y.n.map((x, c) => (y.hasQuan(c) ? `Q${x}` : x)).join(',')} ${y.score.join(' ')} ${this.turn()}` }
  inCheck() { return false }
  isCheckmate() { return false }
  isGameOver() { return this.yard.over }
  moves(): string[] { return this.yard.over ? [] : this.yard.own().flatMap((c) => [moveOf(c, -1), moveOf(c, 1)]) }
  move(m: string) {
    const { cell, way } = partsOf(m)
    if (this.yard.over || !this.yard.own().includes(cell)) throw new Error(`Illegal move ${m}`)
    const before = this.yard.copy(), events: Event[] = []
    this.yard.play(cell, way, events)
    const won = events.reduce((n, e) => n + (e.kind === 'eat' ? e.n + (e.quan ? QUAN : 0) : 0), 0)
    this.half = before.score[before.side] + won >= MOST
    if (!this.yard.over) {
      const k = this.key(), n = (this.seen.get(k) ?? 0) + 1
      this.seen.set(k, n)
      if (n >= AGAIN) { this.still = true; this.yard.sweep(events) }
    }
    this.plies.push({ move: m, before, events, won })
  }
  /** Boards that have been seen before, for a machine that looks ahead. */
  visits() { return this.seen }
  points(c: Color) { return this.yard.score[c === 'w' ? 0 : 1] }
  last() { return this.plies.at(-1) }
  history() { return this.plies.map((p) => nameOf(p.move) + (p.won ? `+${p.won}` : '')) }
  outcome(): Outcome | null {
    if (!this.yard.over) return null
    const [w, b] = this.yard.score
    return { result: w === b ? '1/2-1/2' : w > b ? '1-0' : '0-1', reason: this.still ? 'still' : this.half ? 'most' : 'cleared' }
  }
}

export function replayQuan(moves: readonly string[], fen?: string): Quan {
  const pos = new Quan(fen)
  for (const m of moves) pos.move(m)
  return pos
}
