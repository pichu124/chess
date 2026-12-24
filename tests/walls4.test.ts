import { describe, expect, it } from 'vitest'
import { Four, PASS, SEATS, type Seat, legalFour, replayFour } from '../src/lib/walls4'
import { codeIn, isFourId, rebase } from '../src/lib/online4'
import { cellAt } from '../src/lib/walls'

/** Sets pawns down by hand, for positions that take long to reach. */
const setup = (cells: string[], walls: string[] = [], left = [5, 5, 5, 5], turn = 0) => {
  const p = new Four(turn as Seat)
  p.yard.cell = cells.map(cellAt); p.yard.left = [...left]
  for (const w of walls) p.yard.grid.toggle(w.charCodeAt(0) - 97 + 8 * (Number(w[1]) - 1), w[2] === 'v')
  return p
}

describe('Vượt Tường for four', () => {
  it('starts in the middle of each side with five walls, and goes round clockwise', () => {
    const p = new Four()
    expect(SEATS.map((s) => p.cell(s))).toEqual(['e1', 'a5', 'e9', 'i5'])
    expect(SEATS.map((s) => [p.left(s), p.distance(s)])).toEqual([[5, 8], [5, 8], [5, 8], [5, 8]])
    expect(['e2', 'b5', 'e8', 'h5', 'e3'].map((m) => { const s = p.turn(); p.move(m); return s })).toEqual([0, 1, 2, 3, 0])
    expect(new Four(2).turn()).toBe(2)
  })
  it('lets each reach the far edge and wins at once', () => {
    for (const [seat, from, to] of [[0, 'd8', 'd9'], [1, 'h4', 'i4'], [2, 'd2', 'd1'], [3, 'b4', 'a4']] as const) {
      const cells = ['e2', 'b6', 'f8', 'h6']; cells[seat] = from
      const p = setup(cells, [], undefined, seat)
      expect(p.outcome()).toBeNull()
      p.move(to)
      expect(p.outcome()).toEqual({ winner: seat, reason: 'goal' })
      expect(p.moves()).toEqual([])
    }
  })
  it('counts a corner for both edges, and only for their owners', () => {
    const p = setup(['a8', 'c3', 'e9', 'i5']); p.move('a9')
    expect(p.outcome()).toEqual({ winner: 0, reason: 'goal' })
    const q = setup(['e1', 'c9', 'e8', 'b9'], [], undefined, 3); q.move('a9')
    expect(q.outcome()).toEqual({ winner: 3, reason: 'goal' })
    // Tím in the top row has not arrived.
    expect(setup(['e1', 'c9', 'e8', 'i5']).outcome()).toBeNull()
  })
  it('jumps one pawn, never two, and steps aside when the jump is blocked', () => {
    expect(setup(['e4', 'e5', 'a9', 'i9']).steps().sort()).toEqual(['d4', 'e3', 'e6', 'f4'])
    expect(setup(['e4', 'e5', 'e6', 'i9']).steps().sort()).toEqual(['d4', 'd5', 'e3', 'f4', 'f5'])
    expect(setup(['e4', 'e5', 'a9', 'i9'], ['e5h']).steps().sort()).toEqual(['d4', 'd5', 'e3', 'f4', 'f5'])
    // The side step is taken too.
    expect(setup(['e4', 'e5', 'e6', 'd5']).steps().sort()).toEqual(['d4', 'e3', 'f4', 'f5'])
  })
  it('refuses to seal off anyone still playing, but not someone who left', () => {
    const p = setup(['e1', 'a5', 'e9', 'i5'], ['h5h', 'h4h'])
    expect(p.distance(3)).toBe(8)
    expect(p.wallProblem('g4v')).toBe('sealed')
    expect(p.wallProblem('g5h')).toBe('blocked')
    expect(p.wallProblem('f4v')).toBeNull()
    expect(() => p.move('g4v')).toThrow()
    p.move('-3')
    expect(p.wallProblem('g4v')).toBeNull()
  })
  it('passes only when boxed in without a wall', () => {
    const walls = ['c4v', 'd4v', 'd3h']
    const p = setup(['d4', 'd5', 'g6', 'g3'], walls, [0, 5, 5, 5])
    expect(p.steps()).toEqual(['d6'])
    expect(() => p.move(PASS)).toThrow()
    const q = setup(['d4', 'd5', 'd6', 'g3'], walls, [0, 5, 5, 5])
    expect(q.moves()).toEqual([PASS]); expect(q.amble()).toBe(PASS)
    q.move(PASS)
    expect(q.turn()).toBe(1)
    q.yard.side = 0; q.yard.left[0] = 1
    expect(() => q.move(PASS)).toThrow()
  })
  it('goes on without those who leave, on their turn or not, until one is left', () => {
    const p = replayFour(['e2', '-1'])
    expect(p.turn()).toBe(2)
    p.move('e8'); p.move('-0')
    expect(p.turn()).toBe(3)
    expect(p.outcome()).toBeNull()
    expect(() => p.move('-0')).toThrow()
    p.move('-2')
    expect(p.outcome()).toEqual({ winner: 3, reason: 'last' })
    // Their cell is free again.
    const q = setup(['e4', 'e5', 'a9', 'i9']); q.move('-1')
    expect(q.steps()).toContain('e5'); expect(q.steps()).not.toContain('e6')
  })
  it('is a draw when a position comes back a third time', () => {
    const round = ['e2', 'b5', 'e8', 'h5', 'e1', 'a5', 'e9', 'i5']
    expect(replayFour(round).outcome()).toBeNull()
    expect(replayFour([...round, ...round]).outcome()).toEqual({ winner: null, reason: 'threefold' })
  })
  it('walks the shortest way for someone out of time', () => {
    expect(new Four(1).amble()).toBe('b5')
    // Straight on is closed; going round by f is shorter than by b.
    expect(setup(['f4', 'a5', 'e9', 'i5'], ['e4h', 'c4h']).amble()).toBe('g4')
  })
  it('checks moves from others and says them in words', () => {
    expect(legalFour(['e2', 'b5', 'e2', 'h5'], 0)).toEqual(['e2', 'b5'])
    expect(replayFour(['d3h', 'b5', '-2', 'h5']).history()).toEqual([{ seat: 0, name: 'Ngang d3' }, { seat: 1, name: 'b5' }, { seat: 2, name: 'rời ván' }, { seat: 3, name: 'h5' }])
  })
  it('plays whole random games by its own rules', () => {
    let seed = 7
    const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647)
    for (let g = 0; g < 25; g++) {
      const p = new Four((g % 4) as Seat), log: string[] = []
      while (!p.isGameOver() && log.length < 300) {
        const steps = p.steps(), all = rnd() < 0.3 || !steps.length ? p.moves() : steps
        const m = rnd() < 0.6 ? p.amble() : all[Math.floor(rnd() * all.length)]!
        p.move(m); log.push(m)
        expect(p.yard.sealed()).toBe(false)
        const at = SEATS.filter((s) => !p.gone(s)).map((s) => p.cell(s))
        expect(new Set(at).size).toBe(at.length)
      }
      expect(legalFour(log, (g % 4) as Seat)).toEqual(log)
    }
  })
})

