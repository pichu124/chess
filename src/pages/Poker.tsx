import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BetLevels } from '../components/BetLevels'
import { HandRanks, PlayingCard } from '../components/Cards'
import { useDeal } from '../components/Deal'
import { useDoor } from '../components/Door'
import { Closing, type Field, Fields, Gone, HostPanel, LeaveRoom, Opening, type Values } from '../components/Host'
import { LongList, usePast } from '../components/LongList'
import { HandRow, Net } from '../components/PokerHand'
import { PokerTable, showdownHand, useReveal, wonIn } from '../components/PokerTable'
import { Talk, useTalk } from '../components/Talk'
import { Voice } from '../components/Voice'
import { Choice, ConfirmButton, MotionNotice } from '../components/bits'
import { opened, useHere, useWayBack } from '../lib/host'
import { type Kept, keepHands, lastKept, useHands } from '../lib/journal'
import { onlineReady, sayIn } from '../lib/online'
import { type Act, POKER_KINDS, type PokerRoom, RoomError, SMALL_STOPS, START_STOPS, actPoker, betName, betSizes, cards, chips, createPoker, joinPoker, leavePoker, namesOf, netOf, pokerHands, pokerName, pokerPast, pokerState, refillPoker, restPoker, sizes, startPoker, tickPoker, withSmall, withStart } from '../lib/poker'
import { POKER_PATH, replaceWith } from '../lib/route'
import { play } from '../lib/sound'
import { useGame, useNav } from '../lib/sport'
import { pokerStore, store as settings, useSettings, useStoreOf } from '../lib/store'
import { useDue, useSync } from '../lib/useSync'
import { FriendsPage, Invite, NameField, Share, message } from './Online'
import { SettingsPanel } from './Profile'

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${chips(Math.abs(n))}`

export function PokerHome() {
  const { href } = useNav()
  const last = useStoreOf(pokerStore, (s) => s.tables)[0]
  const open = useSettings((s) => s.room)
  return (
    <div className="page poker-home">
      <span className="fan big" aria-hidden="true">{cards('As Kh Qd Jc Ts').map((c) => <PlayingCard key={c} c={c} />)}</span>
      <h1>Poker với bạn bè</h1>
      <p>Mở một bàn, gửi link cho cả nhóm, từ 2 đến 8 người. Ai vào hay nghỉ lúc nào cũng được. Chip chỉ là điểm để chơi cho vui.</p>
      {open.startsWith(`${POKER_PATH}/`) ? <a className="btn primary big" href={`#${open}`}>Quay lại bàn đang chơi</a> : <a className="btn primary big" href={href('/ban-be')}>Mở bàn</a>}
      <a className="btn" href={href('/huong-dan')}>Chưa biết chơi? Xem hướng dẫn</a>
      {last && <p className="quiet">Buổi gần nhất: {last.hands} ván với {last.names.join(', ') || 'bạn bè'}, <Net n={last.net} /> chip.</p>}
    </div>
  )
}

