import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { NOBODY, type Role, SEATS, type WolfRoom, asked, silent, tally, tell, villageOf } from '../src/lib/wolf'

const T = Array.from({ length: 13 }, (_, n) => `${(n + 1).toString(16)}`.repeat(8) + `-1111-4111-8111-${`${(n + 1).toString(16)}`.repeat(12)}`)
let db: PGlite
const call = async (name: string, ...args: unknown[]) => (await db.query<{ r: WolfRoom }>(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args)).rows[0]!.r
const admin = async <R,>(sql: string, args: unknown[] = []) => { await db.query('reset role'); try { return (await db.query<R>(sql, args)).rows } finally { await db.query('set role anon') } }
const state = (id: string, seat: number | null = null) => call('wolf_state', id, seat === null ? null : T[seat])
const act = async (id: string, seat: number, a: object) => call('wolf_act', id, T[seat], (await state(id)).step, a)
const open = async (n: number, wolves = 0, roles = 15) => { const { id } = await call('wolf_create', T[0], 120, wolves, roles); for (let i = 0; i < n; i++) await call('wolf_join', id, T[i], `Người ${i + 1}`, i); return id }
/** A game with these roles, seat by seat. */
const village = async (...cast: Role[]) => {
  const id = await open(cast.length); await call('wolf_start', id, T[0])
  await admin(`update private.wolf_rooms set cast_ = $2::int[] where id = $1`, [id, `{${[...cast, ...Array(12 - cast.length).fill(0)].join()}}`])
  return id
}
const late = async (id: string) => { await admin(`update private.wolf_rooms set turn_at = turn_at - interval '20 minutes' where id = $1`, [id]); const s = await state(id), who = s.seats.findIndex((p) => p?.here); return call('wolf_tick', id, T[who], s.step) }
const all = async (id: string, seats: number[], at: number) => { for (const i of seats) await act(id, i, { at }); return state(id) }

beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  await db.exec('set role anon')
}, 30_000)

describe('dealing', () => {
  it('gives every size of village the roles the page promises', async () => {
    for (const [n, wolves, roles] of [[4, 0, 15], [5, 0, 15], [7, 0, 3], [9, 4, 15], [10, 0, 0], [12, 0, 15], [12, 4, 8]] as const) {
      const id = await open(n, wolves, roles); await call('wolf_start', id, T[0])
      const [{ cast_ }] = await admin<{ cast_: number[] }>('select cast_ from private.wolf_rooms where id = $1', [id]) as [{ cast_: number[] }]
      expect([1, 2, 3, 4, 5, 6].map((r) => cast_.filter((c) => c === r).length)).toEqual(villageOf(n, wolves, roles)); expect(cast_.filter(Boolean)).toHaveLength(n)
      expect((await state(id)).story).toMatchObject([{ t: 'start', count: villageOf(n, wolves, roles) }])
    }
    expect(villageOf(9, 4, 15)).toEqual([4, 1, 1, 1, 1, 1])
  })
  it('needs four people, and lets nobody in while a game is on', async () => {
    const id = await open(3); await expect(call('wolf_start', id, T[0])).rejects.toThrow('BAD_INPUT')
    await call('wolf_join', id, T[3], 'Người 4', null); await expect(call('wolf_start', id, T[1])).rejects.toThrow('NOT_HOST'); await call('wolf_start', id, T[0])
    await expect(call('wolf_join', id, T[4], 'Muộn', null)).rejects.toThrow('ROOM_STARTED')
    const full = await open(12); await expect(call('wolf_join', full, T[12], 'Thừa', null)).rejects.toThrow('WOLF_FULL'); await expect(call('wolf_join', full, T[12], 'Thừa', 3)).rejects.toThrow('SEAT_TAKEN')
    for (const bad of [[30, 0, 15], [120, 5, 15], [120, 0, 16]]) await expect(call('wolf_create', T[0], ...bad)).rejects.toThrow('BAD_INPUT')
  })
})

