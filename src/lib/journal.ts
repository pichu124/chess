import { useSyncExternalStore } from 'react'
import type { PokerHand } from './poker'

/** Hands kept on this device, so that they can still be read when the table is gone. */
export interface Kept extends PokerHand { room: string }
const KEY = 'o-co:poker:hands', MOST = 400
const sound = (h: unknown): h is Kept => { const x = h as Kept; return !!x && typeof x.room === 'string' && typeof x.hand === 'number' && typeof x.seat === 'number' && [x.board, x.acts, x.names, x.stacks, x.paid, x.cards, x.result?.won, x.result?.pots].every(Array.isArray) && typeof x.result.shown === 'object' }
const read = (): Kept[] | null => { try { const l: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(l) ? l.filter(sound) : [] } catch { return null } }

let list: Kept[] = typeof localStorage === 'undefined' ? [] : read() ?? []
const heard = new Set<() => void>()
const tell = () => heard.forEach((f) => f())
if (typeof addEventListener !== 'undefined') addEventListener('storage', (e) => { if (e.key === KEY) { list = read() ?? list; tell() } })

/** Newest first, whichever table they come from. */
export function keepHands(room: string, hands: PokerHand[]) {
  if (!hands.length) return
  // Another tab may have added some meanwhile.
  const old = read() ?? list, fresh = hands.filter((h) => !old.some((o) => o.room === room && o.hand === h.hand)).map((h) => ({ ...h, room }))
  list = [...fresh, ...old].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, MOST)
  for (const n of [MOST, 150, 40]) try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, n))); break } catch { /* full: keep fewer */ }
  tell()
}
export const lastKept = (room: string) => list.reduce((n, h) => (h.room === room ? Math.max(n, h.hand) : n), 0)
export const useHands = () => useSyncExternalStore((f) => { heard.add(f); return () => { heard.delete(f) } }, () => list)
