// Writes public/puzzles-walls from proven puzzles: names their themes, estimates how hard they are
// and works out how each game ends with best play.
// Usage: node scripts/walls/build.mjs solved.jsonl
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { WALLS_THEMES } from '../../src/lib/text.ts'
import { isWall, replayWalls } from '../../src/lib/walls.ts'
import { wallsSetup } from '../../src/lib/wallsLevels.ts'
import { think } from '../../src/lib/wallsSearch.ts'
import { Solver } from './solve.mjs'

const DAILY = 366
const names = WALLS_THEMES.map((t) => t.id)
const sideOf = (c) => (c === 'w' ? 0 : 1)
const apart = (a, b) => Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) + Math.abs(a.charCodeAt(1) - b.charCodeAt(1))

function themesOf({ fen, moves, plies }) {
  const pos = replayWalls(moves.slice(0, 1), fen), me = pos.turn(), rival = me === 'w' ? 'b' : 'w', key = moves[1], out = []
  const longer = replayWalls(moves.slice(0, 2), fen).distance(rival) - pos.distance(rival)
  if (isWall(key)) {
    if (longer > 0) out.push('decider')
    if (pos.distance(rival) <= 2 && longer > 0) out.push('lastStand')
  } else {
    const closer = pos.steps().filter((m) => replayWalls([m], pos.fen()).distance(me) < pos.distance(me))
    if (closer.length !== 1 || closer[0] !== key) out.push('way')
    if (pos.left(me)) out.push('patience')
  }
  if (pos.distance(me) > pos.distance(rival)) out.push('behind')
  for (let i = 1; i < moves.length; i += 2) if (!isWall(moves[i]) && apart(replayWalls(moves.slice(0, i), fen).cell(me), moves[i]) === 2) { out.push('jump'); break }
  const n = (plies[0] + 1) / 2
  out.push(n <= 3 ? 'win3' : n <= 5 ? 'win5' : 'win9')
  return out
}

/** The game from the last solved move to the goal: the rival holds out, the solver takes the quickest way. */
function restOf({ fen, moves }) {
  const line = [], me = sideOf(replayWalls([moves[0]], fen).turn())
  let pos = replayWalls(moves, fen)
  while (!pos.isGameOver()) {
    const mine = sideOf(pos.turn()) === me
    let best = null, most = mine ? Infinity : -1
    for (const m of pos.moves()) {
      const next = replayWalls([m], pos.fen())
      const n = next.isGameOver() ? (mine ? 0 : NaN) : new Solver(next.fen()).within(me, mine ? Math.min(29, most) : 29, mine ? 20_000 : 100_000)
      if (mine ? next.isGameOver() || (n && n < most) : n > most) { best = m; most = n }
      if (!mine && !n) return null
    }
    if (!best || line.length > 30) return null
    line.push(best); pos = replayWalls([best], pos.fen())
  }
  return line
}

/** Share of tries in which each machine level finds every move, 0 to 1, averaged over the levels. */
function found({ fen, moves }) {
  const p = [1, 1, 1, 1, 1]
  for (let i = 1; i < moves.length; i += 2) for (let level = 1; level <= 5; level++) {
    const setup = wallsSetup(level, 99), t = think(moves.slice(0, i), { ...setup, nodes: Math.min(setup.nodes, 60_000) }, fen)
    if (!setup.temperature || t.lines[0].mate !== null) { if (t.best !== moves[i]) p[level - 1] = 0; continue }
    // The same weights the levels play with.
    const score = (l) => l.cp ?? 2000 * Math.sign(l.mate), top = score(t.lines[0])
    const weight = (l) => Math.exp((score(l) - top) / setup.temperature), all = t.lines.reduce((s, l) => s + weight(l), 0)
    p[level - 1] *= t.lines.filter((l) => l.pv[0] === moves[i]).reduce((s, l) => s + weight(l), 0) / all
  }
  return p.reduce((a, b) => a + b, 0) / 5
}

if (!isMainThread) {
  for (const p of workerData) parentPort.postMessage({ ...p, themes: themesOf(p), rest: restOf(p), found: found(p) })
} else {
  const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822519); return (h ^ (h >>> 13)) >>> 0 }
  const seen = new Set(), list = []
  for (const line of readFileSync(process.argv[2], 'utf8').trim().split('\n')) {
    const p = JSON.parse(line), key = replayWalls([p.moves[0]], p.fen).fen(), id = `w${hash(key).toString(36)}`
    if (seen.has(key) || seen.has(id)) continue
    seen.add(key); seen.add(id); list.push({ ...p, id, h: hash(id) })
  }
  const n = availableParallelism(), all = []
  // Puzzles whose ending takes too long to work out are left out: the app shows every one to the goal.
  let open = 0
  await Promise.all(Array.from({ length: n }, (_, k) => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: list.filter((_, i) => i % n === k) })
    w.on('message', (p) => { if (p.rest) all.push(p); else open++ }); w.on('exit', done); w.on('error', fail)
  })))
  // Only the order means something: spread it like ratings of a population.
  const probit = (q) => { const t = Math.sqrt(-2 * Math.log(Math.min(q, 1 - q))); const z = t - (2.30753 + 0.27061 * t) / (1 + 0.99229 * t + 0.04481 * t * t); return q < 0.5 ? -z : z }
  for (const p of all) p.hard = 1 - p.found + 0.05 * Math.log(p.legal[0]) + 0.08 * (p.legal.length - 1) + 0.01 * p.plies[0]
  all.sort((a, b) => a.hard - b.hard || a.h - b.h)
  all.forEach((p, i) => { p.rating = Math.round(Math.min(2299, Math.max(500, 1350 + 420 * probit((i + 0.5) / all.length)))) })

  const out = new URL('../../public/puzzles-walls/', import.meta.url)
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
  console.log(all.length, 'puzzles;', daily.length, 'daily;', open, 'left out without an ending'); console.log(Object.fromEntries(Object.entries(buckets).map(([b, r]) => [b, r.length]))); console.log(count)
}
