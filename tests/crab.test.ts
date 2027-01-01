import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { type CrabRoom, PICS, type Pic, add, again, pays, sum, told } from '../src/lib/crab'

const T = [1, 2, 3, 4].map((n) => `${n}`.repeat(8) + `-1111-4111-8111-${`${n}`.repeat(12)}`)
let db: PGlite
const call = async (name: string, ...args: unknown[]) => (await db.query<{ r: CrabRoom }>(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args)).rows[0]!.r
const admin = async <R,>(sql: string, args: unknown[] = []) => { await db.query('reset role'); try { return (await db.query<R>(sql, args)).rows } finally { await db.query('set role anon') } }
const state = (id: string, i: number | null = null) => call('crab_state', id, i === null ? null : T[i])
const open = async (n: number, bank = 0, most = 20) => { const { id } = await call('crab_create', T[0], 20, most, bank); for (let i = 0; i < n; i++) await call('crab_join', id, T[i], `Người ${i + 1}`, i); return id }
const bet = async (id: string, i: number, bets: number[], done = false, round?: number) => call('crab_bet', id, T[i], round ?? (await state(id)).round, bets, done)
const up = async (id: string) => { await admin("update private.crab_rooms set due_at = clock_timestamp() - interval '1 second' where id = $1", [id]); return call('crab_tick', id, T[0], (await state(id)).step) }
const next = async (id: string) => { await admin("update private.crab_rooms set next_at = clock_timestamp() where id = $1", [id]); return call('crab_tick', id, T[0], (await state(id)).step) }

beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  await db.exec('set role anon')
}, 30_000)

describe('the counting', () => {
  it('pays once for every die that shows the picture, and takes the rest', () => {
    expect(pays([4, 4, 5], [0, 0, 0, 0, 5, 0])).toBe(10); expect(pays([4, 4, 4], [0, 0, 0, 0, 5, 0])).toBe(15); expect(pays([4, 4, 5], [3, 0, 0, 0, 5, 1])).toBe(8); expect(pays([0, 1, 2], [0, 0, 0, 7, 0, 0])).toBe(-7)
    expect(told([4, 5, 4])).toBe('2 cua, 1 tôm')
  })
  it('gives the bank about eight in a hundred, as the guide says', () => {
    let all = 0
    for (const a of PICS) for (const b of PICS) for (const c of PICS) all += pays([a, b, c], [1, 0, 0, 0, 0, 0])
    expect(all / 216).toBeCloseTo(-17 / 216)
  })
  it('never lets more on the mat than the limit', () => {
    expect(add([0, 8, 0, 0, 0, 0], 1, 5, 10)).toEqual([0, 10, 0, 0, 0, 0]); expect(add([10, 0, 0, 0, 0, 0], 1, 5, 10)).toEqual([10, 0, 0, 0, 0, 0]); expect(again([10, 5, 5, 0, 0, 0], 12)).toEqual([10, 2, 0, 0, 0, 0])
  })
})