describe('rooms for four, in the browser', () => {
  it('keeps our move when someone else leaves, and drops it when the turn is gone', () => {
    const mine = { ply: 1, move: 'b5' }
    expect(rebase(mine, ['e2'], 0, 1)).toBe(mine)
    expect(rebase(mine, [], 0, 1)).toBe(mine)
    expect(rebase(mine, ['e2', '-3'], 0, 1)).toEqual({ ply: 2, move: 'b5' })
    expect(rebase(mine, ['e2', '-1'], 0, 1)).toBeNull()
    expect(rebase(mine, ['e2', 'a4'], 0, 1)).toBeNull()
    // Sent when it was already somebody else's turn, or never legal.
    expect(rebase({ ply: 2, move: 'c5' }, ['e2', 'b5'], 0, 1)).toBeNull()
    expect(rebase({ ply: 1, move: 'd5' }, ['e2'], 0, 1)).toBeNull()
  })
  it('finds the code in a link or in what someone typed', () => {
    expect(codeIn('https://x.io/chess/#/vuot-tuong/phong/4abcdefgh')).toBe('4abcdefgh')
    expect(codeIn(' 4ABCDEFGH ')).toBe('4abcdefgh'); expect(codeIn('#/co-tuong/phong/abcdefgh/')).toBe('abcdefgh')
    expect(codeIn('xabcdefgh')).toBeNull(); expect(codeIn('abc')).toBeNull()
    expect([isFourId('4abcdefgh'), isFourId('4abcdefg')]).toEqual([true, false])
  })
})
