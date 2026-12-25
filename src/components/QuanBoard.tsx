import { useState } from 'react'
import type { Color } from '../lib/game'
import { type Quan, cellOf, isQuan, labelOf, moveOf, nameOf, partsOf } from '../lib/quan'
import type { Pos } from '../lib/rules'
import { tell, useSowing } from '../lib/useSowing'
import type { BoardProps } from './Board'

/** The yard in units: five cells of 10 by 10 in two rows, a round quan cell at each end, room for winnings above and below. */
const W = 70, H = 41, MID = H / 2
type Point = readonly [number, number]
const places: Point[] = Array.from({ length: 12 }, (_, c) => (c < 5 ? [15 + c * 10, MID + 5] : c === 5 ? [64, MID] : c < 11 ? [55 - (c - 6) * 10, MID - 5] : [6, MID]))
/** Where the cell lies when `bottom` sits below. */
const at = (c: number, bottom: Color): Point => { const [x, y] = places[c]!; return bottom === 'w' ? [x, y] : [W - x, H - y] }
const pile = (side: number, bottom: Color): Point => ((side === 0) === (bottom === 'w') ? [W / 2, H - 4.9] : [W / 2, 4.9])

const TINTS = [['#f4efe4', '#cfc4ae'], ['#9fb4c0', '#6f8794'], ['#e7b98d', '#bd8656'], ['#c9d3a6', '#93a16c'], ['#d99a8e', '#a9665b']] as const
/** One small stone. */
export function Pebble({ x, y, tint, r = 1.32, turn = 0 }: { x: number; y: number; tint: number; r?: number; turn?: number }) {
  const [light, dark] = TINTS[tint % TINTS.length]!
  return <g transform={`translate(${x} ${y}) rotate(${turn})`}><ellipse rx={r} ry={r * .82} cy={r * .16} fill={dark} stroke="#3a2a20" strokeWidth=".2" /><ellipse rx={r * .84} ry={r * .58} cx={-r * .05} cy={-r * .1} fill={light} /></g>
}
/** The quan: a river stone in a mandarin's hat with dragonfly wings. */
export function QuanStone({ tone = 0 }: { tone?: number }) {
  return (
    <g className={`qu-quan t${tone}`}>
      <ellipse className="shade" cx="0" cy="3.5" rx="4" ry=".9" />
      <path className="body" d="M-4.1.9C-4.3-1.7-2.4-3.1.1-3.1S4.4-1.6 4.1 1.1C3.9 3.2 2.3 3.9 0 3.9S-3.9 3.2-4.1.9z" />
      <path className="gleam" d="M-3.2.3C-3.2-1-2.4-1.9-1.2-2.2" />
      <path className="wing" d="M-2.4-3.1C-3.6-4-5-4-5.5-3.3-4.9-2.7-3.6-2.5-2.4-2.6zM2.4-3.1C3.6-4 5-4 5.5-3.3 4.9-2.7 3.6-2.5 2.4-2.6z" />
      <path className="cap" d="M-2.7-2.1C-2.8-4.4-1.6-5.7 0-5.7S2.8-4.4 2.7-2.1Q0-3 -2.7-2.1z" /><path className="trim" d="M-2.6-2.7Q0-3.6 2.6-2.7" /><circle className="jewel" cx="0" cy="-3.8" r=".55" />
      <circle className="eye" cx="-1.3" cy=".1" r=".42" /><circle className="eye" cx="1.3" cy=".1" r=".42" /><path className="smile" d="M-1.1 1.4Q0 2.4 1.1 1.4" /><circle className="blush" cx="-2.5" cy="1.1" r=".6" /><circle className="blush" cx="2.5" cy="1.1" r=".6" />
    </g>
  )
}
/** Bamboo leaves for Tre, a lotus for Sen. */
export function SideSign({ side }: { side: Color }) {
  return side === 'w'
    ? <g className="qu-tre"><path d="M0 3.4C-.4.6-2.6-1-4-1.2-3.6.9-2 2.7 0 3.4z" /><path d="M0 3.4C.4.6 2.6-1 4-1.2 3.6.9 2 2.7 0 3.4z" /><path d="M0 3.4C-1.4.8-1.2-2 0-3.8 1.2-2 1.4.8 0 3.4z" /></g>
    : <g className="qu-sen"><path d="M0 3C-2.6 3-4-.1-4.2-1.4-2.4-1.3-.8.4 0 3z" /><path d="M0 3C2.6 3 4-.1 4.2-1.4 2.4-1.3.8.4 0 3z" /><path d="M0 3C-1.9 1.5-2.2-1.4 0-3.6 2.2-1.4 1.9 1.5 0 3z" /></g>
}

