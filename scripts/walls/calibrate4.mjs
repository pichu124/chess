// Lets one machine of a level play three of the level below, in every seat and from every start.
// A quarter of the wins is what equal players would get.
// With "teams": two partners of a level against two of the level below, where half is what equals would get, and
// partners who help each other against partners who only look after themselves.
// Usage: node scripts/walls/calibrate4.mjs [games per pair] [teams]
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { Four, wonBy } from '../../src/lib/walls4.ts'
import { thinkFour } from '../../src/lib/walls4Bot.ts'

if (!isMainThread) {
  for (const { strong, weak, seat, first, teams, selfish } of workerData) {
    const pos = new Four(first), log = [], took = []
    while (!pos.isGameOver() && log.length < 400) {
      const t = performance.now(), ours = pos.turn() === seat || (teams && pos.turn() === (seat + 2) % 4)
      const m = thinkFour(log, first, ours ? strong : weak, undefined, teams && (ours || !selfish))
      if (ours) took.push(performance.now() - t)
      pos.move(m); log.push(m)
    }
    const o = pos.outcome()
    parentPort.postMessage({ strong, weak, selfish, won: wonBy(o?.winner ?? null, seat, teams), drawn: !o || o.winner === null, n: log.length, walls: log.filter((m) => m.length === 3).length, slow: Math.max(...took) })
  }
} else {
  const n = Number(process.argv[2] ?? 80), jobs = [], teams = process.argv[3] === 'teams'
  for (const [strong, weak] of [[2, 1], [3, 2], [3, 1], ...(teams ? [[1, 1], [2, 2], [3, 3]] : [])]) for (let i = 0; i < n; i++) jobs.push({ strong, weak, seat: i % 4, first: (i >> 2) % 4, teams, selfish: strong === weak })
  const cores = availableParallelism(), out = []
  await Promise.all(Array.from({ length: cores }, (_, k) => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, i) => i % cores === k) })
    w.on('message', (r) => out.push(r)); w.on('exit', done); w.on('error', fail)
  })))
  for (const key of new Set(out.map((r) => (teams ? (r.selfish ? `${r.strong} v ${r.weak} without helping` : `${r.strong} v ${r.weak} in pairs`) : `${r.strong} v ${r.weak} ${r.weak} ${r.weak}`)))) {
    const g = out.filter((r) => key.startsWith(`${r.strong} v ${r.weak}`)), mean = (f) => Math.round(g.reduce((a, r) => a + f(r), 0) / g.length)
    console.log(key, `wins ${mean((r) => 100 * r.won)}%, draws ${mean((r) => 100 * r.drawn)}%, ${mean((r) => r.n)} moves, ${mean((r) => r.walls)} walls, slowest move ${Math.round(Math.max(...g.map((r) => r.slow)))} ms`)
  }
}
