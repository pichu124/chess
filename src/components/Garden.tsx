import { useRef, useState } from 'react'
import { type WallProblem, isWall } from '../lib/walls'

const CELL = 10, GAP = 2.6, PITCH = CELL + GAP, EDGE = 2.4, SIZE = 9 * CELL + 8 * GAP + 2 * EDGE
const LETTERS = 'abcdefghi'
const WHY: Record<WallProblem, string> = {
  blocked: 'Chỗ này vướng bức tường khác.', sealed: 'Không được bịt kín đường về đích của ai.', 'none-left': 'Bạn đã dùng hết tường.',
}
const spin = (wall: string) => wall.slice(0, 2) + (wall[2] === 'h' ? 'v' : 'h')
const apart = (a: string, b: string) => Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) + Math.abs(a.charCodeAt(1) - b.charCodeAt(1))

/** Quarter turns that bring a side to the bottom: 0 row 1, 1 column a, 2 row 9, 3 column i. */
export type Quarter = 0 | 1 | 2 | 3
/** A column and a row, both counted from the bottom left, after some quarter turns. */
const turned = (x: number, y: number, quarter: number, max: number): [number, number] => {
  const q = (quarter + 4) % 4
  return q === 0 ? [x, y] : q === 1 ? [max - y, x] : q === 2 ? [max - x, max - y] : [y, max - x]
}
/** Top left corner of a cell on screen. */
const corner = (cell: string, quarter: Quarter) => {
  const [x, up] = turned(cell.charCodeAt(0) - 97, Number(cell[1]) - 1, quarter, 8)
  return [EDGE + x * PITCH, EDGE + (8 - up) * PITCH] as const
}
function WallShape({ wall, quarter, kind }: { wall: string; quarter: Quarter; kind: string }) {
  const [x, up] = turned(wall.charCodeAt(0) - 97, Number(wall[1]) - 1, quarter, 7)
  const cx = EDGE + x * PITCH + CELL + GAP / 2, cy = EDGE + (7 - up) * PITCH + CELL + GAP / 2
  const long = 2 * CELL + GAP, thick = GAP + .9, tall = (wall[2] === 'v') === !(quarter % 2)
  return (
    <g className={`wl-wall ${kind}`} data-wall={kind === 'up' || kind === 'up last' ? wall : undefined} transform={`translate(${cx} ${cy})${tall ? ' rotate(90)' : ''}`}>
      <g className={tall ? 'bricks v' : 'bricks'}>{[0, 1, 2, 3].map((i) => <rect key={i} x={-long / 2 + (i * long) / 4 + .15} y={-thick / 2} width={long / 4 - .3} height={thick} rx=".8" />)}</g>
    </g>
  )
}

/** Who a pawn is: Xanh with a cap, Cam the cat, Tím the rabbit, Hồng the pig. */
export type Look = 'w' | 'b' | 'r' | 'p'

