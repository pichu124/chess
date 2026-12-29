import { type ReactNode, useEffect, useRef, useState } from 'react'
import { ACE, type Duel, FOUL, type Lay, PAY, type Pay, ROWS, ROW_NAMES, SWEEP, WHITES, foul, rowsOf, settle, signed, weigh, whiteOf, worth } from '../lib/binh'
import { type Card, cardName, handName, handOf } from '../lib/poker'
import { play } from '../lib/sound'
import { times } from './BinhPay'
import { PlayingCard } from './Cards'
import { Asked } from './Door'
import { Bubble } from './Talk'
import { Face, Stool } from './Faces'

export const Points = ({ n }: { n: number }) => <b className={n > 0 ? 'up' : n < 0 ? 'down' : ''}>{signed(n)}</b>
/** The way people lay them out: the three cards on top, the strongest row nearest to them. */
const DOWN = [2, 1, 0] as const
const list = (l: readonly string[]) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} và ${l.at(-1)}`)

/** Rows that beat the one in front of them, in words. Empty when all is well. */
export function troubles(lay: Lay): string[] {
  if (whiteOf(lay)) return []
  const w = rowsOf(lay).map(weigh)
  return [1, 2].filter((i) => w[i]! > w[i - 1]!).map((i) => `${ROW_NAMES[i]} đang mạnh hơn ${ROW_NAMES[i - 1]!.toLowerCase()}`)
}

/** One's own thirteen cards. Two taps swap two cards, and so does dragging one onto another. */
export function Arrange({ lay, pay = PAY, onLay, locked }: { lay: Lay; pay?: Pay; onLay: (l: Lay) => void; locked?: boolean }) {
  const [picked, setPicked] = useState<number | null>(null)
  const [drag, setDrag] = useState<{ at: number; x: number; y: number; over: number | null } | null>(null)
  const swallow = useRef(false), stop = useRef<(() => void) | null>(null)
  useEffect(() => () => stop.current?.(), [])
  useEffect(() => { if (locked) { setPicked(null); stop.current?.() } }, [locked])
  const swap = (a: number, b: number) => { const l = [...lay]; [l[a], l[b]] = [l[b]!, l[a]!]; play('move'); onLay(l) }
  const tap = (at: number) => {
    if (swallow.current) { swallow.current = false; return }
    if (picked === null) return setPicked(at)
    setPicked(null)
    if (picked !== at) swap(picked, at)
  }
  const grab = (at: number, e: React.PointerEvent) => {
    if (locked || e.button) return
    stop.current?.(); swallow.current = false
    const { clientX, clientY, pointerId } = e
    let over: number | null = null, moved = false
    const move = (m: PointerEvent) => {
      if (m.pointerId !== pointerId) return
      const x = m.clientX - clientX, y = m.clientY - clientY
      if (!moved && Math.hypot(x, y) < 8) return
      moved = true
      const to = document.elementsFromPoint(m.clientX, m.clientY).map((el) => el.closest<HTMLElement>('[data-at]')?.dataset.at).find((d) => d !== undefined && +d !== at)
      over = to === undefined ? null : +to
      setDrag({ at, x, y, over })
    }
    const end = (m: PointerEvent) => {
      if (m.pointerId !== pointerId) return
      stop.current?.()
      if (!moved) return
      // The click that follows a drag is not a tap. When none follows, the next press clears this.
      swallow.current = true; setPicked(null)
      if (m.type === 'pointerup' && over !== null) swap(at, over)
    }
    stop.current = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); stop.current = null; setDrag(null) }
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end)
  }
  const rows = rowsOf(lay), w = rows.map(weigh), white = whiteOf(lay)
  return (
    <div className={`bi-rows${locked ? ' locked' : ''}`}>
      {DOWN.map((r) => {
        const hand = handOf(rows[r]!), wrong = !white && ((r > 0 && w[r]! > w[r - 1]!) || (r < 2 && w[r + 1]! > w[r]!)), n = worth(r, hand.kind, pay)
        return (
          <div key={r} className={`bi-row${wrong ? ' wrong' : ''}`} role="group" aria-label={ROW_NAMES[r]}>
            <p><strong>{ROW_NAMES[r]}</strong> <span>{handName(hand)}</span>{n > 1 && !white && <em>thắng ăn {n}</em>}</p>
            <div>{rows[r]!.map((c, i) => {
              const at = ROWS[r]![0] + i, held = drag?.at === at
              return (
                <button key={c} type="button" data-at={at} data-card={c} className={`${picked === at ? 'picked' : ''}${held ? ' held-up' : ''}${drag?.over === at ? ' target' : ''}`} disabled={locked} aria-pressed={picked === at} aria-label={`${cardName(c)}, ${ROW_NAMES[r]!.toLowerCase()}`}
                  style={held ? { transform: `translate(${drag.x}px, ${drag.y}px) rotate(3deg)` } : undefined} onPointerDown={(e) => grab(at, e)} onClick={() => tap(at)}>
                  <PlayingCard c={c} className={hand.used.includes(c) && hand.kind > 0 ? 'in' : ''} />
                </button>
              )
            })}</div>
          </div>
        )
      })}
    </div>
  )
}

/** Turns the rows of a hand over one after another: 0 all face down, 1 to 3 that many rows, 4 the sum. `hand` is 0 while nothing is to be shown. */
export function useReveal(hand: number): [number, () => void] {
  // Somebody who opens the page after a hand is over sees the end of it.
  const [at, setAt] = useState({ hand, step: hand ? 4 : 0 }), step = at.hand === hand ? at.step : 0
  useEffect(() => {
    if (!hand || step > 3) return
    if (step) play('drop')
    const t = setTimeout(() => setAt({ hand, step: step + 1 }), step === 0 ? 700 : 1800)
    return () => clearTimeout(t)
  }, [hand, step])
  return [step, () => setAt({ hand, step: 4 })]
}

const label = (lay: Lay, pay: Pay) => { const w = whiteOf(lay, pay); return w ? WHITES[w.kind].name : foul(lay) ? 'Binh lủng' : null }
/** Everybody's hands on the mat, one's own nearest. */
export function Reveal({ lays, pay = PAY, names, seats, me, step }: { pay?: Pay; lays: (Lay | null)[]; names: string[]; seats: number[]; me: number | null; step: number }) {
  const { net, parts } = settle(lays, pay), order = lays.flatMap((l, i) => (l && i !== me ? [i] : [])).concat(me !== null && lays[me] ? [me] : [])
  const top = Math.max(...net)
  return (
    <ul className={`bi-hands n${order.length}`}>{order.map((i) => {
      const lay = lays[i]!, rows = rowsOf(lay), said = step > 3 ? label(lay, pay) : null, white = !!whiteOf(lay)
      return (
        <li key={i} className={`${i === me ? 'own' : ''}${step > 3 && net[i]! > 0 && net[i] === top ? ' won' : ''}`} data-seat={i}>
          <header><Face seat={seats[i]!} mood={step > 3 && net[i]! > 0 ? 'joy' : 'awake'} /><strong>{names[i]}</strong>{step > 3 && <Points n={net[i]!} />}</header>
          {DOWN.map((r) => {
            const open = step > r, hand = handOf(rows[r]!), n = parts[i]![r]!
            return (
              <div key={r} className={`bi-line${step === r + 1 ? ' now' : ''}`}>
                <span className="fan">{rows[r]!.map((c: Card) => <PlayingCard key={`${c}${open}`} c={open ? c : null} className={open ? (step === r + 1 ? 'turned' : '') : ''} />)}</span>
                {open && !white && <Points n={n} />}
                <small>{open ? handName(hand) : ROW_NAMES[r]}</small>
              </div>
            )
          })}
          {!!pay[ACE] && <p className={`aces${step > 3 ? '' : ' later'}`}>{lay.filter((c) => c >= 48).length} lá A <Points n={parts[i]![4]} /></p>}
          {said && <p className={white ? 'white' : 'foul'}>{said}</p>}
        </li>
      )
    })}</ul>
  )
}

const tell = (d: Duel, pay: Pay) => (d.aces ? `${fought(d, pay)}, lá A ${signed(d.aces)}` : fought(d, pay))
const fought = (d: Duel, pay: Pay) => {
  const n = d.total - d.aces
  if (d.why === 'white') return n ? (n > 0 ? 'ăn tới trắng' : 'thua tới trắng') : 'cùng tới trắng, hòa'
  if (d.why === 'foul' && !n) return 'cùng binh lủng, hòa'
  const won = d.rows.flatMap((n, i) => (n > 0 ? [i] : [])), lost = d.rows.flatMap((n, i) => (n < 0 ? [i] : [])), called = (l: number[]) => list(l.map((i) => ROW_NAMES[i]!.toLowerCase()))
  if (won.length === 3 || lost.length === 3) return [`${won.length ? 'ăn' : 'thua'} cả 3 chi`, d.why === 'foul' ? 'binh lủng' : 'sập làng', times(pay[d.why === 'foul' ? FOUL : SWEEP]!)].filter(Boolean).join(', ').replace('làng, gấp', 'làng gấp').replace('lủng, gấp', 'lủng gấp')
  return [won.length && `ăn ${called(won)}`, lost.length && `thua ${called(lost)}`].filter(Boolean).join(', ') || 'hòa cả 3 chi'
}
/** Where one's points came from, person by person. */
export function Account({ lays, pay = PAY, names, me }: { pay?: Pay; lays: (Lay | null)[]; names: string[]; me: number }) {
  const { duels } = settle(lays, pay)
  return <ul className="book duels">{duels[me]!.map((d, i) => d && <li key={i}><span>{names[i]}</span><small>{tell(d, pay)}</small><Points n={d.total} /></li>)}</ul>
}

export interface Sitter { name: string; note?: string; ready?: boolean; away?: boolean; total?: number; turn?: boolean }
/** Who sits around the mat. An empty place can be a button. */
export function Sitters({ seats, me, says, onSit, asked, wanted, busy }: { seats: (Sitter | null)[]; me: number | null; says?: Record<string, number>; onSit?: (i: number) => void; asked?: (i: number) => string | null; wanted?: number | null; busy?: boolean }) {
  return (
    <ul className="bi-seats">{seats.map((p, i) => (
      <li key={i} className={`${p ? '' : 'free'}${i === me ? ' own' : ''}${p?.away ? ' out' : ''}${p?.ready ? ' ready' : ''}`}>
        {p ? <><Bubble code={says?.[String(i)]} /><Face seat={i} mood={p.away ? 'asleep' : 'awake'} /><strong>{i === me ? 'Bạn' : p.name}</strong>{p.total !== undefined && <Points n={p.total} />}{p.note && <small>{p.note}</small>}</>
          : asked?.(i) ? <><Stool /><Asked name={asked(i)!} /></>
          : onSit ? <button type="button" disabled={busy} aria-pressed={wanted === i} aria-label={`Ngồi chỗ ${i + 1}`} onClick={() => onSit(i)}><Stool /><strong>{me === null ? 'Ngồi đây' : 'Đổi chỗ'}</strong></button> : <><Stool /><small>Trống</small></>}
      </li>
    ))}</ul>
  )
}

/** Seconds left. `onEnd` is called once. */
export function Clock({ ms, since, label = 'Còn', onEnd }: { ms: number; since: number; label?: string; onEnd?: () => void }) {
  const [now, setNow] = useState(Date.now()), ended = useRef(false), end = useRef(onEnd)
  end.current = onEnd
  useEffect(() => { ended.current = false; const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t) }, [ms, since])
  const left = ms - (Math.max(now, since) - since), s = Math.max(0, Math.ceil(left / 1000))
  useEffect(() => { if (left <= 0 && !ended.current) { ended.current = true; end.current?.() } }, [left <= 0])
  return <p className={`bi-clock${s <= 10 ? ' soon' : ''}`} role="timer">{label} <b>{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</b></p>
}

export const Mat = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`bi-mat ${className}`}><div>{children}</div></div>
