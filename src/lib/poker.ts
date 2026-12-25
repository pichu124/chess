import { RoomError, rpc, seatToken } from './online'
import type { Said } from './says'

/** rank * 4 + suit; rank 0 is the two, 12 the ace. */
export type Card = number
export const rank = (c: Card) => c >> 2
export const suit = (c: Card) => c & 3
export const SUITS = ['Bích', 'Cơ', 'Rô', 'Chuồn'] as const
export const rankName = (r: number) => (r < 9 ? String(r + 2) : 'JQKA'[r - 9]!)
export const cardName = (c: Card) => `${rankName(rank(c))} ${SUITS[suit(c)]!.toLowerCase()}`
/** 'Ah' or 'Td', for tests and examples. */
export const card = (s: string): Card => '23456789TJQKA'.indexOf(s[0]!) * 4 + 'shdc'.indexOf(s[1]!)
export const cards = (s: string): Card[] => s.split(' ').map(card)

export const KINDS = ['Mậu thầu', 'Đôi', 'Hai đôi', 'Sám cô', 'Sảnh', 'Thùng', 'Cù lũ', 'Tứ quý', 'Thùng phá sảnh'] as const
export interface Hand {
  /** Place in KINDS; more is better. */
  kind: number
  /** What decides between two hands of one kind, most important first. */
  by: number[]
  /** The cards that make it, up to five. */
  used: Card[]
}
/** The best hand in two to seven cards. With fewer than five it is what one holds so far. */
export function handOf(all: readonly Card[]): Hand {
  const sorted = [...all].sort((a, b) => b - a)
  const of = (r: number) => sorted.filter((c) => rank(c) === r)
  const run = (from: readonly Card[]): Card[] | null => {
    for (let top = 12; top >= 3; top--) {
      const five = [0, 1, 2, 3, 4].map((d) => from.find((c) => rank(c) === (top - d + 13) % 13))
      if (five.every((c) => c !== undefined)) return five as Card[]
    }
    return null
  }
  const suited = [0, 1, 2, 3].map((s) => sorted.filter((c) => suit(c) === s)).find((l) => l.length >= 5)
  const straightFlush = suited && run(suited)
  if (straightFlush) return { kind: 8, by: [rank(straightFlush[0]!)], used: straightFlush }
  const ranks = [...new Set(sorted.map(rank))], times = (n: number) => ranks.filter((r) => of(r).length >= n)
  const fill = (kind: number, main: number[], used: Card[]): Hand => {
    const rest = sorted.filter((c) => !main.includes(rank(c))).slice(0, 5 - used.length)
    return { kind, by: [...main, ...rest.map(rank)], used: [...used, ...rest] }
  }
  const [four] = times(4), [three] = times(3)
  if (four !== undefined) return fill(7, [four], of(four))
  const under = times(2).filter((r) => r !== three)
  if (three !== undefined && under.length) return { kind: 6, by: [three, under[0]!], used: [...of(three), ...of(under[0]!).slice(0, 2)] }
  if (suited) return { kind: 5, by: suited.slice(0, 5).map(rank), used: suited.slice(0, 5) }
  const straight = run(sorted)
  if (straight) return { kind: 4, by: [rank(straight[0]!)], used: straight }
  if (three !== undefined) return fill(3, [three], of(three))
  if (under.length > 1) return fill(2, under.slice(0, 2), [...of(under[0]!), ...of(under[1]!)])
  if (under.length) return fill(1, [under[0]!], of(under[0]!))
  return fill(0, [], [])
}
/** Such as "Đôi K" or "Cù lũ 9 và 4". */
export function handName({ kind, by }: Hand): string {
  const [a, b] = by.map(rankName), name = KINDS[kind]!
  if (kind === 8 && by[0] === 12) return 'Thùng phá sảnh lớn nhất'
  if (kind === 2 || kind === 6) return `${name} ${a} và ${b}`
  if (kind === 1 || kind === 3 || kind === 7) return `${name} ${a}`
  return kind === 0 ? `${name}, cao nhất ${a}` : `${name} đến ${a}`
}

