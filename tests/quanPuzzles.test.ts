import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain script without types
import { onlyWin } from '../scripts/quan/solve.mjs'
import { type PuzzleIndex, type PuzzleRow, PuzzleSession, decodePuzzle } from '../src/lib/puzzles'
import { replayQuan } from '../src/lib/quan'
import { quanRules } from '../src/lib/rules'
import { QUAN_THEMES } from '../src/lib/text'

const read = <T,>(n: string) => JSON.parse(readFileSync(`public/puzzles-quan/${n}.json`, 'utf8')) as T
const index = read<PuzzleIndex>('index')
const all = Object.keys(index.buckets).flatMap((b) => read<PuzzleRow[]>(b).map((r) => decodePuzzle(r, index.themes)))

describe('Ô ăn quan puzzle library', () => {
  it('matches its index, has no gaps between ratings and a daily puzzle for a whole year', () => {
    expect(all).toHaveLength(index.total)
    const daily = read<PuzzleRow[]>('daily')
    expect(daily).toHaveLength(index.daily); expect(daily.length).toBeGreaterThanOrEqual(365)
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length)
    for (let r = 600; r <= 2100; r += 100) expect(index.buckets[r], `band ${r}`).toBeGreaterThanOrEqual(10)
  })
  it('has enough for every theme on the menu', () => {
    expect(index.themes).toEqual(QUAN_THEMES.map((t) => t.id))
    for (const t of QUAN_THEMES) expect(all.filter((p) => p.themes.includes(t.id)).length, t.name).toBeGreaterThanOrEqual(20)
  })
  it('can be solved, and is won when played to the end', () => {
    for (const p of all) {
      const s = new PuzzleSession(p, quanRules)
      s.start()
      expect(s.position().turn(), p.id).toBe(s.side)
      let r = s.tryMove(s.expected!)
      while (r === 'continue') { s.reply(); r = s.tryMove(s.expected!) }
      expect(r, p.id).toBe('solved')
      expect(quanRules.outcomeOf(s.position(99))?.result, p.id).toBe(s.side === 'w' ? '1-0' : '0-1')
    }
  }, 30_000)
  // In parts, because the proofs together take about a minute.
  it.each([0, 1, 2, 3])('has one winning move at every turn, proven again for a sample, part %i', (part) => {
    for (const p of all.filter((_, i) => i % 160 === part * 40)) for (let i = 1; i < p.moves.length; i += 2) {
      const fen = replayQuan(p.moves.slice(0, i), p.fen).fen()
      expect(onlyWin(fen, 2_000_000), p.id).toBe(p.moves[i])
    }
  }, 60_000)
})