const stakes = (v: Values) => ({ start: +v.start!, big: +v.big! })
const TABLE: Field[] = [
  { key: 'start', label: 'Stack khi vào bàn (buy-in)', options: [], slide: {
    stops: START_STOPS, at: (v) => +v.start!, set: (v, n) => ({ ...v, ...withStart(stakes(v), n) }), show: chips,
    inputs: [{ label: 'Buy-in', times: 1 }], note: (v) => `Bằng ${chips(Math.floor(+v.start! / +v.big!))} big blind` } },
  { key: 'big', label: 'Blinds (small/big)', options: [], slide: {
    stops: SMALL_STOPS, at: (v) => +v.big! / 2, set: (v, n) => ({ ...v, ...withSmall(stakes(v), n) }), show: (n) => `${chips(n)}/${chips(n * 2)}`,
    inputs: [{ label: 'Small blind', times: 1 }, { label: 'Big blind', times: 2 }], note: () => 'Buy-in ít nhất 10 big blind, thiếu thì app tự chỉnh mức kia theo.' } },
  { key: 'turn', label: 'Thời gian mỗi lượt', options: [15, 30, 60].map((value) => ({ value, label: `${value} giây` })) },
]
export function PokerFriends() {
  const { go } = useNav()
  const [set, setSet] = useState<Values>({ start: 1000, big: 10, turn: 30 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const create = async () => {
    setBusy(true); setError('')
    try { go(`/phong/${await opened(createPoker(+set.start!, +set.big!, +set.turn!))}`) } catch (e) { setError(message(e)); setBusy(false) }
  }
  return (
    <FriendsPage>
      <h1>Mở bàn poker</h1>
      <p>Bàn cho 2 đến 8 người, không cần tài khoản. Chip chỉ là điểm trong app, ai hết thì rebuy. Bạn là chủ bàn: bạn duyệt ai vào chơi, bấm chia bài và chỉnh cài đặt.</p>
      <Fields of={TABLE} value={set} onChange={setSet} />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <button className="btn primary big" disabled={busy} onClick={() => void create()}>{busy ? 'Đang mở bàn…' : 'Mở bàn'}</button>
    </FriendsPage>
  )
}

export function PokerRoomPage({ id }: { id: string }) {
  const right = useGame().id === 'poker'
  useEffect(() => { if (!right) replaceWith(`${POKER_PATH}/phong/${id}`) }, [right, id])
  if (!right) return null
  return onlineReady ? <RoomView key={id} id={id} /> : <PokerFriends />
}

/** What to do on one's turn. A bet is chosen first and sent with a second press, so nobody goes all in by accident. */
function Actions({ s, busy, send }: { s: PokerRoom; busy: boolean; send: (a: Pick<Act, 'move' | 'to'>) => void }) {
  const { call, min, max } = s.can!
  const [at, setAt] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const unit = Math.max(1, s.big / 2), all = s.seats[s.seat!]!.stack, saved = useSettings((x) => x.bets), next = betName(namesOf(s.acts).bets)
  const [editing, setEditing] = useState(false)
  // On a phone the amounts need room; afterwards the page goes back to where the cards were in sight.
  useEffect(() => {
    if (at === null) return
    const y = scrollY
    box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    return () => scrollTo({ top: y, behavior: 'smooth' })
  }, [at !== null])
  if (at !== null && min !== null) {
    const steps = Math.ceil((max - min) / unit)
    return (
      <div className="acts raise" ref={box}>
        <div className="quick">{sizes(s, betSizes(saved)).map((x, i) => <button key={i} type="button" className="btn" disabled={x.to === null} aria-pressed={at === x.to} onClick={() => setAt(x.to)}>{x.label} <small>{x.to === null ? '–' : chips(x.to)}</small></button>)}<button type="button" className="btn" aria-pressed={at === max} onClick={() => setAt(max)}>All-in <small>{chips(max)}</small></button></div>
        {steps > 0 && <input type="range" aria-label="Bet size" aria-valuetext={`${chips(at)} chip`} min={0} max={steps} value={Math.ceil((at - min) / unit)} onChange={(e) => setAt(Math.min(max, min + Number(e.target.value) * unit))} />}
        <div className="acts-row">
          <button className="btn" onClick={() => setAt(null)}>Quay lại</button>
          <button className="btn primary" disabled={busy} onClick={() => send({ move: 'raise', to: at })}>{at === max ? `All-in ${chips(all)}` : s.level ? `${next} to ${chips(at)}` : `${next} ${chips(at)}`}</button>
        </div>
        {editing ? <BetLevels onClose={() => setEditing(false)} /> : <button type="button" className="btn plain" onClick={() => setEditing(true)}>Chỉnh 4 mức bet nhanh</button>}
      </div>
    )
  }
  return (
    <div className="acts">
      <div className="acts-row">
        {call === 0 ? <ConfirmButton confirm="Fold thật?" disabled={busy} onConfirm={() => send({ move: 'fold' })}>Fold</ConfirmButton> : <button className="btn" disabled={busy} onClick={() => send({ move: 'fold' })}>Fold</button>}
        {call === 0 ? <button className="btn primary" disabled={busy} onClick={() => send({ move: 'check' })}>Check</button>
          : <button className="btn primary" disabled={busy} onClick={() => send({ move: 'call' })}>{call === all ? 'All-in' : 'Call'} {chips(call)}</button>}
        {min !== null && <button className="btn" disabled={busy} onClick={() => setAt(min)}>{next}</button>}
      </div>
    </div>
  )
}

const NextHand = ({ ms, since }: { ms: number; since: number }) => {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t) }, [])
  const left = Math.ceil((ms - (now - since)) / 1000)
  return <p className="quiet">{left > 0 ? `Ván sau trong ${left} giây` : 'Đang chia bài…'}</p>
}

