import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Account, Arrange, Clock, Mat, Points, Reveal, Sitters, type Sitter, troubles, useReveal } from '../components/BinhMat'
import { type PastHand, PastRow, pastHand } from '../components/BinhPast'
import { PayBox, lastPay } from '../components/BinhPay'
import { Buddy } from '../components/Buddy'
import { useDeal } from '../components/Deal'
import { useDoor } from '../components/Door'
import { Closing, type Field, Fields, Gone, HostPanel, LeaveRoom, Opening, type Values } from '../components/Host'
import { LongList, usePast } from '../components/LongList'
import { Talk, useTalk } from '../components/Talk'
import { Voice } from '../components/Voice'
import { MotionNotice } from '../components/bits'
import { opened, useHere, useWayBack } from '../lib/host'
import { type Lay, type Pay, WHITES, samePay, settle, whiteOf } from '../lib/binh'
import { onlineReady, sayIn } from '../lib/online'
import { type BinhRoom, binhPast, binhState, createBinh, joinBinh, layBinh, leaveBinh, payBinh, readyBinh, restBinh, startBinh, tickBinh } from '../lib/onlineBinh'
import { BINH_PATH, replaceWith } from '../lib/route'
import { play } from '../lib/sound'
import { useGame, useNav } from '../lib/sport'
import { binhStore, store as settings } from '../lib/store'
import { useDue, useSync } from '../lib/useSync'
import { BinhDeal, LayBar, Rules, verdict } from './Binh'
import { FriendsPage, Invite, NameField, Share, message } from './Online'

const ROOM: Field[] = [
  { key: 'turn', label: 'Thời gian xếp bài', options: [{ value: 60, label: '1 phút' }, { value: 90, label: '1 phút rưỡi' }, { value: 180, label: '3 phút' }] },
  { key: 'hints', label: 'Nút gợi ý xếp bài', options: [{ value: 1, label: 'Có' }, { value: 0, label: 'Không' }] },
]
export function BinhFriends() {
  const { go } = useNav()
  const [set, setSet] = useState<Values>({ turn: 90, hints: 1 })
  const [pay, setPay] = useState<Pay>(lastPay)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const create = async () => {
    setBusy(true); setError('')
    try { go(`/phong/${await opened(createBinh(+set.turn!, !!set.hints, pay))}`) } catch (e) { setError(message(e)); setBusy(false) }
  }
  return (
    <FriendsPage>
      <h1>Mở phòng bài binh</h1>
      <p>Cho 2 đến 4 người, không cần tài khoản. Máy chủ chia bài nên không ai xem trước được bài của nhau. Bạn là chủ phòng: bạn duyệt ai vào chơi, bấm chia bài và chỉnh cài đặt.</p>
      <Fields of={ROOM} value={set} onChange={setSet} />
      <PayBox live pay={pay} onSave={setPay} />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <button className="btn primary big" disabled={busy} onClick={() => void create()}>{busy ? 'Đang mở phòng…' : 'Mở phòng'}</button>
    </FriendsPage>
  )
}

export function BinhRoomPage({ id }: { id: string }) {
  const right = useGame().id === 'binh'
  useEffect(() => { if (!right) replaceWith(`${BINH_PATH}/phong/${id}`) }, [right, id])
  if (!right) return null
  return onlineReady ? <RoomView key={id} id={id} /> : <BinhFriends />
}

function RoomView({ id }: { id: string }) {
  const { room, latest, fatal, offline, accept, fail } = useSync(id, binhState)
  const s = room?.s, mine = s?.seat != null, account = s?.book.find((b) => b.me)
  useWayBack(`${BINH_PATH}/phong/${id}`, (mine || !!s?.hosting) && !fatal, !!s || !!fatal)
  useHere(id, s?.hosting && !fatal)
  useEffect(() => {
    if (account?.hands) binhStore.recordTable({ id, at: new Date().toISOString(), hands: account.hands, net: account.net, names: s!.book.filter((b) => !b.me).map((b) => b.name || 'Một người') })
  }, [account?.hands, account?.net])
  if (fatal) return <Gone why={fatal} />
  if (!s) return <Opening offline={offline} />
  return <Room s={s} at={room!.at} offline={offline} accept={accept} fail={fail} latest={latest} />
}

