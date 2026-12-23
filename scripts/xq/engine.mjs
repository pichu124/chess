// Runs a native Fairy-Stockfish for the offline xiangqi scripts. Build it with:
//   make build ARCH=x86-64-modern largeboards=yes nnue=no
// and pass its path in FAIRY.
import { spawn } from 'node:child_process'

/** The app writes ranks 0-9, the engine 1-10. */
export const toEngine = (m) => m.replace(/([a-i])(\d)/g, (_, f, r) => f + (Number(r) + 1))
export const fromEngine = (m) => m.replace(/([a-i])(\d+)/g, (_, f, r) => f + (Number(r) - 1))

export class Fairy {
  constructor(variant = 'xiangqi') {
    this.shift = variant === 'xiangqi'
    this.p = spawn(process.env.FAIRY ?? 'fairy-stockfish', [], { stdio: ['pipe', 'pipe', 'inherit'] })
    this.buf = ''
    this.p.stdout.on('data', (d) => { this.buf += d; const parts = this.buf.split('\n'); this.buf = parts.pop(); parts.forEach((l) => this.on?.(l.trim())) })
    this.send(`uci\nsetoption name Hash value 32\nsetoption name UCI_Variant value ${variant}`)
  }
  send(c) { this.p.stdin.write(c + '\n') }
  quit() { this.send('quit') }
  option(name, value) { this.send(`setoption name ${name} value ${value}`) }
  /** Lines of the final depth, plus the first move preferred at each depth. */
  search(fen, moves, go, multipv = 1) {
    const out = this.shift ? toEngine : (m) => m, back = this.shift ? fromEngine : (m) => m
    this.option('MultiPV', multipv)
    this.send(`position ${fen ? `fen ${fen}` : 'startpos'}${moves.length ? ` moves ${moves.map(out).join(' ')}` : ''}`)
    const lines = [], byDepth = []
    return new Promise((res) => {
      this.on = (l) => {
        const m = /^info depth (\d+) .*multipv (\d+) .*?score (cp|mate) (-?\d+)(?! (?:lower|upper)bound).* pv (.+)$/.exec(l)
        if (m && !l.includes('bound')) {
          const pv = m[5].split(' ').map(back)
          lines[m[2] - 1] = { depth: +m[1], cp: m[3] === 'cp' ? +m[4] : null, mate: m[3] === 'mate' ? +m[4] : null, pv }
          if (m[2] === '1') byDepth[+m[1]] = pv[0]
        }
        if (l.startsWith('bestmove')) { this.on = null; res({ best: back(l.split(' ')[1]), lines: lines.filter(Boolean), byDepth }) }
      }
      this.send(`go ${go}`)
    })
  }
}

/** The depth from which the engine settles on `best`: a stand-in for how hard the move is to see. */
export function settleDepth(byDepth, best) {
  let from = byDepth.length
  for (let d = byDepth.length - 1; d >= 1; d--) { if (byDepth[d] === undefined) continue; if (byDepth[d] !== best) break; from = d }
  return from
}
