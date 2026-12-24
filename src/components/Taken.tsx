import type { Color } from '../lib/game'
import { type Pos, type Rules, chessRules, xiangqiRules } from '../lib/rules'
import { useSettings } from '../lib/store'
import type { XqType } from '../lib/xiangqi'
import { PieceFace } from './XiangqiBoard'

const ROLE: Record<string, string> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }
interface Props { chess: Pos; color: Color }
/** Both players' bars ask about the same position, and in a long game the answer takes a while. */
const known = new WeakMap<Pos, Record<Color, string[]>>()
function takenBy(rules: Rules, pos: Pos, color: Color) {
  const both = known.get(pos) ?? rules.taken!(pos)
  known.set(pos, both)
  return both[color]
}
const said = (n: number) => (n ? `Đã ăn ${n} quân` : 'Chưa ăn quân nào')

/** The pieces a player has captured. Keeps its height when empty, so the board stays put. */
export function ChessTaken({ chess, color }: Props) {
  const list = takenBy(chessRules, chess, color)
  return <span className="taken cg-wrap" role="img" aria-label={said(list.length)}>{list.map((t, i) => <i key={i} className={t === list[i - 1] ? 'same' : ''}><b><piece className={`${ROLE[t]} ${color === 'w' ? 'black' : 'white'}`} /></b></i>)}</span>
}
export function XqTaken({ chess, color }: Props) {
  const list = takenBy(xiangqiRules, chess, color) as XqType[]
  const viet = useSettings((s) => s.pieces) === 'viet'
  return <span className={`taken ${color === 'w' ? 'black' : 'red'}`} role="img" aria-label={said(list.length)}>{list.map((t, i) => <i key={i} className={t === list[i - 1] ? 'same' : ''}><b><PieceFace type={t} color={color === 'w' ? 'b' : 'w'} viet={viet} /></b></i>)}</span>
}
