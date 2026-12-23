import { useSyncExternalStore } from 'react'

const subscribe = (cb: () => void) => { window.addEventListener('hashchange', cb); return () => window.removeEventListener('hashchange', cb) }
const snapshot = () => window.location.hash.replace(/^#/, '') || '/'

export function useRoute() {
  const raw = useSyncExternalStore(subscribe, snapshot)
  const [path, query] = raw.split('?')
  return { raw, parts: path!.split('/').filter(Boolean).map(decodeURIComponent), query: new URLSearchParams(query) }
}
export const go = (path: string) => { window.location.hash = path }
