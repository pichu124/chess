// The island of Khai Hoang: 19 hexagons, the corners where villages stand and the edges where roads run.
// The server keeps the same map (land_corners and land_roads) and decides everything; this side only draws and points out what is allowed.
import type { Finish, Hosted } from './host'
import type { Said } from './says'

export type Seat = 0 | 1 | 2 | 3
export const SEATS: Seat[] = [0, 1, 2, 3]
export const SEAT_NAMES = ['Đỏ', 'Xanh', 'Tím', 'Trắng']
/** Goods count from 0 here; a tile is the good plus one, and 0 is the dry land that yields nothing. */
export const GOODS = ['Gỗ', 'Gạch', 'Lúa', 'Trâu', 'Đá'], TILES = ['Đất hoang', 'Rừng', 'Lò gạch', 'Ruộng lúa', 'Đồng cỏ', 'Núi đá']
export type Five = [number, number, number, number, number]
export const COST = { road: [1, 1, 0, 0, 0], home: [1, 1, 1, 1, 0], town: [0, 0, 2, 0, 3], card: [0, 0, 1, 1, 1] } satisfies Record<string, Five>
export const none = (): Five => [0, 0, 0, 0, 0]
export const total = (f: readonly number[]) => f.reduce((a, b) => a + b, 0)
export const covers = (hand: readonly number[], cost: readonly number[]) => cost.every((n, i) => hand[i]! >= n)
export const listed = (f: readonly number[]) => f.flatMap((n, i) => (n ? [`${n} ${GOODS[i]!.toLowerCase()}`] : [])).join(', ')

