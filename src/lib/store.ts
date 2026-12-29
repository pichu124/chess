import { useSyncExternalStore } from 'react'
import type { Color, EndReason, Result } from './game'
import type { Puzzle } from './puzzles'
import type { OwnPuzzle } from './own'
import type { FourOutcome, Seat } from './walls4'
import { START_RATING, updateRating } from './rating'

export const STORAGE_KEY = 'o-co:v1'
export const XQ_STORAGE_KEY = 'o-co:xq:v1'
export const WALLS_STORAGE_KEY = 'o-co:walls:v1'
export const CARO_STORAGE_KEY = 'o-co:caro:v1'
export const QUAN_STORAGE_KEY = 'o-co:quan:v1'
export const FLIP_STORAGE_KEY = 'o-co:flip:v1'
const MAX_GAMES = 300
const MAX_FOURS = 60
const MAX_OWN = 100
const MAX_SEEN = 3000
const MAX_POINTS = 400

export interface GameRecord {
  id: string
  at: string
  kind: 'bot' | 'friend'
  moves: string[]
  white: string
  black: string
  me: Color
  level?: number
  result: Result
  reason: EndReason
  rated: boolean
  accuracy?: { w: number; b: number }
  /** The code shared with this friend, the same in every room. */
  pair?: string
}
/** A finished game of Vượt Tường for four. */
export interface FourRecord extends FourOutcome {
  id: string; at: string; kind: 'bot' | 'friend'; moves: string[]; first: Seat; me: Seat; names: string[]; teams: boolean
}
export interface RatingPoint { at: string; r: number }
export interface AppState {
  name: string
  puzzleRating: number
  puzzleCount: number
  puzzleSolved: number
  puzzleHistory: RatingPoint[]
  gameRating: number
  gameCount: number
  gameHistory: RatingPoint[]
  games: GameRecord[]
  fours: FourRecord[]
  seen: string[]
  mistakes: Puzzle[]
  /** Exercises from one's own games, next one first, and the games already searched for them. */
  own: OwnPuzzle[]
  /** Lessons finished. */
  learned: string[]
  scanned: string[]
  days: Record<string, number>
  daily: Record<string, 'solved' | 'failed'>
  rush: { three: number; five: number }
  sound: boolean
  /** Evenings at a poker table or on the mats of Bài binh and Bầu Cua, newest first. */
  tables: PokerEvening[]
  races: RaceRecord[]
  /** How long sowing and racing take on the board; see lib/pace. */
  pace: number
  /** Show movement even though the device asks for less of it. */
  motion: boolean
  /** The four quick amounts at the poker table; see BetSize in lib/poker. */
  bets: unknown[]
  /** Phrases from others stay hidden. */
  muted: boolean
  /** Friend game still open on this device: a path such as /phong/abcd2345. */
  room: string
  /** Shown on xiangqi pieces: Han characters, or Vietnamese names for beginners. */
  pieces: string
  /** The game shown last, opened again next time. */
  sport: string
}

/** A finished race of Cá ngựa. `place` counts from 1; null when several people shared one screen. */
export interface RaceRecord { id: string; at: string; kind: 'here' | 'friend'; /** In Khai Hoang the points it took to win, in Ma sói one's role, in Lá Cuối the points of the hand; there `place` is 1 for whoever won. */ horses: number; place: number | null; order: string[] }
/** `bots`: played on this device against machines (Bài binh), or with nobody but machines (Bầu Cua). */
export interface PokerEvening { id: string; at: string; hands: number; net: number; names: string[]; bots?: boolean }

const fresh = (): AppState => ({
  name: '', puzzleRating: START_RATING, puzzleCount: 0, puzzleSolved: 0, puzzleHistory: [],
  gameRating: START_RATING, gameCount: 0, gameHistory: [], games: [], fours: [], tables: [], races: [], seen: [], mistakes: [], own: [], learned: [], scanned: [],
  days: {}, daily: {}, rush: { three: 0, five: 0 }, sound: true, pace: 1, motion: false, bets: [], muted: false, room: '', pieces: 'han', sport: 'chess',
})

