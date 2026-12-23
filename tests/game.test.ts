import { describe, expect, it } from 'vitest'
import { destsOf, isPlayableFen, isPromotion, outcomeOf, replay, toPgn, toSan, uciOf } from '../src/lib/game'

describe('game rules', () => {
  it('detects checkmate and the winner', () => {
    expect(outcomeOf(replay(['f2f3', 'e7e5', 'g2g4', 'd8h4']))).toEqual({ result: '0-1', reason: 'checkmate' })
  })
  it('detects stalemate', () => {
    expect(outcomeOf(replay([], '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))).toEqual({ result: '1/2-1/2', reason: 'stalemate' })
  })
  it('detects threefold repetition', () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8']
    expect(outcomeOf(replay([...shuffle, ...shuffle]))).toEqual({ result: '1/2-1/2', reason: 'threefold' })
  })
  it('detects insufficient material', () => {
    expect(outcomeOf(replay([], '8/8/4k3/8/8/3KB3/8/8 w - - 0 1'))?.reason).toBe('insufficient')
  })
  it('is undecided at the start', () => {
    expect(outcomeOf(replay([]))).toBeNull()
  })
  it('lists destinations, with castling as king moves', () => {
    const c = replay(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'])
    expect(destsOf(c).get('e1')).toContain('g1')
  })
  it('knows when a move needs a promotion piece', () => {
    const c = replay([], '8/P6k/8/8/8/8/8/K7 w - - 0 1')
    expect(isPromotion(c, 'a7', 'a8')).toBe(true)
    expect(isPromotion(c, 'a1', 'b1')).toBe(false)
    expect(isPromotion(c, 'a7', 'b8')).toBe(false)
  })
  it('supports underpromotion', () => {
    const c = replay(['a7a8n'], '8/P6k/8/8/8/8/8/K7 w - - 0 1')
    expect(c.get('a8')).toEqual({ type: 'n', color: 'w' })
    expect(uciOf(c.history({ verbose: true })[0]!)).toBe('a7a8n')
  })
  it('throws on an illegal move', () => {
    expect(() => replay(['e2e5'])).toThrow()
  })
  it('converts to SAN and PGN', () => {
    expect(toSan(['e2e4', 'e7e5', 'g1f3'])).toEqual(['e4', 'e5', 'Nf3'])
    const pgn = toPgn({ moves: ['e2e4', 'e7e5'], white: 'Bạn', black: 'Máy 1500', result: '1-0', date: '2026-12-23' })
    expect(pgn).toContain('[White "Bạn"]')
    expect(pgn).toContain('[Date "2026.12.23"]')
    expect(pgn).toMatch(/1\. e4 e5 1-0/)
  })
  it('rejects positions where a king could be captured', () => {
    expect(isPlayableFen('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1')).toBe(false)
    expect(isPlayableFen('4k3/8/8/8/8/8/4R3/4K3 b - - 0 1')).toBe(true)
    expect(isPlayableFen('nonsense')).toBe(false)
  })
})
