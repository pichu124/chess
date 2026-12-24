// Makes Vượt Tường puzzles: walls as they stand late in a game the machine played against itself,
// with the pawns and the walls in hand set anew.
// A position becomes a puzzle when exactly one move wins: that move is proven to win, and after
// every other legal move the rival is proven to win. The same holds for each later move of the solver.
// Usage: node scripts/walls/generate.mjs out.jsonl [seconds]   (appends; run it again for more)
import { appendFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { Walls, isWall, replayWalls } from '../../src/lib/walls.ts'
import { think } from '../../src/lib/wallsSearch.ts'
import { Solver } from './solve.mjs'

/** Walls the solver and the rival still hold, listed more often where good puzzles are cheap to find. More cannot be proven in reasonable time. */
const HANDS = [[0, 1], [0, 1], [1, 0], [1, 0], [1, 0], [2, 0], [2, 0], [1, 1], [1, 1], [1, 1], [2, 1], [2, 1], [1, 2], [0, 2], [2, 2]]
const pick = (list) => list[Math.floor(Math.random() * list.length)]
const LONGEST = 5
const DEPTH = 29, BUDGET = 40_000
/** Most puzzles are proven with far less; giving up early on the rest finds many more per minute. */
const QUICK = 5000
/** Milliseconds for proving one move, and for making a puzzle longer. A few positions would take minutes. */
const PATIENCE = 2500
const sideOf = (c) => (c === 'w' ? 0 : 1)
const after = (fen, m) => replayWalls([m], fen)

/** The proven winner of a position and the plies it takes, or null. */
function verdict(pos, first, budget = BUDGET) {
  const s = new Solver(pos.fen())
  for (const x of [first, 1 - first]) { const n = s.within(x, DEPTH, budget); if (n) return { x, n } }
  return null
}

/** Walking the one shortest way takes no thought. */
function plain(pos, move) {
  const me = pos.turn()
  if (isWall(move)) return false
  const d = pos.distance(me), closer = pos.steps().filter((m) => after(pos.fen(), m).distance(me) < d)
  return closer.length === 1 && closer[0] === move
}

/** The only winning move here with its length, or null when there is none, or more than one. */
function only(pos, first = false) {
  const me = sideOf(pos.turn()), all = pos.moves()
  if (all.length < 3) return null
  const s = new Solver(pos.fen()), n = s.within(me, DEPTH, first && Math.random() < 0.9 ? QUICK : BUDGET)
  if (!n || n < 3) return null
  // Which moves win? Likely ones first, so a second winning move is found early.
  const near = new Set(s.walls(false, [s.f.fill(0, new Uint8Array(81)), s.f.fill(1, new Uint8Array(81))]).map((m) => `${'abcdefgh'[m % 100 & 7]}${((m % 100) >> 3) + 1}${m >= 200 ? 'v' : 'h'}`))
  const order = all.sort((a, b) => (isWall(a) ? (near.has(a) ? 1 : 2) : 0) - (isWall(b) ? (near.has(b) ? 1 : 2) : 0))
  let win = null
  const stop = Date.now() + PATIENCE
  const later = []
  for (const m of order) {
    if (Date.now() > stop) return null
    const next = after(pos.fen(), m)
    if (next.isGameOver()) return null
    const t = new Solver(next.fen())
    if (t.within(me, n + 1, 4000)) { if (win) return null; win = m } else later.push([m, next])
  }
  if (!win || (first && !pos.left(pos.turn()) && plain(pos, win))) return null
  for (const [, next] of later) { if (Date.now() > stop) return null; const v = verdict(next, 1 - me); if (!v || v.x === me) return null }
  return { move: win, plies: n, legal: all.length, plain: plain(pos, win) }
}

function build(fen, slip, start) {
  const moves = [slip], legal = [], plies = []
  let keep = 1
  const stop = Date.now() + PATIENCE
  const done = () => ({ fen, moves: moves.slice(0, 2 * keep), plies: plies.slice(0, keep), legal: legal.slice(0, keep) })
  let pos = replayWalls([slip], fen), key = start
  for (;;) {
    moves.push(key.move); legal.push(key.legal); plies.push(key.plies)
    // The puzzle ends with the last move that takes thought.
    if (!key.plain) keep = legal.length
    pos = after(pos.fen(), key.move)
    if (pos.isGameOver() || legal.length >= LONGEST) break
    const me = 1 - sideOf(pos.turn())
    // The rival holds out as long as possible, among answers that again leave one winning move.
    const tries = []
    for (const m of pos.moves()) {
      const next = after(pos.fen(), m)
      if (next.isGameOver()) return null
      const n = new Solver(next.fen()).within(me, DEPTH, QUICK)
      // Too long to prove for this answer: the puzzle ends with the move already proven.
      if (!n || Date.now() > stop) return done()
      tries.push([n, m, next])
    }
    tries.sort((a, b) => b[0] - a[0])
    let found = null
    for (const [n, m, next] of tries.filter((t) => t[0] >= tries[0][0] - 4).slice(0, 24)) { if (n < 3 || Date.now() > stop) break; const k = only(next); if (k) { found = [m, next, k]; break } }
    if (!found) break
    moves.push(found[0]); pos = found[1]; key = found[2]
  }
  return done()
}

/** A quick look by the machine, so that hours of proving are not spent on positions with several good moves. */
function promising(pos) {
  const [a, b] = think([], { depth: 8, nodes: 1500, top: 2 }, pos.fen()).lines
  if (!b) return false
  const score = (l) => l.cp ?? 2000 * Math.sign(l.mate)
  // A few that look wrong go through all the same: some are the hardest puzzles.
  if (score(a) < 0 || score(a) - score(b) < 100) return Math.random() < 0.03
  // Plain walking with walls to spare is common; keep only some.
  return !plain(pos, a.pv[0]) || Math.random() < 0.15
}

/** Where the walls stand once a machine game has used most of them. */
function layout() {
  for (;;) {
    // Two random moves each, so that games differ.
    const moves = []
    for (let i = 0; i < 4; i++) moves.push(pick(replayWalls(moves).moves()))
    let pos = replayWalls(moves)
    while (!pos.isGameOver() && moves.length < 90) {
      const w = pos.left('w'), b = pos.left('b')
      if (w <= 2 && b <= 2) return pos.fen().split(' ')[5]
      let move
      // Spend walls faster than a careful player would, but on good spots.
      if (pos.left(pos.turn()) > 2 && Math.random() < 0.45) move = pick(think(moves, { depth: 1, nodes: 20_000, all: true }).lines.filter((l) => isWall(l.pv[0])).slice(0, 6))?.pv[0]
      moves.push(move ?? think(moves, { depth: 2, nodes: 3000 }).best)
      pos = replayWalls(moves)
    }
  }
}
/** The rival's last step into this position, or null when there was none that brought it closer to its goal. */
function slipOf(pos) {
  const [w, b, lw, lb, turn, walls] = pos.fen().split(' '), rival = turn === 'w' ? 'b' : 'w', cell = turn === 'w' ? b : w
  const from = []
  for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const c = String.fromCharCode(cell.charCodeAt(0) + dx) + (Number(cell[1]) + dy)
    try {
      const fen = `${rival === 'w' ? c : w} ${rival === 'b' ? c : b} ${lw} ${lb} ${rival} ${walls}`, was = new Walls(fen)
      if (!was.isGameOver() && was.steps().includes(cell) && was.distance(rival) === pos.distance(rival) + 1) from.push(fen)
    } catch { /* off the board, or on the other pawn */ }
  }
  return from.length ? { fen: pick(from), move: cell } : null
}

