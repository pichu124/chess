import { type Color, type Outcome, opposite, winFor } from './game.ts'

/** Cells are numbered from a1: x + 9y. A wall slot is the corner above and right of its cell: x + 8y. */
export const SIZE = 9
export const UP = 1, RIGHT = 2, DOWN = 4, LEFT = 8
const STEP = [[UP, 9], [RIGHT, 1], [DOWN, -9], [LEFT, -1]] as const
export const WALLS_EACH = 10
export const FAR = 99

/** The bare board both the rules and the search work on. Side 0 is Xanh (up), side 1 is Cam (down). */
export class Field {
  cell = new Int16Array([4, 76])
  left = new Int16Array([WALLS_EACH, WALLS_EACH])
  side = 0
  /** Which ways each cell is closed, board edges included. */
  shut = new Uint8Array(81)
  flat = new Uint8Array(64)
  tall = new Uint8Array(64)

  constructor() {
    for (let c = 0; c < 81; c++) this.shut[c] = (c >= 72 ? UP : 0) | (c % 9 === 8 ? RIGHT : 0) | (c < 9 ? DOWN : 0) | (c % 9 === 0 ? LEFT : 0)
  }
  /** Overlapping, crossing or taken slots. */
  fits(slot: number, tall: boolean): boolean {
    if (this.flat[slot] || this.tall[slot]) return false
    const x = slot & 7
    if (tall) return !(slot >= 8 && this.tall[slot - 8]) && !(slot < 56 && this.tall[slot + 8])
    return !(x > 0 && this.flat[slot - 1]) && !(x < 7 && this.flat[slot + 1])
  }
  /** Puts a wall up or takes it down again. */
  toggle(slot: number, tall: boolean) {
    const c = (slot & 7) + 9 * (slot >> 3)
    const kind = tall ? this.tall : this.flat
    kind[slot]! ^= 1
    if (tall) { this.shut[c]! ^= RIGHT; this.shut[c + 9]! ^= RIGHT; this.shut[c + 1]! ^= LEFT; this.shut[c + 10]! ^= LEFT }
    else { this.shut[c]! ^= UP; this.shut[c + 1]! ^= UP; this.shut[c + 9]! ^= DOWN; this.shut[c + 10]! ^= DOWN }
  }
  /** Where the pawn of `side` may go, jumps included. */
  steps(side: number, out: number[] = []): number[] {
    out.length = 0
    const from = this.cell[side]!, other = this.cell[1 - side]!
    for (const [way, d] of STEP) {
      if (this.shut[from]! & way) continue
      const to = from + d
      if (to !== other) { out.push(to); continue }
      if (!(this.shut[other]! & way)) { out.push(other + d); continue }
      for (const [turn, e] of STEP) if (turn !== way && other + e !== from && !(this.shut[other]! & turn)) out.push(other + e)
    }
    return out
  }
  /** Steps from every cell to the goal row of `side`, other pawn ignored; FAR where there is no way. */
  fill(side: number, dist: Uint8Array): Uint8Array {
    dist.fill(FAR)
    const queue = QUEUE
    let head = 0, tail = 0
    for (let c = side ? 0 : 72, n = 0; n < 9; n++) { dist[c + n] = 0; queue[tail++] = c + n }
    while (head < tail) {
      const c = queue[head++]!, open = ~this.shut[c]!, d = dist[c]! + 1
      if (open & UP && dist[c + 9] === FAR) { dist[c + 9] = d; queue[tail++] = c + 9 }
      if (open & RIGHT && dist[c + 1] === FAR) { dist[c + 1] = d; queue[tail++] = c + 1 }
      if (open & DOWN && dist[c - 9] === FAR) { dist[c - 9] = d; queue[tail++] = c - 9 }
      if (open & LEFT && dist[c - 1] === FAR) { dist[c - 1] = d; queue[tail++] = c - 1 }
    }
    return dist
  }
}
const QUEUE = new Uint8Array(81)
const SCRATCH = new Uint8Array(81)

export const cellName = (c: number) => String.fromCharCode(97 + (c % 9)) + (Math.floor(c / 9) + 1)
export const slotName = (slot: number, tall: boolean) => String.fromCharCode(97 + (slot & 7)) + ((slot >> 3) + 1) + (tall ? 'v' : 'h')
export const cellAt = (name: string) => name.charCodeAt(0) - 97 + 9 * (Number(name[1]) - 1)
export const slotAt = (name: string) => name.charCodeAt(0) - 97 + 8 * (Number(name[1]) - 1)
const CELL = /^[a-i][1-9]$/, WALL = /^[a-h][1-8][hv]$/
export const isWall = (move: string) => WALL.test(move)

export const WALLS_START = 'e1 e9 10 10 w -'
const sideOf = (c: Color) => (c === 'w' ? 0 : 1)