describe('who knows what', () => {
  it('tells everybody only their own role, wolves each other, and the watcher nothing', async () => {
    const id = await village(1, 1, 2, 3, 4, 5, 6)
    expect((await state(id, 0)).cast!.slice(0, 7)).toEqual([1, 1, null, null, null, null, null]); expect((await state(id, 2)).cast!.slice(0, 7)).toEqual([null, null, 2, null, null, null, null])
    expect((await state(id)).cast!.every((x) => x === null)).toBe(true); expect(JSON.stringify(await state(id, 3))).not.toMatch(/-1111-/)
    await act(id, 0, { at: 6 }); await act(id, 3, { at: 5 })
    expect((await state(id, 1)).picks![0]).toBe(7); for (const i of [2, 4, 6, null]) expect((await state(id, i)).picks!.every((x) => x === 0)).toBe(true); expect((await state(id, 3)).picks![3]).toBe(6)
    const s = await act(id, 2, { at: 0 }); expect(s.story.at(-1)).toMatchObject({ t: 'look', at: 0, wolf: true }); expect(s.story.at(-1)).not.toHaveProperty('who')
    // One look a night.
    expect((await act(id, 2, { at: 3 })).story.filter((e) => e.t === 'look')).toHaveLength(1)
    for (const i of [0, 3, null]) expect((await state(id, i)).story.some((e) => e.t === 'look')).toBe(false)
    const night = await act(id, 1, { at: 6 }); expect(night.phase).toBe('witch'); expect(night.potions).toBeNull(); expect((await state(id, 4)).potions).toEqual({ heal: true, poison: true, victim: 6 }); expect((await state(id, 4)).story.some((e) => e.t === 'bite')).toBe(false)
    // The dead see everything, and the living the role of the dead.
    await act(id, 4, {}); expect(await state(id, 6)).toMatchObject({ ghost: true, phase: 'day' }); expect((await state(id, 6)).cast!.slice(0, 7)).toEqual([1, 1, 2, 3, 4, 5, 6]); expect((await state(id, 2)).cast![6]).toBe(6)
  })
  it('refuses what a role cannot do', async () => {
    const id = await village(1, 1, 2, 3, 4, 5, 6)
    for (const [i, a] of [[0, { at: 1 }], [0, { at: 12 }], [0, {}], [2, { at: 2 }], [4, { at: 0 }], [5, { at: 0 }], [6, { at: 0 }], [0, { at: 8 }], [0, { at: 'x' }], [0, { at: -1 }]] as const) await expect(act(id, i, a), JSON.stringify([i, a])).rejects.toThrow('BAD_INPUT')
    await expect(call('wolf_act', id, T[9], 1, { at: 0 })).rejects.toThrow('NOT_A_PLAYER')
    // What was meant for an earlier moment changes nothing.
    const s = await state(id); expect((await call('wolf_act', id, T[0], s.step - 1, { at: 6 })).version).toBe(s.version)
  })
})

describe('a night', () => {
  const pass = async (id: string, at: number) => { await all(id, [0, 1], at); await act(id, 2, { at: 0 }) }
  it('spares whom the guard watches, and not twice in a row', async () => {
    const id = await village(1, 1, 2, 3, 6, 6, 6); await pass(id, 4); let s = await act(id, 3, { at: 4 })
    expect(s.phase).toBe('day'); expect(s.story.at(-1)).toMatchObject({ t: 'dawn', dead: [] }); expect(s.guarded).toBe(4)
    await late(id); await late(id); s = await late(id); expect([s.phase, s.day]).toEqual(['night', 2]); await expect(act(id, 3, { at: 4 })).rejects.toThrow('BAD_INPUT')
    expect(asked(await state(id, 3))).toEqual({ what: 'guard', from: [0, 1, 2, 3, 5, 6] })
  })
  it('lets the witch save once and poison once', async () => {
    const id = await village(1, 1, 4, 6, 6, 6, 6, 6); await all(id, [0, 1], 3); expect(asked(await state(id, 2))).toEqual({ what: 'potion', from: [0, 1, 3, 4, 5, 6, 7] })
    let s = await act(id, 2, { heal: true, at: 0 }); expect(s.story.at(-1)).toMatchObject({ t: 'dawn', dead: [{ seat: 0, role: 1 }] }); expect(s.potions).toEqual({ heal: false, poison: false, victim: null })
    await late(id); await late(id); await late(id); s = await act(id, 1, { at: 3 }); expect(s.phase).toBe('witch'); expect(s.limitMs).toBe(30_000)
    expect((await state(id, 2)).potions!.victim).toBeNull(); expect(asked(await state(id, 2)).what).toBeNull(); await expect(act(id, 2, { heal: true })).rejects.toThrow('BAD_INPUT'); await expect(act(id, 2, { at: 4 })).rejects.toThrow('BAD_INPUT')
    expect((await act(id, 2, {})).story.at(-1)).toMatchObject({ dead: [{ seat: 3 }] })
  })
  it('goes on when the time is up, not before', async () => {
    const id = await village(1, 1, 2, 6, 6, 6, 6), s = await state(id); expect((await call('wolf_tick', id, T[0], s.step)).step).toBe(s.step)
    await act(id, 0, { at: 3 }); expect((await late(id)).story.at(-1)).toMatchObject({ t: 'dawn', dead: [{ seat: 3 }] })
    await late(id); await late(id); await late(id); expect((await late(id)).story.at(-1)).toMatchObject({ t: 'dawn', dead: [] })
    await expect(call('wolf_tick', id, null, s.step)).rejects.toThrow('NOT_A_PLAYER')
  })
})

