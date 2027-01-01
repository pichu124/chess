import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Chess } from 'chess.js'
import { Chessground } from 'chessground'
import type { Api } from 'chessground/api'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import { type Color, destsOf, isPromotion } from '../lib/game'
import { still } from '../lib/pace'
import { TypeMove } from './TypeMove'
import type { Pos } from '../lib/rules'

const full = (c: Color) => (c === 'w' ? 'white' : 'black')
const PIECES = [['q', 'queen', 'Hậu'], ['n', 'knight', 'Mã'], ['r', 'rook', 'Xe'], ['b', 'bishop', 'Tượng']] as const

export interface BoardProps {
  chess: Pos
  orientation: Color
  /** Side the person may move, or null for a board that is only shown. */
  movable: Color | 'both' | null
  lastMove?: string
  onMove?: (uci: string) => void
  shapes?: DrawShape[]
  marks?: Record<string, string>
  label?: string
  /** Told when the person tries something the rules refuse. */
  onRefuse?: (move: string, why: string) => void
}

export function Board({ chess: position, orientation, movable, lastMove, onMove, shapes, marks, label }: BoardProps) {
  const chess = position as Chess
  const host = useRef<HTMLDivElement>(null)
  const api = useRef<Api>(null)
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null)
  const [, resync] = useState(0)
  const latest = useRef({ chess, onMove })
  latest.current = { chess, onMove }
  const fen = chess.fen()

  // A layout effect, so the board exists before the one below gives it its first position.
  useLayoutEffect(() => {
    api.current = Chessground(host.current!, {
      animation: { duration: still() ? 0 : 240 },
      premovable: { enabled: false }, draggable: { showGhost: true },
      movable: { free: false, events: { after: (from, to) => {
        if (isPromotion(latest.current.chess, from, to)) setPromo({ from, to })
        else latest.current.onMove?.(from + to)
        // The parent decides whether the move stands, so always redraw from its position.
        resync((n) => n + 1)
      } } },
    })
    return () => api.current?.destroy()
  }, [])

  useEffect(() => { setPromo(null) }, [fen, movable])

  // Runs on every render: chessground keeps its own piece state and must follow ours.
  useLayoutEffect(() => {
    if (!api.current || promo) return
    const turn = chess.turn()
    const mine = movable && (movable === 'both' || movable === turn)
    api.current.set({
      fen, orientation: full(orientation), turnColor: full(turn), check: chess.inCheck(),
      lastMove: lastMove ? [lastMove.slice(0, 2) as Key, lastMove.slice(2, 4) as Key] : [],
      viewOnly: !movable,
      highlight: { custom: new Map(Object.entries(marks ?? {})) as Map<Key, string> },
      movable: { color: mine ? full(turn) : undefined, dests: mine ? destsOf(chess) : new Map() },
      drawable: { enabled: !!movable, autoShapes: shapes ?? [] },
    })
  })

  const file = promo ? promo.to.charCodeAt(0) - 97 : 0
  return (
    <div className="board" role="group" aria-label={label ?? 'Bàn cờ'}
      data-check={chess.inCheck() && !chess.isCheckmate() ? chess.turn() : undefined} data-mate={chess.isCheckmate() ? chess.turn() : undefined}>
      <div ref={host} className="board-ground" />
      {onMove && !chess.isGameOver() && <TypeMove pos={chess} mine={!!movable && (movable === 'both' || movable === chess.turn())} example="e2e4" onMove={onMove} />}
      {promo && (
        <div className="promo" onClick={() => setPromo(null)}>
          <div className="promo-row cg-wrap" style={{ left: `${Math.min(4, Math.max(0, (orientation === 'w' ? file : 7 - file) - 1)) * 12.5}%` }}>
            {PIECES.map(([key, role, name]) => (
              <button key={key} aria-label={`Phong ${name}`} onClick={(e) => { e.stopPropagation(); setPromo(null); onMove?.(promo.from + promo.to + key) }}>
                <piece className={`${role} ${full(chess.turn())}`} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX { interface IntrinsicElements { piece: React.HTMLAttributes<HTMLElement> } }
}
