import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { Quality } from '../lib/analysis'
import { formatClock } from '../lib/clock'
import { Buddy } from './Buddy'
import { Bubble } from './Talk'
import { PACES, deviceStill } from '../lib/pace'
import { useSport } from '../lib/sport'
import { store as settings, useSettings } from '../lib/store'
import { QUALITY } from '../lib/text'
import { CaroPaper } from './CaroBoard'
import { QuanYard } from './QuanBoard'
import { XqLines } from './XiangqiBoard'

/** `ms` left as of `since`; it only falls while `on`. */
export interface Ticking { ms: number; since: number; on: boolean }

/** Ticks by itself, so the board and move list are not redrawn ten times a second. */
function ClockFace({ ms, since, on }: Ticking) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!on) return
    const t = setInterval(() => tick((n) => n + 1), 100)
    return () => clearInterval(t)
  }, [on])
  const left = on ? Math.max(0, ms - Math.max(0, Date.now() - since)) : ms
  return <div className={`clock${on ? ' on' : ''}${left < 20_000 ? ' low' : ''}`} role="timer">{formatClock(left)}</div>
}

/** Holds the board's place while there is no position to show. */
export function EmptyBoard({ children }: { children?: ReactNode }) {
  const { id } = useSport()
  const xq = id === 'xiangqi'
  if (id === 'caro') return <div className="board empty ca"><CaroPaper />{children && <span>{children}</span>}</div>
  if (id === 'quan') return <div className="board empty qu"><QuanYard />{children && <span>{children}</span>}</div>
  if (id === 'flip') return <div className="board empty fl">{children && <span>{children}</span>}</div>
  return <div className={`board empty${xq ? ' xq' : ''}`}>{xq && <XqLines />}{children && <span>{children}</span>}</div>
}

/** `active` marks the side to move. */
export function PlayerBar({ name, note, clock, face, extra, active, say }: { name: string; note?: string; clock?: Ticking | null; face: ReactNode; extra: ReactNode; active: boolean; say?: number }) {
  return (
    <div className={`player${active ? ' active' : ''}`}>
      {face}
      <div className="player-mid"><div className="player-name"><strong title={name}>{name}</strong>{note && <span>{note}</span>}</div>{extra}<Bubble code={say} /></div>
      {clock && <ClockFace {...clock} />}
    </div>
  )
}

export function MoveList({ sans, ply, onSelect, qualities }: { sans: string[]; ply: number; onSelect?: (ply: number) => void; qualities?: Quality[] }) {
  const box = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const ol = box.current
    const el = ol?.querySelector<HTMLElement>('[aria-current]')
    if (ol && el) ol.scrollTop = el.offsetTop - ol.clientHeight / 2
  }, [ply, sans.length])
  if (!sans.length) return <p className="quiet">Chưa có nước đi nào.</p>
  const cell = (i: number) => {
    const san = sans[i]
    if (san === undefined) return <span />
    const q = qualities?.[i]
    return (
      <button className={`mv${q ? ` q-${q}` : ''}`} aria-current={ply === i + 1 || undefined} disabled={!onSelect} onClick={() => onSelect?.(i + 1)}
        title={q && QUALITY[q].label}>
        {san}{q && !['excellent', 'good', 'book', 'forced', 'best'].includes(q) && <i>{QUALITY[q].sign}</i>}
      </button>
    )
  }
  return (
    <ol className="moves" ref={box}>
      {Array.from({ length: Math.ceil(sans.length / 2) }, (_, n) => <li key={n}><span className="num">{n + 1}.</span>{cell(n * 2)}{cell(n * 2 + 1)}</li>)}
    </ol>
  )
}

export function Choice<T extends string | number>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void
}) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>{options.map((o) => <button type="button" key={o.value} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}</div>
    </fieldset>
  )
}

