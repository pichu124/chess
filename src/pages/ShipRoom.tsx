import { useEffect, useRef, useState } from 'react'
import { Clock } from '../components/BinhMat'
import { Buddy } from '../components/Buddy'
import { Asked, useDoor } from '../components/Door'
import { Closing, type Field, Fields, Gone, HostPanel, LeaveRoom, Opening, type Values } from '../components/Host'
import { seen } from '../components/Sea'
import { Bubble, Talk, useTalk } from '../components/Talk'
import { Voice } from '../components/Voice'
import { ConfirmButton } from '../components/bits'
import { opened, useHere, useWayBack } from '../lib/host'
import { onlineReady, sayIn } from '../lib/online'
import { type ShipRoom, againShips, createShips, joinShips, leaveShips, placeShips, shipState, shootShips, startShips, tickShips } from '../lib/onlineShips'
import { SHIP_PATH, replaceWith } from '../lib/route'
import { play } from '../lib/sound'
import { useGame, useNav } from '../lib/sport'
import { type Fleet, isFleet, randomFleet, seaName } from '../lib/ships'
import { store as settings, shipStore } from '../lib/store'
import { useSync } from '../lib/useSync'
import { FriendsPage, Invite, NameField, Share, message } from './Online'
import { Placing, Seas, ShipRules, tell } from './Ships'

