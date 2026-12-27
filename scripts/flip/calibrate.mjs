// Plays the five Cờ lật levels against each other.
// Usage: node scripts/flip/calibrate.mjs [seconds] [pairs e.g. 1:2,2:3]
// A setting can also be written slip/depth/nodes/solve. `greedy` is a newcomer who turns over the most discs they can see at once.
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { replayFlip } from '../../src/lib/flip.ts'
import { playFlip, flipSetup } from '../../src/lib/flipLevels.ts'

const setupOf = (s) => { const [slip, depth, nodes, solve] = s.split('/'); return depth ? { slip: +slip, depth: +depth, nodes: +nodes, solve: +solve } : flipSetup(+s) }
const pick = (l) => l[Math.floor(Math.random() * l.length)]
function greedy(moves) {
  const list = replayFlip(moves).moves().map((m) => [replayFlip([...moves, m]).last().turned.length, m]), top = Math.max(...list.map((x) => x[0]))
  return pick(list.filter((x) => x[0] === top))[1]
}
if (!isMainThread) {
  const { pairs, seconds, k } = workerData, until = Date.now() + seconds * 1000
  for (let i = k; Date.now() < until; i++) {
    const [a, b] = pairs[i % pairs.length], first = Math.floor(i / pairs.length) % 2 === 0, moves = []
    for (let j = 0; j < 2; j++) moves.push(pick(replayFlip(moves).moves()))
    let slow = 0, pos = replayFlip(moves)
    while (!pos.isGameOver()) {
      const who = (pos.turn() === 'w') === first ? a : b, t = performance.now()
      pos.move(who === 'greedy' ? greedy(moves) : playFlip(moves, setupOf(who)))
      slow = Math.max(slow, performance.now() - t); moves.push(pos.last().move)
    }
    const r = pos.outcome().result
    parentPort.postMessage({ k: `${a}:${b}`, score: r === '1/2-1/2' ? 0.5 : (r === '1-0') === first ? 1 : 0, plies: moves.length, slow })
  }
} else {
  const seconds = Number(process.argv[2] ?? 40), pairs = (process.argv[3] ?? '1:2,2:3,3:4,4:5').split(',').map((p) => p.split(':')), sum = {}
  await Promise.all(Array.from({ length: availableParallelism() }, (_, k) => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { pairs, seconds, k } })
    w.on('message', (r) => { const s = (sum[r.k] ??= { score: 0, n: 0, plies: 0, slow: 0 }); s.score += r.score; s.n++; s.plies += r.plies; s.slow = Math.max(s.slow, r.slow) })
    w.on('exit', done); w.on('error', fail)
  })))
  for (const [k, s] of Object.entries(sum)) console.log(`${k}: weaker side scored ${(100 * s.score / s.n).toFixed(0)}% over ${s.n} games, ${(s.plies / s.n).toFixed(0)} plies, slowest move ${s.slow.toFixed(0)} ms`)
}
