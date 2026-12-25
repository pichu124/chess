/** One moment of a throw. Lengths are in hundredths of the board, angles in degrees and still to go. */
export interface Moment { t: number; x: number; y: number; h: number; roll: number; tip: number; up: boolean }

/** When the die touches the table: the fall, two bounces, and the topple onto its last face. */
export const HITS = [.42, .62, .74, .94] as const
const UP = .2, HIGH = 46
/** [from, to, height of the hop, quarter turns left at the start, at the end] */
const HOPS = [[HITS[0], HITS[1], 15, 5, 2.4], [HITS[1], HITS[2], 5, 2.4, 1]] as const

/** A throw: picked up towards the middle of the board, dropped, bouncing back, and tipping over at last. Ends exactly at rest. */
export function tumble([fx, fy]: readonly [number, number], n = 60): Moment[] {
  const way = fx < 0 ? -1 : 1
  const at = (t: number): Moment => {
    let h = 0, q = 0
    if (t < UP) { const u = t / UP; h = HIGH * Math.sin(u * Math.PI / 2); q = 12 - 3 * u }
    else if (t < HITS[0]) { const u = (t - UP) / (HITS[0] - UP); h = HIGH * (1 - u * u); q = 9 - 4 * u }
    else {
      const hop = HOPS.find((x) => t < x[1])
      if (hop) { const u = (t - hop[0]) / (hop[1] - hop[0]); h = hop[2] * 4 * u * (1 - u); q = hop[3] + (hop[4] - hop[3]) * u }
      // On its edge it hesitates, then falls over, rocks once and lies still.
      else if (t < HITS[3]) { const u = (t - HITS[2]) / (HITS[3] - HITS[2]); q = 1 - (.45 * u + .55 * u ** 4); h = 1.6 * Math.sin(q * Math.PI) }
      else { const u = (t - HITS[3]) / (1 - HITS[3]); q = .07 * Math.sin(u * Math.PI) * (1 - u) }
    }
    // Sideways it is carried in and slows down with every touch; it stops moving before it stops turning.
    const go = Math.max(0, Math.min(1, (t - UP) / (HITS[3] - UP))), left = t < UP ? Math.sin((t / UP) * Math.PI / 2) : (1 - go) ** 1.7
    const tip = t < HITS[1] ? Math.sin((Math.min(t, UP) / UP) * Math.PI / 2) * 200 * (t < UP ? 1 : (HITS[1] - t) / (HITS[1] - UP)) : 0
    return { t, x: fx * left, y: fy * left, h, roll: way * q * 90, tip, up: t < UP / 2 }
  }
  const out = Array.from({ length: n + 1 }, (_, i) => at(i / n))
  // Between these two the face changes, in mid-air and at once.
  const i = out.findIndex((m) => !m.up)
  out.splice(i, 0, { ...at(UP / 2 - 1e-6), t: UP / 2 }, { ...at(UP / 2), up: false })
  return out
}
