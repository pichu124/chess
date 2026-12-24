import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import type { RoomState } from '../src/lib/online'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'
let db: PGlite
const call = async (sql: string, args: unknown[]) => (await db.query<{ r: RoomState }>(`select ${sql} as r`, args)).rows[0]!.r
const create = (color = 'w', base = 300, inc = 2, token = A) => call('create_room($1,$2,$3,$4,$5)', [token, 'An', base, inc, color])
const join = (id: string, token = B, name = 'Bình') => call('join_room($1,$2,$3)', [id, token, name])
const move = (id: string, t: string, ply: number, m: string, result: string | null = null, reason: string | null = null, bare = false) =>
  call('play_move($1,$2,$3,$4,$5,$6,$7)', [id, t, ply, m, result, reason, bare])
const act = (id: string, t: string, a: string, bare = false) => call('room_action($1,$2,$3,$4)', [id, t, a, bare])
const state = (id: string, t: string | null) => call('room_state($1,$2)', [id, t])
const elapse = (id: string, ms: number) => db.query(`reset role`).then(() => db.query(
  `update private.rooms set turn_at = turn_at - ($2::int * interval '1 millisecond') where id = $1`, [id, ms])).then(() => db.query('set role anon'))
const started = async () => { const r = await create(); await join(r.id); await move(r.id, A, 0, 'e2e4'); await move(r.id, B, 1, 'e7e5'); return r.id }

beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  await db.exec('set role anon')
}, 30_000)