if (!isMainThread) {
  const until = Date.now() + workerData.seconds * 1000
  let tried = 0
  while (Date.now() < until) {
    const walls = layout()
    for (let i = 0; i < 20 && Date.now() < until; i++) {
      const [mine, theirs] = pick(HANDS), turn = pick(['w', 'b']), any = () => pick([...'abcdefghi']) + pick([2, 3, 4, 5, 6, 7, 8])
      const one = any()
      // Pawns that stand close may jump over each other; by chance alone that is rare.
      const two = Math.random() < 0.6 ? any() : String.fromCharCode(one.charCodeAt(0) + pick([-1, 0, 0, 0, 1])) + (Number(one[1]) + pick([1, 2, 3]))
      let pos
      try { pos = new Walls(`${one} ${two} ${turn === 'w' ? `${mine} ${theirs} w` : `${theirs} ${mine} b`} ${walls}`) } catch { continue }
      const near = pos.distance(turn), far = pos.distance(turn === 'w' ? 'b' : 'w')
      if (near < 2 || far < 2 || near > 9 || Math.abs(near - far) > 4) continue
      const slip = slipOf(pos)
      if (!slip) continue
      tried++
      if (!promising(pos)) continue
      const key = only(pos, true)
      if (key) parentPort.postMessage(build(slip.fen, slip.move, key))
    }
  }
  parentPort.postMessage({ tried })
} else {
  const out = process.argv[2], seconds = Number(process.argv[3] ?? 40), sizes = {}
  let n = 0, tried = 0
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 1) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { seconds } })
    w.on('message', (p) => {
      if (p.tried) { tried += p.tried; return }
      n++; const k = `${p.moves.length / 2} moves`; sizes[k] = (sizes[k] ?? 0) + 1
      appendFileSync(out, JSON.stringify(p) + '\n')
    })
    w.on('exit', done); w.on('error', fail)
  })))
  console.log(n, 'puzzles from', tried, 'positions', sizes)
}
