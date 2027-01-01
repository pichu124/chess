import { Chess } from 'chess.js'
import { Xiangqi } from './xiangqi.ts'

/** What typing a move needs from a position: the moves there are. */
export interface Typable { moves(): string[] }

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/\s|[x+#=!?]/g, '')

/** Every move that can be played now, with the ways people write it. */
function written(pos: Typable): [move: string, ...names: string[]][] {
  if (pos instanceof Chess) return pos.moves({ verbose: true }).map((m) => [m.from + m.to + (m.promotion ?? ''), fold(m.san), fold(m.san).replace(/O/g, '0')])
  // In this notation x is a letter like any other, standing for the chariot, so nothing is taken out of it but blanks.
  if (pos instanceof Xiangqi) return pos.moves().map((m) => [m, pos.nameOf(m), `${m.slice(0, 2)}-${m.slice(2)}`])
  return pos.moves().map((m) => (/^[a-i][1-9][hv]$/.test(m) ? [m, `${m[2] === 'h' ? 'ngang' : 'doc'}${m.slice(0, 2)}`] : [m]))
}

/** Reads a typed move. `many` when it could be more than one. */
export function readMove(pos: Typable, text: string): string | 'many' | null {
  const plain = pos instanceof Xiangqi ? text.replace(/\s/g, '') : fold(text), list = written(pos)
  const squares = plain.replace(/-/g, '')
  // Bishops and the b pawn differ only by the size of a letter, so that is looked at first.
  for (const same of [(a: string) => a === plain, (a: string) => a.toLowerCase() === plain.toLowerCase(), (a: string) => a.toLowerCase() === squares.toLowerCase()]) {
    const found = list.filter((names) => names.some(same))
    if (found.length) return found.length > 1 ? 'many' : found[0]![0]
  }
  // A pawn on the last rank without the piece it becomes.
  return list.filter(([m]) => m.length === 5 && m.slice(0, 4) === squares.toLowerCase()).length ? 'many' : null
}
