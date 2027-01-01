import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { type Card, type PokerHand, type PokerRoom, BET_SIZES, betSizes, cards, handName, handOf, namesOf, netOf, pokerName, rank, sizes, suit, SMALL_STOPS, START_STOPS, withSmall, withStart } from '../src/lib/poker'

const T = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${n}`.repeat(8) + `-1111-4111-8111-${`${n}`.repeat(12)}`)
const NAMES = ['An', 'Bình', 'Chi', 'Dũng', 'Em', 'Phúc', 'Giang', 'Hà', 'Inh']
let db: PGlite
const call = async (name: string, ...args: unknown[]) => (await db.query<{ r: PokerRoom }>(`select public.poker_${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args)).rows[0]!.r
const admin = async <R,>(sql: string, args: unknown[] = []) => { await db.query('reset role'); try { return (await db.query<R>(sql, args)).rows } finally { await db.query('set role anon') } }
const state = (id: string, who = 0) => call('state', id, T[who])
/** Acts for whoever's turn it is. */
const act = async (id: string, move: string, to: number | null = null, who?: number) => {
  const [r] = await admin<{ token: string; hand: number; step: number }>('select tokens[side] as token, hand, step from private.poker_rooms where id = $1', [id])
  return call('act', id, who === undefined ? r!.token : T[who], r!.hand, r!.step, move, to)
}
const late = (id: string, ms: number) => admin('update private.poker_rooms set turn_at = turn_at - $2::int * interval \'1 millisecond\', next_at = next_at - $2::int * interval \'1 millisecond\' where id = $1', [id, ms])
/** A table with people in seats 0, 1, 2… in order, given stacks, dealer in seat 0 and known cards. */
async function table(stacks: number[], opts: { holes?: string[]; board?: string; big?: number } = {}) {
  const { id } = await call('create', T[0], NAMES[0], 1000, opts.big ?? 10, 30)
  await admin(`update private.poker_rooms set tokens = $2::uuid[], names = $3::text[], stacks = $4::int[], button = 8,
    book = (select jsonb_agg(jsonb_build_object('t', t, 'n', 'x', 'i', s, 'o', 0, 'h', 0)) from unnest($2::uuid[], $4::int[]) as u(t, s) where t is not null) where id = $1`,
    [id, [...Array(8)].map((_, i) => (i < stacks.length ? T[i] : null)), [...Array(8)].map((_, i) => (i < stacks.length ? NAMES[i] : '')), [...Array(8)].map((_, i) => stacks[i] ?? 0)])
  const s = await call('start', id, T[0])
  if (opts.holes) await admin('update private.poker_rooms set holes = $2::int[] where id = $1', [id, [...Array(16)].map((_, i) => cards(opts.holes!.join(' '))[i] ?? null)])
  if (opts.board) await admin('update private.poker_rooms set deck = $2::int[] || deck where id = $1', [id, cards(opts.board)])
  return { id, s }
}
/** Somebody's journal. Whatever is in it must be something they were allowed to see, checked against all cards. */
async function journal(id: string, who: number, after = 0): Promise<PokerHand[]> {
  const list = await call('hands', id, T[who], after) as unknown as PokerHand[]
  const all = await admin<{ hand: number; tokens: (string | null)[]; holes: Card[] }>('select hand, tokens, holes from private.poker_hands where room = $1 and hand > $2 order by hand desc', [id, after])
  expect(list.map((h) => h.hand)).toEqual(all.filter((h) => h.tokens.includes(T[who]!)).map((h) => h.hand))
  for (const h of list) {
    const { tokens, holes } = all.find((x) => x.hand === h.hand)!, hole = (i: number) => holes.slice(2 * i, 2 * i + 2)
    expect(Object.keys(h).sort()).toEqual(['acts', 'at', 'big', 'board', 'button', 'cards', 'hand', 'names', 'paid', 'result', 'seat', 'stacks'])
    expect(tokens[h.seat]).toBe(T[who]); expect(h.cards).toEqual(hole(h.seat))
    const folded = h.acts.filter((a) => a[1] === 'fold').map((a) => a[0]), open = tokens.flatMap((t, i) => (t && !folded.includes(i) ? [i] : []))
    expect(Object.keys(h.result.shown).map(Number)).toEqual(h.result.showdown ? open : []); expect(open.length > 1).toBe(h.result.showdown)
    for (const [i, c] of Object.entries(h.result.shown)) expect(c).toEqual(hole(+i))
    expect(Object.keys(h.result).sort()).toEqual(['back', 'from', 'names', 'pots', 'showdown', 'shown', 'won'])
    expect(tokens.reduce((n, t, i) => n + (t ? netOf(h, i) : 0), 0)).toBe(0)
    // The betting adds up to what each one put in.
    const put = Array(8).fill(0) as number[], street = new Map<string, number>()
    for (const [i, , bet, n] of h.acts) { put[i]! += bet - (street.get(`${i} ${n}`) ?? 0); street.set(`${i} ${n}`, bet) }
    if (h.result.back) put[h.result.back.seat]! -= h.result.back.amount
    expect(put).toEqual(h.paid)
  }
  return list
}
const stacks = (s: PokerRoom) => s.seats.filter(Boolean).map((x) => x!.stack)

