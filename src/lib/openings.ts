import { type Pos, type Rules, chessRules } from './rules.ts'

export type OpeningBook = Record<string, [eco: string, name: string]>
export interface Opening { eco: string; name: string; ply: number }

export const bookKey = (chess: Pos) => chess.fen().split(' ').slice(0, 3).join(' ')

/** The deepest named position reached, so transpositions are recognised. */
export function findOpening(moves: readonly string[], book: OpeningBook, rules: Rules = chessRules): Opening | null {
  const chess = rules.replay([])
  let found: Opening | null = null
  moves.slice(0, 40).forEach((m, i) => {
    rules.push(chess, m)
    const hit = book[bookKey(chess)]
    if (hit) found = { eco: hit[0], name: hit[1], ply: i + 1 }
  })
  return found
}

let loading: Promise<OpeningBook> | null = null
/** Opening names are a nicety: an empty book is returned when the file cannot be loaded. */
export function loadBook(): Promise<OpeningBook> {
  loading ??= fetch(`${import.meta.env.BASE_URL}data/openings.json`).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r.json() as Promise<OpeningBook>
  }).catch(() => { loading = null; return {} })
  return loading
}
