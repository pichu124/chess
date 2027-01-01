import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Buddy } from '../components/Buddy'
import { TableSize } from '../components/FourTable'
import { Friendships } from '../components/Friendships'
import { Asked, useDoor } from '../components/Door'
import { Closing, type Field, Gone, HostPanel, LeaveRoom, Opening } from '../components/Host'
import { Talk, useTalk } from '../components/Talk'
import { Voice } from '../components/Voice'
import { Choice, ConfirmButton, MoveList, PaceChoice, PlayerBar } from '../components/bits'
import { type Color, opposite, winFor } from '../lib/game'
import { type RoomAction, RoomError, type RoomState, createRoom, joinRoom, leaveRoom, legalPrefix, message, onlineReady, roomAction, roomLink, roomState, sayIn, sendMove, startRoom } from '../lib/online'
import { type Hosted, opened, useHere, useWayBack } from '../lib/host'
import { friendsOf, tally } from '../lib/friends'
import { codeIn, isFourId } from '../lib/online4'
import { isHorseId } from '../lib/onlineHorses'
import { isBinhId } from '../lib/onlineBinh'
import { isWolfId } from '../lib/onlineWolf'
import { isUnoId } from '../lib/onlineUno'
import { isCrabId } from '../lib/onlineCrab'
import { isShipId } from '../lib/onlineShips'
import { isPokerId } from '../lib/poker'
import { isLandId } from '../lib/onlineLand'
import { BINH_PATH, CRAB_PATH, HORSE_PATH, LAND_PATH, POKER_PATH, SHIP_PATH, UNO_PATH, WALLS_PATH, WOLF_PATH, go as goTo, replaceWith } from '../lib/route'
import type { Rules } from '../lib/rules'
import { play } from '../lib/sound'
import { SPORTS, isSport, reasonText, titleOf, useGame, useNav, useSport } from '../lib/sport'
import { store as settings, useEveryGame, useSettings } from '../lib/store'
import { TIME_CONTROLS } from '../lib/text'
import { sown, useLate } from '../lib/useSowing'
import { useSync } from '../lib/useSync'

export { message }

export function NameField() {
  const name = useSettings((s) => s.name)
  return <label className="field">Tên của bạn<input maxLength={24} value={name} placeholder="Ví dụ: Bình" onChange={(e) => settings.update(() => ({ name: e.target.value }))} /></label>
}

/** The one link of a room. Whoever opens it watches, and may take or ask for a seat. */
export function Invite({ s, path, text, quiet }: { s: Hosted; path: string; text: string; quiet?: boolean }) {
  const [copied, setCopied] = useState(false)
  const link = roomLink(path)
  const share = () => {
    if (navigator.share) void navigator.share({ title: 'Ô Cờ', text, url: link }).catch(() => {})
    else void navigator.clipboard?.writeText(link).then(() => setCopied(true))
  }
  return <>
    <input className="link-box" readOnly value={link} aria-label="Link mời" onFocus={(e) => e.target.select()} />
    <button className={quiet ? 'btn' : 'btn primary big'} onClick={share}>{copied ? 'Đã chép link' : 'Gửi link mời'}</button>
    <p className="quiet">Ai mở link cũng xem được. {!s.door ? 'Muốn chơi thì chọn chỗ trống là vào.' : s.hosting ? 'Ai muốn chơi thì bạn duyệt.' : 'Ai muốn chơi thì chủ phòng duyệt.'}</p>
  </>
}

/** The same link while a game is on, folded away. */
export function Share({ s, path, text, about }: { s: Hosted; path: string; text: string; about?: string }) {
  const [open, setOpen] = useState(false)
  if (!open) return <div className="row"><button className="btn" onClick={() => setOpen(true)}>Mời bạn bè</button></div>
  return <div className="panel watch"><Invite s={s} quiet path={path} text={text} />{about && <p className="quiet">{about}</p>}</div>
}

