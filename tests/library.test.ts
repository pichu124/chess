import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type PuzzleIndex, type PuzzleRow, PuzzleSession, decodePuzzle } from '../src/lib/puzzles'
import { THEMES } from '../src/lib/text'

const read = <T,>(n: string) => JSON.parse(readFileSync(`public/puzzles/${n}.json`, 'utf8')) as T
const index = read<PuzzleIndex>('index')
const all = Object.keys(index.buckets).flatMap((b) => read<PuzzleRow[]>(b).map((r) => decodePuzzle(r, index.themes)))
const daily = read<PuzzleRow[]>('daily').map((r) => decodePuzzle(r, index.themes))

describe('puzzle library', () => {
  it('matches its index and covers beginner to master ratings', () => {
    expect(all).toHaveLength(index.total)
    expect(daily).toHaveLength(index.daily)
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length)
    for (let r = 600; r <= 2700; r += 100) expect(index.buckets[r], `band ${r}`).toBeGreaterThan(500)
  })
  it('has plenty for every theme on the menu', () => {
    for (const t of THEMES) expect(all.filter((p) => p.themes.includes(t.id)).length, t.name).toBeGreaterThan(200)
  })
  it('can be solved by playing the stored solution', () => {
    for (const p of [...daily, ...all.filter((_, i) => i % 60 === 0)]) {
      const s = new PuzzleSession(p)
      s.start()
      let r = s.tryMove(s.expected!)
      while (r === 'continue') { s.reply(); r = s.tryMove(s.expected!) }
      expect(r, p.id).toBe('solved')
    }
  }, 20_000)
})
