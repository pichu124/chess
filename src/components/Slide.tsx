import { useEffect, useId, useRef, useState } from 'react'
import type { Values } from './Host'

export interface Slider {
  /** What the slider stops at, from the least to the most. Typing reaches everything in between. */
  stops: number[]
  at: (v: Values) => number; set: (v: Values, n: number) => Values
  show: (n: number) => string
  /** The boxes to type in, each a number of times the amount. */
  inputs: { label: string; times: number }[]
  note: (v: Values) => string
}

/** An amount to drag or to type. It counts once the slider is let go or the box is left, so that a room is not told of every step in between. */
export function Slide({ label, of, value, onChange }: { label: string; of: Slider; value: Values; onChange: (v: Values) => void }) {
  const [drag, setDrag] = useState<number | null>(null), [typed, setTyped] = useState<{ box: number; text: string } | null>(null)
  const range = useRef<HTMLInputElement>(null), id = useId()
  const now = of.at(value), at = drag ?? now, shown = drag === null ? value : of.set(value, drag)
  const near = of.stops.reduce((best, s, i) => (Math.abs(s - at) < Math.abs(of.stops[best]! - at) ? i : best), 0)
  const commit = (n: number) => { setDrag(null); setTyped(null); const next = of.set(value, n); if (of.at(next) !== now) onChange(next) }
  const latest = useRef(commit)
  latest.current = commit
  // React's own change event comes with every step; the browser's comes when the slider is let go.
  useEffect(() => {
    const el = range.current!, done = () => latest.current(of.stops[Number(el.value)]!)
    el.addEventListener('change', done)
    return () => el.removeEventListener('change', done)
  }, [of])
  const read = (text: string, times: number) => (text ? commit(Math.ceil(Number(text) / times)) : setTyped(null))
  return (
    <fieldset className="slide">
      <legend>{label}</legend>
      <div className="slide-row">
        <input ref={range} type="range" aria-label={label} aria-describedby={id} aria-valuetext={of.show(at)} min={0} max={of.stops.length - 1} value={near} onChange={(e) => setDrag(of.stops[Number(e.target.value)]!)} />
        <span className="slide-boxes">{of.inputs.map((b, i) => <span key={b.label}>{i > 0 && '/'}<input inputMode="numeric" autoComplete="off" enterKeyHint="done" aria-label={b.label} style={{ width: `${of.show(of.stops.at(-1)!).split('/')[i]!.length + 1.6}ch` }}
          value={typed?.box === i ? typed.text : (at * b.times).toLocaleString('vi-VN')}
          onFocus={(e) => e.target.select()} onChange={(e) => setTyped({ box: i, text: e.target.value.replace(/\D/g, '').slice(0, 7) })}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } else if (e.key === 'Escape') setTyped(null) }}
          onBlur={() => typed?.box === i && read(typed.text, b.times)} /></span>)}</span>
      </div>
      <p className="quiet" id={id}>{of.show(of.stops[0]!)} đến {of.show(of.stops.at(-1)!)}. {of.note(shown)}</p>
    </fieldset>
  )
}