/** The pawn, also shown beside its player's name. Stands on the middle of its cell. */
export function Runner({ color }: { color: Look }) {
  return (
    <g className={`wl-pawn ${color}`} transform="translate(-6.2 -6.7) scale(.124)">
      <ellipse className="ground" cx="50" cy="91" rx="27" ry="6" />
      <ellipse className="dark" cx="38" cy="87" rx="10" ry="6" /><ellipse className="dark" cx="62" cy="87" rx="10" ry="6" />
      {color === 'w' ? <>
        <path d="M50 14C70 14 78 32 78 54C78 74 68 85 50 85S22 74 22 54C22 32 30 14 50 14Z" />
        <path className="side" d="M61 18C71 23 76 38 76 54C76 72 67 83 51 83.3C66 74 72 42 61 18Z" />
        <path className="wear" d="M24 36C24 18 36 8 50 8S76 18 76 36Q50 28 24 36Z" /><path className="wear" d="M18 38Q50 25 82 38Q84 44 78 43Q50 33 22 43Q16 44 18 38Z" />
      </> : color === 'r' ? <>
        <path d="M33 30C24 20 22 2 30 1C39 0 43 14 43 25L57 25C57 14 61 0 70 1C78 2 76 20 67 30C76 36 78 45 78 56C78 75 68 85 50 85S22 75 22 56C22 45 24 36 33 30Z" />
        <path className="side" d="M66 31C74 37 76 46 76 56C76 73 67 83 51 83.3C66 74 72 48 66 31Z" />
        <path className="wear" d="M33 21C28 14 28 6 31 6C35 6 37 14 37.5 21Z" /><path className="wear" d="M67 21C72 14 72 6 69 6C65 6 63 14 62.5 21Z" />
        <path className="tooth" d="M46.5 61H53.5V67H46.5Z" />
      </> : color === 'p' ? <>
        <path d="M24 15C31 12 38 16 41 20Q50 18 59 20C62 16 69 12 76 15C78 24 76 31 73 35C77 41 78 48 78 55C78 75 68 85 50 85S22 75 22 55C22 48 23 41 27 35C24 31 22 24 24 15Z" />
        <path className="side" d="M72 36C75 42 76 48 76 55C76 72 67 83 51 83.3C66 74 73 55 72 36Z" />
        <path className="wear" d="M28 19C33 18 36 21 37 24L30 30C28 27 27 23 28 19Z" /><path className="wear" d="M72 19C67 18 64 21 63 24L70 30C72 27 73 23 72 19Z" />
      </> : <>
        <path d="M27 12Q24 11 24 15L23 40C22 45 22 50 22 54C22 74 32 85 50 85S78 74 78 54C78 50 78 45 77 40L76 15Q76 11 73 12L60 23Q50 20 40 23Z" />
        <path className="side" d="M74 14.5L75.5 40C78 60 73 83 51 83.3C68 74 72 45 64 23Z" />
        <path className="wear" d="M23 34Q50 42 77 34L77.5 42Q50 50 22.5 42Z" />
      </>}
      <ellipse className="belly" cx="50" cy="71" rx="14" ry="11" />
      <circle className="eye" cx="40" cy="51" r="4.6" /><circle className="eye" cx="60" cy="51" r="4.6" />
      <circle className="cheek" cx="32" cy="58" r="4" /><circle className="cheek" cx="68" cy="58" r="4" />
      {color === 'p' && <><ellipse className="wear" cx="50" cy="60" rx="9" ry="6.5" /><circle className="eye" cx="46.7" cy="60" r="1.9" /><circle className="eye" cx="53.3" cy="60" r="1.9" /></>}
    </g>
  )
}

/** The bare garden, far edges tinted in the colour of whoever has to get there. */
export function WallsGround({ quarter = 0, four = false }: { quarter?: Quarter; four?: boolean }) {
  return <>{Array.from({ length: 81 }, (_, i) => {
    const x = i % 9, y = Math.floor(i / 9), cell = LETTERS[x]! + (y + 1), [left, top] = corner(cell, quarter)
    const goals: Look[] = [...(y === 8 ? ['w' as const] : []), ...(y === 0 ? ['b' as const] : []), ...(four && x === 8 ? ['r' as const] : []), ...(four && x === 0 ? ['p' as const] : [])]
    const box = { x: left, y: top, width: CELL, height: CELL, rx: 1.5 }
    return <g key={cell}>
      <rect className={`wl-cell${goals[0] ? ` goal-${goals[0]}` : ''}`} {...box} />
      {/* A corner belongs to two of them. */}
      {goals[1] && <rect className={`wl-cell goal-${goals[1]}`} {...box} width={CELL / 2} />}
    </g>
  })}</>
}
export const WALLS_VIEW = `0 0 ${SIZE} ${SIZE}`

