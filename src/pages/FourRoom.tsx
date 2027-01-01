import { useEffect, useMemo, useRef, useState } from 'react'
import { Buddy } from '../components/Buddy'
import { Asked, useDoor } from '../components/Door'
import { Closing, type Field, Gone, HostPanel, LeaveRoom, Opening } from '../components/Host'
import { Choice } from '../components/bits'
import { opened, useHere, useWayBack } from '../lib/host'
import { Face, FourMoves, FourTable, SEAT_NAMES, Sides, TableSize } from '../components/FourTable'
import { Talk, useTalk } from '../components/Talk'
import { Voice } from '../components/Voice'
import { voice } from '../lib/voice'
import { onlineReady, sayIn } from '../lib/online'
import { type FourRoom, RoomError, createFour, fourAgain, fourState, joinFour, leaveFour, moveFour, rebase, sitFour, startFour } from '../lib/online4'
import { WALLS_PATH, replaceWith } from '../lib/route'
import { play } from '../lib/sound'
import { useNav, useSport } from '../lib/sport'
import { store as settings, wallsStore } from '../lib/store'
import { useSync } from '../lib/useSync'
import { type FourOutcome, SEATS, type Seat, legalFour, replayFour, wonBy } from '../lib/walls4'
import { FOUR_LEVELS } from '../lib/walls4Bot'
import { askFour } from '../lib/walls4Engine'
import { TURN_TIMES, fourReason, fourTitle } from './Four'
import { FriendsPage, Invite, NameField, Share, message } from './Online'

const ROOM: Field[] = [
  { key: 'teams', label: 'Kiểu chơi', options: [{ value: 0, label: 'Ai chơi nấy' }, { value: 1, label: '2 đấu 2' }] },
  { key: 'turn', label: 'Thời gian mỗi lượt', options: TURN_TIMES }, { key: 'level', label: 'Sức của máy ngồi ghế trống', options: FOUR_LEVELS },
]
export function FourFriends() {
  const { go } = useNav()
  const [time, setTime] = useState(60)
  const [level, setLevel] = useState(2)
  const [teams, setTeams] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const create = async () => {
    setBusy(true); setError('')
    try { go(`/phong/${await opened(createFour(settings.get().name.trim(), time, level, teams))}`) } catch (e) { setError(message(e)); setBusy(false) }
  }
  return (
    <FriendsPage>
      <h1>Chơi 4 người với bạn bè</h1>
      <TableSize four page="ban-be" />
      <p>Gửi một link cho cả nhóm, không cần tài khoản. Ai mở link cũng xem được, bạn duyệt ai vào chơi. Ghế còn trống thì máy ngồi.</p>
      <NameField />
      <Sides value={teams} onChange={setTeams} />
      <Choice label="Thời gian mỗi lượt" value={time} onChange={setTime} options={TURN_TIMES} />
      <Choice label="Sức của máy ngồi ghế trống" value={level} onChange={setLevel} options={FOUR_LEVELS} />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <button className="btn primary big" disabled={busy} onClick={() => void create()}>{busy ? 'Đang tạo phòng…' : 'Tạo phòng'}</button>
    </FriendsPage>
  )
}

export function FourRoomPage({ id }: { id: string }) {
  const sport = useSport()
  useEffect(() => { if (sport.id !== 'walls') replaceWith(`${WALLS_PATH}/phong/${id}`) }, [sport, id])
  if (sport.id !== 'walls') return null
  return onlineReady ? <RoomView key={id} id={id} /> : <FourFriends />
}

