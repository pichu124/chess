import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import type { ShipRoom } from '../src/lib/onlineShips'
import { CELLS, type Fleet, LENGTHS, aim, cellsOf, fits, isFleet, justSunk, lost, nearest, randomFleet, seaOf, turn } from '../src/lib/ships'

/** Five ships lying in the first five rows, from column A. */
const ROWS: Fleet = [0, 20, 40, 60, 80], WATER = [90, 91, 92, 93, 94, 95, 96, 97, 98, 99, 80, 81, 82, 83, 84, 85, 86, 87]
const ALL = ROWS.flatMap((c, i) => cellsOf(i, c))

describe('ships', () => {
  it('lie inside the sea and never on each other', () => {
    expect(cellsOf(0, 5 * 2)).toEqual([5, 6, 7, 8, 9]); expect(cellsOf(0, 6 * 2)).toEqual([]); expect(cellsOf(0, 50 * 2 + 1)).toEqual([50, 60, 70, 80, 90]); expect(cellsOf(0, 60 * 2 + 1)).toEqual([])
    expect(isFleet(ROWS)).toBe(true); expect(isFleet([0, 2, 40, 60, 80])).toBe(false); expect(isFleet([0, 20, 40, 60])).toBe(false); expect(isFleet([0, 20, 40, 60, 199])).toBe(false)
    for (let n = 0; n < 200; n++) { const f = randomFleet(); expect(isFleet(f)).toBe(true); expect(new Set(f.flatMap((c, i) => cellsOf(i, c))).size).toBe(17) }
  })
  it('can always be moved and turned to somewhere they fit', () => {
    for (let n = 0; n < 100; n++) {
      const f = randomFleet()
      for (let i = 0; i < 5; i++) {
        const t = turn(f, i); expect(isFleet(t)).toBe(true); expect(t[i]! % 2).not.toBe(f[i]! % 2)
        expect(fits(f, i, nearest(f, i, (n * 7) % CELLS * 2 + (f[i]! & 1)))).toBe(true); expect(nearest(f, i, f[i]!)).toBe(f[i])
      }
    }
  })
  it('go down when every cell is hit, and only then show themselves', () => {
    const s = seaOf(ROWS, [40, 41, 99], false)
    expect(s.shots.map((x) => x.hit)).toEqual([true, true, false]); expect(s.sunk).toEqual([false, false, false, false, true]); expect(s.ships).toEqual([null, null, null, null, 80])
    expect(justSunk(seaOf(ROWS, [40, 41], false))).toBe(4); expect(justSunk(s)).toBeNull(); expect(justSunk(seaOf(ROWS, [40], true))).toBeNull()
    expect(lost(seaOf(ROWS, ALL, false))).toBe(true); expect(seaOf(ROWS, [], true).ships).toEqual(ROWS)
  })
  it('are found sooner by a stronger machine, which never fires twice at one cell', () => {
    // The last two are about seven shots apart; fewer games would now and then hide that.
    const mean = [1, 2, 3].map((level) => {
      let n = 0
      for (let g = 0; g < 300; g++) { const f = randomFleet(), cells: number[] = []; while (!lost(seaOf(f, cells, false))) { const c = aim(seaOf(f, cells, false), level); expect(cells).not.toContain(c); cells.push(c) } n += cells.length }
      return n / 300
    })
    expect(mean[0]!).toBeGreaterThan(mean[1]! + 2); expect(mean[1]!).toBeGreaterThan(mean[2]! + 4); expect(mean[2]!).toBeLessThan(50)
  }, 20_000)
  it('are finished off along their line', () => { for (const level of [2, 3]) expect([42, 45]).toContain(aim(seaOf([42 * 2, 0, 20, 160, 180], [43, 44], false), level)) })
})

