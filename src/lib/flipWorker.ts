import { type FlipSetup, playFlip } from './flipLevels'
import { type FlipLimits, type FlipThought, thinkFlip } from './flipSearch'

/** Either a deep look, or a move at some level. */
export type FlipAsk = { moves: string[]; fen?: string } & ({ limits: FlipLimits } | { setup: FlipSetup })
export function answerFlip(a: FlipAsk): FlipThought {
  return 'setup' in a ? { best: playFlip(a.moves, a.setup, a.fen), lines: [], nodes: 0 } : thinkFlip(a.moves, a.limits, a.fen)
}
if (typeof window === 'undefined' && typeof self !== 'undefined') self.onmessage = (e: MessageEvent<FlipAsk>) => { self.postMessage(answerFlip(e.data)) }
