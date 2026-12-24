// Fits the winning-chance curve of Vượt Tường: how often the side with a given lead won machine games.
// Usage: node scripts/walls/curve.mjs [seconds]
import { replayWalls } from '../../src/lib/walls.ts'
import { think } from '../../src/lib/wallsSearch.ts'

const until = Date.now() + 1000 * Number(process.argv[2] ?? 50), seen = []
let games = 0
while (Date.now() < until) {
  const moves = [], evals = []
  for (let i = 0; i < 6; i++) { const all = replayWalls(moves).moves(), steps = all.filter((m) => m.length === 2), from = Math.random() < 0.5 ? steps : all; moves.push(from[Math.floor(Math.random() * from.length)]) }
  let pos = replayWalls(moves)
  while (!pos.isGameOver() && moves.length < 150) {
    // People slip: every fifth move is only a fair one.
    const t = think(moves, { depth: 3, nodes: 6000, top: 4 }), l = t.lines[0]
    if (l.cp !== null) evals.push(pos.turn() === 'w' ? l.cp : -l.cp)
    moves.push(Math.random() < 0.2 ? t.lines[Math.floor(Math.random() * t.lines.length)].pv[0] : t.best)
    pos = replayWalls(moves)
  }
  const r = pos.outcome()?.result
  if (r === '1-0' || r === '0-1') { games++; for (const e of evals) seen.push([Math.max(-1000, Math.min(1000, e)), r === '1-0' ? 1 : 0]) }
}
let k = 0.004
for (let i = 0; i < 60; i++) { let g = 0, h = 0; for (const [e, y] of seen) { const p = 1 / (1 + Math.exp(-k * e)); g += (y - p) * e; h += p * (1 - p) * e * e } k += g / h }
console.log(`${games} games, ${seen.length} positions, slope ${k.toFixed(5)}`)
for (let a = -500; a < 500; a += 100) { const s = seen.filter(([e]) => e >= a && e < a + 100); if (s.length) console.log(`${a}..${a + 100}: won ${(100 * s.reduce((x, [, y]) => x + y, 0) / s.length).toFixed(0)}%, curve ${(100 * s.reduce((x, [e]) => x + 1 / (1 + Math.exp(-k * e)), 0) / s.length).toFixed(0)}% (${s.length})`) }