/** Brick paving with the game drawn on it in chalk. */
export function QuanYard({ bottom = 'w' }: { bottom?: Color }) {
  const l = 10, r = W - 10, t = MID - 10, b = MID + 10
  return (
    <svg className="qu-yard" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <defs><pattern id="qu-bricks" width="14" height="14" patternUnits="userSpaceOnUse" y="-.5"><rect width="14" height="14" className="mortar" /><rect x=".2" y=".2" width="6.6" height="6.6" className="tile a" /><rect x="7.2" y=".2" width="6.6" height="6.6" className="tile b" /><rect x=".2" y="7.2" width="6.6" height="6.6" className="tile b" /><rect x="7.2" y="7.2" width="6.6" height="6.6" className="tile c" /></pattern></defs>
      <rect width={W} height={H} fill="url(#qu-bricks)" />
      <rect className={`qu-row ${bottom}`} x={l} y={MID} width={r - l} height="10" /><rect className={`qu-row ${bottom === 'w' ? 'b' : 'w'}`} x={l} y={t} width={r - l} height="10" />
      <path className="qu-chalk" d={`M${l} ${t}C${l + 14} ${t - .3} ${r - 20} ${t + .25} ${r} ${t}C${W + 1.2} ${t + .6} ${W + 1.2} ${b - .5} ${r} ${b}C${r - 16} ${b + .3} ${l + 18} ${b - .25} ${l} ${b}C-1.2 ${b - .6} -1.2 ${t + .5} ${l} ${t}zM${l} ${MID}C${l + 20} ${MID + .3} ${r - 14} ${MID - .3} ${r} ${MID}${[0, 1, 2, 3, 4, 5].map((i) => `M${l + i * 10} ${t}q${i % 2 ? .3 : -.3} 10 0 20`).join('')}`} />
    </svg>
  )
}

/** Stones lie as they fell: a spiral, a little different in every cell. */
const spot = (c: number, k: number, many: boolean, wide: boolean): Point => {
  const a = k * 2.39996 + c * 1.7, d = (many ? .88 : 1.13) * Math.sqrt(k + .35)
  return [d * Math.cos(a) * (wide ? .8 : 1), d * Math.sin(a) * (wide ? 1.5 : .92)]
}
function Stones({ cell, n, quan }: { cell: number; n: number; quan: boolean }) {
  const shown = Math.min(n, isQuan(cell) ? 24 : 19), many = n > 9
  return <>
    {quan && <g transform={`translate(0 ${isQuan(cell) && n ? -2.6 : 0}) scale(.92)`}><QuanStone tone={cell === 5 ? 0 : 1} /></g>}
    <g transform={quan ? 'translate(0 4.4)' : undefined}>{Array.from({ length: shown }, (_, k) => { const [x, y] = quan ? [[0, -1, 1, -2, 2][k % 5]! * 1.7 + (k % 2) * .3, Math.floor(k / 5) * 1.5 - .4] : spot(cell, k, many, isQuan(cell)); return <g key={k} className="qu-lie" style={{ transform: `translate(${x}px, ${y}px)` }}><g className="qu-stone"><Pebble x={0} y={0} r={many || quan ? 1.05 : 1.32} tint={cell * 3 + k} turn={(k * 47 + cell * 20) % 60 - 30} /></g></g> })}</g>
  </>
}

