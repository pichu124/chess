import { useRef, useState } from 'react'
import type { Color } from '../lib/game'
import { useSettings } from '../lib/store'
import { Xiangqi, type XqType } from '../lib/xiangqi'
import { XQ_GLYPHS } from '../lib/xqGlyphs'
import { type Motion, STILL, follow } from '../lib/xqMotion'
import type { BoardProps } from './Board'
import { TypeMove } from './TypeMove'

const NAMES: Record<XqType, string> = { k: 'Tướng', a: 'Sĩ', b: 'Tượng', r: 'Xe', n: 'Mã', c: 'Pháo', p: 'Tốt' }

const cross = (x: number, y: number) => {
  const out: string[] = []
  for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    if ((x === 0 && sx < 0) || (x === 8 && sx > 0)) continue
    const a = x * 10 + 5 + sx, b = y * 10 + 5 + sy
    out.push(`M${a + sx * 2} ${b}H${a}V${b + sy * 2}`)
  }
  return out.join('')
}
const GRID = [
  ...Array.from({ length: 10 }, (_, y) => `M5 ${y * 10 + 5}H85`),
  ...Array.from({ length: 9 }, (_, x) => (x === 0 || x === 8 ? `M${x * 10 + 5} 5V95` : `M${x * 10 + 5} 5V45M${x * 10 + 5} 55V95`)),
  'M35 5L55 25M55 5L35 25M35 75L55 95M55 75L35 95',
].join('')
const SPOTS = [[1, 2], [7, 2], [1, 7], [7, 7], ...[0, 2, 4, 6, 8].flatMap((x) => [[x, 3], [x, 6]])].map(([x, y]) => cross(x!, y!)).join('')

export function PieceFace({ type, color, viet }: { type: XqType; color: Color; viet: boolean }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle className="xq-edge" cx="50" cy="54" r="45.5" /><circle className="xq-disc" cx="50" cy="48" r="45.5" /><circle className="xq-top" cx="48.5" cy="46.5" r="42" />
      <circle className="xq-ring" cx="50" cy="48" r="37.5" /><path className="xq-shine" d="M13.5 38A38 38 0 0 1 40 11" />
      {viet
        ? <text className="xq-word" x="50" y={NAMES[type].length > 4 ? 57 : 59} fontSize={NAMES[type].length > 4 ? 25 : NAMES[type].length > 3 ? 28 : 33} textAnchor="middle">{NAMES[type]}</text>
        : <><path className="xq-cut" d={XQ_GLYPHS[color][type]} transform="translate(0 -.2)" /><path className="xq-char" d={XQ_GLYPHS[color][type]} transform="translate(0 -2)" /></>}
    </svg>
  )
}

/** The bare board: lines, palaces, river. */
export function XqLines() {
  return (
    <svg className="xq-grid" viewBox="0 0 90 100" aria-hidden="true">
      <rect className="xq-river" x="5" y="45" width="80" height="10" />
      <rect className="xq-frame" x="3.6" y="3.6" width="82.8" height="92.8" />
      <text className="xq-bank" x="24" y="51.9" textAnchor="middle">Sở hà</text><text className="xq-bank" x="66" y="51.9" textAnchor="middle">Hán giới</text>
      <path d={GRID} /><path className="xq-spots" d={SPOTS} />
    </svg>
  )
}

