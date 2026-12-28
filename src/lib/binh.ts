import { MET } from './binhMet'
import { type Card, handOf, rank, suit } from './poker'

/** Thirteen cards as laid out: five for the strongest row, five for the middle one, three for the last. */
export type Lay = Card[]
export const ROWS = [[0, 5], [5, 10], [10, 13]] as const
export const ROW_NAMES = ['Chi đầu', 'Chi giữa', 'Chi cuối'] as const
export const rowOf = (at: number) => (at < 5 ? 0 : at < 10 ? 1 : 2)
export const rowsOf = (lay: Lay) => ROWS.map(([a, b]) => lay.slice(a, b))

/** How strong three or five cards are, as one number that also compares across both sizes. The server counts the same way (poker_score). */
export function weigh(cards: readonly Card[]): number {
  const n = new Array<number>(13).fill(0)
  let flush = cards.length === 5
  for (const c of cards) { n[rank(c)]!++; if (suit(c) !== suit(cards[0]!)) flush = false }
  const by: number[] = []
  for (let times = 4; times > 0; times--) for (let r = 12; r >= 0; r--) if (n[r] === times) by.push(r)
  const most = n[by[0]!]!, next = by.length > 1 ? n[by[1]!]! : 0
  let kind = most === 4 ? 7 : most === 3 ? (next === 2 ? 6 : 3) : most === 2 ? (next === 2 ? 2 : 1) : 0
  if (kind === 0 && cards.length === 5) {
    const wheel = by[0] === 12 && by[1] === 3, straight = wheel || by[0]! - by[4]! === 4
    if (straight) { kind = flush ? 8 : 4; by.splice(0, 5, wheel ? 3 : by[0]!) } else if (flush) kind = 5
  }
  let total = kind
  for (let i = 0; i < 5; i++) total = total * 13 + (by[i] ?? 0)
  return total
}
const UNIT = 13 ** 5
const kindOf = (weight: number) => Math.floor(weight / UNIT)

/** What wins how many points. People count differently, so each table can have its own; the server keeps them in this order too. Any other row counts one.
 *  First row: four of a kind, straight flush. Second: full house, four of a kind, straight flush. Last: three of a kind.
 *  How often all three rows count, and all three of rows in the wrong order. Then the hands that win as dealt, as in WHITES, and last what each ace earns from everybody, 0 for nothing. */
export type Pay = readonly number[]
export const PAY: Pay = [4, 5, 2, 8, 10, 3, 2, 2, 26, 13, 6, 6, 6, 1]
/** Nothing but the rows: a hand that wins as dealt counts as all three. */
export const PLAIN: Pay = [1, 1, 1, 1, 1, 1, 1, 1, 3, 3, 3, 3, 3, 0]
export const SWEEP = 6, FOUL = 7, FIRST_WHITE = 8, ACE = 13, MOST = 99
export const samePay = (a: Pay, b: Pay) => PAY.every((_, i) => (a[i] ?? 0) === (b[i] ?? 0))
export const isPay = (p: unknown): p is Pay => Array.isArray(p) && p.length === PAY.length && p.every((n, i) => Number.isInteger(n) && n >= (i === ACE ? 0 : 1) && n <= (i === SWEEP || i === FOUL ? 3 : MOST))
/** Points from before aces counted have thirteen numbers. They go on as they were, or with `ace` for what comes next. */
export const grown = (p: unknown, ace = 0): unknown => (Array.isArray(p) && p.length === ACE ? [...p, samePay(p, PLAIN) ? 0 : ace] : p)
/** What a row is worth when it wins: rare hands count for more than one. */
export const worth = (row: number, kind: number, pay: Pay = PAY) => (row === 0 ? (kind === 8 ? pay[1]! : kind === 7 ? pay[0]! : 1) : row === 1 ? (kind === 8 ? pay[4]! : kind === 7 ? pay[3]! : kind === 6 ? pay[2]! : 1) : kind === 3 ? pay[5]! : 1)
/** Rows in the wrong order: a later one beats the one before it. */
export function foul(lay: Lay): boolean {
  const [a, b, c] = rowsOf(lay).map(weigh)
  return a! < b! || b! < c!
}