export function QuanBoard({ chess, orientation, movable, lastMove, onMove, marks: given, shapes, label }: BoardProps) {
  const pos = chess as Quan, show = useSowing(pos), turn = pos.turn(), id = `${pos.fen()} ${pos.plies.length}`
  const mine = !!movable && (movable === 'both' || movable === turn) && !pos.isGameOver() && show.idle
  const [picked, setPicked] = useState<{ id: string; cell: number } | null>(null)
  const own = mine ? pos.yard.own() : [], cell = mine && picked?.id === id ? picked.cell : null
  const flip = orientation === 'b'
  const arrows: [string, string][] = show.idle ? [...(shapes ?? []).map((s): [string, string] => [String(s.dest), s.brush === 'green' ? 'hint' : 'idea']), ...Object.entries(given ?? {}).filter(([k]) => /[lr]$/.test(k))] : []
  const marked: [number, string][] = show.idle ? [...arrows.map(([m, k]): [number, string] => [partsOf(m).cell, k]), ...Object.entries(given ?? {}).filter(([k]) => /^\d+$/.test(k)).map(([k, v]): [number, string] => [cellOf(Number(k)), v])] : []
  /** An arrow curving over the cell towards where the sowing goes. */
  const curve = (m: string) => { const { cell: c, way } = partsOf(m), [x, y] = at(c, orientation), [tx, ty] = at((c + way + 12) % 12, orientation), k = Math.hypot(tx - x, ty - y); return `M${x} ${y}L${x + ((tx - x) / k) * 7.4} ${y + ((ty - y) / k) * 7.4}` }
  const send = (c: number, way: 1 | -1) => { setPicked(null); onMove?.(moveOf(c, way)) }
  const pct = ([x, y]: Point) => ({ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` })
  /** The two ways out of the chosen cell, the one that lies left on the screen first. */
  const ways = cell === null ? [] : ([-1, 1] as const).map((way) => ({ way, name: nameOf(moveOf(cell, way)).split('→')[1]! })).sort((a) => (((a.way === -1) === (cell < 5)) !== flip ? -1 : 1))
  const said = tell(pos.last()), moving = pos.last()
  return (
    <div className="quan" role="group" aria-label={label ?? 'Bàn ô ăn quan'}>
      <div className={`board qu board-ground${mine ? ' live' : ''}`} data-idle={show.idle || undefined}>
        <QuanYard bottom={orientation} />
        <svg className="qu-top" viewBox={`0 0 ${W} ${H}`} aria-hidden="true" style={{ '--beat': `${show.beat}ms`, '--fly': `${show.fly}ms`, '--from': show.idle ? '-1.6px' : '-4.6px' } as React.CSSProperties}>
          <defs><marker id="qu-head" viewBox="0 0 6 6" refX="3.4" refY="3" markerWidth="3.2" markerHeight="3.2" orient="auto"><path d="M.6.6L5 3 .6 5.4z" fill="context-stroke" /></marker></defs>
          {lastMove && show.idle && !arrows.length && <path className="qu-arrow last" d={curve(lastMove)} markerEnd="url(#qu-head)" />}
          {marked.map(([c, k], i) => { const [x, y] = at(c, orientation); return <rect key={i} data-mark={labelOf(c)} className={`qu-mark ${k}`} x={x - 4.5} y={y - 4.5} width="9" height="9" rx="1.8" /> })}
          {cell !== null && <rect className="qu-mark chosen" x={at(cell, orientation)[0] - 4.6} y={at(cell, orientation)[1] - 4.6} width="9.2" height="9.2" rx="1.8" />}
          {show.lit !== null && <rect key={show.lit} className="qu-lit" x={at(show.lit, orientation)[0] - 4.7} y={at(show.lit, orientation)[1] - (isQuan(show.lit) ? 8.5 : 4.7)} width="9.4" height={isQuan(show.lit) ? 17 : 9.4} rx={isQuan(show.lit) ? 4.7 : 1.8} />}
          {show.n.map((n, c) => { const [x, y] = at(c, orientation), quan = c === 5 ? show.big[0] : c === 11 && show.big[1], below = y > MID; return (
            <g key={c} data-cell={labelOf(c)} data-n={n} transform={`translate(${x} ${y})`}>
              <g transform={isQuan(c) ? undefined : `translate(0 ${below ? -.5 : .5})`}><Stones cell={c} n={n} quan={quan} /></g>
              {n > 0 && <text className="qu-count" x={isQuan(c) ? 0 : 3.9} y={isQuan(c) ? (quan ? 8.7 : 6.8) : below ? 4.35 : -2.6} textAnchor={isQuan(c) ? 'middle' : 'end'}>{n}</text>}
              {!isQuan(c) && <text className="qu-no" x="0" y={below ? 6.6 : -5.5} textAnchor="middle">{labelOf(c)}</text>}
            </g>) })}
          {([0, 1] as const).map((s) => { const [x, y] = pile(s, orientation), c = s ? 'b' : 'w', v = show.score[s], me = turn === c && !pos.isGameOver() && show.idle; return (
            <g key={s} className={`qu-pile ${c}${me ? ' on' : ''}`} transform={`translate(${x} ${y})`}><rect x="-12.5" y="-3.4" width="25" height="6.8" rx="3.4" /><g transform="translate(-8.8 .1) scale(.62)"><SideSign side={c} /></g><text className="name" x="-5.2" y="1.05">{c === 'w' ? 'Tre' : 'Sen'}</text><text className="won" x="10.4" y="1.5" textAnchor="end" data-score={c}>{v < 0 ? `nợ ${-v}` : v}</text></g>) })}
          {show.prey && (() => { const [x, y] = at(show.prey.cell, orientation), [px, py] = pile(show.prey.side, orientation); return <g className="qu-prey" style={{ '--x': `${px - x}px`, '--y': `${py - y}px` } as React.CSSProperties}><g transform={`translate(${x} ${y})`}><Stones cell={show.prey.cell} n={show.prey.n} quan={show.prey.quan} /></g></g> })()}
          {show.hand && (() => { const [x, y] = at(show.hand.cell, orientation); return <g className="qu-hand" style={{ transform: `translate(${x}px, ${y - 4.2}px)` }}><g className="qu-held"><ellipse className="shade" cy="5.6" rx="3" ry=".8" />{Array.from({ length: Math.min(show.hand.n, 12) }, (_, k) => { const [sx, sy] = spot(0, k, true, false); return <Pebble key={k} x={sx} y={sy} r={1.1} tint={k} turn={k * 47 % 60 - 30} /> })}<circle cx="3.6" cy="-2.2" r="2" /><text x="3.6" y="-1.2" textAnchor="middle">{show.hand.n}</text></g></g> })()}
        </svg>
        {own.map((c) => <button key={c} className="qu-cell" style={pct(at(c, orientation))} aria-pressed={cell === c} aria-label={`Ô ${labelOf(c)}, ${pos.yard.n[c]} dân`} onClick={() => setPicked(cell === c ? null : { id, cell: c })} />)}
        {cell !== null && ways.map(({ way, name }, i) => { const [x, y] = at(cell, orientation); return <button key={way} className={`qu-way${i ? ' right' : ''}`} style={pct([x + (i ? 8.6 : -8.6), y])} aria-label={`Rải về phía ${name === 'quan' ? 'ô quan' : `ô ${name}`}`} onClick={() => send(cell, way)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={i ? 'M5 12h13M12 5.5l6.5 6.5-6.5 6.5' : 'M19 12H6M12 5.5L5.5 12l6.5 6.5'} /></svg></button> })}
      </div>
      <div className="tray" aria-live="polite">{!show.idle ? <p>{show.note ? <strong>{show.note}</strong> : moving && `${moving.before.side ? 'Sen' : 'Tre'} rải ô ${nameOf(moving.move).replace('→', ' về phía ')}`} <button className="qu-skip" onClick={show.skip}>Bỏ qua</button></p>
        : mine ? <p>{cell === null ? <>Bạn bên <strong>{turn === 'w' ? 'Tre' : 'Sen'}</strong>. Chạm một ô có dân ở hàng của bạn.</> : <>Ô {labelOf(cell)} có <strong>{pos.yard.n[cell]} dân</strong>. Chạm mũi tên để chọn hướng rải.</>}</p>
          : <p className="visually-hidden">{said}</p>}</div>
    </div>
  )
}

export function SideMark({ color }: { chess: Pos; color: Color }) {
  return <span className="qu-badge" role="img" aria-label={color === 'w' ? 'Bên Tre' : 'Bên Sen'}><svg viewBox="-5 -5 10 10" aria-hidden="true"><SideSign side={color} /></svg></span>
}
