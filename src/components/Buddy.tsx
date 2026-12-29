import { useGame } from '../lib/sport'

export type Mood = 'happy' | 'joy' | 'think' | 'oops' | 'rest'

const EYES: Record<Mood, string> = {
  happy: '', think: '', oops: '',
  joy: 'M35 32q6-8 12 0M53 32q6-8 12 0', rest: 'M35 31q6 6 12 0M53 31q6 6 12 0',
}
const MOUTH: Record<Mood, string> = {
  happy: 'M41 41q9 9 18 0', joy: 'M39 39h22q-2 13-11 13t-11-13z', think: 'M45 45h9', oops: 'M42 47q4-6 8-2t8-2', rest: 'M46 43q4 3 8 0',
}

/** The app's guide: a pawn in chess, a round piece in xiangqi, a brick in Vượt Tường, a pencil in caro, a card in poker, Bài binh and Lá Cuối, a foal in Cá ngựa, a river stone in a mandarin's hat in Ô ăn quan, a disc that is half night and half day in Cờ lật, a lifebelt with a sailor's cap in Bắn tàu, a piece of land in a conical hat in Khai Hoang, a wolf in a headscarf in Ma sói, a crab in Bầu Cua. */
export function Buddy({ mood = 'happy', rank = 0, size = 96, rival = false }: { mood?: Mood; rank?: number; size?: number; rival?: boolean }) {
  const { id } = useGame()
  const disc = id === 'xiangqi', brick = id === 'walls', pencil = id === 'caro', card = id === 'poker' || id === 'binh' || id === 'uno', foal = id === 'horses', stone = id === 'quan', orb = id === 'flip', belt = id === 'ships', clod = id === 'land', wolf = id === 'wolf', crab = id === 'crab'
  return (
    <svg className={`buddy${rival ? ' rival' : ''}`} viewBox="0 0 100 112" width={size} height={size * 1.12} aria-hidden="true">
      {crab ? <>
        <path className="b-line" d="M30 84l-9 18M42 90l-4 14M58 90l4 14M70 84l9 18M14 62L3 68M86 62l11 6" /><path className="b-line" d="M18 42Q4 36 9 22M82 42q14-6 9-20" />
        <path className="b-body" d="M10 26C-4 20-4 3 9 1l2 10 9-7c7 12 2 22-10 22zM90 26c14-6 14-23 1-25l-2 10-9-7c-7 12-2 22 10 22z" />
        <path className="b-body" d="M50 20c30 0 42 16 42 34S74 92 50 92 8 72 8 54s12-34 42-34z" /><path className="b-weave" d="M30 76q20 9 40 0" />
      </> : wolf ? <>
        <path className="b-line" d="M38 90v12M62 90v12M30 104h11M59 104h11" />
        <path className="b-body" d="M14 40L12 3l25 16h26L88 3l-2 37 9 18-15 24-30 14-30-14L5 58z" /><path className="b-ear" d="M20 28l-1-14 11 8zM80 28l1-14-11 8z" />
        <path className="b-muzzle" d="M50 44q16 2 24 20-8 20-24 26-16-6-24-26 8-18 24-20z" /><path className="b-lead" d="M44 62h12l-6 6z" />
        <path className="b-scarf" d="M10 77q40 22 80 0l-4 14q-36 16-72 0z" /><path className="b-scarf" d="M66 90l14 12 6-14z" />
      </> : clod ? <>
        <path className="b-line" d="M38 92v10M62 92v10M30 104h11M59 104h11" />
        <path className="b-body" d="M50 12L88 34v40L50 96 12 74V34z" /><path className="b-soil" d="M12 68q19-8 38 0t38 0v6L50 96 12 74z" />
        <path className="b-cone" d="M4 36Q34 22 50 0 66 22 96 36q-46 14-92 0z" /><path className="b-weave" d="M22 32q28 7 56 0M34 22q16 4 32 0" />
      </> : belt ? <>
        <path className="b-line" d="M38 92v10M62 92v10M30 104h11M59 104h11" />
        <circle className="b-body" cx="50" cy="55" r="39" />
        <path className="b-band2" d="M22 27.5a39 39 0 0 0-9.5 15l17 5.5a21 21 0 0 1 5-8zM78 27.5a39 39 0 0 1 9.5 15l-17 5.5a21 21 0 0 0-5-8zM13 68a39 39 0 0 0 11 16l11-13a22 22 0 0 1-6-9zM87 68a39 39 0 0 1-11 16L65 71a22 22 0 0 0 6-9z" />
        <circle className="b-round" cx="50" cy="55" r="39" /><circle className="b-hole" cx="50" cy="56" r="25" />
        <path className="b-cap" d="M26 20Q24 6 50 5t24 15q2 7-2 9H28q-4-2-2-9z" /><path className="b-brim" d="M25 21q25-7 50 0v8q-25-7-50 0z" />
      </> : orb ? <>
        <path className="b-line" d="M38 88v14M62 88v14M30 104h11M59 104h11" />
        <circle className="b-body" cx="50" cy="48" r="41" />
        <path className="b-dusk" d="M50 7a41 41 0 0 0 0 82z" /><circle className="b-round" cx="50" cy="48" r="41" />
        <path className="b-star" d="M25 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2zM22 58l1.4 3.4 3.4 1.4-3.4 1.4L22 67.6l-1.4-3.4-3.4-1.4 3.4-1.4z" /><circle className="b-patch" cx="50" cy="48" r="26" />
      </> : disc ? <>
        <path className="b-line" d="M38 88v14M62 88v14M30 104h11M59 104h11" />
        <ellipse className="b-edge" cx="50" cy="55" rx="41" ry="40" />
        <circle className="b-body" cx="50" cy="48" r="41" />
        <circle className="b-ring" cx="50" cy="48" r="34" />
      </> : card ? <>
        <path className="b-line" d="M38 90v14M62 90v14M30 106h11M59 106h11" />
        <rect className="b-body" x="15" y="5" width="70" height="86" rx="12" />
        <path className="b-heart" d="M27 26c-6-5-8-7-8-10a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 3-2 5-8 10zM73 70c6 5 8 7 8 10a4 4 0 0 1-8 1 4 4 0 0 1-8-1c0-3 2-5 8-10z" />
      </> : foal ? <>
        <path className="b-line" d="M36 88v14M64 88v14" /><path className="b-hoof" d="M29 100h13v8H29zM58 100h13v8H58z" />
        <path className="b-body" d="M22 30L16 4l20 12zM78 30L84 4 64 16z" /><path className="b-trim" d="M24 24L21 11l10 7zM76 24l3-13-10 7z" />
        <rect className="b-body" x="13" y="14" width="74" height="78" rx="34" />
        <ellipse className="b-muzzle" cx="50" cy="70" rx="24" ry="16" /><path className="b-lead" d="M42 67v3M58 67v3" />
        <path className="b-mane" d="M50 24C38 26 34 18 37 8c4 5 7 4 9-3 3 6 6 7 10 2 0 6 3 8 7 6-1 8-6 11-13 11z" />
      </> : stone ? <>
        <path className="b-line" d="M38 92v10M62 92v10M30 104h11M59 104h11" />
        <path className="b-body" d="M8 62C6 36 24 24 50 24s46 14 43 40C90 88 74 95 50 95S10 88 8 62z" />
        <path className="b-wing" d="M26 22C16 12 2 12-3 20c6 7 18 8 29 7zM74 22c10-10 24-10 29-2-6 7-18 8-29 7z" /><path className="b-hat" d="M21 33C19 12 31 2 50 2s31 10 29 31q-29-12-58 0z" /><path className="b-gold" d="M21 27q29-12 58 0" /><circle className="b-jewel" cx="50" cy="13" r="5" />
      </> : pencil ? <>
        <path className="b-line" d="M39 98v8M61 98v8M31 107h11M58 107h11" />
        <path className="b-wood" d="M22 40L50 3l28 37z" /><path className="b-lead" d="M41 15L50 3l9 12q-9 5-18 0z" />
        <path className="b-body" d="M22 40q7 7 14 0 7 7 14 0 7 7 14 0 7 7 14 0v48H22z" />
        <rect className="b-trim" x="20" y="86" width="60" height="13" rx="5" />
      </> : brick ? <>
        <path className="b-line" d="M36 84v18M64 84v18M28 104h11M61 104h11" />
        <rect className="b-body" x="7" y="14" width="86" height="72" rx="9" />
        <path className="b-mortar" d="M8 32h13M79 32h13M8 68h84M50 68v17M27 15v9M73 15v9" />
      </> : <>
        <path className="b-body" d="M37 60c0 20-9 26-14 38h54c-5-12-14-18-14-38z" />
        <rect className="b-trim" x="17" y="95" width="66" height="13" rx="6.5" />
        <circle className="b-body" cx="50" cy="35" r="28" />
        <rect className="b-trim" x="28" y="58" width="44" height="10" rx="5" />
      </>}
      <g transform={wolf ? 'translate(0 17)' : pencil ? 'translate(0 27)' : stone ? 'translate(0 20)' : clod ? 'translate(0 22)' : foal ? 'translate(0 14)' : belt ? 'translate(0 21)' : orb ? 'translate(0 11)' : disc || brick || card ? 'translate(0 9)' : undefined}>
        <circle className="b-cheek" cx="32" cy="41" r="4.5" /><circle className="b-cheek" cx="68" cy="41" r="4.5" />
        {EYES[mood] ? <path className="b-face" d={EYES[mood]} /> : mood === 'think'
          ? <><circle className="b-eye" cx="43" cy="28" r="4" /><circle className="b-eye" cx="61" cy="28" r="4" /></>
          : <><circle className="b-eye" cx="41" cy="31" r="4" /><circle className="b-eye" cx="59" cy="31" r="4" /></>}
        <path className={mood === 'joy' ? 'b-mouth' : 'b-face'} d={MOUTH[mood]} />
        {rank === 1 && <path className="b-band" d="M23 21q27-13 54 0l-1 6q-26-12-52 0z" />}
        {rank === 2 && <g className="b-glasses"><circle cx="41" cy="31" r="9" /><circle cx="59" cy="31" r="9" /></g>}
      </g>
      {rank === 3 && <path className="b-crown" d="M31 13l-3-13 11 7L50-3l11 10 11-7-3 13z" transform={`translate(0 ${pencil ? 26 : brick ? 8 : foal ? 10 : clod ? -4 : stone ? -2 : 4})`} />}
    </svg>
  )
}