export type White = 'royal' | 'dragon' | 'pairs' | 'flushes' | 'straights'
/** Hands that win as they are dealt. */
export const WHITES: Record<White, { name: string; about: string }> = {
  royal: { name: 'Sảnh rồng đồng chất', about: 'Đủ 13 số từ 2 đến A, cùng một chất' },
  dragon: { name: 'Sảnh rồng', about: 'Đủ 13 số từ 2 đến A' },
  pairs: { name: 'Sáu đôi', about: 'Sáu đôi và một lá lẻ' },
  flushes: { name: 'Ba thùng', about: 'Cả ba chi đều cùng chất' },
  straights: { name: 'Ba sảnh', about: 'Cả ba chi đều là các số liền nhau' },
}
const whitePoints = (kind: White, pay: Pay) => pay[FIRST_WHITE + Object.keys(WHITES).indexOf(kind)]!
const runs = (size: number) => Array.from({ length: 14 - size + 1 }, (_, low) => Array.from({ length: size }, (_, i) => (low + i + 12) % 13).reverse())
const FIVES = runs(5), THREES = runs(3)
/** The winning hand among thirteen cards, laid out to show it. Of several, the one that pays most here. */
export const whiteOf = (cards: readonly Card[], pay: Pay = PAY) => whitesOf(cards).reduce<{ kind: White; lay: Lay } | null>((a, b) => (a && whitePoints(a.kind, pay) >= whitePoints(b.kind, pay) ? a : b), null)
function whitesOf(cards: readonly Card[]): { kind: White; lay: Lay }[] {
  const found: { kind: White; lay: Lay }[] = []
  const down = [...cards].sort((a, b) => b - a), of = (r: number) => down.filter((c) => rank(c) === r), n = Array.from({ length: 13 }, (_, r) => of(r).length)
  if (n.every((x) => x === 1)) found.push({ kind: down.every((c) => suit(c) === suit(down[0]!)) ? 'royal' : 'dragon', lay: down })
  if (n.reduce((t, x) => t + (x >> 1), 0) === 6) {
    const odd = down.find((c) => n[rank(c)]! % 2 && c === of(rank(c)).at(-1))!
    found.push({ kind: 'pairs', lay: [...down.filter((c) => c !== odd), odd] })
  }
  const suits = [0, 1, 2, 3].map((s) => down.filter((c) => suit(c) === s)).sort((a, b) => b.length - a.length)
  if (suits.every((l) => [0, 3, 5, 8, 10, 13].includes(l.length))) {
    const fives: Card[][] = []
    let three: Card[] = []
    for (const l of suits) { let at = 0; while (l.length - at >= 5) { fives.push(l.slice(at, at + 5)); at += 5 } if (at < l.length) three = l.slice(at) }
    fives.sort((a, b) => weigh(b) - weigh(a))
    found.push({ kind: 'flushes', lay: [...fives.flat(), ...three] })
  }
  // Highest first, so that the strongest row comes out in front.
  for (let a = FIVES.length - 1; a >= 0; a--) for (let b = a; b >= 0; b--) for (let c = THREES.length - 1; c >= 0; c--) {
    const want = [...FIVES[a]!, ...FIVES[b]!, ...THREES[c]!]
    if (!n.every((x, r) => x === want.filter((w) => w === r).length)) continue
    const left = [...down]
    found.push({ kind: 'straights', lay: want.map((r) => left.splice(left.findIndex((x) => rank(x) === r), 1)[0]!) })
    return found
  }
  return found
}

