import { type Color, type Outcome, opposite, winFor } from './game.ts'

/** Xiangqi rules. Squares are file a–i plus rank 0–9, seen from Red (`w`), who moves first. */
export const XQ_START = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1'

export type XqType = 'k' | 'a' | 'b' | 'n' | 'r' | 'c' | 'p'
export interface XqMove { uci: string; from: string; to: string; color: Color; piece: XqType; captured: XqType | null; name: string; check: boolean }

const MAX_COUNT: Record<XqType, number> = { k: 1, a: 2, b: 2, n: 2, r: 2, c: 2, p: 5 }
const LETTER: Record<XqType, string> = { k: 'Tg', a: 'S', b: 'T', n: 'M', r: 'X', c: 'P', p: 'C' }
const LINES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
const DIAGONALS = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const
const JUMPS = [[1, 2], [-1, 2], [1, -2], [-1, -2], [2, 1], [2, -1], [-2, 1], [-2, -1]] as const
/** 60 moves by each side without a capture. */
const QUIET_LIMIT = 120

const index = (sq: string) => (sq.charCodeAt(1) - 48) * 9 + sq.charCodeAt(0) - 97
const name = (i: number) => String.fromCharCode(97 + (i % 9)) + Math.floor(i / 9)
const colorOf = (p: string): Color => (p < 'a' ? 'w' : 'b')
const typeOf = (p: string) => p.toLowerCase() as XqType
const inside = (f: number, r: number) => f >= 0 && f < 9 && r >= 0 && r < 10
const inPalace = (f: number, r: number, c: Color) => f >= 3 && f <= 5 && (c === 'w' ? r >= 0 && r <= 2 : r >= 7 && r <= 9)
const ownSide = (r: number, c: Color) => (c === 'w' ? r <= 4 : r >= 5)

export class Xiangqi {
  private board: string[] = []
  private side: Color = 'w'
  private quiet = 0
  private number = 1
  private readonly played: XqMove[] = []
  private readonly keys: string[] = []
  private cache: string[] | null = null

  constructor(fen: string = XQ_START) {
    const [rows, side, , , quiet, number] = fen.trim().split(/\s+/)
    const lines = rows!.split('/')
    if (lines.length !== 10 || (side !== 'w' && side !== 'b')) throw new Error('Invalid FEN')
    this.board = Array<string>(90).fill('')
    lines.forEach((line, n) => {
      let f = 0
      for (const ch of line) {
        if (/[1-9]/.test(ch)) { f += Number(ch); continue }
        if (!/[kabnrcp]/i.test(ch) || f > 8) throw new Error('Invalid FEN')
        this.board[(9 - n) * 9 + f++] = ch
      }
      if (f !== 9) throw new Error('Invalid FEN')
    })
    if (this.pieces('w', 'k').length !== 1 || this.pieces('b', 'k').length !== 1) throw new Error('Invalid FEN')
    this.side = side
    this.quiet = Number(quiet) || 0
    this.number = Number(number) || 1
    this.keys.push(this.key())
  }

  private key() { return this.board.map((p) => p || '.').join('') + this.side }
  private pieces(color: Color, type?: XqType): number[] {
    const found: number[] = []
    this.board.forEach((p, i) => { if (p && colorOf(p) === color && (!type || typeOf(p) === type)) found.push(i) })
    return found
  }

