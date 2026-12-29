import { useSyncExternalStore } from 'react'

const subscribe = (cb: () => void) => { window.addEventListener('hashchange', cb); return () => window.removeEventListener('hashchange', cb) }
const snapshot = () => window.location.hash.replace(/^#/, '') || '/'

const decode = (s: string) => { try { return decodeURIComponent(s) } catch { return s } }
export function parseRoute(raw: string) {
  const [path, query] = raw.split('?')
  return { raw, parts: path!.split('/').filter(Boolean).map(decode), query: new URLSearchParams(query) }
}
/** Chess has the bare paths; the other games have the same ones under a prefix. */
export const XQ_PATH = '/co-tuong'
export const WALLS_PATH = '/vuot-tuong'
export const CARO_PATH = '/co-caro'
export const QUAN_PATH = '/o-an-quan'
export const FLIP_PATH = '/co-lat'
export const POKER_PATH = '/poker'
export const HORSE_PATH = '/ca-ngua'
export const SHIP_PATH = '/ban-tau'
export const LAND_PATH = '/khai-hoang'
export const WOLF_PATH = '/ma-soi'
export const UNO_PATH = '/la-cuoi'
export const CRAB_PATH = '/bau-cua'
export const BINH_PATH = '/bai-binh'
const PREFIX = { [XQ_PATH]: 'xiangqi', [WALLS_PATH]: 'walls', [CARO_PATH]: 'caro', [QUAN_PATH]: 'quan', [FLIP_PATH]: 'flip', [POKER_PATH]: 'poker', [HORSE_PATH]: 'horses', [BINH_PATH]: 'binh', [SHIP_PATH]: 'ships', [LAND_PATH]: 'land', [WOLF_PATH]: 'wolf', [UNO_PATH]: 'uno', [CRAB_PATH]: 'crab' } as const
type GameId = 'chess' | (typeof PREFIX)[keyof typeof PREFIX]
export function splitSport(parts: string[]): { sport: GameId; parts: string[] } {
  const sport = (PREFIX as Record<string, GameId | undefined>)[`/${parts[0]}`] ?? 'chess'
  return { sport, parts: sport === 'chess' ? parts : parts.slice(1) }
}
export const useRoute = () => parseRoute(useSyncExternalStore(subscribe, snapshot))
export const go = (path: string) => { window.location.hash = path }
/** Moves on without leaving the current page in the Back history. */
export const replaceWith = (path: string) => window.location.replace(`#${path}`)
