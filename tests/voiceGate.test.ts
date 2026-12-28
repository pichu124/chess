import { expect, test } from 'vitest'
import { lateGate } from '../src/lib/voiceGate'

/** Bits of 20 ms, each arriving `delay(ms since the start)` after it was said, in order. Gives what gets through. */
function talk(seconds: number, delay: (ms: number) => number, gate = lateGate(), start = 0, stamp = 1e6) {
  const passed: boolean[] = []
  let last = 0
  for (let ms = 0; ms < seconds * 1000; ms += 20) { last = Math.max(last, start + ms + delay(ms)); passed.push(gate(last, stamp + ms * 48)) }
  return passed
}
const share = (l: boolean[]) => l.filter(Boolean).length / l.length
const noise = (ms: number, size: number) => ((ms * 7919) % 101) / 101 * size

test('lets an ordinary line through whole', () => { expect(share(talk(20, (ms) => 40 + noise(ms, 25)))).toBe(1) })
test('drops only what a stall held back, and nothing once it is over', () => {
  const l = talk(20, (ms) => 40 + noise(ms, 25) + (ms % 6000 >= 3000 && ms % 6000 < 3200 ? 3200 - (ms % 6000) : 0))
  expect(share(l)).toBeGreaterThan(.96); expect(share(l)).toBeLessThan(1)
  l.forEach((x, i) => { if (!x) expect((i * 20) % 6000).toBeGreaterThanOrEqual(3000); if (!x) expect((i * 20) % 6000).toBeLessThan(3200) })
})
test('keeps a line that is uneven all the time', () => { expect(share(talk(30, (ms) => 40 + noise(ms, 120)))).toBeGreaterThan(.99) })
test('follows when the way becomes longer for good', () => {
  const l = talk(20, (ms) => (ms < 10_000 ? 40 : 340))
  expect(l.slice(500).filter((x) => !x).length).toBeLessThan(10); expect(l.slice(-400).every(Boolean)).toBe(true)
})
test('starts again after a pause and when the count runs over', () => {
  const gate = lateGate(); talk(5, () => 40, gate)
  // The microphone was off for a minute, while the count stood still.
  expect(share(talk(5, () => 40, gate, 65_000, 1e6 + 5000 * 48))).toBe(1)
  expect(share(talk(5, () => 40, gate, 70_000, 12))).toBe(1)
})
