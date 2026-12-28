import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { arrange } from '../src/lib/binh'

const T = [1, 2, 3, 4].map((n) => `${n}`.repeat(8) + `-1111-4111-8111-${`${n}`.repeat(12)}`), [A, B, C] = T as [string, string, string]
let db: PGlite
// Every kind of room answers with fields of its own.
const call = async (name: string, ...args: unknown[]) => (await db.query<{ r: any }>(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args)).rows[0]!.r
const admin = async <R,>(sql: string, args: unknown[] = []) => { await db.query('reset role'); try { return (await db.query<R>(sql, args)).rows } finally { await db.query('set role anon') } }

interface Kind { name: string; table: string; make: () => Promise<any>; join: (id: string, t: string) => Promise<any>; start: (id: string, t: string) => Promise<any>; leave: string; state: string; seated: boolean; set: object; seen: object; bad: object }
const KINDS: Kind[] = [
  { name: 'two at a board', table: 'rooms', seated: true, make: () => call('create_room', A, 'An', 300, 0, 'w', 'caro', true), join: (id, t) => call('join_room', id, t, 'Khách'), start: (id, t) => call('room_start', id, t), leave: 'room_leave', state: 'room_state', set: { base: 600, inc: 5, side: 'b' }, seen: { baseMs: 600_000, incMs: 5000, whiteMs: 600_000, blackMs: 600_000 }, bad: { base: 1, inc: 0, side: 'w' } },
  { name: 'Vượt Tường for four', table: 'four_rooms', seated: true, make: () => call('four_create', A, 'An', 30, 2, false), join: (id, t) => call('four_join', id, t, 'Khách'), start: (id, t) => call('four_start', id, t), leave: 'four_leave', state: 'four_state', set: { turn: 60, level: 3, teams: true }, seen: { turnMs: 60_000, level: 3, teams: true }, bad: { turn: 60, level: 9, teams: true } },
  { name: 'poker', table: 'poker_rooms', seated: false, make: () => call('poker_create', A, '', 1000, 10, 30, false), join: (id, t) => call('poker_join', id, t, 'Khách', null), start: (id, t) => call('poker_start', id, t), leave: 'poker_leave', state: 'poker_state', set: { start: 2000, big: 20, turn: 60 }, seen: { start: 2000, big: 20, turnMs: 60_000 }, bad: { start: 100, big: 20, turn: 60 } },
  { name: 'Cá ngựa', table: 'horse_rooms', seated: false, make: () => call('horse_create', A, 30, 1, 2), join: (id, t) => call('horse_join', id, t, 'Khách', null), start: (id, t) => call('horse_start', id, t), leave: 'horse_leave', state: 'horse_state', set: { turn: 15, level: 2, horses: 4 }, seen: { turnMs: 15_000, level: 2, horses: 4 }, bad: { turn: 15, level: 2, horses: 5 } },
  { name: 'Bài binh', table: 'binh_rooms', seated: false, make: () => call('binh_create', A, 90, true), join: (id, t) => call('binh_join', id, t, 'Khách', null), start: (id, t) => call('binh_start', id, t), leave: 'binh_leave', state: 'binh_state', set: { turn: 180, hints: false }, seen: { turnMs: 180_000, hints: false }, bad: { turn: 5, hints: false } },
  { name: 'Bắn tàu', table: 'ship_rooms', seated: true, make: () => call('ship_create', A, 'An', 30, false, true), join: (id, t) => call('ship_join', id, t, 'Khách'), start: (id, t) => call('ship_start', id, t), leave: 'ship_leave', state: 'ship_state', set: { turn: 60, again: true }, seen: { shotMs: 60_000, again: true }, bad: { turn: 60 } },
  { name: 'Khai Hoang', table: 'land_rooms', seated: false, make: () => call('land_create', A, 60, 10, 1), join: (id, t) => call('land_join', id, t, 'Khách', null), start: (id, t) => call('land_start', id, t), leave: 'land_leave', state: 'land_state', set: { turn: 120, goal: 8, board: 3 }, seen: { turnMs: 120_000, goal: 8, board: 3 }, bad: { turn: 120, goal: 2, board: 3 } },
  // A village needs four people.
  { name: 'Ma sói', table: 'wolf_rooms', seated: false, make: () => call('wolf_create', A, 120, 0, 15), join: (id, t) => call('wolf_join', id, t, 'Khách', null), start: async (id, t) => { for (const x of T.slice(2)) await call('wolf_join', id, x, 'Thêm', null).catch(() => null); return call('wolf_start', id, t) }, leave: 'wolf_leave', state: 'wolf_state', set: { turn: 300, wolves: 1, roles: 3 }, seen: { turnMs: 300_000, wolves: 1, roles: 3 }, bad: { turn: 300, wolves: 9, roles: 3 } },
]

beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  await db.exec('set role anon')
}, 30_000)

