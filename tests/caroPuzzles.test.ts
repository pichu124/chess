import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain script without types
import { Solver } from '../scripts/caro/solve.mjs'
import { ALL, cellName, replayCaro } from '../src/lib/caro'
import { type Puzzle, type PuzzleIndex, type PuzzleRow, PuzzleSession, decodePuzzle } from '../src/lib/puzzles'
import { caroRules } from '../src/lib/rules'
import { CARO_THEMES } from '../src/lib/text'

const read = <T,>(n: string) => JSON.parse(readFileSync(`public/puzzles-caro/${n}.json`, 'utf8')) as T
const index = read<PuzzleIndex>('index')
const all = Object.keys(index.buckets).flatMap((b) => read<PuzzleRow[]>(b).map((r) => decodePuzzle(r, index.themes)))
const rescue = (p: Puzzle) => p.themes.includes('rescue')

describe('caro puzzle library', () => {
  it('matches its index, has no gaps between ratings and a daily puzzle for a whole year', () => {
    expect(all).toHaveLength(index.total)
    const daily = read<PuzzleRow[]>('daily')
    expect(daily).toHaveLength(index.daily)
    expect(daily.length).toBeGreaterThanOrEqual(365)
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length)
    for (let r = 600; r <= 2100; r += 100) expect(index.buckets[r], `band ${r}`).toBeGreaterThanOrEqual(10)
  })
  it('has enough for every theme on the menu', () => {
    expect(index.themes).toEqual(CARO_THEMES.map((t) => t.id))
    for (const t of CARO_THEMES) expect(all.filter((p) => p.themes.includes(t.id)).length, t.name).toBeGreaterThanOrEqual(20)
  })
  it('can be solved to the end, and each win is five in a row when played on', () => {
    for (const p of all) {
      const s = new PuzzleSession(p, caroRules)
      s.start()
      expect(s.position().turn(), p.id).toBe(s.side)
      let r = s.tryMove(s.expected!)
      while (r === 'continue') { s.reply(); r = s.tryMove(s.expected!) }
      expect(r, p.id).toBe('solved')
      if (!rescue(p)) expect(caroRules.outcomeOf(s.position(99)), p.id).toEqual({ result: s.side === 'w' ? '1-0' : '0-1', reason: 'five' })
    }
  }, 30_000)
  it('has one quickest win, proven again for a sample', () => {
    for (const p of all.filter((p, i) => !rescue(p) && i % 25 === 0)) for (let i = 1; i < p.moves.length; i += 2) {
      const fen = replayCaro(p.moves.slice(0, i), p.fen).fen(), n = new Solver(fen).within(6)
      expect(n, p.id).toBeGreaterThan(1)
      expect(new Solver(fen).winners(n), p.id).toEqual([p.moves[i]])
    }
  }, 60_000)
  it('has one way to hold on in a rescue: all others lose', () => {
    for (const p of all.filter(rescue).filter((_, i) => i % 6 === 0)) {
      const pos = replayCaro(p.moves.slice(0, 1), p.fen), fen = pos.fen()
      for (const m of ALL.filter((c) => pos.grid.at[c] === 0).map(cellName)) {
        const lost = new Solver(replayCaro([m], fen).fen()).within(5) > 0
        expect(lost, `${p.id} ${m}`).toBe(m !== p.moves[1])
      }
    }
  }, 60_000)
})
