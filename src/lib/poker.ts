import { RoomError, rpc, seatToken } from './online'
import type { Hosted } from './host'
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
/** The same in English, as the poker table calls them. */
export const POKER_KINDS = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'] as const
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

/** Such as "Pair of Ks" or "Full house, 9s over 4s". */
export function pokerName({ kind, by }: Hand): string {
  const [a, b] = by.map(rankName), name = POKER_KINDS[kind]!
  if (kind === 8 && by[0] === 12) return 'Royal flush'
  return kind === 0 ? `High card ${a}` : kind === 1 ? `Pair of ${a}s` : kind === 2 ? `Two pair, ${a}s and ${b}s` : kind === 6 ? `Full house, ${a}s over ${b}s` : kind === 3 || kind === 7 ? `${name}, ${a}s` : `${name}, ${a} high`
}

export interface PokerSeat { name: string; stack: number; bet: number; dealt: boolean; live: boolean; away: boolean; gone: boolean; did: Did | null }
export type Did = 'small' | 'big' | 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin'
/** Seat, action, chips in on that street by then, cards on the board. */
export type PokerAct = [number, Did, number, number]
const WORDS: Record<Did, string> = { small: 'Small blind', big: 'Big blind', fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise', allin: 'All-in' }
/** What poker players call a bet by how many came before it on that street: Bet, Raise, 3-bet, 4-bet. The big blind is the first before the flop. */
export const betName = (before: number) => (before === 0 ? 'Bet' : before === 1 ? 'Raise' : `${before + 1}-bet`)
/** The name of each action of one street, and how many bets there have been. */
export function namesOf(acts: readonly PokerAct[]): { names: string[]; bets: number } {
  let bets = 0, top = 0
  const names = acts.map(([, did, to]) => {
    const up = to > top, name = did === 'raise' || did === 'bet' ? betName(bets) : WORDS[did]
    // A small blind is only half a bet, and calling never adds one, not even all in.
    if (up && did !== 'small' && did !== 'call') bets++
    top = Math.max(top, to)
    return name
  })
  return { names, bets }
}
export const didName = (did: Did) => WORDS[did]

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
export interface PokerRoom extends Hosted {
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
  /** What was done on this street so far. */
  acts: PokerAct[]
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
/** Where the sliders for a new table stop. Anything in between can be typed. */
export const START_STOPS = [20, 50, 100, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000, 15000, 20000, 30000, 50000, 75000, 100000]
export const SMALL_STOPS = [1, 2, 3, 5, 10, 15, 20, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500]
export interface Stakes { start: number; big: number }
const within = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)))
/** The server wants ten big blinds or more to sit down with: whichever amount was just chosen stays, and the other follows if it has to. */
export const withStart = (s: Stakes, n: number): Stakes => { const start = within(n, 20, 100000); return { start, big: Math.min(s.big, Math.floor(start / 20) * 2) } }
/** The big blind is always twice the small one. */
export const withSmall = (s: Stakes, n: number): Stakes => { const big = within(n, 1, 500) * 2; return { start: Math.max(s.start, big * 10), big } }
/** One of the four quick amounts: a share of the pot in percent, counted after calling, or a number of big blinds. */
export interface BetSize { n: number; of: 'pot' | 'bb' }
export const BET_SIZES: BetSize[] = [{ n: 33, of: 'pot' }, { n: 50, of: 'pot' }, { n: 75, of: 'pot' }, { n: 100, of: 'pot' }]
export const MOST_OF = { pot: 500, bb: 200 }
const goodSize = (x: unknown): x is BetSize => { const b = x as BetSize; return !!b && (b.of === 'pot' || b.of === 'bb') && typeof b.n === 'number' && b.n > 0 && b.n <= MOST_OF[b.of] }
/** Whatever was saved, always four. */
export const betSizes = (saved: readonly unknown[]): BetSize[] => (saved.length === 4 && saved.every(goodSize) ? saved as BetSize[] : BET_SIZES)
export const sizeName = ({ n, of }: BetSize) => (of === 'bb' ? `${n.toLocaleString('vi-VN')} BB` : n === 100 ? 'Pot' : `${n}%`)
/** Where each of them leads right now. `to` is null when that is less than allowed or takes everything one has. */
export function sizes(s: Pick<PokerRoom, 'pot' | 'level' | 'can' | 'big'>, wanted: readonly BetSize[]): { label: string; to: number | null }[] {
  const { call: owe, min, max } = s.can!
  return wanted.map((b) => {
    const to = b.of === 'bb' ? Math.round(b.n * s.big) : s.level + Math.round((s.pot + owe) * b.n / 100)
    return { label: sizeName(b), to: min === null || to < min || to >= max ? null : to }
  })
}
/** Seats going round to the left, starting with the one at the bottom of the screen. */
export const around = (bottom: number) => Array.from({ length: 8 }, (_, i) => (bottom + i) % 8)

/** One hand as the journal keeps it: what this person saw of it. Lists are by seat, null for those not dealt in. */
export interface PokerHand {
  hand: number; big: number; button: number; board: Card[]
  acts: PokerAct[]
  result: PokerResult; names: (string | null)[]
  /** What each one had before the hand, and what they put in. */
  stacks: (number | null)[]; paid: number[]
  at: string; seat: number; cards: Card[]
}
/** Up to thirty hands before that one, newest first, with no more than the table heard at the time. */
export const pokerPast = (id: string, before: number) => rpc<PokerRoom['past']>('poker_past', { p_id: id, p_before: before })
export const pokerHands = (id: string, after: number) => rpc<PokerHand[]>('poker_hands', { p_id: id, p_token: seatToken(), p_after: after })
export const netOf = (h: PokerHand, seat = h.seat) => h.result.won[seat]! - h.paid[seat]!