/** For a device that asks for less movement: what is missing because of it, and a switch for this app. */
export function MotionNotice({ what }: { what: string }) {
  const motion = useSettings((s) => s.motion)
  if (!deviceStill()) return null
  return <div className="notice"><p>{motion ? 'Máy bạn đang bật giảm chuyển động, nhưng ở đây vẫn diễn đủ.' : `Máy bạn đang bật giảm chuyển động, nên ${what}.`}</p>
    <button className="btn" onClick={() => settings.update(() => ({ motion: !motion }))}>{motion ? 'Tắt chuyển động' : 'Bật chuyển động'}</button></div>
}

/** How fast stones are sown and horses run. */
export function PaceChoice() {
  const now = useSettings((s) => s.pace)
  return <>
    <Choice label="Tốc độ diễn trên bàn" value={now} onChange={(value) => settings.update(() => ({ pace: value }))} options={PACES} />
    <MotionNotice what="xúc xắc và quân không bay trên bàn" />
  </>
}

/** Shown where the xiangqi engine is needed but the browser cannot run it. */
export function NoEngine() {
  return (
    <div className="page narrow">
      <Buddy size={120} mood="oops" />
      <h1>Chưa bật được máy cờ tướng</h1>
      <p>Có thể do mạng chậm: bấm Thử lại. Nếu vẫn không được, mở trang bằng Chrome, Edge, Firefox hoặc Safari bản mới, ngoài chế độ ẩn danh. Nếu đang xem trong Zalo hay Facebook, chọn "Mở bằng trình duyệt".</p>
      <button className="btn primary" onClick={() => { try { sessionStorage.removeItem('o-co:isolate') } catch { /* storage may be blocked */ } window.location.reload() }}>Thử lại</button>
      <p className="quiet">Luyện thế cờ và chơi với bạn bè vẫn dùng bình thường.</p>
    </div>
  )
}

/** Two-step button for actions that end a game. */
export function ConfirmButton({ children, confirm, onConfirm, disabled }: { children: ReactNode; confirm: string; onConfirm: () => void; disabled?: boolean }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <button className={armed ? 'btn danger' : 'btn'} disabled={disabled} onClick={() => { if (armed) onConfirm(); setArmed(!armed) }}>
      {armed ? confirm : children}
    </button>
  )
}

export interface Point { label: string; value: number }
/** One-series line with crosshair and tooltip. */
export function LineChart({ points, name }: { points: Point[]; name: string }) {
  const [at, setAt] = useState<number | null>(null)
  if (points.length < 2) return <p className="quiet">Cần ít nhất 2 kết quả để vẽ biểu đồ.</p>
  const W = 600, H = 180, L = 44, R = 12, T = 12, B = 14
  const values = points.map((p) => p.value)
  const lo = Math.floor((Math.min(...values) - 20) / 50) * 50
  const hi = Math.ceil((Math.max(...values) + 20) / 50) * 50
  const x = (i: number) => L + (i / (points.length - 1)) * (W - L - R)
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
  const ticks = [lo, (lo + hi) / 2, hi]
  const shown = at === null ? null : points[at]!
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${name}: từ ${values[0]} đến ${values.at(-1)} qua ${points.length} lần`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect()
          const px = ((e.clientX - box.left) / box.width) * W
          setAt(Math.min(points.length - 1, Math.max(0, Math.round(((px - L) / (W - L - R)) * (points.length - 1)))))
        }} onPointerLeave={() => setAt(null)}>
        {ticks.map((t) => <g key={t}><line className="grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text x={L - 8} y={y(t) + 4} textAnchor="end">{Math.round(t)}</text></g>)}
        <polyline className="series" points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
        {at !== null && <line className="cross" x1={x(at)} x2={x(at)} y1={T} y2={H - B} />}
        <circle className="dot" cx={x(at ?? points.length - 1)} cy={y(values[at ?? points.length - 1]!)} r={5} />
      </svg>
      {shown && <div className="tip" style={{ left: `${(x(at!) / W) * 100}%` }}><strong>{shown.value}</strong> {shown.label}</div>}
    </figure>
  )
}
