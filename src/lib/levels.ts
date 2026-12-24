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

/**
 * Xiangqi: softmax temperature and search depth per level. There is no public scale to match, so
 * 1200 and 2500 were placed where they score like chess 1200 and 2500 against the same plain engine
 * (scripts/xq/anchor.mjs), with even steps between them in self-play (scripts/xq/calibrate.mjs).
 */
const XQ_SETUP: Record<number, [temperature: number, depth: number]> = {
  1200: [120, 4], 1300: [98, 4], 1400: [74, 4], 1500: [62, 4], 1600: [50, 4], 1700: [54, 5], 1800: [44, 5],
  1900: [30, 5], 2000: [37, 6], 2100: [25, 6], 2200: [28, 7], 2300: [19, 7], 2400: [32, 8], 2500: [24, 8],
}

export function xqEngineSetup(level: number): EngineSetup {
  const [temperature, depth] = XQ_SETUP[nearestLevel(level)]!
  return { kind: 'human', temperature, depth, multipv: 12 }
}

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

/** Rank shows as headwear, from a beginner's bare head to a crown. */
export const rankOf = (level: number) => (level < 1500 ? 0 : level < 1900 ? 1 : level < 2300 ? 2 : 3)
