import type { Role } from '../lib/wolf'

/** Backs and shirts of the twelve seats, so that nobody is mistaken for somebody else. */
const DISC = ['#f6b26b', '#8ecae6', '#c3aed6', '#a3d9a5', '#f7c7c9', '#f2d16b', '#9fd8cb', '#e8a87c', '#b9c8f0', '#d9d17b', '#efb0d0', '#b7d7f2']
const SHIRT = ['#7b3f1d', '#1f5f8b', '#5b3a86', '#2e6b3a', '#a8324a', '#8a5a00', '#12695e', '#9a3b26', '#33468f', '#5f5a10', '#8c2f64', '#2a5d86']
const SKIN = ['#f3c79c', '#e9b487', '#f7d3ae', '#d99f72']
const INK = '#2a1a14', BLACK = '#2b2128', GREY = '#c9c6c4'
/** What each wears on the head, over the hair and round the face. */
const HEAD: ((n: string) => React.ReactNode)[] = [
  // A conical hat.
  () => <><path d="M30 44q-3 26 4 34h32q7-8 4-34z" fill={BLACK} /><Face c={0} /><path d="M10 42Q32 32 50 9q18 23 40 33-40 11-80 0z" fill="#f2dca0" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" /><path d="M24 37q26 7 52 0M35 27q15 4 30 0" fill="none" stroke="#c9a24e" strokeWidth="2" /></>,
  // A chequered scarf round the head.
  (n) => <><Face c={1} /><path d="M27 42Q26 18 50 17t23 25q-23-12-46 0z" fill="#fbfbf6" stroke={INK} strokeWidth="2.5" /><g clipPath={`url(#${n})`}><path d="M24 25h52M24 33h52M34 14v30M43 14v30M52 14v30M61 14v30M70 14v30" stroke="#33333b" strokeWidth="2.6" /></g><clipPath id={n}><path d="M27 42Q26 18 50 17t23 25q-23-12-46 0z" /></clipPath><path d="M73 36l13 8-9 5z" fill="#33333b" /></>,
  // A bun.
  () => <><circle cx="50" cy="16" r="9" fill={BLACK} /><Face c={2} /><path d="M26 48Q22 22 50 21t24 27q-4-14-16-16-14 8-26 6-5 4-6 10z" fill={BLACK} /></>,
  // A turban of the old days, and glasses.
  () => <><Face c={0} /><path d="M27 43Q26 19 50 18t23 25q-23-14-46 0z" fill="#33427c" stroke={INK} strokeWidth="2.5" /><path d="M29 34q21-13 42 0M34 26q16-9 32 0" fill="none" stroke="#7f8fd0" strokeWidth="2.4" /><g fill="none" stroke={INK} strokeWidth="2.2"><circle cx="41" cy="52" r="7" /><circle cx="59" cy="52" r="7" /></g></>,
  // Two pigtails.
  () => <><path d="M25 46q-14 6-11 24 8 1 12-8zM75 46q14 6 11 24-8 1-12-8z" fill={BLACK} /><Face c={2} /><path d="M26 48Q23 21 50 20t24 28q-6-13-24-19-14 7-24 19z" fill={BLACK} /><circle cx="24" cy="49" r="4" fill="#e5383b" /><circle cx="76" cy="49" r="4" fill="#e5383b" /></>,
  // White hair and a long beard.
  () => <><Face c={1} /><path d="M27 48Q24 23 50 22t23 26q-6-12-23-14-15 2-23 14z" fill={GREY} /><path d="M37 62q13-6 26 0 0 22-13 29-13-7-13-29z" fill={GREY} /><path d="M45 66q5 3 10 0" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" /></>,
  // A tuft on a shaven head.
  () => <><Face c={2} /><path d="M41 24q-4-15 9-15t9 15q-9-4-18 0z" fill={BLACK} /><path d="M29 38q3-6 7-9M71 38q-3-6-7-9" fill="none" stroke={BLACK} strokeWidth="3" strokeLinecap="round" /></>,
  // A velvet scarf folded to a point.
  () => <><path d="M24 50Q18 14 50 12t26 38q4 22-8 30H32q-12-8-8-30z" fill="#241c2c" stroke={INK} strokeWidth="2" /><Face c={0} /><path d="M27 48Q30 30 50 22q20 8 23 26 3-28-23-29T27 48z" fill="#241c2c" /></>,
  // Bald, with a moustache.
  () => <><Face c={3} /><path d="M27 46q-3 8 1 14M73 46q3 8-1 14" fill="none" stroke={BLACK} strokeWidth="5" strokeLinecap="round" /><path d="M50 61q-6-5-14 2 8 3 14 0 6 3 14 0-8-7-14-2z" fill={BLACK} /></>,
  // Long hair and a flower.
  () => <><path d="M25 44q-5 28 2 38h46q7-10 2-38z" fill="#4a2c1a" /><Face c={2} /><path d="M26 48Q23 20 50 20t24 28q-3-14-14-19-10 13-34 19z" fill="#4a2c1a" /><g fill="#ff7b9c"><circle cx="70" cy="28" r="4" /><circle cx="77" cy="32" r="4" /><circle cx="74" cy="39" r="4" /><circle cx="67" cy="36" r="4" /></g><circle cx="72" cy="34" r="3" fill="#ffd95c" /></>,
  // Curls.
  () => <><g fill="#5a3420"><circle cx="30" cy="38" r="11" /><circle cx="38" cy="26" r="11" /><circle cx="51" cy="22" r="11" /><circle cx="64" cy="27" r="11" /><circle cx="71" cy="39" r="11" /></g><Face c={1} /><g fill="#5a3420"><circle cx="38" cy="34" r="7" /><circle cx="50" cy="31" r="7" /><circle cx="62" cy="34" r="7" /></g></>,
  // A straw hat with a brim.
  () => <><path d="M28 44v18h6V44zM72 44v18h-6V44z" fill={BLACK} /><Face c={3} /><path d="M31 36q0-20 19-20t19 20z" fill="#e9c46a" stroke={INK} strokeWidth="2.5" /><path d="M31 34h38v5H31z" fill="#b23a1e" /><ellipse cx="50" cy="40" rx="35" ry="6.5" fill="#e9c46a" stroke={INK} strokeWidth="2.5" /></>,
]
const Face = ({ c }: { c: number }) => <path d="M28 46q0-20 22-20t22 20q0 28-22 32-22-4-22-32z" fill={SKIN[c]} />