describe('a day', () => {
  const dawn = async (...cast: Role[]) => { const id = await village(...cast); await late(id); return id }
  it('votes once more than half are ready, and hangs whoever has the most votes', async () => {
    const id = await dawn(1, 1, 6, 6, 6, 6, 6); for (const i of [2, 3, 4]) await act(id, i, {})
    expect((await state(id)).phase).toBe('day'); expect((await act(id, 4, {})).picks![4]).toBe(0); await act(id, 4, {}); expect((await act(id, 5, {})).phase).toBe('vote')
    await expect(act(id, 2, { at: 2 })).rejects.toThrow('BAD_INPUT'); await all(id, [2, 3, 4], 0); await all(id, [0, 1, 5], 2); expect((await state(id)).picks!.slice(0, 7)).toEqual([3, 3, 1, 1, 1, 3, 0])
    const s = await act(id, 6, { at: 0 }); expect(s.phase).toBe('verdict'); expect(s.seats[0]!.alive).toBe(false); expect(s.cast![0]).toBe(1); expect(s.story.at(-1)).toMatchObject({ t: 'vote', at: 0, role: 1, votes: [3, 3, 1, 1, 1, 3, 1, 0, 0, 0, 0, 0] })
    expect((await late(id)).phase).toBe('night'); await expect(act(id, 0, { at: 2 })).rejects.toThrow('BAD_INPUT')
  })
  it('hangs nobody when votes are equal or most want nobody', async () => {
    const id = await dawn(1, 6, 6, 6, 6); await late(id); await all(id, [0, 1], 2); await all(id, [2, 3], 0); let s = await act(id, 4, { at: 12 })
    expect(s.story.at(-1)).toMatchObject({ t: 'vote', at: null, role: null }); await late(id); await late(id); await late(id)
    await all(id, [0, 1, 2], 12); await act(id, 3, { at: 0 }); s = await act(id, 4, { at: 0 }); expect(s.story.at(-1)).toMatchObject({ at: null }); expect(s.seats.filter((p) => p?.alive)).toHaveLength(5)
  })
  it('gives the hunter a last shot, by day and by night', async () => {
    let id = await dawn(1, 1, 5, 6, 6, 6, 6, 6); await late(id); await act(id, 2, { at: 12 }); let s = await all(id, [0, 1, 3, 4, 5, 6, 7], 2)
    expect([s.phase, s.shooter]).toEqual(['hunter', 2]); expect((await state(id, 2)).ghost).toBe(false); expect((await state(id, 2)).cast![0]).toBeNull(); expect(asked(await state(id, 2))).toEqual({ what: 'shoot', from: [0, 1, 3, 4, 5, 6, 7] }); await expect(act(id, 3, { at: 0 })).rejects.toThrow('BAD_INPUT')
    s = await act(id, 2, { at: 0 }); expect(s.phase).toBe('verdict'); expect(s.story.at(-1)).toMatchObject({ t: 'shot', by: 2, at: 0, role: 1 }); expect((await state(id, 2)).ghost).toBe(true)
    id = await village(1, 1, 5, 6, 6, 6, 6); s = await all(id, [0, 1], 2); expect(s.phase).toBe('hunter'); s = await late(id); expect(s.phase).toBe('day'); expect(s.story.at(-1)).toMatchObject({ t: 'shot', at: null })
  })
  it('ends with the last wolf, or when wolves are as many as the others, and shows everything', async () => {
    let id = await dawn(1, 2, 6, 6); await late(id); let s = await all(id, [1, 2, 3], 0); expect(s.status).toBe('playing'); s = await act(id, 0, { at: 1 })
    expect(s).toMatchObject({ status: 'over', result: { wolves: false } }); expect(s.result!.cast.slice(0, 5)).toEqual([1, 2, 6, 6, null]); expect(s.seats.slice(0, 4).map((p) => p!.wins)).toEqual([0, 1, 1, 1]); expect(s.story.some((e) => e.t === 'bite')).toBe(true)
    id = await village(1, 6, 6, 6); await act(id, 0, { at: 1 }); expect((await state(id)).status).toBe('playing'); await late(id); await late(id); await late(id); s = await act(id, 0, { at: 2 }); expect(s).toMatchObject({ status: 'over', result: { wolves: true } })
    // Another game, with somebody new.
    await call('wolf_join', id, T[5], 'Mới', null); s = await call('wolf_start', id, T[0]); expect(s).toMatchObject({ status: 'playing', game: 2, day: 1, result: null }); expect(s.seats.filter((p) => p?.alive)).toHaveLength(5)
  })
})

