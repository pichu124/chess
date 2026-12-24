import { describe, expect, it } from 'vitest'
import { analyseGame } from '../src/lib/analysis'
import type { SearchOptions } from '../src/lib/engine'
import { harvest, rivalOf, worthScanning } from '../src/lib/own'
import { PuzzleSession } from '../src/lib/puzzles'
import { type Rules, caroRules, chessRules } from '../src/lib/rules'
import { thinkCaro } from '../src/lib/caroSearch'
import { type GameRecord, createStore } from '../src/lib/store'

const record = (moves: string[], me: 'w' | 'b' = 'w'): GameRecord => ({ id: 'g', at: '2026-12-01', kind: 'friend', moves, white: 'An', black: 'Bình', me, result: '0-1', reason: 'resign', rated: false })
const caro = { search: async ({ moves, fen }: { moves: readonly string[]; fen?: string }, { multipv }: SearchOptions) => { const t = thinkCaro(moves, { nodes: 4000, depth: 8, top: multipv ?? 1 }, fen); return { best: t.best, lines: t.lines } } }
const scan = async (g: GameRecord, rules: Rules, engine: typeof caro) => harvest(g, await analyseGame(g.moves, engine, { book: {}, rules }), engine, rules)

describe('exercises from one\'s own games', () => {
  // X lets O keep an open three: the last quiet move of X loses.
  const lost = ['h8', 'h9', 'a1', 'i9', 'a3', 'j9', 'o15', 'k9', 'o13', 'l9']
  it('finds where the person went wrong, with every good answer', async () => {
    const list = await scan(record(lost), caroRules, caro)
    expect(list.length).toBeGreaterThan(0)
    const p = list.at(-1)!
    expect(p).toMatchObject({ id: 'own-g-6', played: 'o15', game: 'g' })
    for (const m of [p.moves[1]!, ...(p.also ?? [])]) {
      const s = new PuzzleSession(p, caroRules)
      s.start()
      expect(s.side).toBe('w')
      expect(s.position().history().at(-1)).toBe('j9')
      expect(s.tryMove(m), m).toBe('solved')
    }
    const s = new PuzzleSession(p, caroRules); s.start()
    expect(s.tryMove('o15')).toBe('wrong')
  })
  it('leaves the other side\'s slips alone', async () => {
    expect((await scan(record(lost, 'b'), caroRules, caro)).filter((p) => p.played === 'o15')).toEqual([])
  })
  it('skips a slip that a longer look forgives, and one with more good answers than can be listed', async () => {
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6', 'd2d3', 'f8c5', 'c2c3', 'd7d6']
    const report = { moves: moves.map((uci, i) => ({ uci, san: uci, color: i % 2 ? 'b' as const : 'w' as const, quality: i === 6 ? 'blunder' as const : 'best' as const, accuracy: 0, best: '', bestSan: '', evalAfter: { cp: 0, mate: null }, winWhite: i === 6 ? 20 : 50 })), accuracy: { w: 1, b: 1 }, opening: null }
    const line = (pv: string, cp: number) => ({ depth: 1, multipv: 1, cp, mate: null, pv: [pv] })
    const says = (...lines: ReturnType<typeof line>[]) => ({ search: async () => ({ best: lines[0]!.pv[0]!, lines }) })
    const run = (e: ReturnType<typeof says>) => harvest(record(moves), report, e, chessRules)
    expect(await run(says(line('e1g1', 30), line('d2d3', 20), line('b1c3', -300)))).toEqual([])
    expect(await run(says(...['e1g1', 'b1c3', 'd2d4', 'c2c3', 'f3g5'].map((m) => line(m, 30))))).toEqual([])
    expect(await run(says(line('f3g5', 200), line('e1g1', 190), line('b1c3', 0)))).toMatchObject([{ moves: ['g8f6', 'f3g5'], also: ['e1g1'] }])
  })
  it('knows the rival and which games are too short', () => {
    expect(rivalOf(record([], 'b'))).toBe('An')
    expect(worthScanning(record(['e2e4']))).toBe(false)
  })
})

describe('the pile of own exercises', () => {
  const p = (id: string) => ({ id, fen: '', moves: ['a', 'b'], rating: 0, themes: [], game: 'g', played: 'x' })
  it('takes each game once, puts missed ones at the back and solved ones away', () => {
    const s = createStore(null)
    s.addOwn('g', [p('1'), p('2')]); s.addOwn('g', [p('1')])
    expect(s.get().own.map((x) => x.id)).toEqual(['1', '2'])
    s.settleOwn('1', false)
    expect(s.get().own.map((x) => x.id)).toEqual(['2', '1'])
    s.settleOwn('2', true)
    expect(s.get().own.map((x) => x.id)).toEqual(['1'])
    s.settleOwn('gone', false)
    expect(s.get().own).toHaveLength(1)
  })
})