/** Written apart from both programs under test: tries every five cards of the seven. */
function plainScore(seven: Card[]): number {
  let best = 0
  for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) {
    const five = seven.filter((_, i) => i !== a && i !== b), rs = five.map(rank).sort((x, y) => y - x)
    const groups = [...new Set(rs)].map((r) => ({ r, n: rs.filter((x) => x === r).length })).sort((x, y) => y.n - x.n || y.r - x.r)
    const shape = groups.map((g) => g.n).join(''), wheel = rs.join() === '12,3,2,1,0'
    const straight = shape === '11111' && (rs[0]! - rs[4]! === 4 || wheel), flush = five.every((c) => suit(c) === suit(five[0]!))
    const kind = straight && flush ? 8 : shape === '41' ? 7 : shape === '32' ? 6 : flush ? 5 : straight ? 4 : shape === '311' ? 3 : shape === '221' ? 2 : shape === '2111' ? 1 : 0
    const by = straight ? [wheel ? 3 : rs[0]!] : groups.map((g) => g.r)
    best = Math.max(best, [0, 1, 2, 3, 4].reduce((t, i) => t * 13 + (by[i] ?? 0), kind))
  }
  return best
}
const score = (h: { kind: number; by: number[] }) => [0, 1, 2, 3, 4].reduce((t, i) => t * 13 + (h.by[i] ?? 0), h.kind)

beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  await db.exec('set role anon')
}, 30_000)

describe('reading a hand', () => {
  it('names every kind and picks its cards', () => {
    const names: [string, string][] = [
      ['As Ks Qs Js Ts 2h 3d', 'Thùng phá sảnh lớn nhất'], ['5h 4h 3h 2h Ah Kd Kc', 'Thùng phá sảnh đến 5'], ['9s 9h 9d 9c Ks Kh Kd', 'Tứ quý 9'], ['Ks Kh Kd 4c 4s 4h 2d', 'Cù lũ K và 4'],
      ['Ah Jh 8h 5h 2h 3h Ks', 'Thùng đến A'], ['Ts 9h 8d 7c 6s 6h 2d', 'Sảnh đến 10'], ['As 2h 3d 4c 5s Kh Kd', 'Sảnh đến 5'], ['7s 7h 7d Ac Ks 2h 3d', 'Sám cô 7'],
      ['As Ah 9d 9c 4s 4h Kd', 'Hai đôi A và 9'], ['Qs Qh 9d 7c 4s 3h 2d', 'Đôi Q'], ['As Jh 9d 7c 4s 3h 2d', 'Mậu thầu, cao nhất A'], ['Kh Kd', 'Đôi K'], ['Kh 9d', 'Mậu thầu, cao nhất K'],
    ]
    for (const [c, name] of names) expect(handName(handOf(cards(c)))).toBe(name)
    expect(['As Ks Qs Js Ts', '5h 4h 3h 2h Ah', '9s 9h 9d 9c Ks', 'Ks Kh Kd 4c 4s', 'Ah Jh 8h 5h 2h', 'Ts 9h 8d 7c 6s', '7s 7h 7d Ac Ks', 'As Ah 9d 9c Kd', 'Qs Qh 9d 7c 4s', 'Kh 9d'].map((c) => pokerName(handOf(cards(c)))))
      .toEqual(['Royal flush', 'Straight flush, 5 high', 'Four of a kind, 9s', 'Full house, Ks over 4s', 'Flush, A high', 'Straight, 10 high', 'Three of a kind, 7s', 'Two pair, As and 9s', 'Pair of Qs', 'High card K'])
    expect(handOf(cards('As Ah 9d 9c 4s 4h Kd')).used).toEqual(cards('Ah As 9c 9d Kd'))
    for (const [c] of names) if (c.length > 14) expect(handOf(cards(c)).used).toHaveLength(5)
  })
  it('agrees with the database and with a plain third program on 6,000 random and 6,000 crowded hands', async () => {
    const hands: Card[][] = []
    for (let i = 0; i < 12_000; i++) {
      // Every other hand comes from a small part of the deck, where rare kinds are common.
      const from = i % 2 ? [...Array(52).keys()] : [...Array(52).keys()].filter((c) => rank(c) >= 8 || (i % 4 && suit(c) === 1) || (rank(c) < 4 && i % 6 === 0)), h: Card[] = []
      while (h.length < 7) h.push(...from.splice(Math.floor(Math.random() * from.length), 1))
      hands.push(h)
    }
    const rows = await admin<{ s: number }>(`select private.poker_score(array(select x::int from jsonb_array_elements_text(e) x)) as s from jsonb_array_elements($1::jsonb) with ordinality as y(e, n) order by n`, [JSON.stringify(hands)])
    const kinds = new Set<number>()
    hands.forEach((h, i) => { const plain = plainScore(h), mine = handOf(h); kinds.add(mine.kind); if (plain !== rows[i]!.s || plain !== score(mine)) throw new Error(`${h}: plain ${plain}, database ${rows[i]!.s}, page ${score(mine)}`) })
    expect(kinds.size).toBe(9)
  })
})

