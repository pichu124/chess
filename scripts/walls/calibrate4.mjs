// Lets one machine of a level play three of the level below, in every seat and from every start.
// A quarter of the wins is what equal players would get.
// Usage: node scripts/walls/calibrate4.mjs [games per pair]
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { Four } from '../../src/lib/walls4.ts'
import { thinkFour } from '../../src/lib/walls4Bot.ts'

if (!isMainThread) {
  for (const { strong, weak, seat, first } of workerData) {
    const pos = new Four(first), log = [], took = []
    while (!pos.isGameOver() && log.length < 400) {
      const t = performance.now(), m = thinkFour(log, first, pos.turn() === seat ? strong : weak)
      if (pos.turn() === seat) took.push(performance.now() - t)
      pos.move(m); log.push(m)
    }
    const o = pos.outcome()
    parentPort.postMessage({ strong, weak, won: o?.winner === seat, drawn: !o || o.winner === null, n: log.length, walls: log.filter((m) => m.length === 3).length, slow: Math.max(...took) })
  }
} else {
  const n = Number(process.argv[2] ?? 80), jobs = []
  for (const [strong, weak] of [[2, 1], [3, 2], [3, 1]]) for (let i = 0; i < n; i++) jobs.push({ strong, weak, seat: i % 4, first: (i >> 2) % 4 })
  const cores = availableParallelism(), out = []
  await Promise.all(Array.from({ length: cores }, (_, k) => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, i) => i % cores === k) })
    w.on('message', (r) => out.push(r)); w.on('exit', done); w.on('error', fail)
  })))
  for (const key of new Set(out.map((r) => `${r.strong} v ${r.weak} ${r.weak} ${r.weak}`))) {
    const g = out.filter((r) => key.startsWith(`${r.strong} v ${r.weak}`)), mean = (f) => Math.round(g.reduce((a, r) => a + f(r), 0) / g.length)
    console.log(key, `wins ${mean((r) => 100 * r.won)}%, draws ${mean((r) => 100 * r.drawn)}%, ${mean((r) => r.n)} moves, ${mean((r) => r.walls)} walls, slowest move ${Math.round(Math.max(...g.map((r) => r.slow)))} ms`)
  }
}
