import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { type PuzzleIndex, type PuzzleRow, PuzzleSession, decodePuzzle } from '../src/lib/puzzles'
import { xiangqiRules } from '../src/lib/rules'
import { THEMES, XQ_THEMES } from '../src/lib/text'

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

describe('xiangqi puzzle library', () => {
  const xq = <T,>(n: string) => JSON.parse(readFileSync(`public/puzzles-xq/${n}.json`, 'utf8')) as T
  const idx = xq<PuzzleIndex>('index')
  const list = Object.keys(idx.buckets).flatMap((b) => xq<PuzzleRow[]>(b).map((r) => decodePuzzle(r, idx.themes)))
  const days = xq<PuzzleRow[]>('daily').map((r) => decodePuzzle(r, idx.themes))
  it('matches its index and has no gaps between ratings', () => {
    expect(list).toHaveLength(idx.total)
    expect(days).toHaveLength(idx.daily)
    expect(new Set(list.map((p) => p.id)).size).toBe(list.length)
    for (let r = 500; r <= 2600; r += 100) expect(idx.buckets[r], `band ${r}`).toBeGreaterThan(80)
  })
  it('has enough for every theme on the menu', () => {
    for (const t of XQ_THEMES) expect(list.filter((p) => p.themes.includes(t.id)).length, t.name).toBeGreaterThan(90)
  })
  it('can be solved by playing the stored solution, and mates are mates', () => {
    for (const p of [...days, ...list.filter((_, i) => i % 12 === 0)]) {
      const s = new PuzzleSession(p, xiangqiRules)
      s.start()
      let r = s.tryMove(s.expected!)
      while (r === 'continue') { s.reply(); r = s.tryMove(s.expected!) }
      expect(r, p.id).toBe('solved')
      const end = xiangqiRules.replay(p.moves, p.fen)
      expect(end.isGameOver(), p.id).toBe(p.themes.some((t) => t.startsWith('mateIn')) || !p.themes.includes('winPiece'))
    }
  }, 20_000)
})
