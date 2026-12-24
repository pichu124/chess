import { useCallback, useEffect, useRef, useState } from 'react'
import { RoomError, newer, watchRoom } from './online'

/** Keeps one room up to date: live signals when possible, polling always. */
export function useSync<T extends { id: string; version: number }>(id: string, load: (id: string) => Promise<T>) {
  const [room, setRoom] = useState<{ s: T; at: number } | null>(null)
  const [fatal, setFatal] = useState('')
  const [offline, setOffline] = useState(false)
  const [live, setLive] = useState(false)
  const latest = useRef<T | null>(null)

  const accept = useCallback((s: T) => {
    setOffline(false)
    const kept = newer(latest.current, s)
    if (kept !== s) return
    latest.current = s
    setRoom({ s, at: Date.now() })
  }, [])
  const fail = useCallback((e: unknown) => { if (e instanceof RoomError && !e.retry) setFatal(e.message); else setOffline(true) }, [])
  const refresh = useCallback(() => load(id).then(accept, fail), [id, accept, fail])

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
  return { room, latest, fatal, offline, accept, fail }
}
