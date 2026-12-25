import { type CSSProperties, type ReactNode, memo, useEffect, useState } from 'react'
import { DOOR, RING, SIDES, SIDE_NAMES, STABLE, type Side, type Step, TOP } from '../lib/horses'
import { type Show, corner, placeOf, ringAt, stableAt, stepAt } from '../lib/useRace'
import { Bubble } from './Talk'

// The horse was drafted with Gemini; the rider's mark and the colours were added by hand.
const HORSE = '<g stroke="#221e20" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M29 80L28 105 38 105 39 80Z" fill="var(--hd)"/><path d="M28 105L27 112 38 112 38 105Z" fill="var(--m)"/><path d="M64 78L65 105 75 105 74 78Z" fill="var(--hd)"/><path d="M65 105L65 112 76 112 75 105Z" fill="var(--m)"/><path d="M22 63C10 60 5 72 10 83 13 88 20 86 21 79 22 74 23 68 22 63Z" fill="var(--m)"/><path d="M20 62C27 57 38 58 46 54 50 45 50 34 53 24L69 30C71 42 74 56 73 70 72 82 60 88 44 88 26 88 17 82 17 71 17 66 18 63 20 62Z" fill="var(--h)"/><path d="M19 72C20 81 29 86 42 87 31 83 24 77 23 67 21 68 19 70 19 72Z" fill="var(--hd)" stroke="none"/><path d="M33 83C44 87 60 85 67 77 61 74 45 75 33 83Z" fill="var(--hl)" stroke="none"/><path d="M55 48C60 51 67 51 71 48 69 54 63 57 57 55Z" fill="var(--hd)" stroke="none"/><path d="M29 58C36 57 44 56 51 54L52 69C52 72 49 74 45 74L33 74C30 74 28 71 28 68Z" fill="#fff7e6"/><path d="M20 80L20 105 32 105 32 82Z" fill="var(--h)" stroke="none"/><path d="M20 80L20 105M32 105L32 83" fill="none"/><path d="M19 105L19 112 32 112 32 105Z" fill="var(--m)"/><path d="M53 80L54 105 65 105 65 80Z" fill="var(--h)" stroke="none"/><path d="M53 80L54 105M65 105L65 80" fill="none"/><path d="M53 105L53 112 66 112 65 105Z" fill="var(--m)"/><path d="M50 20C42 22 39 29 42 35 38 40 38 47 43 52 40 56 43 60 48 58L54 44 53 24Z" fill="var(--m)"/><path d="M67 18L72 7 77 18Z" fill="var(--hd)"/><path d="M52 22C54 13 67 12 76 18 85 24 91 31 91 39 91 46 84 51 74 51 63 51 54 46 51 37 49 31 50 26 52 22Z" fill="var(--h)"/><path d="M73 31C82 29 91 33 91 40 91 47 83 51 74 50 69 49 68 43 70 36 71 33 72 31 73 31Z" fill="var(--hl)"/><ellipse cx="84" cy="37" rx="1.8" ry="2.4" fill="#221e20" stroke="none"/><path d="M77 45Q83 47 88 43" fill="none" stroke-width="2.2"/><ellipse cx="68" cy="28" rx="3.8" ry="4.7" fill="#221e20" stroke="none"/><circle cx="69.3" cy="26.5" r="1.5" fill="#fff" stroke="none"/><path d="M53 21L54 9 63 18" fill="var(--h)"/><path d="M57 17C60 11 67 12 69 18 65 20 60 20 57 17Z" fill="var(--m)"/></g>'
/** One mark for each side, so that nobody has to tell the colours apart. */
const MARKS = ['<circle cx="40" cy="65" r="5"/>', '<path d="M40 59l6.4 10.6H33.6z"/>', '<path d="M34.8 59.8h10.4v10.4H34.8z"/>', '<path d="M40 58l1.9 4.4 4.8.4-3.6 3.1 1.1 4.7-4.2-2.5-4.2 2.5 1.1-4.7-3.6-3.1 4.8-.4z"/>']
export const Horse = memo(({ side }: { side: Side }) => <svg className={`horse h${side}`} viewBox="0 0 100 120" aria-hidden="true"><g dangerouslySetInnerHTML={{ __html: HORSE + `<g fill="var(--hd)">${MARKS[side]}</g>` }} /></svg>)

