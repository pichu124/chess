import type { Hosted } from './host'
import type { Said } from './says'

/** The pictures, counted as they lie on the mat: three above, three below. */
export type Pic = 0 | 1 | 2 | 3 | 4 | 5
export const PICS: Pic[] = [0, 1, 2, 3, 4, 5]
export const PIC_NAMES = ['Nai', 'Bầu', 'Gà', 'Cá', 'Cua', 'Tôm']
export const SEATS = [0, 1, 2, 3, 4, 5, 6, 7]
/** How long the bowl is shaken at the start of a round. */
export const SHAKE = 2000

export interface CrabSeat { name: string; bot: boolean; away: boolean; ready: boolean; points: number; played: number; since: number }
export interface CrabResult { dice: Pic[]; net: number[]; names: string[]; bots: boolean[]; /** `null`: the app had the bank. */ banker: number | null }
export interface CrabRoom extends Hosted {
  id: string; turnMs: number; most: number; /** 0 the app, 1 everybody in turn, 2 the host. */ bank: 0 | 1 | 2
  status: 'waiting' | 'playing' | 'between'; round: number; step: number
  seats: (CrabSeat | null)[]; seat: number | null; banker: number | null
  /** What lies on the mat: for each seat six amounts. */
  bets: number[][]
  /** Since the round began, until the bowl goes up, until the next round. */
  agoMs: number | null; leftMs: number | null; nextMs: number | null
  result: CrabResult | null; past: { round: number; dice: Pic[]; banker: string | null; net: { name: string; net: number }[] }[]
  says: Said[]; version: number
}

export const sum = (bets: readonly number[]) => bets.reduce((n, b) => n + b, 0)
export const shows = (dice: readonly Pic[], p: Pic) => dice.filter((d) => d === p).length
/** What somebody wins or loses against the bank. The server counts; this is for the guide and the tests. */
export const pays = (dice: readonly Pic[], bets: readonly number[]) => sum(PICS.map((p) => (bets[p] ? bets[p]! * (shows(dice, p) || -1) : 0)))
/** With a chip more on a picture, or as much of it as still fits. */
export const add = (bets: readonly number[], p: Pic, chip: number, most: number) => bets.map((b, i) => (i === p ? b + Math.max(0, Math.min(chip, most - sum(bets))) : b))
/** The same again, as far as the limit allows now. */
export const again = (bets: readonly number[], most: number) => bets.reduce<number[]>((out, b) => [...out, Math.min(b, most - sum(out))], [])
/** The chips on offer: small ones for a small limit. */
export const chipsFor = (most: number) => (most <= 10 ? [1, 2, 5] : most <= 20 ? [1, 2, 5, 10] : most <= 50 ? [1, 5, 10, 20] : [5, 10, 20, 50])
/** "2 cua, 1 tôm": what came up, the most frequent first. */
export const told = (dice: readonly Pic[]) => [...new Set(dice)].sort((a, b) => shows(dice, b) - shows(dice, a) || a - b).map((p) => `${shows(dice, p)} ${PIC_NAMES[p]!.toLowerCase()}`).join(', ')
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')
/** Everybody at the mat in the order around it, starting with the seat after `from`. */
export const around = (seats: readonly unknown[], from: number) => SEATS.map((i) => (from + 1 + i) % 8).filter((i) => seats[i] && i !== from)
