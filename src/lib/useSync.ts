import { useCallback, useEffect, useRef, useState } from 'react'
import { RoomError, newer, watchRoom } from './online'

/** When something is due by this browser's clock. The server never says less than nothing left, so once a time is up every further
 *  answer would seem to set it anew: then the first moment counts. `key` names what is waited for. */
export function useDue(key: string, left: number | null, at: number): number | null {
  const known = useRef<{ key: string; when: number } | null>(null), when = left === null ? null : at + left
  if (when === null) known.current = null
  else if (known.current?.key !== key || left! > 0 || when < known.current.when) known.current = { key, when }
  return known.current?.when ?? null
}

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
  const again = useRef(() => {})
  const fail = useCallback((e: unknown) => {
    // Left while a request was on its way: the room is still there to watch.
    if (e instanceof RoomError && e.code === 'NOT_A_PLAYER') again.current()
    else if (e instanceof RoomError && !e.retry) setFatal(e.message)
    else setOffline(true)
  }, [])
  const refresh = useCallback(() => load(id).then(accept, fail), [id, accept, fail])
  again.current = () => void refresh()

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
