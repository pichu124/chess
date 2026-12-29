import type { CrabRoom } from './crab'
import { rpc, seatToken } from './online'

const call = (name: string, args: Record<string, unknown>) => rpc<CrabRoom>(`crab_${name}`, { ...args, p_token: seatToken() })
/** Opens a room without sitting down: a place is chosen at the mat. */
export const createCrab = (turn: number, most: number, bank: number) => call('create', { p_turn: turn, p_most: most, p_bank: bank })
export const crabState = (id: string) => call('state', { p_id: id })
export const joinCrab = (id: string, name: string, seat: number | null = null) => call('join', { p_id: id, p_name: name, ...(seat === null ? {} : { p_seat: seat }) })
export const botCrab = (id: string, seat: number, on: boolean) => call('bot', { p_id: id, p_seat: seat, p_on: on })
export const startCrab = (id: string) => call('start', { p_id: id })
export const readyCrab = (id: string, round: number) => call('ready', { p_id: id, p_round: round })
/** All six amounts at once; `done` means that nothing more is coming. */
export const betCrab = (id: string, round: number, bets: number[], done: boolean) => call('bet', { p_id: id, p_round: round, p_bets: bets, p_done: done })
export const openCrab = (id: string, round: number) => call('open', { p_id: id, p_round: round })
export const tickCrab = (id: string, step: number) => call('tick', { p_id: id, p_step: step })
export const leaveCrab = (id: string) => call('leave', { p_id: id })

/** A code of nine characters starting with 1 belongs to a room of Bầu Cua. */
export const isCrabId = (id: string) => /^1[a-z0-9]{8}$/.test(id)
