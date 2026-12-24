import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import type { FourRoom } from '../src/lib/online4'

const [A, B, C, D, E] = [1, 2, 3, 4, 5].map((n) => `${n}`.repeat(8) + `-1111-4111-8111-${`${n}`.repeat(12)}`) as [string, string, string, string, string]
let db: PGlite
const call = async (sql: string, args: unknown[]) => (await db.query<{ r: FourRoom }>(`select public.four_${sql} as r`, args)).rows[0]!.r
const create = (t = A, turn = 30, level = 2) => call('create($1,$2,$3,$4)', [t, 'An', turn, level])
const join = (id: string, t: string, name = 'Bình') => call('join($1,$2,$3)', [id, t, name])
const start = (id: string, t = A) => call('start($1,$2)', [id, t])
const move = (id: string, t: string, ply: number, m: string, reason: string | null = null, late = false) => call('move($1,$2,$3,$4,$5,$6)', [id, t, ply, m, reason, late])
const state = (id: string, t: string | null = null) => call('state($1,$2)', [id, t])
const leave = (id: string, t: string) => call('leave($1,$2)', [id, t])
const again = (id: string, t: string) => call('again($1,$2)', [id, t])
const admin = async (sql: string, args: unknown[]) => { await db.query('reset role'); await db.query(sql, args); await db.query('set role anon') }
const elapse = (id: string, ms: number) => admin(`update private.four_rooms set turn_at = turn_at - ($2::int * interval '1 millisecond') where id = $1`, [id, ms])
/** A running game of An (seat 0) and Bình (seat 2) with two machines; `side` is made to start. */
const running = async (side = 0) => {
  const { id } = await create(); await join(id, B); await start(id)
  await admin('update private.four_rooms set first = $2, side = $2 where id = $1', [id, side])
  return id
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  await db.exec('set role anon')
}, 30_000)

