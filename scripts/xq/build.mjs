// Writes public/puzzles-xq from solved puzzles: names their themes and estimates how hard they are.
// Usage: node scripts/xq/build.mjs solved.jsonl
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { XQ_VALUE, xiangqiRules } from '../../src/lib/rules.ts'
import { XQ_THEMES } from '../../src/lib/text.ts'
import { Xiangqi } from '../../src/lib/xiangqi.ts'
import { difficulty } from './difficulty.mjs'

const PER_BAND = 900
const DAILY = 730
const names = XQ_THEMES.map((t) => t.id)
const other = (c) => (c === 'w' ? 'b' : 'w')
const xy = (sq) => [sq.charCodeAt(0) - 97, Number(sq[1])]
const name = (x, y) => String.fromCharCode(97 + x) + y
const between = (a, b) => {
  const [ax, ay] = xy(a), [bx, by] = xy(b), dx = Math.sign(bx - ax), dy = Math.sign(by - ay)
  if ((ax !== bx && ay !== by) || a === b) return null
  const out = []
  for (let x = ax + dx, y = ay + dy; x !== bx || y !== by; x += dx, y += dy) out.push(name(x, y))
  return out
}
const kingOf = (pos, c) => pos.all().find((p) => p.type === 'k' && p.color === c).square
/** The same position with one piece taken off or moved, or null when that position is impossible. */
function changed(pos, from, to) {
  const board = Array.from({ length: 10 }, () => Array(9).fill('1'))
  for (const p of pos.all()) {
    const at = p.square === from ? to : p.square
    if (!at) continue
    const [x, y] = xy(at)
    board[9 - y][x] = p.color === 'w' ? p.type.toUpperCase() : p.type
  }
  try { return new Xiangqi(`${board.map((r) => r.join('')).join('/')} ${pos.turn()} - - 0 1`) } catch { return null }
}

function themesOf({ fen, moves, mate }) {
  const found = new Set()
  const pos = new Xiangqi(fen)
  const side = other(pos.turn())
  const steps = moves.length / 2
  const heavy = pos.all().filter((p) => 'rnc'.includes(p.type))
  pos.move(moves[0])
  for (let i = 1; i < moves.length; i += 2) {
    const m = pos.move(moves[i])
    const king = kingOf(pos, other(side))
    if (i === 1 && steps > 1 && !m.captured && !m.check) found.add('quietMove')
    if (m.check) {
      const checkers = pos.attackers(king, side)
      if (!checkers.includes(m.to) && checkers.some((c) => between(c, king)?.includes(m.from))) found.add('discoveredCheck')
    }
    const next = moves[i + 2]
    if (next && moves[i + 1].slice(2) === m.to && xiangqiRules.lastMove(pos).sacrifice) found.add('sacrifice')
    if (!mate && next && next.slice(0, 2) === m.to) {
      const hit = pos.all().filter((p) => p.color !== side && (p.type === 'k' || XQ_VALUE[p.type] >= 4) && pos.attackers(p.square, side).includes(m.to))
      if (hit.length >= 2 && hit.some((p) => p.square === next.slice(2) || p.type === 'k')) {
        const after = new Xiangqi(fen); moves.slice(0, i + 2).forEach((u) => after.move(u))
        if (after.get(next.slice(2)) && XQ_VALUE[after.get(next.slice(2)).type] >= 4) found.add('fork')
      }
    }
    if (moves[i + 1]) pos.move(moves[i + 1])
  }
  if (!mate) found.add('winPiece')
  else {
    if (steps <= 3) found.add(`mateIn${steps}`)
    const king = kingOf(pos, other(side)), own = kingOf(pos, side)
    for (const c of pos.attackers(king, side)) {
      if (pos.get(c).type !== 'c') continue
      const line = between(king, c)
      const at = line.findIndex((s) => pos.get(s))
      const screen = pos.get(line[at])
      if (screen.color !== side) continue
      if (screen.type === 'c') found.add('doubleCannon')
      if (screen.type === 'n' && at === 1) found.add('horseCannon')
    }
    const palace = ['d', 'e', 'f'].flatMap((f) => (side === 'w' ? [0, 1, 2] : [7, 8, 9]).map((r) => f + r))
    if (palace.some((s) => s[0] !== own[0] && !pos.get(s) && changed(pos, own, s)?.isCheckmate() === false)) found.add('openGeneral')
    const rooks = pos.all().filter((p) => p.type === 'r' && p.color === side)
    if (rooks.length === 2 && rooks.every((r) => changed(pos, r.square, null)?.isCheckmate() === false)) found.add('twoRooks')
  }
  if (heavy.length <= 3) {
    const kinds = new Set(heavy.map((p) => p.type))
    const kind = !heavy.length ? 'pawnEnding' : kinds.size > 1 ? null : { r: 'rookEnding', n: 'horseEnding', c: 'cannonEnding' }[[...kinds][0]]
    if (kind) found.add(kind)
  }
  return [...found]
}

