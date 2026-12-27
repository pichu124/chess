import { type CSSProperties, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { still } from '../lib/pace'
import { CELLS, type Fleet, LENGTHS, SHIP_NAMES, SIDE, type Sea, cellsOf, fits, justSunk, nearest, seaName, turn } from '../lib/ships'
import { play } from '../lib/sound'

/** Milliseconds from firing until the shell lands, and until people have seen what it did. */
export const FALL = 520
export const SEEN = 1500
export const seen = () => (still() ? 350 : SEEN)

const HULL = ['#5f7396', '#d9483f', '#f08a3c', '#f2bf33', '#2f9e8f'], DECK = ['#90a4c4', '#f6cdbf', '#ffe3bd', '#fff0b3', '#c4ece4']
/** A toy ship seen from above, bow to the right, ten units to a cell. */
function ShipBody({ ship }: { ship: number }) {
  const w = LENGTHS[ship]! * 10, sub = ship === 3
  const hull = sub ? `M5 2.2H${w - 7}Q${w - 1} 2.4 ${w - .9} 5 ${w - 1} 7.6 ${w - 7} 7.8H5Q1 7.4 1 5 1 2.6 5 2.2z` : `M3.4 1.3H${w - 9}Q${w - 3} 1.8 ${w - .6} 5 ${w - 3} 8.2 ${w - 9} 8.7H3.4Q1 8.6 1 5 1 1.4 3.4 1.3z`
  const deck = sub ? `M6 3.8H${w - 8}Q${w - 4} 4 ${w - 4} 5 ${w - 4} 6 ${w - 8} 6.2H6Q3.4 6 3.4 5 3.4 4 6 3.8z` : `M4.2 2.7H${w - 9.4}Q${w - 5} 3 ${w - 3.4} 5 ${w - 5} 7 ${w - 9.4} 7.3H4.2Q2.6 7.2 2.6 5 2.6 2.8 4.2 2.7z`
  const gun = (x: number, left = false) => <g key={x} transform={`translate(${x} 5)${left ? ' scale(-1 1)' : ''}`}><path className="gun" d="M0-.7H4.6M0 .7H4.6" /><circle className="turret" r="1.7" /></g>
  return <g className="ship-body">
    <path className="hull" d={hull} fill={HULL[ship]} /><path d={deck} fill={DECK[ship]} />
    {ship === 0 && <><path className="line" d="M6 5H40" strokeDasharray="2.6 1.8" /><rect className="house" x="22" y="1.2" width="8" height="2.4" rx=".8" /><path className="jet" d="M12 6.6l3.4-1-3.4-1 .8 1zM33 6.6l3.4-1-3.4-1 .8 1z" /></>}
    {ship === 1 && <>{gun(8, true)}<rect className="house" x="13.5" y="3" width="8" height="4" rx="1.2" /><circle className="funnel" cx="16" cy="5" r="1.1" /><circle className="funnel" cx="19" cy="5" r="1.1" />{gun(25)}{gun(30)}</>}
    {ship === 2 && <><rect className="house" x="8" y="3" width="6.6" height="4" rx="1.2" /><circle className="funnel" cx="11.2" cy="5" r="1.1" /><path className="line" d="M16.4 3.2v3.6" />{gun(19.6)}</>}
    {ship === 3 && <><rect className="house" x="10.5" y="3.4" width="7" height="3.2" rx="1.6" /><circle className="funnel" cx="15.4" cy="5" r=".8" /><path className="line" d="M4 1.6v6.8M21 5h3" /></>}
    {ship === 4 && <><rect className="house" x="6" y="3.2" width="4.6" height="3.6" rx="1.1" /><circle className="flag" cx="13.6" cy="5" r="1.2" /></>}
  </g>
}
/** Lets a ship lie or stand where its code says. */
const placed = (code: number) => { const c = code >> 1, x = (c % SIDE) * 10, y = Math.floor(c / SIDE) * 10; return code & 1 ? `translate(${x + 10} ${y}) rotate(90)` : `translate(${x} ${y})` }

/** Small silhouettes: which ships are still afloat. */
export function Afloat({ sunk, label }: { sunk: readonly boolean[]; label: string }) {
  return <ul className="afloat" aria-label={label}>{LENGTHS.map((n, i) => <li key={i} className={sunk[i] ? 'down' : ''} style={{ '--n': n } as CSSProperties}><svg viewBox={`0 0 ${n * 10} 10`} role="img" aria-label={`${SHIP_NAMES[i]}, ${n} ô${sunk[i] ? ', đã chìm' : ''}`}><ShipBody ship={i} /></svg></li>)}</ul>
}

function Water({ children }: { children?: ReactNode }) {
  const id = useId()
  return <svg className="sea-water" viewBox="-7 -7 107 107" aria-hidden="true">
    <defs><pattern id={id} width="20" height="20" patternUnits="userSpaceOnUse"><path d="M2 6q2-1.6 4 0t4 0M12 15.5q1.6-1.3 3.2 0t3.2 0" /></pattern></defs>
    <rect className="sea-deep" width="100" height="100" rx="1.5" /><rect className="sea-waves" width="100" height="100" fill={`url(#${id})`} />
    <path className="sea-lines" d={Array.from({ length: 9 }, (_, i) => `M${10 * i + 10} 0V100M0 ${10 * i + 10}H100`).join('')} />
    {Array.from({ length: SIDE }, (_, i) => <g key={i} className="sea-names"><text x={10 * i + 5} y={-2}>{'ABCDEFGHIJ'[i]}</text><text x={-3.4} y={10 * i + 6.6}>{i + 1}</text></g>)}
    {children}
  </svg>
}

/** What a shot leaves behind, and for the newest one how it came down. */
function Mark({ cell, hit, down, fresh, sank }: { cell: number; hit: boolean; down: boolean; fresh: boolean; sank: boolean }) {
  return <g transform={`translate(${(cell % SIDE) * 10 + 5} ${Math.floor(cell / SIDE) * 10 + 5})`} data-shot={cell} data-hit={hit} className={`mark${fresh ? ' fresh' : ''}${sank ? ' sank' : ''}`}>
    <g className="left">{hit
      ? down ? <path className="wreck" d="M-2.6-2.6L2.6 2.6M2.6-2.6L-2.6 2.6" /> : <g className="fire"><circle className="scorch" r="3.9" /><path className="flame" d="M0-4.2C1.4-2.2 3.2-1 3.2 1.2A3.2 3.2 0 0 1-3.2 1.2C-3.2-.3-2-1-1.8-2.4-.9-1.9-.5-2.6 0-4.2z" /><path className="core" d="M0-.9C.8.1 1.6.7 1.6 1.8a1.6 1.6 0 0 1-3.2 0C-1.6.8-.6.4 0-.9z" /></g>
      : <><circle className="ring" r="2.9" /><circle className="foam" r="1.5" /></>}</g>
    {fresh && <g className="drop"><circle className="aim" r="8" /><circle className="shell" r="2.1" />
      {hit ? <><circle className="flash" r="6.4" />{Array.from({ length: 8 }, (_, i) => <path key={i} className="spark" d="M0-3v-3.4" style={{ '--a': `${i * 45 + 12}deg` } as CSSProperties} />)}<circle className="smoke" cx="-1.6" r="2.6" /><circle className="smoke late" cx="2" r="2.1" /></>
        : <>{[0, 1].map((i) => <circle key={i} className={`wave w${i}`} r="4" />)}{Array.from({ length: 6 }, (_, i) => <circle key={i} className="bead" r=".9" style={{ '--x': `${(i - 2.5) * 2}px`, '--y': `${-7 - (i % 3) * 2.4}px` } as CSSProperties} />)}</>}
    </g>}
  </g>
}

/** True for a moment after a shot that came while the page was open. The sounds belong to it. */
function useFresh(sea: Sea, own: boolean): number {
  const n = sea.shots.length, before = useRef(n), [fresh, setFresh] = useState(0)
  // Read while drawing, so that the mark is never seen before its shell.
  const now = n > before.current ? n : fresh === n ? fresh : 0
  useEffect(() => {
    if (n === before.current) return
    const grew = n > before.current
    before.current = n
    if (!grew) return setFresh(0)
    setFresh(n)
    const sank = justSunk(sea) !== null, hit = sea.shots.at(-1)!.hit
    const t = setTimeout(() => play(sank ? 'sink' : hit ? 'boom' : 'splash'), still() ? 0 : FALL)
    const e = setTimeout(() => setFresh(0), 2400)
    return () => { clearTimeout(t); clearTimeout(e) }
  }, [n, own])
  return now
}

export function SeaBoard({ sea, label, own = false, onShoot, waiting }: { sea: Sea; label: string; own?: boolean; onShoot?: (cell: number) => void; waiting?: number | null }) {
  const fresh = useFresh(sea, own), last = sea.shots.at(-1), sank = fresh ? justSunk(sea) : null
  const shot = new Map(sea.shots.map((s) => [s.cell, s.hit])), down = new Set(sea.ships.flatMap((code, i) => (sea.sunk[i] && code !== null ? cellsOf(i, code) : [])))
  const [at, setAt] = useState(44), grid = useRef<HTMLDivElement>(null)
  const move = (e: KeyboardEvent) => {
    const d = { ArrowLeft: at % SIDE ? -1 : 0, ArrowRight: at % SIDE < SIDE - 1 ? 1 : 0, ArrowUp: at >= SIDE ? -SIDE : 0, ArrowDown: at < CELLS - SIDE ? SIDE : 0 }[e.key]
    if (d === undefined) return
    e.preventDefault(); setAt(at + d); grid.current?.querySelector<HTMLElement>(`[data-cell="${at + d}"]`)?.focus()
  }
  return (
    <div className={`sea${own ? ' own' : ''}${onShoot ? ' live' : ''}`} role="group" aria-label={label}>
      <Water>
        {sea.ships.map((code, i) => code !== null && <g key={i} data-ship={i} transform={placed(code)}><g className={`ship${sea.sunk[i] ? ' down' : ''}${sank === i ? ' sinking' : ''}`}><ShipBody ship={i} /></g></g>)}
        {last && !fresh && <rect className="sea-last" x={(last.cell % SIDE) * 10 + .4} y={Math.floor(last.cell / SIDE) * 10 + .4} width="9.2" height="9.2" rx="1.6" />}
        {sea.shots.map((s, i) => <Mark key={s.cell} {...s} down={down.has(s.cell)} fresh={fresh > 0 && i === sea.shots.length - 1} sank={sank !== null && i === sea.shots.length - 1} />)}
        {waiting != null && <g transform={`translate(${(waiting % SIDE) * 10 + 5} ${Math.floor(waiting / SIDE) * 10 + 5})`}><circle className="aimed" r="3.8" /></g>}
      </Water>
      {/* They stay between shots, so that somebody using the keyboard keeps their place. */}
      {!own && <div className="sea-cells" ref={grid} onKeyDown={move}>{Array.from({ length: CELLS }, (_, c) => (
        <button key={c} data-cell={c} tabIndex={c === at ? 0 : -1} aria-disabled={!onShoot || shot.has(c)} aria-label={`${shot.has(c) ? 'Đã bắn' : 'Bắn'} ô ${seaName(c)}${shot.has(c) ? (shot.get(c) ? ', trúng' : ', trượt') : ''}`} onFocus={() => setAt(c)} onClick={() => { if (!shot.has(c)) onShoot?.(c) }} />
      ))}</div>}
    </div>
  )
}

/** One's own waters before the battle: drag a ship to move it, tap it to turn it. */
export function Harbor({ fleet, onFleet, locked }: { fleet: Fleet; onFleet: (f: Fleet) => void; locked?: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ ship: number; code: number; x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null)
  /** Where the pointer is, in cells. */
  const where = (e: { clientX: number; clientY: number }) => { const b = host.current!.getBoundingClientRect(), u = b.width / 107; return [((e.clientX - b.left) / u - 7) / 10, ((e.clientY - b.top) / u - 7) / 10] as const }
  const clamp = (v: number, top: number) => Math.max(0, Math.min(top, v))
  const spin = (i: number) => { play('drop'); onFleet(turn(fleet, i)) }
  const put = (i: number, x: number, y: number) => {
    const n = LENGTHS[i]!, up = fleet[i]! & 1
    return (clamp(y, up ? SIDE - n : SIDE - 1) * SIDE + clamp(x, up ? SIDE - 1 : SIDE - n)) * 2 + up
  }
  const down = (e: React.PointerEvent, i: number) => {
    if (locked || !e.isPrimary || e.button) return
    const [x, y] = where(e), c = fleet[i]! >> 1
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ ship: i, code: fleet[i]!, x: e.clientX, y: e.clientY, dx: x - (c % SIDE), dy: y - Math.floor(c / SIDE), moved: false })
  }
  const go = (e: React.PointerEvent) => {
    if (!drag) return
    const [x, y] = where(e), moved = drag.moved || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6
    if (moved) setDrag({ ...drag, moved, code: put(drag.ship, Math.round(x - drag.dx), Math.round(y - drag.dy)) })
  }
  const up = () => {
    if (!drag) return
    if (!drag.moved) spin(drag.ship)
    else { play('move'); const code = nearest(fleet, drag.ship, drag.code); onFleet(fleet.map((v, i) => (i === drag.ship ? code : v))) }
    setDrag(null)
  }
  const key = (e: KeyboardEvent, i: number) => {
    if (locked) return
    const c = fleet[i]! >> 1, d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]
    if (d) { e.preventDefault(); const code = put(i, (c % SIDE) + d[0]!, Math.floor(c / SIDE) + d[1]!); if (fits(fleet, i, code)) onFleet(fleet.map((v, k) => (k === i ? code : v))) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); spin(i) }
  }
  return (
    <div ref={host} className={`sea own harbor${locked ? ' locked' : ''}`} role="group" aria-label="Vùng biển của bạn">
      <Water />
      <svg className="sea-ships" viewBox="-7 -7 107 107">
        {fleet.map((code, i) => {
          const held = drag?.ship === i && drag.moved, now = held ? drag.code : code
          return <g key={i} data-ship={i} transform={placed(now)} className={`dock${held ? ' held' : ''}${held && !fits(fleet, i, now) ? ' wrong' : ''}`} role="button" tabIndex={locked ? -1 : 0}
            aria-label={`${SHIP_NAMES[i]}, ${LENGTHS[i]} ô, ở ${seaName(now >> 1)}, ${now & 1 ? 'dọc' : 'ngang'}`} onPointerDown={(e) => down(e, i)} onPointerMove={go} onPointerUp={up} onPointerCancel={() => setDrag(null)} onKeyDown={(e) => key(e, i)}>
            <rect className="grab" width={LENGTHS[i]! * 10} height="10" rx="4" /><ShipBody ship={i} />
          </g>
        })}
      </svg>
    </div>
  )
}

/** The scene on the first page: a few ships out at sea. */
export const Regatta = () => <svg className="regatta" viewBox="0 0 120 52" aria-hidden="true">
  <rect className="sea-deep" width="120" height="52" rx="8" /><path className="crests" d="M8 10q3-2.4 6 0t6 0M88 8q3-2.4 6 0t6 0M52 25q3-2.4 6 0t6 0M9 46q3-2.4 6 0t6 0M100 30q3-2.4 6 0t6 0M70 47q3-2.4 6 0t6 0" />
  <g transform="translate(28 5)"><ShipBody ship={0} /></g><g transform="translate(8 19) rotate(-4)"><ShipBody ship={1} /></g><g transform="translate(74 17) rotate(6)"><ShipBody ship={2} /></g><g transform="translate(34 35)"><ShipBody ship={3} /></g><g transform="translate(88 36) rotate(-8)"><ShipBody ship={4} /></g>
</svg>
export const ShipMark = () => <svg viewBox="-1 -5 22 20" aria-hidden="true"><g><ShipBody ship={4} /></g></svg>
