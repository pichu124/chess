import { useEffect, useRef, useState } from 'react'
import { Account, Arrange, Clock, Mat, Points, Reveal, Sitters, type Sitter, troubles, useReveal } from '../components/BinhMat'
import { PayBox, lastPay } from '../components/BinhPay'
import { Buddy } from '../components/Buddy'
import { Talk, useTalk } from '../components/Talk'
import { Voice } from '../components/Voice'
import { Choice, ConfirmButton } from '../components/bits'
import { type Lay, type Pay, WHITES, samePay, settle, whiteOf } from '../lib/binh'
import { onlineReady, sayIn } from '../lib/online'
import { type BinhRoom, binhState, createBinh, joinBinh, layBinh, leaveBinh, payBinh, readyBinh, restBinh, startBinh, tickBinh } from '../lib/onlineBinh'
import { BINH_PATH, replaceWith } from '../lib/route'
import { play } from '../lib/sound'
import { useGame, useNav } from '../lib/sport'
import { binhStore, store as settings } from '../lib/store'
import { useSync } from '../lib/useSync'
import { LayBar, Rules, verdict } from './Binh'
import { FriendsPage, Invite, NameField, WatchLink, message } from './Online'

export function BinhFriends() {
  const { go } = useNav()
  const [turn, setTurn] = useState(90)
  const [hints, setHints] = useState(1)
  const [pay, setPay] = useState<Pay>(lastPay)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const create = async () => {
    setBusy(true); setError('')
    try { go(`/phong/${(await createBinh(turn, !!hints, pay)).id}`) } catch (e) { setError(message(e)); setBusy(false) }
  }
  return (
    <FriendsPage>
      <h1>Mở phòng bài binh</h1>
      <p>Cho 2 đến 4 người, không cần tài khoản. Máy chủ chia bài nên không ai xem trước được bài của nhau.</p>
      <Choice label="Thời gian xếp bài" value={turn} onChange={setTurn} options={[{ value: 60, label: '1 phút' }, { value: 90, label: '1 phút rưỡi' }, { value: 180, label: '3 phút' }]} />
      <Choice label="Nút gợi ý xếp bài" value={hints} onChange={setHints} options={[{ value: 1, label: 'Có' }, { value: 0, label: 'Không' }]} />
      <PayBox live pay={pay} onSave={setPay} />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <button className="btn primary big" disabled={busy} onClick={() => void create()}>{busy ? 'Đang mở phòng…' : 'Mở phòng'}</button>
    </FriendsPage>
  )
}

export function BinhRoomPage({ id, watch }: { id: string; watch: boolean }) {
  const right = useGame().id === 'binh'
  useEffect(() => { if (!right) replaceWith(`${BINH_PATH}/phong/${id}${watch ? '/xem' : ''}`) }, [right, id])
  if (!right) return null
  return onlineReady ? <RoomView key={id} id={id} watch={watch} /> : <BinhFriends />
}

function RoomView({ id, watch }: { id: string; watch: boolean }) {
  const { href } = useNav()
  const { room, latest, fatal, offline, accept, fail } = useSync(id, binhState)
  const s = room?.s, mine = s?.seat != null, account = s?.book.find((b) => b.me)
  useEffect(() => {
    const here = `${BINH_PATH}/phong/${id}`
    if (mine && settings.get().room !== here) settings.update(() => ({ room: here }))
    if (!mine && (s || fatal) && settings.get().room === here) settings.update(() => ({ room: '' }))
  }, [mine, !!s, fatal])
  useEffect(() => {
    if (account?.hands) binhStore.recordTable({ id, at: new Date().toISOString(), hands: account.hands, net: account.net, names: s!.book.filter((b) => !b.me).map((b) => b.name || 'Một người') })
  }, [account?.hands, account?.net])
  if (fatal) return <div className="page narrow"><Buddy size={120} mood="oops" /><h1>Không vào được phòng</h1><p>{fatal}</p><a className="btn primary" href={href('/ban-be')}>Mở phòng mới</a></div>
  if (!s) return <div className="page narrow"><Buddy size={120} mood="think" /><h1>Đang mở phòng…</h1>{offline && <p className="notice bad">Không kết nối được máy chủ. Đang thử lại.</p>}</div>
  return <Room s={s} at={room!.at} watch={watch} offline={offline} accept={accept} fail={fail} latest={latest} />
}

