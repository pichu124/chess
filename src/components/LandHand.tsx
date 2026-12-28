import { type ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CARDS, COST, type Five, type Flight, GOODS, type LandEvent, type LandRoom, type Offer, type Seat, bankTakes, covers, flights, none, rates, total } from '../lib/land'
import { pace, still } from '../lib/pace'
import { flick } from '../lib/sound'
import { Deed, Good } from './LandArt'

/** Cards flying between the tiles, the players and one's own hand. */
export function Flights({ news, s, me }: { news: LandEvent[]; s: LandRoom; me: Seat | null }) {
  const [now, setNow] = useState<{ key: number; list: (Flight & { x: number; y: number; dx: number; dy: number })[] } | null>(null), box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (still()) return
    const spot = (at: string) => { const b = document.querySelector(`[data-at="${at}"]`)?.getBoundingClientRect(); return b && b.width ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null }
    const list = news.flatMap((e) => flights(e, s, me)).slice(0, 24).flatMap((f) => { const a = spot(f.from), b = spot(f.to); return a && b ? [{ ...f, ...a, dx: b.x - a.x, dy: b.y - a.y }] : [] })
    if (list.length) setNow({ key: Date.now(), list })
  }, [news])
  useEffect(() => {
    if (!now) return
    const k = pace(), all = [...box.current!.children], runs = all.map((el, i) => {
      const { dx, dy } = now.list[i]!, mid = `translate(${dx * .4}px, ${dy * .4 - 46}px) scale(1.5)`
      flick((i * 70 * k) / 1000)
      return el.animate([{ transform: 'translate(0, 0) scale(.3)', opacity: 0 }, { transform: 'translate(0, -14px) scale(1.3)', opacity: 1, offset: .2 }, { transform: mid, opacity: 1, offset: .55 }, { transform: `translate(${dx}px, ${dy}px) scale(.8)`, opacity: .9 }], { duration: 820 * k, delay: i * 70 * k, fill: 'both', easing: 'ease-in-out' })
    })
    const t = setTimeout(() => setNow(null), (820 + now.list.length * 70) * k + 40)
    return () => { clearTimeout(t); runs.forEach((r) => r.cancel()) }
  }, [now?.key])
  return now && createPortal(<div className="flights" key={now.key} ref={box} aria-hidden="true">{now.list.map((f, i) => <span key={i} style={{ left: f.x, top: f.y }}><Good g={f.good} size={30} /></span>)}</div>, document.body)
}

/** A few goods in a row, such as a price. */
export const Heap = ({ f, size = 20 }: { f: readonly number[]; size?: number }) => <span className="heap" role="img" aria-label={f.flatMap((n, g) => (n ? [`${n} ${GOODS[g]!.toLowerCase()}`] : [])).join(', ')}>{f.map((n, g) => (n ? <span key={g}><Good g={g} size={size} />{n > 1 && <b>{n}</b>}</span> : null))}</span>

/** What one holds, always in sight under the island. */
export const Hand = ({ hand }: { hand: Five }) => <ul className="goods" aria-label="Tài nguyên của bạn">{hand.map((n, g) => <li key={g} className={n ? '' : 'empty'} data-at={`good-${g}`}><Good g={g} size={30} /><b key={n}>{n}</b><small>{GOODS[g]}</small></li>)}</ul>

/** Counting out goods with a plus and a minus each. */
export function Count({ label, value, max, onChange, note }: { label: string; value: Five; max: (g: number) => number; onChange: (v: Five) => void; note?: (g: number) => string }) {
  const set = (g: number, d: number) => onChange(value.map((n, i) => (i === g ? n + d : n)) as Five)
  return (
    <div className="count" role="group" aria-label={label}><strong>{label}</strong>
      <ul>{GOODS.map((n, g) => <li key={g} className={value[g] ? 'on' : ''}>
        <button type="button" className="more" disabled={value[g]! >= max(g)} aria-label={`Thêm ${n.toLowerCase()}`} onClick={() => set(g, 1)}><Good g={g} size={28} /><b>{value[g]}</b></button>
        <button type="button" className="less" disabled={!value[g]} aria-label={`Bớt ${n.toLowerCase()}`} onClick={() => set(g, -1)}>−</button>
        {note && <small>{note(g)}</small>}
      </li>)}</ul>
    </div>
  )
}
export function Drop({ hand, owes, busy, onDrop }: { hand: Five; owes: number; busy: boolean; onDrop: (f: Five) => void }) {
  const [f, setF] = useState(none), n = total(f)
  return <div className="land-box"><p><strong>Ra 7, bạn có trên 7 lá nên phải bỏ {owes} lá.</strong></p><Count label="Chọn lá để bỏ" value={f} max={(g) => (n < owes ? hand[g]! : f[g]!)} onChange={setF} /><button className="btn primary" disabled={busy || n !== owes} onClick={() => onDrop(f)}>{n < owes ? `Chọn thêm ${owes - n} lá` : `Bỏ ${owes} lá`}</button></div>
}