describe('rooms', () => {
  it('seats two players and turns away a third', async () => {
    const r = await create('b')
    expect(r).toMatchObject({ status: 'waiting', seat: 'b', black: 'An', free: 'w' })
    expect(r.id).toMatch(/^[a-z2-9]{8}$/)
    expect(await join(r.id)).toMatchObject({ status: 'playing', seat: 'w', white: 'Bình', free: null })
    await expect(join(r.id, C)).rejects.toThrow('ROOM_FULL')
    expect((await state(r.id, C)).seat).toBeNull()
  })
  it('gives a returning player the same seat', async () => {
    const r = await create(); await join(r.id)
    expect((await join(r.id, A)).seat).toBe('w')
    expect((await join(r.id, B)).seat).toBe('b')
  })
  it('accepts room codes in any case and reports unknown ones', async () => {
    const r = await create()
    expect((await state(r.id.toUpperCase(), A)).id).toBe(r.id)
    await expect(state('nope', A)).rejects.toThrow('ROOM_NOT_FOUND')
  })
  it('ignores moves out of turn and repeated moves', async () => {
    const r = await create(); await join(r.id)
    expect((await move(r.id, B, 0, 'e7e5')).moves).toEqual([])
    expect((await move(r.id, A, 0, 'e2e4')).moves).toEqual(['e2e4'])
    expect((await move(r.id, A, 0, 'd2d4')).moves).toEqual(['e2e4'])
    expect((await move(r.id, A, 1, 'd2d4')).moves).toEqual(['e2e4'])
    await expect(move(r.id, C, 1, 'e7e5')).rejects.toThrow('NOT_A_PLAYER')
    await expect(move(r.id, B, 1, 'drop table')).rejects.toThrow('BAD_INPUT')
  })
  it('starts the clock after both first moves, then charges time and adds the increment', async () => {
    const id = await started()
    expect(await state(id, A)).toMatchObject({ whiteMs: 300_000, blackMs: 300_000, running: true })
    await elapse(id, 10_000)
    const s = await move(id, A, 2, 'g1f3')
    expect(s.whiteMs).toBeGreaterThan(291_000)
    expect(s.whiteMs).toBeLessThanOrEqual(292_000)
    expect(s.blackMs).toBe(300_000)
  })
  it('loses on time, but only when time is really gone', async () => {
    const id = await started()
    expect((await act(id, B, 'timeout')).status).toBe('playing')
    await elapse(id, 300_500)
    expect(await act(id, B, 'timeout')).toMatchObject({ status: 'over', result: '0-1', reason: 'timeout' })
  })
  it('refuses a move sent after time ran out', async () => {
    const id = await started(); await elapse(id, 301_000)
    expect(await move(id, A, 2, 'g1f3')).toMatchObject({ status: 'over', result: '0-1', moves: ['e2e4', 'e7e5'] })
  })
  it('draws when a late move meets an opponent who cannot mate', async () => {
    const id = await started(); await elapse(id, 301_000)
    expect(await move(id, A, 2, 'g1f3', null, null, true)).toMatchObject({ status: 'over', result: '1/2-1/2', reason: 'timeout-insufficient' })
  })
  it('keeps the time that was left when the game ended', async () => {
    const id = await started(); await elapse(id, 60_000)
    const s = await act(id, B, 'resign')
    expect(s.whiteMs).toBeGreaterThan(239_000)
    expect(s.whiteMs).toBeLessThanOrEqual(240_000)
    const late = await started(); await elapse(late, 301_000)
    expect((await act(late, B, 'timeout')).whiteMs).toBe(0)
  })
  it('limits rooms per person', async () => {
    const D = '44444444-4444-4444-8444-444444444444'
    for (let i = 0; i < 30; i++) await create('w', 300, 0, D)
    await expect(create('w', 300, 0, D)).rejects.toThrow('TOO_MANY_ROOMS')
  })
  it('draws by agreement; an offer lapses when the other side moves', async () => {
    const id = await started()
    expect((await act(id, A, 'draw')).drawOffer).toBe('w')
    expect((await act(id, A, 'draw')).status).toBe('playing')
    expect((await move(id, A, 2, 'g1f3')).drawOffer).toBe('w')
    expect((await move(id, B, 3, 'b8c6')).drawOffer).toBeNull()
    await act(id, B, 'draw')
    expect((await act(id, A, 'decline')).drawOffer).toBeNull()
    await act(id, B, 'draw')
    expect(await act(id, A, 'draw')).toMatchObject({ status: 'over', result: '1/2-1/2', reason: 'agreement' })
  })
  it('resigns, or aborts before both have moved', async () => {
    expect(await act(await started(), A, 'resign')).toMatchObject({ result: '0-1', reason: 'resign' })
    const r = await create(); await join(r.id)
    expect(await act(r.id, B, 'resign')).toMatchObject({ status: 'over', reason: 'aborted' })
  })
  it('records checkmate and rejects impossible claims', async () => {
    const r = await create(); await join(r.id)
    await move(r.id, A, 0, 'f2f3'); await move(r.id, B, 1, 'e7e5'); await move(r.id, A, 2, 'g2g4')
    await expect(move(r.id, B, 3, 'd8h4', '1-0', 'checkmate')).rejects.toThrow('BAD_INPUT')
    await expect(move(r.id, B, 3, 'd8h4', '0-1', 'resign')).rejects.toThrow('BAD_INPUT')
    expect(await move(r.id, B, 3, 'd8h4', '0-1', 'checkmate')).toMatchObject({ status: 'over', result: '0-1' })
    expect((await move(r.id, A, 4, 'e2e4')).moves).toHaveLength(4)
  })
  it('starts a rematch with colours swapped once both agree', async () => {
    const id = await started(); await act(id, A, 'resign')
    expect(await act(id, A, 'rematch')).toMatchObject({ rematchOffer: 'w', nextId: null })
    const s = await act(id, B, 'rematch')
    expect(s.nextId).toBeTruthy()
    expect(await state(s.nextId!, A)).toMatchObject({ seat: 'b', status: 'playing', whiteMs: 300_000, moves: [] })
    expect((await act(id, A, 'rematch')).nextId).toBe(s.nextId)
  })
  it('keeps tokens and the table private', async () => {
    const id = await started()
    expect(JSON.stringify(await state(id, A))).not.toContain(B)
    await expect(db.query('select * from private.rooms')).rejects.toThrow(/permission denied/)
    await expect(db.query(`select private.new_id()`)).rejects.toThrow(/permission denied/)
  })
  it('validates time controls', async () => {
    await expect(create('w', 5, 0)).rejects.toThrow('BAD_INPUT')
    await expect(create('w', 60, 999)).rejects.toThrow('BAD_INPUT')
  })
})

