import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import type { RoomState } from '../src/lib/online'
import type { FourRoom } from '../src/lib/online4'

const [A, B, C, D, E] = [1, 2, 3, 4, 5].map((n) => `${n}`.repeat(8) + `-1111-4111-8111-${`${n}`.repeat(12)}`) as [string, string, string, string, string]
let db: PGlite
const call = async <T = RoomState>(sql: string, args: unknown[]) => (await db.query<{ r: T }>(`select public.${sql} as r`, args)).rows[0]!.r
const four = (sql: string, args: unknown[]) => call<FourRoom>(`four_${sql}`, args)
const admin = async (sql: string, args: unknown[]) => { await db.query('reset role'); await db.query(sql, args); await db.query('set role anon') }
const room = async (sport = 'caro', a = A, b = B) => { const r = await call('create_room($1,$2,$3,$4,$5,$6)', [a, 'An', 300, 0, 'w', sport]); await call('join_room($1,$2,$3)', [r.id, b, 'Bình']); return r.id }
const move = (id: string, t: string, ply: number, m: string, result: string | null = null, reason: string | null = null) => call('play_move($1,$2,$3,$4,$5,$6)', [id, t, ply, m, result, reason])
const state = (id: string, t: string | null) => call('room_state($1,$2)', [id, t])
const say = (id: string, t: string | null, code: number) => call('say($1,$2,$3)', [id, t, code])

beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  await db.exec('set role anon')
}, 30_000)

describe('caro rooms', () => {
  it('takes caro moves and only caro endings', async () => {
    const id = await room()
    expect((await move(id, A, 0, 'h8')).moves).toEqual(['h8'])
    expect((await move(id, B, 1, 'o15')).moves).toEqual(['h8', 'o15'])
    for (const m of ['p1', 'a16', 'a0', 'e2e4', 'e4h', '']) await expect(move(id, A, 2, m), m).rejects.toThrow('BAD_INPUT')
    for (const [r, why] of [['0-1', 'five'], ['1-0', 'full'], ['1-0', 'checkmate'], ['1-0', 'goal'], ['1/2-1/2', 'threefold']]) await expect(move(id, A, 2, 'h9', r, why), why).rejects.toThrow('BAD_INPUT')
    expect(await move(id, A, 2, 'h9', '1-0', 'five')).toMatchObject({ status: 'over', result: '1-0', reason: 'five', sport: 'caro' })
  })
  it('keeps caro endings out of the other games', async () => {
    const id = await room('chess')
    await expect(move(id, A, 0, 'e2e4', '1-0', 'five')).rejects.toThrow('BAD_INPUT')
    await expect(move(id, A, 0, 'e2e4', '1/2-1/2', 'full')).rejects.toThrow('BAD_INPUT')
    expect((await move(id, A, 0, 'e2e4', '1-0', 'checkmate')).status).toBe('over')
  })
})

describe('Ô ăn quan rooms', () => {
  it('takes its own moves, and its endings with any result', async () => {
    const id = await room('quan')
    expect((await move(id, A, 0, '3r')).moves).toEqual(['3r'])
    expect((await move(id, B, 1, '10l')).moves).toEqual(['3r', '10l'])
    for (const m of ['0r', '11l', '3', 'h8', '3x']) await expect(move(id, A, 2, m), m).rejects.toThrow('BAD_INPUT')
    for (const [r, why] of [['1-0', 'five'], ['1-0', 'checkmate'], ['1/2-1/2', 'threefold']]) await expect(move(id, A, 2, '3r', r, why), why).rejects.toThrow('BAD_INPUT')
    expect(await move(id, A, 2, '3r', '0-1', 'cleared')).toMatchObject({ status: 'over', result: '0-1', reason: 'cleared', sport: 'quan' })
    const other = await room('caro')
    await expect(move(other, A, 0, 'h8', '1-0', 'most')).rejects.toThrow('BAD_INPUT')
  })
})

