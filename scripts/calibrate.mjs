// Plays bot levels against each other and reports measured rating gaps.
// Usage: node scripts/calibrate.mjs [gamesPerPair] [pairs e.g. 1200:1400,1400:1600]
// To try a setting before giving it to a level: T75 = softmax temperature, E2850 = Stockfish UCI_Elo.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { availableParallelism } from 'node:os'
import { Chess } from 'chess.js'
import { chooseHumanMove, engineSetup, humanSetup, limiterSetup } from '../src/lib/levels.ts'

const enginePath = createRequire(import.meta.url)('stockfish').findEngine('lite-single')
const games = Number(process.argv[2] ?? 40)
const pairs = (process.argv[3] ?? '1200:1300,1300:1400,1400:1600,1600:1800,1800:2000,2000:2200,2200:2500').split(',').map((p) => p.split(':'))
const setupOf = (s) => (s[0] === 'T' ? humanSetup(+s.slice(1)) : s[0] === 'E' ? limiterSetup(+s.slice(1)) : engineSetup(+s))

class Uci {
  constructor() {
    this.p = spawn(process.execPath, [enginePath], { stdio: ['pipe', 'pipe', 'ignore'] })
    this.buf = ''
    this.p.stdout.on('data', (d) => { this.buf += d; const parts = this.buf.split('\n'); this.buf = parts.pop(); parts.forEach((l) => this.on?.(l.trim())) })
  }
  send(c) { this.p.stdin.write(c + '\n') }
  move(moves, s) {
    if (s.kind === 'engine') { this.send('setoption name MultiPV value 1'); this.send('setoption name UCI_LimitStrength value true'); this.send(`setoption name UCI_Elo value ${s.elo}`) }
    else { this.send('setoption name UCI_LimitStrength value false'); this.send(`setoption name MultiPV value ${s.multipv}`) }
    this.send(`position startpos moves ${moves.join(' ')}`)
    const lines = []
    return new Promise((res) => {
      this.on = (l) => {
        const m = / multipv (\d+) .*score (cp|mate) (-?\d+).* pv (.+)$/.exec(l)
        if (m && !l.includes('bound')) lines[m[1] - 1] = { cp: m[2] === 'cp' ? +m[3] : null, mate: m[2] === 'mate' ? +m[3] : null, pv: m[4].split(' ') }
        if (l.startsWith('bestmove')) { this.on = null; res(s.kind === 'engine' ? l.split(' ')[1] : chooseHumanMove(lines.filter(Boolean), s.temperature)) }
      }
      this.send(`go depth ${s.depth}`)
    })
  }
}

async function playGame(engines, a, b, aWhite, chess = new Chess()) {
  const moves = []
  for (let i = 0; i < 4; i++) { const all = chess.moves({ verbose: true }); const m = all[Math.floor(Math.random() * all.length)]; chess.move(m); moves.push(m.from + m.to + (m.promotion ?? '')) }
  while (!chess.isGameOver() && moves.length < 300) {
    const aTurn = (chess.turn() === 'w') === aWhite
    const m = await engines[aTurn ? 0 : 1].move(moves, setupOf(aTurn ? a : b))
    chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }); moves.push(m)
  }
  if (!chess.isCheckmate()) return 0.5
  return (chess.turn() === 'b') === aWhite ? 1 : 0
}

const jobs = pairs.flatMap(([a, b]) => Array.from({ length: games }, (_, i) => ({ a, b, aWhite: i % 2 === 0 })))
const score = new Map()
await Promise.all(Array.from({ length: availableParallelism() }, async () => {
  const engines = [new Uci(), new Uci()]
  for (let j = jobs.pop(); j; j = jobs.pop()) {
    const s = await playGame(engines, j.a, j.b, j.aWhite)
    const k = `${j.a}:${j.b}`; const t = score.get(k) ?? [0, 0]; score.set(k, [t[0] + s, t[1] + 1])
  }
  engines.forEach((e) => e.send('quit'))
}))
for (const [a, b] of pairs) {
  const [s, n] = score.get(`${a}:${b}`)
  const p = Math.min(0.995, Math.max(0.005, s / n))
  const gap = 400 * Math.log10((1 - p) / p)
  const err = (400 / Math.LN10) * Math.sqrt(p * (1 - p) / n) / (p * (1 - p))
  console.log(`${a} vs ${b}: weaker side scored ${(100 * p).toFixed(0)}% over ${n} games, measured gap ${gap.toFixed(0)} ± ${err.toFixed(0)}${+a && +b ? ` (target ${b - a})` : ''}`)
}