describe('a table', () => {
  it('opens, seats up to eight, and starts with two', async () => {
    const s = await call('create', T[0], ' An ', 1000, 10, 30)
    expect(s).toMatchObject({ status: 'waiting', seat: 0, hand: 0, start: 1000, big: 10, turnMs: 30_000, cards: null, can: null, nextMs: null, pot: 0 })
    expect(s.id).toMatch(/^5[a-z2-9]{8}$/)
    expect((await call('start', s.id, T[0])).status).toBe('waiting')
    for (let i = 1; i < 8; i++) expect((await call('join', s.id, T[i], i === 7 ? '  ' : NAMES[i])).seat).not.toBeNull()
    expect((await call('join', s.id, T[1], 'B')).seat).toBe(4)
    await expect(call('join', s.id, T[8], 'I')).rejects.toThrow('POKER_FULL')
    await expect(call('start', s.id, T[8])).rejects.toThrow('NOT_HOST')
    await expect(call('start', s.id, null)).rejects.toThrow('BAD_INPUT')
    expect((await state(s.id)).seats.map((x) => x!.name)).toContain('Người chơi 8')
    await expect(call('start', s.id, T[3])).rejects.toThrow('NOT_HOST')
    const on = await call('start', s.id, T[0])
    expect(on).toMatchObject({ status: 'playing', hand: 1, pot: 15 })
    for (const bad of [[T[0], 'x', 1000, 11, 30], [T[0], 'x', 50, 10, 30], [T[0], 'x', 1000, 10, 5], [null, 'x', 1000, 10, 30], [T[0], 'x', null, 10, 30]]) await expect(call('create', ...bad)).rejects.toThrow('BAD_INPUT')
    await expect(state('5nothere1')).rejects.toThrow('ROOM_NOT_FOUND')
  })
  it('lets people choose a seat, and change it until the first hand', async () => {
    const q = async (sql: string, args: unknown[]) => (await db.query<{ r: PokerRoom }>(sql, args)).rows[0]!.r
    const sit = (id: string, who: unknown, seat: unknown) => q('select public.poker_join(p_id => $1, p_token => $2, p_name => $3, p_seat => $4) as r', [id, who, 'N', seat])
    const s = await q('select public.poker_create($1, $2, 1000, 10, 30, false) as r', [T[0], ''])
    expect(s).toMatchObject({ status: 'waiting', seat: null, pot: 0, book: [] }); expect(s.seats).toEqual(Array(8).fill(null))
    await expect(call('start', s.id, T[0])).rejects.toThrow('NOT_A_PLAYER')
    expect((await sit(s.id, T[0], 6)).seat).toBe(6)
    for (const bad of [8, -1]) await expect(sit(s.id, T[1], bad)).rejects.toThrow('BAD_INPUT')
    await expect(sit(s.id, T[1], 6)).rejects.toThrow('SEAT_TAKEN')
    expect((await sit(s.id, T[1], 0)).seat).toBe(0); await expect(sit(s.id, T[1], 6)).rejects.toThrow('SEAT_TAKEN')
    const moved = await sit(s.id, T[1], 3)
    expect(moved.seat).toBe(3); expect(moved.seats.map((x) => x?.stack ?? 0)).toEqual([0, 0, 0, 1000, 0, 0, 1000, 0]); expect(moved.book.map((b) => b.net)).toEqual([0, 0])
    expect((await call('join', s.id, T[2], 'C')).seat).toBe(0)
    expect((await call('start', s.id, T[0])).status).toBe('playing')
    // Cards are out: nobody moves any more, but newcomers still choose.
    expect((await sit(s.id, T[1], 5)).seat).toBe(3); expect((await sit(s.id, T[3], 5)).seat).toBe(5)
  })
  it('keeps cards, deck and tokens secret', async () => {
    const { id } = await table([1000, 1000, 1000])
    const [r] = await admin<{ holes: number[]; deck: number[] }>('select holes, deck from private.poker_rooms where id = $1', [id])
    expect(new Set([...r!.holes.filter((x) => x !== null), ...r!.deck]).size).toBe(52)
    for (const who of [0, 1, 2, 5]) {
      const s = await state(id, who), text = JSON.stringify(s)
      expect(s.cards).toEqual(who < 3 ? r!.holes.slice(who * 2, who * 2 + 2) : null)
      expect(text).not.toMatch(/-4111-|deck|holes|token/)
      expect(s.result).toBeNull()
    }
    // Won without a showdown: nobody's cards are shown.
    await act(id, 'fold'); await act(id, 'fold')
    const s = await state(id, 0)
    expect(s.result).toMatchObject({ showdown: false, shown: {}, won: [0, 0, 10, 0, 0, 0, 0, 0], back: { seat: 2, amount: 5 } })
    expect(s.board).toEqual([])
    await expect(db.query('select * from private.poker_rooms')).rejects.toThrow('permission denied')
    await expect(db.query('select private.poker_score(array[1,2,3,4,5])')).rejects.toThrow('permission denied')
  })
  it('takes turns: three people, blinds, the big blind may still raise, then from the left of the dealer', async () => {
    const { id, s } = await table([1000, 1000, 1000])
    expect(s).toMatchObject({ button: 0, side: 0, level: 10, can: { call: 10, min: 20, max: 1000 } })
    expect(s.seats.slice(0, 3).map((x) => [x!.bet, x!.did])).toEqual([[0, null], [5, 'small'], [10, 'big']])
    await act(id, 'call'); await act(id, 'call')
    expect((await state(id, 2)).can).toEqual({ call: 0, min: 20, max: 1000 })
    let r = await act(id, 'check')
    expect(r).toMatchObject({ side: 1, level: 0, pot: 30 }); expect(r.board).toHaveLength(3)
    await act(id, 'check'); r = await act(id, 'raise', 30); await act(id, 'fold')
    expect(await state(id, 1)).toMatchObject({ can: { call: 30, min: 60, max: 990 } })
    r = await act(id, 'call'); expect(r.board).toHaveLength(4)
    await act(id, 'check'); r = await act(id, 'check'); expect(r.board).toHaveLength(5)
    await act(id, 'check'); r = await act(id, 'check')
    expect(r).toMatchObject({ status: 'between', side: null, can: null }); expect(Object.keys(r.result!.shown)).toEqual(['1', '2']); expect(r.result!.from).toBe(5)
    expect(stacks(r).reduce((a, b) => a + b)).toBe(3000)
  })
  it('with two people the dealer posts the small blind and speaks first, later last', async () => {
    const { id, s } = await table([1000, 1000])
    expect(s).toMatchObject({ button: 0, side: 0, can: { call: 5 } })
    await act(id, 'call')
    expect(await act(id, 'check')).toMatchObject({ side: 1 })
  })
  it('refuses what is not allowed and ignores what comes twice or out of turn', async () => {
    const { id, s } = await table([1000, 1000, 1000])
    for (const [m, to] of [['check', null], ['raise', 19], ['raise', 1001], ['raise', null], ['raise', 5], ['dance', null], [null, null]] as const) await expect(act(id, m as string, to)).rejects.toThrow('BAD_BET')
    expect((await act(id, 'fold', null, 1)).step).toBe(0)
    await call('act', id, T[0], 1, 0, 'call', null)
    const again = await call('act', id, T[0], 1, 0, 'call', null)
    expect(again).toMatchObject({ step: 1, side: 1, pot: 25 }); expect(again.version).toBe(s.version + 1)
    await expect(call('act', id, T[5], 1, 1, 'fold', null)).rejects.toThrow('NOT_A_PLAYER')
  })
  it('a short all-in may be called but not raised again; two that add up may', async () => {
    const { id } = await table([1000, 1000, 145, 185])
    await act(id, 'raise', 100) // seat 3 is first; 185 chips
    await act(id, 'call'); await act(id, 'fold')
    await act(id, 'raise', 145) // seat 2 all in: 45 more, a full raise would be 90
    expect((await state(id, 3)).can).toEqual({ call: 45, min: null, max: 185 })
    await expect(act(id, 'raise', 185)).rejects.toThrow('BAD_BET')
    await act(id, 'call')
    expect((await state(id, 0)).can).toEqual({ call: 45, min: null, max: 1000 })
    const two = await table([1000, 1000, 150, 1000, 195])
    await act(two.id, 'raise', 100) // seat 3
    await act(two.id, 'fold'); await act(two.id, 'call'); await act(two.id, 'fold'); await act(two.id, 'raise', 150)
    expect((await state(two.id, 3)).can!.min).toBeNull()
    const add = await table([195, 150, 1000, 1000])
    await act(add.id, 'raise', 100); await act(add.id, 'raise', 195); await act(add.id, 'call'); await act(add.id, 'call')
    expect((await state(add.id, 3)).can).toEqual({ call: 95, min: 290, max: 1000 })
  })
  it('splits side pots by what each one paid', async () => {
    // Seat 0 is shortest with the best hand, seat 1 next, seat 2 pays the most.
    const { id } = await table([100, 300, 1000], { holes: ['As Ah', 'Ks Kh', 'Qs Qh'], board: '2c 7d 9s 3h 4d' })
    await act(id, 'raise', 100); await act(id, 'raise', 300); const s = await act(id, 'call')
    expect(s.result!.pots).toEqual([{ amount: 300, winners: [0] }, { amount: 400, winners: [1] }])
    expect(stacks(s)).toEqual([300, 400, 700]); expect(s.result!.from).toBe(0); expect(s.board).toEqual(cards('2c 7d 9s 3h 4d'))
    expect(s.past[0]).toEqual({ hand: 1, won: [{ name: 'Bình', amount: 400, kind: 1 }, { name: 'An', amount: 300, kind: 1 }] })
    expect(s.result!.shown).toEqual({ 0: cards('As Ah'), 1: cards('Ks Kh'), 2: cards('Qs Qh') })
  })
  it('gives the odd chip to the first winner left of the dealer, and back what nobody called', async () => {
    const { id } = await table([1000, 1000, 400], { holes: ['As Kd', 'Ah Kc', '2c 7d'], board: 'Qs Js Td 3h 3d' })
    await act(id, 'raise', 25); await act(id, 'call'); await act(id, 'raise', 45); await act(id, 'call'); await act(id, 'call')
    await act(id, 'raise', 20); await act(id, 'raise', 355); await act(id, 'raise', 955); const s = await act(id, 'call')
    expect(s.result!.back).toBeNull()
    const odd = await table([1000, 1000, 1000], { holes: ['As Kd', 'Ah Kc', '2c 7d'], board: 'Qs Js Td 3h 3d', big: 6 })
    await act(odd.id, 'raise', 13); await act(odd.id, 'call'); await act(odd.id, 'call') // 39
    await act(odd.id, 'check'); await act(odd.id, 'check'); await act(odd.id, 'check'); await act(odd.id, 'raise', 900); await act(odd.id, 'fold'); await act(odd.id, 'call')
    await act(odd.id, 'check'); const o = await act(odd.id, 'check')
    expect(o.result!.won.slice(0, 3)).toEqual([919, 920, 0])
    const un = await table([1000, 200], { holes: ['2s 7d', 'As Ah'], board: 'Qs Js 9d 3h 3d' })
    await act(un.id, 'raise', 1000); const u = await act(un.id, 'call')
    expect(u.result).toMatchObject({ back: { seat: 0, amount: 800 }, pots: [{ amount: 400, winners: [1] }] }); expect(stacks(u)).toEqual([800, 400])
  })
  it('a blind that takes the last chips ends the betting when nobody else has a decision', async () => {
    const { id, s } = await table([1000, 3], { holes: ['As Ah', '2c 7d'], board: 'Qs Js 9d 3h 3d' })
    expect(s.status).toBe('between'); expect(s.result!.back).toEqual({ seat: 0, amount: 2 }); expect(stacks(await state(id)).reduce((a, b) => a + b)).toBe(1003)
    // Three people: the short big blind is all in, the others still play for the full ten.
    const three = await table([1000, 1000, 4])
    expect(three.s).toMatchObject({ status: 'playing', side: 0, can: { call: 10, min: 20 } })
  })
})