describe('Cờ lật rooms', () => {
  it('takes cells and lost turns, and only its own ending, with any result', async () => {
    const id = await room('flip')
    expect((await move(id, A, 0, 'd3')).moves).toEqual(['d3'])
    expect((await move(id, B, 1, 'pass')).moves).toEqual(['d3', 'pass'])
    for (const m of ['i1', 'a9', 'a0', 'e2e4', 'PASS', '']) await expect(move(id, A, 2, m), m).rejects.toThrow('BAD_INPUT')
    for (const [r, why] of [['1-0', 'five'], ['1-0', 'most'], ['1/2-1/2', 'threefold'], ['1-0', null]] as const) await expect(move(id, A, 2, 'c5', r, why), `${why}`).rejects.toThrow('BAD_INPUT')
    expect(await move(id, A, 2, 'c5', '0-1', 'counted')).toMatchObject({ status: 'over', result: '0-1', reason: 'counted', sport: 'flip' })
    for (const [sport, m] of [['caro', 'h8'], ['quan', '3r'], ['chess', 'e2e4']]) await expect(move(await room(sport), A, 0, m!, '1-0', 'counted'), sport).rejects.toThrow('BAD_INPUT')
    await expect(move(await room('chess'), A, 0, 'pass')).rejects.toThrow('BAD_INPUT')
  })
})

describe('phrases', () => {
  it('reach everybody, watchers too, and fade after ten seconds', async () => {
    const id = await room()
    const s = await say(id, A, 3)
    expect(s.says).toMatchObject([{ n: 1, by: 'w', code: 3 }])
    expect(s.says![0]!.age).toBeLessThan(2000)
    expect(s.version).toBeGreaterThan((await state(id, null)).version - 1)
    expect((await state(id, null)).says).toHaveLength(1)
    await say(id, B, 4)
    expect((await state(id, A)).says!.map((x) => [x.n, x.by, x.code])).toEqual([[1, 'w', 3], [2, 'b', 4]])
    await admin(`update private.rooms set says = (select jsonb_agg(e || jsonb_build_object('at', (e ->> 'at')::bigint - 11000)) from jsonb_array_elements(says) e) where id = $1`, [id])
    expect((await state(id, A)).says).toEqual([])
    expect((await say(id, A, 1)).says).toMatchObject([{ n: 3, by: 'w', code: 1 }])
  })
  it('cannot be sent in a burst, by a watcher, or as anything but a known number', async () => {
    const id = await room()
    await say(id, A, 1)
    expect((await say(id, A, 2)).says).toHaveLength(1)
    await expect(say(id, C, 1)).rejects.toThrow('NOT_A_PLAYER')
    await expect(say(id, null, 1)).rejects.toThrow('NOT_A_PLAYER')
    for (const c of [-1, 32]) await expect(say(id, A, c)).rejects.toThrow('BAD_INPUT')
    // The game itself is untouched, and a move keeps what was said.
    expect(await move(id, A, 0, 'h8')).toMatchObject({ moves: ['h8'], says: [{ code: 1 }] })
  })
  it('keeps only the last few', async () => {
    const id = await room()
    for (let i = 0; i < 9; i++) await say(id, i % 2 ? A : B, i).then(() => admin(`update private.rooms set says = (select jsonb_agg(e || jsonb_build_object('at', (e ->> 'at')::bigint - 1600)) from jsonb_array_elements(says) e) where id = $1`, [id]))
    expect((await state(id, A)).says!.length).toBeLessThanOrEqual(6)
    expect((await state(id, A)).says!.at(-1)).toMatchObject({ n: 9, code: 8 })
  })
})

describe('the code two people share', () => {
  it('is the same in every room and either colour, and nobody else sees it', async () => {
    const one = await room('caro', A, B), two = await room('chess', B, A), other = await room('caro', A, C)
    const pair = (await state(one, A)).pair
    expect(pair).toMatch(/^[0-9a-f]{16}$/)
    expect((await state(one, B)).pair).toBe(pair)
    expect((await state(two, A)).pair).toBe(pair)
    expect((await state(other, A)).pair).not.toBe(pair)
    expect((await state(one, C)).pair).toBeNull()
    expect((await state(one, null)).pair).toBeNull()
    expect(JSON.stringify(await state(one, A))).not.toContain('-4111-')
  })
  it('is missing while waiting for the other', async () => {
    const r = await call('create_room($1,$2,$3,$4,$5)', [A, 'An', 300, 0, 'w'])
    expect(r.pair).toBeNull()
  })
})

