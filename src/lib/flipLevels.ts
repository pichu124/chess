import { type FlipLimits, type FlipThought, thinkFlip } from './flipSearch.ts'

/** `slip`: how loosely a level chooses among its moves, in the machine's own points. */
export interface FlipSetup extends FlipLimits { slip: number }
export const FLIP_LEVELS = ['Dễ', 'Vừa', 'Khá', 'Khó', 'Rất khó'].map((label, i) => ({ value: i + 1, label }))
/** Checked by scripts/flip/calibrate.mjs. */
const SETUP: Record<number, FlipSetup> = {
  1: { depth: 1, nodes: 1000, solve: 0, slip: 180 },
  2: { depth: 2, nodes: 5000, solve: 4, slip: 75 },
  3: { depth: 3, nodes: 12_000, solve: 8, slip: 32 },
  4: { depth: 4, nodes: 30_000, solve: 10, slip: 10 },
  5: { depth: 6, nodes: 45_000, solve: 12, slip: 0 },
}
export const flipSetup = (level: number) => SETUP[Math.min(5, Math.max(1, Math.round(level) || 1))]!

const points = (l: FlipThought['lines'][number]) => l.cp ?? 600 * Math.sign(l.mate!)
/** How likely each line is to be played. */
export function weigh(lines: FlipThought['lines'], slip: number): number[] {
  const top = points(lines[0]!), w = lines.map((l, i) => (slip ? Math.exp((points(l) - top) / slip) : i ? 0 : 1)), all = w.reduce((a, b) => a + b, 0)
  return w.map((x) => x / all)
}
export function playFlip(moves: readonly string[], setup: FlipSetup, fen?: string, random: () => number = Math.random): string {
  // The first moves vary at every level, so beating it once is not a recipe.
  const slip = Math.max(setup.slip, moves.length < 6 && !fen ? 19 : 0)
  const { best, lines } = thinkFlip(moves, slip ? { ...setup, top: 20 } : setup, fen)
  if (!slip) return best
  let r = random()
  const w = weigh(lines, slip)
  for (let i = 0; i < w.length; i++) if ((r -= w[i]!) <= 0) return lines[i]!.pv[0]!
  return best
}
