// Plays the five Vượt Tường levels against each other.
// Usage: node scripts/walls/calibrate.mjs [gamesPerPair] [pairs e.g. 1:2,2:3]
// A setting can also be written temperature/depth/nodes, with an a at the end to score every move.
// `racer` is a newcomer who only walks the shortest way and never builds a wall.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { availableParallelism } from 'node:os'
import { chooseHumanMove } from '../../src/lib/levels.ts'
import { replayWalls } from '../../src/lib/walls.ts'
import { wallsSetup } from '../../src/lib/wallsLevels.ts'
import { think } from '../../src/lib/wallsSearch.ts'

const setupOf = (s) => { if (s === 'racer') return { racer: true }; const [t, d, n] = s.split('/'); return d ? { temperature: +t, depth: +d, nodes: parseInt(n), all: n.endsWith('a') } : wallsSetup(+s) }

function playGame(a, b, aFirst) {
  const moves = []
  // Two random steps or walls each, so games differ.
  for (let i = 0; i < 4; i++) { const all = replayWalls(moves).moves(), steps = all.filter((m) => m.length === 2); const from = Math.random() < 0.5 ? steps : all; moves.push(from[Math.floor(Math.random() * from.length)]) }
  let slow = 0
  for (;;) {
    const pos = replayWalls(moves), end = pos.outcome()
    if (end || moves.length > 200) return { score: !end || end.result === '1/2-1/2' ? 0.5 : (end.result === '1-0') === aFirst ? 1 : 0, plies: moves.length, slow }
    const s = setupOf((pos.turn() === 'w') === aFirst ? a : b), t = performance.now()
    if (s.racer) { const d = (m) => { const n = replayWalls([...moves, m]); return n.distance(pos.turn()) }; moves.push(pos.steps().sort((x, y) => d(x) - d(y))[0]); continue }
    const { best, lines } = think(moves, s)
    slow = Math.max(slow, performance.now() - t)
    moves.push(s.temperature ? chooseHumanMove(lines, s.temperature) : best)
  }
}

if (!isMainThread) {
  for (const [a, b, first] of workerData) parentPort.postMessage({ k: `${a}:${b}`, ...playGame(a, b, first) })
} else {
  const games = Number(process.argv[2] ?? 60), pairs = (process.argv[3] ?? '1:2,2:3,3:4,4:5').split(',').map((p) => p.split(':'))
  const jobs = Array.from({ length: games }, (_, i) => pairs.map(([a, b]) => [a, b, i % 2 === 0])).flat(), n = availableParallelism()
  const sum = {}
  await Promise.all(Array.from({ length: n }, (_, k) => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, i) => i % n === k) })
    w.on('message', (r) => { const s = (sum[r.k] ??= { score: 0, n: 0, plies: 0, slow: 0 }); s.score += r.score; s.n++; s.plies += r.plies; s.slow = Math.max(s.slow, r.slow) })
    w.on('exit', done); w.on('error', fail)
  })))
  for (const [k, s] of Object.entries(sum)) console.log(`${k}: weaker side scored ${(100 * s.score / s.n).toFixed(0)}% over ${s.n} games, ${(s.plies / s.n).toFixed(0)} plies, slowest move ${s.slow.toFixed(0)} ms`)
}