describe('time and people coming and going', () => {
  it('checks if free, folds if not, and sits a person out after two in a row', async () => {
    const { id } = await table([1000, 1000, 1000])
    expect((await call('tick', id, T[1])).step).toBe(0)
    await late(id, 30_000)
    let s = await call('tick', id, T[1])
    expect(s.seats[0]).toMatchObject({ live: false, did: 'fold', away: false }); expect(s.side).toBe(1)
    await act(id, 'call'); await late(id, 30_000); s = await call('tick', id, T[0])
    expect(s.board).toHaveLength(3); expect(s.seats[2]).toMatchObject({ live: true, did: null })
    await act(id, 'check'); await late(id, 30_000); s = await call('tick', id, T[0])
    expect(s.seats[2]).toMatchObject({ away: true, live: true })
    // From now on nobody waits half a minute for them.
    await act(id, 'raise', 10); expect((await state(id)).limitMs).toBe(2500); await late(id, 2500)
    s = await call('tick', id, T[0]); expect(s.status).toBe('between')
    await late(id, 20_000); s = await call('tick', id, T[0])
    expect(s).toMatchObject({ status: 'playing', hand: 2 }); expect(s.seats[2]!.dealt).toBe(false)
    s = await call('rest', id, T[2], false); expect(s.seats[2]!.away).toBe(false)
  })
  it('deals the next hand only when it is time, moving the dealer on', async () => {
    const { id } = await table([1000, 1000, 1000])
    await act(id, 'fold'); let s = await act(id, 'fold')
    expect(s.nextMs).toBeGreaterThan(3000)
    expect((await call('tick', id, T[0])).hand).toBe(1)
    await late(id, 4001); s = await call('tick', id, T[0])
    expect(s).toMatchObject({ hand: 2, button: 1, side: 1, result: null }); expect(s.book.map((b) => b.hands)).toEqual([2, 2, 2])
    // Someone without a seat only gets to look, and moves nothing on.
    await late(id, 60_000); const on = await call('tick', id, T[7]); expect(on).toMatchObject({ seat: null, step: 0, side: 1 })
  })
  it('waits when only one is left with chips, and goes on after a refill', async () => {
    const { id } = await table([1000, 1000], { holes: ['As Ah', '2c 7d'], board: 'Qs Js 9d 3h 3d' })
    await act(id, 'raise', 1000); let s = await act(id, 'call')
    expect(stacks(s)).toEqual([2000, 0]); expect(s.nextMs).toBeNull()
    await late(id, 60_000); expect((await call('tick', id, T[0])).status).toBe('between')
    expect(stacks(await call('refill', id, T[0]))).toEqual([2000, 0])
    s = await call('refill', id, T[1])
    expect(stacks(s)).toEqual([2000, 1000]); expect(s.nextMs).toBeGreaterThan(2000); expect(s.book.map((b) => b.net)).toEqual([1000, -1000])
    expect(stacks(await call('refill', id, T[1]))).toEqual([2000, 1000])
    await late(id, 4000); expect(await call('tick', id, T[1])).toMatchObject({ hand: 2, status: 'playing' })
  })
  it('somebody all in cannot take new chips in the middle of the hand', async () => {
    const { id } = await table([1000, 100, 1000])
    await act(id, 'call'); await act(id, 'raise', 100); await call('refill', id, T[1])
    expect((await state(id)).seats[1]!.stack).toBe(0)
  })
  it('leaving folds, on one\'s turn or not, and never stops the table', async () => {
    const { id } = await table([1000, 1000, 1000, 1000])
    await act(id, 'call') // seat 3
    let s = await call('leave', id, T[2]) // the big blind, not their turn
    expect(s.seat).toBeNull(); expect(s.cards).toBeNull(); expect(s.side).toBe(0); expect(s.seats[2]).toMatchObject({ gone: true, live: false })
    s = await call('leave', id, T[0]); expect(s.side).toBe(1)
    s = await call('leave', id, T[1])
    expect(s.result).toMatchObject({ showdown: false, won: [0, 0, 0, 25, 0, 0, 0, 0] })
    expect(s.seats.filter(Boolean)).toHaveLength(1); expect(s.nextMs).toBeNull()
    expect(s.book.map((b) => [b.net, b.seat])).toEqual([[0, null], [-5, null], [-10, null], [15, 3]])
    // Coming back means a new stack, and the old account goes on.
    s = await call('join', id, T[1], 'Bình'); expect(s.seats[s.seat!]!.stack).toBe(1000); expect(s.book[1]).toMatchObject({ net: -5, me: true })
    expect(s.nextMs).toBeGreaterThan(2000)
  })
  it('keeps the clock and the pending action of the person thinking when someone else leaves', async () => {
    const { id, s: before } = await table([1000, 1000, 1000]); await late(id, 12_000)
    const s = await call('leave', id, T[1]); expect(s.side).toBe(0); expect(s.elapsedMs).toBeGreaterThanOrEqual(12_000)
    // Sent before the news of the leaving arrived.
    expect((await call('act', id, T[0], before.hand, before.step, 'call', null)).seats[0]).toMatchObject({ bet: 10, did: 'call' })
  })
  it('shows the whole pot after someone who had paid into it is gone', async () => {
    const { id } = await table([1000, 1000, 1000]); await act(id, 'raise', 100); await act(id, 'call'); await call('leave', id, T[1]); await act(id, 'fold')
    expect(await state(id)).toMatchObject({ pot: 210, status: 'between' })
  })
  it('someone all in who leaves still plays for the pot, and may come back before it ends', async () => {
    const { id } = await table([500, 1000, 1000], { holes: ['As Ah', 'Ks Kh', '2c 7d'], board: 'Qs Js 9d 3h 3d' })
    await act(id, 'raise', 500); await call('leave', id, T[0]); await act(id, 'call'); let s = await act(id, 'fold')
    expect(s.result!.won[0]).toBe(1010); expect(s.seats[0]).toBeNull(); expect(s.book[0]).toMatchObject({ net: 510, seat: null })
    const b = await table([500, 1000, 1000]); await act(b.id, 'raise', 500); await call('leave', b.id, T[0])
    s = await call('join', b.id, T[0], 'An'); expect(s.seat).toBe(0); expect(s.cards).toHaveLength(2)
  })
  it('newcomers wait for the next hand; a full table lets go of someone who stopped answering', async () => {
    const { id } = await table([1000, 1000]); const s = await call('join', id, T[4], 'Em')
    expect(s.cards).toBeNull(); expect(s.seats[s.seat!]).toMatchObject({ dealt: false, stack: 1000 })
    const full = await table(Array(8).fill(1000)); await expect(call('join', full.id, T[8], 'I')).rejects.toThrow('POKER_FULL')
    await admin('update private.poker_rooms set away[4] = 2, dealt[4] = false, live[4] = false where id = $1', [full.id])
    expect((await call('join', full.id, T[8], 'Inh')).seat).toBe(3)
    // Resting or broke for a while counts as gone too, but not at once.
    const idle = await table([1000, 1000, 1000, 1000, 1000, 1000, 1000, 0]); await call('rest', idle.id, T[7], false)
    await expect(call('join', idle.id, T[8], 'Inh')).rejects.toThrow('POKER_FULL')
    await admin("update private.poker_rooms set idle_at[8] = now() - interval '4 minutes' where id = $1", [idle.id])
    expect((await call('join', idle.id, T[8], 'Inh')).seat).toBe(7)
  })
  it('stays open however many have come and gone, and keeps those who played on the list', async () => {
    const { id } = await table([1000, 1000]); await act(id, 'fold')
    const guest = (i: number) => `${String(i).padStart(8, '0')}-2222-4222-8222-222222222222`
    for (let i = 0; i < 65; i++) { await call('join', id, guest(i), `K${i}`); await call('leave', id, guest(i)) }
    const s = await call('join', id, T[5], 'Phúc'); expect(s.seat).not.toBeNull(); expect(s.book).toHaveLength(60); expect(s.book.slice(0, 2).map((b) => b.hands)).toEqual([1, 1])
  })
  it('carries phrases, and only from people at the table', async () => {
    const { id } = await table([1000, 1000]), say = async (who: number) => (await db.query<{ r: PokerRoom }>('select public.say($1,$2,3) as r', [id, T[who]])).rows[0]!.r
    expect((await say(1)).says).toMatchObject([{ by: '1', code: 3 }]); await expect(say(5)).rejects.toThrow('NOT_A_PLAYER')
  })
})

