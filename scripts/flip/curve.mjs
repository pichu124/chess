// Fits the winning-chance curve of Cờ lật: how often the side with a given lead won machine games.
// Usage: node scripts/flip/curve.mjs [seconds]
import { replayFlip } from '../../src/lib/flip.ts'
import { SCALE, thinkFlip } from '../../src/lib/flipSearch.ts'

const until = Date.now() + 1000 * Number(process.argv[2] ?? 45), seen = []
let games = 0
while (Date.now() < until) {
  const moves = [], evals = [], pos = replayFlip([])
  while (!pos.isGameOver()) {
    const all = pos.moves(), t = thinkFlip(moves, { depth: 4, nodes: 12_000, solve: 8, top: 4 }), l = t.lines[0]
    if (moves.length > 1 && l.cp !== null) evals.push(pos.turn() === 'w' ? l.cp : -l.cp)
    // People slip: every fourth move is only a fair one.
    const m = moves.length < 2 ? all[Math.floor(Math.random() * all.length)] : Math.random() < 0.25 ? t.lines[Math.floor(Math.random() * t.lines.length)].pv[0] : t.best
    moves.push(m); pos.move(m)
  }
  const { result } = pos.outcome()
  if (result !== '1/2-1/2') { games++; for (const e of evals) seen.push([Math.max(-1000, Math.min(1000, e / SCALE)), result === '1-0' ? 1 : 0]) }
}
let k = 0.004
for (let i = 0; i < 60; i++) { let g = 0, h = 0; for (const [e, y] of seen) { const p = 1 / (1 + Math.exp(-k * e)); g += (y - p) * e; h += p * (1 - p) * e * e } k += g / h }
console.log(`${games} games, ${seen.length} positions, one point ${k.toFixed(4)}; SCALE should be ${(k / 0.00368208).toFixed(1)}`)
for (let a = -300; a < 300; a += 60) { const s = seen.filter(([e]) => e >= a && e < a + 60); if (s.length) console.log(`${a}..${a + 60}: won ${(100 * s.reduce((x, [, y]) => x + y, 0) / s.length).toFixed(0)}%, curve ${(100 * s.reduce((x, [e]) => x + 1 / (1 + Math.exp(-k * e)), 0) / s.length).toFixed(0)}% (${s.length})`) }
