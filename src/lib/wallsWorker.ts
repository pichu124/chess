import { type Limits, think } from './wallsSearch'

export interface Ask { moves: string[]; fen?: string; limits: Limits }
self.onmessage = (e: MessageEvent<Ask>) => { self.postMessage(think(e.data.moves, e.data.limits, e.data.fen)) }