describe.each(KINDS)('the host of $name', (k) => {
  const state = (id: string, t: string | null) => call(k.state, id, t)
  const both = async () => { const { id } = await k.make(); if (!k.seated) await k.join(id, A); await k.join(id, B); return id as string }
  const seat = async (id: string, t: string) => { const s = (await state(id, t)).seat; return s === 'w' ? 0 : s === 'b' ? 1 : s }

  it('is whoever opened it, and nobody else starts the game', async () => {
    const s = await k.make()
    expect([s.hosting, s.host !== null, s.status]).toEqual([true, k.seated, 'waiting'])
    const id = await both()
    expect([(await state(id, A)).hosting, (await state(id, B)).hosting, (await state(id, null)).hosting]).toEqual([true, false, false]); expect((await state(id, B)).host).toBe(await seat(id, A))
    expect((await state(id, B)).status).toBe('waiting'); await k.start(id, B).then((s) => expect(s.status).toBe('waiting'), (e) => expect(String(e)).toContain('NOT_HOST'))
    expect((await k.start(id, A)).status).not.toBe('waiting')
    expect(JSON.stringify(await state(id, B))).not.toMatch(/-1111-/)
  })
  it('changes the settings', async () => {
    const id = await both()
    await expect(call('host_set', id, B, k.set)).rejects.toThrow('NOT_HOST'); await expect(call('host_set', id, A, k.bad)).rejects.toThrow('BAD_INPUT')
    expect(await call('host_set', id, A, k.set)).toMatchObject({ ...k.seen, setup: null, hosting: true })
    expect((await k.start(id, A)).status).not.toBe('waiting')
  })
  it('can hand the room over, and leaving passes it on', async () => {
    const id = await both()
    await expect(call('host_give', id, B, 0)).rejects.toThrow('NOT_HOST'); await expect(call('host_give', id, A, null)).rejects.toThrow('SEAT_EMPTY'); await expect(call('host_give', id, A, 7)).rejects.toThrow('SEAT_EMPTY')
    expect(await call('host_give', id, A, await seat(id, B))).toMatchObject({ hosting: false, host: await seat(id, B) }); expect((await state(id, B)).hosting).toBe(true)
    await call(k.leave, id, B); expect((await state(id, A)).hosting).toBe(true)
  })
  it('can close it for everybody', async () => {
    const id = await both()
    await expect(call('host_close', id, B)).rejects.toThrow('NOT_HOST')
    await call('host_close', id, A)
    for (const t of [A, B, null]) await expect(state(id, t)).rejects.toThrow('ROOM_SHUT')
    await expect(k.join(id, C)).rejects.toThrow(/ROOM_SHUT|ROOM_FULL/)
  })
  it('loses it after five minutes without company, but not once somebody came', async () => {
    const age = (id: string, s: number) => admin(`update private.${k.table} set alone_at = clock_timestamp() - $2::int * interval '1 second' where id = $1`, [id, s])
    const a = await k.make(); if (!k.seated) await k.join(a.id, A)
    expect(a.closesMs).toBeGreaterThan(290_000); await age(a.id, 200)
    expect((await state(a.id, A)).closesMs).toBeLessThan(101_000)
    await call('host_here', a.id, A); expect((await state(a.id, A)).closesMs).toBeLessThan(101_000)
    await k.join(a.id, B); expect((await state(a.id, A)).closesMs).toBeNull()
    // Alone again: the five minutes start again.
    await call(k.leave, a.id, B); expect((await state(a.id, A)).closesMs).toBeGreaterThan(290_000)
    await age(a.id, 301)
    await expect(state(a.id, A)).rejects.toThrow('ROOM_CLOSED'); await expect(k.join(a.id, B)).rejects.toThrow('ROOM_CLOSED')
    // Later on it is gone altogether.
    await db.query('reset role'); await db.query(`alter table private.${k.table} disable trigger hosted`); await db.query(`update private.${k.table} set alone_at = now() - interval '2 hours' where id = $1`, [a.id]); await db.query(`alter table private.${k.table} enable trigger hosted`); await db.query('set role anon')
    await k.make(); await expect(state(a.id, A)).rejects.toThrow('ROOM_NOT_FOUND')
  })
  it('can be replaced by somebody seated when away for long', async () => {
    const id = await both()
    expect((await state(id, B)).hostAway).toBe(false); await expect(call('host_claim', id, B)).rejects.toThrow('HOST_BACK')
    await admin(`update private.${k.table} set owner_at = now() - interval '2 minutes' where id = $1`, [id])
    expect((await state(id, B)).hostAway).toBe(true); await expect(call('host_claim', id, C)).rejects.toThrow('NOT_A_PLAYER')
    expect(await call('host_claim', id, B)).toMatchObject({ hosting: true, hostAway: false }); await expect(call('host_here', id, A)).rejects.toThrow('NOT_HOST')
  })
})

