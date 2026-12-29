import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { type LandRoom, MAP, type Seat, bankTakes, homeSpots, left, ownerOf, pips, rates, roadSpots, total, townSpots, victims } from '../src/lib/land'

const T = [1, 2, 3, 4].map((n) => `${n}`.repeat(8) + `-1111-4111-8111-${`${n}`.repeat(12)}`)
let db: PGlite
const call = async (name: string, ...args: unknown[]) => (await db.query<{ r: LandRoom }>(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args)).rows[0]!.r
const admin = async <R,>(sql: string, args: unknown[] = []) => { await db.query('reset role'); try { return (await db.query<R>(sql, args)).rows } finally { await db.query('set role anon') } }
const state = (id: string, t: string | null) => call('land_state', id, t)
const act = async (id: string, seat: number, a: object) => call('land_act', id, T[seat], (await state(id, null)).step, a)
/** Whose turn it is. */
const turn = async (id: string, a: object) => { const s = await state(id, null); return call('land_act', id, T[s.side], s.step, a) }
const open = async (people = 3, goal = 10, board = 1) => {
  const { id } = await call('land_create', T[0], 60, goal, board)
  for (let i = 0; i < people; i++) await call('land_join', id, T[i], `Người ${i + 1}`, i)
  return id
}
const settle = async (id: string) => {
  let s = await state(id, null)
  while (s.phase === 'home' || s.phase === 'road') {
    const at = s.phase === 'home' ? homeSpots(s, s.side, true).sort((a, b) => MAP.corners[b]!.hexes.length - MAP.corners[a]!.hexes.length)[0]! : roadSpots(s, s.side, s.spot)[0]!
    s = await turn(id, { do: s.phase, at })
  }
  return s
}
const begin = async (people = 3, goal = 10) => { const id = await open(people, goal); await call('land_start', id, T[0]); await settle(id); return id }
/** Puts a room into the state a test needs; arrays are written as Postgres does. */
const put = (id: string, set: Record<string, unknown>) => admin(`update private.land_rooms set ${Object.keys(set).map((k, i) => `${k} = $${i + 2}`).join(', ')} where id = $1`, [id, ...Object.values(set).map((v) => (Array.isArray(v) ? `{${v.join()}}` : v))])
const main = (id: string, more: Record<string, unknown> = {}) => put(id, { phase: 'main', side: 1, rolled: true, used: false, fresh: [0, 0, 0, 0, 0], ...more })
const hands = (...l: number[][]) => [0, 1, 2, 3].flatMap((i) => (l[i]?.length ? l[i] : [0, 0, 0, 0, 0]))
const late = (id: string) => admin(`update private.land_rooms set turn_at = turn_at - interval '10 minutes' where id = $1`, [id])

beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  await db.exec('set role anon')
}, 30_000)

describe('the island', () => {
  it('has the shape of the board', () => {
    expect([MAP.hexes.length, MAP.corners.length, MAP.roads.length, new Set(MAP.ports).size]).toEqual([19, 54, 72, 9])
    for (const c of MAP.corners) { expect(c.near.length).toBe(c.roads.length); expect([2, 3]).toContain(c.near.length) }
    for (const r of MAP.roads) expect(Math.hypot(MAP.corners[r.a]!.x - MAP.corners[r.b]!.x, MAP.corners[r.a]!.y - MAP.corners[r.b]!.y)).toBeCloseTo(20)
    expect(MAP.corners.filter((c) => c.port !== null)).toHaveLength(18)
  })
  it('is the same on the server', async () => {
    const corners = await admin<{ hexes: number[]; near: number[]; roads: number[]; port: number | null }>('select hexes, near, roads, port from private.land_corners order by id'), one = (l: number[]) => l.map((x) => x + 1)
    expect(corners).toEqual(MAP.corners.map((c) => ({ hexes: one(c.hexes), near: one(c.near), roads: one(c.roads), port: c.port === null ? null : c.port + 1 })))
    expect(await admin('select a, b from private.land_roads order by id')).toEqual(MAP.roads.map((r) => ({ a: r.a + 1, b: r.b + 1 })))
  })
  it('is laid out in the three ways', async () => {
    const seen: string[] = []
    for (const board of [1, 1, 2, 3, 3]) {
      const s = await call('land_create', T[0], 60, 10, board)
      expect([...s.tiles].sort().join('')).toBe('0111122233334444555'); expect(s.chips.filter(Boolean).sort((a, b) => a - b)).toEqual([2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12]); expect([...s.ports].sort().join('')).toBe('000012345')
      expect([s.tiles[s.robber!], s.chips[s.robber!]]).toEqual([0, 0]); seen.push(s.tiles.join('') + s.chips.join())
      if (board !== 2) for (const c of MAP.corners) { const l = c.hexes.map((h) => s.chips[h]!); expect(l.filter((x) => pips(x) === 5).length).toBeLessThan(2); expect(new Set(l).size).toBe(l.length) }
    }
    expect(seen[0]).not.toBe(seen[1]); expect(seen[3]).toBe(seen[4])
  })
})

