import { chooseHumanMove } from './levels.ts'
import type { Limits, Thought } from './wallsSearch.ts'

/** `temperature`: how readily it settles for less than the best move, in hundredths of a step. */
export interface WallsSetup extends Limits { temperature: number }

/** Five named levels; no rating scale exists for this game. Checked by scripts/walls/calibrate.mjs. */
export const WALLS_LEVELS = [
  { value: 1, label: 'Dễ' }, { value: 2, label: 'Vừa' }, { value: 3, label: 'Khá' }, { value: 4, label: 'Khó' }, { value: 5, label: 'Rất khó' },
]
const SETUP: Record<number, WallsSetup> = {
  1: { temperature: 60, depth: 1, nodes: 20_000, all: true },
  2: { temperature: 38, depth: 1, nodes: 20_000, all: true },
  3: { temperature: 25, depth: 2, nodes: 60_000, all: true },
  4: { temperature: 0, depth: 3, nodes: 40_000 },
  5: { temperature: 0, depth: 12, nodes: 250_000 },
}
/** The strong levels vary their first moves a little, so beating one once is not a recipe. */
const OPENING: WallsSetup = { temperature: 10, depth: 2, nodes: 60_000, all: true }
export function wallsSetup(level: number, ply: number): WallsSetup {
  const setup = SETUP[Math.min(5, Math.max(1, Math.round(level) || 1))]!
  return ply < 6 && !setup.temperature ? OPENING : setup
}
/** With no walls left, or the race decided, a bot that picks loosely would wander about: it takes the best move. */
export const pickWalls = ({ best, lines }: Pick<Thought, 'best' | 'lines'>, { temperature }: WallsSetup, wallsLeft: number): string =>
  temperature && wallsLeft && lines[0]?.mate === null ? chooseHumanMove(lines, temperature) : best
