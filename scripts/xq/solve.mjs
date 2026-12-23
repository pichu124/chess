// Turns candidates into checked puzzles: each solver move must be the only winning one.
// Usage: FAIRY=path node scripts/xq/solve.mjs candidates.jsonl > solved.jsonl
import { readFileSync } from 'node:fs'
import { Xiangqi } from '../../src/lib/xiangqi.ts'
import { Fairy, settleDepth } from './engine.mjs'

const WORKERS = Number(process.env.WORKERS ?? 4)
const NODES = 'nodes 60000'
const VALUE = { k: 0, r: 9, c: 4.5, n: 4, a: 2, b: 2, p: 1 }
const balance = (pos, side) => pos.all().reduce((n, p) => n + (p.color === side ? 1 : -1) * VALUE[p.type], 0)
const wins = (l) => l && (l.mate !== null ? l.mate > 0 : l.cp >= 500)
const seen = new Set()
const jobs = readFileSync(process.argv[2], 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter(([fen, slip]) => {
  const key = fen.split(' ').slice(0, 2).join(' ') + slip
  return !seen.has(key) && seen.add(key)
})
const counts = {}
const drop = (why) => { counts[why] = (counts[why] ?? 0) + 1; return null }

async function solve(engine, [fen, slip, first, [score]]) {
  const pos = new Xiangqi(fen)
  const side = pos.turn() === 'w' ? 'b' : 'w'
  const start = balance(pos, side)
  const slipMove = pos.move(slip)
  const wasMate = score > 29000
  const moves = [slip], settle = [], legal = []
  for (let step = 0; step < 6; step++) {
    const { lines: [a, b], byDepth } = await engine.search(fen, moves, NODES, 2)
    if (!a) break
    const best = a.pv[0]
    if (step === 0 && best !== first) return drop('engines disagree')
    const clear = a.mate === 1 || !b || (a.mate > 0 ? !wins(b) : a.cp >= 300 && !wins(b) && a.cp - (b.cp ?? -9999) >= 300 && (b.cp ?? 0) <= 220)
    if (!clear) { if (step === 0) return drop('second move also wins'); break }
    settle.push(settleDepth(byDepth, best)); legal.push(pos.moves().length)
    pos.move(best); moves.push(best)
    if (pos.isCheckmate()) break
    if (pos.outcome()) return drop('repetition')
    const { best: reply } = await engine.search(fen, moves, NODES)
    pos.move(reply); moves.push(reply)
  }
  let mate = pos.isCheckmate()
  if (!mate) {
    if (wasMate) return drop('mate not unique')
    // `pos` stands after the opponent's best answer, so a real gain has survived it.
    if (moves.length % 2) { if (balance(pos, side) - start < 3) return drop('no material won'); moves.pop() }
    else return drop('odd line')
  }
  const steps = moves.length / 2
  if (!mate && steps === 1 && slipMove.captured && moves[1].slice(2) === slip.slice(2)) return drop('plain recapture')
  return { fen, moves, mate, settle: settle.slice(0, steps), legal: legal.slice(0, steps) }
}

let done = 0
await Promise.all(Array.from({ length: WORKERS }, async () => {
  const engine = new Fairy()
  for (let job = jobs.pop(); job; job = jobs.pop()) {
    try {
      const p = await solve(engine, job)
      if (p) { counts.kept = (counts.kept ?? 0) + 1; process.stdout.write(JSON.stringify(p) + '\n') }
    } catch (e) { drop(`error ${e.message}`) }
    if (++done % 2000 === 0) console.error(done, JSON.stringify(counts))
  }
  engine.quit()
}))
console.error('finished', done, JSON.stringify(counts))
