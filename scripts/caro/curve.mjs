// Fits the winning-chance curve of caro: how often the side with a given lead won machine games.
// The app draws every game with the same curve, so SCALE in caroSearch.ts is set to make the slope 0.00368.
// Usage: node scripts/caro/curve.mjs [seconds]
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { replayCaro } from '../../src/lib/caro.ts'
import { thinkCaro } from '../../src/lib/caroSearch.ts'

if (!isMainThread) {
  while (Date.now() < workerData) {
    const at = () => 'defghijkl'[Math.floor(Math.random() * 9)] + (4 + Math.floor(Math.random() * 9))
    const moves = [], evals = []
    while (moves.length < 4) { const m = at(); if (!moves.includes(m)) moves.push(m) }
    let pos = replayCaro(moves)
    while (!pos.isGameOver() && moves.length < 120 && Date.now() < workerData) {
      const t = thinkCaro(moves, { depth: 3, nodes: 1500, top: 3 }), l = t.lines[0]
      if (l.cp !== null) evals.push(pos.turn() === 'w' ? l.cp : -l.cp)
      // People slip: every seventh move is only a fair one.
      moves.push(l.cp !== null && Math.random() < 0.14 ? t.lines[Math.floor(Math.random() * t.lines.length)].pv[0] : t.best)
      pos = replayCaro(moves)
    }
    const r = pos.outcome()?.result
    if (r === '1-0' || r === '0-1') parentPort.postMessage(evals.map((e) => [Math.max(-1000, Math.min(1000, e)), r === '1-0' ? 1 : 0]))
  }
} else {
  const until = Date.now() + 1000 * Number(process.argv[2] ?? 45), seen = []
  let games = 0
  await Promise.all(Array.from({ length: availableParallelism() }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: until })
    w.on('message', (rows) => { games++; seen.push(...rows) }); w.on('exit', done); w.on('error', fail)
  })))
  let k = 0.001
  for (let i = 0; i < 80; i++) { let g = 0, h = 0; for (const [e, y] of seen) { const p = 1 / (1 + Math.exp(-k * e)); g += (y - p) * e; h += p * (1 - p) * e * e } k += g / h }
  console.log(`${games} games, ${seen.length} positions, slope ${k.toFixed(5)}`)
  for (let a = -500; a < 500; a += 100) { const s = seen.filter(([e]) => e >= a && e < a + 100); if (s.length) console.log(`${a}..${a + 100}: won ${(100 * s.reduce((x, [, y]) => x + y, 0) / s.length).toFixed(0)}%, curve ${(100 * s.reduce((x, [e]) => x + 1 / (1 + Math.exp(-k * e)), 0) / s.length).toFixed(0)}% (${s.length})`) }
}
