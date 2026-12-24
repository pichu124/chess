import { type CaroLimits, glance, thinkCaro } from './caroSearch.ts'
import { ONEFOUR, THREE, WIN, WINFOUR } from './caro.ts'

/** The weaker levels only look at the board: `slip` is how loosely they choose, `miss` how often they overlook
 *  what the other side is about to do. The stronger ones think ahead. */
export type CaroSetup = { slip: number; miss: number } | (CaroLimits & { slip?: number })

export const CARO_LEVELS = ['Dễ', 'Vừa', 'Khá', 'Khó', 'Rất khó'].map((label, i) => ({ value: i + 1, label }))
/** Five named levels, as in Vượt Tường. Checked by scripts/caro/calibrate.mjs. */
const SETUP: Record<number, CaroSetup> = {
  1: { slip: 22, miss: 0.4 },
  2: { slip: 13, miss: 0.08 },
  3: { nodes: 300, depth: 1, plain: true, slip: 80 },
  4: { nodes: 1000, depth: 2, plain: true, slip: 9 },
  5: { nodes: 25_000, depth: 14 },
}

function byEye(moves: readonly string[], { slip, miss }: { slip: number; miss: number }, fen: string | undefined, random: () => number): string {
  const seen = glance(moves, fen)
  const finish = seen.find((x) => x.urgent === WIN) ?? seen.find((x) => x.foe === WIN)
  if (finish) return finish.move
  // Overlooks an open three now and then, never a four.
  const blind = random() < miss
  const score = (x: (typeof seen)[number]) => {
    const near = (x.urgent >= WINFOUR ? 400 : 0) + (!blind && x.foe >= WINFOUR ? 250 : 0) + (x.urgent > ONEFOUR ? 60 : 0) + (!blind && x.foe > ONEFOUR ? 45 : 0) - (x.urgent === ONEFOUR && x.foe < THREE ? 12 : 0)
    return near + Math.min(x.mine, 70) * 1.1 + (blind ? 0 : Math.min(x.theirs, 70))
  }
  const list = seen.map((x) => ({ move: x.move, s: score(x) })), top = Math.max(...list.map((x) => x.s))
  const weights = list.map((x) => Math.exp((x.s - top) / slip))
  let r = random() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < list.length; i++) if ((r -= weights[i]!) <= 0) return list[i]!.move
  return list.find((x) => x.s === top)!.move
}

export function setupOf(level: number): CaroSetup { return SETUP[Math.min(5, Math.max(1, Math.round(level) || 1))]! }

export function playCaro(moves: readonly string[], setup: CaroSetup, fen?: string, random: () => number = Math.random): string {
  if ('miss' in setup) return byEye(moves, setup, fen, random)
  // The first moves vary at every level, so beating it once is not a recipe.
  const early = moves.length < 5 && !fen, slip = Math.max(setup.slip ?? 0, early ? 6 : 0)
  const { best, lines } = thinkCaro(moves, slip ? { ...setup, top: 6, nodes: early ? Math.min(setup.nodes, 8000) : setup.nodes } : setup, fen)
  // Wins it sees are played, losses it sees are put off; only quiet choices are loose.
  const fair = lines.filter((l) => l.cp !== null)
  if (!slip || lines[0]!.mate !== null || fair.length < 2) return best
  const weights = fair.map((l) => Math.exp((l.cp! - fair[0]!.cp!) / slip))
  let r = random() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < fair.length; i++) if ((r -= weights[i]!) <= 0) return fair[i]!.pv[0]!
  return best
}
