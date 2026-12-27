// Writes public/puzzles-flip from proven puzzles: names their themes and estimates how hard they are.
// Usage: node scripts/flip/build.mjs solved.jsonl
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { replayFlip } from '../../src/lib/flip.ts'
import { flipSetup, weigh } from '../../src/lib/flipLevels.ts'
import { thinkFlip } from '../../src/lib/flipSearch.ts'
import { FLIP_THEMES } from '../../src/lib/text.ts'

const DAILY = 366, MOST = 900
const names = FLIP_THEMES.map((t) => t.id)
function themesOf({ fen, moves }) {
  const pos = replayFlip(moves.slice(0, 1), fen), me = pos.turn(), foe = me === 'w' ? 'b' : 'w', here = pos.fen(), out = new Set(), corners = ['a1', 'h1', 'a8', 'h8']
  const after = replayFlip([moves[1]], here), key = after.last(), most = Math.max(...pos.moves().map((m) => replayFlip([m], here).last().turned.length)), holes = 64 - pos.count('w') - pos.count('b')
  if (corners.includes(moves[1])) out.add('corner')
  if (after.moves().some((m) => corners.includes(m))) out.add('offer')
  if (moves.includes('pass') || after.mustPass()) out.add('skip')
  if (key.turned.length * 2 <= most) out.add('restraint')
  if (pos.count(foe) - pos.count(me) >= 12) out.add('behind')
  out.add(holes <= 6 ? 'end6' : holes <= 9 ? 'end9' : 'end12')
  return [...out]
}
/** Share of tries in which each machine level finds every move, averaged over the levels. */
function found({ fen, moves }) {
  let sum = 0
  for (let level = 1; level <= 4; level++) {
    const setup = flipSetup(level)
    let p = 1
    for (let i = 1; i < moves.length; i += 2) { const { lines } = thinkFlip(moves.slice(0, i), { ...setup, top: 20 }, fen), w = weigh(lines, setup.slip); p *= lines.reduce((a, l, k) => a + (l.pv[0] === moves[i] ? w[k] : 0), 0) }
    sum += p
  }
  return sum / 4
}
if (!isMainThread) {
  for (const p of workerData) parentPort.postMessage({ ...p, themes: themesOf(p), found: found(p) })
} else {
  const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822519); return (h ^ (h >>> 13)) >>> 0 }
  const seen = new Set(), list = []
  for (const line of readFileSync(process.argv[2], 'utf8').trim().split('\n')) {
    const p = JSON.parse(line), key = replayFlip([p.moves[0]], p.fen).fen(), id = `f${hash(key).toString(36)}`
    if (seen.has(id)) continue
    if (list.length >= MOST) break
    seen.add(id); list.push({ ...p, id, h: hash(id) })
  }
  const n = availableParallelism(), all = []
  await Promise.all(Array.from({ length: n }, (_, k) => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: list.filter((_, i) => i % n === k) })
    w.on('message', (p) => all.push(p)); w.on('exit', done); w.on('error', fail)
  })))
  // Only the order means something: spread it like ratings of a population.
  const probit = (q) => { const t = Math.sqrt(-2 * Math.log(Math.min(q, 1 - q))); const z = t - (2.30753 + 0.27061 * t) / (1 + 0.99229 * t + 0.04481 * t * t); return q < 0.5 ? -z : z }
  for (const p of all) {
    const pos = replayFlip(p.moves.slice(0, 1), p.fen)
    p.hard = 1 - p.found + 0.03 * pos.moves().length + 0.08 * (p.moves.length / 2 - 1) + 0.02 * p.rest.length + (p.themes.includes('restraint') ? 0.1 : 0)
  }
  all.sort((a, b) => a.hard - b.hard || a.h - b.h)
  all.forEach((p, i) => { p.rating = Math.round(Math.min(2299, Math.max(500, 1350 + 420 * probit((i + 0.5) / all.length)))) })
  const out = new URL('../../public/puzzles-flip/', import.meta.url)
  mkdirSync(out, { recursive: true })
  const write = (name, data) => writeFileSync(new URL(`${name}.json`, out), JSON.stringify(data))
  const row = (p) => [p.id, p.fen, p.moves.join(' '), p.rating, p.themes.map((t) => names.indexOf(t)), ...(p.rest.length ? [p.rest.join(' ')] : [])]
  const buckets = {}
  for (const p of all.sort((a, b) => a.rating - b.rating || a.h - b.h)) (buckets[Math.floor(p.rating / 100) * 100] ??= []).push(p)
  for (const [band, rows] of Object.entries(buckets)) write(band, rows.map(row))
  const daily = all.filter((p) => p.rating >= 900 && p.rating < 1800).sort((a, b) => a.h - b.h).slice(0, DAILY)
  write('daily', daily.map(row))
  write('index', { themes: names, buckets: Object.fromEntries(Object.entries(buckets).map(([b, r]) => [b, r.length])), daily: daily.length, total: all.length })
  const count = {}
  for (const p of all) for (const t of p.themes) count[t] = (count[t] ?? 0) + 1
  console.log(all.length, 'puzzles;', daily.length, 'daily'); console.log(Object.fromEntries(Object.entries(buckets).map(([b, r]) => [b, r.length]))); console.log(count)
}