/** What one player gets from another: by row, then what comes on top for winning all three or for a hand that wins as dealt, then for aces. */
export interface Duel { rows: [number, number, number]; extra: number; aces: number; total: number; why: 'white' | 'foul' | 'sweep' | null }
interface Side { white: number; aces: number; foul: boolean; rows: number[] }
const sideOf = (lay: Lay, pay: Pay): Side => { const w = whiteOf(lay, pay); return { aces: lay.filter((c) => rank(c) === 12).length, white: w ? whitePoints(w.kind, pay) : 0, foul: !w && foul(lay), rows: rowsOf(lay).map(weigh) } }
function against(a: Side, b: Side, pay: Pay): Duel {
  // Aces count whatever else happens, and are never doubled.
  const d = fight(a, b, pay), aces = (a.aces - b.aces) * (pay[ACE] ?? 0)
  return { ...d, aces, total: d.total + aces }
}
function fight(a: Side, b: Side, pay: Pay): Omit<Duel, 'aces'> {
  if (a.white || b.white) { const total = a.white === b.white ? 0 : a.white > b.white ? a.white : -b.white; return { rows: [0, 0, 0], extra: total, total, why: 'white' } }
  if (a.foul && b.foul) return { rows: [0, 0, 0], extra: 0, total: 0, why: 'foul' }
  const rows = [0, 1, 2].map((i) => {
    const x = a.rows[i]!, y = b.rows[i]!, sign = a.foul ? -1 : b.foul ? 1 : Math.sign(x - y)
    return sign && sign * worth(i, kindOf(sign > 0 ? x : y), pay)
  }) as Duel['rows']
  const sum = rows[0] + rows[1] + rows[2], sweep = rows.every((x) => x > 0) || rows.every((x) => x < 0)
  const wrong = a.foul || b.foul, total = wrong ? sum * pay[FOUL]! : sweep ? sum * pay[SWEEP]! : sum
  return { rows, extra: total - sum, total, why: wrong ? 'foul' : sweep ? 'sweep' : null }
}
export interface Settled {
  net: number[]
  /** Added up over all others: each row, then what comes on top, then aces. */
  parts: [number, number, number, number, number][]
  duels: (Duel | null)[][]
}
/** Everybody against everybody. Seats without cards are null. What one wins another loses, so it always adds up to nothing. */
export function settle(lays: (Lay | null)[], pay: Pay = PAY): Settled {
  const sides = lays.map((l) => l && sideOf(l, pay)), duels = sides.map((a, i) => sides.map((b, j) => (a && b && i !== j ? against(a, b, pay) : null)))
  const sum = (l: (Duel | null)[], of: (d: Duel) => number) => l.reduce((t, d) => t + (d ? of(d) : 0), 0)
  return { net: duels.map((l) => sum(l, (d) => d.total)), parts: duels.map((l) => [sum(l, (d) => d.rows[0]), sum(l, (d) => d.rows[1]), sum(l, (d) => d.rows[2]), sum(l, (d) => d.extra), sum(l, (d) => d.aces)]), duels }
}

