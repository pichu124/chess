import { useLayoutEffect, useRef } from 'react'
import { tumble } from '../lib/toss'

const PIPS: Record<number, number[]> = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }
/** How to turn the cube so that this face looks at us. */
const FACE_UP: Record<number, [number, number]> = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] }
const FACE_ON: Record<number, string> = { 1: '', 2: 'rotateY(90deg)', 3: 'rotateX(90deg)', 4: 'rotateX(-90deg)', 5: 'rotateY(-90deg)', 6: 'rotateY(180deg)' }
/** Seen a little from the front, as it lies on the table: first the view, then the roll still to come, then the face. */
const pose = (face: number, lie: number, tip = 0, roll = 0) => `rotateX(17deg) rotateZ(${lie}deg) rotateX(${tip}deg) rotateY(${roll}deg) rotateX(${FACE_UP[face]![0]}deg) rotateY(${FACE_UP[face]![1]}deg)`
/** No two throws come to lie quite alike. */
const lieOf = (throws: number) => (throws ? [-9, 6, 12, -5, 9][throws % 5]! : 0)

export interface DieProps {
  face: number
  /** Counts up with every roll, so that the same number twice still tumbles. */
  throws?: number
  /** How long a throw lasts, and from which side it comes in, in hundredths of the board. */
  ms?: number; from?: [number, number]
  /** In the hand, before the number is known. */
  spinning?: boolean
  /** Just come to rest: held up to be read. */
  read?: boolean
}
export function Die({ face, throws = 0, ms = 0, from = [0, 0], spinning = false, read = false }: DieProps) {
  const fly = useRef<HTMLSpanElement>(null), cube = useRef<HTMLSpanElement>(null), shade = useRef<HTMLSpanElement>(null), was = useRef({ face, throws })
  useLayoutEffect(() => {
    const old = was.current
    was.current = { face, throws }
    if (old.throws === throws || !fly.current?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const path = tumble(from), t = { duration: ms }
    const running = [
      fly.current.animate(path.map((p) => ({ offset: p.t, transform: `translate(${p.x}cqw, ${p.y - p.h}cqw) scale(${1 + p.h / 34})` })), t),
      // The number of the last throw is on top until the die is well up in the air.
      cube.current!.animate(path.map((p) => ({ offset: p.t, transform: pose(p.up ? old.face : face, p.up ? lieOf(old.throws) : lieOf(throws), p.tip, p.roll) })), t),
      shade.current!.animate(path.map((p) => ({ offset: p.t, transform: `translate(${p.x + p.h * .12}cqw, ${p.y + p.h * .1}cqw) scale(${1 + p.h / 40})`, opacity: 1 / (1 + p.h / 9) })), t),
      ...[fly.current.closest('.die-spot')?.animate([{ zIndex: 350 }, { zIndex: 350 }], t)],
    ]
    return () => running.forEach((a) => a?.cancel())
  }, [throws])
  return (
    <span className={`die${spinning ? ' spinning' : ''}${read ? ' read' : ''}`} aria-hidden="true">
      <span className="shade" ref={shade} />
      <span className="fly" ref={fly}>
        <span className="cube" ref={cube} style={{ transform: pose(face, lieOf(throws)) }}>
          {['', 'rotateY(90deg)', 'rotateX(90deg)'].map((t) => <span key={t} className="core" style={{ transform: t }} />)}
          {[1, 2, 3, 4, 5, 6].map((f) => <span key={f} className={`side f${f}`} style={{ transform: `${FACE_ON[f]} translateZ(calc(var(--die) / 2))` }}>{Array.from({ length: 9 }, (_, i) => <i key={i} className={PIPS[f]!.includes(i) ? 'pip' : ''} />)}</span>)}
        </span>
      </span>
    </span>
  )
}
