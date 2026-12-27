import { describe, expect, it } from 'vitest'
import { Flip, PASS, replayFlip } from '../src/lib/flip'
import { flipSetup, playFlip, weigh } from '../src/lib/flipLevels'
import { settle, thinkFlip } from '../src/lib/flipSearch'
import { flipRules } from '../src/lib/rules'
import { FLIP, readFlip } from '../src/lib/sport'

const count = (moves: string[], depth: number): number => {
  const p = replayFlip(moves)
  return !depth || p.isGameOver() ? 1 : p.moves().reduce((n, m) => n + count([...moves, m], depth - 1), 0)
}
/** The best result by plain search, to hold the machine's against. */
function brute(b: Int8Array, side: 1 | -1): number {
  const at = (v: number) => (v === 1 ? 'x' : v ? 'o' : '1')
  const p = new Flip(`${Array.from({ length: 8 }, (_, y) => Array.from(b.subarray(y * 8, y * 8 + 8), at).join('')).join('/')} ${side === 1 ? 'w' : 'b'}`)
  if (p.isGameOver()) return Math.sign(p.count('w') - p.count('b')) * side + 0
  return Math.max(...p.moves().map((m) => { const z = replayFlip([m], p.fen()); return z.isGameOver() ? Math.sign(z.count('w') - z.count('b')) * side : -brute(z.b, -side as 1 | -1) })) + 0
}
function random(seed: number, holes: number) {
  const p = replayFlip([]), moves: string[] = []
  let s = seed
  while (!p.isGameOver() && 64 - p.count('w') - p.count('b') > holes) { const l = p.moves(); s = (s * 1103515245 + 12345) % 2147483648; const m = l[s % l.length]!; p.move(m); moves.push(m) }
  return { p, moves }
}

describe('Cờ lật rules', () => {
  it('has as many games as the known counts say', () => { expect([1, 2, 3, 4, 5, 6].map((d) => count([], d))).toEqual([4, 12, 56, 244, 1396, 8200]) })
  it('turns discs over in every direction, only between two of the same side', () => {
    expect(replayFlip(['c5'], '8/8/2x1x3/2oo4/3ox3/8/8/8 w').last()!.turned).toHaveLength(3)
    expect(() => replayFlip(['a1'])).toThrow(); expect(() => replayFlip(['d4'])).toThrow()
    // Reaching the edge without a disc of one's own turns nothing.
    expect(() => replayFlip(['c4'], '8/8/8/3ooooo/x7/8/8/8 w')).toThrow()
  })
  it('makes a side without a move pass, and only then', () => {
    const fen = '8/1x6/2xx3x/3xx2x/2ooooox/5x2/4o1x1/8 w', p = replayFlip(['b5'], fen)
    expect(p.moves()).toEqual([PASS]); p.move(PASS); expect(p.turn()).toBe('w'); expect(p.moves()).not.toContain(PASS)
    expect(p.history().at(-1)).toBe('mất lượt')
    expect(() => replayFlip([PASS])).toThrow()
  })
  it('ends when neither side can move and counts the discs', () => {
    for (let n = 1; n < 80; n++) {
      const { p } = random(n, 0), o = flipRules.outcomeOf(p)!, [w, b] = [p.count('w'), p.count('b')]
      expect(p.isGameOver()).toBe(true); expect(p.moves()).toEqual([])
      expect(o).toEqual({ result: w > b ? '1-0' : w < b ? '0-1' : '1/2-1/2', reason: 'counted' })
      expect(p.plies.length - p.plies.filter((x) => x.move === PASS).length).toBe(w + b - 4)
    }
  })
  it('writes positions and games so that they can be read again', () => {
    const { p, moves } = random(5, 0), out = FLIP.study.write({ moves, white: 'An', black: 'Bình', result: '1-0' } as Parameters<typeof FLIP.study.write>[0])
    expect(readFlip(out)).toMatchObject({ moves, white: 'An', black: 'Bình' }); expect(readFlip('1. d3 c3 2. c4 e3').moves).toEqual(['d3', 'c3', 'c4', 'e3'])
    const mid = random(5, 30).p.fen(); expect(readFlip(mid).fen).toBe(mid); expect(p.fen()).toBe(new Flip(p.fen()).fen())
    for (const f of ['', 'x', '8/8/8/8/8/8/8/8 w', '9/8/8/3ox3/3xo3/8/8/8 w', '8/8/8/3ox3/3xo3/8/8 w', '8/8/8/3ox3/3xo3/8/8/8 x']) expect(flipRules.isPlayableFen(f), f).toBe(false)
    expect(() => readFlip('1. e9 e5')).toThrow()
  })
})

describe('Cờ lật machine', () => {
  it('plays the end of a game out exactly', () => {
    let seen = 0
    for (let n = 1; n < 40; n++) {
      const { p, moves } = random(n * 7, 6)
      if (p.isGameOver()) continue
      const best = brute(p.b, p.sideNow()), { lines } = thinkFlip(moves, { depth: 2, nodes: 2000, solve: 8 })
      expect(settle(p.b, p.sideNow(), 1_000_000)).toBe(best); expect(Math.sign(lines[0]!.mate ?? 0)).toBe(best); seen++
    }
    expect(seen).toBeGreaterThan(20)
  })
  it('takes a corner that is on offer, and passes when it must', () => {
    expect(thinkFlip([], flipSetup(5), '1ox5/2xo4/2ooo3/2xxo3/3o4/8/8/8 w').best).toBe('a1')
    expect(playFlip(['b5'], flipSetup(1), '8/1x6/2xx3x/3xx2x/2ooooox/5x2/4o1x1/8 w')).toBe(PASS)
  })
  it('plays legal moves at every level, better ones more often', () => {
    const { p, moves } = random(11, 40)
    for (let l = 1; l <= 5; l++) expect(p.moves()).toContain(playFlip(moves, flipSetup(l)))
    const w = weigh(thinkFlip(moves, { ...flipSetup(1), top: 20 }).lines, 180); expect(w[0]).toBe(Math.max(...w)); expect(w.reduce((a, b) => a + b)).toBeCloseTo(1)
  })
})
