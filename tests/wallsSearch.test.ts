import { describe, expect, it } from 'vitest'
import { Walls, replayWalls } from '../src/lib/walls'
import { think } from '../src/lib/wallsSearch'

const quick = { nodes: 20_000, depth: 6 }

describe('Vượt Tường machine', () => {
  it('steps over the line when it can', () => {
    const t = think([], quick, 'c8 e5 5 5 w -')
    expect(t.best).toBe('c9')
    expect(t.lines[0]!.mate).toBe(1)
  })
  it('walls off a pawn about to win when it is behind in the race', () => {
    const t = think([], quick, 'e4 c2 5 0 w -')
    expect(t.best).toMatch(/h$/)
    expect(new Walls('e4 c2 5 0 w -').wallProblem(t.best)).toBeNull()
  })
  it('knows a race without walls', () => {
    expect(think([], quick, 'a3 i4 0 0 w -').lines[0]!.mate).toBeLessThan(0)
    expect(think([], quick, 'a6 i7 0 0 w -').lines[0]!.mate).toBeGreaterThan(0)
  })
  it('starts by heading for the goal', () => {
    expect(think([], quick).best).toBe('e2')
  })
  it('scores every sensible move when asked, best first', () => {
    const t = think(['e2', 'e8'], { nodes: 200_000, depth: 1, all: true })
    expect(t.lines.length).toBeGreaterThan(100)
    expect(t.lines[0]!.cp!).toBeGreaterThanOrEqual(t.lines.at(-1)!.cp!)
  })
  it('plays only legal moves to the end, and does not go in circles', () => {
    for (const opening of [[], ['d1', 'e8h'], ['e2', 'e8', 'e3', 'e7', 'e4', 'e6']]) {
      const moves: string[] = [...opening]
      let pos = replayWalls(moves)
      while (!pos.isGameOver()) { moves.push(think(moves, { nodes: 1500, depth: 4 }).best); pos = replayWalls(moves) }
      expect(pos.outcome()!.reason, moves.join(' ')).toBe('goal')
      expect(moves.length).toBeLessThan(150)
    }
  }, 30_000)
  it('leaves the position it was given untouched between moves', () => {
    const a = think(['e2', 'e8', 'd3h'], quick), b = think(['e2', 'e8', 'd3h'], quick)
    expect(b).toEqual(a)
  })
})
