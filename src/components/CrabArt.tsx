import type { CSSProperties } from 'react'
import { type Pic, PICS, PIC_NAMES } from '../lib/crab'

// Drawn like the woodblock prints of Đông Hồ: flat vermilion, sophora yellow, indigo green and brick, held together by one thick black line.
const PRINTS = [
  // Deer
  '<g class="l"><path d="M39 33C29 28 24 20 25 7M27 19L15 13M31 26l-13 1M61 33C71 28 76 20 75 7M73 19l12-6M69 26l13 1" stroke-width="5.5"/></g><path class="o" d="M35 43C24 34 12 36 8 42c6 9 17 12 28 9zM65 43c11-9 23-7 27-1-6 9-17 12-28 9z"/><path class="o" d="M50 30c15 0 20 10 18 23-2 12-6 18-8 28-2 8-5 12-10 12s-8-4-10-12c-2-10-6-16-8-28-2-13 3-23 18-23z"/><path class="w n" d="M41 77c3-5 6-7 9-7s6 2 9 7c-1 8-4 13-9 13s-8-5-9-13z"/><g class="y n"><circle cx="50" cy="38" r="2.7"/><circle cx="43" cy="43" r="2.3"/><circle cx="57" cy="43" r="2.3"/><circle cx="50" cy="48" r="2.3"/></g><g class="k n"><ellipse cx="40.5" cy="55" rx="3.3" ry="4.2"/><ellipse cx="59.5" cy="55" rx="3.3" ry="4.2"/><path d="M44 77h12l-6 6z"/></g><g class="r"><path d="M35 82q15 14 30 0l3 7q-18 15-36 0z"/></g><circle class="y" cx="50" cy="95" r="4.5"/>',
  // Gourd
  '<path class="l" d="M50 19C49 11 54 6 62 6" stroke-width="5.5"/><path class="g" d="M50 14C38 2 22 5 16 15c9 9 25 11 34-1z"/><path class="l" d="M23 14q12 2 21 0" stroke-width="2.2"/><path class="y" d="M50 17c12 0 18 8 16 17-1 7-3 9 3 13 11 6 18 14 18 25 0 15-16 23-37 23S13 87 13 72c0-11 7-19 18-25 6-4 4-6 3-13-2-9 4-17 16-17z"/><path class="o n" d="M22 78c4 9 14 13 28 13 18 0 32-6 33-18 2 12-12 19-33 19-14 0-25-5-28-14z"/><path class="r" d="M31 42q19 9 38 0l4 7q-23 11-46 0z"/><path class="r" d="M62 49l13 15-9-1-3 8-9-19z"/><path class="w n" d="M24 67c1-6 5-10 9-12 2 1 2 3 0 4-3 3-5 6-6 9-1 2-3 1-3-1zM40 28c0-3 2-6 5-6 2 1 1 3 0 4-2 1-2 3-3 4-1 0-2-1-2-2z"/>',
  // Rooster
  '<path class="g" d="M66 58C70 34 82 22 95 24c-1 8-2 11-4 15 4 0 6 1 8 4-6 5-8 9-9 14 3 1 5 3 6 6-9 6-18 9-28 6z"/><path class="y" d="M66 60C68 45 74 37 84 34c-2 14-4 26-16 34z"/><path class="g" d="M46 82l-2 12M58 82l2 12" stroke-width="5"/><path class="l" d="M36 95h13M54 95h13" stroke-width="5"/><path class="r" d="M22 34c6-1 12-1 18 2 4 10 9 14 18 16 8 1 13 4 14 10 1 15-9 24-24 24-17 0-27-12-27-27 0-10 3-16 1-25z"/><path class="r" d="M19 21c-3-8 0-13 5-12 0-6 7-8 9-2 6-3 10 3 6 9l-3 9H21z"/><path class="w" d="M31 19c8 0 12 6 11 13l3 12c-6 7-18 8-26 3l2-13c-2-8 2-15 10-15z"/><path class="y" d="M20 28L6 33l14 6z"/><path class="r" d="M20 39c-7 3-7 13-1 14 6 0 7-7 5-13z"/><circle class="k n" cx="30" cy="29" r="3"/><path class="y" d="M38 62c9-7 19-6 26 0-3 11-12 15-21 12 1-3 0-4-3-5 1-3 0-5-2-7z"/><path class="l" d="M48 66q6 3 11 0" stroke-width="2.5"/>',
  // Fish
  '<path class="y" d="M74 50C82 39 90 32 98 31c-3 7-4 13-4 19s1 12 4 19c-8-1-16-8-24-19z"/><path class="y" d="M34 30C40 15 56 12 68 17l-6 16zM40 71c2 10 10 15 20 15l1-16z"/><path class="r" d="M4 53c9-17 23-26 40-26 16 0 27 9 36 23-9 15-21 24-37 24C26 74 13 67 4 53z"/><path class="w" d="M4 53c6-11 14-19 25-23 7 13 7 29 0 41C18 68 10 62 4 53z"/><g class="l" stroke-width="2.6"><path d="M42 34q7 7 0 14q7 7 0 14M53 34q7 7 0 14q7 7 0 14M64 40q6 5 0 10q6 6 0 11"/><path d="M83 44l8-5M84 50h8M83 56l8 5"/></g><circle class="y" cx="19" cy="48" r="4.8"/><circle class="k n" cx="18.5" cy="48" r="2.3"/><path class="l" d="M5 54q6 3 10 1M8 60Q3 66 5 71" stroke-width="3"/><path class="g" d="M36 55c8-1 13 3 14 10-8 2-13-2-14-10z"/>',
  // Crab
  '<g class="l" stroke-width="5.5"><path d="M24 66L9 69 4 81M28 74l-12 9-2 11M76 66l15 3 5 12M72 74l12 9 2 11M22 56L7 55l-5 8M78 56l15-1 5 8M27 46C15 42 13 36 16 29M73 46c12-4 14-10 11-17"/></g><path class="r" d="M17 32C3 29 1 13 11 5l5 11 10-9c7 11 3 24-9 25zM83 32c14-3 16-19 6-27l-5 11-10-9c-7 11-3 24 9 25z"/><g class="l" stroke-width="4"><path d="M42 41l-3-12M58 41l3-12"/></g><path class="r" d="M50 38c21 0 33 8 33 21 0 15-15 26-33 26S17 74 17 59c0-13 12-21 33-21z"/><path class="y" d="M50 47c13 0 21 4 21 11 0 8-9 14-21 14s-21-6-21-14c0-7 8-11 21-11z"/><path class="l" d="M39 58q5.5-6 11 0q5.5-6 11 0M50 58v9" stroke-width="2.8"/><circle class="w" cx="38" cy="26" r="6"/><circle class="w" cx="62" cy="26" r="6"/><g class="k n"><circle cx="38.5" cy="26.5" r="2.6"/><circle cx="61.5" cy="26.5" r="2.6"/></g>',
  // Prawn
  '<g class="l" stroke-width="3"><path d="M27 33C17 18 30 6 52 5M24 36C8 30 6 14 14 4"/></g><g class="l" stroke-width="4"><path d="M43 57l-10 9M50 64l-9 11M58 69l-5 12M34 52l-11 6"/></g><path class="g" d="M72 78C64 82 60 90 62 97c7 0 13-3 16-9 4 6 10 7 16 5-1-8-6-14-13-17z"/><path class="o" d="M16 41C22 27 36 20 53 21c24 2 39 18 39 36 0 11-5 19-14 24L67 74c5-5 7-10 6-15-2-8-10-12-21-11-14 1-27 1-36-7z"/><path class="r" d="M16 41C22 27 34 20 49 21c3 9 2 19-2 27-13 1-23 0-31-7z"/><g class="l" stroke-width="2.8"><path d="M60 22q3 14-3 26M75 29q-3 12-11 21M87 42q-8 7-15 13M91 60q-10 0-18 2"/></g><circle class="w" cx="30" cy="35" r="4.6"/><circle class="k n" cx="29.5" cy="35.5" r="2.2"/><path class="l" d="M16 41L5 39" stroke-width="4"/>',
]
/** One of the six pictures. */
export const Print = ({ p }: { p: Pic }) => <svg className="print" viewBox="0 0 100 100" aria-hidden="true" dangerouslySetInnerHTML={{ __html: PRINTS[p]! }} />

