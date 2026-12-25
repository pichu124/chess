import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { type DieView, GRAB, type Spot, dieView } from '../lib/dieView'
import { still } from '../lib/pace'
import { clack } from '../lib/sound'
import { prepare, toss } from '../lib/toss'

const PIPS: Record<number, number[]> = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }
const FACE_UP: Record<number, [number, number]> = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] }
const FACE_ON: Record<number, string> = { 1: '', 2: 'rotateY(90deg)', 3: 'rotateX(90deg)', 4: 'rotateX(-90deg)', 5: 'rotateY(-90deg)', 6: 'rotateY(180deg)' }
/** A die that only lies there: in pictures, and on the board where the browser has no 3D graphics. */
export function Die({ face, shaking = false }: { face: number; shaking?: boolean }) {
  return (
    <span className={`die${shaking ? ' spinning' : ''}`} aria-hidden="true">
      <span className="cube" style={{ transform: `rotateX(17deg) rotateX(${FACE_UP[face]![0]}deg) rotateY(${FACE_UP[face]![1]}deg)` }}>
        {[1, 2, 3, 4, 5, 6].map((f) => <span key={f} className={`side f${f}`} style={{ transform: `${FACE_ON[f]} translateZ(calc(var(--die) / 2))` }}>{Array.from({ length: 9 }, (_, i) => <i key={i} className={PIPS[f]!.includes(i) ? 'pip' : ''} />)}</span>)}
      </span>
    </span>
  )
}

export interface TableDieProps {
  face: number
  /** Counts up with every roll, so that the same number twice is thrown twice. */
  throws: number
  /** How long this throw lasts. */
  ms: number; pace: number
  /** Where it waits for the next one to roll, and where it comes to rest. In hundredths of the board. */
  home: Spot; to: Spot
  /** Thrown or just read: it stays where it fell. */
  out: boolean
  /** In somebody's hand. */
  held: boolean
  /** The throw of the person here, which is louder and shakes the board. */
  own: boolean
  board: RefObject<HTMLElement | null>
  /** Horses are on the move or to be chosen, and must not be hidden. */
  under: boolean
}
/** The die that is rolled on the board. */
export function TableDie({ face, throws, ms, pace, home, to, out, held, own, board, under }: TableDieProps) {
  const canvas = useRef<HTMLCanvasElement>(null), view = useRef<DieView | null>(null), was = useRef(throws)
  const [flat, setFlat] = useState(false), dir = Math.atan2(home[1] - to[1], to[0] - home[0])
  useLayoutEffect(() => {
    const v = canvas.current && dieView(canvas.current, out ? to : home, face, () => setFlat(true))
    if (!v) { setFlat(true); return }
    view.current = v
    const watch = new ResizeObserver(() => v.size())
    watch.observe(canvas.current!)
    return () => { watch.disconnect(); v.end(); view.current = null }
  }, [])
  useEffect(() => {
    if (was.current === throws) return
    was.current = throws
    if (still()) { view.current?.settle(to, face); clack([[0, 1]]); return }
    // It comes flying from the stable of whoever throws it.
    const t = toss(face, dir, [to[0], -to[1]])
    view.current?.throw(t, ms)
    const hits = t.hits.map((h): [number, number] => [(GRAB + h.t * (1 - GRAB)) * ms, Math.min(1, h.force / 260)])
    clack(hits.map(([at, force]) => [at / 1000, force * (own ? 1 : .45)]))
    if (!own || !hits[0]) return
    const [delay] = hits[0]
    const thud = board.current?.animate([{ translate: '0 0' }, { translate: '0 2px' }, { translate: '0 -1px' }, { translate: '0 0' }], { duration: 130, delay })
    const id = setTimeout(() => navigator.vibrate?.(12), delay)
    return () => { clearTimeout(id); thud?.cancel() }
  }, [throws])
  // Worked out while the die lies still and nobody would notice.
  useEffect(() => { if (out || still()) return; const id = setTimeout(() => prepare(dir), 380 * pace); return () => clearTimeout(id) }, [out, dir])
  useEffect(() => { if (!out) { if (still()) view.current?.settle(home, face); else view.current?.home(home, 340 * pace) } }, [out, home[0], home[1]])
  useEffect(() => {
    if (still()) return
    view.current?.hold(held)
    if (!held) return
    const rattle = () => clack([[0, .16], [.05, .1]]), id = setInterval(rattle, 115)
    rattle()
    return () => clearInterval(id)
  }, [held])
  if (flat) { const [x, y] = out ? to : home; return <span className="die-flat" style={{ left: `${x}%`, top: `${y}%` }}><Die face={face} shaking={held} /></span> }
  return <canvas ref={canvas} className={`die-table${under ? ' under' : ''}`} data-up={face} aria-hidden="true" />
}