describe('a round', () => {
  it('adds up exactly as the pictures say, with the bank on the other side', async () => {
    const id = await open(3, 2); let s = await call('crab_start', id, T[0]); expect(s).toMatchObject({ status: 'playing', round: 1, banker: 0 })
    const seen = new Set<Pic>(), total = [0, 0, 0]
    for (let n = 1; n <= 25; n++) {
      const b = [1, 2, 0, 0, 5, 0], c = [0, 0, 7, 1, 0, 0]
      await bet(id, 1, b); await bet(id, 2, c); expect(JSON.stringify(await state(id))).not.toMatch(/dice":\[\d,\d,\d\],"names/)
      s = await up(id); const { dice, net } = s.result!; dice.forEach((d) => seen.add(d)); expect(dice).toHaveLength(3)
      expect(net.slice(0, 3)).toEqual([0 - (pays(dice, b) + pays(dice, c)), pays(dice, b), pays(dice, c)]); net.slice(0, 3).forEach((x, i) => { total[i]! += x })
      expect(s.seats.slice(0, 3).map((p) => p!.points)).toEqual(total); expect(s.past[0]).toMatchObject({ round: n, dice, banker: 'Người 1' }); await next(id)
    }
    expect(seen.size).toBe(6); expect((await state(id)).seats[1]!.played).toBe(25); expect(sum(total)).toBe(0)
  })
  it('throws every picture about as often', async () => {
    const id = await open(1); await call('crab_start', id, T[0]); const rows = await admin<{ d: number; n: number }>("select d::int, count(*)::int as n from (select jsonb_array_elements_text((private.crab_lift(r)).result -> 'dice') as d from private.crab_rooms r, generate_series(1, 2000) where r.id = $1) x group by d order by d", [id])
    expect(rows.map((r) => r.d)).toEqual([0, 1, 2, 3, 4, 5]); for (const r of rows) expect(Math.abs(r.n - 1000)).toBeLessThan(160)
  })
  it('takes no nonsense, nothing over the limit, nothing late, and nothing from the bank', async () => {
    const id = await open(2, 2); await call('crab_start', id, T[0])
    for (const bad of [[1, 2, 3], [-1, 0, 0, 0, 0, 0], [21, 0, 0, 0, 0, 0], [10, 10, 1, 0, 0, 0], [null, 0, 0, 0, 0, 0]]) await expect(bet(id, 1, bad as number[])).rejects.toThrow('BAD_INPUT')
    await expect(bet(id, 2, [1, 0, 0, 0, 0, 0])).rejects.toThrow('NOT_A_PLAYER')
    expect((await bet(id, 0, [5, 0, 0, 0, 0, 0])).bets[0]).toEqual([0, 0, 0, 0, 0, 0]); expect((await bet(id, 1, [5, 0, 0, 0, 0, 0], false, 7)).bets[1]![0]).toBe(0)
    expect((await bet(id, 1, [5, 0, 0, 0, 0, 0])).bets[1]![0]).toBe(5); expect((await bet(id, 1, [2, 0, 0, 0, 0, 0], true)).bets[1]![0]).toBe(2)
    expect((await bet(id, 1, [9, 0, 0, 0, 0, 0])).bets[1]![0], 'said that is all').toBe(2)
    await up(id); expect((await bet(id, 1, [9, 0, 0, 0, 0, 0])).bets[1]![0]).toBe(2)
  })
  it('lets the bank lift the bowl only when all have put down', async () => {
    const id = await open(3, 2); await call('crab_start', id, T[0]); await admin("update private.crab_rooms set began_at = began_at - interval '7 seconds' where id = $1", [id])
    await bet(id, 1, [1, 0, 0, 0, 0, 0], true); expect((await call('crab_open', id, T[0], 1)).status).toBe('playing')
    const s = await bet(id, 2, [0, 0, 0, 0, 0, 0], true); expect(s.leftMs).toBeLessThanOrEqual(8000); expect(s.leftMs).toBeGreaterThan(7000)
    expect((await call('crab_open', id, T[1], 1)).status).toBe('playing'); expect((await call('crab_open', id, T[0], 1)).status).toBe('between')
  })
  it('does not go up before its time, or twice', async () => {
    const id = await open(2); let s = await call('crab_start', id, T[0]); expect((await call('crab_tick', id, T[1], s.step)).status).toBe('playing')
    await bet(id, 0, [1, 0, 0, 0, 0, 0]); s = await up(id); const points = s.seats[0]!.points; s = await call('crab_tick', id, T[1], s.step - 1); expect(s.seats[0]!.points).toBe(points)
    await call('crab_ready', id, T[0], 1); expect((await state(id)).status).toBe('between'); expect(await call('crab_ready', id, T[1], 1)).toMatchObject({ status: 'playing', round: 2, result: null })
  })
})

describe('the bank', () => {
  it('goes around, machines too, and passes over whoever is away', async () => {
    const id = await open(2, 1); await call('crab_bot', id, T[0], 4, true); await call('crab_start', id, T[0]); const had = [(await state(id)).banker]
    for (let i = 0; i < 4; i++) { await admin('update private.crab_rooms set lapses = array_fill(0, array[8]) where id = $1', [id]); await up(id); had.push((await next(id)).banker) }
    expect(had).toEqual([0, 1, 4, 0, 1])
    await admin("update private.crab_rooms set away[1] = true where id = $1", [id]); await up(id); expect((await next(id)).banker).toBe(4); await up(id); expect((await next(id)).banker).toBe(1)
  })
  it('stays with the app when somebody is alone, or when the host only watches', async () => {
    let id = await open(1, 1); expect((await call('crab_start', id, T[0])).banker).toBeNull()
    id = (await call('crab_create', T[0], 20, 20, 2)).id; await call('crab_join', id, T[1], 'B'); await call('crab_join', id, T[2], 'C'); expect((await call('crab_start', id, T[0])).banker).toBeNull()
  })
  it('goes to the app when its owner leaves in the middle', async () => {
    const id = await open(3, 1); await call('crab_start', id, T[0]); await bet(id, 1, [4, 0, 0, 0, 0, 0]); const s = await call('crab_leave', id, T[0])
    expect(s).toMatchObject({ banker: null, status: 'playing' }); expect(s.bets[1]![0]).toBe(4)
    await admin("update private.crab_rooms set due_at = clock_timestamp() - interval '1 second' where id = $1", [id]); const r = (await call('crab_tick', id, T[1], (await state(id)).step)).result!; expect(r.net[0]).toBe(0); expect(r.net[1]).toBe(pays(r.dice, [4, 0, 0, 0, 0, 0]))
  })
})

