import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Board } from '../components/Board'
import { Choice, ConfirmButton, MoveList, PlayerBar } from '../components/bits'
import { timeoutOutcome } from '../lib/clock'
import { type Color, opposite, outcomeOf, replay, toSan } from '../lib/game'
import { type RoomAction, RoomError, type RoomState, createRoom, joinRoom, legalPrefix, newer, onlineReady, roomAction, roomLink, roomState, sendMove, watchRoom } from '../lib/online'
import { go, replaceWith } from '../lib/route'
import { play } from '../lib/sound'
import { store, useStore } from '../lib/store'
import { REASON, TIME_CONTROLS, resultTitle } from '../lib/text'

const message = (e: unknown) => (e instanceof RoomError ? (e.retry ? 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.' : e.message) : 'Có lỗi xảy ra. Thử lại.')

function NameField() {
  const name = useStore((s) => s.name)
  return <label className="field">Tên của bạn<input maxLength={24} value={name} placeholder="Ví dụ: Bình" onChange={(e) => store.update(() => ({ name: e.target.value }))} /></label>
}

export function Friends() {
  const [color, setColor] = useState<Color | 'random'>('random')
  const [time, setTime] = useState(3)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const open = useStore((s) => s.room)
  if (!onlineReady) {
    return (
      <div className="page narrow">
        <h1>Chơi với bạn bè</h1>
        <p className="notice">Phần chơi online chưa được nối với máy chủ. Các phần khác vẫn dùng bình thường.</p>
        <a className="btn primary" href="#/dau-may">Đấu với máy</a>
      </div>
    )
  }
  const create = async () => {
    setBusy(true); setError('')
    try {
      const tc = TIME_CONTROLS[time]!
      go(`/phong/${(await createRoom(store.get().name.trim(), tc.base, tc.inc, color)).id}`)
    } catch (e) { setError(message(e)); setBusy(false) }
  }
  const enter = () => { const id = /([a-z0-9]{8})\/?$/i.exec(code.trim())?.[1]; if (id) go(`/phong/${id.toLowerCase()}`); else setError('Mã phòng gồm 8 chữ và số.') }
  return (
    <div className="page narrow setup">
      <h1>Chơi với bạn bè</h1>
      {open && <div className="notice"><p>Bạn có một ván chưa xong.</p><a className="btn primary" href={`#/phong/${open}`}>Quay lại ván đang chơi</a></div>}
      <p>Tạo phòng rồi gửi link. Bạn của bạn mở link là chơi được, không cần tài khoản.</p>
      <NameField />
      <Choice label="Bạn cầm quân" value={color} onChange={setColor} options={[{ value: 'w', label: 'Trắng' }, { value: 'b', label: 'Đen' }, { value: 'random', label: 'Ngẫu nhiên' }]} />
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
function useRoom(id: string) {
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
      const o = outcomeOf(replay([...base, pending.move]))
      const bare = timeoutOutcome(replay(base), base.length % 2 ? 'b' : 'w').reason === 'timeout-insufficient'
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
  const { room, fatal, offline, pending, setPending, accept, act } = useRoom(id)
  const [view, setView] = useState<number | null>(null)
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState('')
  const [copied, setCopied] = useState(false)
  const s = room?.s
  const count = useRef<number | null>(null)

  const key = s?.moves.join(' ') ?? ''
  const received = useMemo(() => legalPrefix(key ? key.split(' ') : []), [key])
  const broken = !!s && received.length < s.moves.length
  const moves = useMemo(() => (pending && pending.ply === received.length ? [...received, pending.move] : received), [received, pending])
  const chess = useMemo(() => replay(moves), [moves])
  const sans = useMemo(() => toSan(moves), [moves])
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
    const claim = () => void act('timeout', timeoutOutcome(chess, serverTurn).reason === 'timeout-insufficient')
    const t = setTimeout(claim, Math.max(left <= 0 ? 500 : 0, left) + 50)
    return () => clearTimeout(t)
  }, [room, pending])

  // Sounds, and saving the finished game.
  useEffect(() => {
    if (!s) return
    if (count.current !== null && moves.length > count.current) play(chess.history({ verbose: true }).at(-1)?.captured ? 'capture' : 'move')
    count.current = moves.length
  }, [moves.length, !!s])
  useEffect(() => {
    if (s?.status !== 'over' || !s.seat || !s.result || !s.reason || s.reason === 'aborted') return
    if (store.get().games.some((g) => g.id === s.id)) return
    play('end')
    store.recordGame({ id: s.id, at: new Date().toISOString(), kind: 'friend', moves: received, white: s.white || 'Trắng', black: s.black || 'Đen', me: s.seat, result: s.result, reason: s.reason, rated: false })
  }, [s?.status])
  useEffect(() => { if (s?.nextId && s.seat) replaceWith(`/phong/${s.nextId}`) }, [s?.nextId])
  // Remember an unfinished game so the Friends page can lead back to it.
  const mine = !!s?.seat && s.status !== 'over'
  useEffect(() => {
    if (mine && store.get().room !== id) store.update(() => ({ room: id }))
    if (!mine && (s || fatal) && store.get().room === id) store.update(() => ({ room: '' }))
  }, [mine, !!s, fatal])

  if (fatal) return <div className="page narrow"><h1>Không vào được phòng</h1><p>{fatal}</p><a className="btn primary" href="#/ban-be">Tạo phòng mới</a></div>
  if (!s) return <div className="page narrow"><h1>Đang mở phòng…</h1>{offline && <p className="notice bad">Không kết nối được máy chủ. Đang thử lại.</p>}</div>

  const clockText = TIME_CONTROLS.find((t) => t.base * 1000 === s.baseMs && t.inc * 1000 === s.incMs)?.label ?? `${s.baseMs / 60_000} phút`

  if (s.status === 'waiting' && s.seat) {
    const link = roomLink(id)
    const share = () => {
      if (navigator.share) void navigator.share({ title: 'Ô Cờ', text: 'Vào đánh với mình một ván cờ', url: link }).catch(() => {})
      else void navigator.clipboard?.writeText(link).then(() => setCopied(true))
    }
    return (
      <div className="page narrow">
        <h1>Gửi link này cho bạn của bạn</h1>
        <p>Ván sẽ bắt đầu ngay khi người kia vào. Bạn cầm quân {s.seat === 'w' ? 'Trắng' : 'Đen'}, {clockText}.</p>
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
      try { accept(await joinRoom(id, store.get().name.trim())) } catch (e) { setJoinError(message(e)) }
      setJoining(false)
    }
    return (
      <div className="page narrow setup">
        <h1>{s.white || s.black || 'Một người bạn'} mời bạn chơi</h1>
        <p>Bạn cầm quân {s.free === 'w' ? 'Trắng' : 'Đen'}, {clockText}.</p>
        <NameField />
        {joinError && <p className="notice bad" role="alert">{joinError}</p>}
        <button className="btn primary big" disabled={joining} onClick={() => void enter()}>{joining ? 'Đang vào…' : 'Vào chơi'}</button>
      </div>
    )
  }

  const me = s.seat
  const bottom: Color = me ?? 'w'
  const top = opposite(bottom)
  const nameOf = (c: Color) => (c === 'w' ? s.white : s.black) || (c === 'w' ? 'Trắng' : 'Đen')
  const over = s.status === 'over'
  const ply = view ?? moves.length
  const live = ply === moves.length
  const bar = (c: Color) => <PlayerBar name={nameOf(c)} note={c === me ? 'bạn' : undefined} clock={time(c)} />

  return (
    <div className="play">
      <div className="play-board">
        {bar(top)}
        <Board chess={live ? chess : replay(moves.slice(0, ply))} orientation={bottom} lastMove={moves[ply - 1]}
          movable={me && !over && live && !pending && !broken && turn === me ? me : null} onMove={(m) => { setView(null); setPending({ ply: moves.length, move: m }) }} />
        {bar(bottom)}
      </div>
      <aside className="play-side">
        {offline && <p className="notice bad" role="status">Mất kết nối. Đang nối lại, ván cờ vẫn được giữ.</p>}
        {broken && <p className="notice bad">Máy bên kia gửi một nước không hợp lệ. Hai bên tải lại trang để tiếp tục.</p>}
        {!me && <p className="notice">Bạn đang xem. Phòng này đã đủ hai người.</p>}
        {over && s.result && s.reason && (
          <div className="status solved" aria-live="polite">
            <h2>{resultTitle(s.result, s.reason, me)}</h2>
            <p>Kết thúc do {REASON[s.reason]}.</p>
            {me && (
              <div className="row">
                <button className="btn primary" disabled={s.rematchOffer === me} onClick={() => void act('rematch')}>
                  {s.rematchOffer === me ? 'Đang chờ người kia…' : s.rematchOffer ? 'Nhận lời đấu lại' : 'Đấu lại, đổi màu'}
                </button>
                {s.reason !== 'aborted' && <button className="btn" onClick={() => go(`/phan-tich/${s.id}`)}>Phân tích ván này</button>}
              </div>
            )}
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