describe('settling', () => {
  it('goes once around and back, and the second village brings goods', async () => {
    const id = await open(3); await call('land_start', id, T[0])
    let s = await state(id, null); const sides: Seat[] = []
    while (s.phase === 'home' || s.phase === 'road') {
      const second = s.homes.filter(Boolean).length >= 3
      if (s.phase === 'home') {
        sides.push(s.side)
        const at = homeSpots(s, s.side, true)[0]!, me = s.side
        await expect(act(id, (s.side + 1) % 3, { do: 'home', at })).resolves.toMatchObject({ step: s.step })
        s = await turn(id, { do: 'home', at }); expect(s.homes[at]).toBe(me + 1); expect(s.seats[me]!.hand).toBe(second ? MAP.corners[at]!.hexes.filter((h) => s.tiles[h]).length : 0)
        await expect(turn(id, { do: 'road', at: roadSpots(s, me).find((r) => !MAP.corners[at]!.roads.includes(r)) ?? 71 })).rejects.toThrow('BAD_INPUT')
      } else s = await turn(id, { do: 'road', at: roadSpots(s, s.side, s.spot)[0]! })
    }
    expect(sides).toEqual([...sides.slice(0, 3), ...sides.slice(0, 3).reverse()]); expect(sides[1]).toBe((sides[0]! + 1) % 3)
    expect([s.phase, s.side]).toEqual(['roll', sides[0]]); expect(s.log.filter((e) => e.t === 'home')).toHaveLength(6)
  })
  it('keeps villages two edges apart, and agrees with the page about every spot', async () => {
    const id = await begin(3)
    await main(id, { hands: hands([5, 5, 5, 5, 3]) })
    for (let i = 0; i < 6; i++) {
      const s = await state(id, T[0]), homes = homeSpots(s, 0), roads = roadSpots(s, 0)
      const [row] = await admin<{ h: number[] | null; r: number[] | null }>('select (select array_agg(c.id - 1 order by c.id) from private.land_corners c where private.land_can_home(x, 1, c.id, false)) as h, (select array_agg(e.id - 1 order by e.id) from private.land_roads e where private.land_can_road(x, 1, e.id)) as r from private.land_rooms x where id = $1', [id])
      expect([row!.h ?? [], row!.r ?? []]).toEqual([homes, roads])
      if (homes.length) { await main(id, { hands: hands([5, 5, 5, 5, 3]) }); await turn(id, { do: 'home', at: homes[0] }) } else await turn(id, { do: 'road', at: roads.at(-1) })
    }
  })
})