/** Keeps each saved field only when its type matches, so damaged data never stops the app. */
function parse(raw: string | null): AppState {
  const base = fresh()
  if (!raw) return base
  try {
    const saved: unknown = JSON.parse(raw)
    if (!saved || typeof saved !== 'object') return base
    const out = base as unknown as Record<string, unknown>
    for (const [key, value] of Object.entries(saved)) {
      const def = out[key]
      if (def === undefined || value === null) continue
      if (typeof value === typeof def && Array.isArray(value) === Array.isArray(def)) out[key] = value
    }
    return base
  } catch {
    return base
  }
}

export const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Consecutive practice days ending today, or yesterday if today has no practice yet. */
export function streak(days: Record<string, number>, today: Date): number {
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12)
  if (!days[dayKey(d)]) d.setDate(d.getDate() - 1)
  let n = 0
  while (days[dayKey(d)]) {
    n++
    d.setDate(d.getDate() - 1)
  }
  return n
}

/** Keeps the newest. Games with friends go last, because the record against each friend is counted from them. */
function trim(games: GameRecord[]): GameRecord[] {
  if (games.length <= MAX_GAMES) return games
  const old = games.findLastIndex((g) => g.kind === 'bot')
  return games.filter((_, i) => i !== (old > 0 ? old : games.length - 1))
}

type Backend = Pick<Storage, 'getItem' | 'setItem'>

export function createStore(backend: Backend | null, storageKey: string = STORAGE_KEY) {
  let state: AppState
  try { state = parse(backend?.getItem(storageKey) ?? null) } catch { state = fresh() }
  const listeners = new Set<() => void>()

  const persist = () => {
    // When storage is full, retry with fewer old games before giving up on saving.
    for (const keep of [MAX_GAMES, 100, 20]) {
      try {
        backend?.setItem(storageKey, JSON.stringify({ ...state, games: state.games.slice(0, keep) }))
        return
      } catch { /* try a smaller copy */ }
    }
  }
  const update = (fn: (s: AppState) => Partial<AppState>) => {
    state = { ...state, ...fn(state) }
    persist()
    listeners.forEach((l) => l())
  }
  const practised = (s: AppState, now: Date) => {
    const key = dayKey(now)
    return { ...s.days, [key]: (s.days[key] ?? 0) + 1 }
  }

  return {
    get: () => state,
    update,
    subscribe: (l: () => void) => { listeners.add(l); return () => void listeners.delete(l) },
    reload: () => { state = parse(backend?.getItem(storageKey) ?? null); listeners.forEach((l) => l()) },

    recordPuzzle(p: { id: string; rating: number; solved: boolean; rated: boolean }, now = new Date()) {
      update((s) => {
        const next: Partial<AppState> = {
          days: practised(s, now),
          seen: [p.id, ...s.seen.filter((x) => x !== p.id)].slice(0, MAX_SEEN),
        }
        if (!p.rated) return next
        const r = updateRating(s.puzzleRating, p.rating, p.solved ? 1 : 0, s.puzzleCount)
        return {
          ...next, puzzleRating: r, puzzleCount: s.puzzleCount + 1, puzzleSolved: s.puzzleSolved + (p.solved ? 1 : 0),
          puzzleHistory: [...s.puzzleHistory, { at: now.toISOString(), r }].slice(-MAX_POINTS),
        }
      })
    },
    recordGame(g: GameRecord, now = new Date()) {
      update((s) => {
        if (s.games.some((x) => x.id === g.id)) return {}
        const next: Partial<AppState> = { days: practised(s, now), games: trim([g, ...s.games]) }
        if (!g.rated || !g.level) return next
        const score = g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === (g.me === 'w') ? 1 : 0
        const r = updateRating(s.gameRating, g.level, score, s.gameCount)
        return {
          ...next, gameRating: r, gameCount: s.gameCount + 1,
          gameHistory: [...s.gameHistory, { at: now.toISOString(), r }].slice(-MAX_POINTS),
        }
      })
    },
    recordFour: (g: FourRecord, now = new Date()) => update((s) => (s.fours.some((x) => x.id === g.id) ? {} : { days: practised(s, now), fours: [g, ...s.fours].slice(0, MAX_FOURS) })),
    /** One entry for each table, kept up to date while it is played. */
    recordTable: (t: PokerEvening) => update((s) => ({ tables: [t, ...s.tables.filter((x) => x.id !== t.id)].slice(0, 200) })),
    recordRace: (r: RaceRecord, now = new Date()) => update((s) => (s.races.some((x) => x.id === r.id) ? {} : { days: practised(s, now), races: [r, ...s.races].slice(0, 200) })),
    addOwn: (game: string, list: OwnPuzzle[]) => update((s) => (s.scanned.includes(game) ? {} : { scanned: [game, ...s.scanned].slice(0, MAX_GAMES), own: [...s.own, ...list].slice(0, MAX_OWN) })),
    learn: (id: string) => update((s) => (s.learned.includes(id) ? {} : { learned: [...s.learned, id] })),
    /** Solved without help it is done; otherwise it comes back after the others. */
    settleOwn: (id: string, solved: boolean) => update((s) => { const p = s.own.find((x) => x.id === id), rest = s.own.filter((x) => x.id !== id); return { own: solved || !p ? rest : [...rest, p] } }),
    addMistake: (p: Puzzle) => update((s) => ({ mistakes: [p, ...s.mistakes.filter((x) => x.id !== p.id)].slice(0, 200) })),
    clearMistake: (id: string) => update((s) => ({ mistakes: s.mistakes.filter((x) => x.id !== id) })),
  }
}

