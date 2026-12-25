// Writes public/puzzles-quan from proven puzzles: names their themes and estimates how hard they are.
// Usage: node scripts/quan/build.mjs solved.jsonl
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { replayQuan } from '../../src/lib/quan.ts'
import { quanSetup, weigh } from '../../src/lib/quanLevels.ts'
import { thinkQuan } from '../../src/lib/quanSearch.ts'
import { QUAN_THEMES } from '../../src/lib/text.ts'

const DAILY = 366
const names = QUAN_THEMES.map((t) => t.id)
function themesOf({ fen, moves, rest }) {
  const pos = replayQuan(moves.slice(0, 1), fen), me = pos.turn(), foe = me === 'w' ? 'b' : 'w', here = pos.fen(), out = new Set()
  const key = replayQuan([moves[1]], here).last(), most = Math.max(...pos.moves().map((m) => replayQuan([m], here).last().won))
  const all = replayQuan(moves, fen).plies.filter((_, i) => i % 2)
  if (all.some((p) => p.events.some((e) => e.kind === 'eat' && e.quan))) out.add('takeQuan')
  if (key.events.filter((e) => e.kind === 'eat').length > 1) out.add('chain')
  if (key.events.filter((e) => e.kind === 'lift').length > 3) out.add('relay')
  if (key.won < most) out.add('restraint')
  if (!key.won) out.add('quiet')
  if (all.some((p) => p.events.some((e) => e.kind === 'fill'))) out.add('starve')
  if (pos.points(me) < pos.points(foe)) out.add('behind')
  const n = Math.ceil((moves.length - 1 + rest.length) / 2)
  out.add(n <= 1 ? 'end1' : n <= 3 ? 'end3' : 'end9')
  return [...out]
}
/** Share of tries in which each machine level finds every move, averaged over the levels. */
function found({ fen, moves }) {
  let sum = 0
  for (let level = 1; level <= 4; level++) {
    const setup = quanSetup(level)
    let p = 1
    for (let i = 1; i < moves.length; i += 2) { const { lines } = thinkQuan(moves.slice(0, i), { ...setup, top: 10 }, fen), w = weigh(lines, setup.slip); p *= lines.reduce((a, l, k) => a + (l.pv[0] === moves[i] ? w[k] : 0), 0) }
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
    const p = JSON.parse(line), key = replayQuan([p.moves[0]], p.fen).fen(), id = `q${hash(key).toString(36)}`
    if (seen.has(id)) continue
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
    const pos = replayQuan(p.moves.slice(0, 1), p.fen)
    p.hard = 1 - p.found + 0.03 * pos.moves().length + 0.08 * (p.moves.length / 2 - 1) + 0.01 * p.rest.length + (p.themes.includes('restraint') ? 0.1 : 0)
  }
  all.sort((a, b) => a.hard - b.hard || a.h - b.h)
  all.forEach((p, i) => { p.rating = Math.round(Math.min(2299, Math.max(500, 1350 + 420 * probit((i + 0.5) / all.length)))) })
  const out = new URL('../../public/puzzles-quan/', import.meta.url)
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
