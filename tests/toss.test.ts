import { describe, expect, it } from 'vitest'
import { HITS, tumble } from '../src/lib/toss'

describe('a throw of the die', () => {
  for (const from of [[20, -20], [-20, -20], [20, 20], [-20, 20]] as const) it(`from ${from} starts and ends at rest, and only touches the table where it is heard`, () => {
    const l = tumble(from), first = l[0]!, last = l.at(-1)!
    expect([first.t, last.t]).toEqual([0, 1])
    for (const m of [first, last]) { expect(Math.hypot(m.x, m.y, m.h, m.tip)).toBeCloseTo(0, 6); expect(Math.cos(m.roll * Math.PI / 180)).toBeCloseTo(1, 6) }
    expect(last.roll).toBeCloseTo(0, 6)
    for (let i = 1; i < l.length; i++) expect(l[i]!.t).toBeGreaterThanOrEqual(l[i - 1]!.t)
    expect(l.every((m) => m.h >= -1e-9)).toBe(true)
    expect(Math.max(...l.map((m) => m.h))).toBeGreaterThan(40)
    for (const hit of HITS) expect(Math.min(...tumble(from, 1000).filter((m) => Math.abs(m.t - hit) < .003).map((m) => m.h))).toBeLessThan(.6)
    // The new number appears once, while the die is up in the air.
    const swap = l.findIndex((m) => !m.up)
    expect(l.slice(swap).some((m) => m.up)).toBe(false); expect(l[swap]!.h).toBeGreaterThan(20); expect(l[swap]!.t).toBe(l[swap - 1]!.t)
  })
})
