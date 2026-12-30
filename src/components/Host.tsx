import { useEffect, useState } from 'react'
import { type Hosted, hostClaim, hostClose, hostDoor, hostGive, hostHush, hostSet } from '../lib/host'
import { isClosed, message } from '../lib/online'
import { useNav } from '../lib/sport'
import { store as settings } from '../lib/store'
import { Buddy } from './Buddy'
import { Slide, type Slider } from './Slide'
import { Choice, ConfirmButton } from './bits'

export type Values = Record<string, number | string>
/** One setting of a room: the same list serves the page that opens a room and the host's panel in it. */
export interface Field { key: string; label: string; options: { value: number | string; label: string }[]; /** Chosen on a slider or typed, instead of from the options. */ slide?: Slider }
export const Fields = ({ of, value, onChange }: { of: Field[]; value: Values; onChange: (v: Values) => void }) => <>{of.map((f) => (f.slide ? <Slide key={f.key} label={f.label} of={f.slide} value={value} onChange={onChange} /> : <Choice key={f.key} label={f.label} value={value[f.key]!} onChange={(v) => onChange({ ...value, [f.key]: v })} options={f.options} />))}</>

export const Switch = ({ on, disabled, onChange, children }: { on: boolean; disabled?: boolean; onChange: (on: boolean) => void; children: string }) => <button type="button" className="voice-switch" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)}><span>{children}</span><i /></button>

export interface Other { seat: number; name: string }