describe('hosts', () => {
  it('of rooms opened by an older page start as they used to', async () => {
    const r = await call('create_room', A, 'An', 300, 0, 'w', 'chess'); expect((await call('join_room', r.id, B, 'B')).status).toBe('playing')
    const s = await call('ship_create', A, 'An', 30, false); expect((await call('ship_join', s.id, B, 'B')).status).toBe('placing')
  })
  it('keep the room in a rematch, and swap sides before the start', async () => {
    const { id } = await call('create_room', A, 'An', 300, 0, 'w', 'caro', true); await call('join_room', id, B, 'Bình')
    expect(await call('host_set', id, A, { base: 300, inc: 0, side: 'b' })).toMatchObject({ seat: 'b', white: 'Bình', black: 'An', host: 1 })
    await call('host_give', id, A, 0); await call('room_start', id, B); await call('room_action', id, A, 'resign'); await call('room_action', id, A, 'rematch')
    const { nextId } = await call('room_action', id, B, 'rematch'); expect(await call('room_state', nextId, B)).toMatchObject({ hosting: true, status: 'playing' })
  })
  it('of poker give everybody the new stack before the first hand, and later change only the next hand', async () => {
    const { id } = await call('poker_create', A, '', 1000, 10, 30, false); await call('poker_join', id, B, 'B', 0); await call('poker_join', id, C, 'C', 1)
    let s = await call('host_set', id, A, { start: 2000, big: 20, turn: 30 }); expect(s.seats.slice(0, 2).map((x: any) => x.stack)).toEqual([2000, 2000]); expect(s.book.map((b: any) => b.net)).toEqual([0, 0])
    // The host is standing and still deals.
    s = await call('poker_start', id, A); expect([s.status, s.seat, s.pot, s.cards]).toEqual(['playing', null, 30, null])
    expect(s.acts.map((a: any) => a[1])).toEqual(['small', 'big'])
    s = await call('host_set', id, A, { start: 2000, big: 100, turn: 60 }); expect([s.big, s.turnMs, s.setup]).toEqual([20, 30_000, { start: 2000, big: 100, turn_ms: 60_000 }])
    const who = s.side === 0 ? B : C; s = await call('poker_act', id, who, s.hand, s.step, 'fold', null); expect([s.status, s.big, s.setup]).toEqual(['between', 100, null])
    expect(await call('poker_past', id, 99)).toEqual([{ hand: 1, won: [{ name: s.past[0].won[0].name, amount: s.past[0].won[0].amount, kind: null }] }]); expect(await call('poker_past', id, 1)).toEqual([])
  })
  it('of Cá ngựa change a finished race only when the next one starts', async () => {
    const { id } = await call('horse_create', A, 30, 1, 2); await call('horse_join', id, A, 'A', 0); await call('horse_bot', id, A, 1, true); await call('horse_start', id, A)
    await admin("update private.horse_rooms set status = 'over', winner = 1 where id = $1", [id])
    expect(await call('host_set', id, A, { turn: 60, level: 1, horses: 4 })).toMatchObject({ horses: 2, setup: { horses: 4 } })
    expect(await call('horse_start', id, A)).toMatchObject({ horses: 4, turnMs: 60_000, setup: null, status: 'playing' })
  })
  it('of Bài binh set the points standing, and every hand can be looked up later', async () => {
    const pay = [4, 5, 2, 8, 10, 3, 3, 1, 40, 20, 9, 8, 7], { id } = await call('binh_create', A, 90, true)
    expect(await call('binh_pay', id, A, pay)).toMatchObject({ pay, nextPay: pay })
    await call('binh_join', id, B, 'B', 0); await call('binh_join', id, C, 'C', 1); await call('binh_start', id, A)
    for (let n = 0; n < 25; n++) {
      for (const t of [B, C]) { const s = await call('binh_state', id, t); if (s.status === 'playing' && !s.seats[s.seat].done) await call('binh_lay', id, t, s.hand, arrange(s.cards, 0), true) }
      const s = await call('binh_state', id, B); expect(s.status).toBe('between')
      if (n === 24) break
      for (const t of [B, C]) await call('binh_ready', id, t, s.hand)
    }
    const first = await call('binh_past', id, 26), rest = await call('binh_past', id, first.at(-1).hand)
    expect(first.map((h: any) => h.hand)).toEqual(Array.from({ length: 20 }, (_, i) => 25 - i)); expect(rest.map((h: any) => h.hand)).toEqual([5, 4, 3, 2, 1])
    expect(first[0].laid[0]).toHaveLength(13); expect(first[0].pay).toEqual(pay); expect(first[0].net[0] + first[0].net[1]).toBe(0)
  })
  it('of a room for four keep it in the next one', async () => {
    const { id } = await call('four_create', A, 'An', 30, 2, false); await call('four_join', id, B, 'B'); await call('four_start', id, A)
    await admin("update private.four_rooms set status = 'over', reason = 'goal', winner = 0 where id = $1", [id])
    const next = await call('four_again', id, B); expect(next.hosting).toBe(true); expect(await call('four_again', id, A)).toMatchObject({ id: next.id, hosting: true }); expect((await call('four_state', next.id, B)).hosting).toBe(false)
  })
})
