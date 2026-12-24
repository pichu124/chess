import type { Chess } from 'chess.js'
import { type Color, type Outcome, opposite, winFor } from './game.ts'

export interface TimeControl { base: number; inc: number }
/** Remaining milliseconds per side as of `since`; `running` is the side whose time is falling. */
export interface Clock { w: number; b: number; inc: number; running: Color | null; since: number }

export const newClock = (tc: TimeControl, now: number, running: Color | null = 'w'): Clock =>
  ({ w: tc.base * 1000, b: tc.base * 1000, inc: tc.inc * 1000, running, since: now })

export const remaining = (c: Clock, side: Color, now: number): number =>
  Math.max(0, c.running === side ? c[side] - Math.max(0, now - c.since) : c[side])

export function press(c: Clock, now: number): Clock {
  if (!c.running) return c
  return { ...c, [c.running]: remaining(c, c.running, now) + c.inc, running: opposite(c.running), since: now }
}

export function stop(c: Clock, now: number): Clock {
  return c.running ? { ...c, [c.running]: remaining(c, c.running, now), running: null, since: now } : c
}

export const flagged = (c: Clock, now: number): Color | null =>
  c.running && remaining(c, c.running, now) <= 0 ? c.running : null

/** `loser` ran out of time. A bare king, or a king and one minor piece, cannot win on time. */
export function timeoutOutcome(chess: Chess, loser: Color): Outcome {
  const winner = opposite(loser)
  const force = chess.board().flat().filter((p) => p && p.color === winner && p.type !== 'k')
  const cannotMate = force.length === 0 || (force.length === 1 && (force[0]!.type === 'b' || force[0]!.type === 'n'))
  return cannotMate ? { result: '1/2-1/2', reason: 'timeout-insufficient' } : { result: winFor(winner), reason: 'timeout' }
}

export function formatClock(ms: number): string {
  const two = (n: number) => String(n).padStart(2, '0')
  if (ms < 10_000) return `0:0${(Math.floor(ms / 100) / 10).toFixed(1)}`
  const s = Math.ceil(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}
