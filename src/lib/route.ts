import { useSyncExternalStore } from 'react'

const subscribe = (cb: () => void) => { window.addEventListener('hashchange', cb); return () => window.removeEventListener('hashchange', cb) }
const snapshot = () => window.location.hash.replace(/^#/, '') || '/'

const decode = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }
export function parseRoute(raw: string) {
  const [path, query] = raw.split('?')
  return { raw, parts: path!.split('/').filter(Boolean).map(decode), query: new URLSearchParams(query) }
}
export const useRoute = () => parseRoute(useSyncExternalStore(subscribe, snapshot))
export const go = (path: string) => { window.location.hash = path }
/** Moves on without leaving the current page in the Back history. */
export const replaceWith = (path: string) => window.location.replace(`#${path}`)
