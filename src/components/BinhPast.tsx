import { useState } from 'react'
import type { BinhPast } from '../lib/onlineBinh'
import { useInView } from './LongList'
import { Mat, Points, Reveal } from './BinhMat'

/** A hand that is over. `open` has the cards; without it they are asked for when somebody wants to see them. */
export interface PastHand { hand: number; net: { name: string; net: number }[]; open?: BinhPast }
export const pastHand = (h: BinhPast): PastHand => ({ hand: h.hand, net: h.laid.flatMap((l, i) => (l ? [{ name: h.names[i]!, net: h.net[i]! }] : [])), open: h })

export function PastRow({ h, load }: { h: PastHand; load?: () => Promise<BinhPast | undefined> }) {
  const [shown, setShown] = useState(false)
  const [asked, setAsked] = useState<BinhPast | null | undefined>()
  const cards = h.open ?? asked, row = useInView<HTMLLIElement>(shown, cards)
  const toggle = () => { setShown(!shown); if (!shown && !cards && load) void load().then((x) => setAsked(x ?? null), () => setAsked(null)) }
  return (
    <li className={`hand-row binh-row${shown ? ' open' : ''}`} ref={row}>
      <button aria-expanded={shown} onClick={toggle}><span className="n">Ván {h.hand}</span><span className="nets">{h.net.map((x, i) => <span key={i}>{x.name || 'Một người'} <Points n={x.net} /></span>)}</span></button>
      {shown && (cards ? <Mat><Reveal lays={cards.laid} pay={cards.pay} names={cards.names.map((n, i) => n || `Người ${i + 1}`)} seats={[0, 1, 2, 3]} me={null} step={4} /></Mat> : <p className="quiet">{cards === null ? 'Ván này không còn lưu bài.' : 'Đang tải bài…'}</p>)}
    </li>
  )
}
