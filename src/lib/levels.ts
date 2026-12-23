/** Bot levels on an approximate chess.com scale. See scripts/calibrate.mjs for how they were checked. */
export const LEVELS = Array.from({ length: 14 }, (_, i) => 1200 + i * 100)

export const nearestLevel = (rating: number) =>
  LEVELS.reduce((a, b) => (Math.abs(b - rating) < Math.abs(a - rating) ? b : a))

export type EngineSetup =
  /** Stockfish's own strength limiter. */
  | { kind: 'engine'; elo: number; depth: number }
  /** Below the limiter's floor: shallow search, then a deliberately imperfect pick. */
  | { kind: 'human'; temperature: number; depth: number; multipv: number }

const TEMPERATURE: Record<number, number> = { 1200: 108, 1300: 95, 1400: 82, 1500: 69 }

export const humanSetup = (temperature: number): EngineSetup => ({ kind: 'human', temperature, depth: 4, multipv: 12 })
export const limiterSetup = (elo: number): EngineSetup => ({ kind: 'engine', elo, depth: limiterDepth(elo) })

export function engineSetup(level: number): EngineSetup {
  const temperature = TEMPERATURE[level]
  return temperature ? humanSetup(temperature) : limiterSetup(level)
}

/**
 * Stockfish picks its weakened move at depth 1 + skill, where skill comes from this curve
 * (search.h, struct Skill). Searching deeper changes nothing, so stopping just past it keeps
 * strength identical on slow phones and fast computers.
 */
function limiterDepth(elo: number): number {
  const e = (elo - 1320) / (3190 - 1320)
  const skill = ((37.2473 * e - 40.8525) * e + 22.2943) * e - 0.311438
  return Math.ceil(Math.max(0, skill)) + 2
}

/** Xiangqi has no public scale to match, so these keep even gaps between levels. See scripts/xq/calibrate.mjs. */
export const xqEngineSetup = (level: number): EngineSetup => engineSetup(level)

interface Scored { cp: number | null; mate: number | null; pv: string[] }
export const scoreOf = (l: Pick<Scored, 'cp' | 'mate'>) =>
  l.mate !== null ? Math.sign(l.mate || -1) * (10_000 - Math.min(Math.abs(l.mate), 100) * 10) : (l.cp ?? 0)

/** Softmax over centipawn loss: small slips are common, large ones rare. */
export function chooseHumanMove(lines: Scored[], temperature: number, random: () => number = Math.random): string {
  const best = Math.max(...lines.map(scoreOf))
  const weights = lines.map((l) => Math.exp(-Math.min(best - scoreOf(l), 2000) / temperature))
  let pick = random() * weights.reduce((a, b) => a + b, 0)
  for (let i = 0; i < lines.length; i++) {
    pick -= weights[i]!
    if (pick <= 0) return lines[i]!.pv[0]!
  }
  return lines[0]!.pv[0]!
}