  /** Squares a piece could go to, ignoring what happens to its own general. */
  private targets(i: number): number[] {
    const p = this.board[i]!, color = colorOf(p), f = i % 9, r = Math.floor(i / 9)
    const out: number[] = []
    const add = (x: number, y: number) => {
      const j = y * 9 + x
      if (!this.board[j] || colorOf(this.board[j]!) !== color) out.push(j)
    }
    switch (typeOf(p)) {
      case 'k': for (const [x, y] of LINES) if (inPalace(f + x, r + y, color)) add(f + x, r + y); break
      case 'a': for (const [x, y] of DIAGONALS) if (inPalace(f + x, r + y, color)) add(f + x, r + y); break
      case 'b':
        for (const [x, y] of DIAGONALS) {
          if (inside(f + 2 * x, r + 2 * y) && ownSide(r + 2 * y, color) && !this.board[(r + y) * 9 + f + x]) add(f + 2 * x, r + 2 * y)
        }
        break
      case 'n':
        for (const [x, y] of JUMPS) {
          const leg = Math.abs(x) === 2 ? r * 9 + f + x / 2 : (r + y / 2) * 9 + f
          if (inside(f + x, r + y) && !this.board[leg]) add(f + x, r + y)
        }
        break
      case 'p': {
        const forward = color === 'w' ? 1 : -1
        if (inside(f, r + forward)) add(f, r + forward)
        if (!ownSide(r, color)) for (const x of [-1, 1]) if (inside(f + x, r)) add(f + x, r)
        break
      }
      default: {
        const cannon = typeOf(p) === 'c'
        for (const [x, y] of LINES) {
          let screen = false
          for (let a = f + x, b = r + y; inside(a, b); a += x, b += y) {
            const there = this.board[b * 9 + a]
            if (!screen && !there) out.push(b * 9 + a)
            else if (!there) continue
            else if (cannon && !screen) screen = true
            else { add(a, b); break }
          }
        }
      }
    }
    return out
  }

  /** True when `color`'s general could be captured, or faces the other general on an open file. */
  private exposed(color: Color): boolean {
    const king = this.pieces(color, 'k')[0]!, foe = this.pieces(opposite(color), 'k')[0]!
    if (king % 9 === foe % 9) {
      let clear = true
      for (let i = Math.min(king, foe) + 9; i < Math.max(king, foe); i += 9) if (this.board[i]) clear = false
      if (clear) return true
    }
    return this.pieces(opposite(color)).some((i) => this.targets(i).includes(king))
  }

  private legal(from: number, to: number): boolean {
    const taken = this.board[to]!, moved = this.board[from]!
    // Capturing the general never happens in play; such positions are refused by isPlayable.
    if (taken && typeOf(taken) === 'k') return false
    this.board[to] = moved; this.board[from] = ''
    const ok = !this.exposed(colorOf(moved))
    this.board[from] = moved; this.board[to] = taken
    return ok
  }

  turn(): Color { return this.side }
  get(sq: string): { type: XqType; color: Color } | null {
    const p = this.board[index(sq)]
    return p ? { type: typeOf(p), color: colorOf(p) } : null
  }
  all(): { square: string; type: XqType; color: Color }[] {
    return this.board.flatMap((p, i) => (p ? [{ square: name(i), type: typeOf(p), color: colorOf(p) }] : []))
  }
  fen(): string {
    const rows: string[] = []
    for (let r = 9; r >= 0; r--) rows.push(this.board.slice(r * 9, r * 9 + 9).map((p) => p || '1').join('').replace(/1+/g, (s) => String(s.length)))
    return `${rows.join('/')} ${this.side} - - ${this.quiet} ${this.number}`
  }
  moves(): string[] {
    return (this.cache ??= this.pieces(this.side).flatMap((i) => this.targets(i).filter((j) => this.legal(i, j)).map((j) => name(i) + name(j))))
  }
  inCheck(): boolean { return this.exposed(this.side) }
  /** Whether the side that just moved left its general capturable. */
  isPlayable(): boolean {
    if (this.exposed(opposite(this.side))) return false
    return (['w', 'b'] as const).every((c) => (Object.keys(MAX_COUNT) as XqType[]).every((t) => {
      const list = this.pieces(c, t)
      return list.length <= MAX_COUNT[t] && list.every((i) => {
        const f = i % 9, r = Math.floor(i / 9)
        if (t === 'k' || t === 'a') return inPalace(f, r, c)
        return t !== 'b' || ownSide(r, c)
      })
    }))
  }
  /** The side to move has lost: it has no legal move, in check or not. */
  isCheckmate(): boolean { return this.moves().length === 0 }
  isGameOver(): boolean { return this.outcome() !== null }
  /** Types of the pieces `by` has captured, in order. */
  taken(by: Color): XqType[] { return this.played.flatMap((m) => (m.color === by && m.captured ? [m.captured] : [])) }
  history(): string[] { return this.played.map((m) => m.name) }
  last(): XqMove | null { return this.played.at(-1) ?? null }