const PIPS: Record<number, number[]> = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }
/** How to turn the cube so that this face looks at us. */
const FACE_UP: Record<number, [number, number]> = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] }
const FACE_ON: Record<number, string> = { 1: '', 2: 'rotateY(90deg)', 3: 'rotateX(90deg)', 4: 'rotateX(-90deg)', 5: 'rotateY(-90deg)', 6: 'rotateY(180deg)' }
/** `throws` counts up with every roll, so that the same number twice still tumbles. */
export function Die({ face, throws = 0, spinning = false }: { face: number; throws?: number; spinning?: boolean }) {
  const [x, y] = FACE_UP[face]!
  return (
    <span className={`die${spinning ? ' spinning' : ''}${throws ? ` thrown${throws % 2}` : ''}`} aria-hidden="true">
      <span className="cube" style={{ transform: `rotateX(${x + throws * 720}deg) rotateY(${y + throws * 360}deg)` }}>
        {[1, 2, 3, 4, 5, 6].map((f) => <span key={f} className={`side f${f}`} style={{ transform: `${FACE_ON[f]} translateZ(calc(var(--die) / 2))` }}>{Array.from({ length: 9 }, (_, i) => <i key={i} className={PIPS[f]!.includes(i) ? 'pip' : ''} />)}</span>)}
      </span>
    </span>
  )
}

const E = 7, W = 150 + E * 2
const mid = ([x, y]: [number, number]): [number, number] => [x * 10 + 5, y * 10 + 5]
const SHOE = 'M-2.1 2.4C-3.9-.6-2.4-2.9 0-2.9S3.9-.6 2.1 2.4'
/** Everything that does not move: the indigo cloth with its woven edge, the stables, the ring and the steps. */
const Ground = memo(({ bottom, plays }: { bottom: number; plays: readonly boolean[] }) => (
  <svg className="field-map" viewBox={`${-E} ${-E} ${W} ${W}`} aria-hidden="true">
    <defs>
      <pattern id="brocade" width="8" height="7" patternUnits="userSpaceOnUse">
        <path className="w1" d="M0 0h8v7H0z" /><path className="w2" d="M0 7L4 1l4 6z" /><path className="w3" d="M2.2 7L4 4.2 5.8 7z" /><path className="w4" d="M-1.4 0L0 2.2 1.4 0zM6.6 0L8 2.2 9.4 0z" />
      </pattern>
      <pattern id="straw" width="9" height="9" patternUnits="userSpaceOnUse"><path className="hay" d="M1 2l3 1M6 1l1.5 2.4M2 6.5l2.6-1M6.5 6l2 1.4M5 8.4l1.8-.6" /></pattern>
    </defs>
    <rect className="edge" x={-E} y={-E} width={W} height={W} rx="8" />
    {[0, 90, 180, 270].map((a) => <rect key={a} x={-E + 5} y={-E + .6} width={W - 10} height={E - 1.2} fill="url(#brocade)" transform={`rotate(${a} 75 75)`} />)}
    <rect className="indigo" width="150" height="150" rx="3" />
    {SIDES.map((s) => {
      const [x, y] = mid(stableAt(s, bottom))
      return (
        <g key={s} className={`stable s${s}${plays[s] ? '' : ' shut'}`}>
          <rect className="wall" x={x - 28} y={y - 28} width="56" height="56" rx="7" /><rect className="weave" x={x - 25.3} y={y - 25.3} width="50.6" height="50.6" rx="5" />
          <rect className="hayloft" x={x - 22.6} y={y - 22.6} width="45.2" height="45.2" rx="4" /><rect x={x - 22.6} y={y - 22.6} width="45.2" height="45.2" rx="4" fill="url(#straw)" />
        </g>
      )
    })}
    {Array.from({ length: RING }, (_, i) => {
      const [x, y] = mid(ringAt(i, bottom)), start = i % 14 === 0, door = i % 14 === 13, s = door ? ((i + 1) / 14) % 4 : i / 14
      return (
        <g key={i} className={start ? `spot start s${s}` : door ? `spot gate s${s}` : 'spot'}>
          <circle cx={x} cy={y + .5} r="4.35" className="under" /><circle cx={x} cy={y} r="4.35" className="stone" />
          {start && <path className="shoe" d={SHOE} transform={`translate(${x} ${y + .3})`} />}{door && <path className="arch" d="M-2 2.4V-.4a2 2 0 0 1 4 0v2.8z" transform={`translate(${x} ${y - .2})`} />}
        </g>
      )
    })}
    {SIDES.map((s) => <g key={s} className={`ladder s${s}`}>{[1, 2, 3, 4, 5, 6].map((k) => {
      const [x, y] = mid(stepAt(k, s, bottom))
      return <g key={k}><rect x={x - 4.3} y={y - 4.3} width="8.6" height="8.6" rx="2" /><text x={x} y={y + 2.1} textAnchor="middle">{k}</text></g>
    })}</g>)}
    <g transform="translate(75 75)">{SIDES.map((s) => <path key={s} className={`petal s${s}`} d="M0 0C-3.6-1.4-3.4-4 0-5.4 3.4-4 3.6-1.4 0 0Z" transform={`rotate(${180 + corner(s, bottom) * 90})`} />)}<circle r="1.5" className="heart" /></g>
  </svg>
))

