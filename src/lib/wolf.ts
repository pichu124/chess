import type { Hosted } from './host'
import type { Said } from './says'

/** What the server tells about a room of Ma sói. All rules live there (20270106000000_wolves.sql); here is what the page needs to show them. */
export type Seat = number
/** 1 wolf, 2 seer, 3 guard, 4 witch, 5 hunter, 6 villager. */
export type Role = 1 | 2 | 3 | 4 | 5 | 6
export type Phase = 'night' | 'witch' | 'day' | 'vote' | 'verdict' | 'hunter'
export interface Person { name: string; here: boolean; plays: boolean; alive: boolean; wins: number }
export type WolfEvent = { n: number; day: number } & (
  | { t: 'start'; count: number[] } | { t: 'bite'; at: Seat | null } | { t: 'guard' | 'heal' | 'poison'; by: Seat; at: Seat } | { t: 'look'; by: Seat; at: Seat; wolf: boolean }
  | { t: 'dawn'; dead: { seat: Seat; role: Role }[] } | { t: 'vote'; votes: number[]; at: Seat | null; role: Role | null } | { t: 'shot'; by: Seat; at: Seat | null; role?: Role }
  | { t: 'left'; at: Seat; role: Role } | { t: 'end'; wolves: boolean })
export interface WolfRoom extends Hosted {
  id: string; version: number; status: 'waiting' | 'playing' | 'over'; game: number
  turnMs: number; wolves: number; roles: number
  seats: (Person | null)[]; seat: Seat | null
  phase: Phase; day: number; step: number; limitMs: number; elapsedMs: number
  /** Roles this browser may know, by seat; null outside a game. */
  cast: (Role | null)[] | null
  /** Dead, and so told everything. */
  ghost: boolean
  /** What people chose in this phase as far as one may know: a seat counted from 1, NOBODY, or 0 for nothing yet. By day 1 for ready to vote. */
  picks: number[] | null
  potions: { heal: boolean; poison: boolean; victim: Seat | null } | null
  guarded: Seat | null
  shooter: Seat | null
  story: WolfEvent[]
  result: { wolves: boolean; names: string[]; cast: (Role | null)[]; alive: boolean[] } | null
  says: Said[]
}
export const NOBODY = 13
export const MIN = 4, MAX = 12
export const SEATS: Seat[] = Array.from({ length: MAX }, (_, i) => i)
export const ROLES: Record<Role, { name: string; about: string; tip: string }> = {
  1: { name: 'Ma sói', about: 'Mỗi đêm cả bầy chọn cắn một người. Ban ngày giả làm dân.', tip: 'Đừng để lộ. Cãi như một người dân thật.' },
  2: { name: 'Tiên tri', about: 'Mỗi đêm soi một người và biết người đó có phải sói không.', tip: 'Nói ra quá sớm thì đêm sau dễ bị cắn.' },
  3: { name: 'Bảo vệ', about: 'Mỗi đêm che cho một người khỏi bị sói cắn. Không che cùng một người hai đêm liền.', tip: 'Bạn tự che cho mình được.' },
  4: { name: 'Phù thủy', about: 'Có một bình cứu và một bình độc, mỗi bình dùng một lần cả ván.', tip: 'Bình cứu dùng được cho chính bạn.' },
  5: { name: 'Thợ săn', about: 'Khi chết được bắn một phát, kéo theo một người.', tip: 'Để ý ai đáng ngờ nhất, phòng khi phải bắn.' },
  6: { name: 'Dân làng', about: 'Không có phép gì. Nghe, đoán và bỏ phiếu treo đúng sói.', tip: 'Nghe kỹ ai nói trước sau không khớp.' },
}
/** The special roles that can be switched on and off, with their bit in `roles`. */
export const SPECIALS: [string, Role, number][] = [['seer', 2, 1], ['guard', 3, 2], ['witch', 4, 4], ['hunter', 5, 8]]
const wolvesFor = (n: number) => (n < 7 ? 1 : n < 10 ? 2 : 3)
/** Who will be in a village of this size, by role from 1 on: the same count the server deals. */
export function villageOf(n: number, wolves: number, roles: number): number[] {
  const count = [Math.min(wolves || wolvesFor(n), Math.floor((n - 1) / 2)), 0, 0, 0, 0, 0]
  let used = count[0]!
  for (const [, role, bit] of SPECIALS) if (roles & bit && used < n - 1) { count[role - 1] = 1; used++ }
  count[5] = n - used
  return count
}
export const countText = (count: number[]) => count.flatMap((n, i) => (n ? [`${n} ${ROLES[(i + 1) as Role].name}`] : [])).join(', ')

