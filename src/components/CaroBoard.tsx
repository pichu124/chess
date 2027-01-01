import { useMemo, useRef, useState } from 'react'
import { type Caro, SIDE, nameOf, placeOf } from '../lib/caro'
import type { Color } from '../lib/game'
import type { Pos } from '../lib/rules'
import type { BoardProps } from './Board'
import { TypeMove } from './TypeMove'

const CELL = 10, LEFT = 6, TOP = 2.4, W = LEFT + SIDE * CELL + 2.4, H = TOP + SIDE * CELL + 6
/** Middle of a cell. Row 1 is at the bottom. */
const middle = (cell: string) => { const [x, y] = placeOf(cell); return [LEFT + x * CELL + CELL / 2, TOP + (SIDE - 1 - y) * CELL + CELL / 2] as const }

/** One mark as a pen draws it: X in two strokes, O in one round. */
export function Pen({ side }: { side: Color }) {
  return side === 'w'
    ? <g className="ca-pen x"><path pathLength="1" d="M-3-3.1C-1.3-1.6 1.2.9 3.1 3.1" /><path pathLength="1" d="M3-3.2C1.5-1.1-1 1.2-3.1 3" /></g>
    : <g className="ca-pen o"><path pathLength="1" d="M.7-3.4C-2-3.6-3.6-1.7-3.4.4-3.2 2.4-1.5 3.6.3 3.4 2.4 3.2 3.6 1.4 3.4-.5 3.2-2.3 1.8-3.4-.3-3.2" /></g>
}

/** Squared paper with a red margin. */
export function CaroPaper() {
  const lines = Array.from({ length: SIDE + 1 }, (_, i) => i * CELL)
  return (
    <svg className="ca-paper" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <path className="ca-fine" d={lines.slice(1).map((v) => `M${LEFT + v - 5} ${TOP}V${TOP + 150}M${LEFT} ${TOP + v - 5}H${LEFT + 150}`).join('')} />
      <path className="ca-rule" d={lines.map((v) => `M${LEFT + v} ${TOP}V${TOP + 150}M${LEFT} ${TOP + v}H${LEFT + 150}`).join('')} />
      <path className="ca-margin" d={`M${LEFT} 0V${H}`} />
      {lines.slice(1).map((v, i) => <g key={v}>
        <text x={LEFT + v - 5} y={H - 1.3} textAnchor="middle">{String.fromCharCode(97 + i)}</text>
        <text x={LEFT - 1.1} y={TOP + 150 - v + 6.4} textAnchor="end">{i + 1}</text>
      </g>)}
    </svg>
  )
}

export function CaroBoard({ chess, movable, lastMove, onMove, marks: given, shapes, label }: BoardProps) {
  const pos = chess as Caro, id = pos.fen(), turn = pos.turn(), over = pos.isGameOver()
  const mine = !!movable && (movable === 'both' || movable === turn) && !over
  const host = useRef<HTMLDivElement>(null)
  /** Cells on a phone are smaller than a fingertip, so a touch only pencils the mark in. */
  const [draft, setDraft] = useState<{ id: string; cell: string } | null>(null)
  const cell = mine && draft?.id === id ? draft.cell : null
  const press = useRef<{ x: number; y: number; id: string } | null>(null)
  const marks = { ...Object.fromEntries((shapes ?? []).map((s) => [s.orig, s.brush === 'green' ? 'hint' : 'idea'])), ...given }
  const stones = useMemo(() => (['w', 'b'] as const).flatMap((side) => pos.stones(side).map((at) => ({ at, side }))), [id])
  const row = useMemo(() => pos.row(), [id])
  const play = (c: string) => { setDraft(null); onMove?.(c) }

  const up = (e: React.PointerEvent) => {
    const p = press.current, box = host.current!.getBoundingClientRect()
    press.current = null
    if (!p || !mine || !e.isPrimary || p.id !== id || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 12) return
    const x = Math.floor((((e.clientX - box.left) / box.width) * W - LEFT) / CELL), y = SIDE - 1 - Math.floor((((e.clientY - box.top) / box.height) * H - TOP) / CELL)
    if (x < 0 || y < 0 || x >= SIDE || y >= SIDE) return setDraft(null)
    const at = nameOf(x, y)
    if (!pos.free(at)) return setDraft(null)
    if (e.pointerType === 'mouse' || at === cell) play(at); else setDraft({ id, cell: at })
  }
  const ends = row.length ? [row[0]!, row.at(-1)!].map(middle) : null
  return (
    <div className="caro" role="group" aria-label={label ?? 'Bàn cờ caro'}>
      <div ref={host} className={`board ca board-ground${mine ? ` live turn-${turn}` : ''}`} onPointerDown={(e) => { if (e.isPrimary && e.button === 0) press.current = { x: e.clientX, y: e.clientY, id } }} onPointerUp={up} onPointerCancel={() => { press.current = null }}>
        <CaroPaper />
        <svg className="ca-ink" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          {lastMove && stones.some((s) => s.at === lastMove) && <rect className="ca-last" x={middle(lastMove)[0] - 4.7} y={middle(lastMove)[1] - 4.7} width="9.4" height="9.4" rx="1" />}
          {stones.map(({ at, side }) => { const [x, y] = middle(at); return <g key={at} data-stone={at} data-side={side} className={at === lastMove ? 'ca-new' : undefined} transform={`translate(${x} ${y})`}><Pen side={side} /></g> })}
          {Object.entries(marks).map(([m, kind]) => { const [x, y] = middle(m); return <rect key={m} data-mark={m} className={`ca-mark ${kind}`} x={x - 4.6} y={y - 4.6} width="9.2" height="9.2" rx="1.6" /> })}
          {ends && <path className={`ca-strike ${turn === 'w' ? 'o' : 'x'}`} pathLength="1" d={`M${ends[0]!.join(' ')}L${ends[1]!.join(' ')}`} />}
          {cell && <g className="ca-draft" data-draft={cell} transform={`translate(${middle(cell).join(' ')})`}><rect x="-4.7" y="-4.7" width="9.4" height="9.4" rx="1" /><Pen side={turn} /></g>}
        </svg>
      </div>
      {onMove && !over && <TypeMove pos={pos} mine={mine} example="h8" onMove={play} />}
      <div className="tray">{cell
        ? <><button className="btn" onClick={() => setDraft(null)}>Bỏ</button><button className="btn primary" onClick={() => play(cell)}>Đánh ô {cell}</button></>
        : mine && <p>Bạn đánh <strong className={`ca-word ${turn === 'w' ? 'x' : 'o'}`}>{turn === 'w' ? 'X' : 'O'}</strong>. {stones.length < 2 ? 'Năm quân liền nhau là thắng, bị chặn hai đầu thì không tính.' : 'Chạm một ô trống.'}</p>}</div>
    </div>
  )
}

export function CaroMark({ color }: { chess: Pos; color: Color }) {
  return <span className="ca-badge" role="img" aria-label={color === 'w' ? 'Quân X' : 'Quân O'}><svg viewBox="-5 -5 10 10" aria-hidden="true"><Pen side={color} /></svg></span>
}