describe('a turn', () => {
  it('pays for every tile with the number, but not under the robber', async () => {
    const id = await begin(3); let sevens = 0, paid = 0
    for (let i = 0; i < 60; i++) {
      await put(id, { phase: 'roll', rolled: false, hands: hands() }); const was = await state(id, null), s = await turn(id, { do: 'roll' }), e = s.log.at(-1)!, sum = total(s.dice!)
      if (e.t !== 'roll') throw new Error(e.t)
      if (sum === 7) { sevens++; expect(s.phase).toBe('robber'); await turn(id, { do: 'robber', at: (s.robber! + 1) % 19, from: null }); continue }
      const want = [0, 1, 2, 3].map((x) => [1, 2, 3, 4, 5].map((g) => total(MAP.corners.map((c, n) => (ownerOf(was.homes[n]!) === x ? c.hexes.filter((h) => was.tiles[h] === g && was.chips[h] === sum && h !== was.robber).length : 0)))))
      expect(e.got).toEqual(want); expect(s.seats.slice(0, 3).map((x) => x!.hand)).toEqual(want.slice(0, 3).map(total)); expect(s.phase).toBe('main'); if (total(want.flat())) paid++
    }
    expect(sevens).toBeGreaterThan(0); expect(paid).toBeGreaterThan(5)
  }, 20_000)
  it('gives nobody a good the store cannot pay everybody', async () => {
    const id = await begin(2), homes = Array<number>(54).fill(0), hex = 9, [a, , b] = MAP.hexes[hex]!.corners as [number, number, number]
    homes[a] = 1; homes[b] = 12
    const tiles = Array<number>(19).fill(5), chips = Array<number>(19).fill(0); tiles[hex] = 1; chips.fill(6, hex, hex + 1)
    let tested = 0
    for (let i = 0; i < 400 && tested < 2; i++) {
      await put(id, { homes, tiles, chips, robber: 1, phase: 'roll', side: 1, rolled: false, hands: tested ? hands([17, 0, 0, 0, 0]) : hands([], [17, 0, 0, 0, 0]) })
      if (tested) await put(id, { homes: homes.map((h) => (h === 12 ? 0 : h === 1 ? 11 : h)), hands: hands([18, 0, 0, 0, 0]) })
      const s = await turn(id, { do: 'roll' }); if (total(s.dice!) !== 6) { if (s.phase === 'drop' || s.phase === 'robber') await put(id, { owes: [0, 0, 0, 0] }); continue }
      const e = s.log.at(-1)!; if (e.t === 'roll') expect(e.got.map((g) => g[0])).toEqual(tested ? [1, 0, 0, 0] : [0, 0, 0, 0]); tested++
    }
    expect(tested).toBe(2)
  }, 20_000)
  it('makes everybody with more than seven throw half away before the robber moves', async () => {
    const id = await begin(3)
    await put(id, { phase: 'drop', side: 1, hands: hands([4, 4, 0, 0, 0], [3, 3, 3, 0, 0]), owes: [4, 4, 0, 0], rolled: true })
    await expect(act(id, 1, { do: 'drop', cards: [3, 0, 0, 0, 0] })).rejects.toThrow('BAD_INPUT'); await expect(act(id, 1, { do: 'drop', cards: [0, 0, 0, 0, 4] })).rejects.toThrow('BAD_INPUT')
    expect((await act(id, 1, { do: 'drop', cards: [2, 2, 0, 0, 0] })).phase).toBe('drop'); expect((await act(id, 1, { do: 'drop', cards: [1, 1, 2, 0, 0] })).seats[1]!.hand).toBe(5)
    expect((await act(id, 0, { do: 'drop', cards: [4, 0, 0, 0, 0] })).phase).toBe('robber')
  })
  it('steals one card, and only the two of them know which', async () => {
    const id = await begin(3), s = await state(id, null), hex = MAP.hexes.findIndex((h, i) => i !== s.robber && h.corners.some((c) => s.homes[c] === 2) && !h.corners.some((c) => s.homes[c] === 3))
    await put(id, { phase: 'robber', side: 1, rolled: true, hands: hands([], [0, 0, 0, 0, 2]) }); expect(victims(await state(id, T[0]), hex, 0)).toEqual([1])
    await expect(turn(id, { do: 'robber', at: s.robber })).rejects.toThrow('BAD_INPUT'); await expect(turn(id, { do: 'robber', at: hex, from: null })).rejects.toThrow('BAD_INPUT'); await expect(turn(id, { do: 'robber', at: hex, from: 2 })).rejects.toThrow('BAD_INPUT')
    const after = await turn(id, { do: 'robber', at: hex, from: 1 }); expect([after.robber, after.hand, after.phase]).toEqual([hex, [0, 0, 0, 0, 1], 'main'])
    expect(after.log.at(-1)).toMatchObject({ t: 'rob', from: 1, good: 4 }); expect((await state(id, T[1])).log.at(-1)).toMatchObject({ good: 4 })
    for (const t of [T[2]!, null]) expect((await state(id, t)).log.at(-1)).not.toHaveProperty('good')
  })
})

