import type { Seat } from './walls4'
import { thinkFour } from './walls4Bot'

self.onmessage = (e: MessageEvent<{ id: number; moves: string[]; first: Seat; level: number }>) => {
  const { id, moves, first, level } = e.data
  self.postMessage({ id, move: thinkFour(moves, first, level) })
}
