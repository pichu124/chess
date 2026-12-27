import type { Color, Outcome } from './game.ts'

/** Cờ lật: 64 cells, a1 at the top left, rows counted downwards. Night (w) moves first. */
export const FLIP_START = '8/8/8/3ox3/3xo3/8/8/8 w'
export type Side = 1 | -1
/** A side without a move loses its turn; that is written as a move, so that turns always alternate. */
export const PASS = 'pass'
export const cellName = (c: number) => String.fromCharCode(97 + (c & 7)) + ((c >> 3) + 1)
export const cellOf = (m: string) => (/^[a-h][1-8]$/.test(m) ? m.charCodeAt(0) - 97 + (Number(m[1]) - 1) * 8 : -1)

/** For every cell, the lines of cells that lead away from it; those too short to hold a capture are left out. */
export const RAYS: number[][][] = Array.from({ length: 64 }, (_, c) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([dx, dy]) => {
  const ray: number[] = []
  for (let x = (c & 7) + dx!, y = (c >> 3) + dy!; x >= 0 && x < 8 && y >= 0 && y < 8; x += dx!, y += dy!) ray.push(x + y * 8)
  return ray
}).filter((r) => r.length > 1))

/** The discs that turn over when `side` plays on `c`, nearest first in each direction. None: the move is not allowed. */
export function turned(b: Int8Array, c: number, side: Side): number[] {
  const out: number[] = []
  if (b[c]) return out
  for (const ray of RAYS[c]!) {
    let i = 0
    while (i < ray.length && b[ray[i]!] === -side) i++
    if (i && i < ray.length && b[ray[i]!] === side) for (let k = 0; k < i; k++) out.push(ray[k]!)
  }
  return out
}
export function can(b: Int8Array, c: number, side: Side): boolean {
  if (b[c]) return false
  for (const ray of RAYS[c]!) {
    if (b[ray[0]!] !== -side) continue
    for (let i = 1; i < ray.length; i++) { const v = b[ray[i]!]!; if (v === side) return true; if (!v) break }
  }
  return false
}
export const cellsFor = (b: Int8Array, side: Side) => { const out: number[] = []; for (let c = 0; c < 64; c++) if (!b[c] && can(b, c, side)) out.push(c); return out }

function parse(fen: string): { b: Int8Array; side: Side } {
  const [rows, turn] = fen.split(' '), b = new Int8Array(64)
  const lines = rows?.split('/') ?? []
  if (lines.length !== 8 || (turn !== 'w' && turn !== 'b')) throw new Error('Bad position')
  lines.forEach((line, y) => {
    let x = 0
    for (const ch of line) if (/[1-8]/.test(ch)) x += Number(ch); else if (ch === 'x' || ch === 'o') { if (x > 7) throw new Error('Bad position'); b[y * 8 + x++] = ch === 'x' ? 1 : -1 } else throw new Error('Bad position')
    if (x !== 8) throw new Error('Bad position')
  })
  return { b, side: turn === 'w' ? 1 : -1 }
}

export interface FlipPly { move: string; side: Side; cell: number; turned: number[] }
export class Flip {
  readonly b: Int8Array
  private side: Side
  private cells: number[]
  private over = false
  readonly plies: FlipPly[] = []
  constructor(fen = FLIP_START) { const p = parse(fen); this.b = p.b; this.side = p.side; this.cells = cellsFor(this.b, this.side); this.settle() }
  private settle() { this.over = !this.cells.length && !cellsFor(this.b, -this.side as Side).length }
  turn(): Color { return this.side === 1 ? 'w' : 'b' }
  sideNow() { return this.side }
  fen() {
    const rows = Array.from({ length: 8 }, (_, y) => Array.from(this.b.subarray(y * 8, y * 8 + 8), (v) => (v === 1 ? 'x' : v ? 'o' : '.')).join('').replace(/\.+/g, (s) => String(s.length)))
    return `${rows.join('/')} ${this.turn()}`
  }
  inCheck() { return false }
  /** The side to move has lost; a puzzle asks this after the last move. */
  isCheckmate() { return false }
  isGameOver() { return this.over }
  count(c: Color) { const s = c === 'w' ? 1 : -1; let n = 0; for (const v of this.b) if (v === s) n++; return n }
  moves(): string[] { return this.over ? [] : this.cells.length ? this.cells.map(cellName) : [PASS] }
  mustPass() { return !this.over && !this.cells.length }
  move(m: string) {
    if (this.over) throw new Error(`Illegal move ${m}`)
    const cell = cellOf(m), flips = cell >= 0 ? turned(this.b, cell, this.side) : []
    if (m === PASS ? this.cells.length : !flips.length) throw new Error(`Illegal move ${m}`)
    if (cell >= 0) { this.b[cell] = this.side; for (const c of flips) this.b[c] = this.side }
    this.plies.push({ move: m, side: this.side, cell, turned: flips })
    this.side = -this.side as Side
    this.cells = cellsFor(this.b, this.side)
    this.settle()
  }
  last() { return this.plies.at(-1) }
  history() { return this.plies.map((p) => (p.move === PASS ? 'mất lượt' : p.move)) }
  outcome(): Outcome | null {
    if (!this.over) return null
    const w = this.count('w'), b = this.count('b')
    return { result: w === b ? '1/2-1/2' : w > b ? '1-0' : '0-1', reason: 'counted' }
  }
}
export function replayFlip(moves: readonly string[], fen?: string): Flip {
  const pos = new Flip(fen)
  for (const m of moves) pos.move(m)
  return pos
}
