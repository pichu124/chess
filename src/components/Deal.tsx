import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { still } from '../lib/pace'
import { flick } from '../lib/sound'

/** From the deck to the last card down. */
const FLIGHT = 420, TURN = 620
const gap = (cards: number) => Math.min(110, 1500 / Math.max(1, cards))

/** Whether a hand is being dealt just now: first the cards fly, then one's own turn over. Only for a hand that began while
 *  the page was open; `first` says that the very first one did too. Settled while rendering, so that no card shows early. */
export function useDeal(hand: number | null, cards: number, first = false): 'fly' | 'turn' | null {
  const [at, setAt] = useState<{ hand: number | null; step: 'fly' | 'turn' | null }>({ hand: null, step: null })
  let step = at.step
  if (hand !== null && hand !== at.hand) {
    step = hand > 0 && cards > 0 && (at.hand !== null || first) && !still() ? 'fly' : null
    setAt({ hand, step })
  }
  useEffect(() => {
    if (!step) return
    const t = setTimeout(() => setAt({ hand, step: step === 'fly' ? 'turn' : null }), step === 'fly' ? FLIGHT + gap(cards) * cards + 80 : TURN)
    return () => clearTimeout(t)
  }, [hand, step])
  return step
}

/** The deck and the backs that fly from it. `to` finds where the cards belong, in the order they are dealt; those places
 *  stay hidden meanwhile. `table` is the box this sits in, with `position: relative`. */
export function Deal({ to, deck, className = '', back }: { to: (table: Element) => (Element | null | undefined)[]; deck: (table: Element) => Element | null; className?: string; back: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [places, setPlaces] = useState<{ x: number; y: number; w: number; a: number; gone: boolean }[]>([])
  const [from, setFrom] = useState<{ x: number; y: number } | null>(null)
  useLayoutEffect(() => {
    const own = box.current!.getBoundingClientRect(), at = (el: Element) => { const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2 - own.left, y: b.top + b.height / 2 - own.top } }
    // Somebody whose cards do not lie on the table takes them up at once.
    const size = (el: Element) => (el.matches('.pc, .uc') ? { w: el.clientWidth || (el as HTMLElement).offsetWidth, gone: false } : { w: 34, gone: true })
    const table = box.current!.parentElement!, middle = deck(table)
    setFrom(middle ? at(middle) : { x: own.width / 2, y: own.height / 2 })
    setPlaces(to(table).flatMap((el, i) => (el ? [{ ...at(el), ...size(el), a: ((i * 47) % 13) - 6 }] : [])))
  }, [])
  useEffect(() => {
    if (!from || !places.length) return
    const step = gap(places.length), all = [...box.current!.querySelectorAll<HTMLElement>('.flying')]
    const runs = all.map((el, i) => {
      const p = places[i]!, start = `translate(${from.x}px, ${from.y}px) translate(-50%, -50%)`, end = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`
      const lift = `translate(${(from.x + p.x) / 2}px, ${(from.y + p.y) / 2 - 22}px) translate(-50%, -50%)`, spin = i % 2 ? -1 : 1
      // Thrown out fast, spinning, and slowing down as it lands.
      const run = el.animate([
        { transform: `${start} rotate(0deg) scale(1)`, opacity: 1, easing: 'cubic-bezier(.3, .3, .6, 1)' },
        { transform: `${lift} rotate(${spin * 130}deg) scale(1.14)`, opacity: 1, offset: .5, easing: 'cubic-bezier(.2, .6, .3, 1)' },
        { transform: `${end} rotate(${spin * 180 + p.a}deg) scale(${p.gone ? .55 : 1})`, opacity: p.gone ? 0 : 1 },
      ], { duration: FLIGHT, delay: i * step, fill: 'both' })
      if (step > 60 || i % 2 === 0) flick(i * step / 1000)
      return run
    })
    return () => runs.forEach((r) => r.cancel())
  }, [places])
  return (
    <div className={`deal ${className}`} ref={box} aria-hidden="true">
      {from && <span className="deck" style={{ left: from.x, top: from.y }}>{[0, 1, 2, 3].map((i) => <i key={i} style={{ transform: `translate(${-i * 1.4}px, ${-i * 1.8}px)` }}>{back}</i>)}</span>}
      {places.map((p, i) => <span key={i} className="flying" style={{ '--w': `${p.w}px`, zIndex: i } as React.CSSProperties}>{back}</span>)}
    </div>
  )
}
