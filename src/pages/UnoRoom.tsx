import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react'
import { Clock } from '../components/BinhMat'
import { useDeal } from '../components/Deal'
import { Asked, useDoor } from '../components/Door'
import { Face, Stool } from '../components/Faces'
import { Closing, Gone, HostPanel, LeaveRoom, Opening } from '../components/Host'
import { Bubble, Talk, useTalk } from '../components/Talk'
import { Hand, Mat, UnoTable } from '../components/UnoTable'
import { UnoCard } from '../components/UnoCard'
import { Voice } from '../components/Voice'
import { MotionNotice } from '../components/bits'
import { useHere, useWayBack } from '../lib/host'
import { RoomError, onlineReady, sayIn } from '../lib/online'
import { type Act, actUno, botUno, joinUno, leaveUno, readyUno, startUno, tickUno, unoState } from '../lib/onlineUno'
import { still } from '../lib/pace'
import { UNO_PATH, replaceWith } from '../lib/route'
import { play } from '../lib/sound'
import { useGame } from '../lib/sport'
import { store as settings, unoStore } from '../lib/store'
import { type Card, SEATS, type Tint, type UnoRoom, around, choices, sorted, tell } from '../lib/uno'
import { useSync } from '../lib/useSync'
import { Invite, NameField, Share, message } from './Online'
import { HowTo, ROOM, UnoFriends } from './Uno'

export function UnoRoomPage({ id }: { id: string }) {
  const right = useGame().id === 'uno'
  useEffect(() => { if (!right) replaceWith(`${UNO_PATH}/phong/${id}`) }, [right, id])
  if (!right) return null
  return onlineReady ? <RoomView key={id} id={id} /> : <UnoFriends />
}

function RoomView({ id }: { id: string }) {
  const { room, latest, fatal, offline, accept, fail } = useSync(id, unoState)
  const s = room?.s
  useWayBack(`${UNO_PATH}/phong/${id}`, (s?.seat != null || !!s?.hosting) && !fatal, !!s || !!fatal)
  useHere(id, s?.hosting && !fatal)
  if (fatal) return <Gone why={fatal} />
  if (!s) return <Opening offline={offline} />
  return <Room s={s} at={room!.at} offline={offline} accept={accept} fail={fail} latest={latest} />
}

/** Machines are quick, but not so quick that nobody sees what they do. */
const BOT = 900, CATCH = 2800, AWAY = 1500, GRACE = 1500

