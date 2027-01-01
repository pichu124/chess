import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { type Lay, PAY, PLAIN, type Pay, WHITES, arrange, byRank, bySuit, dealCards, foul, grown, isPay, rowsOf, settle, tidy, weigh, whiteOf } from '../src/lib/binh'
import type { BinhRoom } from '../src/lib/onlineBinh'
import { type Card, cards, handOf, rank, suit } from '../src/lib/poker'

const T = [1, 2, 3, 4, 5].map((n) => `${n}`.repeat(8) + `-1111-4111-8111-${`${n}`.repeat(12)}`), NAMES = ['An', 'Bình', 'Chi', 'Dũng', 'Em']
let db: PGlite
const call = async (name: string, ...args: unknown[]) => (await db.query<{ r: BinhRoom }>(`select public.binh_${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args)).rows[0]!.r
const admin = async <R,>(sql: string, args: unknown[] = []) => { await db.query('reset role'); try { return (await db.query<R>(sql, args)).rows } finally { await db.query('set role anon') } }
const state = (id: string, who = 0) => call('state', id, T[who])
const late = (id: string, ms: number) => admin("update private.binh_rooms set turn_at = turn_at - $2::int * interval '1 millisecond', next_at = next_at - $2::int * interval '1 millisecond' where id = $1", [id, ms])

/** Hands with nothing special in them, laid out in a valid order. A beats B in every row. */
const A = cards('As Ah Ks 9d 2c Qs Qh 8d 7c 3s Kh Jd 5c'), B = cards('Kd Kc Jh 6s 4s Ts Th 9c 6d 2h Qd Jc 8h'), C = cards('Jh Js 9s 5h 3d 9h 9c 7d 4c 2d Ac Td 6h')

beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  await db.exec('set role anon')
}, 30_000)
/** A room with this many people and, if given, known cards in the hand just dealt. */
async function room(people: number, hands?: Lay[]) {
  const { id } = await call('create', T[0], 60, true)
  for (let i = 0; i < people; i++) await call('join', id, T[i], NAMES[i], i)
  // A hand that wins as dealt would end or shorten the test.
  do { await admin("update private.binh_rooms set status = 'waiting' where id = $1", [id]); await call('start', id, T[0]) } while ((await state(id)).seats.some((s) => s?.done) || (await state(id)).status !== 'playing')
  if (hands) await admin('update private.binh_rooms set cards = $2::int[], laid = $2::int[] where id = $1', [id, [0, 1, 2, 3].flatMap((i) => (hands[i] ? byRank(hands[i]!) : Array(13).fill(null)))])
  return id
}

describe('weighing rows', () => {
  it('puts hands in the same order as poker does', () => {
    const plain = (c: Card[]) => { const h = handOf(c); return [0, 1, 2, 3, 4].reduce((t, i) => t * 13 + (h.by[i] ?? 0), h.kind) }
    for (let i = 0; i < 4000; i++) {
      // Every other hand comes from a small part of the deck, where rare kinds are common.
      const deck = dealCards(4).flat().filter((c) => i % 2 || (rank(c) > 6 && suit(c) < 2)), five = deck.slice(0, 5), three = deck.slice(5, 8)
      expect(weigh(five)).toBe(plain(five)); expect(weigh(three)).toBe(plain(three))
    }
    for (const s of ['As 2s 3s 4s 5s', '6h 2d 3c 4c 5s', 'As Ks Qs Js Ts', '9s 9h 9d 9c 2d']) expect(weigh(cards(s))).toBe(plain(cards(s)))
  })
  it('sees rows in the wrong order', () => {
    expect(foul(A)).toBe(false)
    expect(foul([...A.slice(5, 10), ...A.slice(0, 5), ...A.slice(10)])).toBe(true)
    expect(foul(cards('As Ah Ks 9d 2c Qs Jh 8d 7c 3s 4h 4d 5c'))).toBe(true)
  })
})

describe('hands that win as dealt', () => {
  const kind = (s: string) => whiteOf(cards(s))?.kind
  it('finds each of them', () => {
    expect(kind('As Ks Qs Js Ts 9s 8s 7s 6s 5s 4s 3s 2s')).toBe('royal')
    expect(kind('Ah Ks Qs Js Ts 9s 8s 7s 6s 5s 4s 3s 2s')).toBe('dragon')
    expect(kind('As Ah Ks Kh Qs Qh Js Jh Ts Th 9s 9h 2s')).toBe('pairs')
    expect(kind('As Ah Ad Ac Qs Qh Js Jh Ts Th 9s 9h 9d')).toBe('pairs')
    expect(kind('As Ks 9s 5s 3s Ah Kh 9h 6h 2h 4d 7d Jd')).toBe('flushes')
    expect(kind('As Ks 9s 5s 3s Qs Js 8s 6s 2s 4d 7d Jd')).toBe('flushes')
    expect(kind('As Kh Qs Jh Ts 5h 4s 3h 2s Ah 9d 8c 7d')).toBe('straights')
    expect(kind('As Kh Qs Jh Ts Td 9s 8h 7s 6h Ad 2c 3d')).toBe('straights')
    expect(kind('As Ah Ks 9d 2c Qs Qh 8d 7c 3s Kh Jd 5c')).toBeUndefined()
  })
  it('lays them out so that they can be read', () => {
    const { lay } = whiteOf(cards('9d As Kh 5h Qs 4s Jh 3h Ts 2s Ah 8c 7d'))!, rows = rowsOf(lay)
    expect(handOf(rows[0]!).kind).toBe(4); expect(handOf(rows[1]!).kind).toBe(4); expect(rows[2]!.map(rank)).toEqual([7, 6, 5]); expect(new Set(lay).size).toBe(13)
    const f = whiteOf(cards('As 4d Ks 9s 5s 3s Ah Kh 7d 9h 6h 2h Jd'))!.lay
    for (const r of rowsOf(f)) expect(new Set(r.map(suit)).size).toBe(1)
  })
})

/** The usual points, from before aces counted. */
const OLD: Pay = PAY.slice(0, 13)
describe('counting', () => {
  it('gives a point for each row won, and twice as much for all three', () => {
    expect(settle([A, B], OLD).duels[0]![1]).toEqual({ rows: [1, 1, 1], extra: 3, aces: 0, total: 6, why: 'sweep' })
    expect(settle([A, B], OLD).net).toEqual([6, -6])
    // C has the best last row.
    expect(settle([A, B, C], OLD)).toMatchObject({ net: [7, -5, -2], parts: [[2, 2, 0, 3, 0], [0, 0, -2, -3, 0], [-2, -2, 2, 0, 0]] })
  })
  it('pays more for rare hands, by row', () => {
    const of = (a: string, b: string) => settle([cards(a), cards(b)], OLD).duels[0]![1]!
    const low = 'Kd Kc Jh 6s 4s Ts Td 9c 6d 2h Qd Jc 8h'
    expect(of('9s 9h 9d 9c 2c Qs Qh 8d 7c 3s 5h 4d 3c', low).rows).toEqual([4, 1, -1])
    expect(of('8s 7s 6s 5s 4s Qs Qh Td 9c 3s 5h 4d 2c', low).rows).toEqual([5, 1, -1])
    expect(of('As Ks Qs Js Ts 9s 9h 9d 9c 2c 5h 4d 3c', low).rows).toEqual([5, 8, -1])
    expect(of('As Ks Qs Js Ts 8h 7h 6h 5h 4h Tc 4d 2c', low).rows).toEqual([5, 10, -1])
    expect(of('Ah Ad Ac 7s 7h 9s 9h 9d 2c 2s 5h 4d 3c', low).rows).toEqual([1, 2, -1])
    expect(of('Ah Ac 9h 7h 5h 9s 9d 8h 4c 2s 5s 4d 3c', low).rows).toEqual([1, -1, -1])
    // Three of a kind at the back needs at least as much in front of it.
    expect(of('Ah 9h 7h 6h 5h 9s 8c 7d 6c 5s 4s 4d 4c', low)).toMatchObject({ rows: [1, 1, 3], total: 10 })
  })
  it('makes rows in the wrong order lose all three, and nothing between two such hands', () => {
    const wrong = [...B.slice(5, 10), ...B.slice(0, 5), ...B.slice(10)], other = [...C.slice(5, 10), ...C.slice(0, 5), ...C.slice(10)]
    expect(settle([A, wrong, other], OLD)).toMatchObject({ net: [12, -6, -6] })
    expect(settle([wrong, C], OLD).duels[0]![1]).toMatchObject({ rows: [-1, -1, -1], total: -6, why: 'foul' })
  })
  it('pays for hands that win as dealt, the bigger one beating the smaller', () => {
    const dragon = cards('Ah Ks Qs Js Ts 9s 8s 7s 6s 5s 4s 3s 2s'), pairs = cards('Ac Ad Kc Kd Qc Qd Jc Jd Tc Td 9c 9d 2d')
    expect(settle([dragon, pairs, B], OLD).net).toEqual([26, -7, -19]); expect(settle([pairs, B, A], OLD).net).toEqual([12, -12, 0])
  })
  it('goes by the points of the table', () => {
    const pay = [7, 9, 4, 11, 12, 5, 3, 1, 30, 14, 8, 9, 10], wrong = [...B.slice(5, 10), ...B.slice(0, 5), ...B.slice(10)]
    expect(settle([A, B], pay).net).toEqual([9, -9]); expect(settle([A, B], PLAIN).net).toEqual([3, -3]); expect(settle([A, wrong], pay).duels[0]![1]).toEqual({ rows: [1, 1, 1], extra: 0, aces: 0, total: 3, why: 'foul' })
    expect(settle([cards('9s 9h 9d 9c 2c Ts Th Td 3c 3s 5h 5d 4c'), B], pay).duels[0]![1]!.rows).toEqual([7, 4, 1])
    expect(settle([cards('Ah Ks Qs Js Ts 9s 8s 7s 6s 5s 4s 3s 2s'), B], pay).net).toEqual([14, -14])
    // A dragon is three straights too: whichever pays more here.
    const both = cards('Ah Ks Qs Js Ts 9s 8s 7s 6s 5s 4s 3s 2s'); expect(whiteOf(both, pay)!.kind).toBe('dragon'); expect(whiteOf(both, PLAIN)!.kind).toBe('dragon'); expect(whiteOf(both, [...PAY.slice(0, 12), 50])!.kind).toBe('straights')
    for (const bad of [null, [], OLD, [...PAY, 1], PAY.map(() => 1).with(13, -1), PAY.map(() => 0), PAY.map(() => 4), PAY.map(() => 1.5), PAY.map(() => 100)]) expect(isPay(bad)).toBe(false)
  })
  it('pays for every ace, whatever else the hands do', () => {
    // A holds one ace more than B does.
    const aces = (l: Lay) => l.filter((c) => c >= 48).length, less = [A, B, C].map(aces), five = PAY.with(13, 5)
    const d = settle([A, B, C], five), plain = settle([A, B, C], OLD)
    d.duels.forEach((l, i) => l.forEach((x, j) => { if (x) expect(x).toEqual({ ...plain.duels[i]![j], aces: 5 * (less[i]! - less[j]!), total: plain.duels[i]![j]!.total + 5 * (less[i]! - less[j]!) }) }))
    expect(new Set(less).size).toBeGreaterThan(1)
    const dragon = cards('Ah Ks Qs Js Ts 9s 8s 7s 6s 5s 4s 3s 2s'), none = cards('Kc Kd Kh 9c 9d 8c 8d 7c 7d 2h 4c 5d 6h')
    expect(settle([dragon, none]).net).toEqual([14, -14]) // 13 and one ace, not doubled.
    expect(settle([A, B], PAY.with(13, 0)).net).toEqual(settle([A, B], OLD).net)
    expect(grown(OLD, 1)).toEqual(PAY); expect(grown(PLAIN.slice(0, 13), 1)).toEqual(PLAIN); expect(isPay(grown(OLD))).toBe(true); expect(grown(null)).toBeNull()
  })
  it('agrees with the server on 1,200 tables, half of them with points of their own, and always adds up to nothing', async () => {
    const tables: (Lay | null)[][] = []
    for (let i = 0; i < 1200; i++) {
      const hands = dealCards(4)
      // Some at random, mostly in the wrong order; some laid out well; some from a crowded deck; some with a hand that wins as dealt; some seats empty.
      const some: (Lay | null)[] = hands.map((h, k) => (i % 3 === 0 ? h : i % 3 === 1 ? arrange(h, i % 12 === 1 && k % 2 ? 2 : 1) : tidy(bySuit(h))))
      if (i % 5 === 0) some[i % 4] = WINNERS[i % WINNERS.length]!
      if (i % 4 === 0) some[(i >> 2) % 4] = null
      tables.push(some)
    }
    const flat = tables.map((t) => t.flatMap((l) => l ?? Array(13).fill(null)))
    const pays = tables.map((_, i): Pay => (i % 6 === 1 ? OLD : i % 2 ? PAY : i % 4 ? PLAIN : PAY.map((_, k) => (k === 13 ? 0 : 1) + Math.floor(Math.random() * (k === 6 || k === 7 ? 3 : 20)))))
    const rows = await admin<{ net: number[] }>('select private.binh_count(array(select x::int from jsonb_array_elements_text(l) with ordinality as e(x, n) order by n), array(select x::boolean from jsonb_array_elements_text(p) with ordinality as e(x, n) order by n), array(select x::int from jsonb_array_elements_text(q) with ordinality as e(x, n) order by n)) as net from jsonb_array_elements($1::jsonb) with ordinality as a(l, i) join jsonb_array_elements($2::jsonb) with ordinality as b(p, j) on i = j join jsonb_array_elements($3::jsonb) with ordinality as c(q, k) on i = k order by i', [JSON.stringify(flat), JSON.stringify(tables.map((t) => t.map(Boolean))), JSON.stringify(pays)])
    let whites = 0
    tables.forEach((t, i) => { const { net, parts } = settle(t, pays[i]); expect(rows[i]!.net, JSON.stringify([t, pays[i]])).toEqual(net); expect(net.reduce((a, b) => a + b)).toBe(0); expect(parts.map((p) => p.reduce((a, b) => a + b))).toEqual(net); whites += t.some((l) => l && whiteOf(l)) ? 1 : 0 })
    expect(whites).toBeGreaterThan(150)
  }, 60_000)
})
const WINNERS = ['As Ks Qs Js Ts 9s 8s 7s 6s 5s 4s 3s 2s', 'Ah Ks Qs Js Ts 9s 8s 7s 6s 5s 4s 3s 2s', 'As Ah Ad Ac Qs Qh Js Jh Ts Th 9s 9h 9d', 'As Ks 9s 5s 3s Qs Js 8s 6s 2s 4d 7d Jd', 'As Kh Qs Jh Ts Td 9s 8h 7s 6h Ad 2c 3d', 'As Kh Qs Jh Ts 5h 4s 3h 2s Ah 9d 8c 7d', '6s 5h 4s 3h 2s 7d 6h 5s 4h 3d 5d 4c 3c'].map(cards)

describe('the machine', () => {
  it('never lays rows in the wrong order and uses the very cards it was dealt', () => {
    for (let i = 0; i < 40; i++) for (const h of dealCards(4)) for (const level of [1, 2]) {
      const l = arrange(h, level)
      expect(byRank(l)).toEqual(byRank(h)); if (!whiteOf(h)) expect(foul(l)).toBe(false)
    }
  }, 30_000)
  it('gets better with its level', () => {
    let sum = 0
    for (let i = 0; i < 500; i++) { const [a, b] = dealCards(2); sum += settle([arrange(a!, 2), arrange(b!, 1)], OLD).net[0]! }
    expect(sum / 500).toBeGreaterThan(.5)
  }, 120_000)
  it('makes the most of clear cases', () => {
    // Two flushes and a pair behind them rather than one flush and scraps.
    expect(rowsOf(arrange(cards('As Ts 9s 6s 3s Kh 9h 8h 5h 2h Qd Qc 4d'))).map((r) => handOf(r).kind)).toEqual([5, 5, 1])
    // Three queens in front and both pairs behind them, rather than a full house and scraps.
    expect(rowsOf(arrange(cards('As Ah Ks Qd 7c Qs Qh Jd 9d 8c Kh 5s 3d'))).map((r) => [handOf(r).kind, handOf(r).by[0]])).toEqual([[3, 10], [1, 12], [1, 11]])
    expect(whiteOf(arrange(cards('9d As Kh 5h Qs 4s Jh 3h Ts 2s Ah 8c 7d')))?.kind).toBe('straights')
    expect(Object.keys(WHITES)).toHaveLength(5)
  })
})

describe('a room', () => {
  it('lets people choose seats, then deals thirteen cards nobody else can see', async () => {
    const { id } = await call('create', T[0], 60, true)
    expect(id).toMatch(/^7[a-z0-9]{8}$/)
    expect((await call('join', id, T[0], 'An', 2)).seat).toBe(2); expect((await call('join', id, T[0], '', 0)).seats.map((s) => s?.name)).toEqual(['An', undefined, undefined, undefined])
    await expect(call('start', id, T[0])).rejects.toThrow('BAD_INPUT'); await expect(call('join', id, T[1], 'Bình', 0)).rejects.toThrow('SEAT_TAKEN'); await expect(call('start', id, T[1])).rejects.toThrow('NOT_HOST')
    const two = await room(3), s = await Promise.all([0, 1, 2].map((i) => state(two, i))), all = s.flatMap((x) => x.cards!)
    expect(new Set(all).size).toBe(39); for (const x of s) expect(x.cards).toHaveLength(13)
    expect((await state(two, 4)).cards).toBeNull(); expect(JSON.stringify(await state(two, 4))).not.toContain(JSON.stringify(s[0]!.cards).slice(1, -1)); expect(JSON.stringify(await state(two, 1))).not.toContain(T[0]!.slice(0, 8))
    await expect(db.query('select * from private.binh_rooms')).rejects.toThrow(/permission denied/)
  })
  it('counts when everybody is done, and keeps score below nothing too', async () => {
    const id = await room(3, [A, B, C])
    const hand = (await state(id)).hand
    await expect(call('lay', id, T[0], hand, B, true)).rejects.toThrow('BAD_INPUT'); await expect(call('lay', id, T[0], hand, [...A.slice(0, 12), A[0]], true)).rejects.toThrow('BAD_INPUT'); await expect(call('lay', id, T[4], hand, A, true)).rejects.toThrow('NOT_A_PLAYER')
    let s = await call('lay', id, T[0], hand, A, true)
    expect(s.seats[0]!.done).toBe(true); expect(s.result).toBeNull(); expect((await state(id, 1)).seats[0]!.done).toBe(true)
    // Taking it back, and an answer for another hand that changes nothing.
    s = await call('lay', id, T[0], hand, A, false); expect(s.seats[0]!.done).toBe(false); expect((await call('lay', id, T[0], hand + 1, A, true)).seats[0]!.done).toBe(false)
    await call('lay', id, T[0], hand, A, true); await call('lay', id, T[1], hand, B, true); s = await call('lay', id, T[2], hand, C, true)
    expect(s.status).toBe('between'); expect(s.result).toEqual({ net: [7, -5, -2, 0], names: ['An', 'Bình', 'Chi', ''], auto: [false, false, false, false], laid: [A, B, C, null] })
    expect(s.book).toEqual([{ name: 'An', hands: 1, net: 7, seat: 0, me: false }, { name: 'Chi', hands: 1, net: -2, seat: 2, me: true }, { name: 'Bình', hands: 1, net: -5, seat: 1, me: false }])
    expect(s.past[0]!.net.map((x) => x.net)).toEqual([7, -2, -5])
    // All three want to go on.
    await call('ready', id, T[0], hand); s = await call('ready', id, T[1], hand); expect(s.status).toBe('between'); expect(s.seats.map((x) => x?.ready)).toEqual([true, true, false, undefined])
    s = await call('ready', id, T[2], hand); expect(s.hand).toBe(hand + 1)
  })
  it('lets the host change the points, from the next hand on', async () => {
    const mine = [4, 5, 2, 8, 10, 3, 3, 1, 40, 20, 9, 8, 7]
    const { id: own } = (await db.query<{ r: BinhRoom }>('select public.binh_create($1, 60, true, $2) as r', [T[0], mine])).rows[0]!.r; expect(await state(own)).toMatchObject({ pay: mine, nextPay: mine, payBy: '' })
    await call('join', own, T[1], 'Bình'); expect(await call('pay', own, T[0], PLAIN)).toMatchObject({ pay: PLAIN, nextPay: PLAIN })
    const id = await room(2, [A, B]), hand = (await state(id)).hand
    expect(await call('pay', id, T[0], mine)).toMatchObject({ pay: OLD, nextPay: mine, payBy: 'An', status: 'playing' })
    for (const bad of [null, [], mine.slice(1), PAY.map(() => 0), PAY.map(() => 4), [...mine.slice(0, 12), null], [...mine.slice(0, 12), 100]]) await expect(call('pay', id, T[0], bad)).rejects.toThrow('BAD_INPUT')
    for (const i of [1, 2]) await expect(call('pay', id, T[i], PLAIN)).rejects.toThrow('NOT_HOST'); await expect(call('create', T[0], 60, true, [1])).rejects.toThrow('BAD_INPUT')
    // This hand still counts as it did when it was dealt.
    await call('lay', id, T[0], hand, A, true); let s = await call('lay', id, T[1], hand, B, true); expect(s.result!.net).toEqual([6, -6, 0, 0]); expect(s.pay).toEqual(OLD)
    await call('ready', id, T[0], hand); s = await call('ready', id, T[1], hand); expect(s).toMatchObject({ pay: mine, nextPay: mine, payBy: '' })
    await admin("update private.binh_rooms set status = 'playing', done = '{f,f,f,f}', result = null, cards = $2::int[], laid = $2::int[] where id = $1", [id, [...byRank(A), ...byRank(B), ...Array(26).fill(null)]])
    await call('lay', id, T[0], s.hand, A, true); expect((await call('lay', id, T[1], s.hand, B, true)).result!.net).toEqual([9, -9, 0, 0])
  })
  it('lays out the cards of people whose time is up, and lets them rest after twice', async () => {
    const id = await room(2, [A, B])
    await call('lay', id, T[0], (await state(id)).hand, A, true)
    expect((await call('tick', id, T[0])).status).toBe('playing'); await late(id, 60_400); expect((await call('tick', id, T[0])).status).toBe('playing'); await late(id, 1200)
    let s = await call('tick', id, T[0]), laid = s.result!.laid[1]!
    expect(s.result!.auto).toEqual([false, true, false, false]); expect(byRank(laid)).toEqual(byRank(B)); expect(foul(laid)).toBe(false); expect(weigh(laid.slice(0, 5))).toBe(weigh(arrange(B, 1).slice(0, 5)))
    expect((await call('tick', id, T[1])).hand).toBe(s.hand); await late(id, 30_000)
    do { s = await call('tick', id, T[1]) } while (s.status !== 'playing' && (await late(id, 30_000)))
    await call('lay', id, T[0], s.hand, (await state(id)).cards, true); await late(id, 61_600)
    s = await call('tick', id, T[0]); expect(s.seats[1]).toMatchObject({ away: true }); expect(s.nextMs).toBeNull(); expect((await call('tick', id, T[0])).status).toBe('between')
    s = await call('rest', id, T[1], false); expect(s.nextMs).toBeGreaterThan(0); expect(s.seats[1]!.away).toBe(false)
  })
  it('counts for somebody who leaves in the middle of a hand, and frees the seat afterwards', async () => {
    const id = await room(3, [A, B, C]), hand = (await state(id)).hand
    expect((await call('leave', id, T[2])).seats[2]).toMatchObject({ gone: true, done: true })
    await expect(call('join', id, T[3], 'Dũng', 2)).rejects.toThrow('SEAT_TAKEN'); expect((await call('join', id, T[3], 'Dũng')).seat).toBe(3)
    expect((await state(id, 3)).cards).toBeNull(); expect((await call('lay', id, T[3], hand, A, true)).status).toBe('playing')
    await call('lay', id, T[0], hand, A, true); const s = await call('lay', id, T[1], hand, B, true)
    expect(s.seats[2]).toBeNull(); expect(s.result!.names[2]).toBe('Chi'); expect(s.result!.laid[2]).toHaveLength(13); expect(s.result!.laid[3]).toBeNull(); expect(s.book.find((b) => b.name === 'Chi')).toMatchObject({ seat: null, hands: 1 }); expect(s.book.reduce((t, b) => t + b.net, 0)).toBe(0)
  })
  it('ends at once when a hand that wins as dealt leaves nobody to compare with', async () => {
    // Dealt until it happens: about one hand in thirty.
    const id = await room(2); let s = await state(id), seen = 0
    for (let i = 0; i < 400 && !seen; i++) { await admin("update private.binh_rooms set status = 'waiting' where id = $1", [id]); s = await call('start', id, T[0]); if (s.status === 'between') seen++ }
    expect(seen).toBe(1); const whites = s.result!.laid.map((l) => (l ? whiteOf(l) : null)); expect(whites.some(Boolean)).toBe(true); expect(s.result!.net).toEqual(settle(s.result!.laid, s.pay).net)
  }, 30_000)
  it('makes room at a full table for somebody new, and passes on phrases', async () => {
    const id = await room(4)
    await expect(call('join', id, T[4], 'Em')).rejects.toThrow('FOUR_FULL')
    await admin("update private.binh_rooms set away = '{f,t,f,f}', lapses = '{0,2,0,0}', status = 'between' where id = $1", [id]); expect((await call('join', id, T[4], 'Em')).seat).toBe(1)
    const said = (await db.query<{ r: BinhRoom }>('select public.say($1, $2, 3) as r', [id, T[4]])).rows[0]!.r; expect(said.says[0]).toMatchObject({ by: '1', code: 3 })
    await expect(db.query('select public.say($1, $2, 3)', [id, T[1]])).rejects.toThrow('NOT_A_PLAYER'); await expect(call('state', '7zzzzzzzz', T[0])).rejects.toThrow('ROOM_NOT_FOUND')
  })
})

describe('what the review found', () => {
  it('takes only arrays numbered from one, or others could be read', async () => {
    const id = await room(3), { hand } = await state(id)
    for (const c of ['[0:12]={1,2,3,4,5,6,7,8,9,10,11,12,13}', '[-25:-13]={1,2,3,4,5,6,7,8,9,10,11,12,13}'])
      await expect(db.query('select public.binh_lay($1, $2, $3, $4::int[], false)', [id, T[0], hand, c])).rejects.toThrow('BAD_INPUT')
  })
  it('lets somebody who left watch, then come back to the same seat', async () => {
    const id = await room(3)
    await call('leave', id, T[2])
    const s = await state(id, 2), { hand } = s
    expect(s).toMatchObject({ seat: null, cards: null, left: true, voice: null }); expect((await state(id, 0)).left).toBe(false); expect((await state(id, 4)).left).toBe(false)
    const laid = async () => JSON.stringify(await admin('select laid, done, lapses from private.binh_rooms where id = $1', [id])), was = await laid(), [r] = await admin<{ c: number[] }>('select laid[27:39] as c from private.binh_rooms where id = $1', [id])
    await call('lay', id, T[2], hand, [...r!.c].reverse(), false); expect(await laid()).toBe(was)
    expect(await call('join', id, T[2], 'Chi', null)).toMatchObject({ seat: 2, left: false })
  })
})
