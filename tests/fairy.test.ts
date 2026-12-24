import { describe, expect, it } from 'vitest'
import { fromEngine, toEngine } from '../src/lib/fairy'
import { XQ_START } from '../src/lib/xiangqi'

describe('talking to the xiangqi engine', () => {
  it('shifts ranks in moves, including the tenth', () => {
    expect(toEngine('position startpos moves h2e2 b9c7')).toBe('position startpos moves h3e3 b10c8')
    expect(fromEngine('bestmove b10c8 ponder a1a10')).toBe('bestmove b9c7 ponder a0a9')
    expect(fromEngine('info depth 9 multipv 1 score cp 34 nodes 40047 pv h3e3 b10c8 a10a9')).toBe('info depth 9 multipv 1 score cp 34 nodes 40047 pv h2e2 b9c7 a9a8')
  })
  it('never touches the position, even a row that reads like a move', () => {
    const fen = '2bakab2/4n4/4c4/p1p1p1p1p/9/9/P1P1P1P1P/b3b4/9/2BAKAB2 w - - 0 1'
    expect(toEngine(`position fen ${fen}`)).toBe(`position fen ${fen}`)
    expect(toEngine(`position fen ${fen} moves e0e1 b2b3`)).toBe(`position fen ${fen} moves e1e2 b3b4`)
  })
  it('leaves positions and other commands alone', () => {
    const fen = `position fen ${XQ_START}`
    expect(toEngine(fen)).toBe(fen)
    expect(toEngine('setoption name MultiPV value 12')).toBe('setoption name MultiPV value 12')
  })
})
