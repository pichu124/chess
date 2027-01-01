import { useCallback, useEffect, useRef, useState } from 'react'
import { Asked, useDoor } from '../components/Door'
import { Closing, type Field, Fields, Gone, HostPanel, LeaveRoom, Opening, type Values } from '../components/Host'
import { Countdown } from '../components/HorseBoard'
import { Bubble, Talk, useTalk } from '../components/Talk'
import { Voice } from '../components/Voice'
import { RoleSign, Sky, Villager } from '../components/WolfArt'
import { opened, useHere, useWayBack } from '../lib/host'
import { RoomError, onlineReady, sayIn } from '../lib/online'
import { type Act, actWolf, createWolf, joinWolf, leaveWolf, startWolf, tickWolf, wolfState } from '../lib/onlineWolf'
import { WOLF_PATH, replaceWith } from '../lib/route'
import { play } from '../lib/sound'
import { useGame, useNav } from '../lib/sport'
import { store as settings, wolfStore } from '../lib/store'
import { useSync } from '../lib/useSync'
import { voice } from '../lib/voice'
import { MAX, MIN, NOBODY, ROLES, SEATS, SPECIALS, type Seat, type WolfEvent, type WolfRoom, asked, countText, silent, tally, tell, villageOf } from '../lib/wolf'
import { HowTo, WolfFinish } from './Wolf'
import { FriendsPage, Invite, NameField, Share, message } from './Online'

const ROOM: Field[] = [
  { key: 'wolves', label: 'Số ma sói', options: [{ value: 0, label: 'Tự chọn theo số người' }, ...[1, 2, 3, 4].map((value) => ({ value, label: `${value}` }))] },
  ...SPECIALS.map(([key, role]) => ({ key, label: ROLES[role].name, options: [{ value: 1, label: 'Có' }, { value: 0, label: 'Không' }] })),
  { key: 'turn', label: 'Thời gian bàn bạc ban ngày', options: [[60, '1 phút'], [120, '2 phút'], [180, '3 phút'], [300, '5 phút'], [600, '10 phút']].map(([value, label]) => ({ value: value!, label: `${label}` })) },
]
const pack = (v: Values) => ({ turn: +v.turn!, wolves: +v.wolves!, roles: SPECIALS.reduce((n, [key, , bit]) => n + (+v[key]! ? bit : 0), 0) })
const unpack = (turnMs: number, wolves: number, roles: number): Values => ({ turn: turnMs / 1000, wolves, ...Object.fromEntries(SPECIALS.map(([key, , bit]) => [key, roles & bit ? 1 : 0])) })

export function WolfFriends() {
  const { go } = useNav()
  const [set, setSet] = useState<Values>(unpack(180_000, 0, 15))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const create = async () => {
    setBusy(true); setError('')
    try { const { turn, wolves, roles } = pack(set); go(`/phong/${await opened(createWolf(turn, wolves, roles))}`) } catch (e) { setError(message(e)); setBusy(false) }
  }
  return (
    <FriendsPage>
      <h1>Mở làng mới</h1>
      <p>Cần từ {MIN} người, hay nhất là 7 đến 10. App làm quản trò. Bạn là chủ phòng: bạn duyệt ai vào chơi, bấm bắt đầu và chỉnh cài đặt.</p>
      <div className="wo-fields"><Fields of={ROOM} value={set} onChange={setSet} /></div>
      {error && <p className="notice bad" role="alert">{error}</p>}
      <button className="btn primary big" disabled={busy} onClick={() => void create()}>{busy ? 'Đang mở phòng…' : 'Mở phòng'}</button>
    </FriendsPage>
  )
}

export function WolfRoomPage({ id }: { id: string }) {
  const right = useGame().id === 'wolf'
  useEffect(() => { if (!right) replaceWith(`${WOLF_PATH}/phong/${id}`) }, [right, id])
  if (!right) return null
  return onlineReady ? <RoomView key={id} id={id} /> : <WolfFriends />
}

function RoomView({ id }: { id: string }) {
  const { room, latest, fatal, offline, accept, fail } = useSync(id, wolfState)
  const s = room?.s, mine = s?.seat != null
  useWayBack(`${WOLF_PATH}/phong/${id}`, (mine || !!s?.hosting) && !fatal, !!s || !!fatal)
  useHere(id, s?.hosting && !fatal)
  if (fatal) return <Gone why={fatal} />
  if (!s) return <Opening offline={offline} />
  return <Village s={s} at={room!.at} offline={offline} accept={accept} fail={fail} latest={latest} />
}

