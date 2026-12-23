import { beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEY, XQ_STORAGE_KEY, createStore, mergeDays, dayKey, streak, type GameRecord } from '../src/lib/store'

class FakeStorage {
  data = new Map<string, string>()
  getItem = (k: string) => this.data.get(k) ?? null
  setItem = (k: string, v: string) => void this.data.set(k, v)
}
const game = (id: string): GameRecord => ({
  id, at: '2026-12-23T10:00:00.000Z', kind: 'bot', moves: ['e2e4'], white: 'Bạn', black: 'Máy 1500',
  me: 'w', level: 1500, result: '1-0', reason: 'resign', rated: true,
})

describe('store', () => {
  let storage: FakeStorage
  beforeEach(() => { storage = new FakeStorage() })

  it('starts fresh and persists changes', () => {
    const s = createStore(storage)
    s.recordPuzzle({ id: 'x', rating: 1200, solved: true, rated: true }, new Date('2026-12-23T10:00:00'))
    expect(s.get().puzzleRating).toBeGreaterThan(1200)
    expect(createStore(storage).get().puzzleRating).toBe(s.get().puzzleRating)
    expect(createStore(storage).get().days).toEqual({ '2026-12-23': 1 })
  })
  it.each(['{oops', 'null', '42', '{"games":"nope","puzzleRating":"abc"}'])('opens with corrupt data %s', (raw) => {
    storage.setItem(STORAGE_KEY, raw)
    const s = createStore(storage).get()
    expect(s.puzzleRating).toBe(1200)
    expect(s.games).toEqual([])
  })
  it('keeps working when storage is full, dropping the oldest games', () => {
    const s = createStore(storage)
    storage.setItem = vi.fn(() => { throw new Error('QuotaExceededError') })
    expect(() => s.recordGame(game('a'))).not.toThrow()
    expect(s.get().games).toHaveLength(1)
  })
  it('keeps the newest 300 games', () => {
    const s = createStore(storage)
    for (let i = 0; i < 305; i++) s.recordGame(game(`g${i}`))
    expect(s.get().games).toHaveLength(300)
    expect(s.get().games[0]!.id).toBe('g304')
  })
  it('does not record the same game twice', () => {
    const s = createStore(storage)
    s.recordGame(game('same')); s.recordGame(game('same'))
    expect(s.get().games).toHaveLength(1)
  })
  it('moves the game rating only for rated games', () => {
    const s = createStore(storage)
    s.recordGame({ ...game('casual'), rated: false })
    expect(s.get().gameRating).toBe(1200)
    s.recordGame(game('rated'))
    expect(s.get().gameRating).toBeGreaterThan(1200)
  })
  it('queues missed puzzles and releases them once solved', () => {
    const s = createStore(storage)
    const p = { id: 'p1', fen: 'f', moves: ['a', 'b'], rating: 1400, themes: [] }
    s.addMistake(p); s.addMistake(p)
    expect(s.get().mistakes).toHaveLength(1)
    s.clearMistake('p1')
    expect(s.get().mistakes).toHaveLength(0)
  })
})

describe('streak', () => {
  const at = (d: string) => new Date(`${d}T09:00:00`)
  it('counts back from today', () => {
    expect(streak({ '2026-12-21': 1, '2026-12-22': 2, '2026-12-23': 1 }, at('2026-12-23'))).toBe(3)
  })
  it('stays alive until today ends', () => {
    expect(streak({ '2026-12-21': 1, '2026-12-22': 2 }, at('2026-12-23'))).toBe(2)
  })
  it('breaks on a gap, and crosses months', () => {
    expect(streak({ '2026-12-20': 1 }, at('2026-12-23'))).toBe(0)
    expect(streak({ '2026-11-30': 1, '2026-12-01': 1 }, at('2026-12-01'))).toBe(2)
  })
  it('uses the local day', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
  })
})

describe('two games', () => {
  const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } }
  it('keeps ratings, history and mistakes apart', () => {
    const disk = memory()
    const chess = createStore(disk), xq = createStore(disk, XQ_STORAGE_KEY)
    xq.recordPuzzle({ id: 'x1', rating: 1200, solved: true, rated: true })
    xq.addMistake({ id: 'x2', fen: '', moves: [], rating: 1000, themes: [] })
    expect(chess.get().puzzleRating).toBe(1200)
    expect(createStore(disk).get().mistakes).toEqual([])
    expect(createStore(disk, XQ_STORAGE_KEY).get()).toMatchObject({ puzzleRating: 1220, puzzleCount: 1 })
  })
  it('counts a day once for the streak, whichever game was practised', () => {
    expect(mergeDays({ '2026-12-22': 2 }, { '2026-12-22': 1, '2026-12-23': 4 })).toEqual({ '2026-12-22': 3, '2026-12-23': 4 })
  })
})
