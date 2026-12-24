import type { Color } from './game'
import type { Xiangqi, XqType } from './xiangqi'

export interface Piece { id: number; square: string; type: XqType; color: Color }
export interface Motion {
  pieces: Piece[]
  /** The piece just taken, still shown while it falls. */
  gone: Piece | null
  /** How pieces move besides sliding, by id. */
  how: Record<number, 'hop' | 'fly' | 'duck'>
}
export const STILL: Motion = { pieces: [], gone: null, how: {} }

/** The only piece strictly between two squares on one line. */
function screenOf(pieces: Piece[], from: string, to: string): Piece | undefined {
  const line = from[0] === to[0] ? 1 : from[1] === to[1] ? 0 : -1
  if (line < 0) return undefined
  const at = (s: string) => s.charCodeAt(line), [lo, hi] = [at(from), at(to)].sort((a, b) => a - b) as [number, number]
  const between = pieces.filter((p) => p.square[1 - line] === from[1 - line] && at(p.square) > lo && at(p.square) < hi)
  return between.length === 1 ? between[0] : undefined
}

/** Carries each piece's identity from one position to the next, so moves slide instead of jumping, and says what else to show. */
export function follow(before: Piece[], pos: Xiangqi, nextId: () => number, dropped = false): Motion {
  const now = pos.all()
  const free = new Set(before)
  const placed = now.map((p) => {
    const same = before.find((b) => b.square === p.square && b.type === p.type && b.color === p.color)
    if (same) free.delete(same)
    return same ?? null
  })
  const moved: { piece: Piece; from: string }[] = []
  let fresh = 0
  const pieces = now.map((p, i) => {
    if (placed[i]) return placed[i]!
    const from = [...free].find((b) => b.type === p.type && b.color === p.color)
    if (!from) { fresh++; return { ...p, id: nextId() } }
    free.delete(from)
    const piece = { ...p, id: from.id }
    moved.push({ piece, from: from.square })
    return piece
  }).sort((a, b) => a.id - b.id)
  // Anything but one plain move (a new game, two moves taken back) is only redrawn.
  if (moved.length !== 1 || free.size + fresh > 1) return { pieces, gone: null, how: {} }
  const { piece, from } = moved[0]!
  const taken = [...free][0]
  const gone = taken?.square === piece.square ? taken : null
  const how: Motion['how'] = {}
  if (!dropped && piece.type === 'n') how[piece.id] = 'hop'
  if (piece.type === 'c' && gone) {
    const screen = screenOf(pieces, from, piece.square)
    if (!dropped) how[piece.id] = 'fly'
    if (screen) how[screen.id] = 'duck'
  }
  return { pieces, gone, how }
}