/** What every page for playing with friends has: the way back to a running game, and a place for a code. */
export function FriendsPage({ children }: { children: ReactNode }) {
  const game = useGame()
  const { href } = useNav()
  const [code, setCode] = useState('')
  const [wrong, setWrong] = useState(false)
  const open = useSettings((s) => s.room)
  if (!onlineReady) {
    return (
      <div className="page narrow">
        <h1>Chơi với bạn bè</h1>
        <p className="notice">Phần chơi online chưa được nối với máy chủ. Các phần khác vẫn dùng bình thường.</p>
        {game.id !== 'poker' && game.id !== 'land' && game.id !== 'wolf' && <a className="btn primary" href={href('/dau-may')}>Đấu với máy</a>}
      </div>
    )
  }
  const enter = () => {
    const id = codeIn(code)
    if (!id) return setWrong(true)
    goTo(`${isBinhId(id) ? BINH_PATH : isHorseId(id) ? HORSE_PATH : isShipId(id) ? SHIP_PATH : isLandId(id) ? LAND_PATH : isWolfId(id) ? WOLF_PATH : isUnoId(id) ? UNO_PATH : isCrabId(id) ? CRAB_PATH : isPokerId(id) ? POKER_PATH : isFourId(id) ? WALLS_PATH : (Object.values(SPORTS).find((s) => s.path && code.includes(s.path)) ?? (isSport(game) ? game : SPORTS.chess)).path}/phong/${id}`)
  }
  return (
    <div className="page narrow setup">
      {open && <div className="notice"><p>Bạn có một ván chưa xong.</p><a className="btn primary" href={`#${open.startsWith('/') ? open : `/phong/${open}`}`}>Quay lại ván đang chơi</a></div>}
      {children}
      <form className="join" onSubmit={(e) => { e.preventDefault(); enter() }}>
        <label className="field">Có mã phòng hoặc link<input value={code} onChange={(e) => { setCode(e.target.value); setWrong(false) }} autoCapitalize="none" autoCorrect="off" /></label>
        <button className="btn" disabled={!code.trim()}>Vào phòng</button>
      </form>
      {wrong && <p className="notice bad" role="alert">Mã phòng gồm 8 hoặc 9 chữ và số.</p>}
      {isSport(game) && <Friendships limit={3} />}
    </div>
  )
}

export function Friends() {
  const sport = useSport()
  const { sides } = sport
  const { go } = useNav()
  const [color, setColor] = useState<Color | 'random'>('random')
  const [time, setTime] = useState(3)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const create = async () => {
    setBusy(true); setError('')
    try {
      const tc = TIME_CONTROLS[time]!
      go(`/phong/${await opened(createRoom(settings.get().name.trim(), tc.base, tc.inc, color, sport.id))}`)
    } catch (e) { setError(message(e)); setBusy(false) }
  }
  return (
    <FriendsPage>
      <div className="pair"><Buddy size={104} mood="happy" /><Buddy size={104} mood="joy" rival /></div>
      <h1>Chơi {sport.called} với bạn bè</h1>
      <TableSize page="ban-be" />
      <p>Tạo phòng rồi gửi link. Ai mở link cũng xem được, không cần tài khoản. Bạn là chủ phòng: bạn duyệt ai vào chơi, bấm bắt đầu và chỉnh cài đặt.</p>
      <NameField />
      <Choice label="Bạn cầm quân" value={color} onChange={setColor} options={[{ value: 'w', label: sides.w }, { value: 'b', label: sides.b }, { value: 'random', label: 'Ngẫu nhiên' }]} />
      <Choice label="Thời gian mỗi bên" value={time} onChange={setTime} options={TIME_CONTROLS.map((t, i) => ({ value: i, label: t.label }))} />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <button className="btn primary big" disabled={busy} onClick={() => void create()}>{busy ? 'Đang tạo phòng…' : 'Tạo phòng'}</button>
    </FriendsPage>
  )
}

