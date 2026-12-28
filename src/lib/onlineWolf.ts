import { rpc, seatToken } from './online'
import type { Seat, WolfRoom } from './wolf'

const call = (name: string, args: Record<string, unknown>) => rpc<WolfRoom>(`wolf_${name}`, { ...args, p_token: seatToken() })
/** `at` is a seat, or 12 for nobody. */
export type Act = { at: Seat } | { heal?: boolean; at?: Seat } | Record<string, never>
/** Opens a room without sitting down: a place is chosen at the fire. */
export const createWolf = (turn: number, wolves: number, roles: number) => call('create', { p_turn: turn, p_wolves: wolves, p_roles: roles })
export const wolfState = (id: string) => call('state', { p_id: id })
export const joinWolf = (id: string, name: string, seat: number | null = null) => call('join', { p_id: id, p_name: name, ...(seat === null ? {} : { p_seat: seat }) })
export const startWolf = (id: string) => call('start', { p_id: id })
export const actWolf = (id: string, step: number, act: Act) => call('act', { p_id: id, p_step: step, p_act: act })
export const tickWolf = (id: string, step: number) => call('tick', { p_id: id, p_step: step })
export const leaveWolf = (id: string) => call('leave', { p_id: id })

/** A code of nine characters starting with 3 belongs to a room of Ma sói. */
export const isWolfId = (id: string) => /^3[a-z0-9]{8}$/.test(id)
