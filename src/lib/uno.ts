import type { Hosted } from './host'
import type { Said } from './says'

/** From 0 to 215. The rest after dividing by 54 is the kind: colour * 13 + face, or 52 and 53 for the two wild ones. */
export type Card = number
export type Tint = 0 | 1 | 2 | 3
export const TINTS: Tint[] = [0, 1, 2, 3]
export const TINT_NAMES = ['đỏ', 'vàng', 'xanh lá', 'xanh dương']
export const SKIP = 10, TURN = 11, TWO = 12, WILD = 13, FOUR = 14
export const SEATS = [0, 1, 2, 3, 4, 5, 6, 7]
export const kind = (c: Card) => c % 54
export const tint = (c: Card): Tint | null => (kind(c) < 52 ? Math.floor(kind(c) / 13) as Tint : null)
export const face = (c: Card) => (kind(c) < 52 ? kind(c) % 13 : kind(c) === 52 ? WILD : FOUR)
export const isWild = (c: Card) => kind(c) >= 52
export const worth = (c: Card) => (isWild(c) ? 50 : face(c) >= 10 ? 20 : face(c))
const FACES: Record<number, string> = { [SKIP]: 'Cấm lượt', [TURN]: 'Đổi chiều', [TWO]: 'Cộng 2', [WILD]: 'Đổi màu', [FOUR]: 'Đổi màu cộng 4' }
export const cardName = (c: Card) => (isWild(c) ? FACES[face(c)]! : `${FACES[face(c)] ?? face(c)} ${TINT_NAMES[tint(c)!]}`)

export interface UnoSeat { name: string; bot: boolean; away: boolean; ready: boolean; points: number; wins: number; in: boolean; count: number; called: boolean }
export type Event = { n: number; seat: number } & (
  | { t: 'play'; card: Card; colour: Tint; left: number } | { t: 'draw' | 'take' | 'pass'; count: number } | { t: 'skip' | 'last' } | { t: 'caught'; by: number; count: number } | { t: 'left'; name: string })
export interface UnoResult { seat: number; won: number; names: string[]; bots: boolean[]; had: number[]; hands: (Card[] | null)[] }
export interface UnoRoom extends Hosted {
  id: string; turnMs: number; stack: boolean; until: boolean; status: 'waiting' | 'playing' | 'between'; hand: number; step: number
  seats: (UnoSeat | null)[]; seat: number | null; lapses: number | null
  /** One's own hand, in the order the cards came. */
  cards: Card[] | null
  /** Drawn just now: this card or nothing. `chose` tells everybody that somebody is thinking about one. */
  drawn: Card | null; chose: boolean
  top: Card | null; under: Card[] | null; deck: number; colour: Tint
  /** Cards the one to move has to take, unless they pass them on. */
  due: number
  turn: number | null; dir: 1 | -1
  /** Has one card left and has not said so. */
  naked: number | null; nakedMs: number | null
  elapsedMs: number; nextMs: number | null
  log: Event[]; result: UnoResult | null; past: { hand: number; name: string; won: number }[]
  says: Said[]; version: number
}

/** Whether this card may go on the pile now. The server decides; this is for showing it. */
export function fits(s: Pick<UnoRoom, 'top' | 'colour' | 'due' | 'stack'>, c: Card): boolean {
  if (s.top === null) return false
  if (s.due > 0) return s.stack && (face(c) === FOUR || (face(c) === TWO && face(s.top) !== FOUR))
  return isWild(c) || tint(c) === s.colour || (!isWild(s.top) && face(c) === face(s.top))
}
/** What one can play, given a card just drawn. */
export const choices = (s: UnoRoom): Card[] => (s.status !== 'playing' || s.turn !== s.seat || !s.cards ? [] : s.drawn !== null ? [s.drawn] : s.cards.filter((c) => fits(s, c)))
/** By colour, then by face, with the wild ones last. */
export const sorted = (cards: Card[]) => [...cards].sort((a, b) => kind(a) - kind(b) || a - b)
/** Everybody at the table in the order around it, starting with the seat after `from`. */
export const around = (seats: readonly unknown[], from: number) => SEATS.map((i) => (from + 1 + i) % 8).filter((i) => seats[i] && i !== from)

/** One line of what happened. `who` starts the sentence. */
export function tell(e: Event, who: (seat: number) => string): string {
  const name = who(e.seat), lower = (seat: number) => { const n = who(seat); return n === 'Bạn' ? 'bạn' : n }
  if (e.t === 'play') return `${name} đánh ${cardName(e.card).toLowerCase()}${isWild(e.card) ? `, chọn màu ${TINT_NAMES[e.colour]}` : ''}`
  if (e.t === 'draw') return `${name} rút ${e.count} lá`
  if (e.t === 'take') return `${name} phải rút ${e.count} lá`
  if (e.t === 'pass') return `${name} bỏ lượt`
  if (e.t === 'skip') return `${name} mất lượt`
  if (e.t === 'last') return `${name} hô “Lá cuối!”`
  if (e.t === 'caught') return `${name} quên hô, bị ${lower(e.by)} bắt và rút ${e.count} lá`
  return e.t === 'left' ? `${e.name || 'Một người'} đã rời bàn` : ''
}