describe('thousands of random hands', () => {
  it('keeps a journal of what each one saw, and no more', async () => {
    const { id } = await table([1000, 1000, 1000], { holes: ['As Ah', 'Ks Kh', '2c 7d'], board: 'Qs Js 9d 3h 3d' })
    expect(await journal(id, 0)).toEqual([])
    await act(id, 'raise', 40); await act(id, 'call'); await act(id, 'fold')
    for (let i = 0; i < 6; i++) { expect(await journal(id, i % 3)).toEqual([]); await act(id, 'check') }
    const [a] = await journal(id, 0), [c] = await journal(id, 2)
    expect(a).toMatchObject({ hand: 1, big: 10, button: 0, seat: 0, cards: cards('As Ah'), board: cards('Qs Js 9d 3h 3d'), names: ['An', 'Bình', 'Chi', null, null, null, null, null], stacks: [1000, 1000, 1000, null, null, null, null, null] })
    expect(a!.acts.slice(0, 6)).toEqual([[1, 'small', 5, 0], [2, 'big', 10, 0], [0, 'raise', 40, 0], [1, 'call', 40, 0], [2, 'fold', 10, 0], [1, 'check', 0, 3]])
    // Two went to the end, so their cards were turned over for everybody. The third folded, and nobody else gets to know what.
    expect(Object.keys(a!.result.shown)).toEqual(['0', '1']); expect(c!.cards).toEqual(cards('2c 7d'))
    expect([0, 1, 2].map((i) => netOf(a!, i))).toEqual([50, -40, -10])
    // Next everybody folds: nobody has to show anything, not the winner either.
    await late(id, 60_000); await call('tick', id, T[0]); await act(id, 'fold'); await act(id, 'fold')
    for (const i of [0, 1, 2]) { const l = await journal(id, i); expect(l).toHaveLength(2); expect(l[0]!.result.shown).toEqual({}) }
    expect(await journal(id, 0, 1)).toHaveLength(1)
    // Someone watching, or sitting down only now, has no part in what was played before; and it goes by person, not by seat.
    expect(await journal(id, 5)).toEqual([])
    await call('leave', id, T[2]); expect((await call('join', id, T[5], 'Phúc')).seat).not.toBeNull(); expect(await journal(id, 5)).toEqual([])
    expect(await journal(id, 2)).toHaveLength(2)
    await expect(call('hands', id, null, 0)).rejects.toThrow('BAD_INPUT'); await expect(call('hands', '5nothere1', T[0], 0)).rejects.toThrow('ROOM_NOT_FOUND')
    await expect(db.query('select * from private.poker_hands')).rejects.toThrow('permission denied')
    await admin('delete from private.poker_rooms where id = $1', [id]); expect(await admin('select 1 from private.poker_hands where room = $1', [id])).toEqual([])
  })
  it('never makes or loses a chip, never gets stuck, and pays the right people', async () => {
    let hands = 0, showdowns = 0, side = 0
    const pick = <X,>(l: readonly X[]) => l[Math.floor(Math.random() * l.length)]!
    // POKER_SECONDS=50 plays longer.
    const until = Date.now() + Number(process.env.POKER_SECONDS ?? 4) * 1000
    while (Date.now() < until || hands < 150) {
      const n = 2 + Math.floor(Math.random() * 7), { id } = await table([...Array(n)].map(() => pick([7, 60, 200, 1000, 1000, 3000])))
      await admin(`update private.poker_rooms set created_at = now() - interval '1 hour' where id = $1`, [id])
      for (let hand = 0; hand < 12; hand++) {
        let s = await state(id), steps = 0
        while (s.status === 'playing') {
          if (++steps > 200) throw new Error('the hand never ends')
          const [r] = await admin<{ token: string }>('select tokens[side] as token from private.poker_rooms where id = $1', [id]), me = T.indexOf(r!.token)
          s = await state(id, me)
          const { call: owe, min, max } = s.can!, p = Math.random()
          if (owe < 0 || s.seats.some((x) => x && (x.stack < 0 || x.bet < 0))) throw new Error('below zero')
          if (p < .02) s = await call('leave', id, T[me])
          else if (p < .05) { await late(id, 30_000); s = await call('tick', id, T[me]) }
          else if (min !== null && p < .3) s = await act(id, 'raise', pick([min, min, max, Math.min(max, min + 37)]))
          else s = owe ? await act(id, p < .5 ? 'fold' : 'call') : await act(id, 'check')
        }
        const [r] = await admin<{ stacks: number[]; paid: number[]; live: boolean[]; holes: number[]; board: number[]; result: PokerRoom['result']; button: number; owed: number }>(
          `select stacks, paid, live, holes, board, result, button, (select sum((e->>'i')::int - (e->>'o')::int) from jsonb_array_elements(book) e)::int as owed from private.poker_rooms where id = $1`, [id])
        expect(r!.stacks.reduce((a, b) => a + b)).toBe(r!.owed)
        expect(s.book.reduce((a, b) => a + b.net, 0)).toBe(0)
        hands++
        const res = r!.result!
        // Seats left in the meantime are empty now, so the shares are checked where everyone stayed.
        if (res.showdown && Object.keys(res.shown).every((i) => r!.live[+i])) {
          const value = Object.fromEntries(Object.entries(res.shown).map(([i, h]) => [i, plainScore([...h, ...r!.board])])), won = Array(8).fill(0) as number[]
          // Chip by chip: the n-th chip of everyone still in or not goes to the best hand that paid n chips.
          const left = r!.paid.reduce((a, b) => a + b), pots = new Map<string, number>()
          if (left !== res.pots.reduce((a, b) => a + b.amount, 0)) continue
          const most = Math.max(...Object.keys(value).map((i) => r!.paid[+i]!))
          for (let i = 0; i < 8; i++) for (let c = 1; c <= r!.paid[i]!; c++) {
            const at = Math.min(c, most), in_ = Object.keys(value).filter((j) => r!.paid[+j]! >= at), k = in_.join(); pots.set(k, (pots.get(k) ?? 0) + 1)
          }
          for (const [k, amount] of pots) {
            const in_ = k.split(','), best = Math.max(...in_.map((i) => value[i]!))
            const winners = [1, 2, 3, 4, 5, 6, 7, 8].map((d) => (r!.button - 1 + d) % 8).filter((i) => in_.includes(String(i)) && value[i] === best)
            winners.forEach((w, i) => { won[w]! += Math.floor(amount / winners.length) + (i < amount % winners.length ? 1 : 0) })
          }
          expect(res.won).toEqual(won)
          showdowns++; if (res.pots.length > 1) side++
        }
        const someone = s.book.findIndex((b) => b.seat !== null); if (someone < 0) break
        if (hand % 6 === 5) for (let i = 0; i < 9; i++) await journal(id, i)
        for (const t of T) { const x = await call('state', id, t); if (x.seat !== null && x.seats[x.seat]!.stack === 0 && Math.random() < .5) await call('refill', id, t); if (x.seat !== null && x.seats[x.seat]!.away) await call('rest', id, t, false) }
        await late(id, 60_000)
        const [any] = await admin<{ t: string }>('select t from private.poker_rooms, unnest(tokens) t where id = $1 and t is not null limit 1', [id])
        if (!any || (await call('tick', id, any.t)).status !== 'playing') break
      }
    }
    expect(showdowns).toBeGreaterThan(30); expect(side).toBeGreaterThan(5)
    if (process.env.POKER_SECONDS) process.stderr.write(`${hands} hands, ${showdowns} showdowns checked, ${side} with side pots\n`)
  }, 90_000)
})

