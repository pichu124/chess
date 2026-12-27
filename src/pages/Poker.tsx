import { useCallback, useEffect, useRef, useState } from 'react'
import { Buddy } from '../components/Buddy'
import { HandRanks, PlayingCard } from '../components/Cards'
import { HandRow, Net } from '../components/PokerHand'
import { PokerTable, showdownHand, useReveal, wonIn } from '../components/PokerTable'
import { Talk, useTalk } from '../components/Talk'
import { Voice } from '../components/Voice'
import { Choice, ConfirmButton } from '../components/bits'
import { type Kept, keepHands, lastKept, useHands } from '../lib/journal'
import { onlineReady, sayIn } from '../lib/online'
import { type Act, KINDS, type PokerRoom, RoomError, actPoker, cards, chips, createPoker, handName, joinPoker, leavePoker, netOf, pokerHands, pokerState, refillPoker, restPoker, sizes, startPoker, tickPoker } from '../lib/poker'
import { POKER_PATH, replaceWith } from '../lib/route'
import { play } from '../lib/sound'
import { useGame, useNav } from '../lib/sport'
import { pokerStore, store as settings, useSettings, useStoreOf } from '../lib/store'
import { useSync } from '../lib/useSync'
import { FriendsPage, Invite, NameField, WatchLink, message } from './Online'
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

export function PokerFriends() {
  const { go } = useNav()
  const [start, setStart] = useState(1000)
  const [big, setBig] = useState(10)
  const [turn, setTurn] = useState(30)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const create = async () => {
    setBusy(true); setError('')
    try { go(`/phong/${(await createPoker(start, big, turn)).id}`) } catch (e) { setError(message(e)); setBusy(false) }
  }
  return (
    <FriendsPage>
      <h1>Mở bàn poker</h1>
      <p>Bàn cho 2 đến 8 người, không cần tài khoản. Chip chỉ là điểm trong app, ai hết thì xin thêm.</p>
      <Choice label="Chip lúc vào bàn" value={start} onChange={setStart} options={[500, 1000, 2000, 5000].map((value) => ({ value, label: chips(value) }))} />
      <Choice label="Mức mù (nhỏ/lớn)" value={big} onChange={setBig} options={[2, 10, 20, 50].map((value) => ({ value, label: `${value / 2}/${value}` }))} />
      <Choice label="Thời gian mỗi lượt" value={turn} onChange={setTurn} options={[15, 30, 60].map((value) => ({ value, label: `${value} giây` }))} />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <button className="btn primary big" disabled={busy} onClick={() => void create()}>{busy ? 'Đang mở bàn…' : 'Mở bàn'}</button>
    </FriendsPage>
  )
}

export function PokerRoomPage({ id, watch }: { id: string; watch: boolean }) {
  const right = useGame().id === 'poker'
  useEffect(() => { if (!right) replaceWith(`${POKER_PATH}/phong/${id}${watch ? '/xem' : ''}`) }, [right, id])
  if (!right) return null
  return onlineReady ? <RoomView key={id} id={id} watch={watch} /> : <PokerFriends />
}