describe('xiangqi rooms', () => {
  const xq = async () => { const r = await call('create_room($1,$2,$3,$4,$5,$6)', [A, 'An', 300, 0, 'w', 'xiangqi']); await join(r.id); return r.id }
  it('remembers the game, and a call without one still makes a chess room', async () => {
    expect((await state(await xq(), A)).sport).toBe('xiangqi')
    expect((await create()).sport).toBe('chess')
    await expect(call('create_room($1,$2,$3,$4,$5,$6)', [A, 'An', 300, 0, 'w', 'go'])).rejects.toThrow('BAD_INPUT')
  })
  it('accepts the moves of its own game only', async () => {
    const id = await xq()
    expect((await move(id, A, 0, 'h2e2')).moves).toEqual(['h2e2'])
    expect((await move(id, B, 1, 'i9i8')).moves).toHaveLength(2)
    await expect(move(id, A, 2, 'a7a8q')).rejects.toThrow('BAD_INPUT')
    const chess = await create(); await join(chess.id)
    await expect(move(chess.id, A, 0, 'i0i1')).rejects.toThrow('BAD_INPUT')
  })
  it('having no move loses, unlike chess', async () => {
    const id = await xq()
    await expect(move(id, A, 0, 'h2e2', '1/2-1/2', 'stalemate')).rejects.toThrow('BAD_INPUT')
    expect(await move(id, A, 0, 'h2e2', '1-0', 'stalemate')).toMatchObject({ status: 'over', result: '1-0' })
    const chess = await create(); await join(chess.id)
    await expect(move(chess.id, A, 0, 'e2e4', '1-0', 'stalemate')).rejects.toThrow('BAD_INPUT')
  })
  it('endless checking has a loser on either side, never in chess', async () => {
    expect(await move(await xq(), A, 0, 'h2e2', '0-1', 'perpetual')).toMatchObject({ result: '0-1', reason: 'perpetual' })
    expect(await move(await xq(), A, 0, 'h2e2', '1-0', 'perpetual')).toMatchObject({ result: '1-0' })
    await expect(move(await xq(), A, 0, 'h2e2', '1/2-1/2', 'perpetual')).rejects.toThrow('BAD_INPUT')
    const chess = await create(); await join(chess.id)
    await expect(move(chess.id, A, 0, 'e2e4', '0-1', 'perpetual')).rejects.toThrow('BAD_INPUT')
  })
  it('a rematch stays the same game', async () => {
    const id = await xq()
    await move(id, A, 0, 'h2e2'); await move(id, B, 1, 'h9g7'); await act(id, A, 'resign'); await act(id, A, 'rematch')
    const next = (await act(id, B, 'rematch')).nextId!
    expect(await state(next, A)).toMatchObject({ sport: 'xiangqi', seat: 'b', status: 'playing' })
  })
})

describe('wall game rooms', () => {
  // Another host: the first one has used up their rooms for this minute.
  const D = '55555555-5555-4555-8555-555555555555'
  const room = async (sport = 'walls') => { const r = await call('create_room($1,$2,$3,$4,$5,$6)', [D, 'An', 300, 0, 'w', sport]); await join(r.id); return r.id }
  it('accepts steps and walls, and only in its own rooms', async () => {
    const id = await room()
    expect((await state(id, D)).sport).toBe('walls')
    await move(id, D, 0, 'e2'); await move(id, B, 1, 'd3h')
    expect((await move(id, D, 2, 'h8v')).moves).toEqual(['e2', 'd3h', 'h8v'])
    for (const bad of ['e2e4', 'i3h', 'a9v', 'e0', 'j1', 'e2x', ' e2']) await expect(move(id, B, 3, bad), bad).rejects.toThrow('BAD_INPUT')
    for (const other of ['chess', 'xiangqi']) for (const m of ['e2', 'd3h']) await expect(move(await room(other), D, 0, m)).rejects.toThrow('BAD_INPUT')
  })
  it('is won only by the player who steps over the line', async () => {
    expect(await move(await room(), D, 0, 'e9', '1-0', 'goal')).toMatchObject({ status: 'over', result: '1-0', reason: 'goal' })
    for (const [result, reason] of [['0-1', 'goal'], ['1/2-1/2', 'goal'], ['1-0', 'checkmate'], ['1/2-1/2', 'stalemate'], ['1-0', 'threefold']]) {
      await expect(move(await room(), D, 0, 'e9', result, reason), reason).rejects.toThrow('BAD_INPUT')
    }
    await expect(move(await room('chess'), D, 0, 'e2e4', '1-0', 'goal')).rejects.toThrow('BAD_INPUT')
    await expect(move(await room('xiangqi'), D, 0, 'h2e2', '1-0', 'goal')).rejects.toThrow('BAD_INPUT')
  })
  it('draws by repetition and rematches as the same game', async () => {
    const id = await room()
    expect(await move(id, D, 0, 'e2', '1/2-1/2', 'threefold')).toMatchObject({ result: '1/2-1/2' })
    await act(id, D, 'rematch')
    expect(await state((await act(id, B, 'rematch')).nextId!, D)).toMatchObject({ sport: 'walls', seat: 'b' })
  })
})