type Named = (x: Seat) => string
const list = (l: readonly string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} và ${l.at(-1)}`)
/** One line of the story of a game. */
export function tell(e: WolfEvent, name: Named): string {
  switch (e.t) {
    case 'start': return `Làng có ${countText(e.count)}.`
    case 'bite': return e.at === null ? 'Sói không cắn ai.' : `Sói cắn ${name(e.at)}.`
    case 'guard': return `Bảo vệ che cho ${name(e.at)}.`
    case 'heal': return `Phù thủy cứu ${name(e.at)}.`
    case 'poison': return `Phù thủy bỏ độc ${name(e.at)}.`
    case 'look': return `Tiên tri soi ${name(e.at)}: ${e.wolf ? 'là sói' : 'không phải sói'}.`
    case 'dawn': return e.dead.length ? `Đêm qua ${list(e.dead.map((d) => `${name(d.seat)} (${ROLES[d.role].name})`))} chết.` : 'Đêm qua không ai chết.'
    case 'vote': return e.at === null ? 'Làng không treo ai.' : `Làng treo ${name(e.at)} (${ROLES[e.role!].name}).`
    case 'shot': return e.at === null ? `${name(e.by)} không bắn ai.` : `${name(e.by)} bắn ${name(e.at)} (${ROLES[e.role!].name}).`
    case 'left': return `${name(e.at)} (${ROLES[e.role].name}) bỏ làng đi.`
    case 'end': return e.wolves ? 'Phe sói thắng.' : 'Phe dân thắng.'
  }
}
/** Who voted for whom, for the seats that got votes: most first. `NOBODY` is a choice like any other. */
export function tally(votes: number[]): { at: number; by: Seat[] }[] {
  const m = new Map<number, Seat[]>()
  votes.forEach((v, i) => { if (v) m.set(v, [...(m.get(v) ?? []), i]) })
  return [...m].map(([at, by]) => ({ at, by })).sort((a, b) => b.by.length - a.by.length || a.at - b.at)
}

export interface Asked {
  /** What to tap people for; null when there is nothing to do but wait. */
  what: 'bite' | 'look' | 'guard' | 'vote' | 'shoot' | 'potion' | null
  /** The seats that may be chosen. */
  from: Seat[]
}
/** What this person is asked for now. */
export function asked(s: WolfRoom): Asked {
  const me = s.seat, none: Asked = { what: null, from: [] }
  if (s.status !== 'playing' || me === null || !s.seats[me]?.plays) return none
  const role = s.cast?.[me], mine = s.picks?.[me] ?? 0, living = SEATS.filter((i) => s.seats[i]?.alive), others = living.filter((i) => i !== me)
  if (s.phase === 'hunter') return s.shooter === me ? { what: 'shoot', from: others } : none
  if (!s.seats[me]!.alive) return none
  if (s.phase === 'vote') return { what: 'vote', from: others }
  if (s.phase === 'witch' && role === 4 && (s.potions!.heal || s.potions!.poison)) return { what: 'potion', from: s.potions!.poison ? others : [] }
  if (s.phase !== 'night') return none
  if (role === 1) return { what: 'bite', from: living.filter((i) => s.cast![i] !== 1) }
  if (role === 2) return mine ? none : { what: 'look', from: others }
  if (role === 3) return { what: 'guard', from: living.filter((i) => i !== s.guarded) }
  return none
}
/** Whether one may be heard at the table now: the village sleeps at night, and the dead keep silent. */
export const silent = (s: WolfRoom): '' | 'night' | 'dead' => (s.status !== 'playing' || s.seat === null || !s.seats[s.seat]?.plays ? '' : !s.seats[s.seat]!.alive && !(s.phase === 'hunter' && s.shooter === s.seat) ? 'dead' : s.phase === 'night' || s.phase === 'witch' ? 'night' : '')
