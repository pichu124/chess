import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { DOOR, Race, STABLE, type Side, chooseStep, replayRace, rollDie, square, turnOf } from '../src/lib/horses'
import type { HorseRoom } from '../src/lib/onlineHorses'

const ALL = [true, true, true, true]
/** A race with horses put where they are wanted. */
const race = (side: Side, at: number[][], plays = ALL) => { const r = new Race(plays, at[0]!.length, side); r.at = at.map((x) => [...x]); return r }
const none = [STABLE, STABLE]

describe('the rules', () => {
  it('lets a horse out with a one or a six only, and rolls again after both', () => {
    for (const die of [1, 2, 3, 4, 5, 6]) {
      const r = new Race(ALL, 4, 0), out = die === 1 || die === 6
      expect(r.steps(die)).toHaveLength(out ? 1 : 0)
      r.play(turnOf(die, r.steps(die)[0] ?? null))
      expect([r.at[0]![0], r.side]).toEqual(out ? [0, 0] : [STABLE, 1])
    }
  })
  it('gives every side its own quarter of the ring', () => {
    expect([0, 1, 2, 3].map((s) => square(s, 0))).toEqual([0, 14, 28, 42])
    expect(square(1, DOOR)).toBe(13)
    expect(square(0, 56)).toBeNull()
  })
  it('kicks another horse home by landing on it', () => {
    const r = race(0, [[10, STABLE], [STABLE, STABLE], [STABLE, STABLE], [29, STABLE]])
    expect(r.play('50')?.kicked).toEqual({ side: 3, horse: 0 })
    expect([r.at[0]![0], r.at[3]![0]]).toEqual([15, STABLE])
  })
  it('kicks whoever stands on the start when coming out', () => {
    const r = race(1, [[14, 3], none, none, none])
    expect(r.steps(6)[0]!.kicked).toEqual({ side: 0, horse: 0 })
  })
  it('never jumps over a horse and never lands on its own', () => {
    expect(race(0, [[10, 12], none, none, none]).steps(2).map((s) => s.horse)).toEqual([1])
    expect(race(0, [[10, 12], none, none, none]).steps(3).map((s) => s.horse)).toEqual([1])
    expect(race(0, [[10, 40], [0, STABLE], none, none]).steps(5).map((s) => s.horse)).toEqual([1])
    expect(race(0, [[0, STABLE], none, none, none]).steps(6).map((s) => s.horse)).toEqual([0])
  })
  it('stops exactly at the door, then climbs by the number of the step', () => {
    const at = (x: number, y = STABLE) => race(0, [[x, y], none, none, none])
    expect(at(53).steps(3)).toEqual([])
    expect(at(53).steps(2)[0]!.to).toBe(DOOR)
    expect(at(DOOR).steps(4)[0]!.to).toBe(DOOR + 4)
    expect(at(DOOR + 4).steps(4)).toEqual([])
    expect(at(DOOR + 4).steps(5)[0]!.to).toBe(DOOR + 5)
    expect(at(DOOR, DOOR + 3).steps(4).map((s) => s.horse)).toEqual([1])
    expect(at(DOOR, DOOR + 3).steps(2)[0]!.to).toBe(DOOR + 2)
  })
  it('ends when all horses stand on the highest steps', () => {
    const r = race(0, [[60, 55], none, none, none])
    r.play('60'); expect(r.winner).toBeNull()
    r.at[0] = [61, 55]
    r.play('51')
    expect([r.winner, r.places()[0]]).toEqual([0, 0])
    expect(() => r.play('60')).toThrow()
  })
  it('refuses a move the die does not allow, and a pass when something can move', () => {
    expect(() => new Race(ALL, 2, 0).play('30')).toThrow()
    expect(() => new Race(ALL, 2, 0).play('6-')).toThrow()
    expect(() => new Race(ALL, 2, 0).play('70')).toThrow()
  })
  it('skips seats nobody took', () => {
    const r = replayRace(['3-', '2-'], { plays: [true, false, true, false], horses: 2, first: 0 })
    expect(r.side).toBe(0)
  })
  it('rolls all six numbers evenly', () => {
    const n = [0, 0, 0, 0, 0, 0]
    for (let i = 0; i < 6000; i++) n[rollDie() - 1]!++
    expect(Math.min(...n)).toBeGreaterThan(850)
    expect(Math.max(...n)).toBeLessThan(1150)
  })
})