describe('sizes to raise to', () => {
  const at = { pot: 60, level: 20, big: 10 }
  it('counts the pot after calling, and stays within what is allowed', () => {
    expect(sizes({ ...at, can: { call: 20, min: 40, max: 1000 } }, BET_SIZES)).toEqual([{ label: '33%', to: 46 }, { label: '50%', to: 60 }, { label: '75%', to: 80 }, { label: 'Pot', to: 100 }])
    expect(sizes({ ...at, can: { call: 20, min: 50, max: 80 } }, BET_SIZES).map((x) => x.to)).toEqual([null, 60, null, null])
    expect(sizes({ ...at, can: { call: 20, min: null, max: 35 } }, BET_SIZES).map((x) => x.to)).toEqual([null, null, null, null])
  })
  it('counts big blinds too, and mends what was saved wrong', () => {
    expect(sizes({ ...at, can: { call: 20, min: 20, max: 1000 } }, [{ n: 2.5, of: 'bb' }])).toEqual([{ label: '2,5 BB', to: 25 }])
    expect(betSizes([])).toBe(BET_SIZES)
    expect(betSizes([{ n: 0, of: 'pot' }, ...BET_SIZES.slice(1)])).toBe(BET_SIZES)
    const own = [{ n: 25, of: 'pot' }, { n: 3, of: 'bb' }, { n: 66, of: 'pot' }, { n: 150, of: 'pot' }]
    expect(betSizes(own)).toBe(own)
  })
})