export function XiangqiBoard({ chess, orientation, movable, lastMove, onMove, shapes, marks, label }: BoardProps) {
  const pos = chess as unknown as Xiangqi
  const host = useRef<HTMLDivElement>(null)
  const viet = useSettings((s) => s.pieces) === 'viet'
  const [picked, setPicked] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ from: string; x: number; y: number; moved: boolean; again: boolean } | null>(null)
  const memory = useRef<{ fen: string; motion: Motion; ids: number; lost: boolean }>({ fen: '', motion: STILL, ids: 0, lost: false })
  /** The last move was dropped by hand, so the piece is already there. */
  const dropped = useRef(false)
  const fen = pos.fen()
  if (memory.current.fen !== fen) {
    memory.current.motion = follow(memory.current.motion.pieces, pos, () => memory.current.ids++, dropped.current)
    memory.current.lost = pos.isCheckmate()
    memory.current.fen = fen
    dropped.current = false
  }

  const { pieces, gone, how } = memory.current.motion
  const turn = pos.turn()
  const mine = movable && (movable === 'both' || movable === turn) ? turn : null
  const at = picked && mine && pos.get(picked)?.color === mine ? picked : null
  const targets = at ? pos.moves().filter((m) => m.startsWith(at)).map((m) => m.slice(2)) : []
  const flip = orientation === 'b'
  /** Column and row on screen, from the top left. */
  const place = (sq: string) => {
    const f = sq.charCodeAt(0) - 97, r = Number(sq[1])
    return flip ? [8 - f, r] as const : [f, 9 - r] as const
  }
  const centre = (sq: string) => { const [x, y] = place(sq); return { left: `${((x + 0.5) / 9) * 100}%`, top: `${(y + 0.5) * 10}%` } }
  const squareAt = (e: React.PointerEvent) => {
    const box = host.current!.getBoundingClientRect()
    const x = Math.floor(((e.clientX - box.left) / box.width) * 9), y = Math.floor(((e.clientY - box.top) / box.height) * 10)
    if (x < 0 || x > 8 || y < 0 || y > 9) return null
    return flip ? `${String.fromCharCode(105 - x)}${y}` : `${String.fromCharCode(97 + x)}${9 - y}`
  }
  const offset = (e: React.PointerEvent) => {
    const box = host.current!.getBoundingClientRect()
    return { x: ((e.clientX - box.left) / box.width) * 100, y: ((e.clientY - box.top) / box.height) * 100 }
  }
  const tryMove = (to: string | null) => {
    if (!at || !to || !targets.includes(to)) return false
    setPicked(null)
    onMove?.(at + to)
    return true
  }
  const down = (e: React.PointerEvent) => {
    if (!mine || e.button !== 0) return
    const sq = squareAt(e)
    if (tryMove(sq)) return
    if (!sq || pos.get(sq)?.color !== mine) return setPicked(null)
    host.current!.setPointerCapture(e.pointerId)
    setDrag({ from: sq, ...offset(e), moved: false, again: sq === at })
    // A second tap on the same piece lets go of it, on release.
    if (sq !== at) setPicked(sq)
  }
  const move = (e: React.PointerEvent) => {
    if (!drag) return
    const p = offset(e)
    setDrag({ ...drag, ...(drag.moved || Math.hypot(p.x - drag.x, p.y - drag.y) > 1.5 ? { ...p, moved: true } : {}) })
  }
  const up = (e: React.PointerEvent) => {
    if (!drag) return
    setDrag(null)
    if (!drag.moved && drag.again) return setPicked(null)
    if (drag.moved && squareAt(e) !== drag.from) {
      dropped.current = true
      if (!tryMove(squareAt(e))) { dropped.current = false; setPicked(null) }
    }
  }

  const general = pieces.find((p) => p.type === 'k' && p.color === turn)?.square
  const king = pos.inCheck() ? general : null
  return (
    <div className="board xq" role="group" aria-label={label ?? 'Bàn cờ tướng'}>
      <div ref={host} className={`board-ground orientation-${flip ? 'black' : 'white'}${mine ? ' live' : ''}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
        <XqLines />
        {lastMove && [lastMove.slice(0, 2), lastMove.slice(2, 4)].map((s, i) => <i key={i} className={`xq-last${i ? ' to' : ''}`} style={centre(s)} />)}
        {king && <i className="xq-check" style={centre(king)} />}
        {gone && <div key={`gone${gone.id}`} className={`xq-gone ${gone.color === 'w' ? 'red' : 'black'}`} style={centre(gone.square)}><PieceFace type={gone.type} color={gone.color} viet={viet} /></div>}
        {pieces.map((p) => {
          const held = drag?.moved && drag.from === p.square
          const state = how[p.id] ?? (p.square !== general ? '' : memory.current.lost ? 'fallen' : king ? 'checked' : '')
          return (
            <div key={p.id} className={`xq-piece ${p.color === 'w' ? 'red' : 'black'}${p.square === at ? ' picked' : ''}${held ? ' held' : ''}${state && ` ${state}`}`} style={held ? { left: `${drag.x}%`, top: `${drag.y}%` } : centre(p.square)}>
              <PieceFace type={p.type} color={p.color} viet={viet} />
            </div>
          )
        })}
        {Object.entries(marks ?? {}).map(([sq, kind]) => <i key={sq} className={`xq-mark ${kind}`} style={centre(sq)} />)}
        {targets.map((sq) => <i key={sq} className={`xq-dest${pos.get(sq) ? ' take' : ''}`} style={centre(sq)} />)}
        {!!shapes?.length && (
          <svg className="xq-arrows" viewBox="0 0 90 100" aria-hidden="true">
            {shapes.map((s, i) => {
              if (!s.dest) return null
              const [ax, ay] = place(s.orig), [bx, by] = place(s.dest)
              const d = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / d, uy = (by - ay) / d
              const x = bx * 10 + 5 - ux * 2.5, y = by * 10 + 5 - uy * 2.5
              return <path key={i} className={s.brush} d={`M${ax * 10 + 5 + ux * 3} ${ay * 10 + 5 + uy * 3}L${x - ux * 3} ${y - uy * 3}M${x} ${y}L${x - ux * 4 - uy * 2.4} ${y - uy * 4 + ux * 2.4}L${x - ux * 4 + uy * 2.4} ${y - uy * 4 - ux * 2.4}Z`} />
            })}
          </svg>
        )}
      </div>
      {onMove && !pos.isGameOver() && <TypeMove pos={pos} mine={!!mine} example="h2e2" onMove={onMove} />}
    </div>
  )
}