/** One room, and our move on its way to it: resent until it lands. */
function useRoom(id: string, rules: Rules) {
  const { room, latest, fatal, offline, accept, fail } = useSync(id, roomState)
  const [pending, setPending] = useState<{ ply: number; move: string } | null>(null)
  useEffect(() => { if (room) setPending((p) => (p && (room.s.moves.length > p.ply || room.s.status === 'over') ? null : p)) }, [room])

  // Send the pending move and keep trying; the server ignores repeats.
  useEffect(() => {
    if (!pending) return
    let stopped = false
    const send = async () => {
      const base = latest.current?.moves.slice(0, pending.ply) ?? []
      const o = rules.outcomeOf(rules.replay([...base, pending.move]))
      const bare = rules.timeoutOutcome(rules.replay(base), base.length % 2 ? 'b' : 'w').reason === 'timeout-insufficient'
      while (!stopped) {
        try { accept(await sendMove(id, pending.ply, pending.move, o?.result ?? null, o?.reason ?? null, bare)); return }
        catch (e) {
          fail(e)
          if (e instanceof RoomError && !e.retry) return
          await new Promise((r) => setTimeout(r, 1500))
        }
      }
    }
    void send()
    return () => { stopped = true }
  }, [pending, id, accept, fail])

  const act = useCallback((a: RoomAction, bare = false) => roomAction(id, a, bare).then(accept, fail), [id, accept, fail])
  return { room, fatal, offline, pending, setPending, accept, act }
}

export function Room({ id }: { id: string }) {
  if (!onlineReady) return <Friends />
  return <RoomView key={id} id={id} />
}

