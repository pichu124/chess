import type { Side, Turn } from './horses'
import { rpc, seatToken } from './online'
import type { Finish, Hosted } from './host'
import type { Said } from './says'

export interface HorseSeat { name: string; bot: boolean; away: boolean; lapses: number; wins: number }
export interface HorseRoom extends Hosted {
  id: string; turnMs: number; level: number; horses: number; status: 'waiting' | 'playing' | 'over'
  /** Counts the games played in this room. */
  game: number
  plays: boolean[]; first: Side; seats: (HorseSeat | null)[]; turns: Turn[]; side: Side
  /** Rolled, and waiting for a horse to be chosen. */
  die: number | null
  /** Since seats change hands after a game. */
  finish?: Finish | null
  step: number; winner: Side | null; elapsedMs: number; seat: Side | null; says: Said[]; version: number
}
const call = (name: string, args: Record<string, unknown>) => rpc<HorseRoom>(`horse_${name}`, { ...args, p_token: seatToken() })
/** Opens a room without sitting down: a stable is chosen at the board. */
export const createHorses = (turn: number, level: number, horses: number) => call('create', { p_turn: turn, p_level: level, p_horses: horses })
export const horseState = (id: string) => call('state', { p_id: id })
/** Sits down there, or changes seats between games. Without a seat somebody already here takes over from the machine again. */
export const joinHorses = (id: string, name: string, seat: number | null = null) => call('join', { p_id: id, p_name: name, ...(seat === null ? {} : { p_seat: seat }) })
export const seatBot = (id: string, seat: number, on: boolean) => call('bot', { p_id: id, p_seat: seat, p_on: on })
export const startHorses = (id: string) => call('start', { p_id: id })
export const rollHorses = (id: string, step: number) => call('roll', { p_id: id, p_step: step })
export const moveHorse = (id: string, step: number, horse: number) => call('move', { p_id: id, p_step: step, p_horse: horse })
export const tickHorses = (id: string, step: number) => call('tick', { p_id: id, p_step: step })
export const leaveHorses = (id: string) => call('leave', { p_id: id })

/** A code of nine characters starting with 6 belongs to a Cá ngựa room. */
export const isHorseId = (id: string) => /^6[a-z0-9]{8}$/.test(id)