/** One of twelve villagers. Asleep at night, and grey once dead. */
export function Villager({ seat, mood = 'awake', size }: { seat: number; mood?: 'awake' | 'asleep' | 'joy'; size?: number }) {
  return (
    <svg className={`villager ${mood}`} viewBox="0 0 100 100" aria-hidden="true" {...(size ? { width: size, height: size } : {})}>
      <circle cx="50" cy="50" r="50" fill={DISC[seat]} />
      <path d="M14 85q4-14 24-14h24q20 0 24 14a50 50 0 0 1-72 0z" fill={SHIRT[seat]} /><path d="M41 70h18l-9 13z" fill={SKIN[[0, 1, 2, 0, 2, 1, 2, 0, 3, 2, 1, 3][seat]!]} />
      {HEAD[seat]!(`wo-scarf-${seat}`)}
      {mood === 'awake' ? <g className="wo-eyes" fill={INK}><circle cx="41" cy="52" r="3.2" /><circle cx="59" cy="52" r="3.2" /></g> : <path d={mood === 'joy' ? 'M36 53q5-7 10 0M54 53q5-7 10 0' : 'M36 51q5 5 10 0M54 51q5 5 10 0'} fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />}
      {seat !== 5 && <path d={mood === 'joy' ? 'M43 65h14q-1 8-7 8t-7-8z' : seat === 8 ? 'M46 69q4 2 8 0' : 'M44 67q6 4 12 0'} fill={mood === 'joy' ? '#7a2018' : 'none'} stroke={INK} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />}
      <g fill="#e2705a" opacity=".45"><circle cx="35" cy="60" r="3.6" /><circle cx="65" cy="60" r="3.6" /></g>
    </svg>
  )
}

