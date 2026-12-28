import { type CSSProperties, type ReactNode, useId } from 'react'

const Pine = ({ x, y, s = 1, c = 0 }: { x: number; y: number; s?: number; c?: number }) => {
  const [a, b] = [['#1f6a3c', '#2c8450'], ['#175833', '#237246'], ['#37925a', '#4aa86c']][c]!
  return <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M-.5 0h1v1.6h-1z" fill="#6b4526" /><path d="M0-7.6L3.4-3H2.3L4 0h-8l1.7-3h-1.1z" fill={a} /><path d="M0-7.6L3.4-3H2.3L4 0H.6z" fill={b} /></g>
}
const Tree = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M-.6-1h1.2v2.6h-1.2z" fill="#70492a" /><circle cy="-3.2" r="3.2" fill="#2f8d4d" /><circle cx="-1.8" cy="-2" r="2" fill="#27793f" /><circle cx="1" cy="-4" r="1.9" fill="#59b36b" /></g>
const Buffalo = ({ x, y, s = 1, flip }: { x: number; y: number; s?: number; flip?: boolean }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}><path d="M-3.6-.4h1.2v2.6h-1.2zM1.4-.4h1.2v2.6H1.4zM-2.2-.4h.9v2.2h-.9zM2.8-.8h.9v2.6h-.9z" fill="#4d4340" /><path d="M-4.4-2.4C-3.4-4.4 2-4.6 3.8-3.4 5-2.4 4.6 0 3.4.4h-7C-5 .2-5-1.4-4.4-2.4z" fill="#6a5d58" /><path d="M-7-3.6c.6-1 2.4-1 3-.2.6 1 0 3-1.2 3.6-1 .4-1.6-.4-1.8-1.6z" fill="#574b47" /><path d="M-7.2-3.2c-1.6-.4-2-2.2-1-3.4.1 1.4.9 2 2 2.2zM-4-3.6c1.6 0 2.4-1.6 1.8-3-.5 1.2-1.4 1.6-2.4 1.6z" fill="#f3ead6" /><path d="M4.2-2.6c1 .6 1 2 .8 3" stroke="#4d4340" strokeWidth=".5" fill="none" /></g>
)
const Bricks = ({ x, y }: { x: number; y: number }) => <g transform={`translate(${x} ${y})`}>{[[0, 0], [3.3, 0], [6.6, 0], [1.6, -1.8], [4.9, -1.8], [3.2, -3.6]].map(([a, b], i) => <path key={i} d={`M${a} ${b}h3v1.5h-3z`} fill={i % 2 ? '#e88a5a' : '#a9421f'} />)}</g>
const Sheaf = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M-2 1.6L-.6-1.4-2.8-4.6-1.2-4 0-5.4 1.2-4l1.6-.6L.6-1.4 2 1.6z" fill="#c98a12" /><path d="M0-5.4L1.2-4l1.6-.6L.6-1.4 2 1.6H0z" fill="#e7ac25" /><path d="M-.9-1.9h1.8v1H-.9z" fill="#a03c22" /></g>