/** Opposite faces of a real die: deer and prawn, gourd and crab, rooster and fish. The front shows one of the other four; the side is too narrow to show any. */
const beside = (p: Pic, turn: number) => PICS.filter((x) => x !== p && x !== 5 - p)[turn % 4]!
/** A die lying on the dish with this picture on top, seen from above. */
export function PicDie({ p, yaw, n = 0 }: { p: Pic; yaw: number; n?: number }) {
  return (
    <span className="cr-die" style={{ '--yaw': `${yaw}deg`, '--n': n } as CSSProperties}>
      <span className="box"><span className="top"><Print p={p} /></span><span className="front"><Print p={beside(p, n + Math.abs(yaw))} /></span><span className={yaw > 0 ? 'left' : 'right'} /></span>
    </span>
  )
}

const BAND = Array.from({ length: 9 }, (_, i) => { const x = 34 + i * 16.5; return `M${x} ${78 + Math.abs(i - 4) * -1.1}q5-9 10 0q-5 7-10 0z` }).join('')
/** The dish with the dice, and the bowl over it. `state`: covered, being shaken, or uncovered. */
export function Dish({ dice, state, round, bare }: { dice: readonly Pic[]; state: 'over' | 'shake' | 'open'; round: number; /** Without the bowl, for the guide. */ bare?: boolean }) {
  // The dice fall a little differently every round, but alike for everybody.
  const lie = (i: number) => ((round * 47 + i * 71) % 40 - 20) || 7
  return (
    <div className={`cr-dish ${state}${bare ? ' bare' : ''}`} role="img" aria-label={state === 'open' ? `Ba xúc xắc: ${dice.map((d) => PIC_NAMES[d]!.toLowerCase()).join(', ')}` : 'Xúc xắc đang úp trong bát'}>
      <svg className="saucer" viewBox="0 0 220 130" aria-hidden="true"><ellipse className="shade" cx="110" cy="80" rx="106" ry="46" /><ellipse className="rim" cx="110" cy="70" rx="106" ry="50" /><ellipse className="blue" cx="110" cy="68" rx="96" ry="43" /><ellipse className="well" cx="110" cy="68" rx="78" ry="33" /></svg>
      <div className="dice" key={round}>{dice.map((d, i) => <PicDie key={i} p={d} yaw={lie(i)} n={i} />)}</div>
      <svg className="bowl" viewBox="0 0 200 130" aria-hidden="true"><path className="body" d="M8 92C10 44 46 16 100 16s90 28 92 76c-14 18-52 27-92 27S22 110 8 92z" /><path className="shine" d="M32 72C38 46 58 31 82 27c-20 11-31 27-35 49z" /><path className="line" d="M12 82c20 17 54 24 88 24s68-7 88-24M22 58c18 13 47 18 78 18s60-5 78-18" /><path className="blue" d={BAND} transform="translate(0 11)" /><path className="foot" d="M70 20V9c0-5 13-8 30-8s30 3 30 8v11c0 5-13 8-30 8s-30-3-30-8z" /><ellipse className="hollow" cx="100" cy="9" rx="24" ry="5" /></svg>
    </div>
  )
}
