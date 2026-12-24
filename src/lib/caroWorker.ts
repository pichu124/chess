import { type CaroSetup, playCaro } from './caroLevels'
import { type CaroLimits, type CaroThought, thinkCaro } from './caroSearch'

/** Either a deep look, or a move at some level. */
export type CaroAsk = { moves: string[]; fen?: string } & ({ limits: CaroLimits } | { setup: CaroSetup })
export function answerCaro(a: CaroAsk): CaroThought {
  return 'setup' in a ? { best: playCaro(a.moves, a.setup, a.fen), lines: [], nodes: 0 } : thinkCaro(a.moves, a.limits, a.fen)
}
if (typeof window === 'undefined' && typeof self !== 'undefined') self.onmessage = (e: MessageEvent<CaroAsk>) => { self.postMessage(answerCaro(e.data)) }
