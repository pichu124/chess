import { describe, expect, it } from 'vitest'
import { analyseGame, classify, gameAccuracy, moveAccuracy, winPercent, type Searcher } from '../src/lib/analysis'
import { findOpening, type OpeningBook } from '../src/lib/openings'
import { replay } from '../src/lib/game'

describe('win chances', () => {
  it('is even at zero and symmetric', () => {
    expect(winPercent({ cp: 0, mate: null })).toBe(50)
    expect(winPercent({ cp: 300, mate: null }) + winPercent({ cp: -300, mate: null })).toBeCloseTo(100)
  })
  it('treats mate as decided', () => {
    expect(winPercent({ cp: null, mate: 3 })).toBeGreaterThan(97)
    expect(winPercent({ cp: null, mate: -3 })).toBeLessThan(3)
  })
  it('scores accuracy from the loss', () => {
    expect(moveAccuracy(60, 60)).toBeGreaterThan(99)
    expect(moveAccuracy(60, 65)).toBe(100)
    expect(moveAccuracy(80, 20)).toBeLessThan(10)
  })
  it('averages accuracy, null without moves', () => {
    expect(gameAccuracy([])).toBeNull()
    expect(gameAccuracy([100, 50])).toBeLessThan(76)
  })
})

describe('classify', () => {
  const base = { before: 55, after: 55, second: 50 as number | null, isBest: true, inBook: false, onlyMove: false, sacrifice: false, obvious: false }
  it('names each quality', () => {
    expect(classify({ ...base, inBook: true })).toBe('book')
    expect(classify(base)).toBe('best')
    expect(classify({ ...base, second: 30 })).toBe('great')
    expect(classify({ ...base, sacrifice: true })).toBe('brilliant')
    expect(classify({ ...base, isBest: false, after: 54 })).toBe('excellent')
    expect(classify({ ...base, isBest: false, after: 51 })).toBe('good')
    expect(classify({ ...base, isBest: false, after: 47 })).toBe('inaccuracy')
    expect(classify({ ...base, isBest: false, after: 41 })).toBe('mistake')
    expect(classify({ ...base, isBest: false, after: 20 })).toBe('blunder')
  })
  it('does not call a plain recapture great', () => {
    expect(classify({ ...base, second: 20, obvious: true })).toBe('best')
  })
  it('spots recaptures in a real game', async () => {
    // 1.e4 d5 2.exd5 Qxd5: the only good move, but anyone would find it.
    const moves = ['e2e4', 'd7d5', 'e4d5', 'd8d5']
    const engine: Searcher = { search: async (pos) => {
      const best = moves[pos.moves.length] ?? 'b1c3'
      return { best, lines: [{ depth: 9, multipv: 1, cp: 0, mate: null, pv: [best] }, { depth: 9, multipv: 2, cp: -300, mate: null, pv: ['a2a3'] }] }
    } }
    const r = await analyseGame(moves, engine, { book: {} })
    expect(r.moves[3]!.quality).toBe('best')
  })
  it('never praises a forced move', () => {
    expect(classify({ ...base, second: null, onlyMove: true })).toBe('forced')
  })
})

describe('analyseGame', () => {
  // Fool's mate: 1.f3 e5 2.g4?? Qh4#
  const moves = ['f2f3', 'e7e5', 'g2g4', 'd8h4']
  const scripted: Record<number, [number | null, number | null, string]> = {
    0: [20, null, 'e2e4'], 1: [60, null, 'e7e5'], 2: [-70, null, 'd2d4'], 3: [null, 1, 'd8h4'],
  }
  const engine: Searcher = {
    search: async (pos) => {
      const [cp, mate, best] = scripted[pos.moves.length]!
      return { best, lines: [{ depth: 10, multipv: 1, cp, mate, pv: [best] }] }
    },
  }
  it('finds the blunder and the mate, without searching finished positions', async () => {
    const seen: number[] = []
    const r = await analyseGame(moves, engine, { book: {}, onProgress: (n) => seen.push(n) })
    expect(r.moves).toHaveLength(4)
    expect(r.moves[2]!.quality).toBe('blunder')
    expect(r.moves[2]!.best).toBe('d2d4')
    expect(r.moves[3]!.quality).toBe('best')
    expect(r.moves[3]!.evalAfter).toEqual({ cp: null, mate: 0 })
    expect(r.moves[3]!.winWhite).toBe(0)
    expect(r.accuracy.b!).toBeGreaterThan(r.accuracy.w!)
    expect(seen.at(-1)).toBe(1)
  })
  it('scores a stalemate as level', async () => {
    const r = await analyseGame(['f6f7'], { search: async () => ({ best: 'f6g7', lines: [{ depth: 1, multipv: 1, cp: null, mate: 1, pv: ['f6g7'] }] }) },
      { book: {}, fen: '7k/8/5QK1/8/8/8/8/8 w - - 0 1' })
    expect(r.moves[0]!.winWhite).toBe(50)
    expect(r.moves[0]!.quality).toBe('blunder')
  })
})

describe('openings', () => {
  const key = (m: string[]) => replay(m).fen().split(' ').slice(0, 3).join(' ')
  const book: OpeningBook = { [key(['e2e4'])]: ['B00', "King's Pawn"], [key(['e2e4', 'c7c5'])]: ['B20', 'Sicilian Defense'] }
  it('returns the deepest named position', () => {
    expect(findOpening(['e2e4', 'c7c5', 'a2a3'], book)).toEqual({ eco: 'B20', name: 'Sicilian Defense', ply: 2 })
    expect(findOpening(['a2a3'], book)).toBeNull()
  })
})
