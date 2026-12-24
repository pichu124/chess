import { type Color, opposite } from './game'
import { type Rules, chessRules } from './rules'

/** `rest`: how the game ends from there with best play, for games where the last move found is not the last one played. */
export interface Puzzle { id: string; fen: string; moves: string[]; rating: number; themes: string[]; rest?: string[]
  /** Other answers to the last question that are as good. */
  also?: string[] }
/** id, FEN, moves, rating, indexes into the theme list, and sometimes the rest of the game. */
export type PuzzleRow = [string, string, string, number, number[], string?]
export interface PuzzleIndex { themes: string[]; buckets: Record<string, number>; daily: number; total: number }

export const decodePuzzle = ([id, fen, moves, rating, themes, rest]: PuzzleRow, names: string[]): Puzzle =>
  ({ id, fen, moves: moves.split(' '), rating, themes: themes.map((i) => names[i]!).filter(Boolean), ...(rest ? { rest: rest.split(' ') } : {}) })

/** One attempt. The first move belongs to the opponent; the solver then finds every other move. */
export class PuzzleSession {
  moves: string[] = []
  failed = false
  solved = false
  readonly side: Color
  constructor(readonly puzzle: Puzzle, private readonly rules: Rules = chessRules) {
    this.side = opposite(rules.replay([], puzzle.fen).turn())
  }
  get expected(): string | undefined { return this.puzzle.moves[this.moves.length] }
  /** `more`: moves of the rest of the game to show after the solution. */
  position(more = 0) { return this.rules.replay([...this.moves, ...(this.puzzle.rest ?? []).slice(0, more)], this.puzzle.fen) }

  start() { if (this.moves.length === 0) this.reply() }
  reply() { this.moves = this.puzzle.moves.slice(0, this.moves.length + 1) }

  tryMove(uci: string): 'wrong' | 'continue' | 'solved' {
    const asGood = this.moves.length === this.puzzle.moves.length - 1 && !!this.puzzle.also?.includes(uci)
    if (uci !== this.expected && !asGood) {
      const chess = this.position()
      this.rules.push(chess, uci)
      // Several mates can exist; any of them solves the puzzle.
      if (!chess.isCheckmate()) {
        this.failed = true
        return 'wrong'
      }
      this.moves = [...this.moves, uci]
      this.solved = true
      return 'solved'
    }
    this.moves = [...this.moves, uci]
    this.solved = this.moves.length >= this.puzzle.moves.length
    return this.solved ? 'solved' : 'continue'
  }
}

export function pickPuzzle(pool: Puzzle[], rating: number, seen: readonly string[], theme?: string, random = Math.random): Puzzle | null {
  const candidates = theme ? pool.filter((p) => p.themes.includes(theme)) : pool
  if (!candidates.length) return null
  const seenSet = new Set(seen)
  const unseen = candidates.filter((p) => !seenSet.has(p.id))
  const from = unseen.length ? unseen : candidates
  for (const width of [50, 100, 200, 400, 800]) {
    const near = from.filter((p) => Math.abs(p.rating - rating) <= width)
    if (near.length) return near[Math.floor(random() * near.length)]!
  }
  return from.reduce((a, b) => (Math.abs(b.rating - rating) < Math.abs(a.rating - rating) ? b : a))
}

export function dailyIndex(day: string, size: number): number {
  const n = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000)
  return ((n % size) + size) % size
}

/** The puzzle files of one game, downloaded only when needed. */
export function createLibrary(folder: string) {
  const cache = new Map<string, Promise<unknown>>()
  function load<T>(file: string): Promise<T> {
    let hit = cache.get(file) as Promise<T> | undefined
    if (!hit) {
      hit = fetch(`${import.meta.env.BASE_URL}${folder}/${file}`).then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<T>
      })
      hit.catch(() => cache.delete(file))
      cache.set(file, hit)
    }
    return hit
  }
  const loadIndex = () => load<PuzzleIndex>('index.json')
  async function loadBucket(name: string): Promise<Puzzle[]> {
    const [index, rows] = await Promise.all([loadIndex(), load<PuzzleRow[]>(`${name}.json`)])
    return rows.map((r) => decodePuzzle(r, index.themes))
  }
  return {
    total: () => loadIndex().then((i) => i.total),
    /** Loads the rating bands around `rating`; rare themes fall back to wider bands. */
    async next(rating: number, seen: readonly string[], theme?: string): Promise<Puzzle> {
      const index = await loadIndex()
      // Newest first. A small collection lets old puzzles come back rather than running dry around someone's level.
      seen = seen.slice(0, Math.ceil(index.total / 2))
      const bands = Object.keys(index.buckets).map(Number).sort((a, b) => Math.abs(a + 50 - rating) - Math.abs(b + 50 - rating))
      const pool: Puzzle[] = []
      const seenSet = new Set(seen)
      for (let i = 0; i < bands.length; i++) {
        pool.push(...(await loadBucket(String(bands[i]))))
        if (i < 1) continue
        if (pool.filter((p) => (!theme || p.themes.includes(theme)) && !seenSet.has(p.id)).length >= 20) break
      }
      const found = pickPuzzle(pool, rating, seen, theme)
      if (!found) throw new Error('Không có bài cho chủ đề này')
      return found
    },
    async daily(day: string): Promise<Puzzle> {
      const list = await loadBucket('daily')
      return list[dailyIndex(day, list.length)]!
    },
  }
}
