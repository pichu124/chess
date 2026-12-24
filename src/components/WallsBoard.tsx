import { useRef, useState } from 'react'
import type { Color } from '../lib/game'
import type { Pos } from '../lib/rules'
import { type WallProblem, type Walls, isWall } from '../lib/walls'
import type { BoardProps } from './Board'

const CELL = 10, GAP = 2.6, PITCH = CELL + GAP, EDGE = 2.4, SIZE = 9 * CELL + 8 * GAP + 2 * EDGE
const LETTERS = 'abcdefghi'
const WHY: Record<WallProblem, string> = {
  blocked: 'Chỗ này vướng bức tường khác.', sealed: 'Không được bịt kín đường về đích của ai.', 'none-left': 'Bạn đã dùng hết tường.',
}
const spin = (wall: string) => wall.slice(0, 2) + (wall[2] === 'h' ? 'v' : 'h')

/** Column and row of a cell's top left corner on screen. */
const corner = (cell: string, flip: boolean) => {
  const x = cell.charCodeAt(0) - 97, y = Number(cell[1]) - 1
  return [EDGE + (flip ? 8 - x : x) * PITCH, EDGE + (flip ? y : 8 - y) * PITCH] as const
}
function WallShape({ wall, flip, kind }: { wall: string; flip: boolean; kind: string }) {
  // The corner this wall is centred on.
  const x = wall.charCodeAt(0) - 97, y = Number(wall[1]) - 1
  const cx = EDGE + (flip ? 7 - x : x) * PITCH + CELL + GAP / 2, cy = EDGE + (flip ? y : 7 - y) * PITCH + CELL + GAP / 2
  const long = 2 * CELL + GAP, thick = GAP + .9
  return (
    <g className={`wl-wall ${kind}`} data-wall={kind === 'up' || kind === 'up last' ? wall : undefined} transform={`translate(${cx} ${cy})${wall[2] === 'v' ? ' rotate(90)' : ''}`}>
      <rect x={-long / 2} y={-thick / 2} width={long} height={thick} rx=".8" />
      <path d={`M${-long / 4} ${-thick / 2}v${thick}M0 ${-thick / 2}v${thick}M${long / 4} ${-thick / 2}v${thick}`} />
    </g>
  )
}

/** The pawn, also shown beside its player's name. */
export function Runner({ color }: { color: Color }) {
  return (
    <g className={`wl-pawn ${color}`}>
      <path d="M-2.9 3.8q0-3.4 1.5-4.4h2.8q1.5 1 1.5 4.4z" /><circle cy="-1.3" r="2.9" />
      <circle className="eye" cx="-1" cy="-1.5" r=".5" /><circle className="eye" cx="1" cy="-1.5" r=".5" />
    </g>
  )
}

/** The bare garden, goal rows tinted in their owner's colour. */
export function WallsGround({ flip = false }: { flip?: boolean }) {
  return <>{Array.from({ length: 81 }, (_, i) => {
    const cell = LETTERS[i % 9]! + (Math.floor(i / 9) + 1), [x, y] = corner(cell, flip)
    return <rect key={cell} className={`wl-cell${i >= 72 ? ' goal-w' : i < 9 ? ' goal-b' : ''}`} x={x} y={y} width={CELL} height={CELL} rx="1.5" />
  })}</>
}
export const WALLS_VIEW = `0 0 ${SIZE} ${SIZE}`

export interface WallsBoardProps extends BoardProps {
  /** Told when the person tries a wall that the rules refuse. */
  onRefuse?: (wall: string, why: WallProblem) => void
}

