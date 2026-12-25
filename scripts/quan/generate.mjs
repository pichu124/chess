// Makes Ô ăn quan puzzles from games the machine plays against itself.
// A position becomes a puzzle when exactly one move wins: it is proven to win whatever the rival does, and after
// every other move the rival is proven to win or draw. The same holds for each later move of the solver.
// Usage: node scripts/quan/generate.mjs out.jsonl [seconds]   (appends; run it again for more)
import { appendFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { isQuan, replayQuan } from '../../src/lib/quan.ts'
import { SCALE, thinkQuan } from '../../src/lib/quanSearch.ts'
import { onlyWin, tidy } from './solve.mjs'

const LONGEST = 4
const pick = (l) => l[Math.floor(Math.random() * l.length)]
/** The rival's answer that leaves one winning move again and holds out longest. */
function answer(fen) {
  const { lines } = thinkQuan([], { depth: 24, nodes: 60_000, top: 10 }, fen)
  for (const l of lines.toReversed().sort((a, b) => (a.mate ?? 0) - (b.mate ?? 0))) {
    const pos = replayQuan([l.pv[0]], fen)
    if (pos.isGameOver()) continue
    const key = onlyWin(pos.fen(), 40_000)
    if (key) return [l.pv[0], key]
  }
  return null
}
/** The game from the last solved move to its end, both sides playing on as well as they can. */
function restOf(fen, moves, me) {
  const pos = replayQuan(moves, fen), rest = []
  while (!pos.isGameOver()) {
    if (rest.length > 24) return null
    const m = thinkQuan([...moves, ...rest], { depth: 30, nodes: 60_000 }, fen).best
    pos.move(m); rest.push(m)
  }
  return pos.outcome().result === (me === 'w' ? '1-0' : '0-1') ? rest : null
}
/** The same board with `shift` stones handed from one pile of winnings to the other. The board plays on just the same,
 *  so a position where one move earns more than the rest can be made into one where only that move wins. */
function shifted(fen, side, shift) {
  const [cells, w, b, turn] = fen.split(' '), d = side === 'w' ? shift : -shift, x = Number(w) + d, y = Number(b) - d
  return x < 0 || y < 0 || x > 35 || y > 35 ? null : `${cells} ${x} ${y} ${turn}`
}
if (!isMainThread) {
  const until = Date.now() + workerData.seconds * 1000, seen = new Set()
  while (Date.now() < until) {
    const moves = [], pos = replayQuan([])
    while (!pos.isGameOver() && Date.now() < until) {
      const was = pos.fen()
      const { lines } = thinkQuan(moves, { depth: 2, nodes: 600, top: 4 }), m = moves.length < 4 ? pick(pos.moves()) : Math.random() < 0.4 ? pick(lines).pv[0] : lines[0].pv[0]
      moves.push(m); pos.move(m)
      if (pos.isGameOver() || moves.length < 6 || pos.moves().length < 4) continue
      const stones = pos.yard.n.reduce((a, x, c) => a + (isQuan(c) ? 0 : x), 0), me = pos.turn(), board = `${pos.yard.n}${me}`
      if (stones > 20 || seen.has(board)) continue
      seen.add(board)
      tidy()
      // What each move is worth when the piles are level enough for nothing to be decided yet.
      const now = pos.fen(), two = thinkQuan([], { depth: 14, nodes: 12_000, top: 2 }, now).lines
      if (two.length < 2) continue
      const [v1, v2] = two.map((l) => (l.cp === null ? null : l.cp / SCALE)), tries = [0]
      if (v1 !== null && v2 !== null && v1 - v2 >= 3) tries.push(-Math.round((v1 + v2) / 2), -Math.round(v2) - 1)
      for (const shift of new Set(tries.map((x) => Math.trunc(x / 2)))) {
        const fen = shifted(was, me, shift), here = fen && shifted(now, me, shift)
        if (!here) continue
        const key = onlyWin(here, 40_000, two[0].pv[0])
        if (!key) continue
        const line = [m, key]
        while (line.length < 2 * LONGEST) {
          const p = replayQuan(line, fen)
          if (p.isGameOver()) break
          const more = answer(p.fen())
          if (!more) break
          line.push(...more)
        }
        const rest = restOf(fen, line, me)
        if (rest) { parentPort.postMessage({ fen, moves: line, rest }); break }
      }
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
