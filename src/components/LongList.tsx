import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'

/** A list that scrolls by itself and asks for older entries when its end comes near. */
export function LongList({ children, more, busy, onMore, label, older = 'Xem ván cũ hơn' }: { children: ReactNode; more: boolean; busy?: boolean; onMore: () => void; label: string; older?: string }) {
  return (
    <ul className="past long" tabIndex={0} aria-label={label} onScroll={(e) => { const l = e.currentTarget; if (more && !busy && l.scrollTop + l.clientHeight > l.scrollHeight - 120) onMore() }}>
      {children}
      {more && <li className="older"><button className="btn" disabled={busy} onClick={onMore}>{busy ? 'Đang tải…' : older}</button></li>}
    </ul>
  )
}

/** Brings a row that was just opened into view, inside its list as well. */
export function useInView<T extends HTMLElement>(open: boolean, ready: unknown = null) {
  const row = useRef<T>(null)
  useEffect(() => { if (open) row.current?.scrollIntoView({ block: 'nearest' }) }, [open, !!ready])
  return row
}

/** Hands from before the ones that came with the room, a page at a time. `floor` is the oldest one covered so far. */
export function usePast<T extends { hand: number }>(recent: readonly T[], load: (before: number) => Promise<T[]>) {
  const [older, setOlder] = useState<T[]>([])
  const [busy, setBusy] = useState(false)
  const [end, setEnd] = useState(false)
  const alive = useRef(true), loading = useRef(false)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  // Everything seen since the page was opened is kept: the room itself only carries the last ten.
  const kept = useRef(new Map<number, T>())
  for (const h of recent) if (!kept.current.has(h.hand)) kept.current.set(h.hand, h)
  for (const h of older) kept.current.set(h.hand, h)
  const list = [...kept.current.values()].sort((a, b) => b.hand - a.hand), floor = list.at(-1)?.hand ?? 1
  const next = useCallback(() => {
    if (loading.current) return
    loading.current = true; setBusy(true)
    load(floor).then((l) => { if (!alive.current) return; setOlder((o) => [...o, ...l]); if (!l.length) setEnd(true) }, () => {}).finally(() => { loading.current = false; if (alive.current) setBusy(false) })
  }, [floor, load])
  return { list, floor: end ? 1 : floor, more: list.length > 0 && floor > 1 && !end, busy, next }
}