const browserStorage = (): Backend | null => {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}
export type Store = ReturnType<typeof createStore>
/** Chess progress, plus the settings both games share: name, sound, room, pieces, sport. */
export const store = createStore(browserStorage())
/** Xiangqi progress. */
export const xqStore = createStore(browserStorage(), XQ_STORAGE_KEY)
export const wallsStore = createStore(browserStorage(), WALLS_STORAGE_KEY)
export const caroStore = createStore(browserStorage(), CARO_STORAGE_KEY)
export const quanStore = createStore(browserStorage(), QUAN_STORAGE_KEY)
export const flipStore = createStore(browserStorage(), FLIP_STORAGE_KEY)
export const pokerStore = createStore(browserStorage(), 'o-co:poker:v1')
export const horseStore = createStore(browserStorage(), 'o-co:horses:v1')
export const binhStore = createStore(browserStorage(), 'o-co:binh:v1')
export const shipStore = createStore(browserStorage(), 'o-co:ships:v1')
export const landStore = createStore(browserStorage(), 'o-co:land:v1')
export const wolfStore = createStore(browserStorage(), 'o-co:wolf:v1')
export const unoStore = createStore(browserStorage(), 'o-co:uno:v1')
export const crabStore = createStore(browserStorage(), 'o-co:crab:v1')
const ALL: [string, Store][] = [[STORAGE_KEY, store], [XQ_STORAGE_KEY, xqStore], [WALLS_STORAGE_KEY, wallsStore], [CARO_STORAGE_KEY, caroStore], [QUAN_STORAGE_KEY, quanStore], [FLIP_STORAGE_KEY, flipStore], ['o-co:poker:v1', pokerStore], ['o-co:horses:v1', horseStore], ['o-co:binh:v1', binhStore], ['o-co:ships:v1', shipStore], ['o-co:land:v1', landStore], ['o-co:wolf:v1', wolfStore], ['o-co:uno:v1', unoStore], ['o-co:crab:v1', crabStore]]
if (typeof window !== 'undefined') {
  // Another tab saved something: pick it up instead of overwriting it later.
  window.addEventListener('storage', (e) => ALL.find(([key]) => key === e.key)?.[1].reload())
}
export const useStoreOf = <T,>(from: Store, select: (s: AppState) => T): T => useSyncExternalStore(from.subscribe, () => select(from.get()))
/** Shared settings. */
export const useSettings = <T,>(select: (s: AppState) => T): T => useStoreOf(store, select)

/** The games of every sport together. */
export const useEveryGame = () => ALL.map(([, s]) => s).map((s) => useSyncExternalStore(s.subscribe, () => s.get().games))

/** A day counts for the streak whichever game was practised. */
export function mergeDays(...all: Record<string, number>[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const days of all) for (const [day, n] of Object.entries(days)) out[day] = (out[day] ?? 0) + n
  return out
}
