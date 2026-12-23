import { useSyncExternalStore } from 'react'

const subscribe = (cb: () => void) => { window.addEventListener('hashchange', cb); return () => window.removeEventListener('hashchange', cb) }
const snapshot = () => window.location.hash.replace(/^#/, '') || '/'

const decode = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }
export function parseRoute(raw: string) {
  const [path, query] = raw.split('?')
  return { raw, parts: path!.split('/').filter(Boolean).map(decode), query: new URLSearchParams(query) }
}
/** Xiangqi pages are the chess paths under /co-tuong. */
export const XQ_PATH = '/co-tuong'
export function splitSport(parts: string[]): { sport: 'chess' | 'xiangqi'; parts: string[] } {
  return parts[0] === 'co-tuong' ? { sport: 'xiangqi', parts: parts.slice(1) } : { sport: 'chess', parts }
}
export const useRoute = () => parseRoute(useSyncExternalStore(subscribe, snapshot))
export const go = (path: string) => { window.location.hash = path }
/** Moves on without leaving the current page in the Back history. */
export const replaceWith = (path: string) => window.location.replace(`#${path}`)
