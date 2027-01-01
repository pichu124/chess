import { type ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { type Hosted, hostAnswer, hostRefuse, seatAsk, seatUnask } from '../lib/host'
import { RoomError, message } from '../lib/online'
import { play } from '../lib/sound'

type Room = Hosted & { id: string }
export interface Door<T> {
  /** Sits down, or asks the host first where that is needed. */
  enter: (seat: number | null) => Promise<T>
  /** This browser has asked and waits for the answer. */
  asking: boolean
  /** Who waits for that seat. */
  at: (seat: number) => string | null
  /** Everybody waiting, for rooms where nobody picks a seat. */
  queue: string[]
  /** What the host has to answer, or how it stands with one's own request. */
  bar: ReactNode
}
const nameOf = (a: { name: string; mine: boolean }) => (a.mine ? 'Bạn' : a.name || 'Một người bạn')
const RENEW = 60_000

/** The way to a seat. Everybody with the link watches; the host lets people in, and once let in they come and go as they like.
 *  `open` says whether somebody new could sit down right now, `host` is the host's name if they are seated. */
export function useDoor<T extends Room>({ s, seated, open, host, room = 'phòng', accept, join }: {
  s: T | undefined; seated: boolean; open: boolean; host?: string; room?: 'phòng' | 'bàn'; accept: (s: T) => void; join: (seat: number | null) => Promise<T>
}): Door<T> {
  /** The seat to take as soon as the host agrees. */
  const wish = useRef<{ seat: number | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [read, setRead] = useState(false)
  const id = s?.id ?? '', state = seated ? undefined : s?.asked?.state, asking = state === 'wait', free = !s?.door || s.hosting || state === 'yes'

  const enter = async (seat: number | null): Promise<T> => {
    setError('')
    if (free) try { return await join(seat) } catch (e) { if (!(e instanceof RoomError) || e.code !== 'ASK_FIRST') throw e }
    wish.current = { seat }
    try { return await seatAsk<T>(id, seat) } catch (e) { wish.current = null; throw e }
  }
  useEffect(() => {
    if (!s) return
    if (seated || state === 'no') wish.current = null
    else if (asking) wish.current = { seat: s.asked!.seat }
    else if (wish.current && !free) wish.current = null
    else if (wish.current && open) {
      const { seat } = wish.current
      wish.current = null
      // Somebody may have been quicker; then any other seat will do.
      void join(seat).catch((e: unknown) => { if (seat !== null && e instanceof RoomError && e.code === 'SEAT_TAKEN') return join(null); throw e }).then((r) => { play('good'); accept(r) }).catch((e: unknown) => setError(message(e)))
    }
  }, [s])
  useEffect(() => { if (state !== 'no') setRead(false) }, [state])

  // A request lives only as long as somebody says that they still want in. Phones stop the clock of a page in the background, so also on coming back.
  const now = useRef({ asking, seat: null as number | null }); now.current = { asking, seat: s?.asked?.seat ?? null }
  useEffect(() => {
    if (!asking) return
    const again = () => void seatAsk<T>(id, now.current.seat).then(accept, () => {}), back = () => { if (document.visibilityState === 'visible') again() }
    const t = setInterval(again, RENEW)
    document.addEventListener('visibilitychange', back)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back) }
  }, [asking, id])
  // Going to another page takes the request back; the next hand or game of the same room does not.
  useEffect(() => () => { const was = now.current.asking; setTimeout(() => { if (was && !window.location.hash.includes(id)) void seatUnask(id).catch(() => {}) }, 500) }, [id])

  const asks = s?.asks ?? [], first = s?.hosting ? asks[0] : undefined, newest = s?.hosting ? asks.at(-1)?.n ?? 0 : 0, heard = useRef(0)
  useEffect(() => { if (newest > heard.current) { heard.current = newest; play('good') } }, [newest])
  const run = async (work: () => Promise<T>) => {
    setBusy(true); setError('')
    try { accept(await work()) } catch (e) { setError(message(e)) }
    setBusy(false)
  }
  const who = host ?? `chủ ${room}`, Who = who.charAt(0).toUpperCase() + who.slice(1)
  let bar: ReactNode = null
  if (first) bar = <><p><strong>{nameOf(first)}</strong> muốn vào chơi{asks.length > 1 && <small>và {asks.length - 1} người nữa</small>}</p>
    <button className="btn primary" disabled={busy} onClick={() => void run(() => hostAnswer<T>(id, first.n, true))}>Đồng ý</button><button className="btn" disabled={busy} onClick={() => void run(() => hostAnswer<T>(id, first.n, false))}>Từ chối</button>{asks.length > 2 && <button className="btn" disabled={busy} onClick={() => void run(() => hostRefuse<T>(id))}>Từ chối cả {asks.length} người</button>}</>
  else if (asking) bar = <><p>Đang chờ {who} đồng ý{s!.hostAway && <small>Chủ {room} đang vắng. Người đang ngồi nhận làm chủ {room} thì duyệt được cho bạn.</small>}</p><button className="btn" disabled={busy} onClick={() => { wish.current = null; void run(() => seatUnask<T>(id)) }}>Thôi</button></>
  else if (error) bar = <><p>{error}</p><button className="btn" onClick={() => setError('')}>Đã hiểu</button></>
  else if (state === 'no' && !read) bar = <><p>{Who} chưa cho bạn vào chơi<small>Bạn vẫn xem được, và xin lại được sau một phút.</small></p><button className="btn" onClick={() => setRead(true)}>Đã hiểu</button></>
  else if (state === 'yes' && !open && wish.current) bar = <p>{Who} đã đồng ý<small>Có chỗ trống là bạn được vào.</small></p>
  return {
    enter, asking, queue: asks.map(nameOf), at: (seat) => { const a = asks.find((x) => x.seat === seat); return a ? nameOf(a) : null },
    bar: bar && createPortal(<div className="ask-bar" role="status">{bar}{first && error && <p className="wrong" role="alert">{error}</p>}</div>, document.body),
  }
}

/** In an empty seat somebody waits for. */
export const Asked = ({ name }: { name: string }) => <span className="asked"><b>{name}</b><small>Chờ duyệt</small></span>
