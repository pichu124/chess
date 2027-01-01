import type { Lay, Pay } from './binh'
import { rpc, seatToken } from './online'
import type { Hosted } from './host'
import type { Said } from './says'

export interface BinhSeat { name: string; dealt: boolean; done: boolean; away: boolean; gone: boolean; ready: boolean }
export interface BinhResult { net: number[]; names: string[]; auto: boolean[]; laid: (Lay | null)[] }
/** A hand that is over, as the server keeps it. By seat; null for those not dealt in. */
export interface BinhPast { hand: number; names: string[]; net: number[]; laid: (Lay | null)[]; pay: Pay }
export interface BinhRoom extends Hosted {
  id: string; turnMs: number; hints: boolean; status: 'waiting' | 'playing' | 'between'; hand: number
  elapsedMs: number
  /** Until the next hand; null when too few people are ready for one. */
  nextMs: number | null
  seats: (BinhSeat | null)[]; seat: number | null
  /** One's own thirteen, as the server last had them. */
  cards: Lay | null
  lapses: number | null
  /** Left while the hand goes on; coming back is possible until it ends. */
  left?: boolean
  result: BinhResult | null
  /** What wins how much in this hand or the one just over, then in the next, and who changed that. */
  pay: Pay; nextPay: Pay; payBy: string
  past: { hand: number; net: { name: string; net: number }[] }[]
  book: { name: string; hands: number; net: number; seat: number | null; me: boolean | null }[]
  says: Said[]; version: number
}
const call = (name: string, args: Record<string, unknown>) => rpc<BinhRoom>(`binh_${name}`, { ...args, p_token: seatToken() })
/** Opens a room without sitting down: a seat is chosen at the mat. */
export const createBinh = (turn: number, hints: boolean, pay: Pay) => call('create', { p_turn: turn, p_hints: hints, p_pay: pay })
export const payBinh = (id: string, pay: Pay) => call('pay', { p_id: id, p_pay: pay })
export const binhState = (id: string) => call('state', { p_id: id })
export const joinBinh = (id: string, name: string, seat: number | null = null) => call('join', { p_id: id, p_name: name, ...(seat === null ? {} : { p_seat: seat }) })
export const startBinh = (id: string) => call('start', { p_id: id })
export const layBinh = (id: string, hand: number, cards: Lay, done: boolean) => call('lay', { p_id: id, p_hand: hand, p_cards: cards, p_done: done })
export const readyBinh = (id: string, hand: number) => call('ready', { p_id: id, p_hand: hand })
export const tickBinh = (id: string) => call('tick', { p_id: id })
export const restBinh = (id: string, away: boolean) => call('rest', { p_id: id, p_away: away })
/** Up to twenty hands before that one, newest first. */
export const binhPast = (id: string, before: number) => rpc<BinhPast[]>('binh_past', { p_id: id, p_before: before })
export const leaveBinh = (id: string) => call('leave', { p_id: id })

/** A code of nine characters starting with 7 belongs to a Bài binh room. */
export const isBinhId = (id: string) => /^7[a-z0-9]{8}$/.test(id)
