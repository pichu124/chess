import { type Eval, winPercent } from './analysis.ts'
import type { EndgameCourse } from './courses.ts'
import type { SearchResult } from './engine.ts'
import { type Outcome, opposite } from './game.ts'

type Look = (moves: string[], depth: number) => Promise<SearchResult>
const QUICK = 14, DEEP = 20
/** Shares of winning chances: under DOUBT a move gets a deeper look, under GONE the goal looks lost. */
const DOUBT = { win: 64, hold: 45 }, GONE = { win: 58, hold: 33 }
/** A move is only refused when it throws away this much. The engine's score also sinks by itself, for instance as the
 *  fifty moves run out, and refusing for that would leave no move at all. */
const THROWN = 12

const holds = (c: EndgameCourse) => typeof c.goal === 'number'
/** The learner's share after a game that has ended. */
export function reached(c: EndgameCourse, over: Outcome): boolean {
  return over.result === (c.side === 'w' ? '1-0' : '0-1') || (holds(c) && over.result !== (opposite(c.side) === 'w' ? '1-0' : '0-1'))
}
export function verdict(c: EndgameCourse, before: number, after: number): 'fine' | 'slip' | 'gone' {
  const gone = GONE[holds(c) ? 'hold' : 'win']
  return after >= gone ? 'fine' : before - after > THROWN ? 'slip' : 'gone'
}
/** Judges the learner's last move in `moves` and finds the answer to it. */
export async function weigh(c: EndgameCourse, moves: string[], look: Look): Promise<{ verdict: 'fine' | 'slip' | 'gone'; reply: string }> {
  const share = (l?: Eval) => (l ? winPercent(l) : 50)
  const quick = await look(moves, QUICK), reply = quick.best
  if (100 - share(quick.lines[0]) >= DOUBT[holds(c) ? 'hold' : 'win']) return { verdict: 'fine', reply }
  const after = 100 - share((await look(moves, DEEP)).lines[0])
  if (verdict(c, 100, after) === 'fine') return { verdict: 'fine', reply }
  return { verdict: verdict(c, share((await look(moves.slice(0, -1), DEEP)).lines[0]), after), reply }
}
/** Whether the goal is met on the board, short of the end of the game. */
export const met = (c: EndgameCourse, mine: number, queened: boolean) => (c.goal === 'queen' ? queened : holds(c) && mine >= (c.goal as number))
