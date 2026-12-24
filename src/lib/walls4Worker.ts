import type { Seat } from './walls4'
import { thinkFour } from './walls4Bot'

export interface AskFour { moves: string[]; first: Seat; level: number }
self.onmessage = (e: MessageEvent<AskFour>) => { self.postMessage(thinkFour(e.data.moves, e.data.first, e.data.level)) }
