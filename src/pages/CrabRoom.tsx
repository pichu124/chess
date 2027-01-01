import { useCallback, useEffect, useRef, useState } from 'react'
import { Clock } from '../components/BinhMat'
import { Dish, Print } from '../components/CrabArt'
import { Pictures } from '../components/CrabMat'
import { Asked, useDoor } from '../components/Door'
import { Face, Stool } from '../components/Faces'
import { Closing, Gone, HostPanel, LeaveRoom, Opening } from '../components/Host'
import { Bubble, Talk, useTalk } from '../components/Talk'
import { Voice } from '../components/Voice'
import { MotionNotice } from '../components/bits'
import { type CrabRoom, type Pic, SEATS, SHAKE, add, again, around, chipsFor, signed, sum, told as tell } from '../lib/crab'
import { useHere, useWayBack } from '../lib/host'
import { RoomError, onlineReady, sayIn } from '../lib/online'
import { betCrab, botCrab, crabState, joinCrab, leaveCrab, openCrab, readyCrab, startCrab, tickCrab } from '../lib/onlineCrab'
import { pace, still } from '../lib/pace'
import { CRAB_PATH, replaceWith } from '../lib/route'
import { clack, play } from '../lib/sound'
import { useGame } from '../lib/sport'
import { crabStore, store as settings } from '../lib/store'
import { useDue, useSync } from '../lib/useSync'
import { CrabFriends, HowTo, ROOM } from './Crab'
import { Invite, NameField, Share, message } from './Online'

export function CrabRoomPage({ id }: { id: string }) {
  const right = useGame().id === 'crab'
  useEffect(() => { if (!right) replaceWith(`${CRAB_PATH}/phong/${id}`) }, [right, id])
  if (!right) return null
  return onlineReady ? <RoomView key={id} id={id} /> : <CrabFriends />
}

function RoomView({ id }: { id: string }) {
  const { room, latest, fatal, offline, accept, fail } = useSync(id, crabState)
  const s = room?.s
  useWayBack(`${CRAB_PATH}/phong/${id}`, (s?.seat != null || !!s?.hosting) && !fatal, !!s || !!fatal)
  useHere(id, s?.hosting && !fatal)
  if (fatal) return <Gone why={fatal} />
  if (!s) return <Opening offline={offline} />
  return <Room s={s} at={room!.at} offline={offline} accept={accept} fail={fail} latest={latest} />
}

/** From the bowl going up until everybody has seen what lies there. */
const LIFT = 1500

