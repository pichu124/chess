import { type Eval, winPercent } from './analysis'
import type { EndgameCourse } from './courses'
import { type Color, type Outcome, opposite } from './game'

/** Below this share the win is gone; a lesson to hold is lost below the other. */
const STILL_WON = 58, STILL_HELD = 33
export type Stand = 'on' | 'slip' | 'done' | 'failed'
/**
 * Where an endgame lesson stands after the learner's move number `mine`.
 * `reply` is the engine's view for the other side, absent when the game is over.
 */
export function stand(c: EndgameCourse, side: Color, over: Outcome | null, reply: Eval | null, mine: number, queened: boolean): Stand {
  const hold = typeof c.goal === 'number'
  if (over) {
    const won = over.result === (side === 'w' ? '1-0' : '0-1'), lost = over.result === (opposite(side) === 'w' ? '1-0' : '0-1')
    return won || (hold && !lost) ? 'done' : 'failed'
  }
  const share = reply ? 100 - winPercent(reply) : 50
  if (share < (hold ? STILL_HELD : STILL_WON)) return 'slip'
  if (c.goal === 'queen' ? queened : hold && mine >= (c.goal as number)) return 'done'
  return 'on'
}