const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822519); return (h ^ (h >>> 13)) >>> 0 }
const seen = new Set()
const all = []
for (const line of readFileSync(process.argv[2], 'utf8').trim().split('\n')) {
  const p = JSON.parse(line)
  const id = `x${hash(p.fen.split(' ').slice(0, 2).join(' ') + p.moves[0]).toString(36)}`
  // Games share openings and endings: keep one puzzle per position to solve.
  const pos = new Xiangqi(p.fen); const slip = pos.move(p.moves[0])
  const key = pos.fen().split(' ')[0]
  if (seen.has(key) || seen.has(id)) continue
  seen.add(key); seen.add(id)
  const first = pos.move(p.moves[1])
  all.push({ id, h: hash(id), fen: p.fen.split(' ').slice(0, 2).join(' ') + ' - - 0 1', moves: p.moves, themes: themesOf(p), rating: difficulty({ ...p, cap: !!first.captured, chk: first.check, retake: first.to === slip.to }) })
}

// The estimate clumps by puzzle length, so half of the final number comes from the puzzle's rank
// among all of them, spread like ratings of a population. The order never changes.
const probit = (q) => { const t = Math.sqrt(-2 * Math.log(Math.min(q, 1 - q))); const z = t - (2.30753 + 0.27061 * t) / (1 + 0.99229 * t + 0.04481 * t * t); return q < 0.5 ? -z : z }
all.sort((a, b) => a.rating - b.rating || a.h - b.h)
all.forEach((p, i) => { p.rating = Math.round(Math.min(2699, Math.max(500, (p.rating + 1450 + 480 * probit((i + 0.5) / all.length)) / 2))) })

const bands = new Map()
for (const p of all.sort((a, b) => a.h - b.h)) { const b = Math.floor(p.rating / 100) * 100; if (!bands.has(b)) bands.set(b, []); bands.get(b).push(p) }
const row = (p) => [p.id, p.fen, p.moves.join(' '), p.rating, p.themes.map((t) => names.indexOf(t))]
const out = new URL('../../public/puzzles-xq/', import.meta.url)
mkdirSync(out, { recursive: true })
const write = (n, data) => writeFileSync(new URL(`${n}.json`, out), JSON.stringify(data))
const buckets = {}, kept = []
for (const [band, list] of [...bands].sort((a, b) => a[0] - b[0])) {
  // Rare themes are kept whole; common ones are sampled.
  const rare = (p) => p.themes.some((t) => !['winPiece', 'mateIn1', 'quietMove'].includes(t))
  const pick = [...list.filter(rare), ...list.filter((p) => !rare(p))].slice(0, PER_BAND)
  write(band, pick.map(row)); buckets[band] = pick.length; kept.push(...pick)
}
const daily = kept.filter((p) => p.rating >= 1000 && p.rating < 1700 && p.moves.length >= 4).sort((a, b) => a.h - b.h).slice(0, DAILY)
write('daily', daily.map(row))
write('index', { themes: names, buckets, daily: daily.length, total: kept.length })
const count = {}
for (const p of kept) for (const t of p.themes) count[t] = (count[t] ?? 0) + 1
console.log(all.length, 'unique;', kept.length, 'kept;', daily.length, 'daily'); console.log(buckets); console.log(count)
