import { describe, expect, it } from 'vitest'
import { Caro, FIVE, FOUR, OPEN3, OPEN4, SHUT3, WINFOUR, WIN, cellAt, replayCaro } from '../src/lib/caro'
import { thinkCaro } from '../src/lib/caroSearch'
import { CARO_LEVELS, playCaro, setupOf } from '../src/lib/caroLevels'
import { caroRules } from '../src/lib/rules'

/** X plays the row `x`, O the row `o`, taking turns. */
const play = (x: string, o: string) => { const a = x.split(' '), b = o.split(' '); return replayCaro(a.flatMap((m, i) => (b[i] ? [m, b[i]!] : [m]))) }

describe('caro rules', () => {
  it('wins with five, in every direction', () => {
    for (const row of ['c3 d3 e3 f3 g3', 'c3 c4 c5 c6 c7', 'c3 d4 e5 f6 g7', 'c9 d8 e7 f6 g5']) {
      const p = play(row, 'k1 m3 k5 m7')
      expect(p.outcome()).toEqual({ result: '1-0', reason: 'five' })
      expect(p.row().sort()).toEqual(row.split(' ').sort())
      expect(p.moves()).toEqual([])
      expect(() => p.move('a1')).toThrow()
    }
  })
  it('does not count five blocked at both ends, but one end or the edge is fine', () => {
    expect(play('c3 d3 e3 f3 g3', 'b3 h3 k5 m7').outcome()).toBeNull()
    expect(play('c3 d3 e3 f3 g3', 'b3 h5 k5 m7').outcome()?.result).toBe('1-0')
    expect(play('a3 b3 c3 d3 e3', 'f3 h5 k5 m7').outcome()?.result).toBe('1-0')
    expect(play('o11 o12 o13 o14 o15', 'o10 h5 k5 m7').outcome()?.result).toBe('1-0')
  })
  it('counts six in a row even when both ends are blocked', () => {
    expect(play('c3 d3 e3 g3 h3 f3', 'b3 i3 k5 m7 k9').outcome()?.result).toBe('1-0')
  })
  it('refuses taken cells and nonsense', () => {
    const p = replayCaro(['h8'])
    for (const m of ['h8', 'p1', 'a16', 'a0', '', 'h8h9']) expect(() => p.move(m)).toThrow()
  })
  it('writes and reads positions', () => {
    const p = replayCaro(['h8', 'i9', 'g7']), q = new Caro(p.fen())
    expect(q.fen()).toBe(p.fen())
    expect(q.turn()).toBe('b')
    for (const bad of ['', 'h8 h8 w', 'z1 - w', 'h8 -', 'c3,d3,e3,f3,g3 - b']) expect(caroRules.isPlayableFen(bad)).toBe(false)
    expect(caroRules.isPlayableFen('- - w')).toBe(true)
  })
  it('is a draw when the paper is full', () => {
    // Pairs in a pattern that never makes five.
    const x: string[] = [], o: string[] = []
    for (let r = 0; r < 15; r++) for (let c = 0; c < 15; c++) ((Math.floor(c / 2) + r) % 2 ? o : x).push(String.fromCharCode(97 + c) + (r + 1))
    const last = x.pop()!
    const p = new Caro(`${x.join(',')} ${o.join(',')} w`)
    expect(p.outcome()).toBeNull()
    p.move(last)
    expect(p.outcome()).toEqual({ result: '1/2-1/2', reason: 'full' })
  })
})