/** Who runs the room. The host also gets its settings, and may pass it on; others may take over from a host who has gone quiet. */
export function HostPanel<T extends Hosted & { id: string }>({ s, seated, others, room = 'phòng', fields, value, pack = (v) => v, playing, accept }: {
  s: T; seated: boolean; others: Other[]; room?: 'phòng' | 'bàn'; fields?: Field[]; value?: Values; pack?: (v: Values) => Record<string, unknown>
  /** A game is on, so that new settings wait for the next. */
  playing: boolean; accept: (s: T) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState<Values | null>(null)
  const [giving, setGiving] = useState(false)
  const run = async (work: () => Promise<T>) => {
    setBusy(true); setError('')
    try { accept(await work()); setGiving(false) } catch (e) { setError(message(e)) }
    setBusy(false); setSent(null)
  }
  const host = others.find((p) => p.seat === s.host)?.name
  if (!s.hosting && !s.hostAway && !host) return null
  return (
    <section className="host-box">
      <h2>{s.hosting ? `Bạn là chủ ${room}` : `Chủ ${room}: ${host ?? 'chưa ngồi vào'}`}</h2>
      {!s.hosting && s.hostAway && seated && <><p>Chủ {room} vắng mặt một lúc rồi. Bạn nhận làm chủ để chơi tiếp được.</p><button className="btn primary" disabled={busy} onClick={() => void run(() => hostClaim<T>(s.id))}>Làm chủ {room}</button></>}
      {s.hosting && <div className="switches">
        <Switch on={!s.door} disabled={busy} onChange={(on) => void run(() => hostDoor<T>(s.id, !on))}>Ai cũng vào chơi được</Switch>
        <p className="quiet">{s.door ? 'Đang tắt: ai muốn chơi thì bạn duyệt.' : `Đang bật: ai có link cũng ngồi vào chơi được luôn.`}</p>
        <Switch on={!s.hush} disabled={busy} onChange={(on) => void run(() => hostHush<T>(s.id, !on))}>{`Voice cho cả ${room}`}</Switch>
      </div>}
      {s.hosting && fields && value && <details open={!playing}>
        <summary>Cài đặt</summary>
        <Fields of={fields} value={sent ?? value} onChange={(v) => { if (busy) return; setSent(v); void run(() => hostSet<T>(s.id, pack(v))) }} />
        {playing && <p className="quiet" role="status">{s.setup ? 'Đã lưu. Cài đặt mới dùng từ ván sau.' : 'Thay đổi ở đây dùng từ ván sau.'}</p>}
      </details>}
      {s.hosting && others.length > 0 && (giving ? <div className="give"><p>Giao quyền chủ {room} cho ai?</p>{others.map((p) => <button key={p.seat} className="btn" disabled={busy} onClick={() => void run(() => hostGive<T>(s.id, p.seat))}>{p.name}</button>)}<button className="btn plain" onClick={() => setGiving(false)}>Thôi</button></div>
        : <button className="btn" onClick={() => setGiving(true)}>Giao quyền chủ {room}</button>)}
      {error && <p className="notice bad" role="alert">{error}</p>}
    </section>
  )
}

/** The way out. A host with company first says what becomes of the room. */
export function LeaveRoom<T extends Hosted & { id: string }>({ s, seated, others, room = 'phòng', label = `Rời ${room}`, back = '/ban-be', busy, leave }: {
  s: T; seated: boolean; others: Other[]; room?: 'phòng' | 'bàn'; label?: string; back?: string; busy?: boolean
  /** Gives up one's seat. */
  leave: () => Promise<unknown>
}) {
  const { go } = useNav()
  const [asking, setAsking] = useState(false)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  if (!seated && !s.hosting) return null
  const run = async (work: () => Promise<unknown>) => {
    setWorking(true); setError('')
    try { await work(); setAsking(false) } catch (e) { setError(message(e)) }
    setWorking(false)
  }
  const close = () => void run(async () => { await hostClose(s.id); settings.update(() => ({ room: '' })); go(back) }), off = busy || working
  const wrong = error && <p className="notice bad" role="alert">{error}</p>
  if (!s.hosting) return <><ConfirmButton confirm={`Chắc chắn ${label.toLowerCase()}?`} disabled={off} onConfirm={() => void run(leave)}>{label}</ConfirmButton>{wrong}</>
  if (!others.length) return <><ConfirmButton confirm={`Đóng ${room} thật?`} disabled={off} onConfirm={close}>Đóng {room}</ConfirmButton>{wrong}</>
  if (!asking) return <button className="btn" onClick={() => setAsking(true)}>{label}</button>
  return (
    <div className="panel leaving" role="group" aria-label={label}>
      <p><strong>Bạn là chủ {room}. Trước khi rời, bạn muốn:</strong></p>
      {others.map((p) => <button key={p.seat} className="btn" disabled={off} onClick={() => void run(async () => { await hostGive(s.id, p.seat); if (seated) await leave(); else go(back) })}>Giao cho {p.name} rồi rời</button>)}
      <ConfirmButton confirm="Đóng thật?" disabled={off} onConfirm={close}>Đóng {room} cho mọi người</ConfirmButton>
      <button className="btn plain" onClick={() => setAsking(false)}>Ở lại</button>
      {wrong}
    </div>
  )
}

/** Says when an empty room will be gone. */
export function Closing({ ms, since, room = 'phòng' }: { ms: number | null; since: number; room?: 'phòng' | 'bàn' }) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => { if (ms === null) return; const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t) }, [ms === null])
  if (ms === null) return null
  const left = Math.max(0, Math.ceil((ms - Math.max(0, now - since)) / 1000))
  return <p className="quiet closing">Chưa có ai vào thì {room} tự đóng sau <b>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</b>.</p>
}

/** In place of a room that cannot be shown. */
export function Gone({ why, back = '/ban-be', room = 'phòng' }: { why: string; back?: string; room?: 'phòng' | 'bàn' }) {
  const { href } = useNav(), closed = isClosed(why), Room = room === 'bàn' ? 'Bàn' : 'Phòng'
  return <div className="page narrow"><Buddy size={120} mood={closed ? 'think' : 'oops'} /><h1>{closed ? `${Room} đã đóng` : `Không vào được ${room}`}</h1><p>{why}</p><a className="btn primary" href={href(back)}>Mở {room} mới</a></div>
}
export const Opening = ({ offline, room = 'phòng' }: { offline: boolean; room?: string }) => <div className="page narrow"><Buddy size={120} mood="think" /><h1>Đang mở {room}…</h1>{offline && <p className="notice bad">Không kết nối được máy chủ. Đang thử lại.</p>}</div>
