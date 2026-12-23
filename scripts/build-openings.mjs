// Builds src/data/openings.json from lichess-org/chess-openings (CC0).
import { mkdirSync, writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'

const base = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master/'
const book = {}
for (const f of 'abcde') {
  const res = await fetch(`${base}${f}.tsv`)
  if (!res.ok) throw new Error(`${f}.tsv: HTTP ${res.status}`)
  for (const row of (await res.text()).trim().split('\n').slice(1)) {
    const [eco, name, pgn] = row.split('\t')
    const chess = new Chess(); chess.loadPgn(pgn)
    book[chess.fen().split(' ').slice(0, 3).join(' ')] = [eco, name]
  }
}
mkdirSync('public/data', { recursive: true })
writeFileSync('public/data/openings.json', JSON.stringify(book))
console.log(Object.keys(book).length, 'openings')
