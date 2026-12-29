import { type CSSProperties, useEffect, useState } from 'react'
import { type Card, type Did, type PokerRoom, around, chips, didName, handOf, namesOf, pokerName } from '../lib/poker'
import { PlayingCard } from './Cards'
import { Chips, Face, Stool, Tile } from './Faces'
import { Deal } from './Deal'
import { Asked } from './Door'
import { Bubble } from './Talk'

/** When everybody is all in the last cards are turned over one street at a time, and nothing gives the end away
 *  before that. Says how many cards to show, or null when there is nothing to hold back. Only for those who saw the
 *  betting: whoever opens the page later gets the end at once. */
export function useReveal(s: PokerRoom | undefined): number | null {
  const [seen, setSeen] = useState({ hand: -1, live: false, shown: null as number | null })
  const live = s?.status === 'playing'
  let shown = seen.shown
  // Settled while rendering, so that the end never flashes up first. The blinds alone can end a hand; then the
  // page only saw the one before.
  if (s && (s.hand !== seen.hand || live !== seen.live)) {
    const watched = seen.hand >= 0 && (seen.live ? seen.hand === s.hand || seen.hand === s.hand - 1 : seen.hand === s.hand - 1)
    shown = !live && watched && s.result?.showdown && s.result.from < 5 ? s.result.from : null
    setSeen({ hand: s.hand, live, shown })
  }
  useEffect(() => {
    if (shown === null) return
    const t = setTimeout(() => setSeen((x) => ({ ...x, shown: shown === 5 ? null : shown! < 3 ? 3 : shown! + 1 })), 1050)
    return () => clearTimeout(t)
  }, [shown, seen.hand])
  return shown
}

/** What a seat won in the hand just played. Somebody new may be sitting there by now. */
export const wonIn = (s: PokerRoom, seat: number) => (s.seats[seat]?.dealt ? s.result?.won[seat] ?? 0 : 0)
/** The best hand of a seat at the showdown. */
export const showdownHand = (s: PokerRoom, seat: number) => { const own = s.result?.shown[seat]; return own ? handOf([...own, ...s.board]) : null }

function Timer({ ms, since, all }: { ms: number; since: number; all: number }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t) }, [])
  const left = Math.max(0, Math.ceil((ms - (now - since)) / 1000))
  return <><i className="ring" style={{ '--left': Math.max(0, (ms - (now - since)) / all) } as CSSProperties} /><span className={`seconds${left <= 5 ? ' low' : ''}`} role="timer" aria-label={`Còn ${left} giây`}>{left}</span></>
}

