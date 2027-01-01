import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'

const T = [1, 2, 3, 4].map((n) => `${n}`.repeat(8) + `-1111-4111-8111-${`${n}`.repeat(12)}`), [A, B, C, D] = T as [string, string, string, string]
let db: PGlite
const call = async (name: string, ...args: unknown[]) => (await db.query<{ r: any }>(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args)).rows[0]!.r
const admin = async <R,>(sql: string, args: unknown[] = []) => { await db.query('reset role'); try { return (await db.query<R>(sql, args)).rows } finally { await db.query('set role anon') } }

interface Kind { name: string; table: string; make: () => Promise<any>; pre: string; join?: string; state?: string; seated: boolean; picks: boolean; leave: string }
const KINDS: Kind[] = [
  { name: 'two at a board', table: 'rooms', seated: true, picks: false, pre: 'room', join: 'join_room', leave: 'room_leave', make: () => call('create_room', A, 'An', 300, 0, 'w', 'caro', true) },
  { name: 'Vượt Tường for four', table: 'four_rooms', seated: true, picks: false, pre: 'four', leave: 'four_leave', make: () => call('four_create', A, 'An', 30, 2, false) },
  { name: 'Bắn tàu', table: 'ship_rooms', seated: true, picks: false, pre: 'ship', leave: 'ship_leave', make: () => call('ship_create', A, 'An', 30, false, true) },
  { name: 'poker', table: 'poker_rooms', seated: false, picks: true, pre: 'poker', leave: 'poker_leave', make: () => call('poker_create', A, '', 1000, 10, 30, false) },
  { name: 'Cá ngựa', table: 'horse_rooms', seated: false, picks: true, pre: 'horse', leave: 'horse_leave', make: () => call('horse_create', A, 30, 1, 2) },
  { name: 'Bài binh', table: 'binh_rooms', seated: false, picks: true, pre: 'binh', leave: 'binh_leave', make: () => call('binh_create', A, 90, true) },
  { name: 'Khai Hoang', table: 'land_rooms', seated: false, picks: true, pre: 'land', leave: 'land_leave', make: () => call('land_create', A, 60, 10, 1) },
  { name: 'Ma sói', table: 'wolf_rooms', seated: false, picks: true, pre: 'wolf', leave: 'wolf_leave', make: () => call('wolf_create', A, 120, 0, 15) },
  { name: 'Lá Cuối', table: 'uno_rooms', seated: false, picks: true, pre: 'uno', leave: 'uno_leave', make: () => call('uno_create', A, 30, true, false) },
  { name: 'Bầu Cua', table: 'crab_rooms', seated: false, picks: true, pre: 'crab', leave: 'crab_leave', make: () => call('crab_create', A, 20, 20, 1) },
]
const seatOf = (s: any) => (s.seat === 'w' ? 0 : s.seat === 'b' ? 1 : s.seat)

beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  await db.exec('set role anon')
}, 30_000)