/** What to do on one's turn. A bet is chosen first and sent with a second press, so nobody goes all in by accident. */
function Actions({ s, busy, send }: { s: PokerRoom; busy: boolean; send: (a: Pick<Act, 'move' | 'to'>) => void }) {
  const { call, min, max } = s.can!
  const [at, setAt] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const unit = Math.max(1, s.big / 2), all = s.seats[s.seat!]!.stack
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
        <div className="quick">{sizes(s).map((x) => <button key={x.label} type="button" className="btn" aria-pressed={at === x.to} onClick={() => setAt(x.to)}>{x.label}</button>)}</div>
        {steps > 0 && <input type="range" aria-label="Mức tố" aria-valuetext={`${chips(at)} chip`} min={0} max={steps} value={Math.ceil((at - min) / unit)} onChange={(e) => setAt(Math.min(max, min + Number(e.target.value) * unit))} />}
        <div className="acts-row">
          <button className="btn" onClick={() => setAt(null)}>Quay lại</button>
          <button className="btn primary" disabled={busy} onClick={() => send({ move: 'raise', to: at })}>{at === max ? `Tất tay ${chips(all)}` : s.level ? `Tố lên ${chips(at)}` : `Tố ${chips(at)}`}</button>
        </div>
      </div>
    )
  }
  return (
    <div className="acts">
      <div className="acts-row">
        {call === 0 ? <ConfirmButton confirm="Bỏ thật?" disabled={busy} onConfirm={() => send({ move: 'fold' })}>Bỏ bài</ConfirmButton> : <button className="btn" disabled={busy} onClick={() => send({ move: 'fold' })}>Bỏ bài</button>}
        {call === 0 ? <button className="btn primary" disabled={busy} onClick={() => send({ move: 'check' })}>Xem</button>
          : <button className="btn primary" disabled={busy} onClick={() => send({ move: 'call' })}>{call === all ? 'Tất tay' : 'Theo'} {chips(call)}</button>}
        {min !== null && <button className="btn" disabled={busy} onClick={() => setAt(min)}>Tố</button>}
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
      {winners.map((i) => { const h = showdownHand(s, i); return <p key={i}><strong>{name(i)} thắng {chips(r.won[i]!)} chip</strong>{h ? `, ${handName(h)}` : ', mọi người khác đã bỏ bài'}</p> })}
      {r.pots.length > 1 && <p className="quiet">{r.pots.map((p, i) => `${i ? (r.pots.length > 2 ? `Hũ phụ ${i}` : 'Hũ phụ') : 'Hũ chính'} ${chips(p.amount)}: ${p.winners.map(name).join(', ')}`).join('. ')}.</p>}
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
  // The server has no clock of its own: whoever has the table open says that a time is up, one after another.
  useEffect(() => {
    if (!s || s.seat === null) return
    const queue = s.seats.flatMap((p, i) => (p && !p.gone ? [i] : [])).indexOf(s.seat)
    const due = s.status === 'playing' ? s.limitMs - s.elapsedMs + (s.side === s.seat ? 80 : 700 + queue * 600) : s.status === 'between' && s.nextMs !== null ? s.nextMs + 80 + queue * 600 : null
    if (due === null) return
    const t = setTimeout(() => void tickPoker(id).then(accept, fail), Math.max(400, due - (Date.now() - room!.at)))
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

function RoomView({ id, watch }: { id: string; watch: boolean }) {
  const { href } = useNav()
  const { room, fatal, offline, accept, send, sending, refused } = useTable(id)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ranks, setRanks] = useState(false)
  const [asking, setAsking] = useState(false)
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

  const mine = me !== null
  // Says so when a seat was given to somebody else, as opposed to left.
  const had = useRef(false), [lost, setLost] = useState(false)
  useEffect(() => { if (mine) { had.current = true; setLost(false) } else if (s && had.current) { had.current = false; setLost(true) } }, [mine, !!s])
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const here = `${POKER_PATH}/phong/${id}`
    if (mine && settings.get().room !== here) settings.update(() => ({ room: here }))
    if (!mine && (s || fatal) && settings.get().room === here) settings.update(() => ({ room: '' }))
  }, [mine, !!s, fatal])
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

  useEffect(() => { if (wanted !== null) sitting.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [wanted])
  useEffect(() => { if (me !== null) scrollTo({ top: 0, behavior: 'smooth' }) }, [me])

  if (fatal) return <div className="page narrow"><Buddy size={120} mood="oops" /><h1>Không vào được bàn</h1><p>{fatal}</p><a className="btn primary" href={href('/ban-be')}>Mở bàn mới</a></div>
  if (!s) return <div className="page narrow"><Buddy size={120} mood="think" /><h1>Đang mở bàn…</h1>{offline && <p className="notice bad">Không kết nối được máy chủ. Đang thử lại.</p>}</div>

  const attempt = async (work: () => Promise<PokerRoom>) => {
    setBusy(true); setError('')
    try { accept(await work()) } catch (e) { setError(message(e)) }
    setBusy(false)
  }
  const path = `${POKER_PATH}/phong/${id}`, here = s.seats.filter(Boolean).length, seat = me === null ? null : s.seats[me]!
  const waiting = s.status === 'waiting', host = s.seats.find(Boolean)?.name
  const join = (at: number | null) => { bar.current?.focus({ preventScroll: true }); setWanted(null); void attempt(() => joinPoker(id, settings.get().name.trim(), at)) }
  // Somebody without a name is asked for one first; the seat stays chosen meanwhile.
  const choose = (at: number) => {
    if (busy) return
    if (me !== null || settings.get().name.trim() || wanted === at) return join(at)
    setWanted(at); sitting.current?.querySelector('input')?.focus({ preventScroll: true })
  }
  const leave = <ConfirmButton confirm="Chắc chắn rời bàn?" disabled={busy} onConfirm={() => { had.current = false; void attempt(() => leavePoker(id)) }}>Rời bàn</ConfirmButton>
  const rules = <p className="quiet">Mỗi người vào với {chips(s.start)} chip, mù {chips(s.big / 2)}/{chips(s.big)}, {s.turnMs / 1000} giây mỗi lượt.</p>
  const troubles = <>{error && <p className="notice bad" role="alert">{error}</p>}{refused && <p className="notice bad" role="alert">{refused}</p>}{offline && <p className="notice bad" role="status">Mất kết nối. Đang nối lại, bàn vẫn được giữ.</p>}</>

  const invite = <Invite quiet={!waiting || here > 1} path={path} text="Vào chơi poker với mình nhé" />

  const over = s.status === 'between' && shown === null, broke = !!seat && seat.stack === 0 && !(s.status === 'playing' && seat.live) && shown === null
  const past = shown === null ? s.past : s.past.slice(1)
  const recent = [...hands.slice(0, 10).map((h) => ({ hand: h.hand, h })), ...past.filter((p) => !hands.some((h) => h.hand === p.hand)).map((p) => ({ hand: p.hand, p }))].sort((a, b) => b.hand - a.hand).slice(0, 10)
  return (
    <div className={`play poker${waiting || (!mine && !watch) ? ' choosing' : ''}`}>
      <div className="play-board">
        <PokerTable s={s} at={room.at} shown={shown} says={says} pick={watch || (mine && !waiting) ? undefined : choose} wanted={wanted}
          note={!waiting ? undefined : watch ? 'Bàn chưa bắt đầu' : !mine ? 'Chọn một ghế để ngồi' : here > 1 ? 'Sẵn sàng chia bài' : 'Đang chờ người thứ hai'} />
        <div className="bar" ref={bar} tabIndex={-1}>
          <div className="said" role="status">
            {myTurn && <span className="unseen">Đến lượt bạn. {s.can!.call ? `Theo hết ${chips(s.can!.call)} chip` : 'Bạn được xem mà không mất chip'}</span>}
            {over && s.result && <Outcome s={s} />}
            {shown !== null && <p>Không ai cược thêm được nữa. Đang lật bài…</p>}
            {s.status === 'playing' && !myTurn && s.side !== null && <p>Đang chờ {s.seats[s.side]?.name}</p>}
            {over && !broke && s.nextMs === null && <p>Đang chờ đủ hai người còn chip để chia ván sau.</p>}
          </div>
          {myTurn && <>{(s.lapses ?? 0) > 0 && <p className="quiet" role="alert">Lượt trước bạn hết giờ. Hết giờ lần nữa thì bạn sẽ nghỉ từ ván sau.</p>}<Actions key={`${s.hand}-${s.step}`} s={s} busy={sending} send={(a) => { bar.current?.focus({ preventScroll: true }); void send(a) }} /></>}
          {broke && <><p>Bạn hết chip rồi.</p><button className="btn primary" disabled={busy} onClick={() => void attempt(() => refillPoker(id))}>Xin thêm {chips(s.start)} chip</button></>}
          {seat?.away && !broke && <><p>Bạn đang nghỉ{s.status === 'playing' && seat.live ? ' từ ván sau' : ''}.</p><button className="btn primary" disabled={busy} onClick={() => void attempt(() => restPoker(id, false))}>Quay lại chơi</button></>}
          {over && !broke && s.nextMs !== null && <NextHand ms={s.nextMs} since={room.at} />}
          {mine && waiting && <div className="sit">
            {here > 1 && <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => startPoker(id))}>Chia bài</button>}
            {here < 2 && <p>Cần thêm ít nhất một người, gửi link này nhé.</p>}
            {here < 8 && invite}
          </div>}
          {!mine && !watch && <div className="sit" ref={sitting}>
            {waiting && host && <p><strong>{host} mời bạn chơi poker</strong></p>}
            {wanted !== null && <p role="status">Bạn đã chọn ghế {wanted + 1}. Ghi tên rồi bấm nút bên dưới.</p>}
            <NameField />
            <button className={wanted === null ? 'btn' : 'btn primary big'} disabled={busy} onClick={() => join(wanted)}>{busy ? 'Đang vào…' : wanted === null ? 'Ngồi ghế bất kỳ' : 'Ngồi vào bàn'}</button>
          </div>}
        </div>
        {troubles}
      </div>
      <aside className="play-side">
        {me === null && <p className="notice">{waiting ? (watch ? 'Khi có người bấm chia bài, ván sẽ tự hiện ra ở đây.' : 'Chạm vào một ghế trống trên bàn để ngồi. Trước ván đầu bạn vẫn đổi chỗ được.') : watch ? 'Bạn đang xem bàn này. Bài úp của mọi người không hiện ở đây.' : `${lost ? 'Bàn đã đầy mà bạn vắng mặt, nên ghế của bạn được nhường cho người khác. ' : ''}Chạm vào một ghế trống để chơi từ ván sau. ${here}/8 ghế đã có người.`}</p>}
        {me !== null && <Voice topic={id} name={s.seats[me]?.name ?? ''} />}
        {mine && <Talk onSay={(c) => sayIn<PokerRoom>(id, c).then(accept)} />}
        {waiting ? <>{rules}<p className="quiet">Mã bàn: <strong>{id}</strong>. Bắt đầu rồi vẫn vào thêm được.</p></> : <section><h2>Lãi lỗ buổi này</h2>
          <ul className="book">{[...s.book].map((b) => ({ ...b, net: b.net - (shown !== null && b.seat !== null ? wonIn(s, b.seat) : 0) })).sort((a, b) => b.net - a.net).map((b, i) => <li key={i} className={b.me ? 'me' : ''}><span>{b.name}{b.me ? ' (bạn)' : ''}</span><small>{b.hands} ván{b.seat === null ? ', đã rời' : ''}</small><Net n={b.net} /></li>)}</ul>
        </section>}
        <button className="btn" aria-expanded={ranks} onClick={() => setRanks(!ranks)}>{ranks ? 'Đóng thứ tự bài' : 'Bài nào to hơn?'}</button>
        {ranks && <HandRanks />}
        {recent.length > 0 && <section><h2>{hands.length ? 'Nhật ký' : 'Các ván vừa rồi'}</h2>
          {hands.length > 0 && <p className="quiet">Chạm vào ván để xem lại. Bài của người khác chỉ có khi họ mở bài.</p>}
          <ul className="past">{recent.map((x) => ('h' in x ? <HandRow key={x.hand} h={x.h} /> : <li key={x.hand}><small>Ván {x.hand}</small><span>{x.p.won.map((w) => `${w.name} ${chips(w.amount)}${w.kind === null ? '' : ` (${KINDS[w.kind]})`}`).join(', ')}</span></li>))}</ul>
          {hands.length > 0 && <a href={href('/nhat-ky')}>Mở cả nhật ký</a>}
        </section>}
        {mine && <div className="row">{!waiting && !seat!.away && <button className="btn" disabled={busy} onClick={() => void attempt(() => restPoker(id, true))}>Nghỉ từ ván sau</button>}{leave}</div>}
        {mine && !waiting && here < 8 && (asking ? <div className="panel watch"><p>Ai mở link này cũng ngồi vào chơi được từ ván sau.</p>{invite}</div> : <div className="row"><button className="btn" onClick={() => setAsking(true)}>Mời thêm người chơi</button></div>)}
        {mine && <WatchLink path={path} called="poker" about="Ai mở link này cũng xem được bàn, nhưng không thấy bài úp của ai và không đặt cược được." />}
        <p className="quiet">Chip chỉ là điểm trong app, không quy ra tiền.</p>
      </aside>
    </div>
  )
}

