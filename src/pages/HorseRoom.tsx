import { useCallback, useEffect, useRef, useState } from 'react'
import { Asked, useDoor } from '../components/Door'
import { Closing, type Field, Fields, Gone, HostPanel, LeaveRoom, Opening, type Values } from '../components/Host'
import { HorseBoard, type Plate } from '../components/HorseBoard'
import { Talk, useTalk } from '../components/Talk'
import { Voice } from '../components/Voice'
import { PaceChoice } from '../components/bits'
import { opened, useHere, useWayBack } from '../lib/host'
import { RACE_LEVELS, Race, SIDES, SIDE_NAMES, type Side, replayRace } from '../lib/horses'
import { RoomError, onlineReady, sayIn } from '../lib/online'
import { type HorseRoom, createHorses, horseState, joinHorses, leaveHorses, moveHorse, rollHorses, seatBot, startHorses, tickHorses } from '../lib/onlineHorses'
import { HORSE_PATH, replaceWith } from '../lib/route'
import { play } from '../lib/sound'
import { useGame, useNav } from '../lib/sport'
import { horseStore, store as settings } from '../lib/store'
import { useRace } from '../lib/useRace'
import { useGrip } from '../lib/useGrip'
import { useSync } from '../lib/useSync'
import { Finish, HowTo, LENGTHS, Prompt } from './Horses'
import { FriendsPage, Invite, NameField, Share, message } from './Online'

