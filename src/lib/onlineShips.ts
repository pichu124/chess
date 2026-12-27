import { rpc, seatToken } from './online'
import type { Hosted } from './host'
import type { Said } from './says'
import type { Fleet, Sea } from './ships'

export interface ShipRoom extends Hosted {
  id: string; again: boolean; status: 'waiting' | 'placing' | 'playing' | 'over'; round: number
  /** The limit for what is going on now: laying out the ships, or one shot. */
  turnMs: number; elapsedMs: number
  /** The limit for one shot, whatever is going on. */
  shotMs: number
  names: [string, string]
  /** Whether somebody still sits there; a name stays after they left. */
  here: [boolean, boolean]
  placed: [boolean, boolean]; seat: 0 | 1 | null; turn: 0 | 1 | null
  /** The waters of either seat, with the ships this browser may know about. */
  seas: [Sea, Sea]
  /** Shots so far, and who fired the last one. */
  count: number; last: 0 | 1 | null
  lapses: number | null; winner: 0 | 1 | null; reason: 'sunk' | 'timeout' | 'resign' | null
  wins: [number, number]; ready: [boolean, boolean]
  says: Said[]; version: number
}
const call = (name: string, args: Record<string, unknown>) => rpc<ShipRoom>(`ship_${name}`, { ...args, p_token: seatToken() })
export const createShips = (name: string, turn: number, again: boolean) => call('create', { p_name: name, p_turn: turn, p_again: again, p_hosted: true })
export const startShips = (id: string) => call('start', { p_id: id })
export const shipState = (id: string) => call('state', { p_id: id })
export const joinShips = (id: string, name: string) => call('join', { p_id: id, p_name: name })
export const placeShips = (id: string, round: number, fleet: Fleet | null) => call('place', { p_id: id, p_round: round, p_fleet: fleet })
export const shootShips = (id: string, count: number, cell: number) => call('shoot', { p_id: id, p_count: count, p_cell: cell })
export const tickShips = (id: string) => call('tick', { p_id: id })
export const againShips = (id: string, round: number) => call('again', { p_id: id, p_round: round })
export const leaveShips = (id: string) => call('leave', { p_id: id })

/** A code of nine characters starting with 8 belongs to a room for Bắn tàu. */
export const isShipId = (id: string) => /^8[a-z0-9]{8}$/.test(id)