/** Why a wall cannot go there: none left, in the way of another wall, or it would seal someone off. */
export type WallProblem = 'none-left' | 'blocked' | 'sealed'

export class Walls {
  readonly field = new Field()
  private names: string[] = []
  private seen = new Map<string, number>()
  private repeated = false

  constructor(fen: string = WALLS_START) {
    const [w, b, lw, lb, turn, list] = fen.trim().split(/\s+/)
    const f = this.field
    if (!CELL.test(w ?? '') || !CELL.test(b ?? '') || w === b || !/^\d+$/.test(lw ?? '') || !/^\d+$/.test(lb ?? '') || !/^[wb]$/.test(turn ?? '') || !list) throw new Error('Bad position')
    f.cell.set([cellAt(w!), cellAt(b!)]); f.left.set([Math.min(Number(lw), WALLS_EACH), Math.min(Number(lb), WALLS_EACH)]); f.side = turn === 'b' ? 1 : 0
    if (list !== '-') for (const name of list.split(',')) {
      if (!WALL.test(name) || !f.fits(slotAt(name), name[2] === 'v')) throw new Error('Bad wall')
      f.toggle(slotAt(name), name[2] === 'v')
    }
    if (this.distance('w') === FAR || this.distance('b') === FAR) throw new Error('Sealed off')
    this.remember()
  }

  turn(): Color { return this.field.side ? 'b' : 'w' }
  cell(c: Color) { return cellName(this.field.cell[sideOf(c)]!) }
  left(c: Color) { return this.field.left[sideOf(c)]! }
  walls(): string[] {
    const out: string[] = []
    for (let s = 0; s < 64; s++) { if (this.field.flat[s]) out.push(slotName(s, false)); if (this.field.tall[s]) out.push(slotName(s, true)) }
    return out
  }
  fen() { return `${this.cell('w')} ${this.cell('b')} ${this.left('w')} ${this.left('b')} ${this.turn()} ${this.walls().join(',') || '-'}` }
  /** Steps to the goal row by the shortest way, other pawn ignored. */
  distance(c: Color): number { return this.field.fill(sideOf(c), SCRATCH)[this.field.cell[sideOf(c)]!]! }
  /** Cells the side to move can step to. */
  steps(): string[] { return this.outcome() ? [] : this.field.steps(this.field.side).map(cellName) }
  wallProblem(name: string): WallProblem | null {
    const f = this.field, slot = slotAt(name), tall = name[2] === 'v'
    if (!f.left[f.side]) return 'none-left'
    if (!f.fits(slot, tall)) return 'blocked'
    f.toggle(slot, tall)
    const sealed = this.distance('w') === FAR || this.distance('b') === FAR
    f.toggle(slot, tall)
    return sealed ? 'sealed' : null
  }
  moves(): string[] {
    if (this.outcome()) return []
    const out = this.steps()
    if (this.field.left[this.field.side]) for (let s = 0; s < 64; s++) for (const tall of [false, true]) { const n = slotName(s, tall); if (!this.wallProblem(n)) out.push(n) }
    return out
  }
  move(name: string): void {
    const f = this.field
    if (this.outcome()) throw new Error('The game is over')
    if (WALL.test(name)) {
      if (this.wallProblem(name)) throw new Error(`Illegal wall ${name}`)
      f.toggle(slotAt(name), name[2] === 'v'); f.left[f.side]!--
    } else {
      if (!CELL.test(name) || !this.steps().includes(name)) throw new Error(`Illegal step ${name}`)
      f.cell[f.side] = cellAt(name)
    }
    f.side = 1 - f.side
    this.names.push(name)
    this.remember()
  }
  private remember() {
    const key = this.fen(), n = (this.seen.get(key) ?? 0) + 1
    this.seen.set(key, n)
    if (n >= 3) this.repeated = true
  }
  outcome(): Outcome | null {
    for (const c of ['w', 'b'] as const) if (this.arrived(c)) return { result: winFor(c), reason: 'goal' }
    return this.repeated ? { result: '1/2-1/2', reason: 'threefold' } : null
  }
  private arrived(c: Color) { const row = Math.floor(this.field.cell[sideOf(c)]! / 9); return c === 'w' ? row === 8 : row === 0 }
  /** Moves as people read them. */
  history() { return this.names.map((n) => (WALL.test(n) ? `Tường ${n.slice(0, 2)} ${n[2] === 'h' ? 'ngang' : 'dọc'}` : n)) }
  last() { return this.names.at(-1) ?? null }
  inCheck() { return false }
  isCheckmate() { return this.arrived(opposite(this.turn())) }
  isGameOver() { return !!this.outcome() }
}

export function replayWalls(moves: readonly string[], fen?: string): Walls {
  const pos = new Walls(fen)
  for (const m of moves) pos.move(m)
  return pos
}