describe('two against two', () => {
  const create = (teams: boolean | null = true) => four('create($1,$2,$3,$4,$5)', [A, 'An', 30, 2, teams])
  const join = (id: string, t: string, name: string) => four('join($1,$2,$3)', [id, t, name])
  const sit = (id: string, t: string, s: number) => four('sit($1,$2,$3)', [id, t, s])
  const act = (name: string, id: string, t: string) => four(`${name}($1,$2)`, [id, t])
  it('is off unless asked for, also for pages that know nothing of it', async () => {
    expect((await four('create($1,$2,$3,$4)', [A, 'An', 30, 2])).teams).toBe(false)
    expect((await create(null)).teams).toBe(false)
    expect((await create()).teams).toBe(true)
  })
  it('lets people choose their partner before the start', async () => {
    const { id } = await create(); await join(id, B, 'Bình'); await join(id, C, 'Chi')
    // Bình sits across, Chi at the side. Chi may only take an empty seat.
    expect((await sit(id, C, 2)).seat).toBe(1)
    expect((await sit(id, C, 3)).seat).toBe(3)
    // The host changes places with Bình, then with Chi.
    expect(await sit(id, A, 2)).toMatchObject({ seat: 2, host: 2, names: ['Bình', '', 'An', 'Chi'] })
    expect(await sit(id, A, 3)).toMatchObject({ seat: 3, host: 3, names: ['Bình', '', 'Chi', 'An'], people: [true, false, true, true] })
    await expect(sit(id, D, 1)).rejects.toThrow('NOT_A_PLAYER')
    await expect(sit(id, A, 4)).rejects.toThrow('BAD_INPUT')
    expect((await act('start', id, A)).status).toBe('playing')
    expect((await sit(id, A, 1)).seat).toBe(3)
  })
  it('has no seats to choose in the usual game', async () => {
    const { id } = await create(false)
    expect((await sit(id, A, 1)).seat).toBe(0)
  })
  it('puts a machine in place of whoever leaves or runs out of time twice', async () => {
    const { id } = await create(); await join(id, B, 'Bình'); await act('start', id, A)
    await admin('update private.four_rooms set first = 0, side = 0 where id = $1', [id])
    const s = await act('leave', id, A)
    expect(s).toMatchObject({ seat: null, status: 'playing', moves: [], gone: [false, false, false, false], people: [false, false, true, false], side: 0 })
    // Bình's browser now brings the moves of that machine.
    expect((await four('move($1,$2,$3,$4)', [id, B, 0, 'e2'])).moves).toEqual(['e2'])
    expect(await act('leave', id, B)).toMatchObject({ status: 'over', reason: 'empty', winner: null })
  })
  it('keeps partners together in the next game', async () => {
    const { id } = await create(); await join(id, B, 'Bình'); await join(id, C, 'Chi'); await sit(id, A, 1); await act('start', id, A)
    await admin(`update private.four_rooms set status = 'over', reason = 'goal', winner = 0 where id = $1`, [id])
    const next = await act('again', id, B)
    expect(next).toMatchObject({ status: 'waiting', teams: true, seat: 2, host: 2 })
    expect(await act('again', id, A)).toMatchObject({ id: next.id, seat: 1 })
    expect(await act('again', id, C)).toMatchObject({ id: next.id, seat: 0, names: ['Chi', 'An', 'Bình', ''] })
  })
  it('carries phrases too, while waiting as well', async () => {
    const { id } = await create()
    expect((await call<FourRoom>('say($1,$2,$3)', [id, A, 5])).says).toMatchObject([{ by: '0', code: 5 }])
    await expect(say(id, E, 5)).rejects.toThrow('NOT_A_PLAYER')
  })
})

it('leaves nothing private open', async () => {
  for (const f of ['private.now_ms()', `private.say('[]', 'w', 1)`, `private.heard('[]')`]) await expect(db.query(`select ${f}`), f).rejects.toThrow('permission denied')
  await expect(db.query('select says from private.rooms')).rejects.toThrow('permission denied')
})