export function WallsBoard({ chess, orientation, movable, lastMove, onMove, marks, label, onRefuse }: WallsBoardProps) {
  const pos = chess as unknown as Walls
  const host = useRef<SVGSVGElement>(null)
  const fen = pos.fen()
  const [draft, setDraft] = useState<{ fen: string; wall: string } | null>(null)
  const press = useRef<{ x: number; y: number; moved: boolean; fresh: boolean; step?: string } | null>(null)
  const turn = pos.turn(), flip = orientation === 'b'
  const mine = !!movable && (movable === 'both' || movable === turn) && !pos.isGameOver()
  const steps = mine ? pos.steps() : []
  const wall = mine && draft?.fen === fen ? draft.wall : null
  const why = wall && pos.wallProblem(wall)
  const start = pos.history().length < 2

  const point = (e: React.PointerEvent) => {
    const box = host.current!.getBoundingClientRect()
    return [((e.clientX - box.left) / box.width) * SIZE - EDGE, ((e.clientY - box.top) / box.height) * SIZE - EDGE] as const
  }
  /** The wall nearest a point; `way` keeps its direction while sliding. */
  const wallAt = (px: number, py: number, way?: string) => {
    const near = (p: number) => Math.min(7, Math.max(0, Math.round((p - CELL - GAP / 2) / PITCH)))
    const cx = near(px), cy = near(py)
    const dx = Math.abs(px - (cx * PITCH + CELL + GAP / 2)), dy = Math.abs(py - (cy * PITCH + CELL + GAP / 2))
    return LETTERS[flip ? 7 - cx : cx]! + ((flip ? cy : 7 - cy) + 1) + (way ?? (dx < dy ? 'v' : 'h'))
  }
  /** The lit cell under a point, leaving out its rim so a finger aimed at a gap never moves the pawn. */
  const stepAt = (px: number, py: number) => steps.find((s) => {
    const [x, y] = corner(s, flip)
    return Math.abs(px + EDGE - x - CELL / 2) < CELL * .36 && Math.abs(py + EDGE - y - CELL / 2) < CELL * .36
  })
  const put = (w: string) => {
    setDraft({ fen, wall: w })
    const problem = pos.wallProblem(w)
    if (problem && w !== wall) onRefuse?.(w, problem)
  }

  const down = (e: React.PointerEvent) => {
    if (!mine || e.button !== 0 || !e.isPrimary) return
    const [x, y] = point(e), step = stepAt(x, y)
    host.current!.setPointerCapture(e.pointerId)
    press.current = { x, y, moved: false, fresh: false, step }
    if (step) return
    const at = wallAt(x, y)
    if (wall && at.slice(0, 2) === wall.slice(0, 2)) return
    press.current.fresh = true
    // Where only the other direction fits, start with that one.
    put(pos.wallProblem(at) === 'blocked' && !pos.wallProblem(spin(at)) ? spin(at) : at)
  }
  const move = (e: React.PointerEvent) => {
    const p = press.current
    if (!p || !e.isPrimary) return
    const [x, y] = point(e)
    if (!p.moved && Math.hypot(x - p.x, y - p.y) < 3) return
    p.moved = true
    if (!wall) return
    const at = wallAt(x, y, wall[2])
    if (at !== wall) put(at)
  }
  const up = (e: React.PointerEvent) => {
    if (!e.isPrimary) return
    const p = press.current
    press.current = null
    if (!p || p.moved || p.fresh) return
    // Moving waits for the finger to lift where it landed, so a slip or a scroll never plays a move.
    // While a wall is being placed, a tap on a lit cell only puts the wall away.
    if (!wall) { if (p.step) onMove?.(p.step) } else if (p.step) setDraft(null); else put(spin(wall))
  }
  /** The browser took the gesture over to scroll the page. */
  const cancel = () => { if (press.current?.fresh) setDraft(null); press.current = null }

  const standing = pos.walls(), latest = lastMove && isWall(lastMove) ? lastMove : null
  const cells = Object.entries(marks ?? {}).filter(([m]) => !isWall(m)), wallMarks = Object.entries(marks ?? {}).filter(([m]) => isWall(m))
  const from = lastMove && !isWall(lastMove) ? lastMove : null
  return (
    <div className="walls" role="group" aria-label={label ?? 'Bàn cờ Vượt Tường'}>
      <svg ref={host} className={`board wl board-ground orientation-${flip ? 'black' : 'white'}${mine ? ' live' : ''}${wall ? ' placing' : ''}`} viewBox={WALLS_VIEW}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
        <WallsGround flip={flip} />
        {from && <rect className="wl-last" x={corner(from, flip)[0]} y={corner(from, flip)[1]} width={CELL} height={CELL} rx="1.5" />}
        {steps.map((s) => <g key={s} className={`wl-step${wall ? ' idle' : ''}`} data-step={s} transform={`translate(${corner(s, flip).join(' ')})`}><rect width={CELL} height={CELL} rx="1.5" /><circle cx={CELL / 2} cy={CELL / 2} r="1.5" /></g>)}
        {cells.map(([c, kind]) => <rect key={c} className={`wl-mark ${kind}`} x={corner(c, flip)[0] + .5} y={corner(c, flip)[1] + .5} width={CELL - 1} height={CELL - 1} rx="1.2" />)}
        {standing.map((w) => <WallShape key={w} wall={w} flip={flip} kind={w === latest ? 'up last' : 'up'} />)}
        {wallMarks.map(([w, kind]) => <WallShape key={w} wall={w} flip={flip} kind={`mark ${kind}`} />)}
        {(['w', 'b'] as const).map((c) => {
          const [x, y] = corner(pos.cell(c), flip)
          return <g key={c} className="wl-seat" data-pawn={c} style={{ transform: `translate(${x + CELL / 2}px, ${y + CELL / 2}px)` }}><Runner color={c} /></g>
        })}
        {wall && <WallShape wall={wall} flip={flip} kind={why ? 'draft no' : 'draft'} />}
      </svg>
      <div className="tray">
        {wall ? <>
          {why && <p role="status">{WHY[why]}</p>}
          <button className="btn" onClick={() => put(spin(wall))}>Xoay</button>
          <button className="btn" onClick={() => setDraft(null)}>Bỏ</button>
          <button className="btn primary" disabled={!!why} onClick={() => { setDraft(null); onMove?.(wall) }}>Đặt tường</button>
        </> : mine && <p>{start ? <>Đích của bạn: hàng <strong className={`ink-${turn}`}>{turn === 'w' ? 'xanh' : 'cam'}</strong> phía {(turn === 'w') === !flip ? 'trên' : 'dưới'}. </> : null}Chạm ô sáng để đi, chạm khe giữa các ô để đặt tường.</p>}
      </div>
    </div>
  )
}

export function WallsLeft({ chess, color }: { chess: Pos; color: Color }) {
  const left = (chess as unknown as Walls).left(color)
  return (
    <span className={`walls-left ink-${color}`} role="img" aria-label={`${color === 'w' ? 'Xanh' : 'Cam'} còn ${left} tường`} title={`Còn ${left} tường`}>
      <svg viewBox="-5 -5 10 10" aria-hidden="true"><Runner color={color} /></svg>
      <b>{left}</b><i aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <u key={i} className={i < left ? 'on' : ''} />)}</i>
    </span>
  )
}