describe('the machine', () => {
  it('kicks when it is the clever one and not when it is the gentle one', () => {
    const r = race(0, [[10, 30], [1, STABLE], none, none])
    expect(chooseStep(r, 5, 2)!.horse).toBe(0)
    expect(chooseStep(r, 5, 1)!.horse).toBe(1)
  })
  it('runs from danger', () => {
    // Green stands right behind the first horse; the second is safe.
    expect(chooseStep(race(0, [[30, 10], none, [0, STABLE], none]), 5, 2)!.horse).toBe(0)
  })
})

const T = [1, 2, 3, 4, 5].map((n) => `${n}`.repeat(8) + `-1111-4111-8111-${`${n}`.repeat(12)}`)
let db: PGlite
const call = async (name: string, ...args: unknown[]) => (await db.query<{ r: HorseRoom }>(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args)).rows[0]!.r
const admin = async (sql: string, args: unknown[] = []) => { await db.query('reset role'); try { return (await db.query<Record<string, unknown>>(sql, args)).rows } finally { await db.query('set role anon') } }
const late = (id: string, ms: number) => admin("update private.horse_rooms set turn_at = turn_at - $2::int * interval '1 millisecond' where id = $1", [id, ms])
const raceOf = (s: HorseRoom) => replayRace(s.turns, { plays: s.plays, horses: s.horses, first: s.first })
beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  await db.exec('set role anon')
}, 60_000)
/** People in the first seats, machines in the next ones. */
async function room(people: number[], bots: number[] = [], horses = 2, level = 2) {
  const { id } = await call('horse_create', T[0], 20, level, horses)
  for (const [i, seat] of people.entries()) await call('horse_join', id, T[i], `Người ${i}`, seat)
  for (const b of bots) await call('horse_bot', id, T[0], b, true)
  return id
}

