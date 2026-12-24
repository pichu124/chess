import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Buddy } from '../components/Buddy'
import { Choice, ConfirmButton, MoveList, PlayerBar } from '../components/bits'
import { type Color, opposite, winFor } from '../lib/game'
import { type RoomAction, RoomError, type RoomState, createRoom, joinRoom, legalPrefix, newer, onlineReady, roomAction, roomLink, roomState, sendMove, watchRoom } from '../lib/online'
import { go as goTo, replaceWith } from '../lib/route'
import type { Rules } from '../lib/rules'
import { play } from '../lib/sound'
import { SPORTS, reasonText, titleOf, useNav, useSport } from '../lib/sport'
import { store as settings, useSettings } from '../lib/store'
import { TIME_CONTROLS } from '../lib/text'

const message = (e: unknown) => (e instanceof RoomError ? (e.retry ? 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.' : e.message) : 'Có lỗi xảy ra. Thử lại.')

function NameField() {
  const name = useSettings((s) => s.name)
  return <label className="field">Tên của bạn<input maxLength={24} value={name} placeholder="Ví dụ: Bình" onChange={(e) => settings.update(() => ({ name: e.target.value }))} /></label>
}

export function Friends() {
  const sport = useSport()
  const { sides } = sport
  const { go, href } = useNav()
  const [color, setColor] = useState<Color | 'random'>('random')
  const [time, setTime] = useState(3)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const open = useSettings((s) => s.room)
  if (!onlineReady) {
    return (
      <div className="page narrow">
        <h1>Chơi với bạn bè</h1>
        <p className="notice">Phần chơi online chưa được nối với máy chủ. Các phần khác vẫn dùng bình thường.</p>
        <a className="btn primary" href={href('/dau-may')}>Đấu với máy</a>
      </div>
    )
  }
  const create = async () => {
    setBusy(true); setError('')
    try {
      const tc = TIME_CONTROLS[time]!
      go(`/phong/${(await createRoom(settings.get().name.trim(), tc.base, tc.inc, color, sport.id)).id}`)
    } catch (e) { setError(message(e)); setBusy(false) }
  }
  const enter = () => { const id = /([a-z0-9]{8})\/?$/i.exec(code.trim())?.[1]; if (id) goTo(`${(Object.values(SPORTS).find((s) => s.path && code.includes(s.path)) ?? sport).path}/phong/${id.toLowerCase()}`); else setError('Mã phòng gồm 8 chữ và số.') }
  return (
    <div className="page narrow setup">
      <div className="pair"><Buddy size={104} mood="happy" /><Buddy size={104} mood="joy" rival /></div>
      <h1>Chơi {sport.called} với bạn bè</h1>
      {open && <div className="notice"><p>Bạn có một ván chưa xong.</p><a className="btn primary" href={`#${open.startsWith('/') ? open : `/phong/${open}`}`}>Quay lại ván đang chơi</a></div>}
      <p>Tạo phòng rồi gửi link. Bạn của bạn mở link là chơi được, không cần tài khoản.</p>
      <NameField />
      <Choice label="Bạn cầm quân" value={color} onChange={setColor} options={[{ value: 'w', label: sides.w }, { value: 'b', label: sides.b }, { value: 'random', label: 'Ngẫu nhiên' }]} />
      <Choice label="Thời gian mỗi bên" value={time} onChange={setTime} options={TIME_CONTROLS.map((t, i) => ({ value: i, label: t.label }))} />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <button className="btn primary big" disabled={busy} onClick={() => void create()}>{busy ? 'Đang tạo phòng…' : 'Tạo phòng'}</button>
      <form className="join" onSubmit={(e) => { e.preventDefault(); enter() }}>
        <label className="field">Có mã phòng hoặc link<input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="none" autoCorrect="off" /></label>
        <button className="btn" disabled={!code.trim()}>Vào phòng</button>
      </form>
    </div>
  )
}

/** Keeps one room in sync: live signals when possible, polling always, and moves resent until they land. */
function useRoom(id: string, rules: Rules) {
  const [room, setRoom] = useState<{ s: RoomState; at: number } | null>(null)
  const [fatal, setFatal] = useState('')
  const [offline, setOffline] = useState(false)
  const [live, setLive] = useState(false)
  const [pending, setPending] = useState<{ ply: number; move: string } | null>(null)
  const latest = useRef<RoomState | null>(null)

  const accept = useCallback((s: RoomState) => {
    setOffline(false)
    const kept = newer(latest.current, s)
    if (kept !== s) return
    latest.current = s
    setRoom({ s, at: Date.now() })
    setPending((p) => (p && (s.moves.length > p.ply || s.status === 'over') ? null : p))
  }, [])
  const fail = useCallback((e: unknown) => { if (e instanceof RoomError && !e.retry) setFatal(e.message); else setOffline(true) }, [])
  const refresh = useCallback(() => roomState(id).then(accept, fail), [id, accept, fail])

  useEffect(() => {
    void refresh()
    const stop = watchRoom(id, () => void refresh(), setLive)
    const wake = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    return () => { stop(); document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake) }
  }, [id, refresh])
  useEffect(() => {
    if (fatal) return
    const t = setInterval(() => void refresh(), live && !offline ? 8000 : 1500)
    return () => clearInterval(t)
  }, [live, offline, fatal, refresh])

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
  const { go, href, replace } = useNav()
  const { room, fatal, offline, pending, setPending, accept, act } = useRoom(id, rules)
  const [view, setView] = useState<number | null>(null)
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState('')
  const [copied, setCopied] = useState(false)
  const s = room?.s
  const count = useRef<number | null>(null)

  const key = s?.moves.join(' ') ?? ''
  const received = useMemo(() => legalPrefix(key ? key.split(' ') : [], rules), [key])
  const broken = !!s && received.length < s.moves.length
  const moves = useMemo(() => (pending && pending.ply === received.length ? [...received, pending.move] : received), [received, pending])
  const chess = useMemo(() => rules.replay(moves), [moves])
  const sans = useMemo(() => chess.history(), [chess])
  const turn = chess.turn()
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

  // Sounds, and saving the finished game.
  useEffect(() => {
    if (!s) return
    if (count.current !== null && moves.length > count.current) play(rules.lastMove(chess)?.captured ? 'capture' : 'move')
    count.current = moves.length
  }, [moves.length, !!s])
  useEffect(() => {
    if (s?.status !== 'over' || (s.sport ?? 'chess') !== sport.id || !s.seat || !s.result || !s.reason || s.reason === 'aborted') return
    if (store.get().games.some((g) => g.id === s.id)) return
    play('end')
    store.recordGame({ id: s.id, at: new Date().toISOString(), kind: 'friend', moves: received, white: s.white || sides.w, black: s.black || sides.b, me: s.seat, result: s.result, reason: s.reason, rated: false })
  }, [s?.status])
  useEffect(() => { if (s?.nextId && s.seat) replace(`/phong/${s.nextId}`) }, [s?.nextId])
  // Remember an unfinished game so the Friends page can lead back to it.
  const other = s && (s.sport ?? 'chess') !== sport.id ? SPORTS[s.sport] : null
  useEffect(() => { if (other) replaceWith(`${other.path}/phong/${id}`) }, [other])
  const mine = !!s?.seat && s.status !== 'over' && !other
  useEffect(() => {
    const here = `${sport.path}/phong/${id}`
    if (mine && settings.get().room !== here) settings.update(() => ({ room: here }))
    if (!mine && (s || fatal) && [here, id].includes(settings.get().room)) settings.update(() => ({ room: '' }))
  }, [mine, !!s, fatal])

  if (fatal) return <div className="page narrow"><Buddy size={120} mood="oops" /><h1>Không vào được phòng</h1><p>{fatal}</p><a className="btn primary" href={href('/ban-be')}>Tạo phòng mới</a></div>
  // A link can carry the wrong game, for instance a code typed by hand: the server knows which it is.
  if (!s || (s.sport ?? 'chess') !== sport.id) return <div className="page narrow"><Buddy size={120} mood="think" /><h1>Đang mở phòng…</h1>{offline && <p className="notice bad">Không kết nối được máy chủ. Đang thử lại.</p>}</div>

  const clockText = TIME_CONTROLS.find((t) => t.base * 1000 === s.baseMs && t.inc * 1000 === s.incMs)?.label ?? `${s.baseMs / 60_000} phút`

  if (s.status === 'waiting' && s.seat) {
    const link = roomLink(`${sport.path}/phong/${id}`)
    const share = () => {
      if (navigator.share) void navigator.share({ title: 'Ô Cờ', text: `Vào đánh với mình một ván ${sport.called}`, url: link }).catch(() => {})
      else void navigator.clipboard?.writeText(link).then(() => setCopied(true))
    }
    return (
      <div className="page narrow">
        <Buddy size={112} mood="happy" />
        <h1>Gửi link này cho bạn của bạn</h1>
        <p>Ván sẽ bắt đầu ngay khi người kia vào. Bạn cầm quân {sides[s.seat]}, {clockText}.</p>
        <input className="link-box" readOnly value={link} aria-label="Link mời" onFocus={(e) => e.target.select()} />
        <button className="btn primary big" onClick={share}>{copied ? 'Đã chép link' : 'Gửi link mời'}</button>
        <p className="quiet">Mã phòng: <strong>{id}</strong>. Giữ trang này mở để chờ.</p>
        {offline && <p className="notice bad">Mất kết nối. Đang thử lại.</p>}
      </div>
    )
  }
  if (s.status === 'waiting') {
    const enter = async () => {
      setJoining(true); setJoinError('')
      try { accept(await joinRoom(id, settings.get().name.trim())) } catch (e) { setJoinError(message(e)) }
      setJoining(false)
    }
    return (
      <div className="page narrow setup">
        <Buddy size={112} mood="joy" />
        <h1>{s.white || s.black || 'Một người bạn'} mời bạn chơi {sport.called}</h1>
        <p>Bạn cầm quân {sides[s.free ?? 'w']}, {clockText}.</p>
        <NameField />
        {joinError && <p className="notice bad" role="alert">{joinError}</p>}
        <button className="btn primary big" disabled={joining} onClick={() => void enter()}>{joining ? 'Đang vào…' : 'Vào chơi'}</button>
      </div>
    )
  }

  const me = s.seat
  const bottom: Color = me ?? 'w'
  const top = opposite(bottom)
  const nameOf = (c: Color) => (c === 'w' ? s.white : s.black) || sides[c]
  const over = s.status === 'over'
  const ply = view ?? moves.length
  const live = ply === moves.length
  const shown = live ? chess : rules.replay(moves.slice(0, ply))
  const bar = (c: Color) => <PlayerBar active={!over && turn === c} extra={<Extra chess={shown} color={c} />} face={<Buddy size={40} rival={c !== bottom} />} name={nameOf(c)} note={c === me ? 'bạn' : undefined} clock={time(c)} />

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
        {broken && <p className="notice bad">Máy bên kia gửi một nước không hợp lệ. Hai bên tải lại trang để tiếp tục.</p>}
        {!me && <p className="notice">Bạn đang xem. Phòng này đã đủ hai người.</p>}
        {over && s.result && s.reason && (
          <div className="status solved" aria-live="polite">
            <Buddy size={76} mood={me && s.result === winFor(me) ? 'joy' : me && s.result === winFor(opposite(me)) ? 'oops' : 'happy'} />
            <div>
            <h2>{titleOf(sport, s.result, s.reason, me)}</h2>
            <p>Kết thúc do {reasonText(sport, s.reason)}.</p>
            {me && (
              <div className="row">
                <button className="btn primary" disabled={s.rematchOffer === me} onClick={() => void act('rematch')}>
                  {s.rematchOffer === me ? 'Đang chờ người kia…' : s.rematchOffer ? 'Nhận lời đấu lại' : 'Đấu lại, đổi màu'}
                </button>
                {sport.study && s.reason !== 'aborted' && <button className="btn" onClick={() => go(`/phan-tich/${s.id}`)}>Phân tích ván này</button>}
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
        <MoveList sans={sans} ply={ply} onSelect={(p) => setView(p === moves.length ? null : p)} />
        {!live && <button className="btn" onClick={() => setView(null)}>Về thế hiện tại</button>}
        {!over && me && (
          <div className="row">
            {s.moves.length >= 2 && <button className="btn" disabled={!!s.drawOffer} onClick={() => void act('draw')}>{s.drawOffer === me ? 'Đã xin hòa' : 'Xin hòa'}</button>}
            {s.moves.length < 2 ? <ConfirmButton confirm="Chắc chắn hủy ván?" onConfirm={() => void act('resign')}>Hủy ván</ConfirmButton>
              : <ConfirmButton confirm="Chắc chắn đầu hàng?" onConfirm={() => void act('resign')}>Đầu hàng</ConfirmButton>}
          </div>
        )}
      </aside>
    </div>
  )
}