/** One room, our move on its way to it, and what the app plays for machines and for people out of time. */
function useFour(id: string) {
  const { room, latest, fatal, offline, accept, fail } = useSync(id, fourState)
  const [pending, setPending] = useState<{ ply: number; move: string } | null>(null)
  const s = room?.s
  useEffect(() => {
    if (s) setPending((p) => (p && (s.status === 'over' || s.seat === null || s.gone[s.seat]) ? null : p && rebase(p, s.moves, s.first, s.seat!)))
  }, [room])
  useEffect(() => {
    if (!pending) return
    let stopped = false
    void (async () => {
      while (!stopped && latest.current) {
        const { moves, first } = latest.current
        try { accept(await moveFour(id, moves.slice(0, pending.ply), first, pending.move)); return }
        catch (e) {
          // Only the network is worth trying again; a move the rules refuse never gets better.
          if (!(e instanceof RoomError)) return setPending(null)
          fail(e)
          if (!e.retry) return
          await new Promise((r) => setTimeout(r, 1500))
        }
      }
    })()
    return () => { stopped = true }
  }, [pending, id, accept, fail])

  // Someone has to bring the moves of machines, and the step for a person whose time is up. The server
  // takes the first and checks the time, so everybody may try; they take turns to spare it the trouble.
  useEffect(() => {
    if (!s || s.status !== 'playing' || s.seat === null || s.gone[s.seat] || pending) return
    const moves = legalFour(s.moves, s.first)
    if (moves.length < s.moves.length) return
    const passed = s.elapsedMs + Date.now() - room.at, person = s.people[s.side]!
    const queue = SEATS.filter((x) => s.people[x] && !s.gone[x]).indexOf(s.seat)
    let alive = true
    const due = person ? s.turnMs + (s.side === s.seat ? 50 : 900 + queue * 700) : 700 + queue * 3000
    const t = setTimeout(async () => {
      const move = person ? replayFour(moves, s.first).amble() : await askFour(moves, s.first, s.level, s.teams)
      if (alive) await moveFour(id, moves, s.first, move, person).then(accept, fail)
    }, Math.max(passed > due ? 400 : 0, due - passed))
    return () => { alive = false; clearTimeout(t) }
  }, [room, pending])
  return { room, fatal, offline, pending, setPending, accept }
}

