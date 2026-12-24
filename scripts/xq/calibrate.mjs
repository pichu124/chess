// Plays xiangqi bot settings against each other and fits one rating scale to all the results.
// Usage: FAIRY=path node scripts/xq/calibrate.mjs gamesPerPair a:b,b:c,...
// A setting is a level (1200) or temperature/depth (90/4). The first one named is the anchor.
import { availableParallelism } from 'node:os'
import { chooseHumanMove, xqEngineSetup } from '../../src/lib/levels.ts'
import { Xiangqi } from '../../src/lib/xiangqi.ts'
import { Fairy } from './engine.mjs'

const games = Number(process.argv[2] ?? 40)
const pairs = (process.argv[3] ?? Array.from({ length: 13 }, (_, i) => `${1200 + i * 100}:${1300 + i * 100}`).join(',')).split(',').map((p) => p.split(':'))
const setupOf = (s) => { const [t, d] = s.split('/'); return d ? { temperature: +t, depth: +d, multipv: 12 } : xqEngineSetup(+s) }

async function playGame(engine, a, b, aRed) {
  const pos = new Xiangqi(), moves = []
  for (let i = 0; i < 4; i++) { const all = pos.moves(); const m = all[Math.floor(Math.random() * all.length)]; pos.move(m); moves.push(m) }
  while (!pos.outcome() && moves.length < 240) {
    const s = setupOf((pos.turn() === 'w') === aRed ? a : b)
    const { lines } = await engine.search(null, moves, `depth ${s.depth}`, s.multipv)
    const m = chooseHumanMove(lines, s.temperature)
    pos.move(m); moves.push(m)
  }
  const r = pos.outcome()?.result ?? '1/2-1/2'
  return r === '1/2-1/2' ? 0.5 : (r === '1-0') === aRed ? 1 : 0
}

const jobs = pairs.flatMap(([a, b]) => Array.from({ length: games }, (_, i) => ({ a, b, aRed: i % 2 === 0 })))
const score = new Map(pairs.map(([a, b]) => [`${a}:${b}`, 0]))
await Promise.all(Array.from({ length: availableParallelism() }, async () => {
  const engine = new Fairy()
  for (let j = jobs.pop(); j; j = jobs.pop()) {
    const won = await playGame(engine, j.a, j.b, j.aRed), k = `${j.a}:${j.b}`
    score.set(k, score.get(k) + won) // read after the game: others finish meanwhile
  }
  engine.quit()
}))
// Least-surprise ratings: gradient ascent on the likelihood of every pair's score.
const elo = Object.fromEntries(pairs.flat().map((s) => [s, 0]))
for (let k = 0; k < 20_000; k++) for (const [a, b] of pairs) {
  const p = (score.get(`${a}:${b}`) + 0.5) / (games + 1), step = 20 * (p - 1 / (1 + 10 ** ((elo[b] - elo[a]) / 400)))
  elo[a] += step; elo[b] -= step
}
for (const [a, b] of pairs) console.log(`${a} scored ${(100 * score.get(`${a}:${b}`) / games).toFixed(0)}% against ${b}`)
const base = elo[pairs[0][0]]
console.log(Object.entries(elo).map(([s, e]) => `${s}: ${Math.round(e - base)}`).join('\n'))