function Room({ s, at, watch, offline, accept, fail, latest }: { s: BinhRoom; at: number; watch: boolean; offline: boolean; accept: (s: BinhRoom) => void; fail: (e: unknown) => void; latest: { current: BinhRoom | null } }) {
  const { id, seat: me } = s, own = me === null ? null : s.seats[me]!
  const says = useTalk(s.says, me === null ? null : String(me))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [wanted, setWanted] = useState<number | null>(null)
  const [asking, setAsking] = useState(false)
  // What this person has laid out so far. It belongs to one hand.
  const [draft, setDraft] = useState<{ hand: number; lay: Lay } | null>(null)
  const sitting = useRef<HTMLDivElement>(null), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const waiting = s.status === 'waiting', playing = s.status === 'playing', between = s.status === 'between'
  const [step, skip] = useReveal(between ? s.hand : 0), ended = between && step > 3
  const lay = draft?.hand === s.hand ? draft.lay : s.cards, laying = playing && !!own?.dealt && !!s.cards && !!lay, white = laying ? whiteOf(s.cards!, s.pay) : null
  const people = s.seats.filter(Boolean).length, account = s.book.find((b) => b.me)

  // The server has no clock of its own: whoever sits here says that a time is up, one after another.
  useEffect(() => {
    if (me === null || waiting || (between && s.nextMs === null)) return
    const queue = s.seats.flatMap((p, i) => (p && !p.away ? [i] : [])).indexOf(me), wait = (queue < 0 ? 4 : queue) * 700, passed = Date.now() - at
    const due = Math.max(300, (playing ? s.turnMs + 1700 - s.elapsedMs : s.nextMs! + 100) - passed + wait)
    const t = setTimeout(() => void tickBinh(id).then(accept, fail), due)
    return () => clearTimeout(t)
  }, [s])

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
  const join = (x: number | null) => { setWanted(null); void attempt(() => joinBinh(id, settings.get().name.trim(), x)) }
  // Somebody without a name is asked for one first; the seat stays chosen meanwhile.
  const choose = (x: number) => {
    if (busy) return
    if (me !== null || settings.get().name.trim() || wanted === x) return join(x)
    setWanted(x); sitting.current?.querySelector('input')?.focus({ preventScroll: true })
  }
  const path = `${BINH_PATH}/phong/${id}`, invite = <Invite quiet={!waiting || people > 1} path={path} text="Vào chơi bài binh với mình nhé" />, host = s.seats.find(Boolean)?.name
  return (
    <div className="play binh">
      <div className="play-board">
        <Sitters seats={seats} me={me} says={says} busy={busy} wanted={wanted} onSit={!watch && (me === null || waiting) ? choose : undefined} />
        <Mat className={between ? 'open' : ''}>
          {between && r ? <Reveal lays={r.laid} pay={s.pay} names={names} seats={[0, 1, 2, 3]} me={mine} step={step} />
            : laying ? <Arrange key={s.hand} pay={s.pay} lay={white?.lay ?? lay!} locked={own!.done || busy} onLay={(l) => setDraft({ hand: s.hand, lay: l })} />
            : <div className="bi-quiet"><Buddy size={92} mood={playing ? 'think' : 'happy'} /><p>{waiting ? (people < 2 ? 'Cần ít nhất hai người để chia bài' : `${people} người đã ngồi vào chiếu`) : playing ? 'Mọi người đang xếp bài' : ''}</p></div>}
        </Mat>
        <div className="bar">
          {playing && <Clock ms={s.turnMs - s.elapsedMs} since={at} onEnd={late} />}
          {laying && !own!.done && <LayBar lay={lay!} pay={s.pay} dealt={s.cards!} hints={s.hints} busy={busy} onLay={(l) => setDraft({ hand: s.hand, lay: l })} onDone={() => void hand(lay!, true)} />}
          {laying && own!.done && <><p role="status">{white ? <><strong>Tới trắng: {WHITES[white.kind].name}!</strong> Chờ mọi người xếp xong.</> : 'Bạn đã nộp bài. Chờ mọi người xếp xong.'}</p>{!white && <button className="btn" disabled={busy} onClick={() => void hand(lay!, false)}>Xếp lại</button>}</>}
          {playing && own && !own.dealt && <p role="status">Bạn vào từ ván sau nhé.</p>}
          {between && !ended && <button className="btn" onClick={skip}>Mở hết luôn</button>}
          {ended && <>
            {mine !== null && <p className="bi-verdict" role="status">{verdict(result!.net[mine]!)}</p>}
            {mine !== null && r!.auto[mine] && <p className="quiet">Bạn hết giờ nên app đã xếp hộ.</p>}
            {own && !own.away && s.nextMs !== null && (own.ready ? <p className="quiet">Chờ mọi người xem xong.</p> : <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => readyBinh(id, s.hand))}>Ván tiếp</button>)}
            {s.nextMs !== null ? <Clock label="Ván sau trong" ms={s.nextMs} since={at} /> : <p role="status">Cần ít nhất hai người để chia ván sau.</p>}
          </>}
          {own?.away && <><p>{(s.lapses ?? 0) > 1 ? 'Bạn hết giờ hai ván liền nên app cho bạn nghỉ.' : 'Bạn đang nghỉ.'}</p><button className="btn primary" disabled={busy} onClick={() => void attempt(() => restBinh(id, false))}>Chơi tiếp</button></>}
          {waiting && me !== null && <div className="sit">
            {people > 1 ? <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => startBinh(id))}>Chia bài</button> : <p>Gửi link này cho bạn bè nhé.</p>}
            {people < 4 && invite}
          </div>}
          {me === null && !watch && <div className="sit" ref={sitting}>
            {waiting && host && <p><strong>{host} mời bạn chơi bài binh</strong></p>}
            <p role="status">{wanted !== null ? `Bạn chọn chỗ ${wanted + 1}. Ghi tên rồi bấm nút bên dưới.` : people < 4 ? 'Chạm vào một chỗ trống để ngồi.' : 'Chiếu đã đủ 4 người. Bạn xem ở đây, có chỗ trống thì vào.'}</p>
            {people < 4 && <><NameField /><button className={wanted === null ? 'btn' : 'btn primary big'} disabled={busy} onClick={() => join(wanted)}>{busy ? 'Đang vào…' : wanted === null ? 'Ngồi chỗ bất kỳ' : 'Ngồi vào chiếu'}</button></>}
          </div>}
        </div>
        {error && <p className="notice bad" role="alert">{error}</p>}
        {offline && <p className="notice bad" role="status">Mất kết nối. Đang nối lại, bài của bạn vẫn được giữ.</p>}
      </div>
      <aside className="play-side">
        {ended && mine !== null && <section><h2>Ván {s.hand}</h2><Account lays={r!.laid} pay={s.pay} names={names} me={mine} /></section>}
        {me === null && watch && <p className="notice">{waiting ? 'Khi có người bấm chia bài, ván sẽ tự hiện ra ở đây.' : 'Bạn đang xem chiếu này. Bài chỉ hiện khi mọi người cùng mở.'}</p>}
        {me !== null && <Voice topic={id} name={s.seats[me]?.name ?? ''} />}
        {me !== null && <Talk onSay={(c) => sayIn<BinhRoom>(id, c).then(accept)} />}
        {s.book.length > 0 && (ended || !between) && <section><h2>Tổng điểm</h2><ul className="book">{s.book.map((b, i) => <li key={i}><span>{b.me ? 'Bạn' : b.name || 'Một người'}</span><small>{b.hands} ván</small><Points n={b.net} /></li>)}</ul></section>}
        {s.past.length > 0 && (ended || !between) && <section><h2>Các ván trước</h2><ul className="past">{s.past.map((p) => <li key={p.hand}><span>Ván {p.hand}</span><span>{p.net.map((x, i) => <span key={i}>{i > 0 && ', '}{x.name || 'Một người'} <Points n={x.net} /></span>)}</span></li>)}</ul></section>}
        {waiting && <p className="quiet">{s.turnMs / 1000} giây xếp bài, {s.hints ? 'có' : 'không có'} nút gợi ý. Mã phòng: <strong>{id}</strong>.</p>}
        <PayBox pay={s.nextPay} note={samePay(s.pay, s.nextPay) ? undefined : `${s.payBy || 'Có người'} vừa đổi, dùng từ ván sau.`} onSave={me === null ? undefined : savePay} />
        <Rules pay={s.pay} />
        {own && <div className="row">{!own.away && !waiting && <button className="btn" disabled={busy} onClick={() => void attempt(() => restBinh(id, true))}>{playing && own.dealt ? 'Nghỉ từ ván sau' : 'Nghỉ một lát'}</button>}<ConfirmButton confirm="Chắc chắn rời phòng?" disabled={busy} onConfirm={() => void attempt(() => leaveBinh(id))}>Rời phòng</ConfirmButton></div>}
        {me !== null && !waiting && people < 4 && (asking ? <div className="panel watch"><p>Ai mở link này ngồi vào chỗ trống được, và chơi từ ván sau.</p>{invite}</div> : <div className="row"><button className="btn" onClick={() => setAsking(true)}>Mời thêm người chơi</button></div>)}
        {me !== null && <WatchLink path={path} called="bài binh" about="Ai mở link này cũng xem được chiếu, nhưng không thấy bài trước khi mọi người cùng mở." />}
      </aside>
    </div>
  )
}