function Room({ s, at, offline, accept, fail, latest }: { s: UnoRoom; at: number; offline: boolean; accept: (s: UnoRoom) => void; fail: (e: unknown) => void; latest: { current: UnoRoom | null } }) {
  const { id, seat: me } = s, own = me === null ? null : s.seats[me]!
  const says = useTalk(s.says, me === null ? null : String(me))
  const [busy, setBusy] = useState(false), [sending, setSending] = useState(false), [error, setError] = useState(''), [wanted, setWanted] = useState<number | null>(null)
  /** Has promised to say it with the next card. */
  const [armed, setArmed] = useState<number | null>(null), [ripe, setRipe] = useState(false)
  const sitting = useRef<HTMLDivElement>(null), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const waiting = s.status === 'waiting', playing = s.status === 'playing', between = s.status === 'between', r = s.result
  const ins = s.seats.filter((p) => p?.in).length, fresh = useRef(s.hand === 1 && playing && s.log.length === 0 && s.elapsedMs < 4000)
  const deal = useDeal(s.hand, playing ? ins * 7 : 0, fresh.current), held = s.turn === null ? null : s.seats[s.turn]
  const myTurn = playing && me !== null && s.turn === me && deal !== 'fly', can = choices(s)

  // The server has no clock of its own: whoever sits here says that a machine is to move or a time is up, one after another.
  useEffect(() => {
    if (me === null || waiting || deal || (between && s.nextMs === null)) return
    const queue = s.seats.flatMap((p, i) => (p && !p.bot && !p.away ? [i] : [])).indexOf(me), wait = (queue < 0 ? 4 : queue) * 700, passed = Date.now() - at
    const due = playing ? (held?.bot ? (s.naked !== null ? CATCH : BOT) : held?.away ? AWAY : s.turnMs + 800) - s.elapsedMs : s.nextMs!
    let t = 0
    const tick = () => { void tickUno(id, s.step).then(accept, fail); t = window.setTimeout(tick, 2000) }
    t = window.setTimeout(tick, Math.max(120, due + 60 - passed + wait))
    return () => clearTimeout(t)
  }, [s, deal])

  // Whoever forgot gets a moment before the others may catch them.
  useEffect(() => {
    setRipe(false)
    if (s.naked === null || s.naked === me) return
    const t = setTimeout(() => setRipe(true), Math.max(0, GRACE + 80 - (s.nakedMs ?? 0) - (Date.now() - at)))
    return () => clearTimeout(t)
  }, [s.naked, s.step])

  /** Kept until it arrives or the game has moved on; the server plays it once however often it comes. */
  const send = useCallback(async (act: Act, step: number) => {
    setSending(true); setError('')
    while (alive.current && latest.current?.step === step && latest.current.status === 'playing') {
      try { accept(await actUno(id, step, act)); break } catch (e) {
        if (e instanceof RoomError && !e.retry) { setError(e.message); break }
        fail(e)
        await new Promise((go) => setTimeout(go, 1500))
      }
    }
    if (alive.current) setSending(false)
  }, [accept, fail])
  const attempt = async (work: () => Promise<UnoRoom>) => {
    setBusy(true); setError('')
    try { accept(await work()) } catch (e) { setError(message(e)) }
    if (alive.current) setBusy(false)
  }
  const put = (card: Card, colour?: Tint) => { void send({ card, ...(colour === undefined ? {} : { colour }), ...(armed === s.hand && s.cards!.length === 2 ? { last: true } : {}) }, s.step); setArmed(null) }

  useEffect(() => {
    if (!myTurn) return
    play('good')
    const title = document.title
    document.title = 'Đến lượt bạn | Lá Cuối | Ô Cờ'
    return () => { document.title = title }
  }, [myTurn, s.hand])
  useEffect(() => { if (me !== null) scrollTo({ top: 0, behavior: 'smooth' }) }, [me])
  useEffect(() => { if (wanted !== null) sitting.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [wanted])

  // Seats change hands between two games, so the hand just shown keeps the names it was played with.
  const mine = between && own && r?.hands[me!] && r.names[me!] === own.name ? me : null
  const name = (x: number) => (x === me ? 'Bạn' : s.seats[x]?.name || `Người ${x + 1}`), was = (x: number) => (x === mine ? 'Bạn' : r!.names[x] || `Người ${x + 1}`)
  const seen = useRef(between)
  useEffect(() => {
    if (between && r) {
      if (!seen.current) play(mine === null ? 'end' : r.seat === mine ? 'good' : 'bad')
      if (mine !== null) unoStore.recordRace({ id: `${id}:${s.hand}`, at: new Date().toISOString(), kind: SEATS.some((x) => x !== mine && r.hands[x] && !r.bots[x]) ? 'friend' : 'here', horses: r.won, place: r.seat === mine ? 1 : 2, order: [r.seat, ...SEATS.filter((x) => x !== r.seat && r.hands[x])].map(was) })
    }
    seen.current = between
  }, [between, s.hand])

  const people = s.seats.filter((p) => p && !p.bot).length, taken = s.seats.filter(Boolean).length, relief = playing && s.seats.some((p) => p?.bot && p.in)
  const door = useDoor({ s, seated: me !== null, open: people < 8, host: s.host !== null && s.host !== me ? s.seats[s.host]?.name || undefined : undefined, accept, join: (x) => joinUno(id, settings.get().name.trim(), x) })
  const join = (x: number | null) => { setWanted(null); void attempt(() => (me !== null ? joinUno(id, '', x) : door.enter(x))) }
  // Somebody without a name is asked for one first; the seat stays chosen meanwhile.
  const choose = (x: number) => {
    if (busy) return
    if (me !== null || settings.get().name.trim() || wanted === x) return join(x)
    setWanted(x); sitting.current?.querySelector('input')?.focus({ preventScroll: true })
  }
  const path = `${UNO_PATH}/phong/${id}`, text = 'Vào chơi Lá Cuối với mình nhé'
  const others = s.seats.flatMap((p, i) => (p && !p.bot && i !== me ? [{ seat: i, name: p.name || `Người ${i + 1}` }] : [])), host = others.find((p) => p.seat === s.host)?.name
  const set = { turn_ms: s.turnMs, stack: s.stack, until_: s.until, ...s.setup } as { turn_ms: number; stack: boolean; until_: boolean }

  const plate = (x: number) => {
    const p = s.seats[x]
    if (!p) return null
    const turn = playing && s.turn === x && deal !== 'fly', note = playing ? (!p.in ? 'Chờ ván sau' : p.away ? 'Vắng' : `${p.count} lá`) : between && p.ready && !p.bot ? 'Sẵn sàng' : p.away ? 'Vắng' : waiting ? (p.bot ? 'Máy' : 'Đã vào') : `${p.points} điểm`
    return (
      <div key={x} data-seat={x} className={`un-seat${turn ? ' turn' : ''}${p.away ? ' away' : ''}${s.naked === x ? ' naked' : ''}${between && r?.seat === x ? ' won' : ''}`}>
        <span className="pic"><Face seat={x} mood={between && r?.seat === x ? 'joy' : p.away || (playing && !p.in) ? 'asleep' : 'awake'} />{playing && p.in && p.count > 0 && x !== me && <span className="few" aria-hidden="true">{Array.from({ length: Math.min(5, p.count) }, (_, i) => <UnoCard key={i} c={null} />)}</span>}</span>
        <strong>{name(x)}</strong><small>{note}{p.called && p.count === 1 && playing && <b className="shout">Lá cuối!</b>}</small>
        <Bubble code={says[x]} />
        {turn && !p.bot && !p.away && <i key={s.step} className="time" style={{ '--all': `${s.turnMs}ms`, '--gone': `${-(s.elapsedMs + Date.now() - at)}ms` } as CSSProperties} />}
      </div>
    )
  }
  const chair = (x: number) => {
    const p = s.seats[x], who = !p || p.bot ? door.at(x) : null
    return (
      <li key={x} className={p ? 'full' : ''}>{p ? plate(x) : who ? null : <div className="un-seat"><span className="pic"><Stool /></span></div>}
        {who ? <Asked name={who} /> : (!p || p.bot) && (me === null ? <button className="btn" aria-pressed={wanted === x} aria-label={`Ngồi ghế ${x + 1}`} onClick={() => choose(x)}>Ngồi đây</button> : <>
          {s.hosting && <button className="btn" disabled={busy} aria-label={p ? `Bỏ ${p.name}` : `Thêm máy ghế ${x + 1}`} onClick={() => void attempt(() => botUno(id, x, !p))}>{p ? 'Bỏ máy' : 'Thêm máy'}</button>}
          {!p && <button className="btn plain" disabled={busy} aria-label={`Đổi sang ghế ${x + 1}`} onClick={() => choose(x)}>Đổi chỗ</button>}</>)}
      </li>
    )
  }

  const last = s.log.at(-1), rivals = around(s.seats, me ?? 7), all = me === null ? [...rivals, ...(s.seats[7] ? [7] : [])] : rivals, free = SEATS.find((x) => !s.seats[x])
  const two = playing && !!own?.in && s.cards?.length === 2 && can.length > 0, shout = playing && s.naked === me && me !== null
  return (
    <div className="play uno">
      <div className="play-board">
        {waiting ? <ul className="un-chairs">{SEATS.map(chair)}</ul> : (
          <UnoTable s={s} deal={deal}>
            <div className={`un-ring n${all.length}`}>{all.map(plate)}</div>
            <Mat s={s} moves={!still()} onDraw={myTurn && s.drawn === null && !sending ? () => void send({ draw: true }, s.step) : undefined}>
              {last && playing && <p className="un-news" key={last.n} role="status">{tell(last, name)}</p>}
              {ripe && own?.in && s.naked !== null && <button className="btn un-catch" onClick={() => void attempt(() => actUno(id, s.step, { catch: true }))}>Bắt {name(s.naked)} quên hô!</button>}
            </Mat>
            {own && <div className="un-me">{plate(me!)}
              {playing && own.in && <div className="un-do">
                {shout ? <button className="btn un-shout" onClick={() => void attempt(() => actUno(id, s.step, { last: true }))}>Lá cuối!</button>
                  : two ? <button className="btn un-shout" aria-pressed={armed === s.hand} onClick={() => setArmed(armed === s.hand ? null : s.hand)}>{armed === s.hand ? 'Sẽ hô “Lá cuối!”' : 'Hô “Lá cuối!”'}</button> : null}
                {myTurn && !own.away && <>{s.drawn !== null ? <><p>Lá vừa rút đánh được.</p><button className="btn" disabled={sending} onClick={() => void send({ pass: true }, s.step)}>Giữ lại</button></>
                  : <>{can.length === 0 && !s.due && <p>Không có lá hợp.</p>}{s.due > 0 && can.length > 0 && <p>Đánh cộng tiếp, hoặc</p>}<button className={can.length ? 'btn' : 'btn primary'} disabled={sending} onClick={() => void send({ draw: true }, s.step)}>{s.due ? `Rút ${s.due} lá` : s.until ? 'Rút đến khi có' : 'Rút một lá'}</button></>}</>}
              </div>}
            </div>}
            {playing && s.cards && own?.in && <Hand key={s.hand} s={s} moves={!still()} busy={sending || deal === 'fly'} onPlay={put} />}
          </UnoTable>
        )}
        {between && r && <section className="un-over" aria-live="polite">
          <h2>{r.seat === mine ? 'Bạn hết bài trước, thắng ván này!' : `${was(r.seat)} thắng ván này`}</h2><p>Được {r.won} điểm từ bài còn lại của mọi người.</p>
          <ul>{SEATS.filter((x) => x !== r.seat && r.hands[x]).map((x) => <li key={x}><span>{was(x)}</span><span className="fan">{sorted(r.hands[x]!).map((c) => <UnoCard key={c} c={c} />)}</span><b>{r.had[x]}</b></li>)}</ul>
        </section>}
        <div className="bar">
          {own?.away && <><p>Bạn hết giờ hai lượt nên app đang rút bài hộ.</p><button className="btn primary" disabled={busy} onClick={() => void attempt(() => (between ? readyUno(id, s.hand) : joinUno(id, '')))}>Chơi tiếp</button></>}
          {own && playing && !own.in && <p role="status">Bạn vào từ ván sau nhé.</p>}
          {between && <>
            {own && !own.away && s.nextMs !== null && (own.ready ? <p className="quiet">Chờ mọi người xem xong.</p> : <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => readyUno(id, s.hand))}>Ván tiếp</button>)}
            {s.nextMs !== null ? <Clock label="Ván sau trong" ms={s.nextMs} since={at} /> : <p role="status">Cần ít nhất hai người, hoặc thêm máy, để chia ván sau.</p>}
            {s.hosting && s.nextMs === null && taken > 1 && <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => startUno(id))}>Chia bài</button>}
          </>}
          {waiting && (me !== null || s.hosting) && <div className="sit">
            {!s.hosting ? <p role="status">Đang chờ {host ?? 'chủ phòng'} bấm chia bài.</p> : taken > 1 ? <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => startUno(id))}>Chia bài</button> : <p>Gửi link cho bạn bè, hoặc thêm máy vào ghế trống.</p>}
            {me !== null && people < 8 && <Invite s={s} quiet={people > 1} path={path} text={text} />}
            <Closing ms={s.closesMs} since={at} />
          </div>}
          {me === null && !door.asking && people < 8 && <div className="sit" ref={sitting}>
            {waiting && host && <p><strong>{host} mời bạn chơi Lá Cuối</strong></p>}
            <p role="status">{wanted !== null ? `Bạn chọn ghế ${wanted + 1}. Ghi tên rồi bấm nút bên dưới.` : waiting ? 'Chạm vào một ghế trống để ngồi.' : relief ? 'Vào bây giờ thì bạn cầm bài thay máy.' : 'Vào bây giờ thì bạn chơi từ ván sau.'}</p>
            <NameField /><button className={wanted === null ? 'btn' : 'btn primary big'} disabled={busy} onClick={() => join(wanted)}>{busy ? 'Đang vào…' : wanted !== null ? 'Ngồi vào ghế' : waiting ? 'Ngồi ghế bất kỳ' : relief ? 'Vào chơi thay máy' : 'Ngồi vào chơi'}</button>
          </div>}
        </div>
        {error && <p className="notice bad" role="alert">{error}</p>}
        {door.bar}
        {offline && <p className="notice bad" role="status">Mất kết nối. Đang nối lại, bài của bạn vẫn được giữ.</p>}
      </div>
      <aside className="play-side">
        {me === null && <p className="notice">{waiting ? 'Bạn đang xem. Chủ phòng bấm chia bài là ván hiện ra ở đây.' : 'Bạn đang xem bàn này. Bài trên tay mọi người được giấu đến hết ván.'}</p>}
        <HostPanel s={s} seated={me !== null} others={others} playing={!waiting} accept={accept} fields={ROOM} value={{ turn: +set.turn_ms / 1000, stack: set.stack ? 1 : 0, until: set.until_ ? 1 : 0 }} pack={(v) => ({ turn: v.turn, stack: !!v.stack, until: !!v.until })} />
        {s.hosting && between && <section><h2>Máy</h2><div className="row">{free !== undefined && <button className="btn" disabled={busy} onClick={() => void attempt(() => botUno(id, free, true))}>Thêm máy</button>}{s.seats.map((p, x) => p?.bot && <button key={x} className="btn" disabled={busy} onClick={() => void attempt(() => botUno(id, x, false))}>Bỏ {p.name}</button>)}</div></section>}
        {me !== null && <Voice s={s} accept={accept} topic={id} name={own!.name} />}
        {me !== null && <Talk onSay={(c) => sayIn<UnoRoom>(id, c).then(accept)} />}
        {s.hand > 0 && <section><h2>Tổng điểm</h2><ul className="book">{SEATS.filter((x) => s.seats[x]).sort((a, b) => s.seats[b]!.points - s.seats[a]!.points).map((x) => <li key={x} className={x === me ? 'me' : ''}><span>{name(x)}</span><small>{s.seats[x]!.wins} ván thắng</small><b>{s.seats[x]!.points}</b></li>)}</ul></section>}
        {s.log.length > 0 && <section><h2>Ván này</h2><ul className="past long un-log" tabIndex={0} aria-label="Diễn biến ván này">{[...s.log].reverse().map((e) => <li key={e.n}>{tell(e, playing ? name : (x) => (r ? was(x) : name(x)))}</li>)}</ul></section>}
        {s.past.length > 0 && <section><h2>Các ván trước</h2><ul className="book">{[...s.past].sort((a, b) => b.hand - a.hand).map((p) => <li key={p.hand}><span>{p.name || 'Một người'}</span><small>Ván {p.hand}</small><b>+{p.won}</b></li>)}</ul></section>}
        {waiting && <p className="quiet">{s.turnMs / 1000} giây mỗi lượt. Mã phòng: <strong>{id}</strong>.</p>}
        <HowTo stack={s.stack} until={s.until} />
        <MotionNotice what="bài không bay ra bàn" />
        {(own || s.hosting) && <div className="row"><LeaveRoom s={s} seated={me !== null} others={others} busy={busy} leave={async () => accept(await leaveUno(id))} /></div>}
        {(me !== null || s.hosting) && !(waiting && me !== null && people < 8) && <Share s={s} path={path} text={text} about="Người mới vào thay máy được ngay giữa ván, hoặc ngồi ghế trống và chơi từ ván sau." />}
      </aside>
    </div>
  )
}
