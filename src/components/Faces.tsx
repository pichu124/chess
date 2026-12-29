// The heads, the stool and the tile were drafted with Gemini; eyes, mouths and the rest were added by hand.
const HEADS = [
  '<path d="M22 44L20 18L40 32Z" fill="#f4d06f"/><path d="M78 44L80 18L60 32Z" fill="#f4d06f"/><path d="M25 40L24 24L36 33Z" fill="#f29f8f"/><path d="M75 40L76 24L64 33Z" fill="#f29f8f"/><ellipse cx="50" cy="56" rx="33" ry="28" fill="#f4d06f"/><ellipse cx="50" cy="64" rx="14" ry="10" fill="#fff3d6"/><path d="M46 60H54L50 65Z" fill="#e87a70"/><path d="M48 30H52V38H48Z" fill="#d99b38"/>',
  '<circle cx="24" cy="30" r="10" fill="#8c583a"/><circle cx="76" cy="30" r="10" fill="#8c583a"/><circle cx="24" cy="30" r="5" fill="#d9a077"/><circle cx="76" cy="30" r="5" fill="#d9a077"/><ellipse cx="50" cy="56" rx="33" ry="29" fill="#8c583a"/><ellipse cx="50" cy="64" rx="14" ry="11" fill="#e6c3a1"/><ellipse cx="50" cy="62" rx="5" ry="3.5" fill="#3b2314"/>',
  '<ellipse cx="36" cy="24" rx="7" ry="16" fill="#fff"/><ellipse cx="64" cy="24" rx="7" ry="16" fill="#fff"/><ellipse cx="36" cy="25" rx="3.5" ry="11" fill="#f7b2c4"/><ellipse cx="64" cy="25" rx="3.5" ry="11" fill="#f7b2c4"/><ellipse cx="50" cy="56" rx="32" ry="27" fill="#fff"/><ellipse cx="50" cy="64" rx="13" ry="9" fill="#fde2e8"/><ellipse cx="50" cy="62" rx="4" ry="2.8" fill="#e86f8c"/>',
  '<circle cx="32" cy="34" r="13" fill="#6ab04c"/><circle cx="68" cy="34" r="13" fill="#6ab04c"/><circle cx="32" cy="34" r="9" fill="#fff"/><circle cx="68" cy="34" r="9" fill="#fff"/><ellipse cx="50" cy="58" rx="33" ry="24" fill="#6ab04c"/><ellipse cx="50" cy="66" rx="22" ry="12" fill="#badc58"/><circle cx="45" cy="59" r="2" fill="#3a6e28"/><circle cx="55" cy="59" r="2" fill="#3a6e28"/>',
  '<path d="M22 42L18 22L38 30Z" fill="#f598b2"/><path d="M78 42L82 22L62 30Z" fill="#f598b2"/><path d="M24 38L22 26L34 31Z" fill="#e06c8d"/><path d="M76 38L78 26L66 31Z" fill="#e06c8d"/><ellipse cx="50" cy="56" rx="33" ry="28" fill="#f598b2"/><ellipse cx="50" cy="63" rx="13" ry="9" fill="#fcd0de"/><ellipse cx="45" cy="63" rx="2.5" ry="3.5" fill="#b84a69"/><ellipse cx="55" cy="63" rx="2.5" ry="3.5" fill="#b84a69"/>',
  '<path d="M46 29Q50 12 55 25Q61 16 58 30Z" fill="#f9ca24"/><ellipse cx="50" cy="56" rx="32" ry="28" fill="#f9ca24"/><circle cx="28" cy="63" r="5" fill="#f5a55c"/><circle cx="72" cy="63" r="5" fill="#f5a55c"/><path d="M42 59H58L50 68Z" fill="#e67a1e"/>',
  '<path d="M26 42Q10 26 24 16Q20 28 34 36Z" fill="#efe9da"/><path d="M74 42Q90 26 76 16Q80 28 66 36Z" fill="#efe9da"/><ellipse cx="20" cy="47" rx="9" ry="5" fill="#596275"/><ellipse cx="80" cy="47" rx="9" ry="5" fill="#596275"/><ellipse cx="50" cy="56" rx="31" ry="28" fill="#596275"/><ellipse cx="50" cy="67" rx="18" ry="12" fill="#b9b3a6"/><circle cx="43" cy="64" r="2.5" fill="#303952"/><circle cx="57" cy="64" r="2.5" fill="#303952"/>',
  '<circle cx="24" cy="32" r="9" fill="#f0932b"/><circle cx="76" cy="32" r="9" fill="#f0932b"/><circle cx="24" cy="32" r="4.5" fill="#303952"/><circle cx="76" cy="32" r="4.5" fill="#303952"/><ellipse cx="50" cy="56" rx="33" ry="28" fill="#f0932b"/><path d="M48 29H52V39H48ZM40 31H44V38H40ZM56 31H60V38H56ZM18 53H27V56H18ZM73 53H82V56H73ZM20 61H28V64H20ZM72 61H80V64H72Z" fill="#303952"/><ellipse cx="50" cy="65" rx="14" ry="10" fill="#fff"/><path d="M45 60H55L50 65Z" fill="#e87a70"/>',
]
export const DISCS = ['#e05a47', '#3c8d7c', '#c45c82', '#d9822b', '#5b7bb2', '#8b6bb1', '#7a9a3c', '#4e9aa8']