export interface PokerSeat { name: string; stack: number; bet: number; dealt: boolean; live: boolean; away: boolean; gone: boolean; did: Did | null }
export type Did = 'small' | 'big' | 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin'
export interface PokerResult {
  showdown: boolean
  /** How many cards lay on the table when the betting ended. */
  from: number
  pots: { amount: number; winners: number[] }[]
  won: number[]
  back: { seat: number; amount: number } | null
  shown: Record<string, Card[]>
  names: string[]
}
export interface PokerRoom {
  id: string; start: number; big: number; turnMs: number; status: 'waiting' | 'playing' | 'between'; hand: number; step: number
  seat: number | null; button: number | null; side: number | null; board: Card[]; pot: number; level: number
  elapsedMs: number; limitMs: number
  /** Until the next hand; null when too few people are ready for one. */
  nextMs: number | null
  seats: (PokerSeat | null)[]
  /** One's own two cards. */
  cards: Card[] | null
  lapses: number | null
  /** On one's turn: what calling costs, and the least and most to raise to. No `min`: raising is not allowed. */
  can: { call: number; min: number | null; max: number } | null
  result: PokerResult | null
  past: { hand: number; won: { name: string; amount: number; kind: number | null }[] }[]
  book: { name: string; hands: number; net: number; seat: number | null; me: boolean | null }[]
  says: Said[]; version: number
}
export { RoomError }

const call = (name: string, args: Record<string, unknown>) => rpc<PokerRoom>(`poker_${name}`, { ...args, p_token: seatToken() })
/** Opens a table without sitting down: a seat is chosen at the table. */
export const createPoker = (start: number, big: number, turn: number) => call('create', { p_name: '', p_start: start, p_big: big, p_turn: turn, p_sit: false })
/** Sits down in that seat, or wherever there is room. Before the first hand it also changes seats. */
export const joinPoker = (id: string, name: string, seat: number | null = null) => call('join', { p_id: id, p_name: name, ...(seat === null ? {} : { p_seat: seat }) })
export const pokerState = (id: string) => call('state', { p_id: id })
export const startPoker = (id: string) => call('start', { p_id: id })
export const tickPoker = (id: string) => call('tick', { p_id: id })
export const restPoker = (id: string, away: boolean) => call('rest', { p_id: id, p_away: away })
export const refillPoker = (id: string) => call('refill', { p_id: id })
export const leavePoker = (id: string) => call('leave', { p_id: id })
export interface Act { hand: number; step: number; move: 'fold' | 'check' | 'call' | 'raise'; to?: number }
export const actPoker = (id: string, a: Act) => call('act', { p_id: id, p_hand: a.hand, p_step: a.step, p_move: a.move, p_to: a.to ?? null })

/** A code of nine characters starting with 5 belongs to a poker table. */
export const isPokerId = (id: string) => /^5[a-z0-9]{8}$/.test(id)
export const chips = (n: number) => n.toLocaleString('vi-VN')
/** The usual sizes to raise to, kept within what is allowed: half the pot and the pot, counted after calling. */
export function sizes(s: Pick<PokerRoom, 'pot' | 'level' | 'can' | 'big'>): { label: string; to: number }[] {
  const { call: owe, min, max } = s.can!
  if (min === null) return []
  const at = (share: number) => Math.min(max, Math.max(min, s.level + Math.round((s.pot + owe) * share)))
  const list = [{ label: 'Ít nhất', to: min }, { label: 'Nửa hũ', to: at(.5) }, { label: 'Cả hũ', to: at(1) }, { label: 'Tất tay', to: max }]
  return list.filter((x, i) => x.label === 'Tất tay' || (x.to < max && !list.slice(0, i).some((y) => y.to === x.to)))
}
/** Seats going round to the left, starting with the one at the bottom of the screen. */
export const around = (bottom: number) => Array.from({ length: 8 }, (_, i) => (bottom + i) % 8)

/** One hand as the journal keeps it: what this person saw of it. Lists are by seat, null for those not dealt in. */
export interface PokerHand {
  hand: number; big: number; button: number; board: Card[]
  /** Seat, action, chips in on that street by then, cards on the board. */
  acts: [number, Did, number, number][]
  result: PokerResult; names: (string | null)[]
  /** What each one had before the hand, and what they put in. */
  stacks: (number | null)[]; paid: number[]
  at: string; seat: number; cards: Card[]
}
export const pokerHands = (id: string, after: number) => rpc<PokerHand[]>('poker_hands', { p_id: id, p_token: seatToken(), p_after: after })
export const netOf = (h: PokerHand, seat = h.seat) => h.result.won[seat]! - h.paid[seat]!
