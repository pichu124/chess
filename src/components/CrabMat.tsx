import { type CSSProperties, useState } from 'react'
import { type CrabRoom, PICS, PIC_NAMES, type Pic, shows } from '../lib/crab'
import { still } from '../lib/pace'
import { Print } from './CrabArt'
import { DISCS } from './Faces'

/** Points on the mat in the colour of whoever put them there. Machines decide at once, but are shown to take their time. */
export function Chip({ n, seat, own, late = 0 }: { n: number; seat: number; own?: boolean; late?: number }) {
  const [delay] = useState(() => (still() ? 0 : late))
  return <span className={`cr-chip${own ? ' own' : ''}`} style={{ '--c': DISCS[seat], animationDelay: `${delay}ms` } as CSSProperties}><b>{n}</b></span>
}

/** The six pictures. `mine` is what oneself has put down, which may be ahead of the server; `told`: the dice may be seen. */
export function Pictures({ s, mine, chip, onPut, told, since }: { s: CrabRoom; mine: number[] | null; chip: number; onPut?: (p: Pic) => void; told: boolean; since: number }) {
  const dice = told && s.result ? s.result.dice : null
  return (
    <ul className={`cr-mat${dice ? ' told' : ''}`}>{PICS.map((p) => {
      const times = dice ? shows(dice, p) : 0, here = s.seats.flatMap((_, x) => { const n = x === s.seat && mine ? mine[p]! : s.bets[x]![p]!; return n ? [{ x, n }] : [] })
      const inside = <><Print p={p} /><strong>{PIC_NAMES[p]}</strong><span className="on">{here.sort((a, b) => +(b.x === s.seat) - +(a.x === s.seat)).map(({ x, n }) => <Chip key={`${s.round}-${x}`} seat={x} n={n} own={x === s.seat} late={s.seats[x]?.bot ? Math.max(0, 2300 + ((x * 619 + p * 230) % 2700) - (s.agoMs ?? 1e6) - since) : 0} />)}</span>{times > 0 && <b className="times">{times > 1 ? `Ra ${times}` : 'Ra'}</b>}</>
      const own = mine?.[p] ?? 0
      return <li key={p} className={dice ? (times ? 'hit' : 'miss') : ''}>{onPut ? <button onClick={() => onPut(p)} aria-label={`Đặt ${chip} vào ${PIC_NAMES[p]!.toLowerCase()}${own ? `, đang có ${own}` : ''}`}>{inside}</button> : <div role="group" aria-label={`${PIC_NAMES[p]}${own ? `, bạn đặt ${own}` : ''}${times ? `, ra ${times}` : ''}`}>{inside}</div>}</li>
    })}</ul>
  )
}
