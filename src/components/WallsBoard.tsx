import type { Color } from '../lib/game'
import type { Pos } from '../lib/rules'
import type { Walls } from '../lib/walls'
import type { BoardProps } from './Board'
import { TypeMove } from './TypeMove'
import { Garden, Runner } from './Garden'

export function WallsBoard({ chess, orientation, movable, lastMove, onMove, marks: given, shapes, label, onRefuse }: BoardProps) {
  const pos = chess as unknown as Walls
  // A move is a single place here, so what the other boards draw as an arrow is a mark.
  const marks = { ...Object.fromEntries((shapes ?? []).map((s) => [s.orig, s.brush === 'green' ? 'hint' : 'idea'])), ...given }
  const turn = pos.turn(), flip = orientation === 'b', over = pos.isGameOver()
  const mine = !!movable && (movable === 'both' || movable === turn) && !over
  const start = pos.history().length < 2
  const pawns = (['w', 'b'] as const).map((look) => ({ look, cell: pos.cell(look), cheer: over && pos.cell(look)[1] === (look === 'w' ? '9' : '1') }))
  return (
    <Garden id={pos.fen()} quarter={flip ? 2 : 0} pawns={pawns} walls={pos.walls()} steps={mine ? pos.steps() : []} mine={mine} wallProblem={(w) => pos.wallProblem(w)}
      lastMove={lastMove} marks={marks} onMove={onMove} onRefuse={onRefuse} label={label}
      type={onMove && !over && <TypeMove pos={pos} mine={mine} example="e2, e3h" onMove={onMove} />}>
      {mine && <p>{start ? <>Đích của bạn: hàng <strong className={`ink-${turn}`}>{turn === 'w' ? 'xanh' : 'cam'}</strong> phía {(turn === 'w') === !flip ? 'trên' : 'dưới'}. </> : null}{pos.left(turn) ? 'Chạm ô sáng để đi, chạm khe giữa các ô để đặt tường.' : 'Bạn đã hết tường: chạm một ô sáng để đi.'}</p>}
    </Garden>
  )
}

/** Steps to go and walls left for both sides, the reader's own side first. */
export function WallsFacts({ chess, me }: { chess: Pos; me: Color }) {
  const pos = chess as unknown as Walls
  return (
    <ul className="facts" aria-label="Số bước tới đích và số tường còn lại">{[me, me === 'w' ? 'b' : 'w' as const].map((c) => {
      const steps = pos.distance(c as Color), walls = pos.left(c as Color)
      return <li key={c} className={!pos.isGameOver() && pos.turn() === c ? 'turn' : ''}><svg viewBox="-6 -6.4 12 12" aria-hidden="true"><Runner color={c as Color} /></svg><span><strong>{c === 'w' ? 'Xanh' : 'Cam'}</strong> {steps ? `${steps} bước` : 'tới đích'}, {walls ? `${walls} tường` : 'hết tường'}</span></li>
    })}</ul>
  )
}

export function WallsLeft({ chess, color }: { chess: Pos; color: Color }) {
  const left = (chess as unknown as Walls).left(color)
  return (
    <span className={`walls-left ink-${color}`} role="img" aria-label={`${color === 'w' ? 'Xanh' : 'Cam'} còn ${left} tường`} title={`Còn ${left} tường`}>
      <svg viewBox="-6 -6.4 12 12" aria-hidden="true"><Runner color={color} /></svg>
      <b>{left}</b><i aria-hidden="true">{Array.from({ length: 10 }, (_, i) => <u key={i} className={i < left ? 'on' : ''} />)}</i>
    </span>
  )
}
