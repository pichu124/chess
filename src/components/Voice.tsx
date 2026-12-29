import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { type Hosted, hostHush } from '../lib/host'
import { type Member, useVoice, voice, voiceReady } from '../lib/voice'

const MIC = 'M12 4a3 3 0 0 1 3 3v4a3 3 0 0 1-6 0V7a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v3M9 20h6', EAR = 'M4 15v-3a8 8 0 0 1 16 0v3M4 14.5h2.5v5H5a1 1 0 0 1-1-1zM20 14.5h-2.5v5H19a1 1 0 0 0 1-1z', OFF = 'M4 4l16 16'
const Sign = ({ d, off }: { d: string; off?: boolean }) => <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={d} />{off && <path d={OFF} className="slash" />}</svg>
const about = (m: Member) => (m.state === 'failed' ? 'Không nối được' : m.state === 'linking' ? 'Đang nối…' : !m.hear ? (m.mic ? 'Đang tắt tiếng bàn' : 'Đang tắt tiếng và micro') : m.mic ? (m.loud ? 'Đang nói' : 'Đang bật micro') : 'Chỉ nghe')

/** What the voice panel needs of a room. */
type Room = Pick<Hosted, 'hosting' | 'hush'> & { id: string }
/** Talking with the table, from the header so that it is within reach in every game. Shown only to people who sit there. `heir` is the table these people move to next. */
export function Voice<T extends Room>({ s, accept, topic, name, heir }: { s: T; accept: (s: T) => void; topic: string; name: string; heir?: string | null }) {
  const [spot, setSpot] = useState<HTMLElement | null>(null)
  useLayoutEffect(() => setSpot(document.getElementById('voice-spot')), [])
  useEffect(() => (voiceReady ? voice.attach(topic) : undefined), [topic])
  useEffect(() => { if (voiceReady) voice.describe(name, heir ?? '') }, [name, heir, topic])
  useEffect(() => voice.shut(s.hush), [s.hush, topic])
  return voiceReady && spot ? createPortal(<Panel onHush={s.hosting ? async (off) => accept(await hostHush<T>(s.id, off)) : undefined} />, spot) : null
}

function Panel({ onHush }: { onHush?: (off: boolean) => Promise<void> }) {
  const v = useVoice(), [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus() } }
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key) }
  }, [open])
  const n = v.members.length, loud = v.members.some((m) => m.loud), failed = v.members.some((m) => m.state === 'failed')
  const [busy, setBusy] = useState(false), hush = (off: boolean) => { setBusy(true); void onHush!(off).catch(() => {}).then(() => setBusy(false)) }
  const said = v.shut ? 'chủ phòng đang tắt' : v.joined ? `${v.held ? v.held.toLowerCase() : v.mic ? 'micro đang bật' : 'micro đang tắt'}, ${v.hear ? 'đang nghe' : 'đang tắt tiếng bàn'}` : n ? `${n} người đang nói chuyện` : 'chưa bật'
  return (
    <div className={`voice${v.joined ? ' on' : ''}${loud ? ' loud' : ''}`} ref={box} onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}>
      <button className="voice-now" aria-expanded={open} aria-controls="voice-box" aria-label={`Nói chuyện với bàn, ${said}`} onClick={() => setOpen(!open)}>
        {v.joined && !v.hear ? <Sign d={EAR} off /> : <Sign d={MIC} off={v.shut || (v.joined && !v.mic)} />}<span>Voice</span>{n > 0 && !v.shut && <b>{n}</b>}
      </button>
      {open && (
        <div id="voice-box">
          <h2>Nói chuyện với bàn</h2>
          {n > 0 && !v.shut && <ul>{v.members.map((m) => <li key={m.id} className={m.loud ? 'loud' : ''}><Sign d={m.hear ? MIC : EAR} off={!m.mic || !m.hear} /><strong>{m.me ? 'Bạn' : m.name || 'Một người'}</strong><small>{v.joined ? `${about(m)}${m.mic && m.delay >= 250 ? `, trễ ${(m.delay / 1000).toLocaleString('vi', { maximumFractionDigits: 1 })} giây` : ''}` : m.mic ? 'Đang bật micro' : 'Chỉ nghe'}</small></li>)}</ul>}
          {v.shut ? <p>{onHush ? 'Bạn đang tắt voice của cả phòng. Bật lại thì ai muốn nói chuyện tự vào lại.' : 'Chủ phòng đang tắt voice của cả phòng.'}</p> : v.joined ? <>
            {n < 2 && <p>Chưa có ai khác. Người trong bàn sẽ thấy số 1 trên nút Voice.</p>}
            <button className="voice-switch" role="switch" aria-checked={v.mic} disabled={v.asking || !!v.held} onClick={() => void voice.setMic(!v.mic)}><Sign d={MIC} off={!v.mic} /><span>{v.held ? v.held : v.asking ? 'Đang mở micro…' : 'Micro của bạn'}</span><i /></button>
            <button className="voice-switch" role="switch" aria-checked={v.hear} onClick={() => voice.setHear(!v.hear)}><Sign d={EAR} off={!v.hear} /><span>Nghe cả bàn</span><i /></button>
            {v.error && <p className="notice bad" role="alert">{v.error}</p>}
            {v.blocked && v.hear && <button className="btn primary" onClick={() => voice.unblock()}>Chạm để bật tiếng</button>}
            {failed && <p className="notice bad" role="alert">Mạng của một bên không cho nối thẳng. Thử lại, hoặc đổi sang Wi-Fi khác. <button className="btn" onClick={() => voice.retry()}>Nối lại</button></p>}
            {n > 1 && <details><summary>Thấy tiếng bị trễ?</summary><p>Tai nghe Bluetooth tự làm trễ thêm khá nhiều. Thử tai nghe dây hoặc loa ngoài, rồi đến Wi-Fi gần hơn hoặc đổi sang 4G.</p></details>}
            <button className="btn" onClick={() => voice.leave()}>Rời voice</button>
          </> : <>
            <p>Không vào thì bạn không nghe ai và không ai nghe bạn.</p>
            <div className="row"><button className="btn primary" onClick={() => void voice.join(true)}>Vào nói chuyện</button><button className="btn" onClick={() => void voice.join(false)}>Chỉ nghe</button></div>
            <small>Tiếng nói đi thẳng giữa các máy trong bàn và không được ghi lại. Để nối được, các máy thấy địa chỉ mạng của nhau.</small>
          </>}
          {onHush && <button className="voice-switch" role="switch" aria-checked={!v.shut} disabled={busy} onClick={() => hush(!v.shut)}><Sign d={MIC} off={v.shut} /><span>Voice cho cả phòng</span><i /></button>}
        </div>
      )}
    </div>
  )
}
