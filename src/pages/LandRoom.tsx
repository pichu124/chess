import { useCallback, useEffect, useRef, useState } from 'react'
import { Asked, useDoor } from '../components/Door'
import { Closing, type Field, Fields, Gone, HostPanel, LeaveRoom, Opening, type Values } from '../components/Host'
import { Countdown } from '../components/HorseBoard'
import { House } from '../components/LandArt'
import { LandBoard, type Picking } from '../components/LandBoard'
import { Deeds, Drop, Flights, Hand, Heap, OfferBox, Prices, Trade } from '../components/LandHand'
import { LongList, usePast } from '../components/LongList'
import { Bubble, Talk, useTalk } from '../components/Talk'
import { Voice } from '../components/Voice'
import { PaceChoice } from '../components/bits'
import { opened, useHere, useWayBack } from '../lib/host'
import { COST, type LandRoom, MAP, SEATS, SEAT_NAMES, type Seat, covers, homeSpots, left, roadSpots, tell, townSpots, victims } from '../lib/land'
import { RoomError, onlineReady, sayIn } from '../lib/online'
import { type Act, actLand, createLand, joinLand, landPast, landState, leaveLand, startLand, tickLand } from '../lib/onlineLand'
import { LAND_PATH, replaceWith } from '../lib/route'
import { play } from '../lib/sound'
import { useGame, useNav } from '../lib/sport'
import { landStore, store as settings } from '../lib/store'
import { useGrip } from '../lib/useGrip'
import { useLand } from '../lib/useLand'
import { useSync } from '../lib/useSync'
import { HowTo, LandFinish } from './Land'
import { FriendsPage, Invite, NameField, Share, message } from './Online'