const ICONS: Record<string, string> = {
  'the-co': 'M9 4a2 2 0 1 1 4 0v2h5v5h-2a2 2 0 1 0 0 4h2v5H4v-5h2a2 2 0 1 0 0-4H4V6h5z',
  'dau-may': 'M5 9h14v10H5zM12 9V5M9.5 13.5v1M14.5 13.5v1M2.5 13v3M21.5 13v3',
  'ban-be': 'M8.5 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M2.5 20c0-4 2.5-6 6-6s6 2 6 6M16 4.5a3.5 3.5 0 0 1 0 6.5M17.5 14.5c2.5.8 4 2.7 4 5.5',
  'phan-tich': 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  'nhat-ky': 'M6 3.5h11.5a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H6a1.5 1.5 0 0 1-1.5-1.5V5A1.5 1.5 0 0 1 6 3.5zM8.5 3.5v17M11.5 8.5h4M11.5 12h4',
  'ho-so': 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5c.5-4 3.5-6 7.5-6s7 2 7.5 6',
  'hoc-choi': 'M12 5L2.5 9.5 12 14l9.5-4.5zM6 11.5V17c3 2.5 9 2.5 12 0v-5.5M21.5 9.5V15',
  'huong-dan': 'M12 6.5C9.5 4.5 6 4 3 4.5v14c3-.5 6.5 0 9 2 2.5-2 6-2.5 9-2v-14c-3-.5-6.5 0-9 2zM12 6.5v14',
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
