// Builds public/puzzles/*.json from the Lichess puzzle database (CC0, database.lichess.org).
// Usage: zstd -dc lichess_db_puzzle.csv.zst | node scripts/build-puzzles.mjs -
// (Node's own zstd reader stops at the multi-frame format Lichess uses.)
// Existing files are overwritten; index.json lists the ones in use.
import { createReadStream, mkdirSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { Chess } from 'chess.js'
import { THEMES } from '../src/lib/text.ts'

const PER_BAND = 1500 // any theme
const PER_THEME = 40 // extra per theme in each 100-point band, so rare themes stay playable
const DAILY = 730
const names = THEMES.map((t) => t.id)

const hash = (s) => {
  let h = 2166136261
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822519)
  return (h ^ (h >>> 13)) >>> 0
}

/** Keeps the n rows with the lowest hash: an even sample that is the same on every run. */
class Sample {
  constructor(n) {
    this.n = n
    this.rows = []
    this.max = Infinity
  }
  add(p) {
    if (p.h >= this.max) return
    this.rows.push(p)
    if (this.rows.length >= this.n * 3) this.trim()
  }
  trim() {
    this.rows = this.rows.sort((a, b) => a.h - b.h).slice(0, this.n)
    if (this.rows.length === this.n) this.max = this.rows.at(-1).h
    return this.rows
  }
}

function parseRow(line) {
  const [id, fen, moves, rating, rd, popularity, plays, themes] = line.split(',')
  return { id, fen, moves, rating: +rating, rd: +rd, popularity: +popularity, plays: +plays, themes: themes?.split(' ') ?? [], h: hash(id) }
}

function valid(p) {
  try {
    const chess = new Chess(p.fen)
    const list = p.moves.split(' ')
    for (const m of list) chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] })
    return list.length >= 2 && list.length % 2 === 0
  } catch {
    return false
  }
}

const file = process.argv[2]
if (!file) throw new Error('Give the path to lichess_db_puzzle.csv, or - to read standard input')
const bands = new Map()
const daily = new Sample(DAILY * 2)
let read = 0
const input = file === '-' ? process.stdin : createReadStream(file)
for await (const line of createInterface({ input, crlfDelay: Infinity })) {
  if (!line || line.startsWith('PuzzleId')) continue
  read++
  const p = parseRow(line)
  if (p.rd > 90 || p.popularity < 85 || p.plays < 300 || !(p.rating >= 500 && p.rating < 2900)) continue
  const band = Math.floor(p.rating / 100) * 100
  if (!bands.has(band)) bands.set(band, new Map([['', new Sample(PER_BAND)], ...names.map((n) => [n, new Sample(PER_THEME)])]))
  const set = bands.get(band)
  set.get('').add(p)
  for (const t of p.themes) set.get(t)?.add(p)
  if (p.rating >= 1100 && p.rating < 1700 && p.popularity >= 95 && p.plays >= 2000) daily.add(p)
}

const row = (p) => [p.id, p.fen, p.moves, p.rating, p.themes.map((t) => names.indexOf(t)).filter((i) => i >= 0)]
const out = new URL('../public/puzzles/', import.meta.url)
mkdirSync(out, { recursive: true })
const write = (name, data) => writeFileSync(new URL(`${name}.json`, out), JSON.stringify(data))
const buckets = {}
let total = 0
let bad = 0
const keep = (p) => {
  const ok = valid(p)
  if (!ok) bad++
  return ok
}
for (const [band, set] of [...bands].sort((a, b) => a[0] - b[0])) {
  const unique = new Map([...set.values()].flatMap((s) => s.trim()).map((p) => [p.id, p]))
  const rows = [...unique.values()].filter(keep)
  if (!rows.length) continue
  write(band, rows.map(row))
  buckets[band] = rows.length
  total += rows.length
}
const picks = daily.trim().filter(keep).slice(0, DAILY)
write('daily', picks.map(row))
write('index', { themes: names, buckets, daily: picks.length, total })
console.log(`Read ${read}; kept ${total} in ${Object.keys(buckets).length} bands, ${picks.length} daily, ${bad} rejected as illegal`)
if (!total || !picks.length) {
  console.error('Not enough puzzles passed the filters')
  process.exitCode = 1
}
