import { describe, expect, it } from 'vitest'
import { PuzzleSession, dailyIndex, decodePuzzle, pickPuzzle, type Puzzle } from '../src/lib/puzzles'

const p = (over: Partial<Puzzle> = {}): Puzzle => ({
  id: '00008', fen: 'r6k/pp2r2p/4Rp1Q/3p4/8/1N1P2R1/PqP2bPP/7K b - - 0 24',
  moves: ['f2g3', 'e6e7', 'b2b1', 'b3c1', 'b1c1', 'h6c1'], rating: 1811, themes: ['hangingPiece'], ...over,
})

describe('PuzzleSession', () => {
  it('plays the opponent first, then asks for the solution', () => {
    const s = new PuzzleSession(p())
    expect(s.side).toBe('w')
    expect(s.moves).toEqual([])
    s.start()
    expect(s.moves).toEqual(['f2g3'])
    expect(s.expected).toBe('e6e7')
  })
  it('replies until solved', () => {
    const s = new PuzzleSession(p()); s.start()
    expect(s.tryMove('e6e7')).toBe('continue')
    s.reply()
    expect(s.tryMove('b3c1')).toBe('continue')
    s.reply()
    expect(s.tryMove('h6c1')).toBe('solved')
    expect(s.failed).toBe(false)
  })
  it('marks failure once and leaves the position untouched', () => {
    const s = new PuzzleSession(p()); s.start()
    expect(s.tryMove('h6f6')).toBe('wrong')
    expect(s.moves).toEqual(['f2g3'])
    expect(s.failed).toBe(true)
  })
  it('accepts any checkmate', () => {
    // Two different mates in one: Ra8 and Rb8 are both back-rank mates.
    const mate = p({ fen: '7k/6pp/8/8/8/8/6P1/RR5K b - - 0 1', moves: ['h7h6', 'a1a8'] })
    const s = new PuzzleSession(mate); s.start()
    // h6 gives luft at h7, so use a position without it
    expect(s.tryMove('b1b8')).toBe('wrong')
    const real = new PuzzleSession(p({ fen: '6k1/p4ppp/8/8/8/8/6P1/RR5K b - - 0 1', moves: ['a7a6', 'b1b8'] })); real.start()
    expect(real.tryMove('b1b8')).toBe('solved')
    const alt = new PuzzleSession(p({ fen: '6k1/5ppp/p7/8/8/8/6P1/1RR4K b - - 0 1', moves: ['a6a5', 'b1b8'] })); alt.start()
    expect(alt.tryMove('c1c8')).toBe('solved')
  })
  it('distinguishes promotion pieces', () => {
    const promo = p({ fen: '8/P6k/8/8/8/8/8/K7 b - - 0 1', moves: ['h7g7', 'a7a8q'] })
    const s = new PuzzleSession(promo); s.start()
    expect(s.tryMove('a7a8r')).toBe('wrong')
    expect(s.tryMove('a7a8q')).toBe('solved')
  })
})

describe('choosing puzzles', () => {
  const pool = Array.from({ length: 200 }, (_, i) => p({ id: `p${i}`, rating: 1000 + i * 5, themes: i % 10 ? ['pin'] : ['fork'] }))
  it('stays close to the target rating', () => {
    for (let i = 0; i < 30; i++) expect(Math.abs(pickPuzzle(pool, 1500, [])!.rating - 1500)).toBeLessThanOrEqual(100)
  })
  it('skips seen puzzles', () => {
    const near = pool.filter((x) => Math.abs(x.rating - 1500) <= 100).map((x) => x.id)
    const keep = near.pop()!
    expect(near).not.toContain(pickPuzzle(pool, 1500, near)!.id)
    expect(keep).toBeTruthy()
  })
  it('filters on theme and widens when rare', () => {
    expect(pickPuzzle(pool, 1503, [], 'fork')!.themes).toContain('fork')
    expect(pickPuzzle(pool, 9999, [], 'fork')).not.toBeNull()
    expect(pickPuzzle(pool, 1500, [], 'none')).toBeNull()
  })
  it('repeats rather than running dry', () => {
    expect(pickPuzzle(pool, 1500, pool.map((x) => x.id))).not.toBeNull()
  })
  it('gives everyone the same daily puzzle, changing by day', () => {
    expect(dailyIndex('2026-12-23', 400)).toBe(dailyIndex('2026-12-23', 400))
    const days = new Set(Array.from({ length: 28 }, (_, i) => dailyIndex(`2026-12-${String(i + 1).padStart(2, '0')}`, 400)))
    expect(days.size).toBeGreaterThan(25)
  })
  it('decodes compact rows', () => {
    expect(decodePuzzle(['a1', 'FEN', 'e2e4 e7e5', 1500, [0, 2]], ['fork', 'pin', 'mateIn1'])).toEqual({
      id: 'a1', fen: 'FEN', moves: ['e2e4', 'e7e5'], rating: 1500, themes: ['fork', 'mateIn1'],
    })
  })
})
