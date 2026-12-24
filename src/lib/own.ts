import { type GameReport, type Searcher, winPercent } from './analysis'
import { opposite } from './game'
import type { Puzzle } from './puzzles'
import type { Rules } from './rules'
import type { GameRecord } from './store'

/** A moment from one's own game where a clearly better move was missed. */
export interface OwnPuzzle extends Puzzle { game: string; played: string }

const EACH = 4
/** Moves this close to the best, in percent of winning chances, count as right too. */
const NEAR = 4
const LINES = 5
/** Shorter games have no middle to learn from. */
export const worthScanning = (g: GameRecord) => g.moves.length >= 10 && g.reason !== 'aborted'

/** The worst slips of the person in an analysed game, each looked at once more to find every good answer. */
export async function harvest(g: GameRecord, report: GameReport, engine: Searcher, rules: Rules, signal?: AbortSignal): Promise<OwnPuzzle[]> {
  const mine = (w: number) => (g.me === 'w' ? w : 100 - w)
  const slips = report.moves.map((m, i) => ({ m, i, before: mine(report.moves[i - 1]?.winWhite ?? 50), after: mine(m.winWhite) }))
    // Not the first moves, and not where the game stayed as good as won.
    .filter(({ m, i, after }) => i >= 3 && m.color === g.me && (m.quality === 'mistake' || m.quality === 'blunder') && after < 80)
    .sort((a, b) => (b.before - b.after) - (a.before - a.after)).slice(0, EACH).sort((a, b) => a.i - b.i)
  const out: OwnPuzzle[] = []
  for (const { m, i } of slips) {
    const before = rules.replay(g.moves.slice(0, i)), { lines } = await engine.search({ moves: g.moves.slice(0, i) }, { depth: 14, multipv: LINES, signal })
    if (!lines[0]) continue
    const top = winPercent(lines[0]), good = lines.filter((l) => top - winPercent(l) <= NEAR).map((l) => l.pv[0]!)
    // Nothing to find when what was played is good after all, or when so much is good that some of it is not listed.
    if (good.includes(m.uci) || (good.length >= LINES && rules.legalCount(before) > LINES)) continue
    out.push({ id: `own-${g.id}-${i}`, fen: rules.replay(g.moves.slice(0, i - 1)).fen(), moves: [g.moves[i - 1]!, good[0]!], ...(good.length > 1 ? { also: good.slice(1) } : {}), rating: 0, themes: [], game: g.id, played: m.san })
  }
  return out
}
export const rivalOf = (g: GameRecord) => (opposite(g.me) === 'w' ? g.white : g.black)