describe.each(KINDS)('the door of $name', (k) => {
  const join = (id: string, t: string, name = 'Khách', seat: number | null = null) => (k.picks ? call(k.join ?? `${k.pre}_join`, id, t, name, seat) : call(k.join ?? `${k.pre}_join`, id, t, name))
  const state = (id: string, t: string | null) => call(`${k.pre}_state`, id, t)
  const room = async () => { const { id } = await k.make(); await call('host_door', id, A, true); if (!k.seated) await join(id, A, 'An', 0); return id as string }

  it('is open unless the host shuts it, so that older pages go on working', async () => {
    const s = await k.make()
    expect(s).toMatchObject({ door: false, hush: false, asks: [], asked: null })
    expect(seatOf(await join(s.id, B))).not.toBeNull()
  })
  it('lets nobody in without the host, and those once let in for good', async () => {
    const id = await room()
    await expect(join(id, B)).rejects.toThrow('ASK_FIRST')
    const mine = await call('seat_ask', id, B, 'Bình', 1)
    expect(mine).toMatchObject({ door: true, asked: { state: 'wait', seat: 1 } }); expect(mine.asks).toMatchObject([{ name: 'Bình', seat: 1, mine: true }])
    const seen = await state(id, A), n = seen.asks[0].n
    expect(seen.asks).toEqual([{ n, name: 'Bình', seat: 1, mine: false }]); expect(JSON.stringify(seen)).not.toMatch(/-1111-/); expect((await state(id, null)).asked).toBeNull()
    await expect(call('host_answer', id, B, n, true)).rejects.toThrow('NOT_HOST'); await expect(join(id, B)).rejects.toThrow('ASK_FIRST')
    expect((await call('host_answer', id, A, n, true)).asks).toEqual([]); await expect(call('host_answer', id, A, n, false)).rejects.toThrow('ASK_GONE')
    expect((await state(id, B)).asked.state).toBe('yes')
    const inn = await join(id, B, 'Bình', k.picks ? 1 : null); expect(seatOf(inn)).not.toBeNull()
    await call(k.leave, id, B); expect(seatOf(await join(id, B, 'Bình'))).not.toBeNull()
    await expect(join(id, C)).rejects.toThrow('ASK_FIRST')
  })
  it('makes somebody turned down wait a minute', async () => {
    const id = await room(), n = (await call('seat_ask', id, B, 'Bình', null)).asks[0].n
    await call('host_answer', id, A, n, false)
    const s = await state(id, B); expect(s.asked.state).toBe('no'); expect(s.asked.waitMs).toBeGreaterThan(55_000); expect(s.asks).toEqual([])
    await expect(call('seat_ask', id, B, 'Bình', null)).rejects.toThrow('ASK_LATER'); await expect(join(id, B)).rejects.toThrow('ASK_FIRST')
    await admin(`update private.asks set at = clock_timestamp() - interval '61 seconds' where room = $1 and token = $2`, [id, B])
    expect((await state(id, B)).asked).toBeNull(); expect((await call('seat_ask', id, B, 'Bình', null)).asked.state).toBe('wait')
  })
  it('keeps the order of asking, and forgets who gave up or went away', async () => {
    const id = await room()
    const first = (await call('seat_ask', id, B, 'Bình', null)).asks[0].n; await call('seat_ask', id, C, 'Chi', 1)
    const v = (await call('seat_ask', id, B, 'Bình', 1)).version; expect((await call('seat_ask', id, B, 'Bình', 1)).version, 'saying it again is no news').toBe(v)
    expect((await state(id, A)).asks.map((a: any) => [a.n === first, a.name, a.seat])).toEqual([[true, 'Bình', 1], [false, 'Chi', 1]])
    expect((await call('seat_unask', id, B)).asked).toBeNull()
    await admin(`update private.asks set at = clock_timestamp() - interval '6 minutes' where room = $1 and state = 'wait'`, [id])
    expect((await state(id, A)).asks).toEqual([]); expect((await call('seat_ask', id, C, 'Chi', 1)).asks).toHaveLength(1)
  })
  it('gives the host two minutes to answer before an empty room closes', async () => {
    const id = await room()
    await admin(`update private.${k.table} set alone_at = clock_timestamp() - interval '290 seconds' where id = $1`, [id])
    expect((await call('seat_ask', id, B, 'Bình', null)).closesMs).toBeGreaterThan(110_000)
  })
  it('opens for all who wait, and shuts again without touching those inside', async () => {
    const id = await room(); await call('seat_ask', id, B, 'Bình', null)
    await expect(call('host_door', id, B, false)).rejects.toThrow('NOT_HOST')
    expect(await call('host_door', id, A, false)).toMatchObject({ door: false, asks: [] })
    await join(id, B); await call('host_door', id, A, true); expect(seatOf(await join(id, B))).not.toBeNull()
    await call(k.leave, id, B); expect(seatOf(await join(id, B))).not.toBeNull(); await expect(join(id, D)).rejects.toThrow('ASK_FIRST')
  })
  it('lets the next host answer, and the last one back in', async () => {
    const id = await room(); const { n } = (await call('seat_ask', id, B, 'Bình', null)).asks[0]
    await call('host_answer', id, A, n, true); const at = seatOf(await join(id, B))
    await call('host_give', id, A, at); await call(k.leave, id, A)
    const ask = (await call('seat_ask', id, C, 'Chi', null)).asks[0]
    await expect(call('host_answer', id, A, ask.n, true)).rejects.toThrow('NOT_HOST'); await call('host_answer', id, B, ask.n, false)
    expect(seatOf(await join(id, A))).not.toBeNull()
  })
  it('has a voice the host can silence', async () => {
    const id = await room()
    await expect(call('host_hush', id, B, true)).rejects.toThrow('NOT_HOST')
    expect((await call('host_hush', id, A, true)).hush).toBe(true); expect((await state(id, null)).hush).toBe(true); expect((await call('host_hush', id, A, false)).hush).toBe(false)
  })
  it('takes no nonsense', async () => {
    const id = await room()
    await expect(call('seat_ask', id, B, 'x', 40)).rejects.toThrow('BAD_INPUT'); await expect(call('seat_ask', id, null, 'x', 0)).rejects.toThrow('BAD_INPUT')
    await expect(call('seat_ask', `${id.slice(0, -1)}!`, B, 'x', 0)).rejects.toThrow('ROOM_NOT_FOUND')
    expect((await call('seat_ask', id, A, 'An', null)).asks, 'the host need not ask').toEqual([])
    await call('host_close', id, A); await expect(call('seat_ask', id, B, 'Bình', null)).rejects.toThrow('ROOM_SHUT')
  })
})