describe('building and trading', () => {
  it('costs what it says and stops at the pieces there are', async () => {
    const id = await begin(3)
    await main(id, { hands: hands([1, 0, 0, 0, 0]) }); await expect(turn(id, { do: 'road', at: roadSpots(await state(id, null), 0)[0] })).rejects.toThrow('BAD_INPUT')
    await main(id, { hands: hands([1, 1, 2, 0, 3]) }); let s = await turn(id, { do: 'road', at: roadSpots(await state(id, null), 0)[0] }); expect(s.hand).toEqual([0, 0, 2, 0, 3])
    s = await turn(id, { do: 'town', at: townSpots(s, 0)[0] }); expect([s.hand, s.seats[0]!.points, left(s, 0)]).toEqual([[0, 0, 0, 0, 0], 3, { road: 12, home: 4, town: 3 }])
    const roads = [...s.roads]; for (const i of [...new Set([...roadSpots(s, 0), ...MAP.roads.keys()])].filter((x) => !roads[x]).slice(0, 12)) roads[i] = 1
    await main(id, { roads, hands: hands([1, 1, 0, 0, 0]) }); s = await state(id, null); expect(left(s, 0).road).toBe(0); await expect(turn(id, { do: 'road', at: roadSpots(s, 0)[0] ?? 0 })).rejects.toThrow('BAD_INPUT')
  })
  it('trades with the store at four, three and two', async () => {
    const id = await begin(3); let s = await state(id, null)
    const spot = (kind: number) => MAP.corners.findIndex((c) => c.port !== null && s.ports[c.port] === kind), homes = Array<number>(54).fill(0)
    for (const [kind, rate] of [[null, [4, 4, 4, 4, 4]], [0, [3, 3, 3, 3, 3]], [3, [4, 4, 2, 4, 4]]] as const) {
      const h = [...homes]; if (kind !== null) h[spot(kind)] = 1
      await main(id, { homes: h, hands: hands([4, 0, 4, 0, 0]) }); s = await state(id, T[0]); expect(rates(s, 0)).toEqual(rate)
      const n = rate[2]!, give = [0, 0, n, 0, 0] as [number, number, number, number, number], want = [0, 1, 0, 0, 0] as typeof give
      expect(bankTakes(give, want, rates(s, 0), s.bank)).toBe(true); await expect(turn(id, { do: 'bank', give: [0, 0, n - 1, 0, 0], want })).rejects.toThrow('BAD_INPUT'); await expect(turn(id, { do: 'bank', give, want: [0, 2, 0, 0, 0] })).rejects.toThrow('BAD_INPUT')
      expect((await turn(id, { do: 'bank', give, want })).hand).toEqual([4, 1, 4 - n, 0, 0])
    }
  })
  it('trades with people who agree', async () => {
    const id = await begin(3)
    await main(id, { hands: hands([2, 0, 0, 0, 0], [0, 0, 1, 0, 0], [0, 0, 0, 1, 0]) })
    let s = await turn(id, { do: 'offer', give: [1, 0, 0, 0, 0], want: [0, 0, 1, 0, 0] }); const n = s.offer!.n; expect(s.offer!.answers).toEqual([false, null, null, false])
    await expect(act(id, 0, { do: 'deal', with: 1 })).rejects.toThrow('BAD_INPUT'); await expect(act(id, 2, { do: 'answer', n, yes: true })).rejects.toThrow('BAD_INPUT')
    await act(id, 2, { do: 'answer', n, yes: false }); s = await act(id, 1, { do: 'answer', n, yes: true }); expect(s.offer!.answers).toEqual([false, true, false, false]); expect(JSON.stringify(s)).not.toContain('-1111-')
    s = await turn(id, { do: 'deal', with: 1 }); expect([s.hand, s.offer, (await state(id, T[1])).hand]).toEqual([[1, 0, 1, 0, 0], null, [1, 0, 0, 0, 0]])
    // An answer to an offer that is gone changes nothing.
    await turn(id, { do: 'offer', give: [1, 0, 0, 0, 0], want: [0, 0, 0, 1, 0] }); expect((await act(id, 2, { do: 'answer', n, yes: true })).offer!.answers[2]).toBeNull()
    expect((await turn(id, { do: 'withdraw' })).offer).toBeNull(); await expect(turn(id, { do: 'offer', give: [1, 0, 0, 0, 0], want: [1, 0, 0, 0, 0] })).rejects.toThrow('BAD_INPUT')
  })
})