/** The cards of each row in the order people read them: what makes the hand first. */
export const tidy = (lay: Lay): Lay => rowsOf(lay).flatMap((row) => { const { used } = handOf(row); return [...used, ...row.filter((c) => !used.includes(c))] })
export const byRank = (cards: readonly Card[]) => [...cards].sort((a, b) => b - a)
export const bySuit = (cards: readonly Card[]) => [...cards].sort((a, b) => suit(a) - suit(b) || b - a)
export const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`

export function dealCards(players: number, random = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32): Card[][] {
  const deck = Array.from({ length: 52 }, (_, i) => i)
  for (let i = 51; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [deck[i], deck[j]] = [deck[j]!, deck[i]!] }
  return Array.from({ length: players }, (_, p) => deck.slice(p * 13, p * 13 + 13))
}

export const BINH_LEVELS = [{ value: 1, label: 'Dễ' }, { value: 2, label: 'Khó' }]
export interface Met { rows: number[]; ranks: number[] }
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
/** Hands written as in binhMet.ts, and read from there. */
export const metAs = (lay: Lay) => lay.map((c) => LETTERS[c]).join('')
export const readMet = (text: string): Met[] => Array.from({ length: text.length / 13 }, (_, i) => {
  const lay = [...text.slice(i * 13, i * 13 + 13)].map((c) => LETTERS.indexOf(c)), ranks = new Array<number>(13).fill(0)
  for (const c of lay) ranks[rank(c)]!++
  return { rows: rowsOf(lay).map(weigh), ranks }
})
let usual: Met[] | null = null
const CHOOSE = [[1, 0, 0, 0, 0], [1, 1, 0, 0, 0], [1, 2, 1, 0, 0], [1, 3, 3, 1, 0], [1, 4, 6, 4, 1]]
/** How much likelier a hand is, or less, for others once one holds these ranks oneself. */
const likely = (mine: number[], ranks: number[]) => ranks.reduce((t, n, r) => (n ? t * CHOOSE[4 - mine[r]!]![n]! / CHOOSE[4]![n]! : t), 1)

const BITS = Array.from({ length: 8192 }, (_, m) => { let n = 0; for (let x = m; x; x &= x - 1) n++; return n })
const THIRTEEN = 8191
const SETS5 = BITS.flatMap((n, m) => (n === 5 ? [m] : [])), SETS3 = BITS.flatMap((n, m) => (n === 3 ? [m] : []))
const CLOSE = 800

/** Lays out thirteen cards. The easy machine makes the first row as strong as it can, then the next, the way beginners do.
 *  The hard one looks at all 72,072 ways, first by how often each row would win on its own, then plays the best of them against the hands it expects to meet. */
export function arrange(cards: readonly Card[], level = 2, pay: Pay = PAY, met = (usual ??= readMet(MET))): Lay {
  const white = whiteOf(cards, pay)
  if (white) return white.lay
  const pick = (m: number) => cards.filter((_, i) => m & (1 << i))
  const weight = new Float64Array(8192)
  for (const m of SETS5) weight[m] = weigh(pick(m))
  for (const m of SETS3) weight[m] = weigh(pick(m))
  const ways = function* () {
    for (const a of SETS5) {
      const rest = THIRTEEN ^ a
      // All fives within the eight cards left.
      for (let b = rest; b; b = (b - 1) & rest) if (BITS[b] === 5 && weight[b]! <= weight[a]! && weight[rest ^ b]! <= weight[b]!) yield [a, b, rest ^ b] as const
    }
  }
  if (level === 1) {
    let best: readonly number[] = []
    for (const w of ways()) { const d = best.length ? weight[w[0]!]! - weight[best[0]!]! || weight[w[1]!]! - weight[best[1]!]! || weight[w[2]!]! - weight[best[2]!]! : 1; if (d > 0) best = w }
    return tidy(best.flatMap(pick))
  }
  const ranks = new Array<number>(13).fill(0)
  for (const c of cards) ranks[rank(c)]!++
  const others = met.map((m) => ({ rows: m.rows, part: likely(ranks, m.ranks) })).filter((m) => m.part > 0), all = others.reduce((t, m) => t + m.part, 0)
  const alone = [SETS5, SETS5, SETS3].map((sets, row) => {
    const sorted = others.map((m) => ({ w: m.rows[row]!, part: m.part / all })).sort((a, b) => a.w - b.w), out = new Float64Array(8192)
    let sum = 0
    const below = sorted.map((m) => (sum += m.part) - m.part / 2)
    for (const m of sets) {
      let lo = 0, hi = sorted.length
      while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid]!.w < weight[m]!) lo = mid + 1; else hi = mid }
      out[m] = (lo < below.length ? below[lo]! : 1) * (worth(row, kindOf(weight[m]!), pay) + 1)
    }
    return out
  })
  const foes = Float64Array.from(others.flatMap((m) => [...m.rows, ...m.rows.map((w, i) => worth(i, kindOf(w), pay)), m.part])), sweep = pay[SWEEP]!
  // Ways that differ only in cards that never matter count once.
  const seen = new Map<string, { value: number; way: readonly [number, number, number] }>()
  let floor = -Infinity
  for (const way of ways()) {
    const value = alone[0]![way[0]]! + alone[1]![way[1]]! + alone[2]![way[2]]!
    if (value <= floor) continue
    seen.set(way.map((m) => weight[m]).join(), { value, way })
    if (seen.size > CLOSE * 4) { const kept = [...seen].sort((a, b) => b[1].value - a[1].value).slice(0, CLOSE); seen.clear(); for (const [k, v] of kept) seen.set(k, v); floor = kept.at(-1)![1].value }
  }
  let best = -Infinity, choice: readonly number[] = []
  for (const { value, way } of [...seen.values()].sort((a, b) => b.value - a.value).slice(0, CLOSE)) {
    const x = weight[way[0]]!, y = weight[way[1]]!, z = weight[way[2]]!, wx = worth(0, kindOf(x), pay), wy = worth(1, kindOf(y), pay), wz = worth(2, kindOf(z), pay)
    // The other sum settles what these hands leave equal. Below is `fight`, written out because it runs a million times.
    let sum = value / 1000
    for (let i = 0; i < foes.length; i += 7) {
      const a = foes[i]!, b = foes[i + 1]!, c = foes[i + 2]!
      const n = (x > a ? wx : x < a ? -foes[i + 3]! : 0) + (y > b ? wy : y < b ? -foes[i + 4]! : 0) + (z > c ? wz : z < c ? -foes[i + 5]! : 0)
      sum += ((x > a && y > b && z > c) || (x < a && y < b && z < c) ? n * sweep : n) * foes[i + 6]!
    }
    if (sum > best) { best = sum; choice = way }
  }
  return tidy(choice.flatMap(pick))
}