const ROOM: Field[] = [
  { key: 'horses', label: 'Số ngựa mỗi người', options: LENGTHS },
  { key: 'turn', label: 'Thời gian mỗi lượt', options: [15, 30, 60].map((value) => ({ value, label: `${value} giây` })) },
  { key: 'level', label: 'Tính máy, nếu có', options: RACE_LEVELS },
]
export function HorseFriends() {
  const { go } = useNav()
  const [set, setSet] = useState<Values>({ horses: 2, turn: 30, level: 1 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const create = async () => {
    setBusy(true); setError('')
    try { go(`/phong/${await opened(createHorses(+set.turn!, +set.level!, +set.horses!))}`) } catch (e) { setError(message(e)); setBusy(false) }
  }
  return (
    <FriendsPage>
      <h1>Mở phòng cá ngựa</h1>
      <p>Cho 2 đến 4 người, không cần tài khoản. Vào bàn rồi chọn chuồng, thiếu người thì thêm máy. Bạn là chủ phòng: bạn duyệt ai vào chơi, bấm bắt đầu và chỉnh cài đặt.</p>
      <Fields of={ROOM} value={set} onChange={setSet} />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <button className="btn primary big" disabled={busy} onClick={() => void create()}>{busy ? 'Đang mở phòng…' : 'Mở phòng'}</button>
    </FriendsPage>
  )
}

export function HorseRoomPage({ id }: { id: string }) {
  const right = useGame().id === 'horses'
  useEffect(() => { if (!right) replaceWith(`${HORSE_PATH}/phong/${id}`) }, [right, id])
  if (!right) return null
  return onlineReady ? <RoomView key={id} id={id} /> : <HorseFriends />
}

function RoomView({ id }: { id: string }) {
  const { room, latest, fatal, offline, accept, fail } = useSync(id, horseState)
  const s = room?.s, mine = s?.seat != null
  useWayBack(`${HORSE_PATH}/phong/${id}`, (mine || !!s?.hosting) && !fatal, !!s || !!fatal)
  useHere(id, s?.hosting && !fatal)
  if (fatal) return <Gone why={fatal} />
  if (!s) return <Opening offline={offline} />
  return <Table key={s.game} s={s} at={room!.at} offline={offline} accept={accept} fail={fail} latest={latest} />
}

function Table({ s, at, offline, accept, fail, latest }: { s: HorseRoom; at: number; offline: boolean; accept: (s: HorseRoom) => void; fail: (e: unknown) => void; latest: { current: HorseRoom | null } }) {
  const { id, seat: me } = s, rules = { plays: s.plays, horses: s.horses, first: s.first }
  const show = useRace(s.turns, rules, s.die, (x) => x === me), [grips, grip] = useGrip()
  const says = useTalk(s.says, me === null ? null : String(me))
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [wanted, setWanted] = useState<Side | null>(null)
  const sitting = useRef<HTMLDivElement>(null), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const playing = s.status === 'playing', ended = s.status === 'over', over = ended && show.idle
  const held = s.seats[s.side], myTurn = playing && me === s.side && show.idle && show.side === me

  // Counted from when the board came to rest, so that news arriving meanwhile does not start the wait again.
  const rest = useRef(0)
  useEffect(() => { rest.current = Date.now() }, [show.idle, s.step])
  // The server has no clock of its own: whoever sits here says that a machine is to move or a time is up, one after another.
  useEffect(() => {
    if (!playing || me === null || !show.idle || sending) return
    const queue = SIDES.filter((x) => s.seats[x] && !s.seats[x]!.bot && !s.seats[x]!.away).indexOf(me), wait = queue < 0 ? 3 : queue
    const passed = s.elapsedMs + Date.now() - at, machine = !held || held.bot || held.away
    const due = machine ? Math.max(0, 380 + wait * 1500 - (Date.now() - rest.current), 550 - passed) : Math.max(400, s.turnMs - passed + (me === s.side ? 80 : 900 + wait * 700))
    const t = setTimeout(() => void tickHorses(id, s.step).then(accept, fail), due)
    return () => clearTimeout(t)
  }, [s, show.idle, sending])

  /** Kept until it arrives or the game has moved on; the server plays it once however often it comes. */
  const send = useCallback(async (work: (step: number) => Promise<HorseRoom>, step: number) => {
    setSending(true); setError('')
    while (alive.current && latest.current?.step === step && latest.current.status === 'playing') {
      try { accept(await work(step)); break } catch (e) {
        if (e instanceof RoomError && !e.retry) { setError(e.message); break }
        fail(e)
        await new Promise((r) => setTimeout(r, 1500))
      }
    }
    if (alive.current) setSending(false)
  }, [accept, fail])
  const attempt = async (work: () => Promise<HorseRoom>) => {
    setBusy(true); setError('')
    try { accept(await work()) } catch (e) { setError(message(e)) }
    if (alive.current) setBusy(false)
  }

  useEffect(() => {
    if (!myTurn) return
    if (s.die === null) play('good')
    const title = document.title
    document.title = 'Đến lượt bạn | Cá ngựa | Ô Cờ'
    return () => { document.title = title }
  }, [myTurn, s.step])
  useEffect(() => { if (me !== null) scrollTo({ top: 0, behavior: 'smooth' }) }, [me])
  useEffect(() => { if (wanted !== null) sitting.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [wanted])

  /** Whoever sits there now, and who played the game that has just ended. */
  const sits = (x: Side) => { const p = s.seats[x]; return x === me ? 'Bạn' : !p || p.bot ? `Máy ${SIDE_NAMES[x].toLowerCase()}` : p.name || SIDE_NAMES[x] }
  const f = ended ? s.finish : null, was = f ? f.seat as Side | null : me, name = (x: Side) => (!f ? sits(x) : x === was ? 'Bạn' : f.names[x] || `Máy ${SIDE_NAMES[x].toLowerCase()}`)
  const places = over ? replayRace(s.turns, rules).places() : undefined
  const seen = useRef(!ended)
  useEffect(() => {
    if (!places) return
    if (seen.current) play('end')
    if (was !== null && s.plays[was]) horseStore.recordRace({ id: `${id}:${s.game}`, at: new Date().toISOString(), kind: 'friend', horses: s.horses, place: places.indexOf(was) + 1, order: places.map(name) })
  }, [over])

  const taken = s.seats.filter(Boolean).length, people = s.seats.filter((x) => x && !x.bot).length, free = !playing && !(ended && !over)
  const relief = me === null && playing && s.seats.some((p, i) => p?.bot && s.plays[i])
  const door = useDoor({ s, seated: me !== null, open: playing ? relief : free && people < 4, host: s.host !== null && s.host !== me ? s.seats[s.host]?.name || undefined : undefined, accept, join: (x) => joinHorses(id, settings.get().name.trim(), x) })
  const join = (x: Side | null) => { setWanted(null); void attempt(() => (me !== null ? joinHorses(id, '', x) : door.enter(x))) }
  // Somebody without a name is asked for one first; the stable stays chosen meanwhile.
  const choose = (x: Side) => {
    if (busy) return
    if (me !== null || settings.get().name.trim() || wanted === x) return join(x)
    setWanted(x); sitting.current?.querySelector('input')?.focus({ preventScroll: true })
  }
  const inside = !free ? undefined : (x: Side) => {
    const p = s.seats[x]
    if ((p && !p.bot) || (ended && s.plays[x] && p)) return null
    const who = door.at(x)
    if (who) return <Asked name={who} />
    if (me === null) return <button className="btn sit-here" aria-pressed={wanted === x} aria-label={`Ngồi chuồng ${SIDE_NAMES[x].toLowerCase()}`} onClick={() => choose(x)}>Ngồi đây</button>
    return <>
      {!s.hosting ? null : p ? <button className="btn" disabled={busy} aria-label={`Bỏ máy ${SIDE_NAMES[x].toLowerCase()}`} onClick={() => void attempt(() => seatBot(id, x, false))}>Bỏ máy</button>
        : <button className="btn" disabled={busy} aria-label={`Thêm máy ${SIDE_NAMES[x].toLowerCase()}`} onClick={() => void attempt(() => seatBot(id, x, true))}>Thêm máy</button>}
      <button className="btn" disabled={busy} aria-label={`Đổi sang chuồng ${SIDE_NAMES[x].toLowerCase()}`} onClick={() => choose(x)}>Đổi chỗ</button>
    </>
  }
  const path = `${HORSE_PATH}/phong/${id}`, invite = <Invite s={s} quiet={s.status !== 'waiting' || people > 1} path={path} text="Vào chơi cá ngựa với mình nhé" />
  const options = myTurn && s.die !== null && !sending ? (() => { const r = new Race(s.plays, s.horses, show.side); r.at = show.at; return r.steps(s.die) })() : []
  const roll = () => void send((step) => rollHorses(id, step), s.step), ready = myTurn && s.die === null
  const own = me === null ? null : s.seats[me]!
  const waiting = s.status === 'waiting', others = s.seats.flatMap((p, i) => (p && !p.bot && i !== me ? [{ seat: i, name: p.name || SIDE_NAMES[i]! }] : [])), host = others.find((p) => p.seat === s.host)?.name
  const set = { turn_ms: s.turnMs, level: s.level, horses: s.horses, ...s.setup }
  return (
    <div className="play horses">
      <div className="play-board">
        <HorseBoard show={show} plays={waiting ? s.seats.map(Boolean) : s.plays} horses={s.horses} bottom={me ?? 0} me={me} running={playing || (ended && !over)} places={places} says={says}
          plates={SIDES.map((x): Plate | null => { const p = s.seats[x]; return p || (s.plays[x] && !waiting) ? { name: !p || p.bot ? 'Máy' : sits(x), bot: p?.bot, note: p?.away ? 'Vắng, máy đi hộ' : undefined } : null })}
          options={options} onPick={(h) => void send((step) => moveHorse(id, step, h), s.step)} onRoll={ready && !sending ? roll : undefined} onGrip={grip} shaking={ready && (grips || sending)}
          clock={playing && show.idle && held && !held.bot && !held.away ? { ms: s.turnMs - s.elapsedMs, since: at } : null} inside={inside} />
        <div className="bar">
          {playing && <Prompt roll={show.roll} over={false} ready={ready} busy={sending && s.die === null} choosing={options.length > 0} die={s.die} who={me === show.side ? null : name(show.side)} mine={me === show.side} side={show.side} onRoll={roll} onGrip={grip} again={s.turns.length > 0 && /^[16]/.test(s.turns.at(-1)!)} />}
          {own?.away && playing && <><p>Bạn vắng hai lượt nên máy đang đi hộ.</p><button className="btn primary" disabled={busy} onClick={() => void attempt(() => joinHorses(id, ''))}>Chơi tiếp</button></>}
          {own && !own.away && own.lapses > 0 && myTurn && <p className="quiet" role="alert">Lượt trước bạn hết giờ nên app đã đi hộ.</p>}
          {free && (me !== null || s.hosting) && <div className="sit">
            {!s.hosting ? <p role="status">Đang chờ {host ?? 'chủ phòng'} bấm {ended ? 'chơi ván nữa' : 'bắt đầu'}.</p> : taken > 1 ? <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => startHorses(id))}>{ended ? 'Chơi ván nữa' : 'Bắt đầu ván'}</button> : <p>Gửi link cho bạn bè, hoặc thêm máy vào chuồng trống.</p>}
            {waiting && people < 4 && me !== null && invite}
            <Closing ms={s.closesMs} since={at} />
          </div>}
          {free && me === null && !door.asking && taken - (s.seats.filter((p) => p?.bot).length) < 4 && <div className="sit" ref={sitting}>
            {host && <p><strong>{host} mời bạn chơi cá ngựa</strong></p>}
            <p role="status">{wanted === null ? 'Chạm vào chuồng bạn thích để ngồi.' : `Bạn chọn chuồng ${SIDE_NAMES[wanted].toLowerCase()}. Ghi tên rồi bấm nút bên dưới.`}</p>
            <NameField />
            <button className={wanted === null ? 'btn' : 'btn primary big'} disabled={busy} onClick={() => join(wanted)}>{busy ? 'Đang vào…' : wanted === null ? 'Ngồi chuồng bất kỳ' : 'Ngồi vào chuồng'}</button>
          </div>}
          {relief && !door.asking && <div className="sit"><NameField /><button className="btn primary" disabled={busy} onClick={() => join(null)}>Vào chơi thay máy</button></div>}
        </div>
        {error && <p className="notice bad" role="alert">{error}</p>}
        {door.bar}
        {offline && <p className="notice bad" role="status">Mất kết nối. Đang nối lại, ván vẫn được giữ.</p>}
      </div>
      <aside className="play-side">
        {over && <Finish order={places!.map(name)} won={places![0] === was} side={places![0]!}>{null}</Finish>}
        {me === null && <p className="notice">{waiting ? 'Bạn đang xem. Chủ phòng bấm bắt đầu là ván hiện ra ở đây.' : 'Bạn đang xem ván này.'}</p>}
        <HostPanel s={s} seated={me !== null} others={others} playing={!waiting} accept={accept} fields={ROOM} value={{ turn: +set.turn_ms / 1000, level: +set.level, horses: +set.horses }} />
        {s.voice && me !== null && <Voice s={s} accept={accept} topic={s.voice!} name={s.seats[me]?.name ?? ''} />}
        {me !== null && <Talk onSay={(c) => sayIn<HorseRoom>(id, c).then(accept)} />}
        {s.seats.some((p) => p && p.wins > 0) && <section><h2>Số lần về nhất</h2><ul className="book">{SIDES.filter((x) => s.seats[x]).sort((a, b) => s.seats[b]!.wins - s.seats[a]!.wins).map((x) => <li key={x}><span>{sits(x)}</span><small>{SIDE_NAMES[x]}</small><b>{s.seats[x]!.wins}</b></li>)}</ul></section>}
        {waiting && <p className="quiet">{s.horses} ngựa mỗi người, {s.turnMs / 1000} giây mỗi lượt. Mã phòng: <strong>{id}</strong>.</p>}
        <HowTo horses={s.horses} />
        <PaceChoice />
        <div className="row"><LeaveRoom s={s} seated={me !== null} others={others} busy={busy} leave={async () => accept(await leaveHorses(id))} /></div>
        {(me !== null || s.hosting) && !(waiting && me !== null && people < 4) && <Share s={s} path={path} text="Vào chơi cá ngựa với mình nhé" about={people < 4 ? 'Giữa ván, người mới vào thay máy được, hoặc ngồi chuồng trống ở ván sau.' : undefined} />}
      </aside>
    </div>
  )
}
