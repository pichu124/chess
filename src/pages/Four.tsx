import { useEffect, useMemo, useState } from 'react'
import { Buddy } from '../components/Buddy'
import { Choice, ConfirmButton } from '../components/bits'
import { FourMoves, FourTable, SEAT_NAMES, Sides, TableSize } from '../components/FourTable'
import { play } from '../lib/sound'
import { useNav } from '../lib/sport'
import { wallsStore } from '../lib/store'
import { type FourOutcome, SEATS, type Seat, partner, replayFour, wonBy } from '../lib/walls4'
import { FOUR_LEVELS } from '../lib/walls4Bot'
import { askFour } from '../lib/walls4Engine'

interface Config { level: number; me: Seat; turnMs: number; teams?: boolean }
interface Game extends Config { id: string; first: Seat; moves: string[] }

export const TURN_TIMES = [{ value: 30, label: '30 giây' }, { value: 60, label: '1 phút' }, { value: 120, label: '2 phút' }]
export const anySeat = () => Math.floor(Math.random() * 4) as Seat
export const fourTitle = (o: FourOutcome, me: Seat | null, names: string[], teams = false) => (o.winner === null ? 'Ván hòa'
  : wonBy(o.winner, me, teams) ? (teams ? 'Đội bạn thắng!' : 'Bạn thắng!') : teams ? `${names[o.winner]} và ${names[partner(o.winner)]} thắng` : `${names[o.winner]} thắng`)
export const fourReason = (o: FourOutcome) => ({ goal: 'Về đích trước.', last: 'Những người khác đã rời ván.', threefold: 'Cùng một thế lặp lại ba lần.' })[o.reason]

const KEY = 'o-co:walls:four'
function load(): Game | null {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Game | null
    return g && SEATS.includes(g.me) && FOUR_LEVELS.some((l) => l.value === g.level) && !replayFour(g.moves, g.first).isGameOver() ? g : null
  } catch { return null }
}
const save = (g: Game | null) => { try { if (g) localStorage.setItem(KEY, JSON.stringify(g)); else localStorage.removeItem(KEY) } catch { /* resuming is a convenience */ } }
const begin = (c: Config): Game => ({ ...c, id: `${Date.now()}`, first: anySeat(), moves: [] })

/** One person against three machines. */
export function FourBot() {
  const [game, setGame] = useState<Game | null>(load)
  useEffect(() => {
    const o = game && replayFour(game.moves, game.first).outcome()
    if (game && o) wallsStore.recordFour({ ...o, id: game.id, at: new Date().toISOString(), kind: 'bot', moves: game.moves, first: game.first, me: game.me, names: SEATS.map((s) => (s === game.me ? 'Bạn' : `Máy ${SEAT_NAMES[s]}`)), teams: !!game.teams })
  }, [game])
  useEffect(() => { save(game && replayFour(game.moves, game.first).isGameOver() ? null : game) }, [game])
  if (!game) return <Setup onStart={(c) => setGame(begin(c))} />
  return <Playing key={game.id} game={game} setGame={setGame} />
}

function Setup({ onStart }: { onStart: (c: Config) => void }) {
  const [level, setLevel] = useState(1)
  const [me, setMe] = useState<Seat | -1>(-1)
  const [time, setTime] = useState(0)
  const [teams, setTeams] = useState(false)
  return (
    <div className="page narrow setup">
      <h1>{teams ? 'Cùng một máy đấu hai máy' : 'Đấu với ba máy'}</h1>
      <TableSize four page="dau-may" />
      <p>Bốn quân, bốn phía. Ai chạm mép đối diện trước thì thắng. Mỗi người có 5 bức tường.</p>
      <Sides value={teams} onChange={setTeams} />
      <Choice label="Sức của máy" value={level} onChange={setLevel} options={FOUR_LEVELS} />
      <Choice label="Bạn cầm quân" value={me} onChange={setMe} options={[...SEATS.map((s) => ({ value: s as Seat | -1, label: SEAT_NAMES[s] as string })), { value: -1, label: 'Ngẫu nhiên' }]} />
      <Choice label="Thời gian mỗi lượt" value={time} onChange={setTime} options={[{ value: 0, label: 'Không giới hạn' }, ...TURN_TIMES]} />
      <button className="btn primary big" onClick={() => onStart({ level, me: me < 0 ? anySeat() : me as Seat, turnMs: time * 1000, teams })}>Bắt đầu ván</button>
    </div>
  )
}