function Room({ s, at, offline, accept, fail, latest }: { s: BinhRoom; at: number; offline: boolean; accept: (s: BinhRoom) => void; fail: (e: unknown) => void; latest: { current: BinhRoom | null } }) {
  const { id, seat: me } = s, own = me === null ? null : s.seats[me]!
  const says = useTalk(s.says, me === null ? null : String(me))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [wanted, setWanted] = useState<number | null>(null)
  // What this person has laid out so far. It belongs to one hand.
  const [draft, setDraft] = useState<{ hand: number; lay: Lay } | null>(null)
  const sitting = useRef<HTMLDivElement>(null), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const waiting = s.status === 'waiting', playing = s.status === 'playing', between = s.status === 'between'
  const inHand = (i: number) => (playing ? !!s.seats[i]?.dealt : between && !!s.result?.laid[i]), deal = useDeal(s.hand, [0, 1, 2, 3].filter(inHand).length * 13)
  const [step, skip] = useReveal(between && deal !== 'fly' ? s.hand : 0), ended = between && step > 3
  const lay = draft?.hand === s.hand ? draft.lay : s.cards, laying = playing && !!own?.dealt && !!s.cards && !!lay, white = laying ? whiteOf(s.cards!, s.pay) : null
  const people = s.seats.filter(Boolean).length, account = s.book.find((b) => b.me)

  const nextAt = useDue(`${s.hand}`, between ? s.nextMs : null, at)
  // The server has no clock of its own: whoever sits here says that a time is up, one after another.
  useEffect(() => {
    if (me === null || waiting || (between && s.nextMs === null)) return
    const queue = s.seats.flatMap((p, i) => (p && !p.away ? [i] : [])).indexOf(me), wait = (queue < 0 ? 4 : queue) * 700
    const due = Math.max(300, (playing ? at + s.turnMs + 1700 - s.elapsedMs : nextAt! + 100) - Date.now() + wait)
    const t = setTimeout(() => void tickBinh(id).then(accept, fail), due)
    return () => clearTimeout(t)
  }, [s])

  // The hand just played joins the list once the table has seen the end of it.
  const recent = useMemo(() => s.past.filter((p) => !between || ended || p.hand < s.hand).map((p): PastHand => (ended && p.hand === s.hand && s.result ? pastHand({ hand: s.hand, names: s.result.names, net: s.result.net, laid: s.result.laid, pay: s.pay }) : p)), [s, ended])
  const older = usePast(recent, useCallback((before: number) => binhPast(id, before).then((l) => l.map(pastHand)), [id]))

  const attempt = async (work: () => Promise<BinhRoom>) => {
    setBusy(true); setError('')
    try { accept(await work()) } catch (e) { setError(message(e)) }
    if (alive.current) setBusy(false)
  }
  const savePay = async (p: Pay) => { setError(''); try { accept(await payBinh(id, p)) } catch (e) { setError(message(e)); throw e } }
  const hand = (l: Lay, done: boolean) => attempt(() => layBinh(id, s.hand, l, done))
  // Out of time: what lies there is handed in as it is. Rows in the wrong order are left to the server, which puts them right.
  const late = () => { const now = latest.current; if (laying && !own!.done && now?.hand === s.hand && now.status === 'playing' && !troubles(lay!).length) void hand(lay!, true) }

  const toMe = laying && !own!.done
  useEffect(() => {
    if (!toMe) return
    play('good')
    const title = document.title
    document.title = 'Xếp bài thôi | Bài binh | Ô Cờ'
    return () => { document.title = title }
  }, [toMe, s.hand])
  useEffect(() => { if (me !== null) scrollTo({ top: 0, behavior: 'smooth' }) }, [me])
  useEffect(() => { if (wanted !== null) sitting.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [wanted])

  // Seats change hands between two games, so the hand just shown keeps the names it was played with.
  const r = s.result, was = (i: number) => !!own && i === me && !!r && r.names[i] === own.name && !!account?.hands
  const mine = between && me !== null && r?.laid[me] && was(me) ? me : null
  const names = r ? r.names.map((n, i) => (i === mine ? 'Bạn' : n || `Người ${i + 1}`)) : [], result = r ? settle(r.laid, s.pay) : null
  const seen = useRef(ended)
  useEffect(() => { if (ended && !seen.current) play(mine === null ? 'end' : result!.net[mine]! > 0 ? 'good' : result!.net[mine]! < 0 ? 'bad' : 'end'); seen.current = ended }, [ended])

  const total = (i: number) => { const b = s.book.find((x) => x.seat === i); return !b ? 0 : between && !ended && r?.laid[i] ? b.net - r.net[i]! : b.net }
  const seats = s.seats.map((p, i): Sitter | null => p && {
    name: p.name || `Người ${i + 1}`, away: p.away || p.gone, total: s.hand ? total(i) : undefined, ready: playing ? p.done : p.ready,
    note: p.gone ? 'Đã rời' : p.away ? 'Đang nghỉ' : playing ? (!p.dealt ? 'Chờ ván sau' : p.done ? 'Xếp xong' : 'Đang xếp') : ended && p.ready ? 'Sẵn sàng' : undefined,
  })
  const door = useDoor({ s, seated: me !== null, open: people < 4 || s.seats.some((p) => p?.away), host: s.host !== null && s.host !== me ? s.seats[s.host]?.name || undefined : undefined, accept, join: (x) => joinBinh(id, settings.get().name.trim(), x) })
  const join = (x: number | null) => { setWanted(null); void attempt(() => (me !== null ? joinBinh(id, '', x) : door.enter(x))) }
  // Somebody without a name is asked for one first; the seat stays chosen meanwhile.
  const choose = (x: number) => {
    if (busy) return
    if (me !== null || settings.get().name.trim() || wanted === x) return join(x)
    setWanted(x); sitting.current?.querySelector('input')?.focus({ preventScroll: true })
  }
  const path = `${BINH_PATH}/phong/${id}`, invite = <Invite s={s} quiet={!waiting || people > 1} path={path} text="Vào chơi bài binh với mình nhé" />
  const others = s.seats.flatMap((p, i) => (p && !p.gone && i !== me ? [{ seat: i, name: p.name || `Người ${i + 1}` }] : [])), host = others.find((p) => p.seat === s.host)?.name, set = { turn_ms: s.turnMs, hints: s.hints, ...s.setup }
  return (
    <div className="play binh">
      <div className={`play-board${deal === 'fly' ? ' dealing' : deal ? ' turning' : ''}`}>
        {deal === 'fly' && <BinhDeal key={s.hand} seats={[0, 1, 2, 3].filter(inHand)} me={me} />}
        <Sitters seats={seats} me={me} says={says} busy={busy} wanted={wanted} onSit={(me === null && !s.left) || waiting ? choose : undefined} asked={door.at} />
        <Mat className={between ? 'open' : ''}>
          {between && r ? <Reveal lays={r.laid} pay={s.pay} names={names} seats={[0, 1, 2, 3]} me={mine} step={step} />
            : laying ? <Arrange key={s.hand} pay={s.pay} lay={white?.lay ?? lay!} locked={own!.done || busy} onLay={(l) => setDraft({ hand: s.hand, lay: l })} />
            : <div className="bi-quiet"><Buddy size={92} mood={playing ? 'think' : 'happy'} /><p>{waiting ? (people < 2 ? 'Cần ít nhất hai người để chia bài' : `${people} người đã ngồi vào chiếu`) : playing ? 'Mọi người đang xếp bài' : ''}</p></div>}
        </Mat>
        <div className="bar">
          {playing && <Clock ms={s.turnMs - s.elapsedMs} since={at} onEnd={late} />}
          {deal === 'fly' && <p role="status">Đang chia bài…</p>}
          {laying && !own!.done && deal !== 'fly' && <LayBar lay={lay!} pay={s.pay} dealt={s.cards!} hints={s.hints} busy={busy} onLay={(l) => setDraft({ hand: s.hand, lay: l })} onDone={() => void hand(lay!, true)} />}
          {laying && own!.done && <><p role="status">{white ? <><strong>Tới trắng: {WHITES[white.kind].name}!</strong> Chờ mọi người xếp xong.</> : 'Bạn đã nộp bài. Chờ mọi người xếp xong.'}</p>{!white && <button className="btn" disabled={busy} onClick={() => void hand(lay!, false)}>Xếp lại</button>}</>}
          {playing && own && !own.dealt && <p role="status">Bạn vào từ ván sau nhé.</p>}
          {between && !ended && deal !== 'fly' && <button className="btn" onClick={skip}>Mở hết luôn</button>}
          {ended && <>
            {mine !== null && <p className="bi-verdict" role="status">{verdict(result!.net[mine]!)}</p>}
            {mine !== null && r!.auto[mine] && <p className="quiet">Bạn hết giờ nên app đã xếp hộ.</p>}
            {own && !own.away && s.nextMs !== null && (own.ready ? <p className="quiet">Chờ mọi người xem xong.</p> : <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => readyBinh(id, s.hand))}>Ván tiếp</button>)}
            {s.nextMs !== null ? <Clock label="Ván sau trong" ms={s.nextMs} since={at} /> : <p role="status">Cần ít nhất hai người để chia ván sau.</p>}
          </>}
          {own?.away && <><p>{(s.lapses ?? 0) > 1 ? 'Bạn hết giờ hai ván liền nên app cho bạn nghỉ.' : 'Bạn đang nghỉ.'}</p><button className="btn primary" disabled={busy} onClick={() => void attempt(() => restBinh(id, false))}>Chơi tiếp</button></>}
          {waiting && (me !== null || s.hosting) && <div className="sit">
            {people > 1 && !s.hosting ? <p role="status">Đang chờ {host ?? 'chủ phòng'} bấm chia bài.</p> : people > 1 ? <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => startBinh(id))}>Chia bài</button> : <p>Gửi link này cho bạn bè nhé.</p>}
            {people < 4 && me !== null && invite}
            <Closing ms={s.closesMs} since={at} />
          </div>}
          {s.left && <><p role="status">Bạn đã rời ván này. Bài của bạn vẫn được tính khi mọi người mở.</p><button className="btn primary" disabled={busy} onClick={() => void attempt(() => door.enter(null))}>Quay lại chơi</button></>}
          {me === null && !s.left && !door.asking && <div className="sit" ref={sitting}>
            {waiting && host && <p><strong>{host} mời bạn chơi bài binh</strong></p>}
            <p role="status">{wanted !== null ? `Bạn chọn chỗ ${wanted + 1}. Ghi tên rồi bấm nút bên dưới.` : people < 4 ? 'Chạm vào một chỗ trống để ngồi.' : 'Chiếu đã đủ 4 người. Bạn xem ở đây, có chỗ trống thì vào.'}</p>
            {people < 4 && <><NameField /><button className={wanted === null ? 'btn' : 'btn primary big'} disabled={busy} onClick={() => join(wanted)}>{busy ? 'Đang vào…' : wanted === null ? 'Ngồi chỗ bất kỳ' : 'Ngồi vào chiếu'}</button></>}
          </div>}
        </div>
        {error && <p className="notice bad" role="alert">{error}</p>}
        {door.bar}
        {offline && <p className="notice bad" role="status">Mất kết nối. Đang nối lại, bài của bạn vẫn được giữ.</p>}
      </div>
      <aside className="play-side">
        {ended && mine !== null && <section><h2>Ván {s.hand}</h2><Account lays={r!.laid} pay={s.pay} names={names} me={mine} /></section>}
        {me === null && <p className="notice">{waiting ? 'Bạn đang xem. Chủ phòng bấm chia bài là ván hiện ra ở đây.' : 'Bạn đang xem chiếu này. Bài chỉ hiện khi mọi người cùng mở.'}</p>}
        <HostPanel s={s} seated={me !== null} others={others} playing={!waiting} accept={accept} fields={ROOM} value={{ turn: +set.turn_ms / 1000, hints: set.hints ? 1 : 0 }} pack={(v) => ({ turn: v.turn, hints: !!v.hints })} />
        {s.voice && me !== null && <Voice s={s} accept={accept} topic={s.voice!} name={s.seats[me]?.name ?? ''} />}
        {me !== null && <Talk onSay={(c) => sayIn<BinhRoom>(id, c).then(accept)} />}
        {s.book.length > 0 && (ended || !between) && <section><h2>Tổng điểm</h2><ul className="book">{s.book.map((b, i) => <li key={i}><span>{b.me ? 'Bạn' : b.name || 'Một người'}</span><small>{b.hands} ván</small><Points n={b.net} /></li>)}</ul></section>}
        {older.list.length > 0 && <section><h2>Các ván trước</h2><p className="quiet">Chạm vào ván để xem lại bài mọi người.</p><LongList label="Các ván trước" more={older.more} busy={older.busy} onMore={older.next}>{older.list.map((p) => <PastRow key={p.hand} h={p} load={() => binhPast(id, p.hand + 1).then((l) => l.find((x) => x.hand === p.hand))} />)}</LongList></section>}
        {waiting && <p className="quiet">{s.turnMs / 1000} giây xếp bài, {s.hints ? 'có' : 'không có'} nút gợi ý. Mã phòng: <strong>{id}</strong>.</p>}
        <PayBox pay={s.nextPay} note={samePay(s.pay, s.nextPay) ? undefined : `${s.payBy || 'Có người'} vừa đổi, dùng từ ván sau.`} onSave={s.hosting ? savePay : undefined} />
        <Rules pay={s.pay} />
        <MotionNotice what="bài không bay ra chiếu lúc chia" />
        {(own || s.hosting) && <div className="row">{own && !own.away && !waiting && <button className="btn" disabled={busy} onClick={() => void attempt(() => restBinh(id, true))}>{playing && own.dealt ? 'Nghỉ từ ván sau' : 'Nghỉ một lát'}</button>}<LeaveRoom s={s} seated={me !== null} others={others} busy={busy} leave={async () => accept(await leaveBinh(id))} /></div>}
        {(me !== null || s.hosting) && !(waiting && me !== null && people < 4) && <Share s={s} path={path} text="Vào chơi bài binh với mình nhé" about="Người mới vào chơi từ ván sau. Người xem không thấy bài trước khi mọi người cùng mở." />}
      </aside>
    </div>
  )
}