/** `pick` makes the empty seats buttons; `wanted` is the one chosen while a name is still missing. */
export function PokerTable({ s, at, shown, says, pick, asked, wanted = null, note, deal = null }: { s: PokerRoom; at: number; shown: number | null; says: Record<string, number>; pick?: (seat: number) => void; asked?: (seat: number) => string | null; wanted?: number | null; note?: string; deal?: 'fly' | 'turn' | null }) {
  const me = s.seat, places = around(me ?? 0), over = s.status === 'between' && shown === null ? s.result : null
  const board = s.board.slice(0, shown ?? 5)
  const winners = over ? over.won.flatMap((n, i) => (n > 0 ? [i] : [])) : []
  const lit = new Set<Card>(winners.flatMap((i) => showdownHand(s, i)?.used ?? []))
  const lie = (c: Card) => (over?.showdown ? (lit.has(c) ? 'lit' : 'dim') : '')
  const mine = s.cards && s.seats[me!]?.live ? pokerName(handOf([...s.cards, ...board])) : ''
  // The last thing each seat did, by its name on this street.
  const { names } = namesOf(s.acts), called = (i: number, did: Did) => { const k = s.acts.findLastIndex((a) => a[0] === i); return k >= 0 && s.acts[k]![1] === did ? names[k]! : didName(did) }
  return (
    <div className={`felt${deal === 'fly' ? ' dealing' : deal ? ' turning' : ''}`} aria-label="Bàn poker">
      <div className="cloth"><Tile /></div>
      <div className="middle">
        {note ? <p className="note" role="status">{note}</p> : <><p className="pot">{s.hand > 0 && <>{s.pot > 0 && <Chips n={s.pot} big={s.big} />}Pot <strong>{chips(s.pot)}</strong></>}</p>
        <div className="board5" aria-label="Bài chung">{[0, 1, 2, 3, 4].map((i) => (board[i] === undefined ? <span key={i} className="pc slot" /> : <PlayingCard key={`${s.hand}-${i}`} c={board[i]!} className={`fresh ${lie(board[i]!)}`} />))}</div></>}
      </div>
      <ul className="pods">{places.map((i, place) => {
        const p = s.seats[i], who = p ? null : asked?.(i)
        if (who) return <li key={i} data-seat={i} className={`pod free p${place}`}><div className="tag"><Stool /><Asked name={who} /></div></li>
        if (!p && pick) return <li key={i} data-seat={i} className={`pod free p${place}`}><button className="tag" aria-pressed={wanted === i} aria-label={`${me === null ? 'Ngồi đây' : 'Đổi chỗ'}, ghế ${i + 1}`} onClick={() => pick(i)}><Stool /><span>{me === null ? 'Ngồi đây' : 'Đổi chỗ'}</span></button></li>
        if (!p) return s.status === 'waiting' ? <li key={i} data-seat={i} className={`pod free p${place}`}><div className="tag"><Stool /><span>Trống</span></div></li> : null
        const own = i === me, open = (p.dealt && s.result?.shown[i]) || null, won = over ? wonIn(s, i) : 0, hand = over && p.dealt ? showdownHand(s, i) : null
        // The chips of a win are kept back until it has been shown.
        const stack = p.stack - (shown !== null ? wonIn(s, i) : 0)
        const held: (Card | null)[] = own && s.cards ? s.cards : p.dealt && p.live ? open ?? [null, null] : []
        const turn = s.status === 'playing' && s.side === i
        const strip = won ? `+${chips(won)}` : hand ? pokerName(hand) : p.gone ? 'Đã rời bàn' : p.away && !p.live ? 'Sit out' : s.status === 'playing' && !p.dealt ? 'Chờ ván sau'
          : over && !p.dealt ? '' : p.did ? called(i, p.did) : p.stack === 0 && !p.live ? 'Hết chip' : ''
        return (
          <li key={i} data-seat={i} className={`pod p${place}${own ? ' own' : ''}${turn ? ' turn' : ''}${won ? ' won' : ''}${(p.dealt && !p.live) || (!p.dealt && s.hand > 0) ? ' out' : ''}`}>
            {held.length > 0 && <span className={`held${own && !p.live ? ' folded' : ''}${held[0] === null ? ' down' : ''}`}>{held.map((c, k) => <PlayingCard key={`${s.hand}-${k}-${c === null}`} c={c} className={`fresh ${c === null ? '' : lie(c)}`} />)}</span>}
            <div className="who">
              <span className="seat"><Stool /><Face seat={i} mood={won ? 'joy' : p.gone || p.away || (p.dealt && !p.live) ? 'asleep' : 'awake'} />{turn && <Timer ms={s.limitMs - s.elapsedMs} since={at} all={s.limitMs} />}</span>
              <div className="tag">
                <strong title={p.name}>{own ? 'Bạn' : p.name}</strong>
                <span className="stack">{chips(stack)}</span>
                {s.status !== 'waiting' && <small className={p.did && s.status === 'playing' ? `did-${p.did}` : ''}>{strip || '\u00a0'}</small>}
                {s.button === i && <i className="dealer" title="Dealer" aria-label="Dealer">D</i>}
              </div>
            </div>
            <Bubble code={says[i]} />
          </li>
        )
      })}</ul>
      {s.status === 'playing' && places.map((i, place) => { const p = s.seats[i]; return p && p.bet > 0 && <span key={i} className={`put p${place}`} role="img" aria-label={`${i === me ? 'Bạn' : p.name} đặt ${chips(p.bet)}`}><Chips n={p.bet} big={s.big} />{chips(p.bet)}</span> })}
      {deal === 'fly' && <Deal key={s.hand} back={<PlayingCard c={null} />} deck={(t) => t.querySelector('.board5')}
        // Two rounds, one card each, starting to the left of the dealer.
        to={(t) => [0, 1].flatMap((k) => around(((s.button ?? 0) + 1) % 8).filter((i) => s.seats[i]?.dealt).map((i) => t.querySelectorAll(`[data-seat="${i}"] .held .pc`)[k]))} />}
      {mine && deal !== 'fly' && <p className="i-have"><span>Bạn có: </span><strong>{mine}</strong></p>}
    </div>
  )
}
