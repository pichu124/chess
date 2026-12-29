import { rpc, seatToken } from './online'
import type { Card, Tint, UnoRoom } from './uno'

const call = (name: string, args: Record<string, unknown>) => rpc<UnoRoom>(`uno_${name}`, { ...args, p_token: seatToken() })
/** `last`: says that one card will be left, or is. */
export type Act = { card: Card; colour?: Tint; last?: boolean } | { draw: true } | { pass: true } | { last: true } | { catch: true }
/** Opens a room without sitting down: a place is chosen at the table. */
export const createUno = (turn: number, stack: boolean, until: boolean) => call('create', { p_turn: turn, p_stack: stack, p_until: until })
export const unoState = (id: string) => call('state', { p_id: id })
export const joinUno = (id: string, name: string, seat: number | null = null) => call('join', { p_id: id, p_name: name, ...(seat === null ? {} : { p_seat: seat }) })
export const botUno = (id: string, seat: number, on: boolean) => call('bot', { p_id: id, p_seat: seat, p_on: on })
export const startUno = (id: string) => call('start', { p_id: id })
export const readyUno = (id: string, hand: number) => call('ready', { p_id: id, p_hand: hand })
export const actUno = (id: string, step: number, act: Act) => call('act', { p_id: id, p_step: step, p_act: act })
export const tickUno = (id: string, step: number) => call('tick', { p_id: id, p_step: step })
export const leaveUno = (id: string) => call('leave', { p_id: id })

/** A code of nine characters starting with 2 belongs to a room of Lá Cuối. */
export const isUnoId = (id: string) => /^2[a-z0-9]{8}$/.test(id)