/** What everybody heard since the night or the vote ended. */
const newsOf = (story: WolfEvent[]) => { const l = story.filter((e) => ['dawn', 'vote', 'shot', 'left'].includes(e.t)); return l.slice(Math.max(0, l.findLastIndex((e) => e.t === 'dawn' || e.t === 'vote'))) }
const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const VERB = { bite: 'Cắn', look: 'Soi', guard: 'Che cho', vote: 'Treo', shoot: 'Bắn', potion: 'Độc' }

function Village({ s, at, offline, accept, fail, latest }: { s: WolfRoom; at: number; offline: boolean; accept: (s: WolfRoom) => void; fail: (e: unknown) => void; latest: { current: WolfRoom | null } }) {
  const { id, seat: me } = s, says = useTalk(s.says, me === null ? null : String(me))
  const [busy, setBusy] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [wanted, setWanted] = useState<Seat | null>(null)
  const [chosen, setChosen] = useState<Seat | null>(null)
  const [heal, setHeal] = useState(false)
  const sitting = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const playing = s.status === 'playing', waiting = s.status === 'waiting', over = s.status === 'over'
  const name = useCallback((x: Seat) => (over ? (x === me && s.result?.cast[x] ? 'Bạn' : s.result?.names[x]) || `Ghế ${x + 1}` : x === me ? 'Bạn' : s.seats[x]?.name || `Ghế ${x + 1}`), [me, s, over])
  const told = (e: WolfEvent) => upper(tell(e, inside)), inside = (x: Seat) => name(x).replace(/^Bạn$/, x === me ? 'bạn' : 'Bạn')
  const mine = me !== null && s.seats[me]?.plays ? s.seats[me]! : null, role = playing ? s.cast?.[me ?? -1] ?? null : null, dark = playing && (s.phase === 'night' || s.phase === 'witch'), quiet = silent(s), todo = asked(s)

  // The server has no clock of its own: whoever sits here says that the time is up, one after another.
  useEffect(() => {
    if (!playing || me === null) return
    const wait = SEATS.filter((x) => s.seats[x]?.here).indexOf(me), passed = s.elapsedMs + Date.now() - at
    const t = setTimeout(() => void tickWolf(id, s.step).then(accept, fail), Math.max(500, s.limitMs - passed + 1000 + wait * 700))
    return () => clearTimeout(t)
  }, [s])
  // At night the village sleeps and the dead keep silent, so the game holds their microphones.
  useEffect(() => { voice.hold(quiet === 'night' ? 'Micro tắt đến sáng' : quiet === 'dead' ? 'Người chết không nói' : '') }, [quiet])
  useEffect(() => () => voice.hold('', false), [])

  /** Kept until it arrives or the moment has passed; the server does it once however often it comes. */
  const act = async (what: Act) => {
    const step = s.step
    setSending(true); setError('')
    while (alive.current && latest.current?.status === 'playing' && latest.current.step === step) {
      try { accept(await actWolf(id, step, what)); break } catch (e) {
        if (e instanceof RoomError && !e.retry) { setError(e.message); break }
        fail(e)
        await new Promise((r) => setTimeout(r, 1500))
      }
    }
    if (alive.current) { setSending(false); setChosen(null) }
  }
  // A witch without potions has nothing to do, but the village must not notice.
  const spent = playing && s.phase === 'witch' && role === 4 && !!mine?.alive && !todo.what
  useEffect(() => { if (!spent) return; const t = setTimeout(() => void act({}), 5000 + Math.random() * 8000); return () => clearTimeout(t) }, [spent, s.step])
  const attempt = async (work: () => Promise<WolfRoom>) => {
    setBusy(true); setError('')
    try { accept(await work()) } catch (e) { setError(message(e)) }
    if (alive.current) setBusy(false)
  }

  useEffect(() => { setChosen(null); setHeal(false) }, [s.step])
  const phase = over ? 'over' : playing ? (dark ? 'night' : s.phase) : '', before = useRef(phase)
  useEffect(() => {
    if (before.current === phase) return
    before.current = phase
    if (phase === 'night') play('howl'); else if (phase === 'day') play('dawn'); else if (phase === 'over') play('end'); else if (phase) play('good')
  }, [phase])
  useEffect(() => {
    if (!todo.what) return
    const title = document.title
    document.title = `${todo.what === 'vote' ? 'Bỏ phiếu' : 'Đến lượt bạn'} | Ma sói | Ô Cờ`
    return () => { document.title = title }
  }, [todo.what])
  useEffect(() => { if (me !== null) scrollTo({ top: 0, behavior: 'smooth' }) }, [me, s.game])
  // On a small screen what to press lies below the edge.
  useEffect(() => { if (chosen !== null || todo.what === 'potion') box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [chosen, todo.what])
  useEffect(() => { if (wanted !== null) sitting.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [wanted])
  useEffect(() => {
    const r = s.result, as = me === null ? null : r?.cast[me]
    // Somebody who sat down after the game has a seat but was not in it.
    if (r && as && me !== null && s.seats[me]?.name === r.names[me]) wolfStore.recordRace({ id: `${id}:${s.game}`, at: new Date().toISOString(), kind: 'friend', horses: as, place: (as === 1) === r.wolves ? 1 : 2, order: [r.wolves ? 'Phe sói' : 'Phe dân'] })
  }, [over])

  const people = s.seats.filter((p) => p?.here).length
  const door = useDoor({ s, seated: me !== null, open: !playing && people < MAX, host: s.host !== null && s.host !== me ? s.seats[s.host]?.name || undefined : undefined, accept, join: (x) => joinWolf(id, settings.get().name.trim(), x as Seat | null) })
  const join = (x: Seat | null) => { setWanted(null); void attempt(() => (me !== null ? joinWolf(id, '', x) : door.enter(x))) }
  // Somebody without a name is asked for one first; the place stays chosen meanwhile.
  const sit = (x: Seat) => {
    if (busy) return
    if (me !== null || settings.get().name.trim() || wanted === x) return join(x)
    setWanted(x); sitting.current?.querySelector('input')?.focus({ preventScroll: true })
  }
  const path = `${WOLF_PATH}/phong/${id}`, others = s.seats.flatMap((p, i) => (p?.here && i !== me ? [{ seat: i, name: p.name || `Ghế ${i + 1}` }] : [])), host = others.find((p) => p.seat === s.host)?.name
  const next = { turn_ms: s.turnMs, wolves: s.wolves, roles: s.roles, ...s.setup }, living = s.seats.filter((p) => p?.alive).length, ready = s.picks?.filter((p) => p === 1).length ?? 0
  const votes = playing && s.phase === 'vote' ? tally(s.picks!) : [], own = me === null ? 0 : s.picks?.[me] ?? 0
  const seen = new Map(playing && role === 2 && !s.ghost ? s.story.flatMap((e) => (e.t === 'look' ? [[e.at, e.wolf] as const] : [])) : [])
  const news = playing && !dark ? newsOf(s.story) : [], last = votes.length ? null : over ? newsOf(s.story).at(-1) : null
  const shown = playing ? SEATS.filter((x) => s.seats[x]?.plays) : SEATS

  const heading = waiting ? 'Làng đang tụ họp' : over ? (s.result!.wolves ? 'Phe sói thắng' : 'Phe dân thắng') : dark ? `Đêm ${s.day}` : s.phase === 'day' ? `Ngày ${s.day}, bàn bạc` : s.phase === 'vote' ? `Ngày ${s.day}, bỏ phiếu` : s.phase === 'hunter' ? 'Phát bắn cuối' : `Ngày ${s.day}, phán quyết`
  const line = waiting ? `${people}/${MAX} người. ${people >= MIN ? `Làng sẽ có ${countText(villageOf(people, +next.wolves, +next.roles))}.` : `Cần từ ${MIN} người để bắt đầu.`}` : over ? (last ? told(last) : '') : dark ? 'Cả làng đi ngủ. Ai có việc thì làm trong đêm.' : news.map((e) => told(e)).join(' ')

  let bar: React.ReactNode = null
  const target = chosen !== null && todo.from.includes(chosen) ? chosen : null, off = sending || busy
  if (todo.what === 'potion') {
    const { victim, heal: hasHeal, poison } = s.potions!, plan = [heal && `cứu ${name(victim!)}`, target !== null && `bỏ độc ${name(target)}`].filter(Boolean).join(', ')
    bar = <><p role="status">{victim !== null ? `Đêm nay sói cắn ${victim === me ? 'chính bạn' : name(victim)}.` : hasHeal ? 'Đêm nay không ai bị cắn.' : 'Bạn đã dùng bình cứu.'}{poison ? ' Muốn bỏ độc ai thì chạm vào người đó.' : ''}</p>
      <div className="row">{victim !== null && <button className="btn" aria-pressed={heal} disabled={off} onClick={() => setHeal(!heal)}>{heal ? 'Thôi cứu' : `Cứu ${name(victim)}`}</button>}
        <button className="btn primary" disabled={off} onClick={() => void act({ ...(heal ? { heal } : {}), ...(target === null ? {} : { at: target }) })}>{plan ? `Chốt: ${plan}` : 'Không dùng bình nào'}</button></div></>
  } else if (todo.what === 'vote') bar = <><p role="status">{own ? `Phiếu của bạn: ${own === NOBODY ? 'không treo ai' : `treo ${name(own - 1)}`}. Vẫn đổi được.` : 'Chạm vào người bạn muốn treo.'}</p>
    <div className="row">{target !== null && target + 1 !== own && <button className="btn primary" disabled={off} onClick={() => void act({ at: target })}>Treo {name(target)}</button>}
      <button className="btn" aria-pressed={own === NOBODY} disabled={off} onClick={() => void act({ at: NOBODY - 1 })}>Không treo ai</button></div></>
  else if (todo.what === 'shoot') bar = <><p role="status">Bạn là Thợ săn và vừa chết. Chọn một người để bắn theo.</p>
    <div className="row">{target !== null && <button className="btn primary" disabled={off} onClick={() => void act({ at: target })}>Bắn {name(target)}</button>}<button className="btn" disabled={off} onClick={() => void act({ at: NOBODY - 1 })}>Không bắn ai</button></div></>
  else if (todo.what) bar = <><p role="status">{own ? `Bạn chọn ${todo.what === 'bite' ? 'cắn' : 'che cho'} ${name(own - 1)}. ${todo.what === 'bite' && s.cast!.filter((r, i) => r === 1 && s.seats[i]?.alive).length > 1 ? 'Đang chờ cả bầy thống nhất.' : 'Vẫn đổi được đến khi hết đêm.'}` : todo.what === 'bite' ? 'Chọn người để cắn đêm nay.' : todo.what === 'look' ? 'Chọn người để soi đêm nay.' : `Chọn người để che đêm nay.${s.guarded !== null ? ` Đêm trước bạn che ${name(s.guarded)} nên lần này phải chọn người khác.` : ''}`}</p>
    {target !== null && target + 1 !== own && <button className="btn primary" disabled={off} onClick={() => void act({ at: target })}>{VERB[todo.what]} {name(target)}</button>}</>
  else if (playing && s.phase === 'day' && mine?.alive) bar = <><p role="status">Nói xem bạn nghi ai. Quá nửa làng sẵn sàng thì bỏ phiếu ngay.</p><button className={own ? 'btn' : 'btn primary'} aria-pressed={!!own} disabled={off} onClick={() => void act({})}>{own ? 'Chờ thêm đã' : 'Sẵn sàng bỏ phiếu'} ({ready}/{Math.floor(living / 2) + 1})</button></>
  else if (playing) {
    const look = s.story.findLast((e) => e.t === 'look')
    bar = <p className="quiet" role="status">{s.phase === 'hunter' ? `${name(s.shooter!)} là Thợ săn, đang chọn người để bắn theo.` : s.phase === 'verdict' ? 'Trời sắp tối.' : s.phase === 'day' ? 'Cả làng đang bàn bạc.' : s.phase === 'vote' ? 'Cả làng đang bỏ phiếu.' : s.ghost ? 'Bạn đã chết nên thấy hết mọi vai. Đừng mách ai nhé.' : !mine?.alive ? 'Trời còn tối, chờ sáng.' : role === 2 && s.phase === 'night' && look?.t === 'look' ? `${name(look.at)} ${look.wolf ? 'là ma sói!' : 'không phải ma sói.'}` : role === 6 || role === 5 ? 'Bạn ngủ ngon đến sáng.' : 'Bạn xong việc đêm nay rồi, chờ trời sáng.'}</p>
  }

  return (
    <div className="play wolf">
      <div className="play-board">
        <div className={`wo-scene ${dark ? 'night' : s.phase === 'day' || !playing ? 'day' : 'dusk'}${over ? (s.result!.wolves ? ' night' : ' day') : ''}`}>
          <Sky />
          <header><h1>{heading}</h1>{playing && s.phase !== 'verdict' && <Countdown key={s.step} ms={s.limitMs - s.elapsedMs} since={at} />}<p key={`${s.step}${news.length}`} role="status">{line}</p></header>
          <ul className={`wo-folk n${shown.length > 9 ? 12 : shown.length > 6 ? 9 : 6}`}>{shown.map((x) => {
            const p = s.seats[x], known = over ? (p && p.name === s.result!.names[x] ? s.result!.cast[x] : null) : s.cast?.[x] ?? null, gone = !waiting && !!p?.plays && !p.alive, may = todo.from.includes(x), by = votes.find((v) => v.at === x + 1)?.by ?? []
            const pack = playing && s.phase === 'night' && !s.ghost && role === 1 ? SEATS.filter((w) => s.picks![w] === x + 1) : [], who = !playing && !p?.here ? door.at(x) : null, open = !who && !playing && !p?.here
            const kept = playing && s.phase === 'night' && role === 3 && own === x + 1, label = [known && ROLES[known].name, gone && 'đã chết', seen.has(x) && (seen.get(x) ? 'là sói' : 'không phải sói'), by.length && `${by.length} phiếu`].filter(Boolean).join(', ')
            const body = <>
              <span className="wo-face"><Villager seat={x} mood={gone || (dark && !(x === me && todo.what)) ? 'asleep' : over && !gone && known && (known === 1) === s.result!.wolves ? 'joy' : 'awake'} />
                {known && <RoleSign role={known} />}{!known && seen.has(x) && <i className={seen.get(x) ? 'bad' : 'good'}>{seen.get(x) ? 'Sói' : 'Không phải sói'}</i>}</span>
              {who ? <Asked name={who} /> : <strong>{p ? name(x) : open && me === null ? 'Ngồi đây' : 'Trống'}</strong>}
              {(by.length > 0 || pack.length > 0) && <span className="wo-votes">{(by.length ? by : pack).map((v) => <Villager key={v} seat={v} size={20} />)}</span>}
              {kept && <span className="wo-votes"><RoleSign role={3} size={20} /></span>}
            </>
            return (
              <li key={x} className={`${gone ? 'dead ' : ''}${x === me ? 'me ' : ''}${p ? '' : 'vacant '}${playing && s.phase === 'day' && s.picks![x] === 1 ? 'ready' : ''}`}>
                {open ? <button className="wo-one" aria-pressed={wanted === x} disabled={busy} aria-label={`${me === null ? 'Ngồi' : 'Đổi sang'} ghế ${x + 1}`} onClick={() => sit(x)}>{body}</button> : may ? <button className="wo-one" aria-pressed={target === x} aria-label={`${VERB[todo.what!]} ${name(x)}${label ? `, ${label}` : ''}`} disabled={off} onClick={() => setChosen(target === x ? null : x)}>{body}</button> : <div className="wo-one" title={label || undefined}>{body}{label && <span className="unseen">{label}</span>}</div>}
                <Bubble code={says[x]} />
              </li>
            )
          })}</ul>
        </div>
        <div className="bar" ref={box}>
          {bar}
          {!playing && (me !== null || s.hosting) && <div className="sit">
            {!s.hosting ? <p role="status">Đang chờ {host ?? 'chủ phòng'} bấm {over ? 'chơi ván nữa' : 'bắt đầu'}.</p> : people >= MIN ? <button className="btn primary big" disabled={busy} onClick={() => void attempt(() => startWolf(id))}>{over ? 'Chơi ván nữa' : 'Bắt đầu ván'}</button> : <p>{me === null ? 'Chọn chỗ của bạn ở trên, rồi gửi link cho bạn bè.' : `Còn thiếu ${MIN - people} người nữa mới bắt đầu được.`}</p>}
            {people < MAX && me !== null && <Invite s={s} quiet={people >= MIN} path={path} text="Vào chơi Ma sói với mình nhé" />}
            <Closing ms={s.closesMs} since={at} />
          </div>}
          {!playing && me === null && !door.asking && people < MAX && <div className="sit" ref={sitting}>
            {host && <p><strong>{host} mời bạn chơi Ma sói</strong></p>}
            <p role="status">{wanted === null ? 'Chạm vào một chỗ trống để ngồi.' : 'Ghi tên rồi bấm nút bên dưới.'}</p>
            <NameField />
            <button className={wanted === null ? 'btn' : 'btn primary big'} disabled={busy} onClick={() => join(wanted)}>{busy ? 'Đang vào…' : wanted === null ? 'Ngồi chỗ bất kỳ' : 'Ngồi vào'}</button>
          </div>}
        </div>
        {role && <div key={s.game} className={`wo-mine r${role}`}><RoleSign role={role} size={64} /><div><strong>Bạn là {ROLES[role].name}{mine && !mine.alive ? ', đã chết' : ''}</strong><p>{ROLES[role].about}</p></div></div>}
        {error && <p className="notice bad" role="alert">{error}</p>}
        {door.bar}
        {offline && <p className="notice bad" role="status">Mất kết nối. Đang nối lại, ván vẫn được giữ.</p>}
      </div>
      <aside className="play-side">
        {over && <WolfFinish s={s} me={me !== null && s.seats[me]?.name === s.result!.names[me] ? me : null} name={name} />}
        {me === null && <p className="notice">{waiting ? 'Bạn đang xem. Chủ phòng bấm bắt đầu là ván hiện ra ở đây.' : playing ? 'Bạn đang xem, vai của người còn sống được giấu. Muốn chơi thì chờ hết ván này rồi chọn chỗ.' : 'Bạn đang xem ván này. Vai của người còn sống được giấu.'}</p>}
        <HostPanel s={s} seated={me !== null} others={others} playing={!waiting} accept={accept} fields={ROOM} pack={pack} value={unpack(+next.turn_ms, +next.wolves, +next.roles)} />
        {s.voice && me !== null && <Voice s={s} accept={accept} topic={s.voice!} name={s.seats[me]?.name ?? ''} />}
        {me !== null && !quiet && <Talk onSay={(c) => sayIn<WolfRoom>(id, c).then(accept)} />}
        {s.story.length > 0 && !waiting && <section><h2>{over ? 'Chuyện đã xảy ra' : 'Nhật ký'}</h2><ol className="past long wo-story" tabIndex={0} aria-label="Nhật ký ván này">{s.story.slice().reverse().map((e) => <li key={e.n} className={e.t}>{e.t !== 'start' && e.t !== 'end' && <small>{['vote', 'shot', 'left'].includes(e.t) ? 'Ngày' : 'Đêm'} {e.day}</small>}<span>{told(e)}{e.t === 'vote' && tally(e.votes).map((v) => <em key={v.at}>{upper(v.by.map(inside).join(', '))} {v.at === NOBODY ? 'không treo ai' : `chọn ${inside(v.at - 1)}`}</em>)}</span></li>)}</ol></section>}
        {s.seats.some((p) => p && p.wins > 0) && <section><h2>Số ván thắng</h2><ul className="book">{SEATS.filter((x) => s.seats[x]?.here).sort((a, b) => s.seats[b]!.wins - s.seats[a]!.wins).map((x) => <li key={x}><span>{x === me ? 'Bạn' : s.seats[x]!.name}</span><small /><b>{s.seats[x]!.wins}</b></li>)}</ul></section>}
        {waiting && <p className="quiet">Bàn bạc {s.turnMs / 60_000} phút mỗi ngày. Mã phòng: <strong>{id}</strong>.</p>}
        <HowTo />
        <div className="row"><LeaveRoom s={s} seated={me !== null} others={others} busy={busy} leave={async () => accept(await leaveWolf(id))} /></div>
        {(me !== null || s.hosting) && (playing || me === null || people >= MAX) && <Share s={s} path={path} text="Vào chơi Ma sói với mình nhé" about="Người xem không biết vai của ai. Muốn chơi thì chờ ván sau." />}
      </aside>
    </div>
  )
}
