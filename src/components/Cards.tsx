import { KINDS, POKER_KINDS, type Card, cardName, cards, handOf, rank, rankName, suit } from '../lib/poker'

const SUIT_PATHS = [
  'M12 2C6 8 3 11 3 14.5A4.5 4.5 0 0 0 11 17l-2 5h6l-2-5a4.5 4.5 0 0 0 8-2.5C21 11 18 8 12 2z',
  'M12 21C5 15 2 12 2 8a5 5 0 0 1 10-1.5A5 5 0 0 1 22 8c0 4-3 7-10 13z',
  'M12 2l8 10-8 10-8-10z',
  'M12 2a4.6 4.6 0 0 1 4.2 6.5A4.7 4.7 0 1 1 13 16l2 6H9l2-6a4.7 4.7 0 1 1-3.2-7.5A4.6 4.6 0 0 1 12 2z',
]
export const Suit = ({ of }: { of: number }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={SUIT_PATHS[of]} /></svg>

/** One card, sized by the font size around it. `null` shows its back. */
export function PlayingCard({ c, className = '' }: { c: Card | null; className?: string }) {
  if (c === null) return <span className={`pc back ${className}`} role="img" aria-label="Lá bài úp" />
  return (
    <span className={`pc ${rank(c) === 8 ? 'ten ' : ''}${suit(c) === 1 || suit(c) === 2 ? 'red' : 'black'} ${className}`} role="img" aria-label={cardName(c)} data-card={c}>
      <b>{rankName(rank(c))}</b><Suit of={suit(c)} /><Suit of={suit(c)} />
    </span>
  )
}

const EXAMPLES: [string, string][] = [
  ['Ks Qs Js Ts 9s', 'Năm lá liền nhau, cùng chất'], ['9s 9h 9d 9c Kd', 'Bốn lá cùng số'], ['Ks Kh Kd 4c 4s', 'Ba lá cùng số và một đôi'],
  ['Ah Jh 8h 5h 2h', 'Năm lá cùng chất'], ['Ts 9h 8d 7c 6s', 'Năm lá liền nhau. A đứng đầu, hoặc đứng trước 2'], ['7s 7h 7d Kc 2s', 'Ba lá cùng số'],
  ['As Ah 9d 9c 4s', 'Hai đôi khác nhau'], ['Qs Qh 9d 7c 4s', 'Hai lá cùng số'], ['As Jh 9d 7c 4s', 'Không có gì ở trên, so lá lớn nhất'],
]
/** Every kind of hand, strongest first. */
export function HandRanks({ english }: { english?: boolean }) {
  return (
    <ol className="ranks">{EXAMPLES.map(([text, about], i) => {
      const five = cards(text), kind = 8 - i
      // The cards that only break ties are paler.
      const main = kind === 0 ? five.slice(0, 1) : [1, 2, 3, 7].includes(kind) ? five.filter((c) => five.filter((x) => rank(x) === rank(c)).length > 1) : handOf(five).used
      return <li key={text}><div><strong>{(english ? POKER_KINDS : KINDS)[kind]}</strong><small>{about}</small></div><span className="fan">{five.map((c) => <PlayingCard key={c} c={c} className={main.includes(c) ? '' : 'dim'} />)}</span></li>
    })}</ol>
  )
}