/** Lengths: an edge is 20 long. */
export interface Spot { x: number; y: number }
export interface Corner extends Spot { hexes: number[]; near: number[]; roads: number[]; port: number | null }
export interface Road extends Spot { a: number; b: number; turn: number }
const X = 10 * Math.sqrt(3), Y = 10
function chart() {
  const grid: [number, number][] = [3, 4, 5, 4, 3].flatMap((n, row) => Array.from({ length: n }, (_, i): [number, number] => [(i - (n - 1) / 2) * 2, (row - 2) * 3]))
  const round: [number, number][] = [[0, -2], [1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1]]
  const key = (x: number, y: number) => `${x},${y}`, spots = new Map<string, [number, number]>()
  for (const [x, y] of grid) for (const [dx, dy] of round) spots.set(key(x + dx, y + dy), [x + dx, y + dy])
  const order = [...spots.values()].sort((p, q) => p[1] - q[1] || p[0] - q[0]), id = new Map(order.map(([x, y], i) => [key(x, y), i]))
  const hexes = grid.map(([x, y]) => ({ x: x * X, y: y * Y, corners: round.map(([dx, dy]) => id.get(key(x + dx, y + dy))!) }))
  const pairs = new Map<string, [number, number]>()
  for (const h of hexes) h.corners.forEach((c, i) => { const d = h.corners[(i + 1) % 6]!, p: [number, number] = [Math.min(c, d), Math.max(c, d)]; pairs.set(p.join(), p) })
  const ends = [...pairs.values()].sort((p, q) => p[0] - q[0] || p[1] - q[1]), at = (i: number) => ({ x: order[i]![0] * X, y: order[i]![1] * Y })
  const roads: Road[] = ends.map(([a, b]) => { const p = at(a), q = at(b); return { a, b, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, turn: (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI } })
  const corners: Corner[] = order.map((_, i) => ({ ...at(i), hexes: hexes.flatMap((h, n) => (h.corners.includes(i) ? [n] : [])), near: roads.flatMap((r) => (r.a === i ? [r.b] : r.b === i ? [r.a] : [])), roads: roads.flatMap((r, n) => (r.a === i || r.b === i ? [n] : [])), port: null }))
  // The shore, once around; a jetty at every third or fourth edge.
  const inland = (r: Road) => corners[r.a]!.hexes.filter((h) => corners[r.b]!.hexes.includes(h)).length
  const shore = roads.flatMap((r, i) => (inland(r) === 1 ? [i] : [])).sort((p, q) => Math.atan2(roads[p]!.y, roads[p]!.x) - Math.atan2(roads[q]!.y, roads[q]!.x))
  const ports = [0, 3, 6, 10, 13, 16, 20, 23, 26].map((n) => shore[n]!)
  ports.forEach((r, n) => { corners[roads[r]!.a]!.port = n; corners[roads[r]!.b]!.port = n })
  return { hexes, corners, roads, ports }
}
export const MAP = chart()

/** How many of the 36 rolls of two dice bring this number. */
export const pips = (chip: number) => (chip ? 6 - Math.abs(7 - chip) : 0)

/** 1 Lính gác, 2 Điểm thắng, 3 Mở đường, 4 Được mùa, 5 Gom hàng: cards count from 0 in the lists. */
export const CARDS = [
  { name: 'Lính gác', about: 'Dời tướng cướp sang ô khác và lấy trộm 1 lá. Người đầu tiên dùng đủ 3 lính gác được 2 điểm.' },
  { name: 'Điểm thắng', about: 'Tự cộng 1 điểm. Người khác không biết cho đến khi ván kết thúc.' },
  { name: 'Mở đường', about: 'Xây 2 đoạn đường không tốn tài nguyên.' },
  { name: 'Được mùa', about: 'Lấy 2 tài nguyên bất kỳ từ kho.' },
  { name: 'Gom hàng', about: 'Chọn 1 loại tài nguyên. Mọi người phải đưa hết loại đó cho bạn.' },
]

export interface LandSeat { name: string; bot: boolean; away: boolean; lapses: number; wins: number; hand: number; cards: number; knights: number; road: number; points: number }
export type Phase = 'home' | 'road' | 'roll' | 'drop' | 'robber' | 'main' | 'roads'
export interface Offer { n: number; give: Five; want: Five; answers: (boolean | null)[] }
/** What happened, for the journal and for showing it. `by` and `from` are seats. */
export type LandEvent = { n: number; by: Seat } & (
  | { t: 'home'; at: number; got?: Five } | { t: 'road'; at: number } | { t: 'town'; at: number }
  | { t: 'roll'; dice: [number, number]; got: Five[] } | { t: 'drop'; cards: Five }
  | { t: 'rob'; at: number; from: Seat | null; good?: number }
  | { t: 'buy'; card?: number } | { t: 'card'; card: number; good?: number; got?: Five; lost?: number[] }
  | { t: 'bank'; give: Five; want: Five } | { t: 'deal'; with: Seat; give: Five; want: Five }
  | { t: 'longest' | 'army'; } | { t: 'end' })
export interface LandRoom extends Hosted {
  id: string; turnMs: number; goal: number; board: number; status: 'waiting' | 'playing' | 'over'; game: number
  plays: boolean[]; seats: (LandSeat | null)[]
  tiles: number[]; chips: number[]; ports: number[]; robber: number | null
  /** 0 for nobody, seat + 1 for a village and seat + 11 for a town; roads are seat + 1. */
  homes: number[]; roads: number[]
  hand: Five | null; cards: Five | null; fresh: Five | null; bank: Five; deck: number
  phase: Phase; side: Seat; step: number; spot: number | null; dice: [number, number] | null; rolled: boolean; used: boolean; free: number; owes: number[]
  longest: Seat | null; army: Seat | null; offer: Offer | null
  elapsedMs: number; limitMs: number; winner: Seat | null
  result: { names: string[]; points: number[]; secret: number[] } | null
  /** Since seats change hands after a game. */
  finish?: Finish | null
  log: LandEvent[]; noted: number; seat: Seat | null; says: Said[]; version: number
}

type Ground = Pick<LandRoom, 'homes' | 'roads'>
export const ownerOf = (home: number): Seat | null => (home ? (((home % 10) - 1) as Seat) : null)
export const isTown = (home: number) => home > 10
export function homeSpots(g: Ground, me: Seat, free = false): number[] {
  return MAP.corners.flatMap((c, i) => (!g.homes[i] && c.near.every((n) => !g.homes[n]) && (free || c.roads.some((r) => g.roads[r] === me + 1)) ? [i] : []))
}
export const townSpots = (g: Ground, me: Seat) => g.homes.flatMap((h, i) => (h === me + 1 ? [i] : []))
/** While settling, the road has to leave the village just built (`from`). */
export function roadSpots(g: Ground, me: Seat, from: number | null = null): number[] {
  const open = (c: number) => (ownerOf(g.homes[c]!) ?? me) === me && (ownerOf(g.homes[c]!) === me || MAP.corners[c]!.roads.some((r) => g.roads[r] === me + 1))
  return MAP.roads.flatMap((r, i) => (!g.roads[i] && (from !== null ? r.a === from || r.b === from : open(r.a) || open(r.b)) ? [i] : []))
}
export const LIMITS = { road: 15, home: 5, town: 4 }
export const left = (g: Ground, me: Seat) => ({ road: LIMITS.road - g.roads.filter((r) => r === me + 1).length, home: LIMITS.home - g.homes.filter((h) => h === me + 1).length, town: LIMITS.town - g.homes.filter((h) => h === me + 11).length })
/** Cards of each good for one from the store: 4, or less with a jetty. */
export function rates(g: Pick<LandRoom, 'homes' | 'ports'>, me: Seat): Five {
  const mine = new Set(MAP.corners.flatMap((c, i) => (c.port !== null && ownerOf(g.homes[i]!) === me ? [g.ports[c.port]!] : [])))
  return GOODS.map((_, i) => (mine.has(i + 1) ? 2 : mine.has(0) ? 3 : 4)) as Five
}
/** Whether the store takes this trade as it stands. */
export function bankTakes(give: Five, want: Five, rate: Five, bank: Five) {
  return total(give) > 0 && give.every((n, i) => n % rate[i]! === 0 && !(n && want[i])) && give.reduce((a, n, i) => a + n / rate[i]!, 0) === total(want) && covers(bank, want)
}
/** Whom somebody moving the robber to this tile could take from. */
export const victims = (s: Pick<LandRoom, 'homes' | 'seats'>, hex: number, me: Seat): Seat[] => SEATS.filter((x) => x !== me && !!s.seats[x]?.hand && MAP.hexes[hex]!.corners.some((c) => ownerOf(s.homes[c]!) === x))

/** One line of the journal. `name` gives a seat's name, "Bạn" for oneself. */
export function tell(e: LandEvent, name: (s: Seat) => string): string {
  const who = name(e.by), to = (s: Seat) => name(s).replace(/^Bạn$/, 'bạn')
  switch (e.t) {
    case 'home': return `${who} dựng làng${e.got && total(e.got) ? `, nhận ${listed(e.got)}` : ''}`
    case 'road': return `${who} làm đường`
    case 'town': return `${who} lên thành phố`
    case 'roll': { const got = SEATS.flatMap((s) => (total(e.got[s]!) ? [`${name(s)} nhận ${listed(e.got[s]!)}`] : [])); return `${who} gieo được ${total(e.dice)}. ${got.length ? got.join('; ') : total(e.dice) === 7 ? 'Tướng cướp đến' : 'Không ai nhận gì'}` }
    case 'drop': return `${who} bỏ ${listed(e.cards)}`
    case 'rob': return e.from === null ? `${who} dời tướng cướp` : `${who} dời tướng cướp, lấy ${e.good === undefined ? '1 lá' : `1 ${GOODS[e.good]!.toLowerCase()}`} của ${to(e.from)}`
    case 'buy': return `${who} mua thẻ${e.card === undefined ? '' : ` ${CARDS[e.card]!.name}`}`
    case 'card': return `${who} dùng ${CARDS[e.card]!.name}${e.got ? `, lấy ${listed(e.got)}` : e.lost ? `, gom ${total(e.lost)} ${GOODS[e.good!]!.toLowerCase()}` : ''}`
    case 'bank': return `${who} đổi với kho: ${listed(e.give)} lấy ${listed(e.want)}`
    case 'deal': return `${who} đổi với ${to(e.with)}: ${listed(e.give)} lấy ${listed(e.want)}`
    case 'longest': return `${who} có đường dài nhất, được 2 điểm`
    case 'army': return `${who} có đội lính mạnh nhất, được 2 điểm`
    case 'end': return `${who} hết lượt`
  }
}
/** Goods on the move: from where to where, `null` for a card nobody else may know. Places are named as in data-at. */
export interface Flight { good: number | null; from: string; to: string }
export function flights(e: LandEvent, s: Pick<LandRoom, 'homes' | 'tiles' | 'chips' | 'robber'>, me: Seat | null): Flight[] {
  const at = (x: Seat, g: number | null) => (x === me && g !== null ? `good-${g}` : `seat-${x}`), move = (f: readonly number[], from: (g: number) => string, to: (g: number) => string) => f.flatMap((n, g) => Array.from({ length: Math.min(n, 3) }, () => ({ good: g, from: from(g), to: to(g) })))
  switch (e.t) {
    case 'home': return e.got ? MAP.corners[e.at]!.hexes.flatMap((h) => (s.tiles[h] ? [{ good: s.tiles[h]! - 1, from: `hex-${h}`, to: at(e.by, s.tiles[h]! - 1) }] : [])) : []
    case 'roll': return SEATS.flatMap((x) => e.got[x]!.flatMap((n, g) => {
      const from = MAP.hexes.flatMap((hex, h) => (s.tiles[h] === g + 1 && s.chips[h] === total(e.dice) && h !== s.robber ? hex.corners.flatMap((c) => (ownerOf(s.homes[c]!) === x ? Array.from({ length: isTown(s.homes[c]!) ? 2 : 1 }, () => h) : [])) : []))
      return from.slice(0, n).map((h) => ({ good: g, from: `hex-${h}`, to: at(x, g) }))
    }))
    case 'drop': return move(e.cards, (g) => at(e.by, g), () => 'store')
    case 'rob': return e.from === null ? [] : [{ good: e.good ?? null, from: at(e.from, e.good ?? null), to: at(e.by, e.good ?? null) }]
    case 'card': return e.got ? move(e.got, () => 'store', (g) => at(e.by, g)) : e.lost ? SEATS.flatMap((x) => Array.from({ length: Math.min(3, e.lost![x]!) }, () => ({ good: e.good!, from: at(x, e.good!), to: at(e.by, e.good!) }))) : []
    case 'bank': return [...move(e.give, (g) => at(e.by, g), () => 'store'), ...move(e.want, () => 'store', (g) => at(e.by, g))]
    case 'deal': return [...move(e.give, (g) => at(e.by, g), (g) => at(e.with, g)), ...move(e.want, (g) => at(e.with, g), (g) => at(e.by, g))]
    default: return []
  }
}
