import { useMemo } from 'react'
import type { Color } from '../lib/game'
import { type Pos, chessRules, xiangqiRules } from '../lib/rules'
import { useSettings } from '../lib/store'
import type { XqType } from '../lib/xiangqi'
import { PieceFace } from './XiangqiBoard'

const ROLE: Record<string, string> = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' }
interface Props { chess: Pos; color: Color }
const said = (n: number) => (n ? `Đã ăn ${n} quân` : 'Chưa ăn quân nào')

/** The pieces a player has captured. Keeps its height when empty, so the board stays put. */
export function ChessTaken({ chess, color }: Props) {
  const list = useMemo(() => chessRules.taken!(chess, color), [chess, color])
  return <span className="taken cg-wrap" role="img" aria-label={said(list.length)}>{list.map((t, i) => <i key={i} className={t === list[i - 1] ? 'same' : ''}><piece className={`${ROLE[t]} ${color === 'w' ? 'black' : 'white'}`} /></i>)}</span>
}
export function XqTaken({ chess, color }: Props) {
  const list = useMemo(() => xiangqiRules.taken!(chess, color) as XqType[], [chess, color])
  const viet = useSettings((s) => s.pieces) === 'viet'
  return <span className={`taken ${color === 'w' ? 'black' : 'red'}`} role="img" aria-label={said(list.length)}>{list.map((t, i) => <i key={i} className={t === list[i - 1] ? 'same' : ''}><PieceFace type={t} color={color === 'w' ? 'b' : 'w'} viet={viet} /></i>)}</span>
}
