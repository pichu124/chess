import { useEffect, useRef, useState } from 'react'
import { FACES, PHRASES, type Said, type Shown, hear, phraseOf } from '../lib/says'
import { store as settings, useSettings } from '../lib/store'
import { Buddy } from './Buddy'

/** The bubbles to show now, by seat. `me` is one's own seat, which muting leaves alone. */
export function useTalk(said: readonly Said[] | undefined, me: string | null): Record<string, number> {
  const [shown, setShown] = useState<Record<string, Shown>>({})
  const seen = useRef(0), now = useRef(shown)
  const muted = useSettings((s) => s.muted)
  const put = (list: readonly Said[]) => {
    const next = hear(now.current, list, seen.current, Date.now())
    seen.current = next.seen; now.current = next.shown
    setShown(next.shown)
  }
  useEffect(() => { if (said?.some((s) => s.n > seen.current)) put(said) }, [said])
  useEffect(() => {
    const ends = Object.values(shown).map((s) => s.until)
    if (!ends.length) return
    const t = setTimeout(() => put([]), Math.max(0, Math.min(...ends) - Date.now()) + 20)
    return () => clearTimeout(t)
  }, [shown])
  return Object.fromEntries(Object.entries(shown).filter(([by]) => !muted || by === me).map(([by, s]) => [by, s.code]))
}

export function Bubble({ code }: { code: number | undefined }) {
  const p = code === undefined ? undefined : phraseOf(code)
  return <span className="say-spot" role="status">{p && <span key={code} className={`bubble${p.mood ? ' face' : ''}`} {...(p.mood ? { role: 'img', 'aria-label': `Mặt ${p.text}` } : {})}>{p.mood ? <Buddy size={40} mood={p.mood} /> : p.text}</span>}</span>
}

/** The list of phrases. Closes after one is sent; the next can follow a moment later. */
export function Talk({ onSay }: { onSay: (code: number) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [wait, setWait] = useState(false)
  const [failed, setFailed] = useState(false)
  const muted = useSettings((s) => s.muted)
  useEffect(() => { if (!wait) return; const t = setTimeout(() => setWait(false), 1600); return () => clearTimeout(t) }, [wait])
  const say = (code: number) => { setOpen(false); setWait(true); setFailed(false); onSay(code).catch(() => setFailed(true)) }
  return (
    <div className="talk">
      <button className="btn" aria-expanded={open} disabled={wait} onClick={() => setOpen(!open)}>{open ? 'Đóng' : 'Nói một câu'}</button>
      {failed && <p className="quiet" role="alert">Câu vừa rồi chưa gửi được. Thử lại sau một lát.</p>}
      {open && (
        <div className="panel phrases">
          <div>{PHRASES.map((p) => <button key={p.code} type="button" onClick={() => say(p.code)}>{p.text}</button>)}</div>
          <div className="faces">{FACES.map((p) => <button key={p.code} type="button" aria-label={`Mặt ${p.text}`} onClick={() => say(p.code)}><Buddy size={44} mood={p.mood} /></button>)}</div>
          <label className="check"><input type="checkbox" checked={muted} onChange={(e) => settings.update(() => ({ muted: e.target.checked }))} /> Ẩn câu nói của người khác</label>
        </div>
      )}
    </div>
  )
}