describe('rooms', () => {
  it('lets people choose a stable, change it, and fill others with machines', async () => {
    const id = await room([2])
    await expect(call('horse_join', id, T[1], 'Bình', 2)).rejects.toThrow('SEAT_TAKEN')
    await expect(call('horse_start', id, T[0])).rejects.toThrow('BAD_INPUT')
    await expect(call('horse_bot', id, T[1], 1, true)).rejects.toThrow('NOT_A_PLAYER')
    let s = await call('horse_join', id, T[0], 'đổi tên', 0)
    expect([s.seat, s.seats[0]!.name, s.seats[2]]).toEqual([0, 'Người 0', null])
    s = await call('horse_bot', id, T[0], 3, true)
    expect(s.seats[3]!.bot).toBe(true)
    s = await call('horse_join', id, T[1], 'Bình', null)
    expect(s.seat).toBe(2)
    s = await call('horse_start', id, T[0])
    expect([s.status, s.plays, s.plays[s.first]]).toEqual(['playing', [true, false, true, true], true])
    expect(JSON.stringify(s)).not.toContain(T[0])
  })
  it('keeps to the same rules as the browsers over whole games', async () => {
    for (const [people, bots, horses] of [[[0, 1, 2, 3], [], 2], [[0, 2], [], 4], [[0], [1, 2, 3], 3]] as [number[], number[], number][]) {
      const id = await room(people, bots, horses)
      let s = await call('horse_start', id, T[0]), turns = 0
      while (s.status === 'playing' && turns++ < 4000) {
        const r = raceOf(s), who = people.indexOf(s.side)
        expect(r.side).toBe(s.side)
        if (who < 0) { await late(id, 600); s = await call('horse_tick', id, T[0], s.step); continue }
        if (s.die === null) { s = await call('horse_roll', id, T[who], s.step); continue }
        const can = r.steps(s.die)
        // It asks only when there is something to choose.
        expect(can.length).toBeGreaterThan(1)
        s = await call('horse_move', id, T[who], s.step, can[turns % can.length]!.horse)
      }
      const r = raceOf(s)
      expect([s.status, r.winner]).toEqual(['over', s.winner])
      const [row] = await admin('select at from private.horse_rooms where id = $1', [id])
      expect(row!.at).toEqual(r.at.flatMap((x) => [...x, ...Array(4 - x.length).fill(STABLE)]))
      expect(s.seats[s.winner!]!.wins).toBe(1)
    }
  }, 120_000)
  it('chooses for machines as the browsers do', async () => {
    const id = await room([0], [1, 2, 3], 4)
    await call('horse_start', id, T[0])
    let checked = 0
    for (let i = 0; i < 250; i++) {
      const r = new Race(ALL, 4, (i % 4) as Side), used = new Set<number>()
      r.at = r.at.map((side, s) => side.map(() => { for (;;) { const x = Math.floor(Math.random() * 63) - 1, k = x === STABLE ? -1 : square(s, x) ?? 100 + s * 10 + x; if (k === -1 || !used.has(k)) { used.add(k); return x } } }))
      const die = (i % 6) + 1, level = (i % 2) + 1
      const [row] = await admin('select private.horse_pick(r, $2, $3) as h, array(select private.horse_to(r, x, $2) from generate_series(0, 3) x) as goals from (select (jsonb_populate_record(t, jsonb_build_object(\'at\', $4::int[], \'side\', $5::int))).* from private.horse_rooms t where id = $1) r', [id, die, level, r.at.flat(), r.side])
      expect(row!.h).toBe(chooseStep(r, die, level)?.horse ?? null)
      expect(row!.goals).toEqual([0, 1, 2, 3].map((h) => r.step(h, die)?.to ?? null))
      checked++
    }
    expect(checked).toBe(250)
  }, 60_000)
  it('ignores what comes from the wrong person, at the wrong time or twice', async () => {
    const id = await room([0, 2])
    const s = await call('horse_start', id, T[0]), who = s.side === 0 ? 0 : 1
    expect((await call('horse_roll', id, T[1 - who], s.step)).step).toBe(s.step)
    expect((await call('horse_tick', id, T[0], s.step)).step).toBe(s.step)
    await expect(call('horse_roll', id, T[4], s.step)).rejects.toThrow('NOT_A_PLAYER')
    const after = await call('horse_roll', id, T[who], s.step)
    expect(after.step).toBe(s.step + 1)
    expect((await call('horse_roll', id, T[who], s.step)).version).toBe(after.version)
    // A horse that may not go there.
    await admin("update private.horse_rooms set die = 3, side = 0, at = '{5,-1,-1,-1,-1,-1,-1,-1,20,-1,-1,-1,-1,-1,-1,-1}' where id = $1", [id])
    await expect(call('horse_move', id, T[0], after.step, 1)).rejects.toThrow('BAD_INPUT')
    await expect(call('horse_move', id, T[0], after.step, 3)).rejects.toThrow('BAD_INPUT')
  })
  it('plays for somebody out of time, and lets them come back', async () => {
    const id = await room([0, 2])
    let s = await call('horse_start', id, T[0])
    for (let i = 0; i < 40 && !s.seats[0]!.away; i++) {
      if (s.side === 0) { await late(id, 21_000); s = await call('horse_tick', id, T[1], s.step) }
      else if (s.die === null) s = await call('horse_roll', id, T[1], s.step)
      else s = await call('horse_move', id, T[1], s.step, raceOf(s).steps(s.die)[0]!.horse)
    }
    expect(s.seats[0]!.away).toBe(true)
    s = await call('horse_join', id, T[0], '', null)
    expect([s.seats[0]!.away, s.seats[0]!.lapses, s.seat]).toEqual([false, 0, 0])
  })
  it('gives the horses of somebody who left to a machine, and them to whoever comes next', async () => {
    const id = await room([0, 2])
    await call('horse_start', id, T[0])
    let s = await call('horse_leave', id, T[1])
    expect([s.status, s.seats[2]!.bot, s.seat]).toEqual(['playing', true, null])
    await expect(call('horse_join', id, T[2], 'Chi', 1)).rejects.toThrow('SEAT_TAKEN')
    s = await call('horse_join', id, T[2], 'Chi', null)
    expect([s.seat, s.seats[2]!.bot, s.seats[2]!.name]).toEqual([2, false, 'Chi'])
    await expect(call('horse_join', id, T[3], 'Dũng', null)).rejects.toThrow('FOUR_FULL')
  })
  it('carries phrases, and keeps its tables closed', async () => {
    const id = await room([0])
    expect((await call('say', id, T[0], 3)).says).toHaveLength(1)
    await expect(call('say', id, T[3], 3)).rejects.toThrow('NOT_A_PLAYER')
    await expect(db.query('select * from private.horse_rooms')).rejects.toThrow('permission denied')
    await expect(db.query('select private.horse_die()')).rejects.toThrow('permission denied')
  })
  it('rolls evenly', async () => {
    const [row] = await admin('select array_agg(n) as n from (select count(*)::int as n from (select private.horse_die() as d from generate_series(1, 6000)) x group by d) y')
    expect(row!.n).toHaveLength(6)
    expect(Math.min(...(row!.n as number[]))).toBeGreaterThan(850)
  })
})