/** The landscapes, on a hexagon with the middle at 0,0 and a radius of 20; its middle is left for the number. */
const SCENES: ReactNode[] = [
  <><path d="M-18-3C-9-8 6-1 18-7V20h-36z" fill="#e0c988" /><path d="M-18 9C-7 4 8 12 18 6V20h-36z" fill="#d6bb74" /><path d="M-13-10q3-1.6 6 0t6 0M5-11.6q2.6-1.4 5 0M-11 10.4q3-1.6 6 0M3 14.4q3-1.6 6 0" stroke="#c2a55c" strokeWidth=".8" fill="none" strokeLinecap="round" /><path d="M9.4 9.6V2.4M9.4 7H7.2V4.6M9.4 5.8h2.2V3.4" stroke="#5f8b4b" strokeWidth="1.7" fill="none" strokeLinecap="round" strokeLinejoin="round" /><path d="M-9.6-5.6l1.6-2.6 2 .8.8 2z" fill="#b39a63" /></>,
  <><path d="M-18-6C-8-12 7-3 18-9V20h-36z" fill="#3f9058" /><path d="M-18 6C-6 1 7 10 18 4V20h-36z" fill="#33804b" /><Pine x={-6} y={-9} s={.95} c={1} /><Pine x={6.4} y={-9.4} s={1} c={1} /><Pine x={0} y={-8.4} s={1.15} /><Pine x={-10.6} y={-3.6} s={1.1} c={2} /><Pine x={11} y={-3.4} s={1.15} /><Tree x={-12} y={7.6} s={1.05} /><Pine x={12.4} y={7} s={1.1} c={2} /><Pine x={-6} y={14} s={1.1} /><Tree x={1.2} y={15.8} s={1.15} /><Pine x={7.4} y={13.8} s={1.05} c={1} /></>,
  <><path d="M-18-4C-12-13-3-12 3-7s9-3 15-1V20h-36z" fill="#dd8450" /><path d="M-18 7C-8 1 6 10 18 3V20h-36z" fill="#c05f31" /><path d="M-7.6-5.4c0-5.4 2.6-8.8 6.6-8.8s6.6 3.4 6.6 8.8z" fill="#b14c28" /><path d="M-1-14.2c4 0 6.6 3.4 6.6 8.8H1.4c.4-4-.4-7-2.4-8.8z" fill="#8f3719" /><path d="M-3.4-5.4c0-3 1-4.4 2.4-4.4s2.4 1.4 2.4 4.4z" fill="#3a1a10" /><path d="M-2-5.4c0-1.6.4-2.2 1-2.2s1 .6 1 2.2z" fill="#ffb63d" /><path d="M1.4-14.6c-1.6-1.4 1.2-2-.2-3.6" stroke="#f7e6da" strokeWidth="1.1" fill="none" strokeLinecap="round" /><Bricks x={-14.6} y={9} /><Bricks x={5.6} y={12.4} /><path d="M-3 14.6h3v1.5h-3zM11 2.2h3v1.5h-3z" fill="#a9421f" /></>,
  <><path d="M-18-12C-8-17 8-9 18-14V20h-36z" fill="#e4b22c" /><path d="M-18-7.6C-8-12.4 8-4.6 18-9.4V20h-36z" fill="#f6d565" /><path d="M-18-3C-8-8 8 0 18-5V20h-36z" fill="#d9a522" /><path d="M-18 2.4C-7-2 7 6 18 1V20h-36z" fill="#f3cb4b" /><path d="M-18 7.6C-7 3 7 11.4 18 6.4V20h-36z" fill="#b9bf3f" /><path d="M-18 12.4C-7 8 7 16 18 11.4V20h-36z" fill="#efc23c" /><path d="M-18-12C-8-17 8-9 18-14M-18-3C-8-8 8 0 18-5M-18 7.6C-7 3 7 11.4 18 6.4" stroke="#a97c12" strokeWidth=".7" fill="none" /><Sheaf x={-9} y={-6.6} s={1.1} /><Sheaf x={8.4} y={-7} s={1.1} /><Sheaf x={-11.4} y={9} s={1.1} /><Sheaf x={11} y={9.8} s={1.1} /><Sheaf x={-1} y={15} s={1.1} /></>,
  <><path d="M-18-5C-9-13 4-4 18-11V20h-36z" fill="#a9dd78" /><path d="M-18 6C-8 0 8 9 18 3V20h-36z" fill="#7fbf50" /><Buffalo x={1.4} y={-9.4} s={1.12} /><Buffalo x={8} y={12} s={1} flip /><path d="M-13 3.4l.8-2.4.7 2.4M-9.6 11.6l.8-2.4.7 2.4M-12.4 9l.6-2 .6 2M12.4-1l.8-2.4.7 2.4M-3 16.4l.6-2 .6 2" stroke="#3f8537" strokeWidth=".8" fill="none" strokeLinecap="round" /><g fill="#fff"><circle cx="-10.4" cy="-5.4" r=".9" /><circle cx="-7" cy="13.6" r=".9" /><circle cx="13" cy="4.4" r=".9" /></g><g fill="#ffcf3d"><circle cx="-12.8" cy="-2.8" r=".8" /><circle cx="-4.6" cy="11" r=".8" /></g></>,
  <><path d="M-18-2C-8-6 8 1 18-4V20h-36z" fill="#a5b2c4" /><path d="M-18 9C-8 4 8 12 18 7V20h-36z" fill="#7f8da3" /><path d="M-13.6-4.4C-13-9-11-13-8.6-13s4 4.4 4.6 9z" fill="#c6d0dd" /><path d="M-8.6-13c2.4 0 4 4.4 4.6 9h-3.4c.2-4-.2-7-1.2-9z" fill="#66758c" /><path d="M-5.4-5C-4.4-11-2.2-17.6 1-17.6S7-11 7.8-5z" fill="#dbe3ec" /><path d="M1-17.6c3.2 0 6 6.6 6.8 12.6H3c.4-5-.4-9.6-2-12.6z" fill="#76859b" /><path d="M5.6-4.6c.4-4 2.2-7.4 4.4-7.4s4 3.4 4.4 7.6z" fill="#c6d0dd" /><path d="M10-12c2.2 0 4 3.4 4.4 7.6h-3.2c.2-3-.2-5.6-1.2-7.6z" fill="#66758c" /><path d="M-1.6-12.4c1 .8 1.6-.2 2.4.8" stroke="#6f9f5a" strokeWidth="1.2" strokeLinecap="round" fill="none" /><path d="M-13 11.4l1.6-3.6 3.4-.4 2.6 4z" fill="#d3dbe6" /><path d="M-8-1l2.6 4z" fill="none" /><path d="M-8 7.4l2.6 4h-3.4z" fill="#8593a8" /><path d="M5 15.4l2-3.6 3.6.2 2 3.4z" fill="#d3dbe6" /><path d="M10.6 12l2 3.4H9.4z" fill="#8593a8" /><circle cx="-1.6" cy="14.6" r="1.3" fill="#bcc7d5" /></>,
]
export const GROUND = ['#ead9a8', '#2f7d4a', '#d0703f', '#f0c53d', '#93cf62', '#8d9bb0']
export const HEX = 'M0-20L17.32-10V10L0 20-17.32 10V-10z'
export function Scene({ kind }: { kind: number }) {
  const id = useId()
  return <><clipPath id={id}><path d={HEX} /></clipPath><g clipPath={`url(#${id})`}><path d={HEX} fill={GROUND[kind]} />{SCENES[kind]}</g></>
}

