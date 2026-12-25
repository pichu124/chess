import { describe, expect, it } from 'vitest'
import { QUAN_START, TOTAL, cellOf, labelOf, nameOf, readName, replayQuan } from '../src/lib/quan'
import { quanSetup, playQuan } from '../src/lib/quanLevels'
import { thinkQuan } from '../src/lib/quanSearch'
import { quanRules } from '../src/lib/rules'
import { QUAN, readQuan } from '../src/lib/sport'

const ways = (fen: string, m: string) => replayQuan([m], fen)
const kinds = (fen: string, m: string) => ways(fen, m).last()!.events.map((e) => e.kind)

describe('Ô ăn quan rules', () => {
  it('starts with 70 points, ten moves, and sows one stone to a cell', () => {
    const p = replayQuan([])
    expect(p.fen()).toBe(QUAN_START); expect(p.moves()).toHaveLength(10); expect(p.turn()).toBe('w')
    expect([...Array(12).keys()].filter((c) => c % 6 !== 5).map((c) => cellOf(labelOf(c)))).toEqual([0, 1, 2, 3, 4, 6, 7, 8, 9, 10])
  })
  it('takes the cell behind one empty cell, and picks up the next cell while it has stones', () => {
    expect(ways('2,0,0,0,4,Q5,0,0,0,3,2,Q3 15 16 w', '1r').last()).toMatchObject({ won: 4 })
    expect(kinds('0,1,0,1,2,Q4,1,2,1,1,3,Q0 17 17 w', '5r').filter((k) => k === 'lift')).toHaveLength(3)
  })
  it('goes on taking over single gaps and stops at two empty cells', () => {
    const p = ways('0,0,3,2,2,Q2,3,1,2,3,0,Q7 12 13 w', '4l').last()!
    expect(p.events.filter((e) => e.kind === 'eat').length).toBeGreaterThan(1); expect(p.won).toBe(20)
  })
  it('leaves a young quan alone and takes a grown one', () => {
    const fen = '0,2,3,2,0,Q5,4,0,2,0,0,Q2 15 15 w'
    expect(kinds(fen, '4l')).toContain('young'); expect(ways(fen, '4l').last()!.won).toBe(0)
    expect(ways(fen, '2r').last()!.won).toBe(15)
  })
  it('puts five stones back when a side has none, on credit if need be', () => {
    let seen = 0
    for (let n = 0; n < 400; n++) {
      const p = replayQuan([])
      while (!p.isGameOver()) {
        const l = p.moves(); p.move(l[(n * 7 + p.plies.length * 13) % l.length]!)
        const y = p.yard
        // Nothing is ever lost or made on the way.
        expect(y.n.reduce((a, b) => a + b, 0) + y.big.filter(Boolean).length * 10 + y.score[0] + y.score[1]).toBeLessThanOrEqual(TOTAL)
        if (!p.isGameOver()) expect(p.moves().length).toBeGreaterThan(0)
        if (p.last()!.events.some((e) => e.kind === 'fill')) seen++
      }
      const o = quanRules.outcomeOf(p)!, [w, b] = [p.points('w'), p.points('b')]
      expect(o.result).toBe(w > b ? '1-0' : w < b ? '0-1' : '1/2-1/2')
      expect(['cleared', 'most', 'still']).toContain(o.reason)
      if (o.reason === 'cleared') expect(w + b).toBe(TOTAL)
      if (o.reason === 'most') expect(Math.max(w, b)).toBeGreaterThanOrEqual(36)
    }
    expect(seen).toBeGreaterThan(0)
  })
  it('refuses broken positions and moves', () => {
    for (const f of ['', 'x', '5,5,5,5,5,Q0,5,5,5,5,5,Q0 1 0 w', '5,5,5,5,5,Q0,5,5,5,5,5,Q0 0 0 x', '0,0,0,0,0,Q0,5,5,5,5,5,Q0 25 0 w']) expect(quanRules.isPlayableFen(f), f).toBe(false)
    const p = replayQuan([])
    for (const m of ['7r', '11l', '0r', '3', '3x', '']) expect(() => replayQuan([m]), m).toThrow()
    expect(p.moves()).toContain('3l')
  })
  it('writes moves so that they can be read again', () => {
    for (const m of replayQuan([]).moves()) expect(readName(nameOf(m))).toBe(m)
    const moves = ['3r', '7r', '2r', '8r'], out = QUAN.study.write({ moves, white: 'An', black: 'Bình', result: '1-0' } as Parameters<typeof QUAN.study.write>[0])
    expect(readQuan(out).moves).toEqual(moves)
    expect(readQuan('1. 3→4+6 7→8 2. 2→3 8→9').moves).toEqual(moves)
    expect(() => readQuan('1. e4 e5')).toThrow()
  })
})

describe('Ô ăn quan machine', () => {
  it('sees a winning capture and plays legal moves at every level', () => {
    const fen = '0,2,3,2,0,Q5,4,0,2,0,0,Q2 25 5 w'
    const p = replayQuan([], fen), wins = p.moves().filter((m) => replayQuan([m], fen).isGameOver())
    expect(wins).toContain(thinkQuan([], { depth: 4, nodes: 5000, top: 3 }, fen).lines[0]!.pv[0])
    for (let l = 1; l <= 5; l++) expect(replayQuan([]).moves()).toContain(playQuan([], quanSetup(l)))
  })
})