describe('rooms for four', () => {
  it('seats people across first, then at the sides, and turns away a fifth', async () => {
    const r = await create()
    expect(r).toMatchObject({ status: 'waiting', seat: 0, host: 0, turnMs: 30_000, level: 2, people: [true, false, false, false], names: ['An', '', '', ''], elapsedMs: 0 })
    expect(r.id).toMatch(/^4[a-z2-9]{8}$/)
    expect((await join(r.id, B)).seat).toBe(2)
    expect((await join(r.id, C)).seat).toBe(1)
    expect((await join(r.id, D)).seat).toBe(3)
    expect((await join(r.id, B)).seat).toBe(2)
    await expect(join(r.id, E)).rejects.toThrow('FOUR_FULL')
    expect((await state(r.id.toUpperCase(), E)).seat).toBeNull()
    expect(JSON.stringify(await state(r.id, A))).not.toContain('-4111-')
    await expect(state('4nothere', A)).rejects.toThrow('ROOM_NOT_FOUND')
  })
  it('lets only the host start, and nobody join after that', async () => {
    const { id } = await create(); await join(id, B)
    expect((await start(id, B)).status).toBe('waiting')
    await expect(start(id, C)).rejects.toThrow('NOT_A_PLAYER')
    const s = await start(id)
    expect(s).toMatchObject({ status: 'playing', side: s.first, moves: [], gone: [false, false, false, false] })
    await expect(join(id, C)).rejects.toThrow('ROOM_STARTED')
  })
  it('passes the room on when the host leaves before the start, and forgets an empty room', async () => {
    const { id } = await create(); await join(id, B)
    expect(await leave(id, A)).toMatchObject({ host: 2, seat: null, people: [false, false, true, false] })
    expect((await join(id, C)).seat).toBe(0)
    await leave(id, B); await leave(id, C)
    await expect(state(id)).rejects.toThrow('ROOM_NOT_FOUND')
  })
  it('goes round the table; people move for themselves and anyone brings the moves of machines', async () => {
    const id = await running()
    expect((await move(id, B, 0, 'e2')).moves).toEqual([])
    expect(await move(id, A, 0, 'e2')).toMatchObject({ moves: ['e2'], side: 1 })
    expect((await move(id, A, 0, 'e3')).moves).toEqual(['e2'])
    expect(await move(id, B, 1, 'b5')).toMatchObject({ moves: ['e2', 'b5'], side: 2 })
    expect((await move(id, A, 1, 'c5')).moves).toHaveLength(2)
    expect((await move(id, A, 2, 'e8')).moves).toHaveLength(2)
    expect((await move(id, B, 2, 'd4h')).side).toBe(3)
    expect((await move(id, B, 3, 'pass')).side).toBe(0)
    await expect(move(id, C, 4, 'e3')).rejects.toThrow('NOT_A_PLAYER')
    for (const bad of ['-1', 'j5', 'e9h', 'drop table']) await expect(move(id, A, 4, bad)).rejects.toThrow('BAD_INPUT')
    await expect(move(id, A, 4, 'e3', 'resign')).rejects.toThrow('BAD_INPUT')
  })
  it('ends when someone is home, and in a draw on repetition', async () => {
    const id = await running(2)
    expect(await move(id, B, 0, 'e1', 'goal')).toMatchObject({ status: 'over', winner: 2, reason: 'goal', elapsedMs: 0 })
    expect((await move(id, A, 1, 'e2')).moves).toHaveLength(1)
    const other = await running()
    expect(await move(other, A, 0, 'e2', 'threefold')).toMatchObject({ status: 'over', winner: null, reason: 'threefold' })
  })
  it('takes a step for someone out of time, and takes them out the second time running', async () => {
    const id = await running(2)
    expect((await move(id, A, 0, 'e8', null, true)).moves).toEqual([])
    await elapse(id, 31_000)
    expect((await move(id, A, 0, 'e8')).moves).toEqual([])
    expect(await move(id, A, 0, 'e8', null, true)).toMatchObject({ moves: ['e8'], lapses: [0, 0, 1, 0], side: 3 })
    await move(id, A, 1, 'h5'); await move(id, A, 2, 'e2'); await move(id, A, 3, 'b5')
    await elapse(id, 31_000)
    const s = await move(id, A, 4, 'e7', null, true)
    expect(s).toMatchObject({ gone: [false, false, true, false], side: 3, status: 'playing' })
    expect(s.moves.at(-1)).toBe('-2')
    expect((await move(id, B, 5, 'h4')).moves).toHaveLength(5)
  })
  it('forgives a slow turn once the next is played in time', async () => {
    const id = await running()
    await elapse(id, 40_000); await move(id, B, 0, 'e2', null, true)
    await move(id, A, 1, 'b5'); await move(id, B, 2, 'e8'); await move(id, B, 3, 'h5')
    expect((await move(id, A, 4, 'e3')).lapses).toEqual([0, 0, 0, 0])
  })
  it('never hurries a machine out', async () => {
    const id = await running(1)
    await elapse(id, 90_000)
    expect(await move(id, A, 0, 'b5', null, true)).toMatchObject({ moves: ['b5'], gone: [false, false, false, false], lapses: [0, 0, 0, 0] })
  })
  it('plays on without whoever leaves, in or out of turn, and stops when no person is left', async () => {
    const id = await running()
    expect(await leave(id, B)).toMatchObject({ moves: ['-2'], side: 0, status: 'playing' })
    expect((await leave(id, B)).moves).toEqual(['-2'])
    await move(id, A, 1, 'e2')
    expect((await move(id, A, 2, 'b5')).side).toBe(3)
    expect(await leave(id, A)).toMatchObject({ status: 'over', reason: 'empty', winner: null })
  })
  it('makes the last one standing the winner', async () => {
    const { id } = await create()
    for (const t of [B, C, D]) await join(id, t)
    await start(id); await leave(id, B); await leave(id, C)
    expect(await leave(id, A)).toMatchObject({ status: 'over', reason: 'last', winner: 3 })
  })
  it('opens one new room for everybody who wants another game', async () => {
    const id = await running()
    expect((await again(id, A)).id).toBe(id)
    await move(id, A, 0, 'e2', 'goal')
    const next = await again(id, B)
    expect(next).toMatchObject({ status: 'waiting', seat: 0, names: ['Bình', '', '', ''], turnMs: 30_000, level: 2 })
    expect((await state(id, A)).nextId).toBe(next.id)
    expect(await again(id, A)).toMatchObject({ id: next.id, seat: 2, names: ['Bình', '', 'An', ''] })
    await expect(again(id, C)).rejects.toThrow('NOT_A_PLAYER')
  })
  it('gives nobody a seat without a token, not even an empty one', async () => {
    const id = await running(1), none = null as unknown as string
    expect((await state(id, null)).seat).toBeNull()
    for (const ask of [move(id, none, 0, 'b5'), move(id, none, 0, 'b5', 'goal', true), leave(id, none), start(id, none), again(id, none)]) await expect(ask).rejects.toThrow('NOT_A_PLAYER')
    expect((await state(id)).moves).toEqual([])
  })
  it('opens a further room when the next game was played without someone', async () => {
    const id = await running(); await move(id, A, 0, 'e2', 'goal')
    const next = await again(id, A); await start(next.id)
    await expect(again(id, B)).rejects.toThrow('ROOM_STARTED')
    await leave(next.id, A)
    const third = await again(id, B)
    expect(third).toMatchObject({ status: 'waiting', seat: 0 }); expect(third.id).not.toBe(next.id)
  })
  it('checks its input, limits how fast rooms are made and keeps the table closed', async () => {
    for (const args of [[null, 30, 1], [A, 5, 1], [A, 30, 9]] as const) await expect(call('create($1,$2,$3,$4)', [args[0], '', args[1], args[2]])).rejects.toThrow('BAD_INPUT')
    await expect(db.query('select * from private.four_rooms')).rejects.toThrow('permission denied')
    for (let i = 0; i < 30; i++) await create(E)
    await expect(create(E)).rejects.toThrow('TOO_MANY_ROOMS')
  })
})