const SIGN: Record<Role, React.ReactNode> = {
  1: <><path d="M14 38L16 6l20 13h28L84 6l2 32 8 16-14 22-30 16-30-16L6 54z" fill="#5d6472" /><path d="M23 27l1-10 9 7zM77 27l-1-10-9 7z" fill="#f2a7a0" /><path d="M50 42l14 14 14 2-8 16-20 12-20-12-8-16 14-2z" fill="#e9e6e1" /><path d="M27 44l14 5-3 6q-8 0-11-11zM73 44l-14 5 3 6q8 0 11-11z" fill="#ffd23f" /><path d="M43 62h14l-7 8z" fill="#20222a" /><path d="M36 74q14 9 28 0l-4 9-4-5-6 5-6-5-4 5z" fill="#fff" stroke="#20222a" strokeWidth="2" strokeLinejoin="round" /></>,
  2: <><path d="M24 82h52l8 12H16z" fill="#7a4a1d" /><path d="M30 74h40l6 9H24z" fill="#c9922e" /><circle cx="50" cy="42" r="36" fill="#7b5cd6" /><circle cx="50" cy="42" r="36" fill="none" stroke="#c9b8ff" strokeWidth="3" /><path d="M22 43q28-27 56 0-28 27-56 0z" fill="#fff" /><circle cx="50" cy="43" r="12" fill="#2b1f5c" /><circle cx="54" cy="39" r="4" fill="#fff" /><path d="M26 22q6-8 14-10" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" /></>,
  3: <><path d="M50 5q18 12 38 11 2 54-38 79Q10 70 12 16 32 17 50 5z" fill="#1c6fa8" /><path d="M50 15q14 9 29 9 0 42-29 61z" fill="#58b0e3" /><path d="M50 15q-14 9-29 9 0 42 29 61z" fill="#2f8bc7" /><path d="M50 27l7 14 15 2-11 11 3 15-14-7-14 7 3-15-11-11 15-2z" fill="#ffd95c" /></>,
  4: <><path d="M20 12h18v18l12 32q5 18-13 22H21Q3 80 8 62l12-32z" fill="#eaf6ff" stroke="#2f3b46" strokeWidth="3" strokeLinejoin="round" /><path d="M13 56h32l4 10q3 13-10 15H19Q6 79 9 66z" fill="#48b56a" /><path d="M17 8h24v8H17z" fill="#8a5a2b" /><path d="M66 20h16v16l10 26q4 16-11 20H67Q52 78 56 62l10-26z" fill="#eaf6ff" stroke="#2f3b46" strokeWidth="3" strokeLinejoin="round" /><path d="M60 56h28l3 9q2 12-9 14H66q-11-2-9-14z" fill="#a63fc0" /><path d="M63 16h22v8H63z" fill="#8a5a2b" /><path d="M27 62v12M21 68h12" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" /><circle cx="70" cy="70" r="3" fill="#fff" /><circle cx="79" cy="64" r="3.6" fill="#fff" /></>,
  5: <><path d="M26 6q58 10 66 66" fill="none" stroke="#8a4b1e" strokeWidth="8" strokeLinecap="round" /><path d="M26 6L92 72" stroke="#f3ead7" strokeWidth="3" /><path d="M16 84L74 26" stroke="#c79a5b" strokeWidth="6" strokeLinecap="round" /><path d="M66 18l22-6-6 22z" fill="#aeb9c4" stroke="#4b5661" strokeWidth="2.5" strokeLinejoin="round" /><path d="M8 78l14-4 4 14-14 6zM18 66l14-4 5 14-14 4z" fill="#d8443a" /></>,
  6: <><path d="M6 66Q32 52 50 16q18 36 44 50-44 18-88 0z" fill="#f2dca0" stroke="#8a6a2c" strokeWidth="3" strokeLinejoin="round" /><path d="M20 60q30 9 60 0M31 48q19 6 38 0M41 34q9 3 18 0" fill="none" stroke="#c9a24e" strokeWidth="3" /><path d="M30 72q-2 16 20 18 22-2 20-18" fill="none" stroke="#d8443a" strokeWidth="5" strokeLinecap="round" /></>,
}
export const RoleSign = ({ role, size }: { role: Role; size?: number }) => <svg className="role-sign" viewBox="0 0 100 100" aria-hidden="true" {...(size ? { width: size, height: size } : {})}>{SIGN[role]}</svg>

const STARS = [[16, 84, 1.3], [70, 96, 1], [160, 90, 1.2], [186, 60, 1], [226, 60, 1], [262, 30, 1.2], [300, 54, 1.4], [336, 18, 1], [372, 44, 1.3], [44, 78, .9], [208, 36, .9], [120, 74, 1.1], [318, 82, .9]]
const Hut = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => <g transform={`translate(${x} ${y}) scale(${s})`}><path className="hut" d="M-17 0h34v20h-34z" /><path className="roof" d="M-25 2Q-10-6 0-19q10 13 25 21-25 6-50 0z" /><path className="pane" d="M-11 7h8v8h-8zM3 7h8v8H3z" /></g>
/** The sky over the village with its huts, from morning to night by class. */
export const Sky = () => <>
  <span className="wo-orb" aria-hidden="true"><i /><b /></span>
  <svg className="wo-sky" viewBox="0 0 400 170" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <g className="stars">{STARS.map(([x, y, r]) => <circle key={`${x}`} cx={x} cy={y} r={r} />)}</g>
    <path className="far" d="M0 122q46-46 92-16 40-50 96-6 44-30 82 4 52-36 130 6v60H0z" />
    <g className="bamboo"><path d="M20 156Q22 96 40 62M34 158q0-50 14-82M372 158q-2-60-18-92M386 158q0-46-8-74" /><path d="M40 62q12 2 18 14-14-2-18-14zM30 92q-14 0-20 12 16 0 20-12zM47 78q10 4 12 16-12-4-12-16zM354 66q-13 0-19 12 15 0 19-12zM364 96q12 2 17 15-13-3-17-15zM377 84q-12 2-15 14 12-2 15-14z" /></g>
    <Hut x={92} y={126} /><Hut x={146} y={118} s={.8} /><Hut x={248} y={120} s={.85} /><Hut x={302} y={127} s={1.05} />
    <path className="near" d="M0 150q100-22 200-8t200-4v32H0z" />
  </svg>
</>
