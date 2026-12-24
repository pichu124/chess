import { describe, expect, it } from 'vitest'
import { Four, SEATS, type Seat, partner, replayFour, wonBy } from '../src/lib/walls4'
import { FOUR_LEVELS, thinkFour } from '../src/lib/walls4Bot'

const RUN = ['e2', 'b5', 'e8', 'h5', 'e3', 'c5', 'e7', 'g5', 'e4', 'c6', 'd7', 'g4', 'e5', 'c7', 'd6', 'g3', 'e6', 'c8', 'd5', 'g2', 'e7', 'c9', 'd4', 'f2']
describe('the machine for four', () => {
  it('steps home when it can, at every level', () => {
    const moves = [...RUN, 'e8', 'd9', 'd3', 'e2']
    for (const { value } of FOUR_LEVELS) expect(thinkFour(moves, 0, value, () => 0.99)).toBe('e9')
  })
  it('stops someone about to win when it is the last who can', () => {
    // Xanh steps home next, and Hồng is the one before.
    const moves = [...RUN, 'e8', 'd9', 'd3']
    for (let i = 0; i < 10; i++) {
      const p = replayFour([...moves, thinkFour(moves, 0, 3)])
      expect(p.distance(0)).toBeGreaterThan(1)
    }
  })
  it('never stands in the way of its partner', () => {
    const moves = [...RUN, 'e8', 'd9']
    for (const { value } of FOUR_LEVELS) for (let i = 0; i < 6; i++) expect(replayFour([...moves, thinkFour(moves, 0, value, Math.random, true)]).distance(0), String(value)).toBe(1)
  })
  it('stops the other pair as it would stop anyone', () => {
    const moves = [...RUN, 'e8', 'd9', 'd3']
    for (let i = 0; i < 6; i++) expect(replayFour([...moves, thinkFour(moves, 0, 3, Math.random, true)]).distance(0)).toBeGreaterThan(1)
  })
  it('counts a win for both partners only in teams', () => {
    expect([0, 1, 2, 3].map((s) => partner(s))).toEqual([2, 3, 0, 1])
    expect(SEATS.map((s) => wonBy(0, s, true))).toEqual([true, false, true, false])
    expect(SEATS.map((s) => wonBy(0, s))).toEqual([true, false, false, false])
    expect([wonBy(null, 0, true), wonBy(0, null, true)]).toEqual([false, false])
  })
  it('plays whole games by the rules, also when someone leaves', () => {
    for (const { value } of FOUR_LEVELS) for (const first of value === 3 ? [1] : SEATS) {
      const pos = new Four(first as Seat), log: string[] = []
      while (!pos.isGameOver() && log.length < (value === 3 ? 60 : 260)) {
        const m = log.length === 9 && !pos.gone(3) ? '-3' : thinkFour(log, first as Seat, value)
        pos.move(m); log.push(m)
      }
      expect(log.length).toBeGreaterThan(20)
    }
  })
})