/** Who won what, and with which hand. */
function Outcome({ s }: { s: PokerRoom }) {
  const r = s.result!, name = (i: number) => (i === s.seat && s.seats[i]?.dealt ? 'Bạn' : r.names[i] || 'Người chơi')
  const winners = r.won.flatMap((n, i) => (n > 0 ? [i] : [])).sort((a, b) => r.won[b]! - r.won[a]!)
  return (
    <div className="outcome">
      {winners.map((i) => { const h = showdownHand(s, i); return <p key={i}><strong>{name(i)} thắng {chips(r.won[i]!)} chip</strong>{h ? `, ${pokerName(h)}` : ', mọi người khác đã fold'}</p> })}
      {r.pots.length > 1 && <p className="quiet">{r.pots.map((p, i) => `${i ? (r.pots.length > 2 ? `Side pot ${i}` : 'Side pot') : 'Main pot'} ${chips(p.amount)}: ${p.winners.map(name).join(', ')}`).join('. ')}.</p>}
    </div>
  )
}

function useTable(id: string) {
  const { room, latest, fatal, offline, accept, fail } = useSync(id, pokerState)
  const [sending, setSending] = useState(false)
  const [refused, setRefused] = useState('')
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const s = room?.s
  const nextAt = useDue(`${s?.hand}`, s?.status === 'between' ? s.nextMs : null, room?.at ?? 0)
  // The server has no clock of its own: whoever has the table open says that a time is up, one after another.
  useEffect(() => {
    if (!s || s.seat === null) return
    const queue = s.seats.flatMap((p, i) => (p && !p.gone ? [i] : [])).indexOf(s.seat)
    const due = s.status === 'playing' ? room!.at + s.limitMs - s.elapsedMs + (s.side === s.seat ? 80 : 700 + queue * 600) : nextAt !== null ? nextAt + 80 + queue * 600 : null
    if (due === null) return
    const t = setTimeout(() => void tickPoker(id).then(accept, fail), Math.max(400, due - Date.now()))
    return () => clearTimeout(t)
  }, [room])
  const send = useCallback(async (a: Pick<Act, 'move' | 'to'>) => {
    const now = latest.current
    if (!now) return
    const act: Act = { ...a, hand: now.hand, step: now.step }
    setSending(true); setRefused('')
    // Kept until it arrives or the table has moved on; the server plays it once however often it comes.
    while (alive.current && latest.current!.hand === act.hand && latest.current!.step === act.step && latest.current!.status === 'playing') {
      try { accept(await actPoker(id, act)); break } catch (e) {
        if (e instanceof RoomError && !e.retry) { setRefused(e.message); break }
        fail(e)
        await new Promise((r) => setTimeout(r, 1500))
      }
    }
    if (alive.current) setSending(false)
  }, [id, accept, fail])
  return { room, fatal, offline, accept, send, sending, refused }
}