const ROOM: Field[] = [
  { key: 'goal', label: 'Bao nhiêu điểm thì thắng', options: [{ value: 7, label: '7 điểm, ván ngắn' }, { value: 10, label: '10 điểm, đúng luật' }, { value: 12, label: '12 điểm, ván dài' }] },
  { key: 'board', label: 'Xếp đảo', options: [{ value: 1, label: 'Cân bằng' }, { value: 2, label: 'Ngẫu nhiên hẳn' }, { value: 3, label: 'Đảo mẫu cho người mới' }] },
  { key: 'turn', label: 'Thời gian mỗi lượt', options: [60, 90, 120, 180].map((value) => ({ value, label: `${value} giây` })) },
]
export function LandFriends() {
  const { go } = useNav()
  const [set, setSet] = useState<Values>({ goal: 10, board: 1, turn: 120 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const create = async () => {
    setBusy(true); setError('')
    try { go(`/phong/${await opened(createLand(+set.turn!, +set.goal!, +set.board!))}`) } catch (e) { setError(message(e)); setBusy(false) }
  }
  return (
    <FriendsPage>
      <h1>Mở đảo mới</h1>
      <p>Hay nhất là 3 hoặc 4 người, 2 người cũng chơi được. Không cần tài khoản. Bạn là chủ phòng: bạn duyệt ai vào chơi, bấm bắt đầu và chỉnh cài đặt.</p>
      <Fields of={ROOM} value={set} onChange={setSet} />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <button className="btn primary big" disabled={busy} onClick={() => void create()}>{busy ? 'Đang mở phòng…' : 'Mở phòng'}</button>
    </FriendsPage>
  )
}

export function LandRoomPage({ id }: { id: string }) {
  const right = useGame().id === 'land'
  useEffect(() => { if (!right) replaceWith(`${LAND_PATH}/phong/${id}`) }, [right, id])
  if (!right) return null
  return onlineReady ? <RoomView key={id} id={id} /> : <LandFriends />
}

function RoomView({ id }: { id: string }) {
  const { room, latest, fatal, offline, accept, fail } = useSync(id, landState)
  const s = room?.s, mine = s?.seat != null
  useWayBack(`${LAND_PATH}/phong/${id}`, (mine || !!s?.hosting) && !fatal, !!s || !!fatal)
  useHere(id, s?.hosting && !fatal)
  if (fatal) return <Gone why={fatal} />
  if (!s) return <Opening offline={offline} />
  return <Table key={s.game} s={s} at={room!.at} offline={offline} accept={accept} fail={fail} latest={latest} />
}

type Tool = 'road' | 'home' | 'town' | 'trade'
function Table({ s: live, at, offline, accept, fail, latest }: { s: LandRoom; at: number; offline: boolean; accept: (s: LandRoom) => void; fail: (e: unknown) => void; latest: { current: LandRoom | null } }) {
  const show = useLand(live), s = show.s, { id } = s, me = live.seat, idle = show.idle, [grips, grip] = useGrip()
  const says = useTalk(live.says, me === null ? null : String(me))
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [wanted, setWanted] = useState<Seat | null>(null)
  const [tool, setTool] = useState<Tool | null>(null)
  const [chosen, setChosen] = useState<number | null>(null)
  const sitting = useRef<HTMLDivElement>(null), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const playing = s.status === 'playing', waiting = s.status === 'waiting', over = s.status === 'over', myTurn = playing && me === s.side && idle
  /** Whoever sits there now, and who played the game that has just ended. */
  const sits = useCallback((x: Seat) => (x === me ? 'Bạn' : s.seats[x]?.name || (over && s.result?.names[x]) || `Máy ${SEAT_NAMES[x]!.toLowerCase()}`), [me, s])
  const f = over ? s.finish : null, was = f ? f.seat as Seat | null : me
  const name = useCallback((x: Seat) => (!f ? sits(x) : x === was ? 'Bạn' : f.names[x] || `Máy ${SEAT_NAMES[x]!.toLowerCase()}`), [sits, f, was])

  // Counted from when everything was shown, so that news arriving meanwhile does not start the wait again.
  const rest = useRef(0)
  useEffect(() => { rest.current = Date.now() }, [s.step])
  // The server has no clock of its own: whoever sits here says that a machine is to move or a time is up, one after another.
  useEffect(() => {
    if (!playing || me === null || !idle || sending) return
    const queue = SEATS.filter((x) => s.seats[x] && !s.seats[x]!.bot && !s.seats[x]!.away).indexOf(me), wait = queue < 0 ? 3 : queue
    const passed = s.elapsedMs + Date.now() - at, held = s.seats[s.side], machine = s.phase !== 'drop' && (!held || held.bot || held.away)
    const due = machine ? Math.max(0, 900 + wait * 1500 - (Date.now() - rest.current), 750 - passed) : Math.max(400, s.limitMs - passed + (me === s.side ? 80 : 900 + wait * 700))
    const t = setTimeout(() => void tickLand(id, s.step).then(accept, fail), due)
    return () => clearTimeout(t)
  }, [s, idle, sending])

  /** Kept until it arrives or `still` says that it no longer matters; the server does it once however often it comes. */
  const send = useCallback(async (act: Act, step: number, still: (now: LandRoom) => boolean = (now) => now.step === step) => {
    setSending(true); setError('')
    while (alive.current && latest.current?.status === 'playing' && still(latest.current)) {
      try { accept(await actLand(id, step, act)); break } catch (e) {
        if (e instanceof RoomError && !e.retry) { setError(e.message); break }
        fail(e)
        await new Promise((r) => setTimeout(r, 1500))
      }
    }
    if (alive.current) setSending(false)
  }, [accept, fail])
  const act = (a: Act) => { setChosen(null); setTool(null); void send(a, s.step) }
  const attempt = async (work: () => Promise<LandRoom>) => {
    setBusy(true); setError('')
    try { accept(await work()) } catch (e) { setError(message(e)) }
    if (alive.current) setBusy(false)
  }

  useEffect(() => { setChosen(null); setTool(null) }, [s.phase, s.side])
  useEffect(() => {
    if (!myTurn) return
    if (s.phase === 'roll' || s.phase === 'home') play('good')
    const title = document.title
    document.title = 'Đến lượt bạn | Khai Hoang | Ô Cờ'
    return () => { document.title = title }
  }, [myTurn, s.side])
  useEffect(() => { if (me !== null) scrollTo({ top: 0, behavior: 'smooth' }) }, [me])
  useEffect(() => { if (wanted !== null) sitting.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [wanted])

  const order = over ? SEATS.filter((x) => s.plays[x]).sort((a, b) => +(b === s.winner) - +(a === s.winner) || s.result!.points[b]! - s.result!.points[a]!) : null
  const watched = useRef(!over)
  useEffect(() => {
    if (!order) return
    if (watched.current) play('end')
    if (was !== null && s.plays[was]) landStore.recordRace({ id: `${id}:${s.game}`, at: new Date().toISOString(), kind: 'friend', horses: s.goal, place: order.indexOf(was) + 1, order: order.map(name) })
  }, [over])

  // Where something may be put now.
  const free = me === null || !myTurn || sending ? null : s.phase === 'home' ? { what: 'home' as const, from: homeSpots(s, me, true) } : s.phase === 'road' ? { what: 'road' as const, from: roadSpots(s, me, s.spot) } : s.phase === 'roads' ? { what: 'road' as const, from: roadSpots(s, me) }
    : s.phase === 'robber' ? { what: 'robber' as const, from: MAP.hexes.flatMap((_, i) => (i === s.robber ? [] : [i])) } : s.phase === 'main' && tool === 'road' ? { what: tool, from: roadSpots(s, me) } : s.phase === 'main' && tool === 'home' ? { what: tool, from: homeSpots(s, me) } : s.phase === 'main' && tool === 'town' ? { what: tool, from: townSpots(s, me) } : null
  const put = (at: number) => { if (free!.what !== 'robber') return act({ do: free!.what, at }); const v = victims(s, at, me!); if (v.length < 2) act({ do: 'robber', at, from: v[0] ?? null }) }
  // Tapping the same place again says yes, too.
  const picking: Picking | null = free && { ...free, side: me!, chosen, onPick: (i) => (i === chosen ? put(i) : setChosen(i)) }
  const targets = free?.what === 'robber' && chosen !== null ? victims(s, chosen, me!) : []

  const taken = s.seats.filter(Boolean).length, people = s.seats.filter((x) => x && !x.bot).length
  const relief = me === null && playing && s.seats.some((p) => p?.bot)
  const door = useDoor({ s: live, seated: me !== null, open: playing ? relief : people < 4, host: live.host !== null && live.host !== me ? live.seats[live.host]?.name || undefined : undefined, accept, join: (x) => joinLand(id, settings.get().name.trim(), x as Seat | null) })
  const join = (x: Seat | null) => { setWanted(null); void attempt(() => (me !== null ? joinLand(id, '', x) : door.enter(x))) }
  // Somebody without a name is asked for one first; the colour stays chosen meanwhile.
  const choose = (x: Seat) => {
    if (busy) return
    if (me !== null || settings.get().name.trim() || wanted === x) return join(x)
    setWanted(x); sitting.current?.querySelector('input')?.focus({ preventScroll: true })
  }
  const path = `${LAND_PATH}/phong/${id}`, invite = <Invite s={live} quiet={!waiting || people > 1} path={path} text="Vào chơi Khai Hoang với mình nhé" />
  const own = me === null ? null : s.seats[me], others = s.seats.flatMap((p, i) => (p && !p.bot && i !== me ? [{ seat: i, name: p.name || SEAT_NAMES[i]! }] : [])), host = others.find((p) => p.seat === s.host)?.name
  const set = { turn_ms: s.turnMs, goal: s.goal, board: s.board, ...live.setup }
  const events = usePast(live.log.map((e) => ({ hand: e.n, e })), useCallback((before: number) => landPast(id, before).then((l) => l.map((e) => ({ hand: e.n, e }))), [id]))
  const can = me !== null && s.hand ? { l: left(s, me), road: covers(s.hand, COST.road), home: covers(s.hand, COST.home), town: covers(s.hand, COST.town), card: covers(s.hand, COST.card) && s.deck > 0 } : null
  const secret = me !== null && !over ? s.cards?.[1] ?? 0 : 0, off = sending || busy

  let bar: React.ReactNode = null
  if (playing && me !== null && s.owes[me] && s.hand && idle) bar = <Drop key={s.step} hand={s.hand} owes={s.owes[me]!} busy={off} onDrop={(cards) => void send({ do: 'drop', cards }, s.step, (now) => now.phase === 'drop' && !!now.owes[me])} />
  else if (playing && idle && s.phase === 'drop') bar = <p role="status">Ra 7. Đang chờ {SEATS.filter((x) => s.owes[x]).map(name).join(', ')} bỏ bớt bài.</p>
  else if (playing && s.offer && idle && !(myTurn && tool === 'trade')) bar = <OfferBox offer={s.offer} s={s} me={me} name={name} busy={off} onDeal={(x) => act({ do: 'deal', with: x })} onWithdraw={() => act({ do: 'withdraw' })} onAnswer={(yes) => { const n = s.offer!.n; void send({ do: 'answer', n, yes }, s.step, (now) => now.offer?.n === n && now.offer.answers[me!] === null) }} />
  else if (myTurn && s.phase === 'roll') bar = <button className="btn primary big" disabled={off} onPointerDown={grip} onClick={() => act({ do: 'roll' })}>Gieo xúc xắc</button>
  else if (picking) {
    const say = s.phase === 'home' ? (s.homes.filter((h) => h === me! + 1).length ? 'Chọn chỗ dựng làng thứ hai. Làng này nhận tài nguyên ngay.' : 'Chọn chỗ dựng làng đầu tiên.') : s.phase === 'road' ? 'Chọn hướng làm đường từ làng vừa dựng.' : s.phase === 'roads' ? `Chọn chỗ làm đường, còn ${s.free} đoạn miễn phí.` : picking.what === 'robber' ? 'Chọn ô để đưa tướng cướp tới. Ô đó sẽ không cho tài nguyên.' : !picking.from.length ? (picking.what === 'home' ? 'Chưa có chỗ dựng làng. Làm thêm đường để tới góc trống, cách làng khác ít nhất 2 cạnh.' : picking.what === 'town' ? 'Bạn không còn làng nào để lên thành phố.' : 'Không còn chỗ làm đường.') : picking.what === 'home' ? 'Chọn chỗ dựng làng.' : picking.what === 'town' ? 'Chọn làng để lên thành phố.' : 'Chọn chỗ làm đường.'
    bar = <><p role="status">{say}</p><div className="row">
      {chosen !== null && (targets.length > 1 ? targets.map((x) => <button key={x} className="btn primary" disabled={off} onClick={() => act({ do: 'robber', at: chosen, from: x })}>Lấy của {name(x)}</button>)
        : <button className="btn primary" disabled={off} onClick={() => put(chosen)}>{picking.what === 'robber' ? (targets.length ? `Lấy của ${name(targets[0]!)}` : 'Đưa tới đây') : picking.what === 'home' ? 'Dựng làng ở đây' : picking.what === 'town' ? 'Lên thành phố' : 'Làm đường ở đây'}</button>)}
      {s.phase === 'main' && <button className="btn" onClick={() => { setTool(null); setChosen(null) }}>Thôi</button>}
    </div></>
  } else if (myTurn && s.phase === 'main' && can) bar = tool === 'trade' ? <Trade s={s} me={me!} busy={off} onClose={() => setTool(null)} onOffer={(give, want) => act({ do: 'offer', give, want })} onBank={(give, want) => act({ do: 'bank', give, want })} />
    : <div className="works">
      <button className="btn" disabled={off || !can.road || !can.l.road} onClick={() => setTool('road')}>Đường<Heap f={COST.road} size={16} /></button>
      <button className="btn" disabled={off || !can.home || !can.l.home} onClick={() => setTool('home')}>Làng<Heap f={COST.home} size={16} /></button>
      <button className="btn" disabled={off || !can.town || !can.l.town} onClick={() => setTool('town')}>Thành phố<Heap f={COST.town} size={16} /></button>
      <button className="btn" disabled={off || !can.card} onClick={() => act({ do: 'buy' })}>Mua thẻ<Heap f={COST.card} size={16} /></button>
      <button className="btn" disabled={off || !own?.hand} onClick={() => setTool('trade')}>Trao đổi</button>
      <button className="btn primary" disabled={off} onClick={() => act({ do: 'end' })}>Hết lượt</button>
    </div>
  else if (playing && idle) bar = <p className="quiet" role="status">{s.phase === 'home' ? `${name(s.side)} đang chọn chỗ dựng làng.` : s.phase === 'road' || s.phase === 'roads' ? `${name(s.side)} đang làm đường.` : s.phase === 'robber' ? `${name(s.side)} đang dời tướng cướp.` : `Lượt của ${name(s.side)}.`}</p>

  // On a small screen what is asked of one may lie below the edge.
  const box = useRef<HTMLDivElement>(null), asked = me === null || !playing || !idle ? '' : s.owes[me] ? 'drop' : s.offer ? (myTurn || s.offer.answers[me] === null ? `offer${s.offer.n}` : '') : myTurn ? `${s.phase}${tool ?? ''}${chosen !== null}` : ''
  useEffect(() => { if (asked) box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [asked])
  return (
    <div className="play land">
      <Flights news={show.news} s={s} me={me} />
      <div className="play-board">
        <ul className="tribes">{SEATS.map((x) => {
          const p = s.seats[x], active = playing && (s.phase === 'drop' ? s.owes[x]! > 0 : s.side === x), who = !playing && (!p || p.bot) ? door.at(x) : null, open = !who && ((waiting && !p) || (over && me === null && (!p || p.bot)))
          return (
            <li key={x} className={`tribe l${x}${active ? ' active' : ''}${p ? '' : ' vacant'}${x === me ? ' me' : ''}`} data-at={`seat-${x}`}>
              <House side={x} town={!!p && !waiting && p.points >= 4} />
              <div>{who ? <Asked name={who} /> : <strong title={p ? sits(x) : undefined}>{p ? sits(x) : 'Trống'}</strong>}{(waiting || !p || p.away) && !open && !who && <small>{p?.away ? 'Vắng, máy đi hộ' : SEAT_NAMES[x]}</small>}</div>
              {p && !waiting && <b className="score" aria-label={`${p.points} điểm`}>{p.points}{x === me && secret > 0 && <i title="Điểm thắng còn giấu">+{secret}</i>}</b>}
              {open && <button className="btn" aria-pressed={wanted === x} disabled={busy} aria-label={`${me === null ? 'Ngồi' : 'Đổi sang'} màu ${SEAT_NAMES[x]!.toLowerCase()}`} onClick={() => choose(x)}>{me === null ? 'Ngồi đây' : 'Đổi chỗ'}</button>}
              {!open && p && !waiting && <small className="stats"><span>{p.hand} lá</span><span>{p.cards} thẻ</span><span className={s.army === x ? 'best' : ''}>Lính {p.knights}</span><span className={s.longest === x ? 'best' : ''}>Đường {p.road}</span></small>}
              {active && idle && !p?.bot && !p?.away && <Countdown ms={s.limitMs - live.elapsedMs} since={at} />}
              <Bubble code={says[x]} />
            </li>
          )
        })}</ul>
        <LandBoard show={show} picking={picking} held={(grips || sending) && myTurn && s.phase === 'roll'} own={me === s.side} />
        {!waiting && <span className="store" data-at="store" aria-hidden="true" />}
        <div className="bar" ref={box}>
          {bar}
          {own?.away && playing && <><p>Bạn vắng một lúc nên máy đang đi hộ.</p><button className="btn primary" disabled={busy} onClick={() => void attempt(() => joinLand(id, ''))}>Chơi tiếp</button></>}
          {own && !own.away && own.lapses > 0 && myTurn && <p className="quiet" role="alert">Vừa rồi bạn hết giờ nên app đã đi hộ.</p>}
          {!playing && (me !== null || s.hosting) && <div className="sit">
            {!live.hosting ? <p role="status">Đang chờ {host ?? 'chủ phòng'} bấm {over ? 'chơi ván nữa' : 'bắt đầu'}.</p> : people > 1 ? <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => startLand(id))}>{over ? 'Chơi ván nữa' : 'Bắt đầu ván'}</button> : <p>{me === null ? 'Chọn màu của bạn ở trên, rồi gửi link cho bạn bè.' : 'Gửi link cho bạn bè để có người chơi cùng.'}</p>}
            {waiting && people < 4 && me !== null && invite}
            <Closing ms={live.closesMs} since={at} />
          </div>}
          {!playing && me === null && !door.asking && people < 4 && <div className="sit" ref={sitting}>
            {host && <p><strong>{host} mời bạn chơi Khai Hoang</strong></p>}
            <p role="status">{wanted === null ? 'Chạm vào màu bạn thích để ngồi.' : `Bạn chọn màu ${SEAT_NAMES[wanted]!.toLowerCase()}. Ghi tên rồi bấm nút bên dưới.`}</p>
            <NameField />
            <button className={wanted === null ? 'btn' : 'btn primary big'} disabled={busy} onClick={() => join(wanted)}>{busy ? 'Đang vào…' : wanted === null ? 'Ngồi chỗ bất kỳ' : 'Ngồi vào'}</button>
          </div>}
          {relief && !door.asking && <div className="sit"><NameField /><button className="btn primary" disabled={busy} onClick={() => join(null)}>Vào chơi thay máy</button></div>}
        </div>
        {me !== null && s.hand && !waiting && <Hand hand={s.hand} />}
        {me !== null && s.cards && playing && <Deeds s={s} myTurn={myTurn} busy={off} onUse={(card, more) => act({ do: 'card', card, ...more })} />}
        {error && <p className="notice bad" role="alert">{error}</p>}
        {door.bar}
        {offline && <p className="notice bad" role="status">Mất kết nối. Đang nối lại, ván vẫn được giữ.</p>}
        {me !== null && <span className="unseen" role="status">{myTurn ? 'Đến lượt bạn' : ''}</span>}
      </div>
      <aside className="play-side">
        {over && order && <LandFinish s={s} order={order} name={name} won={s.winner === was} />}
        {me === null && <p className="notice">{waiting ? 'Bạn đang xem. Chủ phòng bấm bắt đầu là ván hiện ra ở đây.' : 'Bạn đang xem ván này. Bài của mọi người được giấu.'}</p>}
        <HostPanel s={live} seated={me !== null} others={others} playing={!waiting} accept={accept} fields={ROOM} value={{ turn: +set.turn_ms / 1000, goal: +set.goal, board: +set.board }} />
        {live.voice && me !== null && <Voice s={live} accept={accept} topic={live.voice!} name={s.seats[me]?.name ?? ''} />}
        {me !== null && <Talk onSay={(c) => sayIn<LandRoom>(id, c).then(accept)} />}
        {!waiting && <section><h2>Giá xây</h2><Prices /></section>}
        {events.list.length > 0 && <section><h2>Nhật ký</h2><LongList label="Nhật ký ván này" older="Xem trước đó" more={events.more} busy={events.busy} onMore={events.next}>{events.list.filter((x) => x.e.t !== 'end' && x.e.n <= s.noted).map(({ e }) => <li key={e.n} className={`land-row l${e.by}`}>{tell(e, name)}</li>)}</LongList></section>}
        {s.seats.some((p) => p && p.wins > 0) && <section><h2>Số ván thắng</h2><ul className="book">{SEATS.filter((x) => s.seats[x]).sort((a, b) => s.seats[b]!.wins - s.seats[a]!.wins).map((x) => <li key={x}><span>{sits(x)}</span><small>{SEAT_NAMES[x]}</small><b>{s.seats[x]!.wins}</b></li>)}</ul></section>}
        {waiting && <p className="quiet">Ai được {s.goal} điểm trước thì thắng, {s.turnMs / 1000} giây mỗi lượt. Mã phòng: <strong>{id}</strong>. {taken}/4 người.</p>}
        <HowTo goal={s.goal} />
        <PaceChoice />
        <div className="row"><LeaveRoom s={live} seated={me !== null} others={others} busy={busy} leave={async () => accept(await leaveLand(id))} /></div>
        {(me !== null || live.hosting) && !(waiting && me !== null && people < 4) && <Share s={live} path={path} text="Vào chơi Khai Hoang với mình nhé" about={`${people < 4 ? 'Giữa ván, người mới vào thay máy được, hoặc ngồi chỗ trống ở ván sau. ' : ''}Người xem không thấy bài của ai.`} />}
      </aside>
    </div>
  )
}