function Room({ s, at, offline, accept, fail, latest }: { s: CrabRoom; at: number; offline: boolean; accept: (s: CrabRoom) => void; fail: (e: unknown) => void; latest: { current: CrabRoom | null } }) {
  const { id, seat: me } = s, own = me === null ? null : s.seats[me]!
  const says = useTalk(s.says, me === null ? null : String(me))
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [wanted, setWanted] = useState<number | null>(null)
  const sitting = useRef<HTMLDivElement>(null), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const waiting = s.status === 'waiting', playing = s.status === 'playing', between = s.status === 'between', r = s.result
  /** The last round whose dice everybody here has seen. */
  const [seen, setSeen] = useState(between ? s.round : 0), told = between && (seen === s.round || still())
  useEffect(() => {
    if (!between || seen === s.round) return
    play('clink')
    const t = setTimeout(() => setSeen(s.round), still() ? 0 : LIFT * pace())
    return () => clearTimeout(t)
  }, [between, s.round])
  const [shaken, setShaken] = useState(playing && s.agoMs! < SHAKE ? 0 : s.round), shaking = playing && shaken !== s.round && !still()
  useEffect(() => {
    if (!playing || shaken === s.round) return
    const left = SHAKE - s.agoMs! - (Date.now() - at)
    if (left > 0 && !still()) clack(Array.from({ length: Math.floor(left / 95) }, (_, i): [number, number] => [i * .095 + Math.random() * .03, .1 + Math.random() * .28]))
    const t = setTimeout(() => setShaken(s.round), Math.max(0, left))
    return () => clearTimeout(t)
  }, [playing, s.round])

  const due = useDue(`${s.round} ${s.status}`, playing ? s.leftMs : between ? s.nextMs : null, at)
  // The server has no clock of its own: whoever sits here says that the time is up, one after another.
  useEffect(() => {
    if (me === null || due === null) return
    const queue = s.seats.flatMap((p, i) => (p && !p.bot && !p.away ? [i] : [])).indexOf(me), wait = (queue < 0 ? 4 : queue) * 700
    let t = 0
    const tick = () => { void tickCrab(id, s.step).then(accept, fail); t = window.setTimeout(tick, 2000) }
    t = window.setTimeout(tick, Math.max(120, due + (playing ? 660 : 60) - Date.now() + wait))
    return () => clearTimeout(t)
  }, [s])

  /** What I want on the mat may be ahead of what the server knows. Only the newest wish is sent. */
  const [draft, setDraft] = useState<{ round: number; bets: number[]; before: number[][]; done: boolean } | null>(null)
  const wish = useRef<{ round: number; bets: number[]; done: boolean } | null>(null), flying = useRef(false)
  const live = draft?.round === s.round && playing ? draft : null, mine = me === null ? null : live?.bets ?? s.bets[me]!, all = sum(mine ?? [])
  const push = useCallback(async () => {
    if (flying.current) return
    flying.current = true
    for (let sent: unknown = null; alive.current && wish.current && wish.current !== sent;) {
      const w = wish.current
      try { accept(await betCrab(id, w.round, w.bets, w.done)); sent = w } catch (e) {
        if (e instanceof RoomError && !e.retry) { setError(e.message); setDraft(null); break }
        fail(e)
        await new Promise((go) => setTimeout(go, 700))
        // Too late for this one; a newer wish still goes out.
        if (wish.current === w && (latest.current?.round !== w.round || latest.current.status !== 'playing')) break
      }
    }
    flying.current = false
  }, [accept, fail])
  const put = (bets: number[], before: number[][], done = false) => { setError(''); setDraft({ round: s.round, bets, before, done }); wish.current = { round: s.round, bets, done }; void push() }
  const chips = chipsFor(s.most), [picked, setPicked] = useState(0), chip = chips.includes(picked) ? picked : chips[Math.min(1, chips.length - 1)]!
  const banking = playing && s.banker !== null && s.banker === me, done = !!own?.ready || !!live?.done, can = playing && me !== null && !banking && !done && !shaking
  const drop = (p: Pic) => {
    const next = add(mine!, p, chip, s.most)
    if (sum(next) === all) return play('bad')
    play('drop'); put(next, [...(live?.before ?? []), mine!])
  }
  const last = useRef<number[] | null>(null)
  useEffect(() => { if (between && me !== null && sum(s.bets[me]!)) last.current = s.bets[me]! }, [between, s.round])

  const attempt = async (work: () => Promise<CrabRoom>) => {
    setBusy(true); setError('')
    try { accept(await work()) } catch (e) { setError(message(e)) }
    if (alive.current) setBusy(false)
  }
  useEffect(() => { if (me !== null) scrollTo({ top: 0, behavior: 'smooth' }) }, [me])
  useEffect(() => { if (wanted !== null) sitting.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [wanted])

  // Seats change hands between two rounds, so the round just shown keeps the names it was played with.
  const same = (x: number) => !!r && !!s.seats[x] && r.names[x] === s.seats[x]!.name && r.bots[x] === s.seats[x]!.bot, net = r && me !== null && same(me) ? r.net[me]! : 0, took = between && me !== null && same(me) && (r!.banker === me || sum(s.bets[me]!) > 0)
  const name = (x: number) => (x === me ? 'Bạn' : s.seats[x]?.name || `Người ${x + 1}`), points = (x: number) => s.seats[x]!.points - (between && !told && same(x) ? r!.net[x]! : 0)
  const heard = useRef(told ? s.round : 0)
  useEffect(() => {
    if (!told || heard.current === s.round) return
    heard.current = s.round
    if (took) play(net > 0 ? 'good' : net < 0 ? 'bad' : 'move')
  }, [told, s.round])
  useEffect(() => {
    if (!told || !own?.played) return
    const friends = s.seats.filter((p, x) => p && !p.bot && x !== me).map((p) => p!.name || 'Một người')
    crabStore.recordTable({ id: `${id}:${own.since}`, at: new Date().toISOString(), hands: own.played, net: own.points, names: friends, bots: !friends.length })
  }, [told, s.round])

  const people = s.seats.filter((p) => p && !p.bot).length, laid = s.seats.every((p, x) => !p || p.bot || p.away || p.ready || x === s.banker)
  const door = useDoor({ s, seated: me !== null, open: people < 8, host: s.host !== null && s.host !== me ? s.seats[s.host]?.name || undefined : undefined, accept, join: (x) => joinCrab(id, settings.get().name.trim(), x) })
  const join = (x: number | null) => { setWanted(null); void attempt(() => (me !== null ? joinCrab(id, '', x) : door.enter(x))) }
  // Somebody without a name is asked for one first; the seat stays chosen meanwhile.
  const choose = (x: number) => {
    if (busy) return
    if (me !== null || settings.get().name.trim() || wanted === x) return join(x)
    setWanted(x); sitting.current?.querySelector('input')?.focus({ preventScroll: true })
  }
  const path = `${CRAB_PATH}/phong/${id}`, text = 'Vào chơi bầu cua với mình nhé'
  const others = s.seats.flatMap((p, i) => (p && !p.bot && i !== me ? [{ seat: i, name: p.name || `Người ${i + 1}` }] : [])), host = others.find((p) => p.seat === s.host)?.name
  const set = { turn_ms: s.turnMs, most: s.most, bank: s.bank, ...s.setup } as { turn_ms: number; most: number; bank: number }

  const bank = playing ? s.banker : between ? r!.banker : null
  const plate = (x: number) => {
    const p = s.seats[x]
    if (!p) return null
    const down = x === me && mine ? all : sum(s.bets[x]!), joy = told && same(x) && r!.net[x]! > 0
    const note = p.away ? 'Vắng' : waiting ? (p.bot ? 'Máy' : 'Đã vào') : playing ? (bank === x ? 'Cầm cái' : p.ready || (x === me && done) ? (down ? `Đã đặt ${down}` : 'Không đặt') : down ? `Đang đặt ${down}` : 'Đang chọn') : told && p.ready && !p.bot ? 'Sẵn sàng' : bank === x ? 'Cầm cái' : ''
    return (
      <div key={x} data-seat={x} className={`un-seat${p.away ? ' away' : ''}${joy ? ' joy' : ''}${bank === x ? ' bank' : ''}`}>
        <span className="pic"><Face seat={x} mood={joy ? 'joy' : p.away ? 'asleep' : 'awake'} />{bank === x && <b className="cr-bank">Cái</b>}</span>
        <strong>{name(x)}</strong><small>{note}</small>
        {!waiting && <span className="pts">{signed(points(x))}</span>}
        {told && same(x) && r!.net[x] !== 0 && <b key={s.round} className={`cr-net${r!.net[x]! > 0 ? '' : ' down'}`}>{signed(r!.net[x]!)}</b>}
        <Bubble code={says[x]} />
      </div>
    )
  }
  const chair = (x: number) => {
    const p = s.seats[x], who = !p || p.bot ? door.at(x) : null
    return (
      <li key={x} className={p ? 'full' : ''}>{p ? plate(x) : who ? null : <div className="un-seat"><span className="pic"><Stool /></span></div>}
        {who ? <Asked name={who} /> : (!p || p.bot) && (me === null ? <button className="btn" aria-pressed={wanted === x} aria-label={`Ngồi ghế ${x + 1}`} onClick={() => choose(x)}>Ngồi đây</button> : <>
          {s.hosting && <button className="btn" disabled={busy} aria-label={p ? `Bỏ ${p.name}` : `Thêm máy ghế ${x + 1}`} onClick={() => void attempt(() => botCrab(id, x, !p))}>{p ? 'Bỏ máy' : 'Thêm máy'}</button>}
          {!p && <button className="btn plain" disabled={busy} aria-label={`Đổi sang ghế ${x + 1}`} onClick={() => choose(x)}>Đổi chỗ</button>}</>)}
      </li>
    )
  }

  const round = around(s.seats, me ?? 7), ring = me === null ? [...round, ...(s.seats[7] ? [7] : [])] : [...round, me], free = SEATS.find((x) => !s.seats[x]), past = told ? s.past : s.past.filter((p) => p.round !== s.round || playing)
  return (
    <div className="play crab">
      <div className="play-board">
        {waiting ? <ul className="un-chairs cr-chairs">{SEATS.map(chair)}</ul> : (
          <div className="cr-table">
            <div className={`un-ring n${ring.length}`}>{ring.map(plate)}</div>
            <div className="cr-mid">
              <Dish dice={r?.dice ?? s.past[0]?.dice ?? [1, 4, 3]} state={between ? 'open' : shaking ? 'shake' : 'over'} round={s.round} />
              <div className="cr-say" role="status">{shaking ? <strong>Đang xóc…</strong> : playing ? <><strong>{laid ? 'Chuẩn bị mở bát' : 'Mời đặt'}</strong>{!laid && <Clock label="Còn" ms={s.leftMs!} since={at} />}</>
                : told ? <><strong>Ra {tell(r!.dice)}</strong><p>{!took ? (me === null ? '' : 'Ván này bạn không đặt.') : net > 0 ? `Bạn được ${net} điểm` : net < 0 ? `Bạn mất ${-net} điểm` : 'Bạn hòa ván này'}</p></> : <strong>Mở bát!</strong>}</div>
            </div>
            <Pictures s={s} mine={mine} chip={chip} told={told} since={Date.now() - at} onPut={can ? drop : undefined} />
          </div>
        )}
        <div className="bar">
          {own?.away && <><p>Bạn nghỉ ba ván rồi nên bàn không chờ nữa.</p><button className="btn primary" disabled={busy} onClick={() => void attempt(() => (between ? readyCrab(id, s.round) : joinCrab(id, '')))}>Chơi tiếp</button></>}
          {playing && own && !own.away && (banking ? <>
            <p role="status">{laid ? 'Bạn cầm cái. Mọi người đặt xong rồi!' : 'Ván này bạn cầm cái, chờ mọi người đặt.'}</p>
            <button className="btn primary big" disabled={busy || !laid || shaking} onClick={() => void attempt(() => openCrab(id, s.round))}>Mở bát</button>
          </> : done ? <p role="status">{all ? `Bạn đặt ${all} điểm.` : 'Bạn bỏ ván này.'} {laid ? 'Sắp mở bát.' : 'Chờ mọi người đặt xong.'}</p> : <>
            <div className="cr-chips" role="group" aria-label="Mỗi lần chạm đặt">{chips.map((c) => <button key={c} aria-pressed={c === chip} aria-label={`${c} điểm`} onClick={() => setPicked(c)}><b>{c}</b></button>)}<span role="status">{all >= s.most ? <>Đủ mức <b>{s.most}</b></> : <>Đã đặt <b>{all}</b>/{s.most}</>}</span></div>
            <div className="row">
              {all > 0 ? <><button className="btn" disabled={!can || !live?.before.length} onClick={() => put(live!.before.at(-1)!, live!.before.slice(0, -1))}>Hoàn tác</button><button className="btn" disabled={!can} onClick={() => put([0, 0, 0, 0, 0, 0], [...(live?.before ?? []), mine!])}>Xóa hết</button></>
                : last.current && <button className="btn" disabled={!can} onClick={() => put(again(last.current!, s.most), [mine!])}>Đặt như ván trước</button>}
              <button className={all ? 'btn primary' : 'btn'} disabled={!can} onClick={() => put(mine!, [], true)}>{all ? 'Đặt xong' : 'Bỏ ván này'}</button>
            </div>
          </>)}
          {told && <>
            {own && !own.away && s.nextMs !== null && (own.ready ? <p className="quiet">Chờ mọi người xem xong.</p> : <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => readyCrab(id, s.round))}>Ván tiếp</button>)}
            {s.nextMs !== null ? <Clock label="Ván sau trong" ms={s.nextMs} since={at} /> : <p role="status">Bàn đang nghỉ. Có người chơi tiếp thì ván sau bắt đầu.</p>}
          </>}
          {waiting && (me !== null || s.hosting) && <div className="sit">
            {!s.hosting ? <p role="status">Đang chờ {host ?? 'chủ phòng'} bắt đầu.</p> : people ? <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => startCrab(id))}>Xóc bát</button> : <p>Ngồi vào một ghế, hoặc gửi link cho bạn bè.</p>}
            {me !== null && people < 8 && <Invite s={s} quiet={people > 1} path={path} text={text} />}
            <Closing ms={s.closesMs} since={at} />
          </div>}
          {me === null && !door.asking && people < 8 && <div className="sit" ref={sitting}>
            {waiting && host && <p><strong>{host} mời bạn chơi bầu cua</strong></p>}
            <p role="status">{wanted !== null ? `Bạn chọn ghế ${wanted + 1}. Ghi tên rồi bấm nút bên dưới.` : waiting ? 'Chạm vào một ghế trống để ngồi.' : 'Vào bây giờ là đặt được ngay.'}</p>
            <NameField /><button className={wanted === null ? 'btn' : 'btn primary big'} disabled={busy} onClick={() => join(wanted)}>{busy ? 'Đang vào…' : wanted !== null ? 'Ngồi vào ghế' : waiting ? 'Ngồi ghế bất kỳ' : 'Ngồi vào chơi'}</button>
          </div>}
        </div>
        {error && <p className="notice bad" role="alert">{error}</p>}
        {door.bar}
        {offline && <p className="notice bad" role="status">Mất kết nối. Đang nối lại, điểm của bạn vẫn được giữ.</p>}
      </div>
      <aside className="play-side">
        {me === null && <p className="notice">{waiting ? 'Bạn đang xem. Chủ phòng bấm xóc bát là bàn hiện ra ở đây.' : 'Bạn đang xem bàn này.'}</p>}
        <HostPanel s={s} seated={me !== null} others={others} playing={!waiting} accept={accept} fields={ROOM} value={{ bank: +set.bank, most: +set.most, turn: +set.turn_ms / 1000 }} />
        {s.hosting && !waiting && <section><h2>Máy</h2><div className="row">{free !== undefined && <button className="btn" disabled={busy} onClick={() => void attempt(() => botCrab(id, free, true))}>Thêm máy</button>}{s.seats.map((p, x) => p?.bot && <button key={x} className="btn" disabled={busy} onClick={() => void attempt(() => botCrab(id, x, false))}>Bỏ {p.name}</button>)}</div></section>}
        {s.voice && me !== null && <Voice s={s} accept={accept} topic={s.voice!} name={own!.name} />}
        {me !== null && <Talk onSay={(c) => sayIn<CrabRoom>(id, c).then(accept)} />}
        {s.round > 0 && <section><h2>Tổng điểm</h2><ul className="book">{SEATS.filter((x) => s.seats[x]).sort((a, b) => points(b) - points(a)).map((x) => <li key={x} className={x === me ? 'me' : ''}><span>{name(x)}</span><small>{s.seats[x]!.played} ván</small><b>{signed(points(x))}</b></li>)}</ul></section>}
        {past.length > 0 && <section><h2>Các ván trước</h2><ul className="past long cr-past" tabIndex={0} aria-label="Các ván trước">{past.map((p) => <li key={p.round}><span className="dice" role="img" aria-label={`Ra ${tell(p.dice)}`}>{p.dice.map((d, i) => <Print key={i} p={d} />)}</span><span><strong>Ván {p.round}</strong><small>{p.net.filter((n) => n.net).map((n) => `${n.name || 'Một người'} ${signed(n.net)}`).join(', ') || 'Không ai được mất'}</small></span></li>)}</ul></section>}
        {waiting && <p className="quiet">Mã phòng: <strong>{id}</strong>.</p>}
        <HowTo />
        <MotionNotice what="bát không lắc" />
        {(own || s.hosting) && <div className="row"><LeaveRoom s={s} seated={me !== null} others={others} busy={busy} leave={async () => accept(await leaveCrab(id))} /></div>}
        {(me !== null || s.hosting) && !(waiting && me !== null && people < 8) && <Share s={s} path={path} text={text} about="Người mới vào là đặt được ngay, kể cả đang giữa ván." />}
      </aside>
    </div>
  )
}