describe('the next game', () => {
  const inside = async (id: string, join: string, t: string) => { const { n } = (await call('seat_ask', id, t, 'Khách', null)).asks[0]; await call('host_answer', id, A, n, true); await call(join, id, t, 'Khách') }
  it('of two keeps door, silence and guests', async () => {
    const { id } = await call('create_room', A, 'An', 300, 0, 'w', 'chess', true); await call('host_door', id, A, true); await call('host_hush', id, A, true)
    await inside(id, 'join_room', B); await call('room_start', id, A)
    await call('room_action', id, A, 'resign'); await call('room_action', id, A, 'rematch'); const { nextId } = await call('room_action', id, B, 'rematch')
    expect(await call('room_state', nextId, A)).toMatchObject({ door: true, hush: true, hosting: true })
    await expect(call('join_room', nextId, C, 'Chi')).rejects.toThrow('ASK_FIRST')
  })
  it('of four lets the same people in without asking', async () => {
    const { id } = await call('four_create', A, 'An', 30, 2, false); await call('host_door', id, A, true)
    await inside(id, 'four_join', B); await call('four_start', id, A); await admin(`update private.four_rooms set status = 'over' where id = $1`, [id])
    const next = await call('four_again', id, B); expect(next.id).not.toBe(id); expect(next.door).toBe(true)
    expect((await call('four_again', id, A)).hosting).toBe(true); await expect(call('four_join', next.id, C, 'Chi')).rejects.toThrow('ASK_FIRST')
  })
})

describe('what the review found', () => {
  const ALL: [string, unknown[]][] = [['binh', [60, true]], ['crab', [20, 20, 0]], ['horse', [60, 1, 2]], ['land', [60, 10, 1]], ['uno', [30, 500, true]], ['wolf', [120, 0, 15]]]
  it('tells only people at the table where the voices meet', async () => {
    const seen = new Set<string>()
    for (const [pre, args] of ALL) {
      const { id } = await call(`${pre}_create`, A, ...args).catch(async () => (await KINDS.find((k) => k.pre === pre)!.make()))
      const a = await call(`${pre}_join`, id, A, 'An', 0), b = await call(`${pre}_join`, id, B, 'Bình', 1)
      expect(a.voice).toMatch(/^[0-9a-f]{32}$/); expect(b.voice).toBe(a.voice); seen.add(a.voice)
      for (const t of [C, null]) expect((await call(`${pre}_state`, id, t)).voice).toBeNull()
    }
    expect(seen.size).toBe(ALL.length)
    await expect(db.query('select * from private.salt')).rejects.toThrow()
  })
  it('lets the host turn down everybody at once, and nobody else', async () => {
    const k = KINDS.find((x) => x.pre === 'binh')!, { id } = await k.make(); await call('host_door', id, A, true); await call('binh_join', id, A, 'An', 0)
    for (const t of [B, C, D]) await call('seat_ask', id, t, 'Khách', null)
    await expect(call('host_refuse', id, B)).rejects.toThrow()
    expect((await call('host_refuse', id, A)).asks).toEqual([]); expect((await call('binh_state', id, C)).asked.state).toBe('no')
  })
  it('keeps the names of a finished game when seats change hands', async () => {
    for (const pre of ['horse', 'land']) {
      const { id } = await KINDS.find((x) => x.pre === pre)!.make()
      await call(`${pre}_join`, id, A, 'An', 0); await call(`${pre}_join`, id, B, 'Bình', 1); await call(`${pre}_start`, id, A)
      expect((await call(`${pre}_state`, id, A)).finish).toBeNull()
      await admin(`update private.${pre}_rooms set status = 'over', winner = $2, turn_at = null where id = $1`, [id, pre === 'land' ? 2 : 1])
      await call(`${pre}_leave`, id, B); await call(`${pre}_join`, id, C, 'Chi', 1)
      expect((await call(`${pre}_state`, id, C)).finish).toMatchObject({ seat: null }); expect((await call(`${pre}_state`, id, B)).finish).toMatchObject({ seat: 1 })
      expect((await call(`${pre}_state`, id, C)).finish.names[1]).toBe('Bình')
    }
  })
  it('lets nobody leave a stable without a token', async () => {
    const { id } = await KINDS.find((x) => x.pre === 'horse')!.make(); await call('horse_join', id, A, 'An', 0)
    await call('horse_leave', id, null).catch(() => {}); expect((await call('horse_state', id, A)).seats[0].name).toBe('An')
  })
})