  /** Squares from which `color` could capture on `sq`. */
  attackers(sq: string, color: Color): string[] {
    const at = index(sq), kept = this.board[at]!
    // Put an enemy there so cannons and own pieces defending the square are counted too.
    this.board[at] = color === 'w' ? 'p' : 'P'
    const found = this.pieces(color).filter((i) => this.targets(i).includes(at)).map(name)
    this.board[at] = kept
    return found
  }

  move(uci: string): XqMove {
    if (!this.moves().includes(uci)) throw new Error(`Illegal move ${uci}`)
    const from = index(uci), to = index(uci.slice(2)), p = this.board[from]!, taken = this.board[to]!
    const label = this.describe(from, to)
    this.board[to] = p; this.board[from] = ''
    this.quiet = taken ? 0 : this.quiet + 1
    if (this.side === 'b') this.number++
    this.side = opposite(this.side)
    this.cache = null
    const m: XqMove = {
      uci, from: uci.slice(0, 2), to: uci.slice(2, 4), color: colorOf(p), piece: typeOf(p), captured: taken ? typeOf(taken) : null, name: label, check: this.inCheck(),
    }
    this.played.push(m)
    this.keys.push(this.key())
    return m
  }

  /** How a move from here is written. */
  nameOf(uci: string): string { return this.describe(index(uci.slice(0, 2)), index(uci.slice(2, 4))) }

  /** Vietnamese notation: piece, file (or t/g/s for front/middle/back), then `-` sideways, `.` forward, `/` back. */
  private describe(from: number, to: number): string {
    const p = this.board[from]!, color = colorOf(p), type = typeOf(p)
    const file = (i: number) => (color === 'w' ? 9 - (i % 9) : (i % 9) + 1)
    const ahead = (i: number) => Math.floor(i / 9) * (color === 'w' ? 1 : -1)
    let which = String(file(from))
    if (type !== 'a' && type !== 'b' && type !== 'k') {
      const all = this.pieces(color, type)
      const column = all.filter((i) => i % 9 === from % 9).sort((a, b) => ahead(b) - ahead(a))
      if (column.length > 1) {
        const n = column.indexOf(from)
        which = column.length > 3 ? `${n + 1}` : n === 0 ? 't' : n === column.length - 1 ? 's' : 'g'
        // Pawns can be doubled on two files at once; then the file is needed as well.
        const crowded = new Set(all.map((i) => i % 9).filter((f) => all.filter((i) => i % 9 === f).length > 1))
        if (column.length > 3 || crowded.size > 1) which += file(from)
      }
    }
    const steps = ahead(to) - ahead(from)
    const sign = steps === 0 ? '-' : steps > 0 ? '.' : '/'
    const straight = type === 'k' || type === 'r' || type === 'c' || type === 'p'
    return `${LETTER[type]}${which}${sign}${steps !== 0 && straight ? Math.abs(steps) : file(to)}`
  }

  outcome(): Outcome | null {
    if (!this.moves().length) return { result: winFor(opposite(this.side)), reason: this.inCheck() ? 'checkmate' : 'stalemate' }
    const now = this.keys.at(-1)!
    const seen = this.keys.flatMap((k, i) => (k === now ? [i] : []))
    if (seen.length >= 3) {
      const loop = this.played.slice(seen.at(-3))
      const always = (c: Color) => loop.filter((m) => m.color === c).every((m) => m.check)
      const w = always('w'), b = always('b')
      return w === b ? { result: '1/2-1/2', reason: 'threefold' } : { result: winFor(w ? 'b' : 'w'), reason: 'perpetual' }
    }
    if (!this.canWin('w') && !this.canWin('b')) return { result: '1/2-1/2', reason: 'insufficient' }
    if (this.quiet >= QUIET_LIMIT) return { result: '1/2-1/2', reason: 'fifty' }
    return null
  }
  /** Generals, advisors and elephants alone can never attack. */
  canWin(color: Color): boolean { return this.pieces(color).some((i) => 'rncp'.includes(typeOf(this.board[i]!))) }
}

export function replayXq(moves: readonly string[], fen?: string): Xiangqi {
  const pos = new Xiangqi(fen)
  for (const m of moves) pos.move(m)
  return pos
}
