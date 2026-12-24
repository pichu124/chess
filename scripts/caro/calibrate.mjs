// Plays the five caro levels against each other, each starting half the games, and stops at the time limit.
// Usage: node scripts/caro/calibrate.mjs [gamesPerPair] [pairs e.g. 1:2,2:3] [seconds]
// A setting can also be written as JSON; then write pairs as a|b;c|d.
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { replayCaro } from '../../src/lib/caro.ts'
import { playCaro, setupOf } from '../../src/lib/caroLevels.ts'

const setup = (s) => (s[0] === '{' ? JSON.parse(s) : setupOf(+s))
function playGame(a, b, aFirst, until) {
  // One stone each away from the middle, so games differ.
  const at = () => 'defghijkl'[Math.floor(Math.random() * 9)] + (4 + Math.floor(Math.random() * 9)), first = at()
  let second = at(); while (second === first) second = at()
  const moves = [first, second]
  let slow = 0
  for (;;) {
    const pos = replayCaro(moves), end = pos.outcome()
    if (end) return { score: end.result === '1/2-1/2' ? 0.5 : (end.result === '1-0') === aFirst ? 1 : 0, first: end.result === '1-0' ? 1 : 0, plies: moves.length, slow }
    if (Date.now() > until) return null
    const s = setup((pos.turn() === 'w') === aFirst ? a : b), t = performance.now()
    moves.push(playCaro(moves, s)); slow = Math.max(slow, performance.now() - t)
  }
}
if (!isMainThread) { for (const [a, b, first] of workerData.jobs) { const r = playGame(a, b, first, workerData.until); if (!r) break; parentPort.postMessage({ k: `${a} : ${b}`, ...r }) } }
else {
  const games = Number(process.argv[2] ?? 60), list = process.argv[3] ?? '1:2,2:3,3:4,4:5'
  const pairs = list.includes('{') ? list.split(';').map((p) => p.split('|')) : list.split(',').map((p) => p.split(':'))
  const n = availableParallelism(), jobs = Array.from({ length: games }, (_, i) => pairs.map(([a, b]) => [a, b, Math.floor(i / n) % 2 === i % 2])).flat(), sum = {}, until = Date.now() + 1000 * Number(process.argv[4] ?? 50)
  await Promise.all(Array.from({ length: n }, (_, k) => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { until, jobs: jobs.filter((_, i) => Math.floor(i / pairs.length) % n === k) } })
    w.on('message', (r) => { const s = (sum[r.k] ??= { score: 0, first: 0, n: 0, plies: 0, slow: 0 }); s.score += r.score; s.first += r.first; s.n++; s.plies += r.plies; s.slow = Math.max(s.slow, r.slow) })
    w.on('exit', done); w.on('error', fail)
  })))
  for (const [k, s] of Object.entries(sum)) console.log(`${k}  weaker side scored ${(100 * s.score / s.n).toFixed(0)}% over ${s.n} games, whoever began won ${(100 * s.first / s.n).toFixed(0)}%, ${(s.plies / s.n).toFixed(0)} moves, slowest ${s.slow.toFixed(0)} ms`)
}
