import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { pace, still } from '../lib/pace'
import { flick, play } from '../lib/sound'
import { type Card, type Event, TINT_NAMES, TINTS, type Tint, type UnoRoom, cardName, choices, sorted } from '../lib/uno'
import { Deal } from './Deal'
import { Leaf, UnoCard } from './UnoCard'

/** Lets something arrive from where it came: moves it there and back to its own place. */
function arrive(el: Element | null, from: string, ms: number, delay = 0) {
  const src = el?.closest('.un-table')?.querySelector(from)
  if (!el || !src || still()) return
  const a = src.getBoundingClientRect(), b = el.getBoundingClientRect()
  if (!b.width) return
  el.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) rotate(-24deg) scale(.55)`, zIndex: 9 }, { zIndex: 9 }], { duration: ms * pace(), delay, easing: 'cubic-bezier(.25, .75, .3, 1)', fill: 'backwards' })
}
const lean = (c: Card) => ((c * 37) % 23) - 11

function Top({ c, colour, from, moves }: { c: Card; colour: Tint; from: number | null; moves: boolean }) {
  const own = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => { if (moves && from !== null) arrive(own.current, `[data-seat="${from}"]`, 380) }, [])
  return <span ref={own} className="top" style={{ rotate: `${lean(c)}deg` }}><UnoCard c={c} chosen={colour} /></span>
}

/** Backs flying from the pile to whoever draws, for everybody but oneself: one's own cards come face up. */
function Backs({ log, me }: { log: Event[]; me: number | null }) {
  const last = log.at(-1)?.n ?? 0, seen = useRef(last), box = useRef<HTMLDivElement>(null)
  const [fly, setFly] = useState<{ id: number; seat: number; count: number }[]>([])
  useEffect(() => {
    if (last < seen.current) seen.current = 0
    const news = log.filter((e) => e.n > seen.current); seen.current = last
    for (const e of news) {
      if (e.t === 'play') play('move')
      if (e.t === 'caught') play(e.seat === me ? 'bad' : 'kick')
      if (e.t === 'last') play('dawn')
      if (e.t === 'draw' || e.t === 'take' || e.t === 'caught') for (let i = 0; i < Math.min(4, e.count); i++) flick(i * .09)
    }
    const add = news.flatMap((e) => ((e.t === 'draw' || e.t === 'take' || e.t === 'caught') && e.seat !== me && e.count ? [{ id: e.n, seat: e.seat, count: Math.min(4, e.count) }] : []))
    if (!add.length || still()) return
    setFly(add)
    const t = setTimeout(() => setFly([]), 900 * pace())
    return () => clearTimeout(t)
  }, [last])
  useLayoutEffect(() => {
    const own = box.current, deck = own?.closest('.un-table')?.querySelector('[data-deck]')?.getBoundingClientRect()
    if (!own || !deck) return
    const o = own.getBoundingClientRect()
    for (const el of own.querySelectorAll<HTMLElement>('[data-to]')) {
      const to = own.closest('.un-table')!.querySelector(`[data-seat="${el.dataset.to}"]`)?.getBoundingClientRect()
      if (!to) continue
      const at = (r: DOMRect, z: number) => `translate(${r.left + r.width / 2 - o.left}px, ${r.top + r.height / 2 - o.top}px) translate(-50%, -50%) scale(${z})`
      el.animate([{ transform: at(deck, 1), opacity: 1 }, { transform: at(to, .6), opacity: 1, offset: .85 }, { transform: at(to, .5), opacity: 0 }], { duration: 480 * pace(), delay: Number(el.dataset.i) * 110, easing: 'cubic-bezier(.3, .6, .3, 1)', fill: 'both' })
    }
  }, [fly])
  return <div className="un-fly" ref={box} aria-hidden="true">{fly.flatMap((f) => Array.from({ length: f.count }, (_, i) => <span key={`${f.id}-${i}`} data-to={f.seat} data-i={i}><UnoCard c={null} /></span>))}</div>
}

/** The two piles, with the way round and the colour that counts. */
export function Mat({ s, moves, onDraw, children }: { s: UnoRoom; moves: boolean; onDraw?: () => void; children?: ReactNode }) {
  const by = [...s.log].reverse().find((e) => e.t === 'play' && e.card === s.top), playing = s.status === 'playing'
  const deck = <>{[0, 1, 2].slice(0, Math.min(3, Math.ceil(s.deck / 20) || 0)).map((i) => <UnoCard key={i} c={null} />)}</>
  return (
    <div className={`un-mat c${s.colour}`}>
      {playing && <svg className={`way${s.dir < 0 ? ' back' : ''}`} viewBox="0 0 340 200" role="img" aria-label={s.dir > 0 ? 'Đi theo chiều kim đồng hồ' : 'Đi ngược chiều kim đồng hồ'}><g><path d="M274 36c50 36 50 92 0 128M66 164c-50-36-50-92 0-128" /><path d="M298 162l-24 2 3-24M42 38l24-2-3 24" /></g></svg>}
      <div className="un-piles">
        {onDraw ? <button className="un-deck live" data-deck onClick={onDraw} aria-label={s.due ? `Rút ${s.due} lá` : 'Rút bài'}>{deck}<b>{s.deck}</b></button> : <span className="un-deck" data-deck role="img" aria-label={`Còn ${s.deck} lá để rút`}>{deck}<b aria-hidden="true">{s.deck}</b></span>}
        <span className="un-pile" data-pile>
          {(s.under ?? []).map((c) => <span key={c} className="old" style={{ rotate: `${lean(c)}deg` }}><UnoCard c={c} /></span>)}
          {s.top !== null && <Top key={`${s.hand}-${s.top}-${by?.n ?? 0}`} c={s.top} colour={s.colour} from={by?.seat ?? null} moves={moves} />}
          {s.due > 0 && <b className="due" key={s.due}>+{s.due}</b>}
        </span>
      </div>
      {playing && <p className="tint" key={s.colour}><Leaf of={s.colour} size={20} />Màu {TINT_NAMES[s.colour]}</p>}
      {children}
    </div>
  )
}

/** One's own cards. Those that fit stand out; a tap plays them, and a wild one first asks for a colour. */
export function Hand({ s, moves, busy, onPlay }: { s: UnoRoom; moves: boolean; busy: boolean; onPlay: (c: Card, colour?: Tint) => void }) {
  const mine = s.cards ?? [], can = choices(s), turn = s.turn === s.seat, [asks, setAsks] = useState<Card | null>(null), list = useRef<HTMLUListElement>(null), had = useRef<{ hand: number; cards: Set<Card> }>({ hand: s.hand, cards: new Set(mine) })
  const wild = asks !== null && can.includes(asks) ? asks : null
  useLayoutEffect(() => {
    if (moves && had.current.hand === s.hand) mine.filter((c) => !had.current.cards.has(c)).forEach((c, i) => arrive(list.current?.querySelector(`[data-card="${c}"]`) ?? null, '[data-deck]', 420, Math.min(i, 5) * 110))
    had.current = { hand: s.hand, cards: new Set(mine) }
  }, [mine.join()])
  return (
    <div className="un-own">
      {wild !== null && <div className="un-pick" role="group" aria-label="Chọn màu"><p><strong>Chọn màu cho lá {cardName(wild).toLowerCase()}</strong></p>{TINTS.map((t) => <button key={t} className={`c${t}`} disabled={busy} onClick={() => { setAsks(null); onPlay(wild, t) }}><Leaf of={t} size={30} />{TINT_NAMES[t]![0]!.toUpperCase() + TINT_NAMES[t]!.slice(1)}</button>)}<button className="btn plain" onClick={() => setAsks(null)}>Thôi</button></div>}
      <ul className={`un-hand${turn ? ' turn' : ''}${mine.length > 14 ? ' many' : ''}`} ref={list} aria-label="Bài của bạn">{sorted(mine).map((c) => {
        const fits = can.includes(c)
        return <li key={c} className={`${fits ? 'fits' : ''}${wild === c ? ' held' : ''}`}>{fits ? <button disabled={busy} aria-label={`Đánh ${cardName(c).toLowerCase()}`} onClick={() => (c % 54 >= 52 ? setAsks(wild === c ? null : c) : onPlay(c))}><UnoCard c={c} /></button> : <span><UnoCard c={c} /></span>}</li>
      })}</ul>
    </div>
  )
}

export function UnoTable({ s, deal, children }: { s: UnoRoom; deal: 'fly' | 'turn' | null; children: ReactNode }) {
  const ins = s.seats.flatMap((p, i) => (p?.in ? [i] : []))
  return (
    <div className={`un-table${deal === 'fly' ? ' dealing' : ''}`}>
      {children}
      <Backs log={s.log} me={s.seat} />
      {deal === 'fly' && <Deal key={s.hand} className="un-dealt" back={<UnoCard c={null} />} deck={(t) => t.querySelector('[data-deck]')} to={(t) => { const mine = [...t.querySelectorAll('.un-hand .uc')]; return Array.from({ length: 7 }, (_, r) => ins.map((i) => (i === s.seat ? mine[r] : t.querySelector(`[data-seat="${i}"]`)))).flat() }} />}
    </div>
  )
}
