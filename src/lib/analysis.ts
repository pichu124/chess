import type { Chess, Move } from 'chess.js'
import type { Engine } from './engine'
import { type Color, playUci, replay } from './game'
import { type Opening, type OpeningBook, bookKey, findOpening } from './openings'

export type Quality = 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'book' | 'forced' | 'inaccuracy' | 'mistake' | 'blunder'
export interface Eval { cp: number | null; mate: number | null }
export interface MoveReport {
  uci: string; san: string; color: Color; quality: Quality; accuracy: number
  best: string; bestSan: string
  /** From White's side. `mate: 0` means the position is checkmate. */
  evalAfter: Eval
  winWhite: number
}
export interface GameReport { moves: MoveReport[]; accuracy: { w: number | null; b: number | null }; opening: Opening | null }
export type Searcher = Pick<Engine, 'search'>

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** Expected score in percent for the side the score belongs to (curve published by Lichess). */
export function winPercent({ cp, mate }: Eval): number {
  const v = mate !== null ? Math.sign(mate) * 1000 : clamp(cp ?? 0, -1000, 1000)
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * v)) - 1)
}

export function moveAccuracy(before: number, after: number): number {
  if (after >= before) return 100
  return clamp(103.1668 * Math.exp(-0.04354 * (before - after)) - 3.1669, 0, 100)
}

/** Mean pulled towards the worst moves, so one blunder is not hidden by easy moves. */
export function gameAccuracy(list: number[]): number | null {
  if (!list.length) return null
  const mean = list.reduce((a, b) => a + b, 0) / list.length
  const harmonic = list.length / list.reduce((a, b) => a + 1 / Math.max(b, 1), 0)
  return Math.round(((mean + harmonic) / 2) * 10) / 10
}

export interface QualityInput {
  before: number; after: number; second: number | null
  isBest: boolean; inBook: boolean; onlyMove: boolean; sacrifice: boolean
  /** A recapture, or taking something undefended: right, but easy to see. */
  obvious: boolean
}
export function classify({ before, after, second, isBest, inBook, onlyMove, sacrifice, obvious }: QualityInput): Quality {
  if (inBook) return 'book'
  if (onlyMove) return 'forced'
  const loss = before - after
  if (isBest || loss <= 0) {
    if (sacrifice && after >= 45) return 'brilliant'
    if (!obvious && second !== null && before - second >= 15 && before >= 40) return 'great'
    return 'best'
  }
  if (loss < 2) return 'excellent'
  if (loss < 5) return 'good'
  if (loss < 10) return 'inaccuracy'
  if (loss < 20) return 'mistake'
  return 'blunder'
}

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

/** True when the moved piece can be taken for a clear material loss. */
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

export interface AnalyseOptions {
  book: OpeningBook; fen?: string; depth?: number; signal?: AbortSignal; onProgress?: (fraction: number) => void
}

export async function analyseGame(moves: readonly string[], engine: Searcher, opts: AnalyseOptions): Promise<GameReport> {
  const { book, fen, depth = 13, signal, onProgress } = opts
  const chess = replay([], fen)
  const reports: MoveReport[] = []
  const lookup = (n: number) => engine.search({ fen, moves: moves.slice(0, n) }, { depth, multipv: 2, signal })

  let current = moves.length ? await lookup(0) : null
  for (let i = 0; i < moves.length; i++) {
    const color = chess.turn()
    const legal = chess.moves().length
    const [first, second] = current!.lines
    const best = current!.best
    const before = first ? winPercent(first) : 50
    const bestSan = best ? replay([best], chess.fen()).history()[0]! : ''
    const move = playUci(chess, moves[i]!)

    let evalMover: Eval
    let after: number
    let next: typeof current = null
    if (chess.isCheckmate()) { evalMover = { cp: null, mate: 0 }; after = 100 }
    else if (chess.isDraw() && !chess.isThreefoldRepetition() || chess.isStalemate()) { evalMover = { cp: 0, mate: null }; after = 50 }
    else {
      next = await lookup(i + 1)
      const l = next.lines[0]
      evalMover = l ? { cp: l.cp === null ? null : -l.cp, mate: l.mate === null ? null : -l.mate } : { cp: 0, mate: null }
      after = winPercent(evalMover)
    }
    const obvious = !!move.captured && (moves[i - 1]?.slice(2, 4) === move.to || !chess.attackers(move.to, chess.turn()).length)
    const isBest = moves[i] === best || chess.isCheckmate()
    const quality = classify({
      before, after: isBest ? Math.max(after, before) : after, second: second ? winPercent(second) : null, isBest,
      inBook: !fen && !!book[bookKey(chess)], onlyMove: legal === 1, sacrifice: isBest && !chess.isCheckmate() && isSacrifice(chess, move), obvious,
    })
    const sign = color === 'w' ? 1 : -1
    const flip = (v: number | null) => (v === null ? null : v * sign || 0)
    reports.push({
      uci: moves[i]!, san: move.san, color, quality, best, bestSan,
      accuracy: isBest || quality === 'book' ? 100 : moveAccuracy(before, after),
      evalAfter: { cp: flip(evalMover.cp), mate: flip(evalMover.mate) }, winWhite: color === 'w' ? after : 100 - after,
    })
    onProgress?.((i + 1) / moves.length)
    current = next ?? current
  }
  const of = (c: Color) => gameAccuracy(reports.filter((r) => r.color === c).map((r) => r.accuracy))
  return { moves: reports, accuracy: { w: of('w'), b: of('b') }, opening: fen ? null : findOpening(moves, book) }
}