/** Offers to the table and trades with the store, from the same two rows. */
export function Trade({ s, me, busy, onOffer, onBank, onClose }: { s: LandRoom; me: Seat; busy: boolean; onOffer: (give: Five, want: Five) => void; onBank: (give: Five, want: Five) => void; onClose: () => void }) {
  const [give, setGive] = useState(none), [want, setWant] = useState(none), rate = rates(s, me), hand = s.hand!
  const real = total(give) > 0 && total(want) > 0 && covers(hand, give), store = real && bankTakes(give, want, rate, s.bank)
  return (
    <div className="land-box trade">
      <Count label="Bạn đưa" value={give} max={(g) => (want[g] ? 0 : hand[g]!)} onChange={setGive} note={(g) => `kho ${rate[g]}:1`} />
      <Count label="Bạn muốn" value={want} max={(g) => (give[g] ? 0 : 9)} onChange={setWant} />
      <div className="row"><button className="btn primary" disabled={busy || !real} onClick={() => onOffer(give, want)}>Rao với mọi người</button><button className="btn" disabled={busy || !store} onClick={() => onBank(give, want)}>Đổi với kho</button><button className="btn plain" onClick={onClose}>Thôi</button></div>
      {real && !store && <p className="quiet">Đổi với kho phải đúng tỉ lệ ghi dưới mỗi loại, ví dụ {rate[0]} gỗ lấy 1 lá khác.</p>}
    </div>
  )
}
/** An offer on the table, as its maker sees it and as everybody else does. */
export function OfferBox({ offer, s, me, name, busy, onDeal, onAnswer, onWithdraw }: { offer: Offer; s: LandRoom; me: Seat | null; name: (x: Seat) => string; busy: boolean; onDeal: (x: Seat) => void; onAnswer: (yes: boolean) => void; onWithdraw: () => void }) {
  const mine = me === s.side, others = ([0, 1, 2, 3] as Seat[]).filter((x) => x !== s.side && s.plays[x]), answer = me === null ? null : offer.answers[me], can = !!s.hand && covers(s.hand, offer.want), waiting = others.some((x) => offer.answers[x] === null)
  return (
    <div className="land-box offer" role="status">
      <p><strong>{mine ? 'Bạn' : name(s.side)} đưa</strong> <Heap f={offer.give} size={26} /> <strong>lấy</strong> <Heap f={offer.want} size={26} /></p>
      {mine ? <>
        <div className="row">{others.map((x) => (offer.answers[x] ? <button key={x} className="btn primary" disabled={busy} onClick={() => onDeal(x)}>Đổi với {name(x)}</button> : <span key={x} className="quiet">{name(x)} {offer.answers[x] === null ? 'đang nghĩ…' : 'không đổi'}</span>))}</div>
        <button className="btn plain" disabled={busy} onClick={onWithdraw}>{waiting || others.some((x) => offer.answers[x]) ? 'Rút lại' : 'Đóng'}</button>
      </> : me !== null && s.plays[me] && (answer === null
        ? <div className="row"><button className="btn primary" disabled={busy || !can} onClick={() => onAnswer(true)}>{can ? 'Đồng ý đổi' : 'Bạn không đủ để đổi'}</button><button className="btn" disabled={busy} onClick={() => onAnswer(false)}>Không đổi</button></div>
        : <p className="quiet">{answer ? `Bạn đã đồng ý. Chờ ${name(s.side)} chọn người đổi.` : 'Bạn không đổi lần này.'}</p>)}
    </div>
  )
}

/** The cards in one's hand. One of them can be used each turn, not the turn it was bought. */
export function Deeds({ s, myTurn, busy, onUse }: { s: LandRoom; myTurn: boolean; busy: boolean; onUse: (card: number, more?: { take?: Five; good?: number }) => void }) {
  const [open, setOpen] = useState<number | null>(null), [take, setTake] = useState(none), cards = s.cards!
  if (!total(cards)) return null
  const ready = (c: number) => myTurn && !s.used && (s.phase === 'roll' || s.phase === 'main') && c !== 1 && cards[c]! > s.fresh![c]!
  const use = (more?: { take?: Five; good?: number }) => { onUse(open!, more); setOpen(null); setTake(none()) }, need = Math.min(2, total(s.bank))
  const why = open === null || open === 1 || ready(open) ? null : !myTurn ? 'Chờ đến lượt bạn mới dùng được.' : s.used ? 'Mỗi lượt chỉ dùng được 1 thẻ.' : cards[open]! <= s.fresh![open]! ? 'Thẻ mới mua, lượt sau mới dùng được.' : 'Lúc này chưa dùng được.'
  let act: ReactNode = null
  if (open !== null && ready(open)) act = open === 3 ? <><Count label={`Chọn ${need} tài nguyên`} value={take} max={(g) => (total(take) < need ? s.bank[g]! : take[g]!)} onChange={setTake} /><button className="btn primary" disabled={busy || total(take) !== need} onClick={() => use({ take })}>Lấy về</button></>
    : open === 4 ? <div className="row">{GOODS.map((n, g) => <button key={g} className="btn" disabled={busy} onClick={() => use({ good: g })}><Good g={g} size={22} /> Gom {n.toLowerCase()}</button>)}</div>
    : <button className="btn primary" disabled={busy} onClick={() => use()}>Dùng {CARDS[open]!.name}</button>
  return (
    <div className="deeds">
      <ul aria-label="Thẻ của bạn">{cards.map((n, c) => (n ? <li key={c}><button type="button" className={`deed${ready(c) ? ' ready' : ''}`} aria-expanded={open === c} onClick={() => setOpen(open === c ? null : c)}><Deed card={c} size={22} />{CARDS[c]!.name}{n > 1 && <b>×{n}</b>}</button></li> : null))}</ul>
      {open !== null && !!cards[open] && <div className="land-box"><p><strong>{CARDS[open]!.name}.</strong> {CARDS[open]!.about}</p>{act}{why && <p className="quiet">{why}</p>}</div>}
    </div>
  )
}
export const Prices = () => <ul className="prices">{([['Đường', 'road'], ['Làng, 1 điểm', 'home'], ['Thành phố, 2 điểm', 'town'], ['Thẻ', 'card']] as const).map(([n, k]) => <li key={k}><span>{n}</span><Heap f={COST[k]} /></li>)}</ul>
