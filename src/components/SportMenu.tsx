import { useEffect, useRef, useState } from 'react'
import { type Game, GAMES, useGame } from '../lib/sport'
import { PlayingCard } from './Cards'
import { Pen } from './CaroBoard'
import { Pebble, QuanStone } from './QuanBoard'
import { DayFace, NightFace } from './FlipBoard'
import { Islet } from './LandArt'
import { RoleSign } from './WolfArt'
import { UnoCard } from './UnoCard'
import { Print } from './CrabArt'
import { ShipMark } from './Sea'
import { Runner } from './Garden'
import { Horse } from './HorseBoard'
import { PieceFace } from './XiangqiBoard'

function SportIcon({ id }: { id: Game['id'] }) {
  if (id === 'poker') return <span className="sport-icon pk-icon" aria-hidden="true"><PlayingCard c={49} /></span>
  if (id === 'binh') return <span className="sport-icon bi-icon" aria-hidden="true"><svg viewBox="0 0 34 34">{[[9.5, 3, 3], [3, 13, 5], [3, 23, 5]].map(([x, y, n]) => Array.from({ length: n! }, (_, i) => <rect key={`${y}-${i}`} x={x! + i * 5.8} y={y} width="4.8" height="8" rx="1.1" />))}</svg></span>
  if (id === 'horses') return <span className="sport-icon ho-icon"><Horse side={0} /></span>
  if (id === 'chess') return <span className="sport-icon cg-wrap"><piece className="knight white" /></span>
  if (id === 'xiangqi') return <span className="sport-icon red"><PieceFace type="k" color="w" viet={false} /></span>
  if (id === 'quan') return <span className="sport-icon qu-icon"><svg viewBox="-6 -7 12 12" aria-hidden="true"><QuanStone /><Pebble x={-4} y={3.4} tint={1} /><Pebble x={3.9} y={3.6} tint={3} /></svg></span>
  if (id === 'flip') return <span className="sport-icon fl-icon"><DayFace /><NightFace /></span>
  if (id === 'land') return <span className="sport-icon la-icon"><Islet /></span>
  if (id === 'uno') return <span className="sport-icon un-icon"><UnoCard c={12} /><UnoCard c={39 + 7} /></span>
  if (id === 'crab') return <span className="sport-icon cr-icon"><Print p={4} /></span>
  if (id === 'wolf') return <span className="sport-icon wo-icon"><RoleSign role={1} /></span>
  if (id === 'ships') return <span className="sport-icon sh-icon"><ShipMark /></span>
  if (id === 'caro') return <span className="sport-icon ca-icon"><svg viewBox="0 0 20 20" aria-hidden="true"><g transform="translate(5 5)"><Pen side="w" /></g><g transform="translate(15 15)"><Pen side="b" /></g></svg></span>
  return <span className="sport-icon"><svg viewBox="-6 -6.4 12 12" aria-hidden="true"><Runner color="w" /></svg></span>
}
const ABOUT: Record<Game['id'], string> = { chess: 'Thế cờ, đấu máy, phân tích', xiangqi: 'Thế cờ, đấu máy, phân tích', walls: 'Đi quân, đặt tường, học trong 1 phút', caro: 'Năm quân liền nhau là thắng', quan: 'Rải dân, ăn quan, trò chơi dân gian', flip: 'Kẹp quân để lật, ai nhiều quân hơn thắng', land: 'Dựng làng, đổi tài nguyên, 2 đến 4 người', crab: 'Đặt hình, mở bát, 1 đến 8 người', uno: 'Hợp màu hợp số, hết bài thì thắng, 2 đến 8 người', wolf: 'Đêm cắn người, ngày treo sói, 4 đến 12 người', ships: 'Giấu tàu, đoán ô, ai chìm hết thì thua', horses: 'Gieo xúc xắc, đá ngựa, 2 đến 4 người', binh: 'Xếp 13 lá thành ba chi, ăn từng chi', poker: 'Bàn cho 2 đến 8 người bạn' }

/** The list of games in the header. */
export function SportMenu({ onChoose }: { onChoose: (s: Game) => void }) {
  const now = useGame()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus() } }
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key) }
  }, [open])
  return (
    <div className="sports" ref={box} onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <button className="sport-now" aria-expanded={open} aria-controls="sport-list" aria-label={`Đổi môn, đang chơi ${now.name}`} onClick={() => setOpen(!open)}>
        <SportIcon id={now.id} />{now.name}<svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
      </button>
      {open && (
        <ul id="sport-list">
          {GAMES.map((s) => (
            <li key={s.id}><button aria-current={s.id === now.id || undefined} onClick={() => { setOpen(false); onChoose(s) }}><SportIcon id={s.id} /><span><strong>{s.name}</strong><small>{ABOUT[s.id]}</small></span></button></li>
          ))}
        </ul>
      )}
    </div>
  )
}
