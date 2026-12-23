import { useSport } from '../lib/sport'

export type Mood = 'happy' | 'joy' | 'think' | 'oops' | 'rest'

const EYES: Record<Mood, string> = {
  happy: '', think: '', oops: '',
  joy: 'M35 32q6-8 12 0M53 32q6-8 12 0', rest: 'M35 31q6 6 12 0M53 31q6 6 12 0',
}
const MOUTH: Record<Mood, string> = {
  happy: 'M41 41q9 9 18 0', joy: 'M39 39h22q-2 13-11 13t-11-13z', think: 'M45 45h9', oops: 'M42 47q4-6 8-2t8-2', rest: 'M46 43q4 3 8 0',
}

/** Rank shows as headwear, from a beginner's bare head to a crown. */
export const rankOf = (level: number) => (level < 1500 ? 0 : level < 1900 ? 1 : level < 2300 ? 2 : 3)

/** The app's guide: a pawn in chess, a round piece in xiangqi. */
export function Buddy({ mood = 'happy', rank = 0, size = 96, rival = false }: { mood?: Mood; rank?: number; size?: number; rival?: boolean }) {
  const { id } = useSport()
  const disc = id === 'xiangqi'
  return (
    <svg className={`buddy${rival ? ' rival' : ''}`} viewBox="0 0 100 112" width={size} height={size * 1.12} aria-hidden="true">
      {disc ? <>
        <path className="b-line" d="M38 88v14M62 88v14M30 104h11M59 104h11" />
        <ellipse className="b-edge" cx="50" cy="55" rx="41" ry="40" />
        <circle className="b-body" cx="50" cy="48" r="41" />
        <circle className="b-ring" cx="50" cy="48" r="34" />
      </> : <>
        <path className="b-body" d="M37 60c0 20-9 26-14 38h54c-5-12-14-18-14-38z" />
        <rect className="b-trim" x="17" y="95" width="66" height="13" rx="6.5" />
        <circle className="b-body" cx="50" cy="35" r="28" />
        <rect className="b-trim" x="28" y="58" width="44" height="10" rx="5" />
      </>}
      <g transform={disc ? 'translate(0 9)' : undefined}>
        <circle className="b-cheek" cx="32" cy="41" r="4.5" /><circle className="b-cheek" cx="68" cy="41" r="4.5" />
        {EYES[mood] ? <path className="b-face" d={EYES[mood]} /> : mood === 'think'
          ? <><circle className="b-eye" cx="43" cy="28" r="4" /><circle className="b-eye" cx="61" cy="28" r="4" /></>
          : <><circle className="b-eye" cx="41" cy="31" r="4" /><circle className="b-eye" cx="59" cy="31" r="4" /></>}
        <path className={mood === 'joy' ? 'b-mouth' : 'b-face'} d={MOUTH[mood]} />
        {rank === 1 && <path className="b-band" d="M23 21q27-13 54 0l-1 6q-26-12-52 0z" />}
        {rank === 2 && <g className="b-glasses"><circle cx="41" cy="31" r="9" /><circle cx="59" cy="31" r="9" /></g>}
      </g>
      {rank === 3 && <path className="b-crown" d="M31 13l-3-13 11 7L50-3l11 10 11-7-3 13z" transform="translate(0 4)" />}
    </svg>
  )
}

const ICONS: Record<string, string> = {
  'the-co': 'M9 4a2 2 0 1 1 4 0v2h5v5h-2a2 2 0 1 0 0 4h2v5H4v-5h2a2 2 0 1 0 0-4H4V6h5z',
  'dau-may': 'M5 9h14v10H5zM12 9V5M9.5 13.5v1M14.5 13.5v1M2.5 13v3M21.5 13v3',
  'ban-be': 'M8.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c0-4 2.5-6 6-6s6 2 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M17.5 14.5c2.5.8 4 2.7 4 5.5',
  'phan-tich': 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  'ho-so': 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5c.5-4 3.5-6 7.5-6s7 2 7.5 6',
  flame: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.5 2-4.5 0 2 1 3 2 3 0-4 0-6 2-9.5z',
  clock: 'M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16M12 9v4l2.5 2M9.5 2h5',
  repeat: 'M4 12a8 8 0 0 1 14-5l2 2M20 4v5h-5M20 12a8 8 0 0 1-14 5l-2-2M4 20v-5h5',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z',
}
export function Icon({ id }: { id: string }) {
  return <svg className="icon" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d={ICONS[id]} /></svg>
}

/** One burst when a puzzle is solved: small floor tiles, thrown once. */
export function Burst() {
  return <div className="burst" aria-hidden="true">{Array.from({ length: 18 }, (_, i) => <i key={i} style={{ '--a': `${i * 20 + (i % 3) * 7}deg`, '--r': `${9 + (i % 4) * 3.5}rem`, '--c': `var(--party-${(i % 4) + 1})` } as React.CSSProperties} />)}</div>
}
