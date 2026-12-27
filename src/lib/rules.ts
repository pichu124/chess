import type { Chess, Move } from 'chess.js'
import { CARO_START, Caro, replayCaro } from './caro.ts'
import { timeoutOutcome } from './clock.ts'
import { type Color, type Outcome, START_FEN, isPlayableFen, opposite, outcomeOf, playUci, replay, winFor } from './game.ts'
import { FLIP_START, Flip, PASS, replayFlip } from './flip.ts'
import { QUAN_START, Quan, replayQuan } from './quan.ts'
import { WALLS_START, Walls, isWall, replayWalls } from './walls.ts'
import { XQ_START, Xiangqi, type XqType, replayXq } from './xiangqi.ts'

/** What every screen needs from a position, whichever game it belongs to. */
export interface Pos {
  turn(): Color
  fen(): string
  inCheck(): boolean
  /** The side to move has lost on the board. */
  isCheckmate(): boolean
  isGameOver(): boolean
  /** Moves so far in written notation. */
  history(): string[]
}

export interface LastMove {
  name: string
  to: string
  captured: boolean
  /** The piece can be taken for a clear material loss. */
  sacrifice: boolean
  /** Nothing guards the square the piece landed on. */
  unguarded: boolean
  /** The move had to be there, so finding it deserves no special praise. */
  plain?: boolean
}

export interface Rules {
  id: 'chess' | 'xiangqi' | 'walls' | 'caro' | 'quan' | 'flip'
  startFen: string
  replay(moves: readonly string[], fen?: string): Pos
  /** Plays one move; throws when it is illegal. */
  push(pos: Pos, uci: string): void
  outcomeOf(pos: Pos): Outcome | null
  timeoutOutcome(pos: Pos, loser: Color): Outcome
  isPlayableFen(fen: string): boolean
  legalCount(pos: Pos): number
  lastMove(pos: Pos): LastMove | null
  /** Types of the pieces each side has captured, strongest first; absent where nothing is captured. */
  taken?(pos: Pos): Record<Color, string[]>
}

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

/** Equal values are kept apart by type, so each kind of piece stays together. */
const strongest = (value: Record<string, number>) => (a: string, b: string) => value[b]! - value[a]! || a.localeCompare(b)

function isSacrifice(chess: Chess, move: Move): boolean {
  const moved = VALUE[move.promotion ?? move.piece]
  if (moved < 3) return false
  const gained = move.captured ? VALUE[move.captured] : 0
  const takers = chess.moves({ verbose: true }).filter((m) => m.to === move.to && m.captured)
  if (!takers.length) return false
  const cheapest = Math.min(...takers.map((m) => VALUE[m.piece] || 100))
  const defended = chess.attackers(move.to, move.color).length > 0
  const lost = defended ? moved - (cheapest === 100 ? moved : cheapest) : moved
  return lost - gained >= 2
}

export const chessRules: Rules = {
  id: 'chess', startFen: START_FEN, replay, isPlayableFen,
  push: (p, uci) => void playUci(p as Chess, uci),
  outcomeOf: (p) => outcomeOf(p as Chess),
  timeoutOutcome: (p, loser) => timeoutOutcome(p as Chess, loser),
  legalCount: (p) => (p as Chess).moves().length,
  taken(p) {
    const out: Record<Color, string[]> = { w: [], b: [] }
    for (const m of (p as Chess).history({ verbose: true })) if (m.captured) out[m.color].push(m.captured)
    out.w.sort(strongest(VALUE)); out.b.sort(strongest(VALUE))
    return out
  },
  lastMove(p) {
    const chess = p as Chess
    const m = chess.history({ verbose: true }).at(-1)
    if (!m) return null
    return {
      name: m.san, to: m.to, captured: !!m.captured, sacrifice: !chess.isCheckmate() && isSacrifice(chess, m), unguarded: !chess.attackers(m.to, chess.turn()).length,
    }
  },
}

export const XQ_VALUE: Record<XqType, number> = { k: 0, r: 9, c: 4.5, n: 4, a: 2, b: 2, p: 1 }