describe('people coming and going', () => {
  it('machines stay within the limit and wait for nobody', async () => {
    const id = await open(1, 0, 10); for (const x of [1, 2, 3, 4, 5, 6, 7]) await call('crab_bot', id, T[0], x, true)
    await call('crab_start', id, T[0])
    for (let i = 0; i < 12; i++) { const s = await state(id); for (const b of s.bets.slice(1)) { expect(sum(b)).toBeGreaterThan(0); expect(sum(b)).toBeLessThanOrEqual(10) } await up(id); await next(id) }
  })
  it('take their points along to another seat, and what was on the mat back when they leave', async () => {
    const id = await open(2); await call('crab_start', id, T[0]); await bet(id, 1, [3, 0, 0, 0, 0, 0]); const s = await up(id), points = s.seats[1]!.points
    expect((await call('crab_join', id, T[1], '', 6)).seats[6]).toMatchObject({ name: 'Người 2', points, played: 1 }); await next(id); await bet(id, 1, [3, 0, 0, 0, 0, 0])
    expect(sum((await call('crab_leave', id, T[1])).bets.flat())).toBe(0); expect((await call('crab_join', id, T[1], 'B')).seats[1]).toMatchObject({ points: 0, since: 2 })
  })
  it('a newcomer may take part at once, also in place of a machine', async () => {
    const id = await open(1); await call('crab_bot', id, T[0], 3, true); await call('crab_start', id, T[0]); const s = await call('crab_join', id, T[1], 'B', 3)
    expect(s.seats[3]).toMatchObject({ name: 'B', bot: false, ready: false }); expect(sum(s.bets[3]!)).toBe(0); expect((await bet(id, 1, [0, 0, 2, 0, 0, 0])).bets[3]![2]).toBe(2)
  })
  it('are away after three idle rounds, stop the game when nobody is left, and come back', async () => {
    const id = await open(1); await call('crab_start', id, T[0]); await up(id); await next(id); await bet(id, 0, [0, 0, 0, 0, 0, 0], true); await up(id)
    for (let i = 0; i < 3; i++) { await next(id); await up(id) }
    expect(await state(id)).toMatchObject({ status: 'between', nextMs: null }); expect((await state(id)).seats[0]!.away).toBe(true)
    expect((await call('crab_join', id, T[0], '')).nextMs).toBeGreaterThan(0)
  })
  it('settings wait for the end of the round, and phrases reach the others', async () => {
    const id = await open(2); await call('crab_start', id, T[0]); expect(await call('host_set', id, T[0], { turn: 30, most: 50, bank: 1 })).toMatchObject({ most: 20, setup: { most: 50 } })
    expect(await up(id)).toMatchObject({ most: 50, bank: 1, turnMs: 30_000, setup: null }); await expect(call('host_set', id, T[0], { turn: 30, most: 50, bank: 5 })).rejects.toThrow('BAD_INPUT')
    expect((await call('say', id, T[1], 3)).says).toHaveLength(1)
  })
  it('hides who is who', async () => { const id = await open(2); expect(JSON.stringify(await state(id))).not.toMatch(/-1111-/) })
})

describe('bets with holes', () => {
  it('are turned away', async () => {
    const id = await open(2); await call('crab_start', id, T[0]); const { round } = await state(id)
    for (const b of ['[0:5]={1,1,1,1,1,1}', '[3:8]={1,1,1,1,1,1}', '{1,NULL,0,0,0,0}']) await expect(db.query('select public.crab_bet($1, $2, $3, $4::int[], false)', [id, T[1], round, b])).rejects.toThrow('BAD_INPUT')
  })
})
