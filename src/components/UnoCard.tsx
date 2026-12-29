import { type Card, FOUR, SKIP, TINTS, TURN, TWO, type Tint, cardName, face, isWild, tint } from '../lib/uno'

const red = Array.from({ length: 60 }, (_, i) => { const a = i * Math.PI / 30, r = 21.5 + 3.6 * Math.cos(5 * a); return `${(30 + r * Math.sin(a)).toFixed(1)} ${(45 - r * Math.cos(a) * 1.06).toFixed(1)}` }).join('L')
/** Each colour has a leaf of its own, so that the cards can be told apart without seeing colours: maple, ginkgo, betel, lotus. */
const LEAVES = [`M${red}z`, 'M30 71C27 60 8 54 8 36 13 21 25 19 30 27 35 19 47 21 52 36 52 54 33 60 30 71z', 'M30 15C54 28 54 60 30 75 6 60 6 28 30 15z', 'M30 58L23.4 69.6A25 25 0 1 1 36.6 69.6z']
export const Leaf = ({ of, size = 24 }: { of: Tint; size?: number }) => <svg className={`leaf c${of}`} width={size} height={size} viewBox="4 17 52 56" aria-hidden="true"><path d={LEAVES[of]} /></svg>
const Four = () => <>{TINTS.map((t) => <g key={t} className={`c${t}`} transform={`translate(${t % 2 ? 31.5 : 8} ${t > 1 ? 46 : 20}) scale(.36) translate(-1 -12)`}><path className="bit" d={LEAVES[t]} /></g>)}</>
const Sign = ({ f }: { f: number }) => (f === SKIP ? <g className="sign"><circle cx="30" cy="45" r="11.5" /><path d="M22 53L38 37" /></g>
  : <g className="sign"><path d="M21 47V41a7 7 0 0 1 7-7h9M39 43v6a7 7 0 0 1-7 7h-9" /><path d="M33 29.5l5 4.5-5 4.5M27 51.5l-5 4.5 5 4.5" /></g>)

/** One card, sized by the font size around it. `null` shows its back; `chosen` is the colour named with a wild one. */
export function UnoCard({ c, chosen, className = '' }: { c: Card | null; chosen?: Tint; className?: string }) {
  if (c === null) return <svg className={`uc back ${className}`} viewBox="0 0 60 90" aria-hidden="true"><rect className="edge" width="60" height="90" rx="9" /><rect className="ground" x="4" y="4" width="52" height="82" rx="6.5" /><Four /></svg>
  const f = face(c), t = tint(c), small = f === TWO ? '+2' : f === FOUR ? '+4' : f < 10 ? `${f}` : ''
  return (
    <svg className={`uc c${t ?? chosen ?? 'w'} ${isWild(c) ? 'wild' : ''} ${className}`} viewBox="0 0 60 90" role="img" aria-label={cardName(c)} data-card={c}>
      <rect className="edge" width="60" height="90" rx="9" /><rect className="ground" x="4" y="4" width="52" height="82" rx="6.5" />
      {isWild(c) ? <Four /> : <path className="mid" d={LEAVES[t!]} />}
      {f < 10 || small ? <text className="big" x="30" y={f < 10 ? 57 : 54.5} fontSize={f < 10 ? 34 : 26}>{small}</text> : (f === SKIP || f === TURN) && <Sign f={f} />}
      {small ? <><text x="13" y="18" fontSize="13">{small}</text><text x="47" y="83.5" fontSize="13">{small}</text>{(f === 6 || f === 9) && <path className="under" d="M9.5 20.5h7M43.5 86h7" />}</> : t !== null && <g className="tiny">{f === SKIP ? <><circle cx="13" cy="14" r="4" /><path d="M10.2 16.8l5.6-5.6" /></> : <path d="M9 15v-2a2.5 2.5 0 0 1 2.5-2.5H16M14 8l2.5 2.5L14 13" />}</g>}
    </svg>
  )
}
