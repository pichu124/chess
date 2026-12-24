import type { Seat } from './walls4'
import { thinkFour } from './walls4Bot'

self.onmessage = (e: MessageEvent<{ id: number; moves: string[]; first: Seat; level: number; teams?: boolean }>) => {
  const { id, moves, first, level, teams } = e.data
  self.postMessage({ id, move: thinkFour(moves, first, level, undefined, teams) })
}