const LINE = { stroke: '#2a2018', strokeWidth: .7, strokeLinejoin: 'round' as const }
/** A stilt house, standing on 0,0. */
export const Village = () => <g {...LINE}><path d="M-3.4-1.4v3.2M3.4-1.4v3.2M0-1.4v3.2" stroke="#2a2018" strokeWidth="1" /><path d="M-3.8-3.4h7.6v3h-7.6z" fill="#f2d9ae" /><path d="M-1-3h2v2.6h-2z" fill="#6b4526" strokeWidth=".4" /><path d="M-5.4-2.8L-3.2-7.6h6.4l2.2 4.8z" fill="var(--c)" /><path d="M.4-7.6h2.8l2.2 4.8H2z" fill="var(--cd)" stroke="none" /><path d="M-5.4-2.8L-3.2-7.6h6.4l2.2 4.8z" fill="none" /></g>
/** The communal house of the highlands, with its roof like an axe blade. */
export const Town = () => <g {...LINE}><path d="M3-2.4h5v4.4H3z" fill="#f2d9ae" /><path d="M2.2-2.2L4-5.4h3.6l1.6 3.2z" fill="var(--cl)" /><path d="M-5.6-1.2h7.4V2h-7.4z" fill="#f2d9ae" /><path d="M-3.2-1h2.6v3h-2.6z" fill="#6b4526" strokeWidth=".4" /><path d="M-7.2-1.2C-5.8-4.6-5.4-9-5.6-13q3.7 1.4 7.4 0c-.2 4 .2 8.4 1.6 11.8z" fill="var(--c)" /><path d="M-1-12.3q1.4-.1 2.8-.7c-.2 4 .2 8.4 1.6 11.8H-.4C.2-5-.2-9-1-12.3z" fill="var(--cd)" stroke="none" /><path d="M-7.2-1.2C-5.8-4.6-5.4-9-5.6-13q3.7 1.4 7.4 0c-.2 4 .2 8.4 1.6 11.8zM-5.4-9q3.5 1 7 0" fill="none" /></g>
export const Bandit = () => <g {...LINE}><ellipse cy="1.4" rx="5.4" ry="1.7" fill="#0004" stroke="none" /><path d="M-4.4 1.4C-4.4-3-2.8-6 0-6s4.4 3 4.4 7.4z" fill="#3b3346" /><path d="M0-6c2.8 0 4.4 3 4.4 7.4H1.2C1.6-2 1-4.6 0-6z" fill="#262030" stroke="none" /><circle cy="-7.6" r="2.7" fill="#f0c59b" /><path d="M-2.8-7.6h5.6v2.4q-2.8 1.6-5.6 0z" fill="#d8343f" /><path d="M2.4-6l2.8 1.4-1 1.4-2.2-1.6z" fill="#d8343f" /><path d="M-5-8.6Q-2-10 0-13.4 2-10 5-8.6q-5 1.8-10 0z" fill="#d9ad5c" /><path d="M0-13.4Q2-10 5-8.6q-2.4.9-5 .9z" fill="#b5883c" stroke="none" /></g>