const STEPS: [string, string][] = [
  ['Mù', 'Hai người ngồi sau người chia (nút D) đặt trước một ít chip, gọi là mù nhỏ và mù lớn. Chỉ có hai người thì người chia đặt mù nhỏ.'],
  ['Hai lá riêng', 'Mỗi người được hai lá chỉ mình thấy, rồi lần lượt chọn bỏ bài, theo hay tố.'],
  ['Ba lá chung', 'Ba lá được lật giữa bàn cho mọi người dùng chung. Cược thêm một vòng.'],
  ['Lá thứ tư, lá thứ năm', 'Lật thêm từng lá, sau mỗi lá lại cược một vòng.'],
  ['So bài', 'Ai còn lại thì ngửa bài. Mỗi người chọn năm lá đẹp nhất trong bảy lá, tay to nhất ăn hũ. Nếu mọi người khác đã bỏ thì người cuối cùng ăn luôn, không phải ngửa bài.'],
]
const WORDS: [string, string][] = [
  ['Bỏ bài', 'Thôi ván này, chip đã đặt thì để lại trong hũ.'], ['Xem', 'Không ai cược thêm thì được qua lượt mà không mất gì.'], ['Theo', 'Đặt cho bằng mức cao nhất.'],
  ['Tố', 'Đặt cao hơn để ép người khác theo hoặc bỏ. Mỗi lần tố ít nhất phải bằng lần tố trước.'], ['Tất tay', 'Đẩy hết chip. Sau đó không phải quyết định gì nữa, chờ tới lúc so bài.'],
  ['Hũ phụ', 'Người tất tay ít chip chỉ ăn được phần mình theo nổi. Phần dư thành hũ riêng cho những người còn lại.'],
]
export function PokerGuide() {
  const { href } = useNav()
  return (
    <div className="page guide">
      <h1>Cách chơi poker</h1>
      <p>Đây là kiểu Texas Hold'em. Bạn thắng khi có bài to nhất lúc so bài, hoặc khi mọi người khác đã bỏ.</p>
      <section className="panel"><h2>Một ván diễn ra thế nào</h2><ol className="steps-list">{STEPS.map(([t, d]) => <li key={t}><strong>{t}</strong><p>{d}</p></li>)}</ol></section>
      <section className="panel"><h2>Bài nào to hơn</h2><p>Từ mạnh nhất tới yếu nhất. Cùng loại thì so số lớn hơn, chất không phân cao thấp. Bằng hẳn nhau thì chia đôi.</p><HandRanks /></section>
      <section className="panel"><h2>Các nút trên bàn</h2><dl className="words">{WORDS.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl></section>
      <a className="btn primary big" href={href('/ban-be')}>Mở bàn với bạn bè</a>
    </div>
  )
}

const WHICH = [{ value: 'all', label: 'Tất cả' }, { value: 'won', label: 'Ván thắng' }, { value: 'lost', label: 'Ván thua' }, { value: 'open', label: 'Có so bài' }]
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
      <p>Mọi ván bạn được chia bài, đúng như bạn đã thấy ở bàn. Bài của người khác chỉ hiện khi họ mở bài lúc so bài.</p>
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
      <SettingsPanel note="Lãi lỗ chỉ lưu trên trình duyệt này. Xóa dữ liệu trình duyệt là mất." />
    </div>
  )
}
