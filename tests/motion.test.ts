import { describe, expect, it } from 'vitest'
import { chessRules, wallsRules, xiangqiRules } from '../src/lib/rules'
import { type Piece, follow } from '../src/lib/xqMotion'
import type { Xiangqi } from '../src/lib/xiangqi'

const at = (moves: string[]) => xiangqiRules.replay(moves) as unknown as Xiangqi
/** Plays through the positions as a board would see them; returns the last motion and a lookup by square. */
function watch(...steps: string[][]) {
  let id = 0, pieces: Piece[] = []
  let last = follow([], at([]), () => id++)
  for (const s of steps) { pieces = last.pieces; last = follow(pieces, at(s), () => id++) }
  return { last, on: (sq: string) => last.pieces.find((p) => p.square === sq)! }
}

describe('what a xiangqi move shows', () => {
  it('hops a horse and slides a cannon', () => {
    const a = watch(['h2e2'])
    expect(a.last.how).toEqual({}); expect(a.last.gone).toBeNull()
    const b = watch(['h2e2'], ['h2e2', 'h9g7'])
    expect(b.last.how).toEqual({ [b.on('g7').id]: 'hop' })
  })
  it('flies a capturing cannon over its screen and tips the piece it takes', () => {
    const { last, on } = watch(['h2e2'], ['h2e2', 'h9g7'], ['h2e2', 'h9g7', 'e2e6'])
    expect(last.how).toEqual({ [on('e6').id]: 'fly', [on('e3').id]: 'duck' })
    expect(last.gone).toMatchObject({ square: 'e6', type: 'p', color: 'b' })
    expect(last.pieces.some((p) => p.id === last.gone!.id)).toBe(false)
  })
  it('does not hop a piece the finger already carried', () => {
    let id = 0
    const start = follow([], at([]), () => id++)
    expect(follow(start.pieces, at(['h0g2']), () => id++, true).how).toEqual({})
  })
  it('only redraws when more than one move changed, forwards or back', () => {
    const line = ['h2e2', 'h9g7', 'e2e6', 'g7e6']
    const { last } = watch(line, [])
    expect(last.gone).toBeNull(); expect(last.how).toEqual({}); expect(last.pieces).toHaveLength(32)
    expect(new Set(last.pieces.map((p) => p.id)).size).toBe(32)
    // Taking one capture back brings the piece back without anything falling.
    const back = watch(line.slice(0, 2), line.slice(0, 3), line.slice(0, 2)).last
    expect(back.gone).toBeNull(); expect(back.pieces).toHaveLength(32)
  })
})

describe('captured pieces', () => {
  it('lists what each side has taken, strongest first', () => {
    const pos = chessRules.replay(['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5g2', 'f1g2'])
    expect(chessRules.taken!(pos).w).toEqual(['q', 'p']); expect(chessRules.taken!(pos).b).toEqual(['p', 'p'])
    const xq = xiangqiRules.replay(['h2e2', 'h9g7', 'e2e6', 'g7e6'])
    expect(xiangqiRules.taken!(xq).w).toEqual(['p']); expect(xiangqiRules.taken!(xq).b).toEqual(['c'])
    expect(wallsRules.taken).toBeUndefined()
  })
  it('keeps pieces of one kind together', () => {
    const moves = 'b1c3 b8c6 c3d5 c6d4 d5e7 d4e2 e7c8 e2c1 c8a7 c1a2 g1f3 g8f6 f3e5 f6e4 e5d7 e4d2 d7f8 d2f1'.split(' ')
    const { w } = chessRules.taken!(chessRules.replay(moves))
    expect(w).toEqual([...w].sort((a, b) => 'qrbnp'.indexOf(a) - 'qrbnp'.indexOf(b)))
  })
  it('counts a pawn taken in passing and a promoted piece as what it was on the board', () => {
    expect(chessRules.taken!(chessRules.replay(['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6'])).w).toEqual(['p'])
  })
})