describe('cards', () => {
  it('are bought unseen and wait a turn', async () => {
    const id = await begin(3)
    await main(id, { hands: hands([0, 0, 1, 1, 1]), deck: [5, 1] }); let s = await turn(id, { do: 'buy' })
    expect([s.cards, s.fresh, s.deck, s.hand]).toEqual([[0, 0, 0, 0, 1], [0, 0, 0, 0, 1], 1, [0, 0, 0, 0, 0]]); expect(s.log.at(-1)).toMatchObject({ t: 'buy', card: 4 })
    const other = await state(id, T[1]); expect([other.cards, other.seats[0]!.cards]).toEqual([[0, 0, 0, 0, 0], 1]); expect(other.log.at(-1)).not.toHaveProperty('card')
    await expect(turn(id, { do: 'card', card: 4, good: 0 })).rejects.toThrow('BAD_INPUT')
    await main(id, { hands: hands([], [3, 0, 0, 0, 0], [2, 1, 0, 0, 0]) }); s = await turn(id, { do: 'card', card: 4, good: 0 }); expect(s.hand).toEqual([5, 0, 0, 0, 0]); expect(s.log.at(-1)).toMatchObject({ lost: [0, 3, 2, 0] })
  })
  it('do what they say, one a turn', async () => {
    const id = await begin(3), cards = [1, 1, 1, 1, 0]
    await main(id, { cards: hands(cards) }); let s = await turn(id, { do: 'card', card: 3, take: [1, 0, 0, 0, 1] }); expect(s.hand!.slice().sort().join('')).toBeTruthy()
    await expect(turn(id, { do: 'card', card: 0 })).rejects.toThrow('BAD_INPUT'); await expect(turn(id, { do: 'card', card: 1 })).rejects.toThrow('BAD_INPUT')
    // Before rolling, too; afterwards the die is still to be thrown.
    await main(id, { cards: hands(cards), phase: 'roll', rolled: false, hands: hands() }); s = await turn(id, { do: 'card', card: 2 }); expect([s.phase, s.free]).toEqual(['roads', 2])
    s = await turn(id, { do: 'road', at: roadSpots(s, s.side)[0] }); s = await turn(id, { do: 'road', at: roadSpots(s, s.side)[0] }); expect([s.phase, s.hand]).toEqual(['roll', [0, 0, 0, 0, 0]])
    await main(id, { cards: hands(cards), knights: [2, 3, 0, 0], army: 2 }); s = await turn(id, { do: 'card', card: 0 }); expect([s.phase, s.army]).toEqual(['robber', 1])
    await main(id, { cards: hands(cards), knights: [3, 3, 0, 0], army: 2 }); s = await turn(id, { do: 'card', card: 0 }); expect(s.army).toBe(0)
  })
})

