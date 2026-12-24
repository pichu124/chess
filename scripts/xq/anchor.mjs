// Where should 1200 sit in xiangqi? Plays chess levels and xiangqi settings against the same
// yardstick, a plain Fairy-Stockfish at fixed depths, so equal scores mean equal levels.
// Usage: FAIRY=path node scripts/xq/anchor.mjs games chess:1200:1,xiangqi:100/3:1,...   (game:player:depth)
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { availableParallelism } from 'node:os'
import { chooseHumanMove, engineSetup, xqEngineSetup } from '../../src/lib/levels.ts'
import { chessRules, xiangqiRules } from '../../src/lib/rules.ts'
import { Fairy } from './engine.mjs'

const games = Number(process.argv[2])
const tests = process.argv[3].split(',')
const lite = createRequire(import.meta.url)('stockfish').findEngine('lite-single')

/** The app's chess engine, with the same interface as Fairy. */
class Lite extends Fairy {
  constructor() { super('chess'); this.quit(); this.shift = false; this.buf = ''
    this.p = spawn(process.execPath, [lite], { stdio: ['pipe', 'pipe', 'ignore'] })
    this.p.stdout.on('data', (d) => { this.buf += d; const parts = this.buf.split('\n'); this.buf = parts.pop(); parts.forEach((l) => this.on?.(l.trim())) }) }
}
const setupOf = (game, s) => { const [t, d] = s.split('/'); return d ? { kind: 'human', temperature: +t, depth: +d, multipv: 12 } : (game === 'chess' ? engineSetup : xqEngineSetup)(+s) }

async function play(engines, game, player, depth, first) {
  const rules = game === 'chess' ? chessRules : xiangqiRules
  const pos = rules.replay([]), moves = [], s = setupOf(game, player)
  for (let i = 0; i < 4; i++) { const all = pos.moves({ verbose: true }).map((x) => x.lan ?? x), m = all[Math.floor(Math.random() * all.length)]; rules.push(pos, m); moves.push(m) }
  while (!rules.outcomeOf(pos) && moves.length < 240) {
    let m
    if ((moves.length % 2 === 0) !== first) m = (await engines[1].search(null, moves, `depth ${depth}`)).best
    else {
      const e = engines[0]
      e.option('UCI_LimitStrength', s.kind === 'engine')
      if (s.kind === 'engine') { e.option('UCI_Elo', s.elo); m = (await e.search(null, moves, `depth ${s.depth}`)).best }
      else m = chooseHumanMove((await e.search(null, moves, `depth ${s.depth}`, s.multipv)).lines, s.temperature)
    }
    rules.push(pos, m); moves.push(m)
  }
  const r = rules.outcomeOf(pos)?.result ?? '1/2-1/2'
  return r === '1/2-1/2' ? 0.5 : (r === '1-0') === first ? 1 : 0
}

const score = Object.fromEntries(tests.map((t) => [t, 0]))
const jobs = Array.from({ length: games }, (_, i) => tests.map((t) => [t, i % 2 === 0])).flat()
await Promise.all(Array.from({ length: availableParallelism() }, async () => {
  const sets = { chess: [new Lite(), new Fairy('chess')], xiangqi: [new Fairy(), new Fairy()] }
  for (let j = jobs.pop(); j; j = jobs.pop()) { const [game, player, depth] = j[0].split(':'); const won = await play(sets[game], game, player, depth, j[1]); score[j[0]] += won }
  Object.values(sets).flat().forEach((e) => e.quit())
}))
for (const t of tests) console.log(t, `${(100 * score[t] / games).toFixed(0)}%`)
