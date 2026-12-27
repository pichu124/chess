import { type CSSProperties, useEffect, useMemo, useRef } from 'react'
import { type Flip, PASS, cellName, cellOf, turned } from '../lib/flip'
import type { Color } from '../lib/game'
import type { Pos } from '../lib/rules'
import type { BoardProps } from './Board'

/** The two faces of a disc: a sleeping moon and a sun that is wide awake. */
export function NightFace() {
  return <svg viewBox="-10 -10 20 20" aria-hidden="true"><circle className="fl-night" r="9.4" /><circle className="fl-rim" r="7.9" /><path className="fl-moon" d="M1.9-5.6A5.9 5.9 0 1 0 5.6 2.1 5 5 0 0 1 1.9-5.6z" /><path className="fl-star" d="M4.3-4.4l.6 1.3 1.3.6-1.3.6-.6 1.3-.6-1.3-1.3-.6 1.3-.6z" /><path className="fl-lash" d="M-3.3.2q1 .9 2 0M-1.7 2.8q.9.5 1.8-.1" /></svg>
}
export function DayFace() {
  return <svg viewBox="-10 -10 20 20" aria-hidden="true"><circle className="fl-day" r="9.4" /><path className="fl-rays" d={Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6, p = (r: number) => `${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`; return `M${p(6.5)}L${p(8)}` }).join('')} /><circle className="fl-sun" r="5.2" /><path className="fl-smile" d="M-1.9-.9v.5M1.9-.9v.5M-1.8 1.2q1.8 1.7 3.6 0" /></svg>
}
const Face = ({ side }: { side: Color }) => (side === 'w' ? <NightFace /> : <DayFace />)

const far = (a: number, b: number) => Math.max(Math.abs((a & 7) - (b & 7)), Math.abs((a >> 3) - (b >> 3)))
const FLIP = 420, STEP = 85
/** How long the last disc needs to come to rest. */
export function flipLag(pos: Flip) { const m = pos.last(); return m?.turned.length ? FLIP + STEP * Math.max(...m.turned.map((c) => far(m.cell, c))) : 0 }
/** Long enough to read that the turn is lost. */
const REST = 1700
const LETTERS = [...'abcdefgh']

export function FlipBoard({ chess, movable, onMove, marks: given, shapes, label }: BoardProps) {
  const pos = chess as Flip, turn = pos.turn(), id = `${pos.fen()} ${pos.plies.length}`, last = pos.last()
  const mine = !!movable && (movable === 'both' || movable === turn) && !pos.isGameOver(), stuck = mine && pos.mustPass()
  const open = useMemo(() => new Map(mine && !stuck ? pos.moves().map((m) => [cellOf(m), turned(pos.b, cellOf(m), pos.sideNow()).length]) : []), [id, mine])
  const marks = new Map<number, string>()
  for (const s of shapes ?? []) marks.set(cellOf(s.orig), s.brush === 'green' ? 'hint' : 'idea')
  for (const [k, v] of Object.entries(given ?? {})) marks.set(cellOf(k), v)
  const send = useRef(onMove); send.current = onMove
  // Whoever plays has no choice here, so the board moves on by itself. On the analysis board nothing happens unasked.
  const auto = stuck && movable !== 'both'
  useEffect(() => {
    if (!auto) return
    const t = setTimeout(() => send.current?.(PASS), REST + flipLag(pos))
    return () => clearTimeout(t)
  }, [auto, id])
  const name = turn === 'w' ? 'Đêm' : 'Ngày', beat = pos.plies.length % 2
  const w = pos.count('w'), b = pos.count('b')
  return (
    <div className="flip" role="group" aria-label={label ?? 'Bàn cờ lật'}>
      <div className={`board fl board-ground${mine ? ` live turn-${turn}` : ''}`}>
        {LETTERS.map((l, i) => <span key={l} className="fl-at" aria-hidden="true" style={{ gridArea: `1 / ${i + 2}` }}>{l}</span>)}
        {LETTERS.map((l, i) => <span key={l} className="fl-at" aria-hidden="true" style={{ gridArea: `${i + 2} / 1` }}>{i + 1}</span>)}
        <div className="fl-cells">
          {Array.from(pos.b, (v, c) => {
            const at = cellName(c), mark = marks.get(c), cls = `fl-cell${mark ? ` mark ${mark}` : ''}${last?.cell === c ? ' last' : ''}`, wins = open.get(c)
            if (!v) return wins ? <button key={c} data-cell={at} className={`${cls} open`} aria-label={`Ô ${at}, lật ${wins} quân`} onClick={() => onMove?.(at)}><i /></button> : <span key={c} data-cell={at} className={cls} />
            const moved = !!last?.turned.includes(c)
            return <span key={c} data-cell={at} data-disc={v === 1 ? 'w' : 'b'} className={cls} style={{ '--wait': moved ? `${STEP * (far(last!.cell, c) - 1) + 60}ms` : '0ms' } as CSSProperties}>
              {/* The names of the hops take turns, so that a disc turned twice running hops twice. */}
              <span className={`fl-hop${moved ? ` go${beat}` : last?.cell === c ? ' new' : ''}`}><span className={`fl-disc${v === 1 ? '' : ' day'}`}><NightFace /><DayFace /></span></span>
            </span>
          })}
        </div>
      </div>
      <div className="tray">{stuck
        ? auto ? <p role="status"><strong>{name}</strong> không có nước đi, mất lượt này.</p> : <><p>{name} không có nước đi.</p><button className="btn" onClick={() => onMove?.(PASS)}>Bỏ lượt</button></>
        : pos.isGameOver() ? <p>Hết nước đi. Đêm {w}, Ngày {b}.</p>
          : last?.move === PASS ? <p role="status">{name === 'Đêm' ? 'Ngày' : 'Đêm'} không có nước đi, <strong>{name}</strong> đi tiếp.</p>
            : mine && <p>Bạn cầm <strong>{name}</strong>. {w + b < 7 ? 'Kẹp quân đối phương vào giữa hai quân của bạn để lật.' : 'Chạm một ô có chấm.'}</p>}</div>
    </div>
  )
}

export function FlipCount({ chess, color }: { chess: Pos; color: Color }) {
  const n = (chess as Flip).count(color)
  return <span className="fl-count" role="img" aria-label={`${color === 'w' ? 'Bên Đêm' : 'Bên Ngày'}, ${n} quân`}><Face side={color} /><b>{n}</b></span>
}