const [A, B, C] = [1, 2, 3].map((n) => `${n}`.repeat(8) + `-1111-4111-8111-${`${n}`.repeat(12)}`) as [string, string, string]
let db: PGlite
const call = async (sql: string, args: unknown[]) => (await db.query<{ r: ShipRoom }>(`select public.${sql} as r`, args)).rows[0]!.r
const admin = async (sql: string, args: unknown[] = []) => { await db.query('reset role'); const r = await db.query(sql, args); await db.query('set role anon'); return r.rows }
const open = async (again = false) => { const r = await call('ship_create($1,$2,$3,$4)', [A, 'An', 30, again]); return (await call('ship_join($1,$2,$3)', [r.id, B, 'Bình'])).id }
const place = (id: string, t: string, f: Fleet | null, round = 1) => call('ship_place($1,$2,$3,$4)', [id, t, round, f])
const state = (id: string, t: string | null) => call('ship_state($1,$2)', [id, t])
const shoot = (id: string, t: string, n: number, cell: number) => call('ship_shoot($1,$2,$3,$4)', [id, t, n, cell])
/** A round where An (seat 0) fires first. */
const battle = async (again = false) => { const id = await open(again); await admin('update private.ship_rooms set first = 1 where id = $1', [id]); await place(id, A, ROWS); await place(id, B, ROWS); return id }

