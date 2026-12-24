// Looks for caro puzzles in machine games and proves each one.
// A win: exactly one move wins within N moves whatever the reply, and no other move wins one move later either.
// A rescue: every other move is proven lost, and the one that is left holds as far as the machine can see.
// Usage: node scripts/caro/generate.mjs out.jsonl [seconds]
import { appendFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { ALL, WIN, WINFOUR, cellName, replayCaro } from '../../src/lib/caro.ts'
import { playCaro, setupOf } from '../../src/lib/caroLevels.ts'
import { thinkCaro } from '../../src/lib/caroSearch.ts'
import { Solver, TooHard } from './solve.mjs'

const after = (fen, ...moves) => replayCaro(moves, fen).fen()
const solver = (fen) => new Solver(fen, 8000)

/** The one winning move of a position won in n, or null. */
function only(fen, n) {
  const list = solver(fen).winners(n, 2)
  if (list.length !== 1) return null
  if (n <= 3) return solver(fen).winners(n + 1, 2).length === 1 ? list[0] : null
  // Too costly to prove one move further: ask the machine instead.
  return (thinkCaro([], { nodes: 12_000, depth: 9, top: 2 }, fen).lines[1]?.mate ?? 0) > 0 ? null : list[0]
}
/** Replies that hold out longest, the most natural first. */
function toughest(fen) {
  const { grid: g } = replayCaro([], fen), them = 1 - g.side, parries = g.parries()
  // Against an open four nothing helps, but something still gets played: one end is blocked.
  const all = parries.length ? parries : g.count[them][WIN] ? g.spots(them, WIN) : ALL.filter((c) => g.at[c] === 0 && g.worth[0][c] + g.worth[1][c] > 0)
  let most = 0, list = []
  for (const c of all) {
    const n = solver(after(fen, cellName(c))).within(5)
    if (!n) return []
    if (n > most) { most = n; list = [] }
    if (n === most) list.push([g.worth[0][c] + g.worth[1][c], cellName(c)])
  }
  return list.sort((a, b) => b[0] - a[0]).map((x) => x[1]).slice(0, 4).map((move) => ({ move, n: most }))
}
/** From the last solved move to five in a row: the loser holds out, the winner takes the quickest way. */
function finish(fen) {
  const line = []
  for (;;) {
    const pos = replayCaro(line, fen)
    if (pos.isGameOver()) return line
    const reply = toughest(pos.fen())[0]
    if (!reply || line.length > 14) return null
    line.push(reply.move)
    line.push(solver(after(fen, ...line)).winners(reply.n, 1)[0])
  }
}
function win(before, last, n) {
  const fen = after(before, last), first = only(fen, n)
  if (!first) return null
  const moves = [last, first], length = n
  let at = after(fen, first)
  while (n > 2) {
    let next = null
    for (const r of toughest(at)) { const m = only(after(at, r.move), r.n); if (m) { next = [r.move, m, r.n]; break } }
    if (!next) break
    moves.push(next[0], next[1]); at = after(at, next[0], next[1]); n = next[2]
  }
  const rest = finish(at)
  return rest && { kind: 'win', fen: before, moves, n: length, rest }
}
function rescue(before, last) {
  const fen = after(before, last), pos = replayCaro([], fen), g = pos.grid
  if (g.count[1 - g.side][WIN] || g.count[g.side][WIN] + g.count[g.side][WINFOUR]) return null
  // Only where the other side is about to make an open four, or something as good.
  if (!g.count[1 - g.side][WINFOUR]) return null
  const them = 1 - g.side, cells = ALL.filter((c) => g.at[c] === 0).sort((a, b) => g.worth[them][b] - g.worth[them][a]).map(cellName)
  // The quick look first: most moves lose at once, and a position with several ways out is no puzzle.
  const left = []
  for (const m of cells) { if (!solver(after(fen, m)).within(3)) left.push(m); if (left.length > 4) return null }
  let safe = null
  for (const m of left) {
    if (solver(after(fen, m)).within(4)) continue
    if (safe) return null
    safe = m
  }
  if (!safe) return null
  const l = thinkCaro([safe], { nodes: 60_000, depth: 14 }, fen).lines[0]
  if (l.mate !== null || l.cp > 700 || solver(after(fen, safe)).within(5)) return null
  return { kind: 'rescue', fen: before, moves: [last, safe], n: 2, legal: left.length, rest: [] }
}

if (!isMainThread) {
  while (Date.now() < workerData) {
    const moves = [], pick = () => setupOf([2, 3, 3, 4][Math.floor(Math.random() * 4)]), a = pick(), b = pick()
    while (!replayCaro(moves).isGameOver() && moves.length < 60) moves.push(playCaro(moves, moves.length % 2 ? a : b))
    let found = 0
    // At most two from one game, some way apart.
    for (let i = 7; i < moves.length - 2 && found < 2 && Date.now() < workerData; i++) {
      const before = replayCaro(moves.slice(0, i)).fen(), last = moves[i]
      const { mate } = thinkCaro(moves.slice(0, i + 1), { nodes: 2500, depth: 9 }).lines[0]
      try {
        const p = mate > 1 && mate < 7 ? win(before, last, solver(after(before, last)).within(Math.min(mate, 5))) : mate === null || mate < 0 ? rescue(before, last) : null
        if (p) { parentPort.postMessage(p); found++; i += 4 }
      } catch (e) { if (!(e instanceof TooHard)) throw e }
    }
  }
} else {
  const until = Date.now() + 1000 * Number(process.argv[3] ?? 50), count = {}
  await Promise.all(Array.from({ length: availableParallelism() }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: until })
    w.on('message', (p) => { const k = `${p.kind} ${p.n}, ${Math.floor(p.moves.length / 2)} to find`; count[k] = (count[k] ?? 0) + 1; appendFileSync(process.argv[2], JSON.stringify(p) + '\n') })
    w.on('exit', done); w.on('error', fail)
  })))
  console.log(count)
}