/** Whoever sits in a seat: one animal for each place at the table. */
export function Face({ seat, mood }: { seat: number; mood: 'awake' | 'asleep' | 'joy' }) {
  const [x, y] = seat === 3 ? [32, 34] : [38, 52], light = seat === 6 || seat === 1 ? '#fff6e6' : '#2b1608'
  return (
    <svg className="face" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="50" fill={DISCS[seat]} /><g dangerouslySetInnerHTML={{ __html: HEADS[seat]! }} />
      {mood === 'awake' ? <g fill={light}><circle cx={x} cy={y} r="4.6" /><circle cx={100 - x} cy={y} r="4.6" /></g>
        : <path d={[x, 100 - x].map((c) => `M${c - 6} ${y}q6 ${mood === 'joy' ? -8 : 6} 12 0`).join('')} fill="none" stroke={light} strokeWidth="3.4" strokeLinecap="round" />}
      {seat !== 5 && <path d={mood === 'joy' ? 'M43 68h14q-1 8-7 8t-7-8z' : 'M44 69q6 5 12 0'} fill={mood === 'joy' ? '#7a2018' : 'none'} stroke="#2b1608" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  )
}

/** A rattan stool seen from above. */
export const Stool = () => (
  <svg className="stool" viewBox="0 0 100 100" aria-hidden="true">
    <circle cx="50" cy="51" r="48" fill="#6a3113" /><circle cx="50" cy="48.5" r="46.5" fill="#a65a2a" /><circle cx="50" cy="50" r="40" fill="#c99a63" />
    <g fill="none" stroke="#a87540" strokeWidth="2.6" strokeDasharray="5 3.4"><circle cx="50" cy="50" r="36" /><circle cx="50" cy="50" r="30.5" strokeDashoffset="4" /></g>
    <circle cx="50" cy="50" r="25" fill="#d8504a" /><circle cx="50" cy="49" r="23.5" fill="#e8685f" />
    <path d="M50 34c4 6 4 10 0 14-4-4-4-8 0-14zM66 50c-6 4-10 4-14 0 4-4 8-4 14 0zM50 66c-4-6-4-10 0-14 4 4 4 8 0 14zM34 50c6-4 10-4 14 0-4 4-8 4-14 0z" fill="#ffd9a8" />
  </svg>
)

/** The cement tile laid into the middle of the cloth. */
export const Tile = () => (
  <svg className="inlay" viewBox="0 0 200 200" aria-hidden="true">
    <g fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round">
      <rect x="24" y="24" width="152" height="152" rx="12" /><path d="M100 10l90 90-90 90-90-90z" /><circle cx="100" cy="100" r="46" />
      {[0, 90, 180, 270].map((a) => <g key={a} transform={`rotate(${a} 100 100)`} fill="currentColor" fillOpacity=".4"><path d="M100 32c16 30 16 52 0 68-16-16-16-38 0-68z" /><path d="M34 34c20 2 32 12 34 34-22-2-32-14-34-34z" /></g>)}
      <circle cx="100" cy="100" r="9" fill="currentColor" />
    </g>
  </svg>
)

const CHIPS = [['#f3e6cd', '#c9b489', '#b5473a'], ['#c94a38', '#8f2c1f', '#fff8ec'], ['#4a6fb0', '#2f4b80', '#fff8ec'], ['#4a2a18', '#2a150a', '#ffd9a8']]
/** A small pile of chips: the more big blinds, the higher it is and the darker its chips. */
export function Chips({ n, big }: { n: number; big: number }) {
  const worth = n / big, high = worth <= 1 ? 1 : worth <= 3 ? 2 : worth <= 10 ? 3 : 4, kind = worth < 1 ? 0 : worth <= 4 ? 1 : worth <= 20 ? 2 : 3
  return (
    <svg className="chips" viewBox="0 0 40 46" aria-hidden="true">{Array.from({ length: high }, (_, i) => {
      const [top, side, spot] = CHIPS[Math.max(0, kind - (i % 2 && high > 2 ? 1 : 0))]!, y = 32 - i * 6
      return <g key={i}><path d={`M3 ${y}v5a17 11 0 0 0 34 0v-5z`} fill={side} /><path d={`M8 ${y + 6.6}v5M20 ${y + 10.6}v5M32 ${y + 6.6}v5`} stroke={spot} strokeWidth="4" /><ellipse cx="20" cy={y} rx="17" ry="11" fill={top} /><ellipse cx="20" cy={y} rx="14" ry="8.6" fill="none" stroke={spot} strokeWidth="3.4" strokeDasharray="5.6 6.3" /><ellipse cx="20" cy={y} rx="8" ry="4.8" fill={spot} fillOpacity=".3" /></g>
    })}</svg>
  )
}
