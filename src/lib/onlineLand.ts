import type { Five, LandEvent, LandRoom, Seat } from './land'
import { rpc, seatToken } from './online'

const call = <T = LandRoom,>(name: string, args: Record<string, unknown>) => rpc<T>(`land_${name}`, { ...args, p_token: seatToken() })
export type Act =
  | { do: 'home' | 'road' | 'town'; at: number } | { do: 'roll' | 'buy' | 'withdraw' | 'end' } | { do: 'robber'; at: number; from: Seat | null }
  | { do: 'card'; card: number; take?: Five; good?: number } | { do: 'bank' | 'offer'; give: Five; want: Five } | { do: 'deal'; with: Seat }
  | { do: 'answer'; n: number; yes: boolean } | { do: 'drop'; cards: Five }
/** Opens a room without sitting down: a colour is chosen at the board. */
export const createLand = (turn: number, goal: number, board: number) => call('create', { p_turn: turn, p_goal: goal, p_board: board })
export const landState = (id: string) => call('state', { p_id: id })
export const landPast = (id: string, before: number) => call<LandEvent[]>('past', { p_id: id, p_before: before })
export const joinLand = (id: string, name: string, seat: number | null = null) => call('join', { p_id: id, p_name: name, ...(seat === null ? {} : { p_seat: seat }) })
export const startLand = (id: string) => call('start', { p_id: id })
export const actLand = (id: string, step: number, act: Act) => call('act', { p_id: id, p_step: step, p_act: act })
export const tickLand = (id: string, step: number) => call('tick', { p_id: id, p_step: step })
export const leaveLand = (id: string) => call('leave', { p_id: id })

/** A code of nine characters starting with 9 belongs to a room of Khai Hoang. */
export const isLandId = (id: string) => /^9[a-z0-9]{8}$/.test(id)