const GOOD: ReactNode[] = [
  <><g transform="rotate(-14 12 12)"><rect x="3" y="12" width="17" height="6.6" rx="3.3" fill="#8a5a32" /><circle cx="17" cy="15.3" r="3.3" fill="#eec48d" /><circle cx="17" cy="15.3" r="1.5" fill="none" stroke="#a9723d" /></g><g transform="rotate(-14 12 12)"><rect x="5" y="5.4" width="16" height="6.6" rx="3.3" fill="#a56d3d" /><circle cx="18" cy="8.7" r="3.3" fill="#f7d6a6" /><circle cx="18" cy="8.7" r="1.5" fill="none" stroke="#a9723d" /></g></>,
  <><path d="M2.5 13h9v6.5h-9zM12.7 13h9v6.5h-9z" fill="#b8431f" /><path d="M7.4 5h9.4v6.6H7.4z" fill="#d95f33" /><path d="M2.5 13h9v2h-9zM12.7 13h9v2h-9zM7.4 5h9.4v2H7.4z" fill="#f08e61" /></>,
  <><path d="M12 13L5 3.5M12 13L9 2.4M12 13V2M12 13l3-10.600M12 13l7-9.5" stroke="#d19a17" strokeWidth="2.6" strokeLinecap="round" /><path d="M12 13L5 3.500M12 13V2M12 13l7-9.5" stroke="#ffd350" strokeWidth="1.3" strokeLinecap="round" /><path d="M9.4 14.600h5.200L17.5 22h-11z" fill="#d19a17" /><path d="M12 14.600h2.600L17.5 22H12z" fill="#b67f0d" /><rect x="8.4" y="11.8" width="7.2" height="3.4" rx="1.5" fill="#b8431f" /></>,
  <><path d="M7.6 9.400C2.5 10 .6 6.4 2.4 2.600c.6 2.8 2.8 3.8 6.4 3.900zM16.4 9.400c5.1.6 7-3 5.2-6.8-.6 2.8-2.8 3.8-6.4 3.900z" fill="#fff4dc" stroke="#8d7d6d" strokeWidth=".7" /><path d="M7 8.500c0-3 2.2-4 5-4s5 1 5 4l-1.4 9.500c-.5 2.6-2 3.5-3.6 3.500s-3.1-.9-3.6-3.500z" fill="#6a5d58" /><path d="M8.2 16.500h7.600l-.3 1.700c-.5 2.5-1.9 3.3-3.5 3.300s-3-.8-3.5-3.300z" fill="#b3a196" /><circle cx="9.4" cy="11.4" r="1.1" fill="#1e1614" /><circle cx="14.6" cy="11.4" r="1.1" fill="#1e1614" /><circle cx="10.6" cy="18.7" r=".7" fill="#3b2e2a" /><circle cx="13.4" cy="18.7" r=".7" fill="#3b2e2a" /></>,
  <><path d="M2 19.500l3-8 5-3.5 4 4 1 7.500z" fill="#9aa8bc" /><path d="M10 8l4 4 1 7.500h-4.500z" fill="#6f7e95" /><path d="M5 11.500L10 8l.4 4-3 2.500z" fill="#d4dce7" /><path d="M12.5 19.500l1.5-5 3.5-2 4 3.5.7 3.500z" fill="#b6c2d2" /><path d="M17.5 12.500l4 3.5.7 3.500h-4z" fill="#8391a7" /></>,
]
/** One kind of goods; without one, the back of a card. */
export const Good = ({ g, size = 24 }: { g: number | null; size?: number }) => (
  <svg className="good" viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">{g === null ? <><rect x="4" y="2" width="16" height="20" rx="3" fill="#566a12" /><path d="M12 6l5 3v6l-5 3-5-3V9z" fill="#c9dc6a" /></> : GOOD[g]}</svg>
)
const DEED: ReactNode[] = [
  <><path d="M12 2.500l8 3v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10v-6z" fill="#4a5ec4" /><path d="M12 2.500l8 3v6c0 5-3.5 8.5-8 10z" fill="#33449c" /><path d="M8 16l8-8M8 8l8 8" stroke="#fff" strokeWidth="2" strokeLinecap="round" /></>,
  <path d="M12 2.500l2.9 6 6.6.9-4.8 4.6 1.2 6.500L12 17.400l-5.9 3.100L7.3 14 2.5 9.400l6.6-.9z" fill="#ffc93c" stroke="#b67f0d" strokeWidth="1.2" strokeLinejoin="round" />,
  <><path d="M4 22L9.5 3h5L20 22z" fill="#a9723d" /><path d="M12 5v3M12 11v3.500M12 18v3" stroke="#fff4dc" strokeWidth="1.8" strokeLinecap="round" /></>,
  <><path d="M3 11h18l-2.5 9.500h-13z" fill="#b8431f" /><path d="M3 11h18l-.6 2.500H3.600z" fill="#f08e61" /><circle cx="8" cy="8" r="3.5" fill="#93cf62" /><circle cx="15.5" cy="7.5" r="4" fill="#ffc93c" /><circle cx="12" cy="6" r="2.5" fill="#d0703f" /></>,
  <><path d="M5 9c0-1 3-2 7-2s7 1 7 2c2.5 5 2 12-1 12.500H6C3 21 2.5 14 5 9z" fill="#c98a12" /><path d="M8 3h8l-2 4h-4z" fill="#e7ac25" /><path d="M8 7.200h8" stroke="#a03c22" strokeWidth="2" strokeLinecap="round" /><path d="M9 15h6M12 12v6" stroke="#fff4dc" strokeWidth="2" strokeLinecap="round" /></>,
]
export const Deed = ({ card, size = 24 }: { card: number; size?: number }) => <svg className="good" viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">{DEED[card]}</svg>
export const House = ({ side, town }: { side: number; town?: boolean }) => <svg className={`l${side}`} viewBox={town ? '-8 -14 18 17.5' : '-6.5 -9 13 12'} aria-hidden="true">{town ? <Town /> : <Village />}</svg>
export const RoadPiece = ({ long = 13.4 }: { long?: number }) => <><rect x={-long / 2} y="-1.9" width={long} height="3.8" rx="1.4" fill="var(--c)" stroke="#2a2018" strokeWidth=".7" /><path d={`M${-long / 2 + 1.2}-.9h${long - 2.4}`} stroke="var(--cl)" strokeWidth=".9" strokeLinecap="round" /></>
/** A small island, for the front page. */
export function Islet({ tiles = [4, 1, 2, 3, 5, 3, 1], style }: { tiles?: number[]; style?: CSSProperties }) {
  const at = [[-17.32, -30], [17.32, -30], [-34.64, 0], [0, 0], [34.64, 0], [-17.32, 30], [17.32, 30]] as const
  return (
    <svg className="islet" viewBox="-60 -58 120 116" style={style} aria-hidden="true">
      {at.map(([x, y], i) => <path key={`b${i}`} d={HEX} transform={`translate(${x} ${y})`} fill="#f7e6b5" stroke="#f7e6b5" strokeWidth="7" strokeLinejoin="round" />)}
      {tiles.map((k, i) => <g key={i} className="isle-tile" style={{ '--i': i } as CSSProperties}><g transform={`translate(${at[i]![0]} ${at[i]![1]}) scale(.97)`}><Scene kind={k} /></g></g>)}
      <g className="l0"><g transform="translate(0 -20) rotate(90) translate(10 0)"><RoadPiece /></g><g transform="translate(0 -20)"><Town /></g></g>
      <g className="l1"><g transform="translate(17.32 10) rotate(-30) translate(10 0)"><RoadPiece /></g><g transform="translate(17.32 10)"><Village /></g></g>
      <g className="l2"><g transform="translate(-17.32 10)"><Village /></g></g>
      <g transform="translate(-24 34)"><Bandit /></g>
    </svg>
  )
}