function RoomView({ id }: { id: string }) {
  const { go, href } = useNav()
  const { room, fatal, offline, pending, setPending, accept } = useFour(id)
  const [view, setView] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const s = room?.s, first = s?.first ?? 0, teams = !!s?.teams
  const says = useTalk(s?.says, s && s.seat !== null ? String(s.seat) : null)
  const key = s?.moves.join(' ') ?? ''
  const received = useMemo(() => legalFour(key ? key.split(' ') : [], first), [key, first])
  const moves = useMemo(() => (pending && pending.ply === received.length ? [...received, pending.move] : received), [received, pending])
  const pos = useMemo(() => { try { return replayFour(moves, first) } catch { return replayFour(received, first) } }, [moves, first])
  const over = s?.status === 'over', me = s?.seat ?? null, out = me !== null && !!s?.gone[me]
  const myTurn = !!s && s.status === 'playing' && me !== null && !out && !pending && pos.turn() === me && received.length === s.moves.length
  const stuck = myTurn && pos.moves()[0] === 'pass'
  // Someone boxed in with nothing to play is passed over without having to do anything.
  useEffect(() => {
    if (!stuck) return
    const t = setTimeout(() => setPending({ ply: moves.length, move: 'pass' }), 1500)
    return () => clearTimeout(t)
  }, [stuck, key])

  const count = useRef<number | null>(null)
  useEffect(() => {
    if (!s) return
    if (count.current !== null && moves.length > count.current && !over) play('move')
    count.current = moves.length
  }, [moves.length, !!s])
  useEffect(() => {
    if (!s || !over || me === null || out || s.reason === null || s.reason === 'empty') return
    wallsStore.recordFour({ id: s.id, at: new Date().toISOString(), kind: 'friend', moves: received, first, me, names: SEATS.map((x) => (s.people[x] ? s.names[x] || SEAT_NAMES[x] : `Máy ${SEAT_NAMES[x]}`)), teams, winner: s.winner, reason: s.reason })
  }, [over])
  const watched = useRef(false)
  useEffect(() => { if (s?.status === 'playing') watched.current = true; if (over && watched.current) play('end') }, [s?.status])
  // Remember an unfinished game so the Friends page can lead back to it.
  const mine = me !== null && !over && !out
  useWayBack(`${WALLS_PATH}/phong/${id}`, mine && !fatal, !!s || !!fatal)
  useHere(id, s?.hosting && !fatal && !over)

  const door = useDoor({ s, seated: me !== null, open: s?.status === 'waiting' && s.people.some((p) => !p), host: s && s.host !== me && s.people[s.host] ? s.names[s.host] || SEAT_NAMES[s.host] : undefined, accept, join: () => joinFour(id, settings.get().name.trim()) })

  if (fatal) return <Gone why={fatal} back="/ban-be/4" />
  if (!s) return <Opening offline={offline} />

  const called = (x: Seat) => (s.people[x] ? s.names[x] || SEAT_NAMES[x] : `Máy ${SEAT_NAMES[x]}`)
  /** Runs one request at a time and says what went wrong. */
  const attempt = async (work: () => Promise<void>) => {
    setBusy(true); setError('')
    try { await work() } catch (e) { setError(message(e)) }
    setBusy(false)
  }

  const others = SEATS.filter((x) => s.people[x] && !s.gone[x] && x !== me).map((x) => ({ seat: x, name: called(x) }))
  if (s.status === 'waiting') {
    const move = (x: Seat) => void attempt(async () => accept(await sitFour(id, x)))
    const here = s.people.filter(Boolean).length, host = me === s.host, vacant = SEATS.filter((x) => !s.people[x])
    const enter = () => void attempt(async () => accept(await door.enter(null)))
    return (
      <div className="page narrow setup">
        <h1>{me === null ? `${called(s.host)} mời bạn chơi 4 người` : host ? 'Gửi link này cho cả nhóm' : 'Bạn đã vào phòng'}</h1>
        {s.voice && me !== null && <Voice s={s} accept={accept} topic={s.voice!} name={called(me)} />}
        {teams && <p>2 đấu 2: hai ghế cạnh nhau dưới đây là một đội. {me !== null && here > 1 ? 'Đổi chỗ để chọn đồng đội.' : ''}</p>}
        <ul className={`chairs${teams ? ' teams' : ''}`} aria-label="Bốn ghế">{(teams ? [0, 2, 1, 3] as Seat[] : SEATS).map((x) => (
          <li key={x} className={s.people[x] ? 'filled' : ''} data-chair={x}><Face seat={x} />{!s.people[x] && door.queue[vacant.indexOf(x)] ? <Asked name={door.queue[vacant.indexOf(x)]!} /> : <><strong>{s.people[x] ? s.names[x] || SEAT_NAMES[x] : 'Còn trống'}</strong><small>{x === me ? 'bạn' : x === s.host ? 'chủ phòng' : s.people[x] ? 'đã vào' : 'máy ngồi thay'}</small></>}
            {teams && me !== null && x !== me && (!s.people[x] || host) && <button className="btn" disabled={busy} onClick={() => move(x)}>{s.people[x] ? 'Đổi chỗ' : 'Ngồi đây'}</button>}</li>
        ))}</ul>
        <p>{s.turnMs >= 60_000 ? `${s.turnMs / 60_000} phút` : `${s.turnMs / 1000} giây`} mỗi lượt. Hết giờ thì app đi hộ một bước, hai lượt liền thì {teams ? 'máy chơi thay' : 'rời ván'}.</p>
        {me === null ? here < 4 ? <>
          <NameField />
          {!door.asking && <button className="btn primary big" disabled={busy} onClick={enter}>{busy ? 'Đang vào…' : 'Vào chơi'}</button>}
          <p className="quiet">Chỉ muốn xem thì cứ ở đây, ván bắt đầu là hiện ra.</p>
        </> : <p className="notice">Phòng này đã đủ bốn người. Ván bắt đầu là hiện ra ở đây cho bạn xem.</p> : <>
          {here < 4 && <Invite s={s} quiet={host && here > 1} path={`${WALLS_PATH}/phong/${id}`} text="Vào chơi Vượt Tường 4 người với mình nhé" />}
          {host ? <button className={here > 1 ? 'btn primary big' : 'btn'} disabled={busy} onClick={() => void attempt(async () => accept(await startFour(id)))}>{here === 4 ? 'Bắt đầu ván' : `Bắt đầu luôn với ${4 - here} máy`}</button>
            : <p className="notice" role="status">Đang chờ {called(s.host)} bấm bắt đầu.</p>}
          <p className="quiet">Mã phòng: <strong>{id}</strong>. Giữ trang này mở để chờ.</p>
          <Closing ms={s.closesMs} since={room.at} />
          <HostPanel s={s} seated others={others} playing={false} accept={accept} fields={ROOM} value={{ teams: teams ? 1 : 0, turn: s.turnMs / 1000, level: s.level }} pack={(v) => ({ ...v, teams: !!v.teams })} />
          <LeaveRoom s={s} seated others={others} back="/ban-be/4" busy={busy} leave={async () => { await leaveFour(id); settings.update(() => ({ room: '' })); go('/ban-be/4') }} />
        </>}
        {door.bar}
        {error && <p className="notice bad" role="alert">{error}</p>}
        {offline && <p className="notice bad">Mất kết nối. Đang thử lại.</p>}
      </div>
    )
  }

  const names = SEATS.map((x) => (x === me ? 'Bạn' : s.people[x] ? called(x) : 'Máy')), won = wonBy(s.winner, me, teams)
  const ply = view ?? moves.length, live = ply === moves.length
  const broken = received.length < s.moves.length
  const result = over && s.reason !== 'empty' && s.reason ? { winner: s.winner, reason: s.reason } as FourOutcome : null
  const again = () => void attempt(async () => { const next = await fourAgain(id); voice.next(next.voice ?? ''); go(`/phong/${next.id}`) })
  return (
    <div className="play">
      <FourTable pos={live ? pos : replayFour(moves.slice(0, ply), first)} over={over} bottom={me ?? 0} me={me} teams={teams} says={says} names={names} movable={myTurn && !stuck && live} lastMove={moves[ply - 1]}
        clock={!over && live && s.people[s.side] ? { ms: s.turnMs - s.elapsedMs, since: room.at } : null} onMove={(m) => { setView(null); setPending({ ply: moves.length, move: m }) }} />
      {door.bar}
      <aside className="play-side">
        {offline && <p className="notice bad" role="status">Mất kết nối. Đang nối lại, ván cờ vẫn được giữ.</p>}
        {broken && <div className="notice bad"><p>Có một nước đi không hợp lệ nên ván này không tiếp tục được.</p><a className="btn" href={href('/ban-be/4')}>Tạo phòng mới</a></div>}
        {over && (
          <div className="status solved" aria-live="polite">
            <Buddy size={76} mood={won ? 'joy' : me !== null && result?.winner != null ? 'oops' : 'happy'} />
            <div>
              <h2>{result ? fourTitle(result, me, SEATS.map(called), teams) : 'Ván đã dừng'}</h2>
              <p>{result ? fourReason(result) : 'Không còn người chơi nào trong ván.'}</p>
              {me !== null && <>
                {s.nextId && <p>Có người đã mở ván mới.</p>}
                <div className="row"><button className="btn primary" disabled={busy} onClick={again}>{s.nextId ? 'Vào ván mới' : 'Chơi ván nữa'}</button>
                  {!out && result && <a className="btn" href={href(`/ho-so/4/${s.id}`)}>Xem lại ván</a>}</div>
              </>}
              {me === null && s.nextId && <a className="btn primary" href={href(`/phong/${s.nextId}`)}>Xem ván tiếp theo</a>}
              {error && <><p role="alert">{error}</p><a className="btn" href={href('/ban-be/4')}>Tạo phòng mới</a></>}
            </div>
          </div>
        )}
        {!over && me === null && <p className="notice">Bạn đang xem ván này.</p>}
        {!over && out && <p className="notice">Bạn đã rời ván. Những người khác vẫn đang chơi.</p>}
        {myTurn && s.lapses[me!]! > 0 && <p className="notice" role="alert">Lượt trước bạn hết giờ nên app đã đi hộ. Hết giờ lần nữa là {teams ? 'máy chơi thay bạn' : 'rời ván'}.</p>}
        {s.voice && me !== null && !out && <Voice s={s} accept={accept} topic={s.voice!} name={s.names[me] ?? ''} heir={s.nextVoice} />}
        {me !== null && !out && <Talk onSay={(c) => sayIn<FourRoom>(id, c).then(accept)} />}
        <FourMoves pos={pos} ply={ply} onSelect={(p) => setView(p === moves.length ? null : p)} />
        {!live && <button className="btn" onClick={() => setView(null)}>Về thế hiện tại</button>}
        {!over && me !== null && !out && <HostPanel s={s} seated others={others} playing accept={accept} />}
        {!over && me !== null && !out && <div className="row"><LeaveRoom s={s} seated others={others} label="Rời ván" back="/ban-be/4" leave={async () => accept(await leaveFour(id))} /></div>}
        {!over && me !== null && !out && <Share s={s} path={`${WALLS_PATH}/phong/${id}`} text="Vào xem ván Vượt Tường 4 người của mình" />}
      </aside>
    </div>
  )
}
