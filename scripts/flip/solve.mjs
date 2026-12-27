// Proves results in Cờ lật by playing every line to the end of the game.
import { PASS, replayFlip } from '../../src/lib/flip.ts'
import { settle } from '../../src/lib/flipSearch.ts'

/** The one winning move here, when after every other move the rival does not lose; otherwise null. */
export function onlyWin(fen, budget = 400_000) {
  const pos = replayFlip([], fen), win = []
  if (pos.isGameOver() || pos.mustPass()) return null
  for (const m of pos.moves()) {
    const z = replayFlip([m], fen), v = z.isGameOver() ? { '1-0': 1, '0-1': -1, '1/2-1/2': 0 }[z.outcome().result] * z.sideNow() : settle(z.b, z.sideNow(), budget)
    if (v === null) return null
    if (v < 0 && win.push(m) > 1) return null
  }
  return win[0] ?? null
}
export { PASS }
