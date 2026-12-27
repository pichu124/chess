import { Chess, type Color, type Move, type Square } from 'chess.js'
import type { Key } from 'chessground/types'

export type { Color }
export type Result = '1-0' | '0-1' | '1/2-1/2'
export type EndReason =
  | 'checkmate' | 'stalemate' | 'threefold' | 'insufficient' | 'fifty'
  | 'perpetual' | 'goal' | 'five' | 'full' | 'cleared' | 'most' | 'still' | 'counted' | 'sunk' | 'timeout' | 'timeout-insufficient' | 'resign' | 'agreement' | 'aborted'
export interface Outcome { result: Result; reason: EndReason }

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export const opposite = (c: Color): Color => (c === 'w' ? 'b' : 'w')
export const winFor = (c: Color): Result => (c === 'w' ? '1-0' : '0-1')
export const uciOf = (m: Move) => m.from + m.to + (m.promotion ?? '')

/** Plays one UCI move; throws when it is illegal. */
export function playUci(chess: Chess, uci: string): Move {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
}

/** Rebuilds a position from UCI moves, keeping history so repetition is detected. */
export function replay(moves: readonly string[], fen: string = START_FEN): Chess {
  const chess = new Chess(fen)
  for (const m of moves) playUci(chess, m)
  return chess
}

export function outcomeOf(chess: Chess): Outcome | null {
  if (chess.isCheckmate()) return { result: winFor(opposite(chess.turn())), reason: 'checkmate' }
  if (chess.isStalemate()) return { result: '1/2-1/2', reason: 'stalemate' }
  if (chess.isInsufficientMaterial()) return { result: '1/2-1/2', reason: 'insufficient' }
  if (chess.isThreefoldRepetition()) return { result: '1/2-1/2', reason: 'threefold' }
  if (chess.isDrawByFiftyMoves()) return { result: '1/2-1/2', reason: 'fifty' }
  return null
}

export function destsOf(chess: Chess): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>()
  for (const m of chess.moves({ verbose: true })) {
    const list = dests.get(m.from) ?? []
    if (!list.includes(m.to)) list.push(m.to)
    dests.set(m.from, list)
  }
  return dests
}

export function isPromotion(chess: Chess, from: string, to: string): boolean {
  return chess.moves({ square: from as Square, verbose: true }).some((m) => m.to === to && !!m.promotion)
}

/** False for unreadable positions and ones where the side to move could take the king. */
export function isPlayableFen(fen: string): boolean {
  try {
    const chess = new Chess(fen)
    const king = chess.findPiece({ type: 'k', color: opposite(chess.turn()) })[0]
    return !!king && !chess.isAttacked(king, chess.turn())
  } catch { return false }
}

export function toSan(moves: readonly string[], fen?: string): string[] {
  return replay(moves, fen).history()
}

export interface PgnInput { moves: readonly string[]; white: string; black: string; result: string; date: string }

export function toPgn({ moves, white, black, result, date }: PgnInput): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  const tags = [['Event', 'Ô Cờ'], ['Date', date.slice(0, 10).replaceAll('-', '.')], ['White', white], ['Black', black], ['Result', result]]
  const body = toSan(moves).map((san, i) => (i % 2 ? san : `${i / 2 + 1}. ${san}`))
  return `${tags.map(([k, v]) => `[${k} "${esc(v!)}"]`).join('\n')}\n\n${[...body, result].join(' ')}\n`
}
