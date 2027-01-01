import { describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { Caro } from '../src/lib/caro'
import { readMove } from '../src/lib/typed'
import { Walls } from '../src/lib/walls'
import { Xiangqi } from '../src/lib/xiangqi'

describe('typing a move', () => {
  it('reads chess by squares and by name', () => {
    const p = new Chess()
    for (const t of ['e2e4', 'E2-E4', 'e4', ' e2 e4 ']) expect(readMove(p, t)).toBe('e2e4')
    expect(readMove(p, 'Nf3')).toBe('g1f3'); expect(readMove(p, 'nf3')).toBe('g1f3'); expect(readMove(p, 'e5')).toBeNull(); expect(readMove(p, 'bậy')).toBeNull()
    const both = new Chess('4k3/8/8/8/8/2n5/1P1B4/4K3 w - - 0 1')
    expect(readMove(both, 'bxc3')).toBe('b2c3'); expect(readMove(both, 'Bc3')).toBe('d2c3')
    const castle = new Chess('4k3/8/8/8/8/8/8/4K2R w K - 0 1')
    for (const t of ['O-O', '0-0', 'o-o']) expect(readMove(castle, t)).toBe('e1g1')
    const queen = new Chess('7k/P7/8/8/8/8/8/4K3 w - - 0 1')
    expect(readMove(queen, 'a7a8')).toBe('many'); expect(readMove(queen, 'a8=Q')).toBe('a7a8q'); expect(readMove(queen, 'a7a8n')).toBe('a7a8n')
  })
  it('reads the other games', () => {
    const xq = new Xiangqi()
    expect(readMove(xq, 'h2e2')).toBe('h2e2'); expect(readMove(xq, 'p2-5')).toBe('h2e2')
    for (const m of xq.moves()) expect(readMove(xq, xq.nameOf(m))).toBe(m)
    const w = new Walls()
    expect(readMove(w, 'e2')).toBe('e2'); expect(readMove(w, 'E3H')).toBe('e3h'); expect(readMove(w, 'ngang e3')).toBe('e3h'); expect(readMove(w, 'Dọc e3')).toBe('e3v')
    expect(readMove(new Caro(), 'H8')).toBe('h8'); expect(readMove(new Caro(), 'o15')).toBe('o15'); expect(readMove(new Caro(), 'p1')).toBeNull()
  })
})
