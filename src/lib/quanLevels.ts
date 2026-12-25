import { type QuanLimits, type QuanThought, thinkQuan } from './quanSearch.ts'

/** `slip`: how loosely a level chooses among its moves, in the machine's own points. */
export interface QuanSetup extends QuanLimits { slip: number }
export const QUAN_LEVELS = ['Dễ', 'Vừa', 'Khá', 'Khó', 'Rất khó'].map((label, i) => ({ value: i + 1, label }))
/** Checked by scripts/quan/calibrate.mjs. */
const SETUP: Record<number, QuanSetup> = {
  1: { depth: 1, nodes: 1000, slip: 400 },
  2: { depth: 1, nodes: 1000, slip: 75 },
  3: { depth: 2, nodes: 3000, slip: 240 },
  4: { depth: 4, nodes: 20_000, slip: 130 },
  5: { depth: 30, nodes: 45_000, slip: 0 },
}
export const quanSetup = (level: number) => SETUP[Math.min(5, Math.max(1, Math.round(level) || 1))]!

const points = (l: QuanThought['lines'][number]) => l.cp ?? 3000 * Math.sign(l.mate!)
/** How likely each line is to be played. */
export function weigh(lines: QuanThought['lines'], slip: number): number[] {
  const top = points(lines[0]!), w = lines.map((l, i) => (slip ? Math.exp((points(l) - top) / slip) : i ? 0 : 1)), all = w.reduce((a, b) => a + b, 0)
  return w.map((x) => x / all)
}
export function playQuan(moves: readonly string[], setup: QuanSetup, fen?: string, random: () => number = Math.random): string {
  // The first moves vary at every level, so beating it once is not a recipe.
  const slip = Math.max(setup.slip, moves.length < 4 && !fen ? 30 : 0)
  const { best, lines } = thinkQuan(moves, slip ? { depth: setup.depth, nodes: setup.nodes, top: 10 } : setup, fen)
  if (!slip) return best
  let r = random()
  const w = weigh(lines, slip)
  for (let i = 0; i < w.length; i++) if ((r -= w[i]!) <= 0) return lines[i]!.pv[0]!
  return best
}