describe('the company', () => {
  it('loses whoever leaves, and goes on without them', async () => {
    const id = await village(1, 1, 2, 6, 6, 6, 6); await all(id, [0, 1], 3); let s = await call('wolf_leave', id, T[2])
    // The seer was the last to be waited for.
    expect(s.phase).toBe('day'); expect(s.story.filter((e) => e.t === 'left')).toMatchObject([{ at: 2, role: 2 }]); expect(s.seats[2]).toMatchObject({ here: false, alive: false, name: 'Người 3' })
    await call('wolf_leave', id, T[0]); s = await call('wolf_leave', id, T[1]); expect(s).toMatchObject({ status: 'over', result: { wolves: false } }); expect((await state(id)).seats[1]).toBeNull()
    const other = await village(1, 5, 6, 6, 6); await act(other, 0, { at: 1 }); expect((await state(other)).phase).toBe('hunter'); expect((await call('wolf_leave', other, T[1])).phase).toBe('day')
  })
  it('lets somebody in the last seat take over from a host who has gone', async () => {
    const id = await open(12); await admin("update private.wolf_rooms set owner_at = now() - interval '3 minutes' where id = $1", [id])
    expect(await call('host_claim', id, T[11])).toMatchObject({ hosting: true, host: 11 }); expect(await call('host_give', id, T[11], 9)).toMatchObject({ hosting: false, host: 9 })
  })
  it('keeps quiet at night, and the dead for good', async () => {
    const id = await village(1, 6, 6, 6, 6); expect((await call('say', id, T[1], 3)).says).toHaveLength(0); expect(silent(await state(id, 1))).toBe('night')
    await act(id, 0, { at: 1 }); expect((await call('say', id, T[1], 3)).says).toHaveLength(0); expect((await call('say', id, T[2], 3)).says).toHaveLength(1); expect([silent(await state(id, 1)), silent(await state(id, 2)), silent(await state(id))]).toEqual(['dead', '', ''])
  })
  it('plays whole games to an end, whatever people choose', async () => {
    let wolves = 0
    for (let g = 0; g < 16; g++) {
      const n = 4 + (g % 9), id = await open(n, 0, g % 3 ? 15 : 7); await call('wolf_start', id, T[0]); let s = await state(id), moves = 0
      while (s.status === 'playing') {
        expect(++moves).toBeLessThan(400); const step = s.step
        for (let i = 0; i < n && (await state(id)).step === step; i++) {
          const mine = await state(id, i), a = asked(mine), any = a.from[Math.floor(Math.random() * a.from.length)]
          if (a.what === 'potion') await act(id, i, { heal: mine.potions!.victim !== null && Math.random() < .5, ...(any !== undefined && Math.random() < .3 ? { at: any } : {}) })
          else if (a.what) await act(id, i, { at: any })
        }
        s = await state(id); if (s.step === step) s = await late(id)
      }
      const alive = s.result!.cast.filter((_, i) => s.result!.alive[i]), left = alive.filter((r) => r === 1).length
      expect(s.result!.wolves ? left * 2 >= alive.length : left === 0).toBe(true); if (s.result!.wolves) wolves++
      expect(s.story.map((e) => e.n)).toEqual(s.story.map((_, i) => i + 1)); s.story.forEach((e) => expect(tell(e, (x) => `P${x}`)).not.toMatch(/undefined|NaN/))
    }
    expect(wolves).toBeGreaterThan(0)
  }, 60_000)
})

it('counts votes', () => { expect(tally([3, 3, 1, 0, NOBODY])).toEqual([{ at: 3, by: [0, 1] }, { at: 1, by: [2] }, { at: 13, by: [4] }]); expect(SEATS).toHaveLength(12) })

describe('leaving in the middle of a vote', () => {
  it('sets free the votes for whoever left, and drops theirs', async () => {
    const id = await village(1, 6, 6, 6, 6, 6)
    await act(id, 0, { at: 5 }); for (const i of [0, 1, 2]) await act(id, i, {})
    expect((await state(id)).phase).toBe('vote')
    await act(id, 0, { at: 1 }); await act(id, 2, { at: 1 }); await act(id, 1, { at: 0 })
    const s = await call('wolf_leave', id, T[1]), [r] = await admin<{ picks: (number | null)[]; phase: string }>('select picks, phase from private.wolf_rooms where id = $1', [id])
    expect(s.seats[1]!.alive).toBe(false); expect(r!.picks.slice(0, 6).every((p) => !p)).toBe(true)
  })
})
