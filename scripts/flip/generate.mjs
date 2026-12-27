// Makes Cờ lật puzzles from games the machine plays against itself.
// A position becomes a puzzle when exactly one move wins, with every line played out to the end of the game.
// The same holds for each later move of the solver.
// Usage: node scripts/flip/generate.mjs out.jsonl [seconds]   (appends; run it again for more)
import { appendFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { replayFlip } from '../../src/lib/flip.ts'
import { thinkFlip } from '../../src/lib/flipSearch.ts'
import { onlyWin } from './solve.mjs'

const LONGEST = 4, SOLVE = { depth: 1, nodes: 1000, solve: 20 }
const pick = (l) => l[Math.floor(Math.random() * l.length)]
const holes = (p) => 64 - p.count('w') - p.count('b')
/** The rival's answer that leaves one winning move among several again. A lost turn has no choice in it. */
function answer(fen) {
  const p = replayFlip([], fen), next = p.moves().map((m) => replayFlip([m], fen)).filter((z) => !z.isGameOver() && !z.mustPass() && z.moves().length > 1)
  for (const z of next.sort((a, b) => b.moves().length - a.moves().length)) { const key = onlyWin(z.fen()); if (key) return [z.last().move, key] }
  return null
}
function restOf(fen, moves, me) {
  const pos = replayFlip(moves, fen), rest = []
  while (!pos.isGameOver()) { const m = thinkFlip([...moves, ...rest], SOLVE, fen).best; pos.move(m); rest.push(m) }
  return pos.outcome().result === (me === 'w' ? '1-0' : '0-1') ? rest : null
}
if (!isMainThread) {
  const until = Date.now() + workerData.seconds * 1000
  while (Date.now() < until) {
    const moves = [], pos = replayFlip([])
    // One puzzle from a game, at a distance from the end chosen beforehand, so that the easy ones do not crowd out the rest.
    const at = 5 + Math.floor(Math.random() * 9)
    while (!pos.isGameOver() && holes(pos) >= 5) {
      const was = pos.fen(), t = thinkFlip(moves, { depth: 2, nodes: 1500, solve: 0, top: 4 }), m = moves.length < 8 ? pick(pos.moves()) : Math.random() < 0.35 ? pick(t.lines).pv[0] : t.best
      moves.push(m); pos.move(m)
      if (pos.isGameOver() || holes(pos) > at || pos.moves().length < 4 || m === 'pass') continue
      const me = pos.turn(), key = onlyWin(pos.fen())
      if (!key) continue
      const line = [m, key]
      while (line.length < 2 * LONGEST) { const p = replayFlip(line, was); if (p.isGameOver()) break; const more = answer(p.fen()); if (!more) break; line.push(...more) }
      const rest = restOf(was, line, me)
      if (rest) { parentPort.postMessage({ fen: was, moves: line, rest }); break }
    }
  }
} else {
  const out = process.argv[2], seconds = Number(process.argv[3] ?? 40), sizes = {}
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { seconds } })
    w.on('message', (p) => { const k = `${p.moves.length / 2} moves`; sizes[k] = (sizes[k] ?? 0) + 1; appendFileSync(out, JSON.stringify(p) + '\n') })
    w.on('exit', done); w.on('error', fail)
  })))
  console.log(sizes)
}
