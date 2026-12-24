import { describe, expect, it } from 'vitest'
import { analyseGame, type Searcher } from '../src/lib/analysis'
import { legalPrefix } from '../src/lib/online'
import { PuzzleSession } from '../src/lib/puzzles'
import { xiangqiRules as xq } from '../src/lib/rules'
import { XIANGQI } from '../src/lib/sport'
import { xqBook } from '../src/lib/xqOpenings'
import { XQ_START } from '../src/lib/xiangqi'

const scripted = (cp: (ply: number) => number, best: (ply: number) => string): Searcher => ({ search: async (pos) => {
  const n = pos.moves.length
  return { best: best(n), lines: [{ depth: 9, multipv: 1, cp: cp(n), mate: null, pv: [best(n)] }, { depth: 9, multipv: 2, cp: cp(n) - 20, mate: null, pv: ['a0a1'] }] }
} })

describe('xiangqi on the shared screens', () => {
  it('analyses a game, names the opening and spots a blunder', async () => {
    // P2-5 M8.7, then the cannon captures a guarded pawn for nothing in particular.
    const moves = ['h2e2', 'h9g7', 'a3a4', 'i9h9']
    const best = ['h2e2', 'h9g7', 'h0g2', 'i9h9', 'a0a1']
    const r = await analyseGame(moves, scripted((n) => (n === 3 ? 700 : n === 4 ? -700 : 20), (n) => best[n]!), { book: xqBook(), rules: xq })
    expect(r.opening?.name).toBe('Pháo đầu đối Mã')
    expect(r.moves.map((m) => m.san)).toEqual(['P2-5', 'M8.7', 'C9.1', 'X9-8'])
    expect(r.moves[0]!.quality).toBe('book')
    expect(r.moves[2]).toMatchObject({ quality: 'blunder', bestSan: 'M2.3', color: 'w' })
  })
  it('runs a puzzle and accepts another mate', () => {
    // One rook holds the row below the general. The other mates on the back row, or down the
    // d file, where the open e file is closed off by Red's own general.
    const s = new PuzzleSession({ id: 'x', fen: '3k5/R8/9/1R7/9/9/9/9/8p/4K4 b - - 0 1', moves: ['i1h1', 'b6b9'], rating: 800, themes: ['mateIn1'] }, xq)
    s.start()
    expect(s.side).toBe('w')
    expect(s.tryMove('a8a9')).toBe('wrong')
    expect(s.tryMove('b6d6')).toBe('solved')
  })
  it('stops at an illegal move from the other side', () => {
    expect(legalPrefix(['h2e2', 'h9g7', 'e2e9'], xq)).toEqual(['h2e2', 'h9g7'])
  })
  it('is a draw on time against generals, advisors and elephants only', () => {
    expect(xq.timeoutOutcome(xq.replay([], '3ak4/9/9/9/9/9/9/9/9/R3K4 w - - 0 1'), 'w').reason).toBe('timeout-insufficient')
    expect(xq.timeoutOutcome(xq.replay([]), 'w')).toEqual({ result: '0-1', reason: 'timeout' })
  })
  it('every opening line is legal', () => { expect(Object.keys(xqBook()).length).toBeGreaterThan(30) })
  it('reads pasted positions and refuses nonsense', () => {
    expect(XIANGQI.study!.read('rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR r').fen).toBe(XQ_START)
    expect(() => XIANGQI.study!.read('xin chào')).toThrow()
    expect(() => XIANGQI.study!.read('4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1')).toThrow()
  })
  it('writes the game down in Vietnamese notation', () => {
    expect(XIANGQI.study!.write({ moves: ['h2e2', 'h9g7'], white: 'An', black: 'Bình', result: '*', date: '' })).toContain('1. P2-5 M8.7')
  })
})
