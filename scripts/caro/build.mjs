// Writes public/puzzles-caro from proven puzzles: names their themes and estimates how hard they are.
// Usage: node scripts/caro/build.mjs proven.jsonl
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { FOURTHREE, QUIET, THREE, TWOTHREES, WIN, WINFOUR, cellAt, replayCaro } from '../../src/lib/caro.ts'
import { playCaro, setupOf } from '../../src/lib/caroLevels.ts'
import { CARO_THEMES } from '../../src/lib/text.ts'

const DAILY = 366
const names = CARO_THEMES.map((t) => t.id)
function themesOf({ kind, fen, moves, rest, n }) {
  if (kind === 'rescue') return ['rescue']
  const out = new Set(), all = [...moves, ...rest]
  let fours = 0, forced = true
  for (let i = 1; i < all.length; i += 2) {
    const before = replayCaro(all.slice(0, i), fen).grid, me = before.side, them = 1 - me, c = cellAt(all[i]), k = before.kind[me][c]
    const after = replayCaro(all.slice(0, i + 1), fen).grid, five = k === WIN
    if (!five) { if (after.count[me][WIN]) fours++; else forced = false }
    if (i >= moves.length) continue
    if (k === FOURTHREE) out.add('fourThree')
    if (k === TWOTHREES) out.add('doubleThree')
    if (k === WINFOUR && new Set(after.spots(me, WIN).map((x) => dirOf(c, x))).size > 1) out.add('doubleFour')
    if (i === 1 && k === QUIET) out.add('quietMove')
    if (before.count[them][WIN] + before.count[them][WINFOUR] && k >= THREE && !after.count[them][WIN]) out.add('counter')
  }
  if (forced && fours > 1) out.add('runOfFours')
  out.add(n <= 3 ? 'five2' : n === 4 ? 'five4' : 'five5')
  return [...out]
}
/** Which of the four directions leads from one cell of the padded grid to another. */
function dirOf(a, b) {
  const row = cellAt('a2') - cellAt('a1'), d = Math.abs(b - a), dy = Math.round(d / row), dx = d - dy * row
  return dy === 0 ? 'across' : dx === 0 ? 'up' : dx > 0 ? 'rising' : 'falling'
}

/** Share of tries in which each machine level finds every move, 0 to 1, averaged over the levels. */
function found({ fen, moves }) {
  const tries = [0, 20, 20, 6, 4, 1]
  let sum = 0
  for (let level = 1; level <= 5; level++) {
    let p = 1
    for (let i = 1; i < moves.length && p; i += 2) {
      let hit = 0
      for (let t = 0; t < tries[level]; t++) if (playCaro(moves.slice(0, i), setupOf(level), fen) === moves[i]) hit++
      p *= hit / tries[level]
    }
    sum += p
  }
  return sum / 5
}

if (!isMainThread) {
  for (const p of workerData) parentPort.postMessage({ ...p, themes: themesOf(p), found: found(p) })
} else {
  const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822519); return (h ^ (h >>> 13)) >>> 0 }
  const seen = new Set(), list = []
  for (const line of readFileSync(process.argv[2], 'utf8').trim().split('\n')) {
    const p = JSON.parse(line), key = replayCaro([p.moves[0]], p.fen).fen(), id = `c${hash(key).toString(36)}`
    if (seen.has(key) || seen.has(id)) continue
    seen.add(key); seen.add(id); list.push({ ...p, id, h: hash(id) })
  }
  const n = availableParallelism(), all = []
  await Promise.all(Array.from({ length: n }, (_, k) => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: list.filter((_, i) => i % n === k) })
    w.on('message', (p) => all.push(p)); w.on('exit', done); w.on('error', fail)
  })))
  // Only the order means something: spread it like ratings of a population.
  const probit = (q) => { const t = Math.sqrt(-2 * Math.log(Math.min(q, 1 - q))); const z = t - (2.30753 + 0.27061 * t) / (1 + 0.99229 * t + 0.04481 * t * t); return q < 0.5 ? -z : z }
  for (const p of all) p.hard = 1 - p.found + 0.06 * p.n + 0.06 * (p.moves.length / 2 - 1)
  all.sort((a, b) => a.hard - b.hard || a.h - b.h)
  all.forEach((p, i) => { p.rating = Math.round(Math.min(2299, Math.max(500, 1350 + 420 * probit((i + 0.5) / all.length)))) })

  const out = new URL('../../public/puzzles-caro/', import.meta.url)
  mkdirSync(out, { recursive: true })
  const write = (name, data) => writeFileSync(new URL(`${name}.json`, out), JSON.stringify(data))
  const row = (p) => [p.id, p.fen, p.moves.join(' '), p.rating, p.themes.map((t) => names.indexOf(t)), ...(p.rest.length ? [p.rest.join(' ')] : [])]
  const buckets = {}
  for (const p of all.sort((a, b) => a.rating - b.rating || a.h - b.h)) (buckets[Math.floor(p.rating / 100) * 100] ??= []).push(p)
  for (const [band, rows] of Object.entries(buckets)) write(band, rows.map(row))
  const daily = all.filter((p) => p.rating >= 900 && p.rating < 1700).sort((a, b) => a.h - b.h).slice(0, DAILY)
  write('daily', daily.map(row))
  write('index', { themes: names, buckets: Object.fromEntries(Object.entries(buckets).map(([b, r]) => [b, r.length])), daily: daily.length, total: all.length })
  const count = {}
  for (const p of all) for (const t of p.themes) count[t] = (count[t] ?? 0) + 1
  console.log(all.length, 'puzzles;', daily.length, 'daily'); console.log(Object.fromEntries(Object.entries(buckets).map(([b, r]) => [b, r.length]))); console.log(count)
}