const ROOM: Field[] = [
  { key: 'turn', label: 'Thời gian mỗi phát bắn', options: [{ value: 15, label: '15 giây' }, { value: 30, label: '30 giây' }, { value: 60, label: '1 phút' }] },
  { key: 'again', label: 'Bắn trúng thì', options: [{ value: 0, label: 'Đổi lượt' }, { value: 1, label: 'Bắn tiếp' }] },
]
export function ShipFriends() {
  const { go } = useNav()
  const [set, setSet] = useState<Values>({ turn: 30, again: 0 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const create = async () => {
    setBusy(true); setError('')
    try { go(`/phong/${await opened(createShips(settings.get().name.trim(), +set.turn!, !!set.again))}`) } catch (e) { setError(message(e)); setBusy(false) }
  }
  return (
    <FriendsPage>
      <h1>Bắn tàu với bạn bè</h1>
      <p>Cho 2 người, không cần tài khoản. Máy chủ giữ vị trí tàu nên không ai xem trộm được. Bạn là chủ phòng: bạn duyệt ai vào chơi, bấm bắt đầu và chỉnh cài đặt.</p>
      <NameField />
      <Fields of={ROOM} value={set} onChange={setSet} />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <button className="btn primary big" disabled={busy} onClick={() => void create()}>{busy ? 'Đang mở phòng…' : 'Mở phòng'}</button>
    </FriendsPage>
  )
}

export function ShipRoomPage({ id }: { id: string }) {
  const right = useGame().id === 'ships'
  useEffect(() => { if (!right) replaceWith(`${SHIP_PATH}/phong/${id}`) }, [right, id])
  if (!right) return null
  return onlineReady ? <RoomView key={id} id={id} /> : <ShipFriends />
}

function RoomView({ id }: { id: string }) {
  const { room, fatal, offline, accept, fail } = useSync(id, shipState)
  const s = room?.s, mine = s?.seat != null
  useWayBack(`${SHIP_PATH}/phong/${id}`, (mine || !!s?.hosting) && !fatal, !!s || !!fatal)
  useHere(id, s?.hosting && !fatal)
  if (fatal) return <Gone why={fatal} />
  if (!s) return <Opening offline={offline} />
  return <Room s={s} at={room!.at} offline={offline} accept={accept} fail={fail} />
}

function Room({ s, at, offline, accept, fail }: { s: ShipRoom; at: number; offline: boolean; accept: (s: ShipRoom) => void; fail: (e: unknown) => void }) {
  const { id, seat: me, status, round } = s, side = me ?? 0, them = side === 0 ? 1 : 0
  const nameOf = (i: 0 | 1) => s.names[i] || `Người ${i + 1}`, foeName = nameOf(them)
  const says = useTalk(s.says, me === null ? null : String(me))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<{ round: number; fleet: Fleet }>(() => ({ round, fleet: randomFleet() }))
  const [fired, setFired] = useState<{ n: number; cell: number } | null>(null)
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const laying = status === 'waiting' || status === 'placing', playing = status === 'playing', over = status === 'over', out = me !== null && s.placed[me]
  // What the server holds is shown once it is in; until then the ships are only in this browser.
  const held = me !== null && isFleet(s.seas[me].ships) ? (s.seas[me].ships as Fleet) : null
  const fleet = out && held ? held : draft.round === round ? draft.fleet : null
  useEffect(() => { if (draft.round !== round) setDraft({ round, fleet: randomFleet() }) }, [round])

  // The next shot, and the result, wait until the last one has been seen.
  const mark = `${round}:${s.count}`, [calm, setCalm] = useState(mark), quiet = calm === mark || !s.count
  useEffect(() => { if (calm === mark) return; const t = setTimeout(() => setCalm(mark), seen() * .7); return () => clearTimeout(t) }, [mark, calm])
  const ended = over && quiet, mineNow = playing && s.turn === me && me !== null
  const aimed = fired && fired.n === s.count && mineNow ? fired.cell : null

  useEffect(() => {
    if (me === null || (status !== 'placing' && !playing)) return
    // The server has no clock of its own: whoever sits here says that a time is up, the one who waits first.
    const wait = playing && s.turn === me ? 700 : 0, due = Math.max(300, s.turnMs + 1700 - s.elapsedMs - (Date.now() - at) + wait)
    const t = setTimeout(() => void tickShips(id).then(accept, fail), due)
    return () => clearTimeout(t)
  }, [s])

  const attempt = async (work: () => Promise<ShipRoom>) => {
    setBusy(true); setError('')
    try { accept(await work()) } catch (e) { setError(message(e)); setFired(null) }
    if (alive.current) setBusy(false)
  }
  const shoot = (cell: number) => { setFired({ n: s.count, cell }); void attempt(() => shootShips(id, s.count, cell)) }

  useEffect(() => {
    if (!mineNow || !quiet) return
    const title = document.title
    document.title = 'Đến lượt bạn bắn | Bắn tàu | Ô Cờ'
    return () => { document.title = title }
  }, [mineNow, quiet])
  useEffect(() => { if (status === 'playing' || status === 'placing') scrollTo(0, 0) }, [status])
  const done = useRef(ended)
  useEffect(() => { if (ended && !done.current) play(me === null ? 'end' : s.winner === me ? 'good' : 'bad'); done.current = ended }, [ended])
  useEffect(() => {
    if (!over || me === null) return
    const shots = s.seas.flatMap((x, i) => x.shots.map((q) => `${i === me ? '-' : ''}${seaName(q.cell)}`))
    shipStore.recordGame({ id: `${id}-${round}`, at: new Date().toISOString(), kind: 'friend', moves: shots, white: s.names[me], black: s.names[them], me: 'w', result: s.winner === me ? '1-0' : '0-1', reason: s.reason ?? 'sunk', rated: false })
  }, [over, me])

  const path = `${SHIP_PATH}/phong/${id}`, full = s.here[0] && s.here[1], waiting = status === 'waiting', others = ([0, 1] as const).filter((i) => s.here[i] && i !== me).map((i) => ({ seat: i, name: nameOf(i) })), host = others.find((p) => p.seat === s.host)?.name ?? others[0]?.name
  const door = useDoor({ s, seated: me !== null, open: !full, host, accept, join: () => joinShips(id, settings.get().name.trim()) }), enter = () => void attempt(() => door.enter(null))
  const set = { turn_ms: s.shotMs, again: s.again, ...s.setup }
  const clock = <Clock ms={s.turnMs - s.elapsedMs} since={at} />
  const talk = (i: 0 | 1) => says[String(i)] !== undefined && <div className={`ship-bubble s${i === side ? 'me' : 'foe'}`}><strong>{i === me ? 'Bạn' : nameOf(i)}</strong><Bubble code={says[String(i)]} /></div>
  const invite = <Invite s={s} path={path} text="Vào bắn tàu với mình nhé" />
  // The enemy's last shot is told on our side, and ours on theirs.
  const said = s.last !== null && s.count && quiet ? (me === null ? `${nameOf(s.last)}: ${tell(s.seas[s.last === 0 ? 1 : 0], false, '')}` : tell(s.last === me ? s.seas[them] : s.seas[side], s.last !== me, foeName)) : ''
  const why = s.reason === 'timeout' ? (s.winner === me ? `${foeName} hết giờ ba lượt liền.` : me === null ? 'Hết giờ ba lượt liền.' : 'Bạn hết giờ ba lượt liền.') : s.reason === 'resign' ? (s.winner === me || me === null ? `${nameOf(s.winner === 0 ? 1 : 0)} đã đầu hàng.` : 'Bạn đã đầu hàng.') : me === null ? 'Cả đội tàu đã bị bắn chìm.' : s.winner === me ? `Bạn bắn chìm cả đội tàu của ${foeName}.` : `${foeName} bắn chìm hết tàu của bạn.`

  return (
    <div className={`play ships${laying ? ' laying' : ''}`}>
      <div className="play-board">
        {laying && me !== null && fleet && <Placing fleet={fleet} onFleet={(f) => setDraft({ round, fleet: f })} locked={out || busy} title={out ? (full && !waiting ? `Chờ ${foeName} xếp tàu` : full ? 'Sẵn sàng ra khơi' : 'Chờ bạn của bạn vào') : 'Giấu tàu của bạn'}>
          {waiting && door.queue[0] && <Asked name={door.queue[0]} />}
          {waiting && full && (s.hosting ? <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => startShips(id))}>Bắt đầu ván</button> : <p role="status">Đang chờ {host} bấm bắt đầu.</p>)}
          {status === 'placing' && clock}
          {out ? <button className="btn" disabled={busy} onClick={() => { setDraft({ round, fleet }); void attempt(() => placeShips(id, round, null)) }}>Xếp lại</button>
            : <div className="row"><button className="btn" disabled={busy} onClick={() => { play('drop'); setDraft({ round, fleet: randomFleet() }) }}>Xếp ngẫu nhiên</button><button className="btn primary big" disabled={busy} onClick={() => { play('good'); void attempt(() => placeShips(id, round, fleet)) }}>Ra khơi</button></div>}
          {status === 'placing' && !out && s.placed[them] && <p className="quiet" role="status">{foeName} đã sẵn sàng, đang chờ bạn.</p>}
        </Placing>}
        {laying && me === null && <div className="ship-wait"><Buddy size={112} mood={full ? 'think' : 'happy'} />
          {full ? <><h1>{waiting ? 'Ván sắp bắt đầu' : 'Hai bên đang giấu tàu'}</h1><p>Trận đấu sẽ tự hiện ra ở đây.</p></> : <><h1>{host ? `${host} mời bạn chơi bắn tàu` : 'Phòng đang trống'}</h1><p>{s.shotMs / 1000} giây mỗi phát, {s.again ? 'trúng thì được bắn tiếp' : 'mỗi lượt một phát'}.</p><NameField />{!door.asking && <button className="btn primary big" disabled={busy} onClick={enter}>{busy ? 'Đang vào…' : 'Vào chơi'}</button>}<p className="quiet">Chỉ muốn xem thì cứ ở đây, ván bắt đầu là hiện ra.</p></>}
        </div>}
        {!laying && <Seas foe={s.seas[them]} mine={s.seas[side]} foeName={`Biển của ${foeName}`} myName={me === null ? `Biển của ${nameOf(side as 0 | 1)}` : undefined} turn={!playing ? null : s.turn === side ? 'me' : 'foe'} onShoot={mineNow && quiet && aimed === null && !busy ? shoot : undefined} waiting={aimed}>
          {ended ? <><Buddy size={64} mood={me === null ? 'happy' : s.winner === me ? 'joy' : 'oops'} /><h2>{me === null ? `${nameOf(s.winner!)} thắng` : s.winner === me ? 'Bạn thắng!' : 'Bạn thua'}</h2><p>{why}</p>
            {me !== null && (s.ready[me] ? <p role="status">Chờ {foeName} đồng ý chơi tiếp.</p> : <button className="btn primary" disabled={busy} onClick={() => void attempt(() => againShips(id, round))}>{s.here[them] ? s.ready[them] ? `Chơi tiếp với ${foeName}` : 'Ván nữa' : 'Chờ người mới'}</button>)}</>
            : <><p className="ship-said" role="status">{said || (s.count ? '' : 'Hai đội tàu đã sẵn sàng')}</p><p className="ship-turn">{!playing ? '' : mineNow ? 'Lượt bạn: chọn một ô để bắn' : `${nameOf(s.turn!)} đang ngắm…`}</p>{playing && clock}</>}
        </Seas>}
        {talk(0)}{talk(1)}
        {error && <p className="notice bad" role="alert">{error}</p>}
        {door.bar}
        {offline && <p className="notice bad" role="status">Mất kết nối. Đang nối lại, ván của bạn vẫn được giữ.</p>}
      </div>
      <aside className="play-side">
        {me !== null && !full && status !== 'over' && <section><h2>Mời một người bạn</h2><p>Gửi link này. Trong lúc chờ, bạn cứ giấu tàu trước.</p>{invite}<p className="quiet">Mã phòng: <strong>{id}</strong></p><Closing ms={s.closesMs} since={at} /></section>}
        <HostPanel s={s} seated={me !== null} others={others} playing={!waiting} accept={accept} fields={ROOM} value={{ turn: +set.turn_ms / 1000, again: set.again ? 1 : 0 }} pack={(v) => ({ turn: v.turn, again: !!v.again })} />
        {me === null && !laying && <p className="notice">{full ? 'Bạn đang xem ván này. Tàu chưa chìm thì không ai thấy ngoài chủ của nó.' : 'Có một chỗ trống trong phòng này.'}</p>}
        {me === null && over && !full && !door.asking && <><NameField /><button className="btn primary" disabled={busy} onClick={enter}>Vào chơi</button></>}
        {(s.wins[0] > 0 || s.wins[1] > 0) && <section><h2>Tỉ số</h2><ul className="book">{([side, them] as (0 | 1)[]).map((i) => <li key={i}><span>{i === me ? 'Bạn' : nameOf(i)}</span><b>{s.wins[i]}</b></li>)}</ul></section>}
        {s.voice && me !== null && <Voice s={s} accept={accept} topic={s.voice!} name={s.names[me]} />}
        {me !== null && full && <Talk onSay={(c) => sayIn<ShipRoom>(id, c).then(accept)} />}
        <ShipRules again={s.again} />
        {me !== null && <div className="row">{playing ? <ConfirmButton confirm="Chắc chắn đầu hàng?" disabled={busy} onConfirm={() => void attempt(() => leaveShips(id))}>Đầu hàng</ConfirmButton> : <LeaveRoom s={s} seated others={others} busy={busy} leave={async () => accept(await leaveShips(id))} />}</div>}
        {me !== null && (full || over) && <Share s={s} path={path} text="Vào bắn tàu với mình nhé" about="Người xem không thấy tàu nào trước khi nó chìm." />}
      </aside>
    </div>
  )
}
