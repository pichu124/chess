import { describe, expect, it } from 'vitest'
import { XQ_START, Xiangqi, replayXq } from '../src/lib/xiangqi'

const perft = (fen: string, depth: number, moves: string[] = []): number => {
  const legal = replayXq(moves, fen).moves()
  return depth === 1 ? legal.length : legal.reduce((n, m) => n + perft(fen, depth - 1, [...moves, m]), 0)
}
const dests = (fen: string, sq: string) => new Xiangqi(fen).moves().filter((m) => m.startsWith(sq)).map((m) => m.slice(2)).sort()

describe('xiangqi rules', () => {
  it('counts positions like other programs', () => {
    expect(perft(XQ_START, 1)).toBe(44)
    expect(perft(XQ_START, 2)).toBe(1920)
    expect(perft(XQ_START, 3)).toBe(79666)
  }, 60_000)
  it('writes back the position it read', () => {
    expect(new Xiangqi().fen()).toBe(XQ_START)
    expect(replayXq(['h2e2', 'h9g7']).fen()).toBe('rnbakab1r/9/1c4nc1/p1p1p1p1p/9/9/P1P1P1P1P/1C2C4/9/RNBAKABNR w - - 2 2')
  })
  it('keeps generals from facing each other', () => {
    // The rook on the open file between the generals may not leave it.
    expect(dests('4k4/9/9/9/9/4R4/9/9/9/4K4 w - - 0 1', 'e4').every((s) => s[0] === 'e')).toBe(true)
  })
  it('blocks horses at the leg and elephants at the eye and river', () => {
    expect(dests('4k4/9/9/9/9/9/9/4P4/4N4/3K5 w - - 0 1', 'e1')).toEqual(['c0', 'c2', 'g0', 'g2'])
    expect(dests('3k5/9/9/9/9/2B6/9/9/9/4K4 w - - 0 1', 'c4')).toEqual(['a2', 'e2'])
    expect(dests('3k5/9/9/9/9/2B6/3P5/9/9/4K4 w - - 0 1', 'c4')).toEqual(['a2'])
  })
  it('lets a cannon capture only over one screen', () => {
    const d = dests('3k5/9/r8/9/p8/9/9/C8/9/4K4 w - - 0 1', 'a2')
    expect(d).toContain('a7'); expect(d).not.toContain('a5'); expect(d).toContain('a4')
  })
  it('refuses illegal moves and unreadable positions', () => {
    expect(() => new Xiangqi().move('a0a5')).toThrow()
    expect(() => new Xiangqi('rnbakabnr/9 w')).toThrow()
    expect(new Xiangqi('4k4/9/9/9/9/9/9/9/9/4K4 w - - 0 1').isPlayable()).toBe(false)
    expect(new Xiangqi().isPlayable()).toBe(true)
  })
})

describe('xiangqi results', () => {
  it('checkmate and having no move both lose', () => {
    expect(new Xiangqi('3k5/3P5/3K5/9/9/9/9/9/9/9 b - - 0 1').isPlayable()).toBe(false)
    expect(new Xiangqi('R2k5/R8/9/9/9/9/9/9/9/4K4 b - - 0 1').outcome()).toEqual({ result: '1-0', reason: 'checkmate' })
    expect(new Xiangqi('3k5/9/4P4/9/9/9/9/9/9/4K4 b - - 0 1').outcome()).toBeNull()
    expect(new Xiangqi('3k5/2P6/9/9/9/9/9/9/9/4K4 b - - 0 1').outcome()).toEqual({ result: '1-0', reason: 'stalemate' })
  })
  const loop = (fen: string, cycle: string[], times: number) => replayXq(Array.from({ length: times }, () => cycle).flat(), fen).outcome()
  it('perpetual check loses for the side giving check', () => {
    const fen = '3k5/9/9/9/9/9/9/9/8r/R4K3 w - - 0 1'
    // Red checks along the top ranks while Black steps up and down.
    const cycle = ['a0a9', 'd9d8', 'a9a8', 'd8d9', 'a8a9', 'd9d8', 'a9a8', 'd8d9', 'a8a9', 'd9d8']
    expect(replayXq(cycle.slice(0, 8), fen).outcome()).toBeNull()
    expect(replayXq(cycle.slice(0, 9), fen).outcome()).toEqual({ result: '0-1', reason: 'perpetual' })
    // The same loop reached on the other side's move is judged the same way.
    expect(replayXq(cycle.slice(1), '3k5/9/9/9/9/9/9/9/8r/5K3 b - - 0 1'.replace('3k5', 'R2k5')).outcome()).toEqual({ result: '0-1', reason: 'perpetual' })
  })
  it('quiet repetition is a draw', () => {
    expect(loop(XQ_START, ['h0g2', 'h9g7', 'g2h0', 'g7h9'], 2)).toEqual({ result: '1/2-1/2', reason: 'threefold' })
  })
  it('60 quiet moves each, or no attackers left, is a draw', () => {
    expect(new Xiangqi('3k5/9/9/9/9/9/9/9/9/R3K4 w - - 120 90').outcome()).toEqual({ result: '1/2-1/2', reason: 'fifty' })
    expect(new Xiangqi('3k1a3/9/9/9/9/9/9/4B4/9/4K4 w - - 0 1').outcome()).toEqual({ result: '1/2-1/2', reason: 'insufficient' })
  })
})

describe('Vietnamese notation', () => {
  it('names moves from each side', () => {
    expect(replayXq(['h2e2', 'h9g7', 'h0g2', 'i9h9', 'i0h0', 'h9h8', 'c3c4', 'h8h9']).history())
      .toEqual(['P2-5', 'M8.7', 'M2.3', 'X9-8', 'X1-2', 'X8.1', 'C7.1', 'X8/1'])
  })
  it('names advisors, elephants and the general', () => {
    expect(replayXq(['c0e2', 'f9e8', 'f0e1', 'e9f9', 'e1f0']).history()).toEqual(['T7.5', 'S6.5', 'S4.5', 'Tg5-6', 'S5/4'])
  })
  it('marks front and back on a shared file', () => {
    const fen = '3k5/9/9/4C4/9/9/9/4C4/9/4K4 w - - 0 1'
    expect(replayXq(['e6d6'], fen).history()).toEqual(['Pt-6'])
    expect(replayXq(['e2f2'], fen).history()).toEqual(['Ps-4'])
  })
  it('adds the file when pawns are doubled on two files', () => {
    const fen = '3k5/9/2P3P2/2P3P2/9/9/9/9/9/4K4 w - - 0 1'
    expect(replayXq(['c7d7'], fen).history()).toEqual(['Ct7-6'])
  })
})
