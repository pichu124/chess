import { type QuanSetup, playQuan } from './quanLevels'
import { type QuanLimits, type QuanThought, thinkQuan } from './quanSearch'

/** Either a deep look, or a move at some level. */
export type QuanAsk = { moves: string[]; fen?: string } & ({ limits: QuanLimits } | { setup: QuanSetup })
export function answerQuan(a: QuanAsk): QuanThought {
  return 'setup' in a ? { best: playQuan(a.moves, a.setup, a.fen), lines: [], nodes: 0 } : thinkQuan(a.moves, a.limits, a.fen)
}
if (typeof window === 'undefined' && typeof self !== 'undefined') self.onmessage = (e: MessageEvent<QuanAsk>) => { self.postMessage(answerQuan(e.data)) }