describe('the end', () => {
  it('measures the longest road, around rings and past strangers', async () => {
    const id = await begin(2), len = async (roads: number[], homes: number[] = Array(54).fill(0)) => { await put(id, { roads, homes }); return (await state(id, null)).seats[0]!.road }
    const ring = MAP.hexes[9]!.corners, edge = (a: number, b: number) => MAP.roads.findIndex((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a)), on = (...l: number[]) => { const r = Array<number>(72).fill(0); for (const x of l) r[x] = 1; return r }
    const around = ring.map((c, i) => edge(c, ring[(i + 1) % 6]!)), tail = MAP.corners[ring[0]!]!.roads.find((r) => !around.includes(r))!
    expect(await len(on(...around))).toBe(6); expect(await len(on(...around, tail))).toBe(7); expect(await len(on(...around.slice(0, 4)))).toBe(4)
    const homes = Array<number>(54).fill(0); homes[ring[2]!] = 2; expect(await len(on(...around.slice(0, 5)), homes)).toBe(3); homes[ring[2]!] = 1; expect(await len(on(...around.slice(0, 5)), homes)).toBe(5)
  })
  it('gives the longest road to whoever gets there first', async () => {
    const id = await begin(2), ring = MAP.hexes[9]!.corners, edge = (a: number, b: number) => MAP.roads.findIndex((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a)), roads = Array<number>(72).fill(0)
    for (let i = 0; i < 4; i++) roads[edge(ring[i]!, ring[i + 1]!)] = 1
    await main(id, { roads, homes: Array(54).fill(0), hands: hands([2, 2, 0, 0, 0]), longest: null }); const s = await turn(id, { do: 'road', at: edge(ring[4]!, ring[5]!) })
    expect([s.longest, s.seats[0]!.points]).toEqual([0, 2]); expect(s.log.at(-1)).toMatchObject({ t: 'longest', by: 0 })
  })
  it('comes on one’s own turn, with the hidden points', async () => {
    const id = await begin(3, 5), base = await state(id, null)
    await main(id, { side: 2, cards: hands([0, 3, 0, 0, 0]) }); let s = await state(id, T[1]); expect([s.status, s.seats[0]!.points]).toEqual(['playing', 2])
    await turn(id, { do: 'end' }); s = await turn(id, { do: 'roll' }).catch(() => state(id, null)); await main(id, { side: 3 })
    s = await turn(id, { do: 'end' }); expect([s.status, s.winner, s.result!.points[0], s.result!.secret[0], s.seats[0]!.wins, base.goal]).toEqual(['over', 0, 5, 3, 1, 5])
    const next = await call('land_start', id, T[0]); expect([next.status, next.game, next.noted, next.homes.some(Boolean)]).toEqual(['playing', 2, 0, false])
  })
})

describe('people come and go', () => {
  it('is finished by the machine for people who stop answering', async () => {
    const id = await open(2); await call('land_start', id, T[0]); let s = await state(id, null); const slow = s.side, other = T[1 - slow]
    expect((await call('land_tick', id, other, s.step)).step).toBe(s.step)
    await late(id); s = await call('land_tick', id, other, s.step); expect([s.phase, s.seats[slow]!.lapses, s.seats[slow]!.away]).toEqual(['road', 1, false])
    await late(id); s = await call('land_tick', id, other, s.step); expect([s.phase, s.side, s.seats[slow]!.away]).toEqual(['home', 1 - slow, true])
    expect((await call('land_join', id, T[slow], '')).seats[slow]!.away).toBe(false)
  })
  it('lets a machine take over, and somebody take over from it, and it plays to the end', async () => {
    const id = await begin(3, 5); await call('land_leave', id, T[1]); await call('land_leave', id, T[2]); let s = await state(id, T[0]); expect([s.seats[1]!.bot, s.seats[2]!.bot]).toEqual([true, true])
    await admin(`update private.land_rooms set away = '{t,f,f,f}' where id = $1`, [id])
    let n = 0
    for (; n < 1500 && s.status === 'playing'; n++) { await late(id); s = await call('land_tick', id, T[0], s.step); expect(Math.min(...s.bank, ...s.hand!)).toBeGreaterThanOrEqual(0); if (n === 30) { s = await call('land_join', id, T[3], 'Mới', 2); expect([s.seat, s.seats[2]!.name, s.seats[2]!.bot]).toEqual([2, 'Mới', false]); await call('land_leave', id, T[3]) } }
    expect([s.status, s.result!.points[s.winner!]! >= 5]).toEqual(['over', true]); expect(s.noted).toBeGreaterThan(20)
    const past = await call('land_past', id, T[0], s.log[0]!.n) as unknown as { n: number }[]; const older = s.log[0]!.n - 1; expect(s.log.length + older).toBe(s.noted)
    // Forty at a time, or all there are after a short game.
    expect(past.map((e) => e.n)).toEqual(Array.from({ length: Math.min(40, older) }, (_, i) => older - Math.min(40, older) + 1 + i))
  }, 60_000)
  it('keeps hands and the deck from everybody else', async () => {
    const id = await begin(3), s = await state(id, null); expect([s.hand, s.cards, s.fresh, s.seat]).toEqual([null, null, null, null])
    await expect(call('land_act', id, T[3], s.step, { do: 'roll' })).rejects.toThrow('NOT_A_PLAYER'); await expect(db.query('select * from private.land_rooms')).rejects.toThrow(); await expect(db.query('select private.land_bank(null)')).rejects.toThrow()
  })
})