export interface GardenProps {
  /** Changes with every position. */
  id: string
  quarter: Quarter
  four?: boolean
  pawns: { look: Look; cell: string; cheer?: boolean }[]
  walls: string[]
  /** Where the person may step; empty when it is not their turn. */
  steps: string[]
  mine: boolean
  wallProblem: (wall: string) => WallProblem | null
  lastMove?: string
  /** Cells and walls to highlight. */
  marks?: Record<string, string>
  onMove?: (move: string) => void
  /** Told when the person tries a wall that the rules refuse. */
  onRefuse?: (wall: string, why: WallProblem) => void
  label?: string
  /** What to say under the board while no wall is being placed. */
  children?: React.ReactNode
  /** The field to type a move in. */
  type?: React.ReactNode
}

/** The board of Vượt Tường, for two or four, with all touching and drawing. */
export function Garden({ id, quarter, four, pawns, walls, steps, mine, wallProblem, lastMove, marks = {}, onMove, onRefuse, label, children, type }: GardenProps) {
  const host = useRef<SVGSVGElement>(null)
  const [draft, setDraft] = useState<{ id: string; wall: string } | null>(null)
  const press = useRef<{ x: number; y: number; moved: boolean; fresh: boolean; id: string; step?: string } | null>(null)
  const wall = mine && draft?.id === id ? draft.wall : null
  const why = wall && wallProblem(wall)
  // How the pawns got here from the position shown before: a step, or a jump the one in between ducks under.
  const seen = useRef<{ id: string; pawns: GardenProps['pawns']; how: Partial<Record<Look, string>> }>({ id, pawns, how: {} })
  if (seen.current.id !== id) {
    const was = (l: Look) => seen.current.pawns.find((p) => p.look === l)?.cell, how: Partial<Record<Look, string>> = {}
    const moved = pawns.filter((p) => was(p.look) && was(p.look) !== p.cell)
    if (moved.length === 1) {
      const { look, cell } = moved[0]!, from = was(look)!, far = apart(from, cell)
      const under = pawns.find((p) => p.look !== look && apart(from, p.cell) === 1 && apart(p.cell, cell) === 1)
      if (far === 1) how[look] = 'hop'
      // Skipping through the move list also moves a pawn far, with nobody to jump over.
      else if (far === 2 && under) { how[look] = 'jump'; how[under.look] = 'duck' }
    }
    seen.current = { id, pawns, how }
  }

  const point = (e: React.PointerEvent) => {
    const box = host.current!.getBoundingClientRect()
    return [((e.clientX - box.left) / box.width) * SIZE - EDGE, ((e.clientY - box.top) / box.height) * SIZE - EDGE] as const
  }
  /** The wall nearest a point; `way` keeps its direction while sliding. */
  const wallAt = (px: number, py: number, way?: string) => {
    const near = (p: number) => Math.min(7, Math.max(0, Math.round((p - CELL - GAP / 2) / PITCH)))
    const cx = near(px), cy = near(py)
    const dx = Math.abs(px - (cx * PITCH + CELL + GAP / 2)), dy = Math.abs(py - (cy * PITCH + CELL + GAP / 2))
    const [x, y] = turned(cx, 7 - cy, -quarter, 7)
    return LETTERS[x]! + (y + 1) + (way ?? ((dx < dy) === !(quarter % 2) ? 'v' : 'h'))
  }
  /** The lit cell under a point, leaving out its rim so a finger aimed at a gap never moves the pawn. */
  const stepAt = (px: number, py: number) => steps.find((s) => {
    const [x, y] = corner(s, quarter)
    return Math.abs(px + EDGE - x - CELL / 2) < CELL * .36 && Math.abs(py + EDGE - y - CELL / 2) < CELL * .36
  })
  const put = (w: string) => {
    setDraft({ id, wall: w })
    const problem = wallProblem(w)
    if (problem && w !== wall) onRefuse?.(w, problem)
  }

  const down = (e: React.PointerEvent) => {
    if (!mine || e.button !== 0 || !e.isPrimary) return
    const [x, y] = point(e), step = stepAt(x, y)
    host.current!.setPointerCapture(e.pointerId)
    press.current = { x, y, moved: false, fresh: false, id, step }
    if (step) return
    const at = wallAt(x, y)
    if (wall && at.slice(0, 2) === wall.slice(0, 2)) return
    press.current.fresh = true
    // Where only the other direction fits, start with that one.
    put(wallProblem(at) === 'blocked' && !wallProblem(spin(at)) ? spin(at) : at)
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
    // The turn may have run out between pressing and lifting.
    if (!p || p.moved || p.fresh || !mine || p.id !== id) return
    // Moving waits for the finger to lift where it landed, so a slip or a scroll never plays a move.
    // While a wall is being placed, a tap on a lit cell only puts the wall away.
    if (!wall) { if (p.step) onMove?.(p.step) } else if (p.step) setDraft(null); else put(spin(wall))
  }
  /** The browser took the gesture over to scroll the page. */
  const cancel = () => { if (press.current?.fresh) setDraft(null); press.current = null }

  const latest = lastMove && isWall(lastMove) ? lastMove : null
  const cells = Object.entries(marks).filter(([m]) => !isWall(m)), wallMarks = Object.entries(marks).filter(([m]) => isWall(m))
  const from = lastMove && /^[a-i][1-9]$/.test(lastMove) ? lastMove : null
  return (
    <div className="walls" role="group" aria-label={label ?? 'Bàn cờ Vượt Tường'}>
      <svg ref={host} className={`board wl board-ground orientation-${['white', 'left', 'black', 'right'][quarter]}${mine ? ' live' : ''}${wall ? ' placing' : ''}`} viewBox={WALLS_VIEW}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
        <WallsGround quarter={quarter} four={four} />
        {from && <rect className="wl-last" x={corner(from, quarter)[0]} y={corner(from, quarter)[1]} width={CELL} height={CELL} rx="1.5" />}
        {steps.map((s) => <g key={s} className={`wl-step${wall ? ' idle' : ''}`} data-step={s} transform={`translate(${corner(s, quarter).join(' ')})`}><rect width={CELL} height={CELL} rx="1.5" /><circle cx={CELL / 2} cy={CELL / 2} r="1.5" /></g>)}
        {cells.map(([c, kind]) => <rect key={c} className={`wl-mark ${kind}`} x={corner(c, quarter)[0] + .5} y={corner(c, quarter)[1] + .5} width={CELL - 1} height={CELL - 1} rx="1.2" />)}
        {walls.map((w) => <WallShape key={w} wall={w} quarter={quarter} kind={w === latest ? 'up last' : 'up'} />)}
        {wallMarks.map(([w, kind]) => <WallShape key={w} wall={w} quarter={quarter} kind={`mark ${kind}`} />)}
        {pawns.map(({ look, cell, cheer }) => {
          const [x, y] = corner(cell, quarter)
          const how = seen.current.how[look]
          return <g key={look} className={`wl-seat${how ? ` ${how}` : ''}${cheer ? ' cheer' : ''}`} data-pawn={look} style={{ transform: `translate(${x + CELL / 2}px, ${y + CELL / 2}px)` }}><g className="body"><Runner color={look} /></g></g>
        })}
        {wall && <WallShape wall={wall} quarter={quarter} kind={why ? 'draft no' : 'draft'} />}
      </svg>
      {type}
      <div className="tray">
        {wall ? <>
          {why && <p role="status">{WHY[why]}</p>}
          <button className="btn" onClick={() => put(spin(wall))}>Xoay</button>
          <button className="btn" onClick={() => setDraft(null)}>Bỏ</button>
          <button className="btn primary" disabled={!!why} onClick={() => { setDraft(null); onMove?.(wall) }}>Đặt tường</button>
        </> : children}
      </div>
    </div>
  )
}