export const xiangqiRules: Rules = {
  id: 'xiangqi', startFen: XQ_START, replay: replayXq,
  push: (p, uci) => void (p as Xiangqi).move(uci),
  outcomeOf: (p) => (p as Xiangqi).outcome(),
  timeoutOutcome(p, loser) {
    const winner = opposite(loser)
    return (p as Xiangqi).canWin(winner) ? { result: winFor(winner), reason: 'timeout' } : { result: '1/2-1/2', reason: 'timeout-insufficient' }
  },
  isPlayableFen(fen) { try { return new Xiangqi(fen).isPlayable() } catch { return false } },
  legalCount: (p) => (p as Xiangqi).moves().length,
  taken: (p) => ({ w: (p as Xiangqi).taken('w').sort(strongest(XQ_VALUE)), b: (p as Xiangqi).taken('b').sort(strongest(XQ_VALUE)) }),
  lastMove(p) {
    const pos = p as Xiangqi
    const m = pos.last()
    if (!m) return null
    const takers = pos.moves().filter((u) => u.slice(2) === m.to).map((u) => XQ_VALUE[pos.get(u.slice(0, 2))!.type] || 100)
    const guarded = pos.attackers(m.to, m.color).length > 0
    const moved = XQ_VALUE[m.piece], gained = m.captured ? XQ_VALUE[m.captured] : 0
    const cheapest = Math.min(...takers)
    const lost = !takers.length ? 0 : guarded ? moved - (cheapest >= 100 ? moved : cheapest) : moved
    return { name: m.name, to: m.to, captured: !!m.captured, sacrifice: moved >= 4 && lost - gained >= 3, unguarded: !pos.attackers(m.to, opposite(m.color)).length }
  },
}

export const wallsRules: Rules = {
  id: 'walls', startFen: WALLS_START, replay: replayWalls,
  push: (p, m) => (p as Walls).move(m),
  outcomeOf: (p) => (p as Walls).outcome(),
  timeoutOutcome: (_, loser) => ({ result: winFor(opposite(loser)), reason: 'timeout' }),
  isPlayableFen(fen) { try { return !new Walls(fen).isGameOver() } catch { return false } },
  legalCount: (p) => (p as Walls).moves().length,
  lastMove(p) {
    const m = (p as Walls).last()
    // A wall going up sounds heavier than a step.
    return m ? { name: p.history().at(-1)!, to: m, captured: isWall(m), sacrifice: false, unguarded: false } : null
  },
}

export const caroRules: Rules = {
  id: 'caro', startFen: CARO_START, replay: replayCaro,
  push: (p, m) => (p as Caro).move(m),
  outcomeOf: (p) => (p as Caro).outcome(),
  timeoutOutcome: (_, loser) => ({ result: winFor(opposite(loser)), reason: 'timeout' }),
  isPlayableFen(fen) { try { return !new Caro(fen).isGameOver() } catch { return false } },
  legalCount: (p) => (p as Caro).moves().length,
  lastMove(p) {
    const m = (p as Caro).last()
    return m && { name: m.name, to: m.name, captured: false, sacrifice: false, unguarded: false, plain: m.plain }
  },
}

export const quanRules: Rules = {
  id: 'quan', startFen: QUAN_START, replay: replayQuan,
  push: (p, m) => (p as Quan).move(m),
  outcomeOf: (p) => (p as Quan).outcome(),
  timeoutOutcome: (_, loser) => ({ result: winFor(opposite(loser)), reason: 'timeout' }),
  isPlayableFen(fen) { try { return !new Quan(fen).isGameOver() } catch { return false } },
  legalCount: (p) => (p as Quan).moves().length,
  lastMove(p) {
    const m = (p as Quan).last()
    return m ? { name: p.history().at(-1)!, to: m.move, captured: m.won > 0, sacrifice: false, unguarded: false } : null
  },
}

export const flipRules: Rules = {
  id: 'flip', startFen: FLIP_START, replay: replayFlip,
  push: (p, m) => (p as Flip).move(m),
  outcomeOf: (p) => (p as Flip).outcome(),
  timeoutOutcome: (_, loser) => ({ result: winFor(opposite(loser)), reason: 'timeout' }),
  isPlayableFen(fen) { try { return !new Flip(fen).isGameOver() } catch { return false } },
  legalCount: (p) => (p as Flip).moves().length,
  lastMove(p) {
    const m = (p as Flip).last()
    return m ? { name: p.history().at(-1)!, to: m.move, captured: m.move !== PASS, sacrifice: false, unguarded: false, plain: m.move === PASS } : null
  },
}
