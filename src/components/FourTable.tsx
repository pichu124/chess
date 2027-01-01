import { useEffect, useRef, useState } from 'react'
import { type Four, SEATS, type Seat, isGoal, partner } from '../lib/walls4'
import { Bubble } from './Talk'
import { useSport } from '../lib/sport'
import { Choice } from './bits'
import { Garden, type Look, Runner } from './Garden'
import { TypeMove } from './TypeMove'

export const SEAT_NAMES = ['Xanh', 'Tím', 'Cam', 'Hồng'] as const
export const LOOKS: readonly Look[] = ['w', 'r', 'b', 'p']
export const Face = ({ seat }: { seat: Seat }) => <svg viewBox="-6 -6.4 12 12" aria-hidden="true"><Runner color={LOOKS[seat]!} /></svg>

/** Time left for this turn, as of `since`. */
export interface TurnTime { ms: number; since: number }
function Seconds({ ms, since }: TurnTime) {
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(t) }, [])
  const left = Math.ceil(Math.max(0, ms - (Date.now() - since)) / 1000)
  return <span className={`seconds${left <= 10 ? ' low' : ''}`} role="timer" aria-label={`Còn ${left} giây`}>{left}</span>
}

function Place({ pos, seat, name, you, mate, over, clock, say }: { pos: Four; seat: Seat; name: string; you?: boolean; mate?: boolean; say?: number; over: boolean; clock?: TurnTime | null }) {
  const gone = pos.gone(seat), left = pos.left(seat), steps = pos.distance(seat), turn = !over && pos.turn() === seat
  return (
    <div className={`place goal-line-${LOOKS[seat]}${turn ? ' active' : ''}${gone ? ' gone' : ''}`} data-place={seat}>
      <Face seat={seat} />
      <div><strong title={name}>{name}</strong><small>{gone ? 'đã rời ván' : <>{left ? `${left} tường` : 'hết tường'}{you && (steps ? `, còn ${steps} bước` : ', tới đích')}</>}</small></div>
      {mate && <em>đồng đội</em>}
      <Bubble code={say} />
      {turn && clock && <Seconds {...clock} />}
    </div>
  )
}

export interface FourTableProps {
  pos: Four
  /** A game can also stop because everybody left. */
  over?: boolean
  /** Whose pawn is at the bottom. */
  bottom: Seat
  me: Seat | null
  names: string[]
  movable: boolean
  lastMove?: string
  clock?: TurnTime | null
  /** Two against two: whoever sits across is one's partner. */
  teams?: boolean
  /** Phrases said just now, by seat. */
  says?: Record<string, number>
  onMove?: (move: string) => void
}
/** The board with a place for everyone. The three others stand in the order they sit: left, across, right. */
export function FourTable({ pos, over: ended, bottom, me, names, movable, lastMove, clock, teams = false, says = {}, onMove }: FourTableProps) {
  const over = ended || pos.isGameOver(), mine = movable && !over && pos.turn() === me
  const steps = mine ? pos.steps() : []
  return (
    <div className="play-board">
      <div className="places">{[1, 2, 3].map((n) => { const s = ((bottom + n) % 4) as Seat; return <Place key={s} pos={pos} seat={s} name={names[s]!} mate={teams && me !== null && s === partner(me)} over={over} clock={clock} say={says[s]} /> })}</div>
      <Garden id={`${pos.key()} ${pos.history().length}`} four quarter={bottom} label="Bàn cờ Vượt Tường 4 người" walls={pos.walls()} steps={steps} mine={mine} wallProblem={(w) => pos.wallProblem(w)} lastMove={lastMove} onMove={onMove}
        type={onMove && !over && <TypeMove pos={pos} mine={mine} example="e2, e3h" onMove={onMove} />}
        pawns={SEATS.filter((s) => !pos.gone(s)).map((s) => ({ look: LOOKS[s]!, cell: pos.cell(s), cheer: over && isGoal(s, pos.yard.cell[s]!) }))}>
        {mine && <p>{pos.history().length < 4 && <>Đích của bạn: hàng <strong className={`ink-${LOOKS[bottom]}`}>{SEAT_NAMES[bottom].toLowerCase()}</strong> trên cùng. </>}
          {pos.left(pos.turn()) ? 'Chạm ô sáng để đi, chạm khe giữa các ô để đặt tường.' : steps.length ? 'Bạn đã hết tường: chạm một ô sáng để đi.' : 'Bạn bị vây kín và hết tường, lượt này được bỏ qua.'}</p>}
      </Garden>
      <Place pos={pos} seat={bottom} name={names[bottom]!} you={me !== null} over={over} clock={clock} say={says[bottom]} />
    </div>
  )
}

/** Everything played so far, in order; choosing one shows the board after it. */
export function FourMoves({ pos, ply, onSelect }: { pos: Four; ply: number; onSelect: (ply: number) => void }) {
  const box = useRef<HTMLOListElement>(null), list = pos.history()
  useEffect(() => {
    const ol = box.current, el = ol?.querySelector<HTMLElement>('[aria-current]')
    if (ol && el) ol.scrollTop = el.offsetTop - ol.clientHeight / 2
  }, [ply, list.length])
  if (!list.length) return <p className="quiet">Chưa có nước đi nào.</p>
  return (
    <ol className="four-moves" ref={box}>{list.map(({ seat, name }, i) => (
      <li key={i}><button className={`mv ink-${LOOKS[seat]}`} aria-current={ply === i + 1 || undefined} aria-label={`${SEAT_NAMES[seat]}: ${name}`} onClick={() => onSelect(i + 1)}><i aria-hidden="true" />{name}</button></li>
    ))}</ol>
  )
}

/** Two or four at the table; shown where a new game begins. */
export function TableSize({ four = false, page }: { four?: boolean; page: 'dau-may' | 'ban-be' }) {
  const sport = useSport()
  if (sport.id !== 'walls') return null
  return (
    <nav className="sizes" aria-label="Số người chơi">
      {[false, true].map((f) => <a key={String(f)} href={`#${sport.path}/${page}${f ? '/4' : ''}`} aria-current={f === four ? 'page' : undefined}>
        <span>{(f ? SEATS : [0, 2] as const).map((s) => <Face key={s} seat={s as Seat} />)}</span>{f ? '4 người' : '2 người'}
      </a>)}
    </nav>
  )
}

/** Everyone alone, or two against two. */
export function Sides({ value, onChange }: { value: boolean; onChange: (teams: boolean) => void }) {
  return <>
    <Choice label="Kiểu chơi" value={value ? 'teams' : 'alone'} onChange={(v) => onChange(v === 'teams')} options={[{ value: 'alone', label: 'Ai chơi nấy' }, { value: 'teams', label: '2 đấu 2' }]} />
    {value && <p className="quiet">Đồng đội ngồi đối diện nhau. Một trong hai người về đích là cả đội thắng.</p>}
  </>
}