describe('names of bets', () => {
  it('counts raises on a street, the big blind being the first bet', () => {
    expect(namesOf([[0, 'small', 5, 0], [1, 'big', 10, 0], [2, 'call', 10, 0], [3, 'raise', 30, 0], [0, 'raise', 90, 0], [1, 'fold', 10, 0], [2, 'raise', 200, 0], [3, 'allin', 1000, 0], [0, 'call', 1000, 0]]))
      .toEqual({ names: ['Small blind', 'Big blind', 'Call', 'Raise', '3-bet', 'Fold', '4-bet', 'All-in', 'Call'], bets: 5 })
    expect(namesOf([[0, 'check', 0, 3], [1, 'bet', 20, 3], [0, 'raise', 60, 3], [1, 'raise', 180, 3]])).toEqual({ names: ['Check', 'Bet', 'Raise', '3-bet'], bets: 3 })
    // All in for less than the bet is no raise.
    expect(namesOf([[0, 'bet', 100, 3], [1, 'allin', 40, 3]]).bets).toBe(1)
  })
})

describe('the stakes of a new table', () => {
  const fits = ({ start, big }: { start: number; big: number }) => Number.isInteger(start) && Number.isInteger(big) && big % 2 === 0 && big >= 2 && big <= 1000 && start >= big * 10 && start <= 100000
  it('keep what was just chosen and let the other follow only when it has to', () => {
    expect(withSmall({ start: 1000, big: 10 }, 25)).toEqual({ start: 1000, big: 50 }); expect(withSmall({ start: 1000, big: 10 }, 100)).toEqual({ start: 2000, big: 200 })
    expect(withStart({ start: 1000, big: 50 }, 1234)).toEqual({ start: 1234, big: 50 }); expect(withStart({ start: 1000, big: 50 }, 330)).toEqual({ start: 330, big: 32 })
  })
  it('are always such that the server takes them', async () => {
    const typed = [0, 1, 7, 19, 21, 39, 333, 499, 501, 99999, 9999999]
    for (const start of [20, 21, 1000, 100000]) for (const n of [...typed, ...START_STOPS, ...SMALL_STOPS]) { const from = withStart({ start: 1000, big: 1000 }, start); expect(fits(withStart(from, n))).toBe(true); expect(fits(withSmall(from, n))).toBe(true) }
    for (const { start, big } of [withStart({ start: 1000, big: 10 }, 0), withStart({ start: 1000, big: 1000 }, 333), withSmall({ start: 20, big: 2 }, 500), withStart({ start: 20, big: 2 }, 1e9)]) expect((await db.query<{ r: PokerRoom }>("select public.poker_create($1, '', $2, $3, 30, false) as r", ['1'.repeat(8) + '-1111-4111-8111-' + '1'.repeat(12), start, big])).rows[0]!.r).toMatchObject({ start, big })
  })
})

describe('the big blind', () => {
  it('is never paid twice running when people leave and come, and everybody gets there', async () => {
    const { id } = await table([1000, 1000, 1000, 1000])
    const big = async () => (await admin<{ blind: number; dealt: boolean[] }>('select blind, dealt from private.poker_rooms where id = $1', [id]))[0]!
    const next = async () => { for (let i = 0; i < 9 && (await state(id)).status === 'playing'; i++) await act(id, 'fold'); await late(id, 60_000); await call('tick', id, T[0]); return big() }
    let last = (await big()).blind
    const paid = [last]
    for (let n = 0; n < 16; n++) {
      if (n === 2) await call('leave', id, T[1]); if (n === 5) await call('join', id, T[1], NAMES[1], 1); if (n === 7) await call('leave', id, T[3]); if (n === 9) await call('leave', id, T[2])
      const { blind, dealt } = await next(); expect(dealt[blind - 1]).toBe(true); expect(blind).not.toBe(last); last = blind; paid.push(blind)
    }
    expect(new Set(paid).size).toBe(4)
  })
})
