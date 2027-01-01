import { RoomError, rpc, seatToken } from './online'
import type { Hosted } from './host'
import type { Said } from './says'
import { type Seat, replayFour } from './walls4'

export interface FourRoom extends Omit<Hosted, 'host'> {
  id: string; turnMs: number; level: number; names: string[]; people: boolean[]
  host: Seat; first: Seat; moves: string[]; gone: boolean[]; lapses: number[]; side: Seat
  elapsedMs: number; status: 'waiting' | 'playing' | 'over'; winner: Seat | null; reason: 'goal' | 'threefold' | 'last' | 'empty' | null
  nextId: string | null; nextVoice?: string | null; version: number; seat: Seat | null
  teams?: boolean; says?: Said[]
}
export { RoomError }

const call = (name: string, args: Record<string, unknown>) => rpc<FourRoom>(`four_${name}`, { ...args, p_token: seatToken() })
export const createFour = (name: string, turn: number, level: number, teams: boolean) => call('create', { p_name: name, p_turn: turn, p_level: level, ...(teams ? { p_teams: true } : {}) })
export const joinFour = (id: string, name: string) => call('join', { p_id: id, p_name: name })
export const fourState = (id: string) => call('state', { p_id: id })
/** Before a game of two against two: takes another seat, or changes places. */
export const sitFour = (id: string, seat: Seat) => call('sit', { p_id: id, p_seat: seat })
export const startFour = (id: string) => call('start', { p_id: id })
export const leaveFour = (id: string) => call('leave', { p_id: id })
export const fourAgain = (id: string) => call('again', { p_id: id })
export function moveFour(id: string, moves: readonly string[], first: Seat, move: string, late = false) {
  const o = replayFour([...moves, move], first).outcome()
  return call('move', { p_id: id, p_ply: moves.length, p_move: move, p_reason: o && o.reason !== 'last' ? o.reason : null, p_late: late })
}

/** A code of nine characters starting with 4 belongs to a room for four, with 1 to Bầu Cua, with 2 to Lá Cuối, with 3 to a village of Ma sói, one starting with 5 to a poker table, with 6 to Cá ngựa, with 7 to Bài binh, with 8 to Bắn tàu, with 9 to Khai Hoang. */
export const isFourId = (id: string) => /^4[a-z0-9]{8}$/.test(id)
/** The room code in a pasted link or typed by hand. */
export const codeIn = (text: string) => /(?:^|[^a-z0-9])([1-9][a-z0-9]{8}|[a-z0-9]{8})(?:\/xem)?\/?$/i.exec(text.trim())?.[1]?.toLowerCase() ?? null

/** Someone else may leave while our move is on its way. It still counts, as long as the board allows it. */
export function rebase(pending: { ply: number; move: string }, moves: readonly string[], first: Seat, me: Seat): { ply: number; move: string } | null {
  if (!moves.slice(pending.ply).every((m) => m[0] === '-')) return null
  // An older answer than the one we moved on.
  if (moves.length < pending.ply) return pending
  try {
    if (replayFour(moves, first).turn() !== me) return null
    replayFour([...moves, pending.move], first)
    return moves.length === pending.ply ? pending : { ...pending, ply: moves.length }
  } catch { return null }
}
