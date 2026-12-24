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

const apart = (a: string, b: string) => Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) + Math.abs(a.charCodeAt(1) - b.charCodeAt(1))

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
      <g className={wall[2] === 'v' ? 'bricks v' : 'bricks'}>{[0, 1, 2, 3].map((i) => <rect key={i} x={-long / 2 + (i * long) / 4 + .15} y={-thick / 2} width={long / 4 - .3} height={thick} rx=".8" />)}</g>
    </g>
  )
}

/** The pawn, also shown beside its player's name: a cap for Xanh, cat ears for Cam. Stands on the middle of its cell. */
export function Runner({ color }: { color: Color }) {
  return (
    <g className={`wl-pawn ${color}`} transform="translate(-6.2 -6.7) scale(.124)">
      <ellipse className="ground" cx="50" cy="91" rx="27" ry="6" />
      <ellipse className="dark" cx="38" cy="87" rx="10" ry="6" /><ellipse className="dark" cx="62" cy="87" rx="10" ry="6" />
      {color === 'w' ? <>
        <path d="M50 14C70 14 78 32 78 54C78 74 68 85 50 85S22 74 22 54C22 32 30 14 50 14Z" />
        <path className="side" d="M61 18C71 23 76 38 76 54C76 72 67 83 51 83.3C66 74 72 42 61 18Z" />
        <path className="wear" d="M24 36C24 18 36 8 50 8S76 18 76 36Q50 28 24 36Z" /><path className="wear" d="M18 38Q50 25 82 38Q84 44 78 43Q50 33 22 43Q16 44 18 38Z" />
      </> : <>
        <path d="M27 12Q24 11 24 15L23 40C22 45 22 50 22 54C22 74 32 85 50 85S78 74 78 54C78 50 78 45 77 40L76 15Q76 11 73 12L60 23Q50 20 40 23Z" />
        <path className="side" d="M74 14.5L75.5 40C78 60 73 83 51 83.3C68 74 72 45 64 23Z" />
        <path className="wear" d="M23 34Q50 42 77 34L77.5 42Q50 50 22.5 42Z" />
      </>}
      <ellipse className="belly" cx="50" cy="71" rx="14" ry="11" />
      <circle className="eye" cx="40" cy="51" r="4.6" /><circle className="eye" cx="60" cy="51" r="4.6" />
      <circle className="cheek" cx="32" cy="58" r="4" /><circle className="cheek" cx="68" cy="58" r="4" />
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

export function WallsBoard({ chess, orientation, movable, lastMove, onMove, marks: given, shapes, label, onRefuse }: WallsBoardProps) {
  const pos = chess as unknown as Walls
  // A move is a single place here, so what the other boards draw as an arrow is a mark.
  const marks = { ...Object.fromEntries((shapes ?? []).map((s) => [s.orig, s.brush === 'green' ? 'hint' : 'idea'])), ...given }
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
  // How the pawns got here from the position shown before: a step, or a jump the rival ducks under.
  const cellsNow = { w: pos.cell('w'), b: pos.cell('b') }
  const seen = useRef<{ fen: string; cells: Record<Color, string>; how: Partial<Record<Color, string>> }>({ fen, cells: cellsNow, how: {} })
  if (seen.current.fen !== fen) {
    const was = seen.current.cells, how: Partial<Record<Color, string>> = {}
    const moved = (['w', 'b'] as const).filter((c) => was[c] !== cellsNow[c])
    if (moved.length === 1) {
      const c = moved[0]!, rival = c === 'w' ? 'b' : 'w'
      const far = apart(was[c], cellsNow[c])
      if (far === 1) how[c] = 'hop'
      // Skipping through the move list also moves a pawn far, with nobody to jump over.
      else if (far === 2 && apart(was[c], cellsNow[rival]) === 1) { how[c] = 'jump'; how[rival] = 'duck' }
    }
    seen.current = { fen, cells: cellsNow, how }
  }
  const winner = pos.isGameOver() ? (['w', 'b'] as const).find((c) => cellsNow[c][1] === (c === 'w' ? '9' : '1')) : null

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
  const cells = Object.entries(marks).filter(([m]) => !isWall(m)), wallMarks = Object.entries(marks).filter(([m]) => isWall(m))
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
          const how = seen.current.how[c]
          return <g key={c} className={`wl-seat${how ? ` ${how}` : ''}${winner === c ? ' cheer' : ''}`} data-pawn={c} style={{ transform: `translate(${x + CELL / 2}px, ${y + CELL / 2}px)` }}><g className="body"><Runner color={c} /></g></g>
        })}
        {wall && <WallShape wall={wall} flip={flip} kind={why ? 'draft no' : 'draft'} />}
      </svg>
      <div className="tray">
        {wall ? <>
          {why && <p role="status">{WHY[why]}</p>}
          <button className="btn" onClick={() => put(spin(wall))}>Xoay</button>
          <button className="btn" onClick={() => setDraft(null)}>Bỏ</button>
          <button className="btn primary" disabled={!!why} onClick={() => { setDraft(null); onMove?.(wall) }}>Đặt tường</button>
        </> : mine && <p>{start ? <>Đích của bạn: hàng <strong className={`ink-${turn}`}>{turn === 'w' ? 'xanh' : 'cam'}</strong> phía {(turn === 'w') === !flip ? 'trên' : 'dưới'}. </> : null}{pos.left(turn) ? 'Chạm ô sáng để đi, chạm khe giữa các ô để đặt tường.' : 'Bạn đã hết tường: chạm một ô sáng để đi.'}</p>}
      </div>
    </div>
  )
}

/** Steps to go and walls left for both sides, the reader's own side first. */
export function WallsFacts({ chess, me }: { chess: Pos; me: Color }) {
  const pos = chess as unknown as Walls
  return (
    <ul className="facts" aria-label="Số bước tới đích và số tường còn lại">{[me, me === 'w' ? 'b' : 'w' as const].map((c) => {
      const steps = pos.distance(c as Color), walls = pos.left(c as Color)
      return <li key={c} className={!pos.isGameOver() && pos.turn() === c ? 'turn' : ''}><svg viewBox="-6 -6.4 12 12" aria-hidden="true"><Runner color={c as Color} /></svg><span><strong>{c === 'w' ? 'Xanh' : 'Cam'}</strong> {steps ? `${steps} bước` : 'tới đích'}, {walls ? `${walls} tường` : 'hết tường'}</span></li>
    })}</ul>
  )
}

export function WallsLeft({ chess, color }: { chess: Pos; color: Color }) {
  const left = (chess as unknown as Walls).left(color)
  return (
    <span className={`walls-left ink-${color}`} role="img" aria-label={`${color === 'w' ? 'Xanh' : 'Cam'} còn ${left} tường`} title={`Còn ${left} tường`}>
      <svg viewBox="-6 -6.4 12 12" aria-hidden="true"><Runner color={color} /></svg>
      <b>{left}</b><i aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <u key={i} className={i < left ? 'on' : ''} />)}</i>
    </span>
  )
}