describe('what a move makes', () => {
  const line = (fen: string, m: string) => new Caro(fen).grid.line(0, cellAt(m), 0)
  it('tells fours and threes apart', () => {
    expect(line('d5,e5,f5,g5 - w', 'h5')).toBe(FIVE)
    expect(line('e5,f5,g5 - w', 'h5')).toBe(OPEN4)
    expect(line('e5,f5,g5 d5 w', 'h5')).toBe(FOUR)
    expect(line('f5,g5 - w', 'h5')).toBe(OPEN3)
    expect(line('f5,g5 e5 w', 'h5')).toBe(SHUT3)
    // Two fives waiting in one line.
    expect(line('c5,e5,g5,i5 - w', 'f5')).toBe(OPEN4)
    expect(line('c5,e5,f5,i5 - w', 'g5')).toBe(OPEN4)
    expect(line('c5,e5,f5 h5 w', 'g5')).toBe(FOUR)
  })
  it('knows that a blocked far end spoils a five', () => {
    // O at both ends of the only room for five.
    expect(line('e5,f5,g5 c5,i5 w', 'h5')).toBeLessThan(FOUR)
    // Looks open, yet O on d5 leaves only a five shut in by d5 and j5.
    expect(line('e5,f5,g5 b5,j5 w', 'h5')).toBe(FOUR)
    expect(line('e5,f5,g5 b5,k5 w', 'h5')).toBe(OPEN4)
    const p = new Caro('e5,f5,g5,h5 d5 b')
    // Next to the row, or one further to block the far end.
    expect(p.grid.parries().map((c) => c).sort()).toEqual([cellAt('i5'), cellAt('j5')].sort())
  })
  it('finds every parry, and only those', () => {
    // Against trying each cell on the board, over random games.
    let seed = 7
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    let checked = 0
    for (let game = 0; game < 120; game++) {
      const p = new Caro(), g = p.grid
      while (!p.isGameOver() && p.moves().length > 150) {
        const near = p.moves().filter((m) => { const c = cellAt(m); return g.worth[0][c]! + g.worth[1][c]! > 25 && g.kind[g.side as 0 | 1][c]! < WIN })
        const list = near.length ? near : p.moves()
        p.move(list[rnd(list.length)]!)
        if (p.isGameOver() || !g.count[(1 - g.side) as 0 | 1][WIN]) continue
        const slow = p.moves().map(cellAt).filter((c) => { g.put(c); const ok = !g.count[g.side as 0 | 1][WIN]; g.take(c); return ok })
        expect(g.parries().sort()).toEqual(slow.sort())
        checked++
      }
    }
    expect(checked).toBeGreaterThan(20)
  }, 30_000)
  it('sees two fours crossing', () => {
    const p = new Caro('d8,e8,f8,h9,h10,h11 c8,h12 w')
    expect(p.grid.kind[0][cellAt('h8')]).toBe(WINFOUR)
  })
  it('keeps its books the same when moves are taken back', () => {
    const p = replayCaro('h8 i9 h9 h10 g8 i8 g7 f6 i7 j6'.split(' ')), g = p.grid
    const snap = () => JSON.stringify([[...g.count[0]], [...g.count[1]], g.total, [...g.kind[0]], [...g.kind[1]], [...g.worth[0]]])
    const before = snap(), cells = p.moves().slice(0, 60).map(cellAt)
    for (const c of cells) g.put(c)
    for (const c of cells.reverse()) g.take(c)
    expect(snap()).toBe(before)
    expect(new Caro(p.fen()).grid.total).toEqual(g.total)
    expect(g.count[0][WIN]).toBe(0)
  })
})

describe('the caro machine', () => {
  const lim = { nodes: 4000, depth: 8 }
  it('finishes, stops a five, and always has an answer', () => {
    expect(['c5', 'h5']).toContain(thinkCaro([], lim, 'd5,e5,f5,g5 k9,k10,a1,a2 w').best)
    expect(['h5', 'i5']).toContain(thinkCaro([], lim, 'd5,e5,f5,g5 c5,k10,a1 b').best)
    for (const nodes of [1, 2, 10, 60]) expect(new Caro('d5,e5,f5 k9,k10 b').moves()).toContain(thinkCaro([], { nodes, depth: 9 }, 'd5,e5,f5 k9,k10 b').best)
    expect(thinkCaro([], lim).best).toBe('h8')
  })
  it('still moves when no cell leads anywhere, and calls that even, not lost', () => {
    const x: string[] = [], o: string[] = []
    for (let r = 0; r < 15; r++) for (let c = 0; c < 15; c++) ((Math.floor(c / 2) + r) % 2 ? o : x).push(String.fromCharCode(97 + c) + (r + 1))
    const free = [x.pop()!, o.pop()!, x.pop()!], fen = `${x.join(',')} ${o.join(',')} w`
    for (const { value } of CARO_LEVELS) expect(free).toContain(playCaro([], setupOf(value), fen))
    expect(thinkCaro([], lim, fen).lines[0]!.mate).toBeNull()
  })
  it('sees a win by a run of fours and says how long it takes', () => {
    const l = thinkCaro([], lim, 'e5,f5,g5,h6,h7,h8 d5,a1,a9,k1,m3,o9 w').lines[0]!
    expect(l.mate).toBe(2)
    const p = new Caro('e5,f5,g5,h6,h7,h8 d5,a1,a9,k1,m3,o9 w')
    for (const m of l.pv.slice(0, 1)) p.move(m)
    expect(p.grid.count[0][WIN]).toBeGreaterThan(1)
  })
  it('never lets the beginner level miss a five', () => {
    for (const { value } of CARO_LEVELS) for (let i = 0; i < (value < 4 ? 8 : 1); i++) {
      expect(['c5', 'h5']).toContain(playCaro([], setupOf(value), 'd5,e5,f5,g5 k9,k10,a1,a2 w'))
      expect(['h5', 'i5']).toContain(playCaro([], setupOf(value), 'd5,e5,f5,g5 c5,k10,a1 b'))
    }
  })
})
