// Asks the engine about every lesson: no opening move of the learner may cost more than 0.5, no reply more than 0.9,
// and each endgame must end as promised when the engine plays both sides.
// Usage: npm run build && node scripts/lessons/check.mjs chess|xiangqi [id] [depth]
import { COURSES } from '../../src/lib/courses.ts'
import { chessRules, xiangqiRules } from '../../src/lib/rules.ts'
import { chessEngine, xiangqiEngine } from './ask.mjs'

const [game, only, depth = 16] = process.argv.slice(2), rules = game === 'chess' ? chessRules : xiangqiRules
const e = await (game === 'chess' ? chessEngine() : xiangqiEngine()), score = (l) => (l.mate !== null ? Math.sign(l.mate) * 10000 - l.mate : l.cp)
let bad = 0
for (const c of COURSES[game].filter((x) => !only || only === '-' || x.id === only || x.kind === only)) {
  if (c.kind === 'opening') {
    const moves = [], names = rules.replay(c.line.map(([m]) => m)).history(), notes = []
    for (const [i, [m]] of c.line.entries()) {
      const l = await e.ask('', moves, `depth ${depth}`, 1)
      moves.push(m)
      const after = await e.ask('', moves, `depth ${depth}`, 1), cost = score(l[0]) + score(after[0]), mine = (i % 2 === 0) === (c.side === 'w')
      if (cost > (mine ? 50 : 90)) { bad++; notes.push(`${names[i]} (${m}) costs ${cost}, better ${l[0].pv[0]}`) }
      if (i === c.line.length - 1) notes.push(`ends at ${-score(after[0])} for ${i % 2 ? 'b' : 'w'}`)
    }
    console.log(c.id, notes.join('; '))
  } else {
    const moves = [], scores = []
    let end = ''
    for (let i = 0; i < 160 && !end; i++) {
      const pos = rules.replay(moves, c.fen), over = rules.outcomeOf(pos)
      if (over) { end = `${over.result} ${over.reason}`; break }
      const l = await e.ask(c.fen, moves, `depth ${depth}`, 1)
      if (pos.turn() === c.side) scores.push(l[0].mate !== null ? `#${l[0].mate}` : l[0].cp)
      moves.push(l[0].pv[0])
      if (c.goal === 'queen' && moves.at(-1).length === 5 && pos.turn() === c.side) end = 'queen'
    }
    const good = c.goal === 'mate' ? end === '1-0 checkmate' || end === '1-0 stalemate' : c.goal === 'queen' ? end === 'queen' : !end.includes('checkmate')
    if (!good) bad++
    console.log(c.id, good ? 'ok' : 'FAILS', end, moves.length, scores.slice(0, 40).join(' '))
  }
}
console.log(bad ? `${bad} to fix` : 'all good')
await e.close(); process.exit(bad ? 1 : 0)
