import { useState } from 'react'
import { type Card, type PokerHand, chips, handOf, namesOf, netOf, pokerName } from '../lib/poker'
import { useInView } from './LongList'
import { PlayingCard } from './Cards'

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${chips(Math.abs(n))}`
export const Net = ({ n }: { n: number }) => <b className={n > 0 ? 'up' : n < 0 ? 'down' : ''}>{signed(n)}</b>
const Cards = ({ of, used }: { of: (Card | null)[]; used?: Card[] }) => <span className="fan">{of.map((c, i) => <PlayingCard key={i} c={c} className={used && c !== null && !used.includes(c) ? 'dim' : ''} />)}</span>
const STREETS: [number, string][] = [[0, 'Preflop'], [3, 'Flop'], [4, 'Turn'], [5, 'River']]

/** One line of the journal that opens into the whole hand. */
export function HandRow({ h, when }: { h: PokerHand; when?: string }) {
  const [open, setOpen] = useState(false), row = useInView<HTMLLIElement>(open)
  return (
    <li className={`hand-row${open ? ' open' : ''}`} ref={row}>
      <button aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="n">Ván {h.hand}{when && <small>{when}</small>}</span><Cards of={h.cards} /><Net n={netOf(h)} />
      </button>
      {open && <HandStory h={h} />}
    </li>
  )
}

/** The hand street by street, as this person saw it. Cards nobody turned over stay face down. */
function HandStory({ h }: { h: PokerHand }) {
  const { result: r } = h, name = (i: number) => (i === h.seat ? 'Bạn' : h.names[i] ?? 'Một người')
  const paid = Array<number>(8).fill(0), so = Array<number>(8).fill(0)
  const streets = STREETS.map(([n, title]) => {
    so.fill(0)
    const acts = h.acts.filter((a) => a[3] === n), { names } = namesOf(acts)
    const lines = acts.map(([i, did, bet], k) => {
      const more = bet - so[i]!, top = Math.max(...so), called = names[k]!
      so[i] = bet; paid[i]! += more
      return { i, did, text: did === 'fold' || did === 'check' ? called : did === 'call' ? `${called} ${chips(more)}` : did === 'raise' ? `${called} to ${chips(bet)}`
        : did === 'allin' ? `${called} ${chips(more)}${bet > top && bet > more ? ` (to ${chips(bet)})` : ''}` : `${called} ${chips(bet)}` }
    })
    return { n, title, lines, pot: paid.reduce((x, y) => x + y, 0) }
  }).filter((s) => s.n === 0 || h.board.length >= s.n)
  const end = h.names.flatMap((x, i) => (x === null ? [] : [i])).sort((a, b) => r.won[b]! - r.won[a]! || Number(!!r.shown[b]) - Number(!!r.shown[a]))
  return (
    <div className="story">
      {streets.map((s) => (
        <section key={s.n}>
          <h3>{s.title}{s.n > 0 && <Cards of={s.n === 3 ? h.board.slice(0, 3) : [h.board[s.n - 1]!]} />}</h3>
          {s.lines.length ? <ol>{s.lines.map((l, k) => <li key={k} className={`did-${l.did}`}><span>{name(l.i)}</span> {l.text}</li>)}</ol> : <p className="quiet">{r.showdown && s.n > r.from ? 'All-in, không còn ai bet được nữa.' : 'Không có action.'}</p>}
          {s.lines.length > 0 && <small>Pot {chips(s.pot)}</small>}
        </section>
      ))}
      <section>
        <h3>{r.showdown ? 'Showdown' : 'Kết thúc'}</h3>
        {!r.showdown && <p className="quiet">Mọi người khác đã fold nên không có showdown.</p>}
        <ul className="ends">{end.map((i) => {
          const seen = i === h.seat ? h.cards : r.shown[i], best = r.shown[i] ? handOf([...r.shown[i]!, ...h.board]) : null
          return <li key={i} className={r.won[i]! > 0 ? 'won' : ''}><Cards of={seen ?? [null, null]} used={best?.used} /><span><strong>{name(i)}</strong><small>{best ? pokerName(best) : seen ? 'Chỉ bạn thấy bài này' : 'Không mở bài'}</small></span><Net n={netOf(h, i)} /></li>
        })}</ul>
        {r.back && <p className="quiet">{name(r.back.seat)} được trả lại {chips(r.back.amount)} chip vì không ai call hết.</p>}
      </section>
    </div>
  )
}
