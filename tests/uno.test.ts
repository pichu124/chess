import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, it } from 'vitest'
import { type Card, type UnoRoom, cardName, choices, fits, sorted, tell, worth } from '../src/lib/uno'

const T = [1, 2, 3, 4].map((n) => `${n}`.repeat(8) + `-1111-4111-8111-${`${n}`.repeat(12)}`)
let db: PGlite
const call = async (name: string, ...args: unknown[]) => (await db.query<{ r: UnoRoom }>(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(',')}) as r`, args)).rows[0]!.r
const admin = async <R,>(sql: string, args: unknown[] = []) => { await db.query('reset role'); try { return (await db.query<R>(sql, args)).rows } finally { await db.query('set role anon') } }
const state = (id: string, i: number | null = null) => call('uno_state', id, i === null ? null : T[i])
const act = async (id: string, i: number, a: object, step?: number) => call('uno_act', id, T[i], step ?? (await state(id)).step, a)
/** Kinds: r5 is a red five, y+2, g skip s, b turn t, w and w4. */
const C = (s: string, copy = 0): Card => (s === 'w' ? 52 : s === 'w4' ? 53 : 'rygb'.indexOf(s[0]!) * 13 + ({ s: 10, t: 11, '+2': 12 }[s.slice(1)] ?? Number(s.slice(1)))) + 54 * copy
const open = async (n: number, stack = true, until = false) => { const { id } = await call('uno_create', T[0], 30, stack, until); for (let i = 0; i < n; i++) await call('uno_join', id, T[i], `Người ${i + 1}`, i); return id }
/** A running hand with these cards; what is not mentioned lies in the draw pile. */
const table = async (hands: string[], top: string, set: Partial<{ turn: number; dir: number; stack: boolean; until: boolean; deck: string }> = {}) => {
  const id = await open(hands.length, set.stack, set.until); await call('uno_start', id, T[0])
  const seen: Record<string, number> = {}, take = (s: string) => C(s, (seen[s] = (seen[s] ?? -1) + 1))
  const own = [...hands.map((h) => h.split(' ').map(take)), ...Array.from({ length: 8 - hands.length }, () => [])], pile = [take(top)], first = (set.deck ?? '').split(' ').filter(Boolean).map(take), used = new Set([...own.flat(), ...pile, ...first])
  const all = Array.from({ length: 216 }, (_, c) => c).filter((c) => (c % 54 >= 52 ? true : c % 54 % 13 === 0 ? c < 54 : c < 108)), rest = all.filter((c) => !used.has(c))
  await admin('update private.uno_rooms set hands = $2::jsonb, pile = $3::int[], colour = $4, deck = $5::int[], turn = $6, dir = $7 where id = $1', [id, JSON.stringify(own), `{${pile}}`, Math.floor(pile[0]! / 13) % 4, `{${[...first, ...rest]}}`, (set.turn ?? 0) + 1, set.dir ?? 1])
  return id
}
const counts = (s: UnoRoom) => s.seats.filter(Boolean).map((p) => p!.count)
const whole = async (id: string) => { const [r] = await admin<{ all: number[] }>("select deck || pile || array(select c::integer from jsonb_array_elements(hands) h, jsonb_array_elements_text(h) c) as all from private.uno_rooms where id = $1", [id]); expect(new Set(r!.all).size).toBe(108); expect(r!.all).toHaveLength(108) }

beforeAll(async () => {
  db = new PGlite()
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
  for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
  await db.exec('set role anon')
}, 30_000)

describe('dealing', () => {
  it('gives seven cards each, shows nobody those of others, and starts with a number', async () => {
    const id = await open(3); await call('uno_start', id, T[0]); const s = await state(id, 1), w = await state(id)
    expect(counts(s)).toEqual([7, 7, 7]); expect(s.cards).toHaveLength(7); expect(w.cards).toBeNull(); expect(s).toMatchObject({ status: 'playing', turn: 0, dir: 1, due: 0, deck: 108 - 22 }); expect(s.top! % 54 % 13).toBeLessThan(10); expect(s.top! % 54).toBeLessThan(52)
    expect(JSON.stringify(w)).not.toMatch(/-1111-/); expect(w).not.toHaveProperty('hands'); await whole(id)
  })
  it('needs two, and only the host starts', async () => {
    const id = await open(1); await expect(call('uno_start', id, T[0])).rejects.toThrow('BAD_INPUT')
    await call('uno_bot', id, T[0], 4, true); await call('uno_join', id, T[1], 'B', 1); await expect(call('uno_start', id, T[1])).rejects.toThrow('NOT_HOST'); await expect(call('uno_bot', id, T[1], 5, true)).rejects.toThrow('NOT_HOST')
    expect((await call('uno_start', id, T[0])).seats[4]).toMatchObject({ name: 'Máy 1', bot: true, count: 7 })
  })
})

describe('playing', () => {
  it('takes the same colour, the same face or a wild card, and nothing else', async () => {
    const id = await table(['r1 y5 g7 w b9', 'r2 r3'], 'r5'), s = await state(id, 0)
    expect(sorted(choices(s)).map(cardName)).toEqual(['1 đỏ', '5 vàng', 'Đổi màu'])
    await expect(act(id, 0, { card: C('g7') })).rejects.toThrow('BAD_INPUT'); await expect(act(id, 0, { card: C('r2') })).rejects.toThrow('BAD_INPUT'); await expect(act(id, 1, { card: C('r2') })).rejects.toThrow('NOT_YOUR_TURN'); await expect(act(id, 0, { card: C('w') })).rejects.toThrow('BAD_INPUT')
    const after = await act(id, 0, { card: C('w'), colour: 3 }); expect(after).toMatchObject({ colour: 3, turn: 1 }); expect(after.cards).toHaveLength(4)
    expect((await act(id, 0, { card: C('b9') }, s.step)).cards).toHaveLength(4) // a stale tap changes nothing
    await whole(id)
  })
  it('skips, turns around, and for two turning around skips', async () => {
    let id = await table(['rs r1 r2', 'r3 r4', 'r6 r7'], 'r5'); expect((await act(id, 0, { card: C('rs') })).turn).toBe(2)
    id = await table(['rt r1 r2', 'r3 r4', 'r6 r7'], 'r5'); expect(await act(id, 0, { card: C('rt') })).toMatchObject({ turn: 2, dir: -1 }); expect((await act(id, 2, { card: C('r6') })).turn).toBe(1)
    id = await table(['rt r1 r2', 'r3 r4'], 'r5'); expect((await act(id, 0, { card: C('rt') })).turn).toBe(0)
  })
  it('lets draw cards be passed on until somebody has to take them', async () => {
    const id = await table(['r+2 r1 r2', 'y+2 y1 y2', 'w4 g3 g4', 'r9 r8 b+2'], 'r5')
    expect(await act(id, 0, { card: C('r+2') })).toMatchObject({ turn: 1, due: 2 }); expect(choices(await state(id, 1))).toEqual([C('y+2')])
    await act(id, 1, { card: C('y+2') }); expect(await act(id, 2, { card: C('w4'), colour: 0 })).toMatchObject({ turn: 3, due: 8 })
    expect(choices(await state(id, 3))).toEqual([]) // no draw two on a draw four
    const s = await act(id, 3, { draw: true }); expect(counts(s)).toEqual([2, 2, 2, 11]); expect(s).toMatchObject({ turn: 0, due: 0 }); await whole(id)
  })
  it('without passing on, the next one draws at once and misses the turn', async () => {
    const id = await table(['r+2 r1 r2', 'y+2 y1 y2', 'g3 g4'], 'r5', { stack: false }), s = await act(id, 0, { card: C('r+2') })
    expect(counts(s)).toEqual([2, 5, 2]); expect(s).toMatchObject({ turn: 2, due: 0 })
  })
  it('lets one play the card just drawn, or keep it', async () => {
    const id = await table(['g1 g2', 'b1 b2'], 'r5', { deck: 'r8 y9 y5' }); let s = await act(id, 0, { draw: true })
    expect(s).toMatchObject({ turn: 0, drawn: C('r8') }); expect((await state(id, 1)).drawn).toBeNull(); expect((await state(id, 1)).chose).toBe(true)
    await expect(act(id, 0, { draw: true })).rejects.toThrow('BAD_INPUT'); await expect(act(id, 0, { card: C('g1') })).rejects.toThrow('BAD_INPUT')
    expect((await act(id, 0, { pass: true })).turn).toBe(1); s = await act(id, 1, { draw: true }); expect(s).toMatchObject({ turn: 0, drawn: null })
  })
  it('can make people draw until something fits', async () => {
    const id = await table(['g1 g2', 'b1 b2'], 'r5', { deck: 'y8 y9 b4 y5', until: true }), s = await act(id, 0, { draw: true })
    expect(s).toMatchObject({ turn: 0, drawn: C('y5') }); expect(counts(s)).toEqual([6, 2]); expect(s.log.at(-1)).toMatchObject({ t: 'draw', count: 4 })
  })
  it('makes a new pile to draw from out of the played cards', async () => {
    const id = await table(['g1 g2', 'b1 b2'], 'r5'); await admin('update private.uno_rooms set pile = deck || pile, deck = $2 where id = $1', [id, '{}'])
    const s = await act(id, 0, { draw: true }); expect(s.top).toBe(C('r5')); expect(s.deck).toBe(108 - 6); await whole(id)
  })
})

describe('the last card', () => {
  const late = (id: string) => admin("update private.uno_rooms set naked_at = naked_at - interval '3 seconds' where id = $1", [id])
  it('has to be announced, or anybody may catch it before the next one plays', async () => {
    const id = await table(['r1 g2', 'r3 b4 b5', 'r6 r7'], 'r5'); expect(await act(id, 0, { card: C('r1') })).toMatchObject({ naked: 0 })
    expect(counts(await act(id, 2, { catch: true }))[0]).toBe(1) // a moment to say it
    await late(id); const s = await act(id, 2, { catch: true }); expect(counts(s)[0]).toBe(3); expect(s).toMatchObject({ naked: null, turn: 1 }); expect(tell(s.log.at(-1)!, (x) => (x === 2 ? 'Bạn' : `N${x}`))).toBe('N0 quên hô, bị bạn bắt và rút 2 lá')
  })
  it('is safe once said, with the card or right after', async () => {
    let id = await table(['r1 g2', 'r3 b4 b5'], 'r5'); expect(await act(id, 0, { card: C('r1'), last: true })).toMatchObject({ naked: null, seats: [{ called: true, count: 1 }, {}, null, null, null, null, null, null] })
    id = await table(['r1 g2', 'r3 b4 b5'], 'r5'); await act(id, 0, { card: C('r1') }); expect((await act(id, 0, { last: true })).naked).toBeNull(); await late(id); expect(counts(await act(id, 1, { catch: true }))[0]).toBe(1)
  })
  it('is safe too when the next one has played already', async () => { const id = await table(['r1 g2', 'r3 b4 b5'], 'r5'); await act(id, 0, { card: C('r1') }); expect((await act(id, 1, { card: C('r3') })).naked).toBeNull() })
  it('wins the points left in the other hands, after a last draw card has been taken', async () => {
    const id = await table(['r+2', 'r3 w', 'bs b9'], 'r5', { deck: 'g1 g4' }), s = await act(id, 0, { card: C('r+2') })
    expect(s).toMatchObject({ status: 'between', result: { seat: 0, won: 3 + 50 + 5 + 20 + 9, had: [0, 58, 29, 0, 0, 0, 0, 0] } }); expect(s.seats[0]).toMatchObject({ points: 87, wins: 1 }); expect(s.past).toEqual([{ hand: 1, name: 'Người 1', won: 87 }]); expect(s.result!.hands[1]!.reduce((n, c) => n + worth(c), 0)).toBe(58)
    expect((await call('uno_ready', id, T[0], 1)).status).toBe('between'); await call('uno_ready', id, T[1], 1); expect(await call('uno_ready', id, T[2], 1)).toMatchObject({ status: 'playing', hand: 2, turn: 1, result: null })
  })
})

describe('coming, going and being late', () => {
  const past = (id: string) => admin("update private.uno_rooms set turn_at = turn_at - interval '1 hour', next_at = next_at - interval '1 hour' where id = $1", [id]), tick = async (id: string, i: number) => { await past(id); return call('uno_tick', id, T[i], (await state(id)).step) }
  it('draws for whoever is out of time, and after two times does not wait for them again', async () => {
    const id = await table(['g1 g2', 'b1 b2'], 'r5', { deck: 'y1 y2 y3 y4 y6' }); expect((await call('uno_tick', id, T[1], (await state(id)).step)).turn).toBe(0)
    expect(counts(await tick(id, 1))).toEqual([3, 2]); await tick(id, 0); const s = await tick(id, 1); expect(s.seats[0]).toMatchObject({ away: true, count: 4 })
    expect((await call('uno_join', id, T[0], '')).seats[0]!.away).toBe(false)
  })
  it('puts the cards of whoever leaves back, and what they had to draw waits for the next', async () => {
    const id = await table(['r+2 r1', 'y1 y2', 'g3 g4'], 'r5'); await act(id, 0, { card: C('r+2'), last: true }); const s = await call('uno_leave', id, T[1])
    expect(s).toMatchObject({ turn: 2, due: 2, seat: null }); expect(s.seats[1]).toBeNull(); await whole(id)
    expect(await call('uno_leave', id, T[2])).toMatchObject({ status: 'between', result: { seat: 0 } })
  })
  it('lets a newcomer take over the cards of a machine, or wait on an empty chair', async () => {
    const id = await open(1); await call('uno_bot', id, T[0], 3, true); await call('uno_start', id, T[0])
    const s = await call('uno_join', id, T[1], 'Bình'); expect(s).toMatchObject({ seat: 3 }); expect(s.cards).toHaveLength(7); expect(s.seats[3]).toMatchObject({ name: 'Bình', bot: false, in: true })
    const w = await call('uno_join', id, T[2], 'Chi'); expect(w).toMatchObject({ seat: 1, cards: null }); expect(w.seats[1]).toMatchObject({ in: false, count: 0 })
  })
  it('takes new settings at once between hands, and during one for the next', async () => {
    const id = await open(2); expect(await call('host_set', id, T[0], { turn: 60, stack: false, until: true })).toMatchObject({ turnMs: 60000, stack: false, until: true, setup: null })
    await call('uno_start', id, T[0]); expect(await call('host_set', id, T[0], { turn: 15, stack: true, until: false })).toMatchObject({ turnMs: 60000, stack: false, setup: { turn_ms: 15000 } })
    await expect(call('host_set', id, T[0], { turn: 1, stack: true, until: false })).rejects.toThrow('BAD_INPUT'); expect((await call('say', id, T[1], 3)).says).toHaveLength(1)
  })
  it('lets machines play whole hands without losing a card', async () => {
    for (const [stack, until, n] of [[true, false, 7], [false, true, 3], [true, true, 1]] as const) {
      const id = await open(1, stack, until); for (let i = 1; i <= n; i++) await call('uno_bot', id, T[0], i, true)
      await call('uno_start', id, T[0]); let k = 0, s = await state(id, 0)
      for (; s.status === 'playing' && k < 900; k++) { const go = choices(s)[0]; s = s.turn !== 0 ? await tick(id, 0) : go !== undefined ? await act(id, 0, { card: go, colour: 1, last: true }) : await act(id, 0, { draw: true }); if (k % 10 === 0) await whole(id) }
      expect(s.status).toBe('between'); expect(s.result!.won).toBeGreaterThan(0); await whole(id); await call('uno_leave', id, T[0])
    }
  }, 60_000)
})

describe('the page', () => {
  it('knows on the page what the server knows', async () => {
    for (const top of ['r5', 'y+2', 'gs', 'bt']) for (const due of [0, 2]) for (const stack of [true, false]) {
      const id = await table(['r1 r+2 r5 y5 yt gs g+2 b9 w w4', 'r2 r3'], top, { stack }); await admin('update private.uno_rooms set due = $2 where id = $1', [id, due]); const s = await state(id, 0)
      const [r] = await admin<{ ok: number[] }>('select array(select c from unnest(private.uno_hand(r, 1)) c where private.uno_can(r, c)) as ok from private.uno_rooms r where id = $1', [id]); expect(s.cards!.filter((c) => fits(s, c))).toEqual(r!.ok)
    }
  })
})
