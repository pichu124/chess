import { describe, expect, it } from 'vitest'
import { FACES, HALF, resting, topOf, toss, turn } from '../src/lib/toss'

/** Always the same numbers, so that a failure can be repeated. */
const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

describe('a throw of the die', () => {
  it('lies flat at its place with the wanted number on top, from every side', () => {
    const long: number[] = []
    for (let s = 0; s < 240; s++) {
      const face = 1 + (s % 6), { poses, hits } = toss(face, (Math.PI / 4) * (1 + 2 * (s % 4)), [50, -50], dice(s)), end = poses.at(-1)!
      expect(topOf(end.q)).toBe(face); expect(turn(end.q, FACES[face]!)[2]).toBeCloseTo(1, 5)
      ;[50, -50, HALF].forEach((x, i) => expect(end.p[i]).toBeCloseTo(x, 5))
      // Never into the table, and no sudden jumps on the way.
      for (const [i, m] of poses.entries()) { expect(m.p[2]).toBeGreaterThan(HALF - .6); if (i) expect(Math.hypot(...m.p.map((x, k) => x - poses[i - 1]!.p[k]!))).toBeLessThan(4.5) }
      // Up in the air for a good while, well above the board.
      expect(Math.max(...poses.map((m) => m.p[2]))).toBeGreaterThan(42); expect(hits[0]!.t).toBeGreaterThan(.3)
      for (const m of poses) expect(Math.hypot(m.p[0] - 50, m.p[1] + 50)).toBeLessThan(36)
      expect(hits.length).toBeGreaterThan(0); expect(hits.every((h) => h.t > 0 && h.t <= 1)).toBe(true)
      long.push(poses.length / 120)
    }
    long.sort((a, b) => a - b)
    expect(long[0]).toBeGreaterThan(1.2); expect(long.at(-1)).toBeLessThan(2.1)
  })
  it('shows each number when it lies still', () => { for (let f = 1; f <= 6; f++) expect(topOf(resting(f, f))).toBe(f) })
})