function RoomView({ id }: { id: string }) {
  const { href } = useNav()
  const { room, fatal, offline, accept, send, sending, refused } = useTable(id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ranks, setRanks] = useState(false)
  const [wanted, setWanted] = useState<number | null>(null), sitting = useRef<HTMLDivElement>(null)
  const s = room?.s, me = s?.seat ?? null
  const shown = useReveal(s)
  const says = useTalk(s?.says, me === null ? null : String(me))
  const myTurn = s?.status === 'playing' && me !== null && s.side === me && !!s.can

  // Sounds: one's turn, a card or a bet on the table, the end of a hand.
  const before = useRef<PokerRoom | null>(null)
  useEffect(() => {
    const b = before.current; before.current = s ?? null
    if (!s || !b || (s.hand === b.hand && s.step === b.step && s.status === b.status)) return
    if (s.status === 'playing') play(myTurn ? 'good' : s.board.length !== b.board.length || s.hand !== b.hand ? 'capture' : 'move')
  }, [s])
  const ended = s?.status === 'between' && s.result && shown === null ? s.hand : 0
  const heard = useRef<number | null>(null)
  useEffect(() => { if (!s) return; if (ended && heard.current !== null && heard.current !== ended) play('end'); if (ended || heard.current === null) heard.current = ended }, [ended, !!s])
  useEffect(() => {
    if (!myTurn) return
    const title = document.title
    document.title = 'Đến lượt bạn | Poker | Ô Cờ'
    return () => { document.title = title }
  }, [myTurn])

  const mine = me !== null, dealtTo = s?.status === 'playing' ? s.seats.filter((p) => p?.dealt).length * 2 : 0
  const deal = useDeal(s ? s.hand : null, dealtTo)
  // Says so when a seat was given to somebody else, as opposed to left.
  const had = useRef(false), [lost, setLost] = useState(false)
  useEffect(() => { if (mine) { had.current = true; setLost(false) } else if (s && had.current) { had.current = false; setLost(true) } }, [mine, !!s])
  const bar = useRef<HTMLDivElement>(null)
  useWayBack(`${POKER_PATH}/phong/${id}`, (mine || !!s?.hosting) && !fatal, !!s || !!fatal)
  useHere(id, s?.hosting && !fatal)
  const account = s?.book.find((b) => b.me)
  useEffect(() => {
    if (!s || !account || !account.hands || s.status === 'playing') return
    pokerStore.recordTable({ id: s.id, at: new Date().toISOString(), hands: account.hands, net: account.net, names: s.book.filter((b) => !b.me && b.hands > 0).map((b) => b.name) })
  }, [s?.hand, s?.status, account?.net])

  // The journal follows one hand after another, and never tells the end before the table has shown it.
  const done = !s ? 0 : s.status === 'playing' || shown !== null ? s.hand - 1 : s.hand, dealt = !!account?.hands, hands = useHands().filter((h) => h.room === id)
  useEffect(() => {
    if (!dealt || done <= lastKept(id)) return
    let here = true, t = 0
    const ask = (tries: number) => void pokerHands(id, lastKept(id)).then((l) => keepHands(id, l.filter((h) => h.hand <= done)), () => { if (here && tries) t = window.setTimeout(() => ask(tries - 1), 4000) })
    ask(3)
    return () => { here = false; clearTimeout(t) }
  }, [done, dealt])

  // Older hands come as one scrolls: everything of one's own is in the journal already, the rest is asked for.
  const past = useMemo(() => (!s ? [] : shown === null ? s.past : s.past.filter((p) => p.hand < s.hand)), [s, shown])
  const older = usePast(past, useCallback((before: number) => pokerPast(id, before), [id]))

  useEffect(() => { if (wanted !== null) sitting.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [wanted])
  useEffect(() => { if (me !== null) scrollTo({ top: 0, behavior: 'smooth' }) }, [me])

  const door = useDoor({ s, seated: mine, open: true, host: s && s.host !== null && s.host !== me ? s.seats[s.host]?.name : undefined, room: 'bàn', accept, join: (at) => joinPoker(id, settings.get().name.trim(), at) })

  if (fatal) return <Gone why={fatal} room="bàn" />
  if (!s) return <Opening offline={offline} room="bàn" />

  const attempt = async (work: () => Promise<PokerRoom>) => {
    setBusy(true); setError('')
    try { accept(await work()) } catch (e) { setError(message(e)) }
    setBusy(false)
  }
  const path = `${POKER_PATH}/phong/${id}`, here = s.seats.filter(Boolean).length, seat = me === null ? null : s.seats[me]!
  const waiting = s.status === 'waiting', others = s.seats.flatMap((p, i) => (p && !p.gone && i !== me ? [{ seat: i, name: p.name }] : [])), host = others.find((p) => p.seat === s.host)?.name
  const set = { start: s.start, big: s.big, turn_ms: s.turnMs, ...s.setup }
  const join = (at: number | null) => { bar.current?.focus({ preventScroll: true }); setWanted(null); void attempt(() => (mine ? joinPoker(id, '', at) : door.enter(at))) }
  // Somebody without a name is asked for one first; the seat stays chosen meanwhile.
  const choose = (at: number) => {
    if (busy) return
    if (me !== null || settings.get().name.trim() || wanted === at) return join(at)
    setWanted(at); sitting.current?.querySelector('input')?.focus({ preventScroll: true })
  }
  const leave = <LeaveRoom s={s} seated={mine} others={others} room="bàn" busy={busy} leave={async () => { had.current = false; accept(await leavePoker(id)) }} />
  const rules = <p className="quiet">Buy-in {chips(s.start)} chip, blinds {chips(s.big / 2)}/{chips(s.big)}, {s.turnMs / 1000} giây mỗi lượt.</p>
  const troubles = <>{error && <p className="notice bad" role="alert">{error}</p>}{refused && <p className="notice bad" role="alert">{refused}</p>}{offline && <p className="notice bad" role="status">Mất kết nối. Đang nối lại, bàn vẫn được giữ.</p>}</>

  const invite = <Invite s={s} quiet={!waiting || here > 1} path={path} text="Vào chơi poker với mình nhé" />

  const over = s.status === 'between' && shown === null, broke = !!seat && seat.stack === 0 && !(s.status === 'playing' && seat.live) && shown === null
  const own = new Set(hands.map((h) => h.hand)), log = [...hands.filter((h) => h.hand >= older.floor || !older.list.length).map((h) => ({ hand: h.hand, h })), ...older.list.filter((p) => !own.has(p.hand)).map((p) => ({ hand: p.hand, p }))].sort((a, b) => b.hand - a.hand)
  return (
    <div className={`play poker${waiting || !mine ? ' choosing' : ''}`}>
      <div className="play-board">
        <PokerTable s={s} at={room.at} shown={shown} says={says} deal={deal} pick={mine && !waiting ? undefined : choose} asked={door.at} wanted={wanted}
          note={!waiting ? undefined : !mine ? 'Chọn một ghế để ngồi' : here > 1 ? (s.hosting ? 'Sẵn sàng chia bài' : 'Chờ chủ bàn chia bài') : 'Đang chờ người thứ hai'} />
        <div className="bar" ref={bar} tabIndex={-1}>
          <div className="said" role="status">
            {myTurn && <span className="unseen">Đến lượt bạn. {s.can!.call ? `Call ${chips(s.can!.call)} chip` : 'Bạn được check'}</span>}
            {over && s.result && <Outcome s={s} />}
            {shown !== null && <p>All-in rồi, đang lật nốt bài chung…</p>}
            {s.status === 'playing' && !myTurn && s.side !== null && !deal && <p>Đang chờ {s.seats[s.side]?.name}</p>}
            {deal === 'fly' && <p>Đang chia bài…</p>}
            {over && !broke && s.nextMs === null && <p>Đang chờ đủ hai người còn chip để chia ván sau.</p>}
          </div>
          {myTurn && deal !== 'fly' && <>{(s.lapses ?? 0) > 0 && <p className="quiet" role="alert">Lượt trước bạn hết giờ. Hết giờ lần nữa thì bạn sẽ sit out từ ván sau.</p>}<Actions key={`${s.hand}-${s.step}`} s={s} busy={sending} send={(a) => { bar.current?.focus({ preventScroll: true }); void send(a) }} /></>}
          {broke && <><p>Bạn hết chip rồi.</p><button className="btn primary" disabled={busy} onClick={() => void attempt(() => refillPoker(id))}>Rebuy {chips(s.start)} chip</button></>}
          {seat?.away && !broke && <><p>Bạn đang sit out{s.status === 'playing' && seat.live ? ' từ ván sau' : ''}.</p><button className="btn primary" disabled={busy} onClick={() => void attempt(() => restPoker(id, false))}>Quay lại chơi</button></>}
          {over && !broke && s.nextMs !== null && <NextHand ms={s.nextMs} since={room.at} />}
          {(mine || s.hosting) && waiting && <div className="sit">
            {here > 1 && !s.hosting && <p role="status">Đang chờ {host ?? 'chủ bàn'} bấm chia bài.</p>}
            {here > 1 && s.hosting && <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => startPoker(id))}>Chia bài</button>}
            {here < 2 && <p>Cần thêm ít nhất một người, gửi link này nhé.</p>}
            {here < 8 && mine && invite}
            <Closing ms={s.closesMs} since={room.at} room="bàn" />
          </div>}
          {!mine && !door.asking && <div className="sit" ref={sitting}>
            {waiting && host && <p><strong>{host} mời bạn chơi poker</strong></p>}
            {wanted !== null && <p role="status">Bạn đã chọn ghế {wanted + 1}. Ghi tên rồi bấm nút bên dưới.</p>}
            <NameField />
            <button className={wanted === null ? 'btn' : 'btn primary big'} disabled={busy} onClick={() => join(wanted)}>{busy ? 'Đang vào…' : wanted === null ? 'Ngồi ghế bất kỳ' : 'Ngồi vào bàn'}</button>
          </div>}
        </div>
        {troubles}
        {door.bar}
      </div>
      <aside className="play-side">
        {me === null && <p className="notice">{waiting ? 'Bạn đang xem. Muốn chơi thì chạm vào một ghế trống trên bàn. Trước ván đầu bạn vẫn đổi chỗ được.' : `${lost ? 'Bàn đã đầy mà bạn vắng mặt, nên ghế của bạn được nhường cho người khác. ' : ''}Bạn đang xem, bài úp của mọi người không hiện ở đây. Muốn chơi từ ván sau thì chạm vào một ghế trống. ${here}/8 ghế đã có người.`}</p>}
        <HostPanel s={s} seated={mine} others={others} room="bàn" playing={!waiting} accept={accept} fields={TABLE} value={{ start: set.start, big: set.big, turn: set.turn_ms / 1000 }} pack={(v) => v} />
        {s.voice && me !== null && <Voice s={s} accept={accept} topic={s.voice!} name={s.seats[me]?.name ?? ''} />}
        {mine && <Talk onSay={(c) => sayIn<PokerRoom>(id, c).then(accept)} />}
        {waiting ? <>{rules}<p className="quiet">Mã bàn: <strong>{id}</strong>. Bắt đầu rồi vẫn vào thêm được.</p></> : <section><h2>Lãi lỗ buổi này</h2>
          <ul className="book">{[...s.book].map((b) => ({ ...b, net: b.net - (shown !== null && b.seat !== null ? wonIn(s, b.seat) : 0) })).sort((a, b) => b.net - a.net).map((b, i) => <li key={i} className={b.me ? 'me' : ''}><span>{b.name}{b.me ? ' (bạn)' : ''}</span><small>{b.hands} ván{b.seat === null ? ', đã rời' : ''}</small><Net n={b.net} /></li>)}</ul>
        </section>}
        <button className="btn" aria-expanded={ranks} onClick={() => setRanks(!ranks)}>{ranks ? 'Đóng hand rankings' : 'Xem hand rankings'}</button>
        {ranks && <HandRanks english />}
        {log.length > 0 && <section><h2>{hands.length ? 'Nhật ký' : 'Các ván vừa rồi'}</h2>
          {hands.length > 0 && <p className="quiet">Chạm vào ván để xem lại. Bài của người khác chỉ có khi showdown.</p>}
          <LongList label="Các ván đã chơi" more={older.more} busy={older.busy} onMore={older.next}>{log.map((x) => ('h' in x ? <HandRow key={x.hand} h={x.h} /> : <li key={x.hand}><small>Ván {x.hand}</small><span>{x.p.won.map((w) => `${w.name} ${chips(w.amount)}${w.kind === null ? '' : ` (${POKER_KINDS[w.kind]})`}`).join(', ')}</span></li>))}</LongList>
          {hands.length > 0 && <a href={href('/nhat-ky')}>Mở cả nhật ký</a>}
        </section>}
        {mine && <BetLevels />}
        <MotionNotice what="bài không bay ra bàn lúc chia" />
        {(mine || s.hosting) && <div className="row">{mine && !waiting && !seat!.away && <button className="btn" disabled={busy} onClick={() => void attempt(() => restPoker(id, true))}>Sit out từ ván sau</button>}{leave}</div>}
        {(mine || s.hosting) && !(waiting && mine && here < 8) && <Share s={s} path={path} text="Vào chơi poker với mình nhé" about="Người mới vào chơi từ ván sau. Người xem không thấy bài úp của ai." />}
        <p className="quiet">Chip chỉ là điểm trong app, không quy ra tiền.</p>
      </aside>
    </div>
  )
}

