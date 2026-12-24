import { useEffect, useMemo, useState } from 'react'
import { Buddy } from '../components/Buddy'
import { FourMoves, FourTable, SEAT_NAMES } from '../components/FourTable'
import { useNav } from '../lib/sport'
import { type FourRecord, useStoreOf, wallsStore } from '../lib/store'
import { SEATS, legalFour, replayFour } from '../lib/walls4'
import { fourReason, fourTitle } from './Four'

/** A finished game for four, one move at a time. */
export function FourReplay({ id }: { id: string }) {
  const { href } = useNav()
  const game = useStoreOf(wallsStore, (s) => s.fours).find((g) => g.id === id)
  if (!game) return <div className="page narrow"><Buddy size={120} mood="oops" /><h1>Không tìm thấy ván này</h1><p>Ván chỉ được lưu trên máy đã chơi, và chỉ giữ 60 ván gần nhất.</p><a className="btn primary" href={href('/ho-so')}>Về Hồ sơ</a></div>
  return <Replay key={id} game={game} />
}

function Replay({ game }: { game: FourRecord }) {
  const { href } = useNav()
  const moves = useMemo(() => legalFour(game.moves, game.first), [game])
  const [ply, setPly] = useState(0)
  const [running, setRunning] = useState(false)
  const all = useMemo(() => replayFour(moves, game.first), [moves])
  const shown = useMemo(() => replayFour(moves.slice(0, ply), game.first), [moves, ply])
  const step = (to: number) => { setRunning(false); setPly(Math.max(0, Math.min(moves.length, to))) }
  useEffect(() => {
    if (!running) return
    if (ply >= moves.length) return setRunning(false)
    const t = setTimeout(() => setPly(ply + 1), 900)
    return () => clearTimeout(t)
  }, [running, ply])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
      step(ply + (e.key === 'ArrowLeft' ? -1 : 1)); e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const names = SEATS.map((s) => (s === game.me ? 'Bạn' : game.names[s] || SEAT_NAMES[s]))
  return (
    <div className="play">
      <div className="four-replay">
        <FourTable pos={shown} bottom={game.me} me={game.me} teams={game.teams} names={names} movable={false} lastMove={moves[ply - 1]} />
        <div className="row steps">
          <button className="btn" onClick={() => step(0)} disabled={!ply} aria-label="Về đầu ván">⏮</button>
          <button className="btn" onClick={() => step(ply - 1)} disabled={!ply} aria-label="Lùi một nước">◀</button>
          <button className="btn" onClick={() => { if (ply >= moves.length) setPly(0); setRunning(!running) }}>{running ? 'Dừng' : 'Tự chạy'}</button>
          <button className="btn" onClick={() => step(ply + 1)} disabled={ply >= moves.length} aria-label="Tiến một nước">▶</button>
          <button className="btn" onClick={() => step(moves.length)} disabled={ply >= moves.length} aria-label="Về cuối ván">⏭</button>
        </div>
      </div>
      <aside className="play-side">
        <div className="side-head">
          <h1>{fourTitle(game, game.me, names, game.teams)}</h1>
          <p>{fourReason(game)} {game.teams ? 'Ván 2 đấu 2' : 'Ván 4 người'} ngày {new Date(game.at).toLocaleDateString('vi-VN')}.</p>
        </div>
        <FourMoves pos={all} ply={ply} onSelect={step} />
        <div className="row"><a className="btn" href={href('/ho-so')}>Về Hồ sơ</a><a className="btn" href={href('/dau-may/4')}>Chơi ván mới</a></div>
      </aside>
    </div>
  )
}