export interface Plate { name: string; note?: string; bot?: boolean; away?: boolean; wins?: number }
export function Countdown({ ms, since }: { ms: number; since: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t) }, [])
  const left = Math.max(0, Math.ceil((ms - (now - since)) / 1000))
  return <span className={`left${left <= 5 ? ' low' : ''}`} role="timer" aria-label={`Còn ${left} giây`}>{left}</span>
}

export interface HorseBoardProps {
  show: Show; plays: readonly boolean[]; horses: number; bottom: Side; me: Side | null
  plates: (Plate | null)[]
  /** The moves to choose from now. */
  options?: Step[]; onPick?: (horse: number) => void
  onRoll?: () => void
  /** The roll is on its way to the server. */
  spinning?: boolean
  /** Buttons lying in a stable, such as those for sitting down. */
  inside?: (side: Side) => ReactNode
  says?: Record<string, number>
  clock?: { ms: number; since: number } | null
  running: boolean
  /** Places once it is over, best first. */
  places?: Side[]
}
const pc = (v: number) => ((v * 10 + 5 + E) / W) * 100
const spotStyle = (x: number, y: number): CSSProperties => ({ left: `${pc(x)}%`, top: `${pc(y)}%` })

export function HorseBoard({ show, plays, horses, bottom, me, plates, options = [], onPick, onRoll, spinning = false, inside, says = {}, clock, running, places }: HorseBoardProps) {
  const [dx, dy] = stableAt(show.side, bottom), turn = running && show.winner === null
  const plate = (q: number) => {
    const s = ((q + bottom) % 4) as Side, p = plates[s], active = turn && show.side === s, rank = places?.indexOf(s) ?? -1
    return (
      <div key={s} data-side={s} className={`plate s${s}${active ? ' active' : ''}${p ? '' : ' vacant'}${q > 1 ? ' right' : ''}`}>
        <Horse side={s} />
        <div><strong title={p?.name}>{p?.name ?? 'Trống'}</strong>
          <small>{rank >= 0 ? ['Về nhất', 'Về nhì', 'Về ba', 'Về tư'][rank] : p?.note ?? (plays[s] && running ? show.at[s]!.map((x, h) => <i key={h} className={x > TOP - horses ? 'in' : x === STABLE ? '' : 'out'} />) : SIDE_NAMES[s])}</small></div>
        {active && clock && <Countdown {...clock} />}
        <Bubble code={says[s]} />
      </div>
    )
  }
  return (
    <div className="track" style={{ '--pace': show.pace } as CSSProperties}>
      <div className="plates">{plate(1)}{plate(2)}</div>
      <div className="race" role="group" aria-label="Bàn cá ngựa">
        <Ground bottom={bottom} plays={plays} />
        <div className="herd">
          {options.map((o) => { const p = placeOf(show.side, o.horse, o.to, horses, bottom); return <span key={`t${o.horse}`} className={`goal s${show.side}`} style={spotStyle(p.x, p.y)} /> })}
          {SIDES.flatMap((s) => (plays[s] && !inside?.(s) ? show.at[s]!.map((at, h) => {
            const p = placeOf(s, h, at, horses, bottom), can = s === show.side ? options.find((o) => o.horse === h) : undefined
            const flung = show.flung?.side === s && show.flung.horse === h, walking = show.walking?.side === s && show.walking.horse === h
            const kicking = walking && !!show.flung, won = show.winner === s
            const where = at === STABLE ? 'trong chuồng' : at > DOOR ? `bậc ${at - DOOR}` : at === DOOR ? 'ở cửa chuồng' : `đi được ${at} ô`
            const style = { '--x': pc(p.x), '--y': pc(p.y), zIndex: flung ? 400 : walking ? 300 : 100 + Math.round(p.y * 10), ...(walking ? { '--hop': `${show.walking!.ms}ms` } : {}) } as CSSProperties
            const body = <span key={walking && !kicking ? at : 'still'} className={`body${p.left ? ' left' : ''}`}><Horse side={s} /></span>
            const cls = `steed${flung ? ' flung' : ''}${walking ? ` walking${show.walking!.ms > 400 ? ' leap' : ''}` : ''}${kicking ? ' kicking' : ''}${won ? ' won' : ''}`
            return can && onPick
              ? <button key={`${s}${h}`} type="button" className={`${cls} can`} style={style} aria-label={`Đi ngựa ${SIDE_NAMES[s].toLowerCase()} ${where}${can.kicked ? ', đá được ngựa' : ''}`} onClick={() => onPick(h)}>{body}</button>
              : <span key={`${s}${h}`} className={cls} style={style} data-horse={`${s}${h}`} data-at={at}>{body}</span>
          }) : []))}
          {show.flung && show.walking && (() => { const w = show.walking, p = placeOf(w.side, w.horse, show.at[w.side]![w.horse]!, horses, bottom); return <span className="puff" style={spotStyle(p.x, p.y)} aria-hidden="true">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} style={{ '--a': `${i * 60}deg` } as CSSProperties} />)}</span> })()}
          {turn && <span className={`die-spot s${show.side}`} style={{ '--x': pc(dx), '--y': pc(dy) } as CSSProperties}>
            {/* One and the same element throughout: a new one would tumble again. */}
            <button type="button" className={onRoll ? 'throw' : 'lying'} disabled={!onRoll} aria-hidden={!onRoll} aria-label="Gieo xúc xắc" onClick={onRoll}><Die face={show.face} throws={show.throws} spinning={spinning} /></button>
          </span>}
          {inside && SIDES.map((s) => { const what = inside(s), [x, y] = stableAt(s, bottom); return what && <div key={s} className="inside" style={spotStyle(x, y)}>{what}</div> })}
        </div>
      </div>
      <div className="plates">{plate(0)}{plate(3)}</div>
      {me !== null && <span className="unseen" role="status">{turn && show.side === me ? 'Đến lượt bạn' : ''}</span>}
    </div>
  )
}