const STEPS: [string, string][] = [
  ['Blinds', 'Hai người ngồi sau dealer (nút D) đặt trước một ít chip, gọi là small blind và big blind. Chỉ có hai người thì dealer đặt small blind.'],
  ['Preflop', 'Mỗi người được hai lá riêng chỉ mình thấy (hole cards), rồi lần lượt chọn fold, call hay raise.'],
  ['Flop', 'Ba lá chung được lật giữa bàn cho mọi người dùng. Bet thêm một vòng.'],
  ['Turn và river', 'Lật thêm lá thứ tư (turn), rồi lá thứ năm (river). Sau mỗi lá lại có một vòng bet.'],
  ['Showdown', 'Ai còn lại thì ngửa bài. Mỗi người chọn năm lá đẹp nhất trong bảy lá, tay to nhất ăn pot. Nếu mọi người khác đã fold thì người cuối cùng ăn luôn, không phải ngửa bài.'],
]
const WORDS: [string, string][] = [
  ['Fold', 'Bỏ ván này, chip đã đặt thì để lại trong pot.'], ['Check', 'Chưa ai bet thì được qua lượt mà không mất gì.'], ['Call', 'Đặt cho bằng mức cao nhất.'],
  ['Bet, raise', 'Bet là đặt chip đầu tiên của vòng. Raise là đặt cao hơn, ít nhất phải thêm bằng lần tăng trước.'], ['3-bet, 4-bet', 'Raise lại một lần raise gọi là 3-bet, raise thêm lần nữa là 4-bet. Preflop thì big blind tính là lần bet đầu.'],
  ['All-in', 'Đẩy hết chip. Sau đó không phải quyết định gì nữa, chờ tới showdown.'], ['Side pot', 'Người all-in ít chip chỉ ăn được phần mình call nổi (main pot). Phần dư thành side pot cho những người còn lại.'],
  ['Rebuy, sit out', 'Hết chip thì rebuy một stack mới. Sit out là nghỉ vài ván mà vẫn giữ ghế.'],
]
export function PokerGuide() {
  const { href } = useNav()
  return (
    <div className="page guide">
      <h1>Cách chơi poker</h1>
      <p>Đây là kiểu Texas Hold'em. Bạn thắng khi có bài to nhất lúc so bài, hoặc khi mọi người khác đã fold.</p>
      <section className="panel"><h2>Một ván diễn ra thế nào</h2><ol className="steps-list">{STEPS.map(([t, d]) => <li key={t}><strong>{t}</strong><p>{d}</p></li>)}</ol></section>
      <section className="panel"><h2>Bài nào to hơn</h2><p>Từ mạnh nhất tới yếu nhất. Cùng loại thì so số lớn hơn, chất không phân cao thấp. Bằng hẳn nhau thì chia đôi (split pot).</p><HandRanks english /></section>
      <section className="panel"><h2>Các action và thuật ngữ</h2><dl className="words">{WORDS.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl></section>
      <a className="btn primary big" href={href('/ban-be')}>Mở bàn với bạn bè</a>
    </div>
  )
}

const WHICH = [{ value: 'all', label: 'Tất cả' }, { value: 'won', label: 'Ván thắng' }, { value: 'lost', label: 'Ván thua' }, { value: 'open', label: 'Có showdown' }]
const FITS: Record<string, (h: Kept) => boolean> = { all: () => true, won: (h) => netOf(h) > 0, lost: (h) => netOf(h) < 0, open: (h) => h.result.showdown }
export function PokerJournal() {
  const { href } = useNav()
  const all = useHands()
  const [which, setWhich] = useState('all')
  const [limit, setLimit] = useState(30)
  const fit = all.filter(FITS[which]!), list = fit.slice(0, limit)
  // One heading for each evening at a table.
  const days: { key: string; at: string; who: string; hands: Kept[] }[] = []
  for (const h of list) {
    const at = new Date(h.at).toLocaleDateString('vi-VN'), key = `${h.room} ${at}`, group = days.find((d) => d.key === key)
    if (group) group.hands.push(h)
    else days.push({ key, at, who: [...new Set(all.filter((x) => x.room === h.room).flatMap((x) => x.names.filter((n, i) => n && i !== x.seat)))].join(', '), hands: [h] })
  }
  return (
    <div className="page profile journal">
      <h1>Nhật ký poker</h1>
      <p>Mọi ván bạn được chia bài, đúng như bạn đã thấy ở bàn. Bài của người khác chỉ hiện khi có showdown.</p>
      {!all.length ? <p>Chưa có ván nào. <a href={href('/ban-be')}>Mở bàn với bạn bè</a>.</p> : <>
        <Choice label="Xem" value={which} onChange={(v) => { setWhich(v); setLimit(30) }} options={WHICH} />
        {!fit.length && <p>Không có ván nào như vậy.</p>}
        {days.map((d) => <section key={d.key} className="panel"><h2>{d.at}</h2><p className="quiet">Chơi với {d.who || 'bạn bè'}</p><ul className="past">{d.hands.map((h) => <HandRow key={h.hand} h={h} when={new Date(h.at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} />)}</ul></section>)}
        {fit.length > limit && <button className="btn" onClick={() => setLimit(limit + 30)}>Xem thêm</button>}
        <p className="quiet">Nhật ký nằm trên trình duyệt này và giữ 400 ván gần nhất.</p>
      </>}
    </div>
  )
}

export function PokerProfile() {
  const { href } = useNav()
  const list = useStoreOf(pokerStore, (s) => s.tables)
  const [limit, setLimit] = useState(20)
  const sum = (of: (t: (typeof list)[number]) => number) => list.reduce((n, t) => n + of(t), 0)
  return (
    <div className="page profile">
      <h1>Hồ sơ poker</h1>
      <section className="panel">
        <h2>Các buổi đã chơi</h2>
        {!list.length ? <p>Chưa có buổi nào. <a href={href('/ban-be')}>Mở bàn với bạn bè</a>.</p> : <>
          <ul className="wins"><li><span>Buổi</span><strong>{list.length}</strong><small>{sum((t) => t.hands)} ván</small></li><li><span>Buổi có lãi</span><strong>{list.filter((t) => t.net > 0).length}</strong><small>trên {list.length} buổi</small></li><li><span>Lãi lỗ chung</span><strong>{signed(sum((t) => t.net))}</strong><small>chip</small></li></ul>
          <ul className="book">{list.slice(0, limit).map((t) => <li key={t.id}><span>{t.names.join(', ') || 'Bạn bè'}</span><small>{t.hands} ván, {new Date(t.at).toLocaleDateString('vi-VN')}</small><Net n={t.net} /></li>)}</ul>
        </>}
        {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 20)}>Xem thêm</button>}
      </section>
      <SettingsPanel note="Lãi lỗ chỉ lưu trên trình duyệt này. Xóa dữ liệu trình duyệt là mất."><BetLevels /></SettingsPanel>
    </div>
  )
}