function RoomView({ id }: { id: string }) {
  const sport = useSport()
  const { rules, store, sides, Board, Extra } = sport
  const { go, replace } = useNav()
  const { room, fatal, offline, pending, setPending, accept, act } = useRoom(id, rules)
  const [view, setView] = useState<number | null>(null)
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState('')
  const s = room?.s
  const says = useTalk(s?.says, s?.seat ?? null)
  const games = useEveryGame()
  const count = useRef<number | null>(null)
  const door = useDoor({ s, seated: !!s?.seat, open: s?.status === 'waiting' && !!s.free, host: (s?.host === 0 ? s.white : s?.host === 1 ? s.black : '') || undefined, accept, join: () => joinRoom(id, settings.get().name.trim()) })

  const key = s?.moves.join(' ') ?? ''
  const received = useMemo(() => legalPrefix(key ? key.split(' ') : [], rules), [key])
  const broken = !!s && received.length < s.moves.length
  const moves = useMemo(() => (pending && pending.ply === received.length ? [...received, pending.move] : received), [received, pending])
  const chess = useMemo(() => rules.replay(moves), [moves])
  const sans = useMemo(() => chess.history(), [chess])
  const turn = chess.turn()
  /** The server does not know the rules and takes the word of the browser that moved. Ends that the board can show are checked here:
   *  a result that does not follow from the moves is not kept. */
  const doubt = useMemo(() => {
    if (s?.status !== 'over' || !s.reason || ['resign', 'agreement', 'aborted'].includes(s.reason)) return false
    if (broken) return true
    const end = rules.outcomeOf(rules.replay(received))
    if (s.reason.startsWith('timeout')) { const due = rules.timeoutOutcome(rules.replay(received), received.length % 2 ? 'b' : 'w'); return !!end || due.result !== s.result || due.reason !== s.reason }
    return end?.result !== s.result || end?.reason !== s.reason
  }, [s?.status, s?.reason, s?.result, received, broken])
  // The clock belongs to whoever the server says is to move, even while our move is on its way.
  const serverTurn: Color = received.length % 2 ? 'b' : 'w'
  // It keeps falling until the server has our move, because that is how the server counts it.
  const time = (c: Color) => s && {
    ms: (c === 'w' ? s.whiteMs : s.blackMs) - (s.running && c === serverTurn ? s.elapsedMs : 0), since: room.at, on: s.running && c === serverTurn,
  }

  // When a side runs out of time, ask the server, whose clock decides. Ask again if it says not yet.
  useEffect(() => {
    if (!s?.running || !s.seat || pending || !room) return
    const left = (serverTurn === 'w' ? s.whiteMs : s.blackMs) - s.elapsedMs - (Date.now() - room.at)
    const claim = () => void act('timeout', rules.timeoutOutcome(chess, serverTurn).reason === 'timeout-insufficient')
    const t = setTimeout(claim, Math.max(left <= 0 ? 500 : 0, left) + 50)
    return () => clearTimeout(t)
  }, [room, pending])

  // The board needs a moment to show the last move; the result waits for it.
  const lag = sport.lag?.(chess) ?? 0, landed = !!s?.reason && ['cleared', 'most', 'still'].includes(s.reason), told = useLate(s?.status === 'over', landed ? lag : 0)
  // Sounds, and saving the finished game.
  useEffect(() => {
    if (!s) return
    if (count.current !== null && moves.length > count.current) play(rules.lastMove(chess)?.captured ? 'capture' : 'move')
    count.current = moves.length
  }, [moves.length, !!s])
  useEffect(() => {
    if (s?.status !== 'over' || (s.sport ?? 'chess') !== sport.id || !s.seat || !s.result || !s.reason || s.reason === 'aborted' || doubt) return
    if (store.get().games.some((g) => g.id === s.id)) return
    void sown(landed ? lag : 0).then(() => play('end'))
    store.recordGame({ id: s.id, at: new Date().toISOString(), kind: 'friend', moves: received, white: s.white || sides.w, black: s.black || sides.b, me: s.seat, result: s.result, reason: s.reason, rated: false, ...(s.pair ? { pair: s.pair } : {}) })
  }, [s?.status])
  useEffect(() => { if (s?.nextId) replace(`/phong/${s.nextId}`) }, [s?.nextId])
  // Remember an unfinished game so the Friends page can lead back to it.
  const other = s && (s.sport ?? 'chess') !== sport.id ? SPORTS[s.sport] : null
  useEffect(() => { if (other) replaceWith(`${other.path}/phong/${id}`) }, [other])
  const mine = !!s?.seat && s.status !== 'over' && !other
  useWayBack(`${sport.path}/phong/${id}`, mine && !fatal, (!!s && !other) || !!fatal)
  useHere(id, s?.hosting && s.status !== 'over' && !fatal)

  if (fatal) return <Gone why={fatal} />
  // A link can carry the wrong game, for instance a code typed by hand: the server knows which it is.
  if (!s || (s.sport ?? 'chess') !== sport.id) return <Opening offline={offline} />

  const clockText = TIME_CONTROLS.find((t) => t.base * 1000 === s.baseMs && t.inc * 1000 === s.incMs)?.label ?? `${s.baseMs / 60_000} phút`

  if (s.status === 'waiting' && s.seat) {
    const them = opposite(s.seat), foe = s.free ? null : (them === 'w' ? s.white : s.black) || 'Bạn của bạn', others = foe ? [{ seat: them === 'w' ? 0 : 1, name: foe }] : []
    const start = async () => {
      setJoining(true); setJoinError('')
      try { accept(await startRoom(id)) } catch (e) { setJoinError(message(e)) }
      setJoining(false)
    }
    const time = TIME_CONTROLS.findIndex((t) => t.base * 1000 === s.baseMs && t.inc * 1000 === s.incMs)
    const fields: Field[] = [{ key: 'side', label: 'Bạn cầm quân', options: [{ value: 'w', label: sides.w }, { value: 'b', label: sides.b }] }, { key: 'time', label: 'Thời gian mỗi bên', options: TIME_CONTROLS.map((t, i) => ({ value: i, label: t.label })) }]
    return (
      <div className="page narrow setup">
        <h1>{!foe ? 'Gửi link này cho bạn của bạn' : s.hosting ? `${foe} đã vào phòng` : 'Bạn đã vào phòng'}</h1>
        <ul className="chairs two" aria-label="Hai bên">{(['w', 'b'] as const).map((c) => <li key={c} className={c === s.seat || foe ? 'filled' : ''}><Buddy size={64} rival={c === 'b'} mood={c === s.seat || foe ? 'happy' : 'think'} />{c !== s.seat && !foe && door.queue[0] ? <Asked name={door.queue[0]} /> : <strong>{c === s.seat ? 'Bạn' : foe ?? 'Còn trống'}</strong>}<small>{sides[c]}{s.host === (c === 'w' ? 0 : 1) ? ', chủ phòng' : ''}</small></li>)}</ul>
        <p>Bạn cầm quân {sides[s.seat]}, {clockText}.</p>
        {!foe ? <Invite s={s} path={`${sport.path}/phong/${id}`} text={`Vào đánh với mình một ván ${sport.called}`} />
          : s.hosting ? <button className="btn primary big" disabled={joining} onClick={() => void start()}>Bắt đầu ván</button> : <p className="notice" role="status">Đang chờ {foe} bấm bắt đầu.</p>}
        {joinError && <p className="notice bad" role="alert">{joinError}</p>}
        <p className="quiet">Mã phòng: <strong>{id}</strong>. Giữ trang này mở để chờ.</p>
        <Closing ms={s.closesMs} since={room!.at} />
        {door.bar}
        {foe && s.pair && <Voice s={s} accept={accept} topic={s.pair} name={s.seat === 'w' ? s.white : s.black} />}
        <HostPanel s={s} seated others={others} playing={false} accept={accept} fields={fields} value={{ side: s.seat, time }} pack={(v) => ({ side: v.side, base: TIME_CONTROLS[+v.time!]?.base ?? s.baseMs / 1000, inc: TIME_CONTROLS[+v.time!]?.inc ?? s.incMs / 1000 })} />
        <LeaveRoom s={s} seated others={others} leave={async () => { await leaveRoom(id); settings.update(() => ({ room: '' })); go('/ban-be') }} />
        {offline && <p className="notice bad">Mất kết nối. Đang thử lại.</p>}
      </div>
    )
  }
  if (s.status === 'waiting' && !s.free) return <div className="page narrow"><Buddy size={112} mood="think" /><h1>Phòng này đã đủ hai người</h1><p>Khi chủ phòng bấm bắt đầu, ván sẽ tự hiện ra ở đây cho bạn xem.</p>{door.bar}{offline && <p className="notice bad">Mất kết nối. Đang thử lại.</p>}</div>
  if (s.status === 'waiting') {
    const enter = async () => {
      setJoining(true); setJoinError('')
      try { accept(await door.enter(null)) } catch (e) { setJoinError(message(e)) }
      setJoining(false)
    }
    return (
      <div className="page narrow setup">
        <Buddy size={112} mood="joy" />
        <h1>{s.white || s.black || 'Một người bạn'} mời bạn chơi {sport.called}</h1>
        <p>Bạn cầm quân {sides[s.free ?? 'w']}, {clockText}.</p>
        <NameField />
        {joinError && <p className="notice bad" role="alert">{joinError}</p>}
        {!door.asking && <button className="btn primary big" disabled={joining} onClick={() => void enter()}>{joining ? 'Đang vào…' : 'Vào chơi'}</button>}
        <p className="quiet">Chỉ muốn xem thì cứ ở đây, ván bắt đầu là hiện ra.</p>
        {door.bar}
        {offline && <p className="notice bad">Mất kết nối. Đang thử lại.</p>}
      </div>
    )
  }

  const me = s.seat
  const bottom: Color = me ?? 'w'
  const top = opposite(bottom)
  const nameOf = (c: Color) => (c === 'w' ? s.white : s.black) || sides[c]
  const over = s.status === 'over'
  const friend = me && s.pair ? friendsOf(...games).find((f) => f.key === s.pair) : undefined
  const ply = view ?? moves.length
  const live = ply === moves.length
  const shown = live ? chess : rules.replay(moves.slice(0, ply))
  const bar = (c: Color) => <PlayerBar active={!over && turn === c} extra={<Extra chess={shown} color={c} />} face={<Buddy size={40} rival={c !== bottom} />} name={nameOf(c)} note={c === me ? 'bạn' : undefined} clock={time(c)} say={says[c]} />

  return (
    <div className="play">
      <div className="play-board">
        {bar(top)}
        <Board chess={shown} orientation={bottom} lastMove={moves[ply - 1]}
          movable={me && !over && live && !pending && !broken && turn === me ? me : null} onMove={(m) => { setView(null); setPending({ ply: moves.length, move: m }) }} />
        {bar(bottom)}
      </div>
      <aside className="play-side">
        {offline && <p className="notice bad" role="status">Mất kết nối. Đang nối lại, ván cờ vẫn được giữ.</p>}
        {broken && !over && <p className="notice bad">Máy bên kia gửi một nước không hợp lệ. Hai bên tải lại trang để tiếp tục.</p>}
        {doubt && <p className="notice bad" role="status">Máy bên kia báo một kết quả không khớp với các nước đã đi, nên ván này không được tính.</p>}
        {!me && <p className="notice">Bạn đang xem ván này.</p>}
        {told && s.result && s.reason && (
          <div className="status solved" aria-live="polite">
            <Buddy size={76} mood={doubt ? 'think' : me && s.result === winFor(me) ? 'joy' : me && s.result === winFor(opposite(me)) ? 'oops' : 'happy'} />
            <div>
            <h2>{doubt ? 'Ván đã dừng' : titleOf(sport, s.result, s.reason, me)}</h2>
            {!doubt && <p>Kết thúc do {reasonText(sport, s.reason)}.</p>}
            {friend && friend.won + friend.lost + friend.drawn > 1 && <p>Bạn với {nameOf(opposite(me!))}: {tally(friend)}.</p>}
            {me && (
              <div className="row">
                <button className="btn primary" disabled={s.rematchOffer === me} onClick={() => void act('rematch')}>
                  {s.rematchOffer === me ? 'Đang chờ người kia…' : s.rematchOffer ? 'Nhận lời đấu lại' : 'Đấu lại, đổi màu'}
                </button>
                {s.reason !== 'aborted' && !doubt && <button className="btn" onClick={() => go(`/phan-tich/${s.id}`)}>Phân tích ván này</button>}
              </div>
            )}
            </div>
          </div>
        )}
        {!over && s.moves.length < 2 && <p className="quiet">Đồng hồ chạy sau khi mỗi bên đi một nước.</p>}
        {!over && me && s.drawOffer === opposite(me) && (
          <div className="notice" role="alert">
            <p>{nameOf(opposite(me))} xin hòa.</p>
            <div className="row"><button className="btn primary" onClick={() => void act('draw')}>Đồng ý hòa</button><button className="btn" onClick={() => void act('decline')}>Từ chối</button></div>
          </div>
        )}
        {me && s.pair && <Voice s={s} accept={accept} topic={s.pair} name={me === 'w' ? s.white : s.black} heir={s.nextId && s.pair} />}
        {me && <Talk onSay={(c) => sayIn<RoomState>(id, c).then(accept)} />}
        <MoveList sans={sans} ply={ply} onSelect={(p) => setView(p === moves.length ? null : p)} />
        {!live && <button className="btn" onClick={() => setView(null)}>Về thế hiện tại</button>}
        {!over && me && (
          <div className="row">
            {s.moves.length >= 2 && <button className="btn" disabled={!!s.drawOffer} onClick={() => void act('draw')}>{s.drawOffer === me ? 'Đã xin hòa' : 'Xin hòa'}</button>}
            {s.moves.length < 2 ? <ConfirmButton confirm="Chắc chắn hủy ván?" onConfirm={() => void act('resign')}>Hủy ván</ConfirmButton>
              : <ConfirmButton confirm="Chắc chắn đầu hàng?" onConfirm={() => void act('resign')}>Đầu hàng</ConfirmButton>}
          </div>
        )}
        {sport.id === 'quan' && <PaceChoice />}
        {!over && me && <Share s={s} path={`${sport.path}/phong/${id}`} text={`Vào xem ván ${sport.called} của mình`} />}
      </aside>
    </div>
  )
}
