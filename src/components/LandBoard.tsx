import { type CSSProperties, type KeyboardEvent, useRef, useState } from 'react'
import { GOODS, type LandRoom, MAP, type Seat, TILES, isTown, ownerOf, pips } from '../lib/land'
import type { LandShow } from '../lib/useLand'
import { TableDie } from './Die'
import { Bandit, Good, HEX, RoadPiece, Scene, Town, Village } from './LandArt'

export interface Picking { what: 'home' | 'road' | 'town' | 'robber'; side: Seat; from: number[]; chosen: number | null; onPick: (at: number) => void }
const WHAT = { home: 'Dựng làng', road: 'Làm đường', town: 'Lên thành phố', robber: 'Đưa tướng cướp tới' }
const VIEW = { x: 104, y: 97 }
const tileName = (s: LandRoom, h: number) => `${TILES[s.tiles[h]!]!.toLowerCase()}${s.chips[h] ? ` số ${s.chips[h]}` : ''}`

/** The island with everything on it. `picking` lights up the places to choose from. */
export function LandBoard({ show, picking, held, own }: { show: LandShow; picking: Picking | null; held: boolean; own: boolean }) {
  const { s, rolled } = show, frame = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const lit = rolled !== null && rolled !== 7
  const about = (at: number) => {
    if (picking!.what === 'robber') return tileName(s, at)
    const spot = picking!.what === 'road' ? MAP.roads[at]! : null, hexes = spot ? MAP.corners[spot.a]!.hexes.filter((h) => MAP.corners[spot.b]!.hexes.includes(h)) : MAP.corners[at]!.hexes
    return hexes.map((h) => tileName(s, h)).join(', ')
  }
  const press = (at: number) => ({ role: 'button', tabIndex: 0, 'data-spot': at, 'aria-pressed': picking!.chosen === at, 'aria-label': `${WHAT[picking!.what]}: ${about(at)}`, onClick: () => picking!.onPick(at), onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); picking!.onPick(at) } } })
  const ghost = picking && picking.chosen !== null ? picking : null
  return (
    <div className={`isle${near ? ' near' : ''}${show.out ? ' out' : ''}`} ref={frame}>
      <div className={`isle-view${near ? ' near' : ''}`} tabIndex={near ? 0 : undefined}>
        <svg viewBox={`${-VIEW.x} ${-VIEW.y} ${VIEW.x * 2} ${VIEW.y * 2}`} role="group" aria-label="Bàn đảo">
          <path className="waves" d="M-98-70q4-4 8 0t8 0M74-84q4-4 8 0t8 0M-96 78q4-4 8 0t8 0M-60-90q4-4 8 0t8 0M84 62q4-4 8 0t8 0M-46 91q4-4 8 0t8 0" />
          {MAP.hexes.map((h, i) => <path key={i} className="beach" d={HEX} transform={`translate(${h.x} ${h.y})`} />)}
          {MAP.ports.map((r, i) => {
            const e = MAP.roads[r]!, far = Math.hypot(e.x, e.y), x = e.x + (e.x / far) * 12.5, y = e.y + (e.y / far) * 12.5, kind = s.ports[i]!
            return <g key={i} className="jetty"><title>{kind ? `Bến ${GOODS[kind - 1]!.toLowerCase()}: 2 đổi 1` : 'Bến chung: 3 đổi 1'}</title>
              {[e.a, e.b].map((c) => <path key={c} d={`M${x} ${y}L${MAP.corners[c]!.x} ${MAP.corners[c]!.y}`} />)}
              <circle cx={x} cy={y} r="8" />{kind ? <><g transform={`translate(${x - 5} ${y - 7.2}) scale(.42)`}><Good g={kind - 1} /></g><text x={x} y={y + 6}>2:1</text></> : <text className="any" x={x} y={y + 2}>3:1</text>}</g>
          })}
          {MAP.hexes.map((h, i) => (
            <g key={`${s.game}-${i}`} className={`tile${lit && s.chips[i] === rolled && i !== s.robber ? ' paid' : ''}`} data-at={`hex-${i}`} style={{ '--i': i } as CSSProperties}>
              <g transform={`translate(${h.x} ${h.y})`}><g transform="scale(.965)"><Scene kind={s.tiles[i]!} /><path className="rim" d={HEX} /></g>
                {!!s.chips[i] && <g className={`chip${pips(s.chips[i]!) === 5 ? ' hot' : ''}`}><circle r="6" /><text y="1.7">{s.chips[i]}</text>{Array.from({ length: pips(s.chips[i]!) }, (_, n) => <circle key={n} className="pip" cx={(n - (pips(s.chips[i]!) - 1) / 2) * 1.6} cy="3.7" r=".55" />)}</g>}</g>
            </g>
          ))}
          {s.roads.map((o, i) => { const r = MAP.roads[i]!; return o ? <g key={i} className={`l${o - 1} placed`} data-road={i}><g transform={`translate(${r.x} ${r.y}) rotate(${r.turn})`}><g className="pop"><RoadPiece /></g></g></g> : null })}
          {s.homes.map((h, i) => { const c = MAP.corners[i]!, o = ownerOf(h); return o !== null ? <g key={i} className={`l${o} placed`} data-home={i}><g transform={`translate(${c.x} ${c.y + 1.4})`}><g key={h} className="pop">{isTown(h) ? <Town /> : <Village />}</g></g></g> : null })}
          {s.robber !== null && <g className="robber" style={{ transform: `translate(${MAP.hexes[s.robber]!.x + 9.4}px, ${MAP.hexes[s.robber]!.y + 6}px)` }}><g className="lurk" key={s.robber}><Bandit /></g></g>}
          {picking && <g className={`spots l${picking.side} ${picking.what}`}>
            {picking.from.map((at) => {
              if (picking.what === 'robber') { const h = MAP.hexes[at]!; return <g key={at} className="spot" {...press(at)}><path d={HEX} transform={`translate(${h.x} ${h.y}) scale(.95)`} /></g> }
              const p = picking.what === 'road' ? MAP.roads[at]! : MAP.corners[at]!
              return <g key={at} className="spot" {...press(at)}><circle className="hit" cx={p.x} cy={p.y} r="8.6" />{picking.what === 'road' ? <rect x="-6" y="-2" width="12" height="4" rx="2" transform={`translate(${p.x} ${p.y}) rotate(${MAP.roads[at]!.turn})`} /> : <circle className="mark" cx={p.x} cy={p.y} r={picking.what === 'town' ? 7 : 4.2} />}</g>
            })}
            {ghost && ghost.what !== 'robber' && (() => { const p = ghost.what === 'road' ? MAP.roads[ghost.chosen!]! : MAP.corners[ghost.chosen!]!; return <g className="ghost" transform={`translate(${p.x} ${p.y + (ghost.what === 'road' ? 0 : 1.4)})${ghost.what === 'road' ? ` rotate(${MAP.roads[ghost.chosen!]!.turn})` : ''}`}>{ghost.what === 'road' ? <RoadPiece /> : ghost.what === 'home' ? <Village /> : <Town />}</g> })()}
          </g>}
        </svg>
      </div>
      <button type="button" className="btn zoom" aria-pressed={near} onClick={() => setNear(!near)}>{near ? 'Thu nhỏ' : 'Phóng to'}</button>
      {s.status !== 'waiting' && [0, 1].map((i) => <TableDie key={i} face={show.dice[i]!} throws={show.throws} ms={show.ms * (i ? 1 : .93)} pace={show.pace} home={[i ? 91 : 79, 87]} to={[i ? 60 : 41, i ? 47 : 53]} out={show.out} held={held} own={own} board={frame} under={!!picking && !show.out} />)}
      {lit && show.out && <span key={show.throws} className="sum" role="status">{rolled}</span>}
      {rolled === 7 && show.out && <span key={show.throws} className="sum bad" role="status">7, tướng cướp!</span>}
    </div>
  )
}