describe('rooms for Bắn tàu', () => {
  beforeAll(async () => {
    db = new PGlite()
    await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
    for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
    await db.exec('set role anon')
  }, 30_000)

  it('start once both fleets are out, and take back a fleet until then', async () => {
    const r = await call('ship_create($1,$2,$3,$4)', [A, 'An', 30, false])
    expect(r).toMatchObject({ status: 'waiting', seat: 0, placed: [false, false], round: 1 }); expect(r.id).toMatch(/^8[a-z0-9]{8}$/)
    expect((await place(r.id, A, ROWS)).status).toBe('waiting')
    expect(await call('ship_join($1,$2,$3)', [r.id, B, 'Bình'])).toMatchObject({ status: 'placing', seat: 1, placed: [true, false], turnMs: 120000 })
    expect((await place(r.id, A, null)).placed).toEqual([false, false])
    await place(r.id, B, ROWS); expect(await place(r.id, A, ROWS)).toMatchObject({ status: 'playing', turnMs: 30000 })
    await expect(call('ship_join($1,$2,$3)', [r.id, C, 'Chi'])).rejects.toThrow('ROOM_FULL')
    // Nothing moves any more once the shooting has started.
    await place(r.id, A, [1, 3, 5, 7, 9]); expect((await state(r.id, A)).seas[0].ships).toEqual(ROWS)
  })
  it('refuse fleets that touch the edge wrongly, overlap or are not a fleet', async () => {
    const id = await open()
    for (const f of [[12, 20, 40, 60, 80], [0, 2, 40, 60, 80], [0, 20, 40, 60], [0, 20, 40, 60, null], [0, 20, 40, 60, 200], [-2, 20, 40, 60, 80], [0, 20, 40, 60, 80, 100]]) await expect(place(id, A, f as Fleet), `${f}`).rejects.toThrow('BAD_INPUT')
    await expect(place(id, C, ROWS)).rejects.toThrow('NOT_A_PLAYER')
  })
  it('never tell anybody where the other ships are', async () => {
    const id = await battle()
    for (const t of [A, null, C]) expect((await state(id, t)).seas[1].ships).toEqual([null, null, null, null, null])
    expect((await state(id, null)).seas[0].ships).toEqual([null, null, null, null, null])
    const s = await shoot(id, A, 0, 40)
    expect(s.seas[1]).toEqual({ shots: [{ cell: 40, hit: true }], ships: [null, null, null, null, null], sunk: [false, false, false, false, false] })
    expect(JSON.stringify(await state(id, null))).not.toContain('fleet')
    await shoot(id, B, 1, 99); const down = await shoot(id, A, 2, 41)
    expect(down.seas[1]).toMatchObject({ ships: [null, null, null, null, 80], sunk: [false, false, false, false, true] }); expect(down.last).toBe(0); expect(down.count).toBe(3)
    await expect(admin('set role anon; select * from private.ship_rooms')).rejects.toThrow(); await db.query('set role anon')
  })
  it('take turns, count a shot once and refuse a cell already hit', async () => {
    const id = await battle()
    expect((await shoot(id, B, 0, 0)).count).toBe(0)
    expect((await shoot(id, A, 0, 0)).turn).toBe(1); expect((await shoot(id, A, 0, 0)).count).toBe(1)
    expect((await shoot(id, B, 1, 0)).turn).toBe(0)
    await expect(shoot(id, A, 2, 0)).rejects.toThrow('BAD_INPUT'); await expect(shoot(id, A, 2, 100)).rejects.toThrow('BAD_INPUT'); await expect(shoot(id, C, 2, 5)).rejects.toThrow('NOT_A_PLAYER')
  })
  it('let whoever hits fire again when the room says so', async () => {
    const id = await battle(true)
    expect((await shoot(id, A, 0, 0)).turn).toBe(0); expect((await shoot(id, A, 1, 99)).turn).toBe(1)
  })
  it('end when all five are down, show everything, and start again with the other one first', async () => {
    const id = await battle()
    let s = await state(id, A)
    for (const [i, c] of ALL.entries()) { s = await shoot(id, A, 2 * i, c); if (i < 16) await shoot(id, B, 2 * i + 1, WATER[i]!) }
    expect(s).toMatchObject({ status: 'over', winner: 0, reason: 'sunk', wins: [1, 0], turn: null }); expect((await state(id, B)).seas[0].ships).toEqual(ROWS); expect((await state(id, null)).seas[0].ships).toEqual(ROWS)
    expect((await call('ship_again($1,$2,$3)', [id, A, 1])).ready).toEqual([true, false])
    expect(await call('ship_again($1,$2,$3)', [id, B, 1])).toMatchObject({ status: 'placing', round: 2, placed: [false, false], wins: [1, 0], count: 0 })
    // A fleet sent for the round before does not count for this one.
    expect((await place(id, A, ROWS, 1)).placed).toEqual([false, false])
    await place(id, A, ROWS, 2); expect((await place(id, B, ROWS, 2)).turn).toBe(1)
  })
  it('pass the turn when time is up, and end after three times running', async () => {
    const id = await battle(), late = () => admin("update private.ship_rooms set turn_at = now() - interval '1 hour' where id = $1", [id]), tick = () => call('ship_tick($1,$2)', [id, B])
    expect((await tick()).turn).toBe(0)
    for (let i = 0; i < 2; i++) { await late(); expect((await tick()).turn).toBe(1); await shoot(id, B, i, 99 - i) }
    expect((await state(id, A)).lapses).toBe(2); await late()
    expect(await tick()).toMatchObject({ status: 'over', winner: 1, reason: 'timeout' })
  })
  it('lay out a fleet for whoever does not', async () => {
    const id = await open(); await place(id, A, ROWS); await admin("update private.ship_rooms set turn_at = now() - interval '1 hour' where id = $1", [id])
    expect((await call('ship_tick($1,$2)', [id, A])).status).toBe('playing')
    const { ships } = (await state(id, B)).seas[1]; expect(isFleet(ships)).toBe(true); expect(ships).toHaveLength(LENGTHS.length)
    for (let i = 0; i < 20; i++) expect(isFleet(((await admin('select private.ship_random() as f'))[0] as { f: Fleet }).f)).toBe(true)
  })
  it('go to the other player when somebody leaves, and wait for somebody new', async () => {
    const id = await battle()
    expect(await call('ship_leave($1,$2)', [id, A])).toMatchObject({ status: 'over', winner: 1, reason: 'resign', here: [true, true] })
    expect(await call('ship_leave($1,$2)', [id, A])).toMatchObject({ status: 'over', here: [false, true], seat: null, names: ['An', 'Bình'] })
    expect(await call('ship_again($1,$2,$3)', [id, B, 1])).toMatchObject({ status: 'waiting', round: 2, names: ['', 'Bình'] })
    expect(await call('ship_join($1,$2,$3)', [id, C, 'Chi'])).toMatchObject({ status: 'placing', wins: [0, 0], seat: 0, names: ['Chi', 'Bình'] })
    expect(await call('ship_leave($1,$2)', [id, C])).toMatchObject({ status: 'waiting', here: [false, true] })
  })
  it('carry phrases, and refuse strange settings', async () => {
    const id = await open()
    expect((await call('say($1,$2,$3)', [id, B, 2])).says).toMatchObject([{ by: '1', code: 2 }]); await expect(call('say($1,$2,$3)', [id, C, 2])).rejects.toThrow('NOT_A_PLAYER')
    for (const [t, again] of [[5, true], [600, true], [null, true], [30, null]]) await expect(call('ship_create($1,$2,$3,$4)', [A, 'An', t, again])).rejects.toThrow('BAD_INPUT')
  })
})