function Playing({ game, setGame }: { game: Game; setGame: (g: Game | null) => void }) {
  const { moves, first, me, level, turnMs, teams = false } = game
  const { href } = useNav()
  const [view, setView] = useState<number | null>(null)
  /** Turns in a row the person let run out; after two the game waits for them. */
  const [idle, setIdle] = useState(0)
  const pos = useMemo(() => replayFour(moves, first), [moves, first])
  const o = pos.outcome(), myTurn = !o && pos.turn() === me, paused = idle >= 2
  const ply = view ?? moves.length, live = ply === moves.length
  const shown = useMemo(() => (live ? pos : replayFour(moves.slice(0, ply), first)), [pos, live, ply])
  const names = SEATS.map((s) => (s === me ? 'Bạn' : SEAT_NAMES[s] as string))
  const since = useMemo(() => Date.now(), [moves, paused])

  const apply = (m: string) => {
    const next = [...moves, m]
    play(replayFour(next, first).isGameOver() ? 'end' : 'move')
    setView(null); setGame({ ...game, moves: next })
  }
  useEffect(() => {
    if (o || myTurn || paused) return
    let alive = true
    const wait = new Promise((r) => setTimeout(r, 650 + Math.random() * 450))
    void Promise.all([askFour(moves, first, level, teams), wait]).then(([m]) => { if (alive) apply(m) })
    return () => { alive = false }
  }, [moves, paused])
  useEffect(() => {
    if (!myTurn || paused) return
    // Someone boxed in with nothing to play is passed over without having to do anything.
    const stuck = pos.moves()[0] === 'pass'
    if (!stuck && !turnMs) return
    const t = setTimeout(() => { if (!stuck) setIdle(idle + 1); apply(pos.amble()) }, stuck ? 1500 : turnMs)
    return () => clearTimeout(t)
  }, [moves, paused])
  const undo = () => {
    for (let n = moves.length - 1; n >= 0; n--) if (replayFour(moves.slice(0, n), first).turn() === me) { setView(null); setIdle(0); return setGame({ ...game, moves: moves.slice(0, n) }) }
  }
  const canUndo = useMemo(() => moves.some((_, n) => replayFour(moves.slice(0, n), first).turn() === me), [moves])

  return (
    <div className="play">
      <FourTable pos={shown} bottom={me} me={me} teams={teams} names={names} movable={live && !paused} lastMove={moves[ply - 1]} onMove={(m) => { setIdle(0); apply(m) }}
        clock={turnMs && !paused && live && myTurn ? { ms: turnMs, since } : null} />
      <aside className="play-side">
        {o && (
          <div className="status solved" aria-live="polite">
            <Buddy size={76} mood={wonBy(o.winner, me, teams) ? 'joy' : o.winner === null ? 'happy' : 'oops'} />
            <div>
              <h2>{fourTitle(o, me, names, teams)}</h2>
              <p>{fourReason(o)}</p>
              <div className="row">
                <button className="btn primary" onClick={() => setGame(begin(game))}>Chơi ván nữa</button>
                <button className="btn" onClick={() => setGame(null)}>Đổi mức hoặc quân</button>
                <a className="btn" href={href(`/ho-so/4/${game.id}`)}>Xem lại ván</a>
                <a className="btn" href={href('/ban-be/4')}>Rủ bạn bè</a>
              </div>
            </div>
          </div>
        )}
        {paused && !o && <div className="notice" role="alert"><p>Hai lượt liền bạn chưa kịp đi, nên ván đang tạm dừng.</p><button className="btn primary" onClick={() => setIdle(0)}>Chơi tiếp</button></div>}
        <FourMoves pos={pos} ply={ply} onSelect={(p) => setView(p === moves.length ? null : p)} />
        {!live && <button className="btn" onClick={() => setView(null)}>Về thế hiện tại</button>}
        {!o && (
          <div className="row">
            <button className="btn" disabled={!canUndo} onClick={undo}>Đi lại</button>
            <ConfirmButton confirm="Chắc chắn bỏ ván?" onConfirm={() => setGame(null)}>Bỏ ván</ConfirmButton>
          </div>
        )}
      </aside>
    </div>
  )
}
