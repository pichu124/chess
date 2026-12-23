import { describe, expect, it } from 'vitest'
import { flagged, formatClock, newClock, press, remaining, timeoutOutcome } from '../src/lib/clock'
import { replay } from '../src/lib/game'

describe('clock', () => {
  it('counts only the running side', () => {
    const c = newClock({ base: 60, inc: 0 }, 1000)
    expect(remaining(c, 'w', 11_000)).toBe(50_000)
    expect(remaining(c, 'b', 11_000)).toBe(60_000)
  })
  it('adds the increment and switches side', () => {
    const c = press(newClock({ base: 60, inc: 2 }, 0), 10_000)
    expect(c.w).toBe(52_000)
    expect(c.running).toBe('b')
    expect(remaining(c, 'b', 15_000)).toBe(55_000)
  })
  it('flags at zero and never goes negative', () => {
    const c = newClock({ base: 1, inc: 0 }, 0)
    expect(flagged(c, 999)).toBeNull()
    expect(flagged(c, 1000)).toBe('w')
    expect(remaining(c, 'w', 9000)).toBe(0)
  })
  it('is a draw on time when the opponent cannot mate', () => {
    expect(timeoutOutcome(replay([], '8/8/4k3/8/8/3K1Q2/8/8 w - - 0 1'), 'w')).toEqual({ result: '1/2-1/2', reason: 'timeout-insufficient' })
    expect(timeoutOutcome(replay([]), 'w')).toEqual({ result: '0-1', reason: 'timeout' })
  })
  it('formats time', () => {
    expect(formatClock(600_000)).toBe('10:00')
    expect(formatClock(61_200)).toBe('1:02')
    expect(formatClock(9_430)).toBe('0:09.4')
    expect(formatClock(3_661_000)).toBe('1:01:01')
  })
})
