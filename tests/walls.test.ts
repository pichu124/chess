import { describe, expect, it } from 'vitest'
import { FAR, WALLS_START, Walls, replayWalls } from '../src/lib/walls'

const at = (fen: string) => new Walls(fen)
const sorted = (a: string[]) => [...a].sort()

/** The rules again, written the slow and obvious way, to compare against. */
function naiveMoves(pos: Walls): string[] {
  const walls = pos.walls()
  const xy = (s: string) => [s.charCodeAt(0) - 97, Number(s[1]) - 1] as const
  const shut = new Set<string>()
  const close = (list: string[]) => {
    shut.clear()
    for (const w of list) {
      const [x, y] = xy(w)
      const pairs = w[2] === 'h' ? [[x, y, x, y + 1], [x + 1, y, x + 1, y + 1]] : [[x, y, x + 1, y], [x, y + 1, x + 1, y + 1]]
      for (const [a, b, c, d] of pairs) { shut.add(`${a},${b},${c},${d}`); shut.add(`${c},${d},${a},${b}`) }
    }
  }
  const open = (a: number, b: number, c: number, d: number) => c >= 0 && c < 9 && d >= 0 && d < 9 && !shut.has(`${a},${b},${c},${d}`)
  const ways = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const
  const reaches = (from: string, row: number) => {
    const seen = new Set([from]), todo = [from]
    for (let s = todo.pop(); s; s = todo.pop()) {
      const [x, y] = xy(s)
      if (y === row) return true
      for (const [dx, dy] of ways) { const n = String.fromCharCode(97 + x + dx) + (y + dy + 1); if (open(x, y, x + dx, y + dy) && !seen.has(n)) { seen.add(n); todo.push(n) } }
    }
    return false
  }
  close(walls)
  const me = pos.turn(), [x, y] = xy(pos.cell(me)), [ox, oy] = xy(pos.cell(me === 'w' ? 'b' : 'w'))
  const out = new Set<string>()
  const add = (a: number, b: number) => out.add(String.fromCharCode(97 + a) + (b + 1))
  for (const [dx, dy] of ways) {
    if (!open(x, y, x + dx, y + dy)) continue
    if (x + dx !== ox || y + dy !== oy) { add(x + dx, y + dy); continue }
    if (open(ox, oy, ox + dx, oy + dy)) { add(ox + dx, oy + dy); continue }
    for (const [ex, ey] of ways) if ((ex !== dx || ey !== dy) && (ex !== -dx || ey !== -dy) && open(ox, oy, ox + ex, oy + ey)) add(ox + ex, oy + ey)
  }
  if (pos.left(me)) for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) for (const k of ['h', 'v']) {
    const name = String.fromCharCode(97 + a) + (b + 1) + k
    const side = (d: number) => (k === 'h' ? String.fromCharCode(97 + a + d) + (b + 1) : String.fromCharCode(97 + a) + (b + 1 + d)) + k
    if (walls.some((w) => w.slice(0, 2) === name.slice(0, 2)) || walls.includes(side(1)) || walls.includes(side(-1))) continue
    close([...walls, name])
    if (reaches(pos.cell('w'), 8) && reaches(pos.cell('b'), 0)) out.add(name)
  }
  return [...out]
}

describe('Vượt Tường rules', () => {
  it('starts with three steps and 128 walls, Xanh first', () => {
    const p = new Walls()
    expect(p.fen()).toBe(WALLS_START)
    expect(p.turn()).toBe('w')
    expect(sorted(p.steps())).toEqual(['d1', 'e2', 'f1'])
    expect(p.moves()).toHaveLength(131)
    expect([p.distance('w'), p.distance('b')]).toEqual([8, 8])
  })
  it('refuses walls that overlap or cross, allows walls that only touch', () => {
    const p = replayWalls(['d4h'])
    for (const w of ['d4h', 'd4v', 'c4h', 'e4h']) expect(p.wallProblem(w), w).toBe('blocked')
    for (const w of ['b4h', 'f4h', 'd5v', 'd3v', 'c4v', 'd5h']) expect(p.wallProblem(w), w).toBeNull()
  })
  it('a wall stops steps across it', () => {
    expect(sorted(at('e4 e9 9 10 w e4h').steps())).toEqual(['d4', 'e3', 'f4'])
    expect(sorted(at('e4 e9 9 10 w e4v,d3v').steps())).toEqual(['e3', 'e5'])
  })
  it('jumps straight over the other pawn', () => {
    expect(sorted(at('e4 e5 10 10 w -').steps())).toEqual(['d4', 'e3', 'e6', 'f4'])
  })
  it('steps diagonally only when a wall or the edge is behind the other pawn', () => {
    expect(sorted(at('e4 e5 9 10 w e5h').steps())).toEqual(['d4', 'd5', 'e3', 'f4', 'f5'])
    expect(sorted(at('e4 e5 9 9 w e5h,d5v').steps())).toEqual(['d4', 'e3', 'f4', 'f5'])
    expect(sorted(at('h4 i4 10 10 w -').steps())).toEqual(['g4', 'h3', 'h5', 'i3', 'i5'])
  })
  it('a wall between the pawns prevents the jump', () => {
    expect(sorted(at('e4 e5 9 10 w e4h').steps())).toEqual(['d4', 'e3', 'f4'])
  })
  it('never lets a wall seal a pawn off, with walls or with the edge', () => {
    const row = at('e1 e9 6 6 w a4h,c4h,e4h')
    expect(row.wallProblem('g4h')).toBeNull()
    row.move('g4h')
    expect(row.wallProblem('h4v')).toBeNull()
    const nearly = at('e1 e9 5 6 b a4h,c4h,e4h,g4h,h5v')
    expect(nearly.wallProblem('h3v')).toBeNull()
    expect(at('e1 e9 5 5 w a4h,c4h,e4h,g4h,h5v').wallProblem('h5h')).toBe('blocked')
    expect(at('a1 e9 9 9 w a1v').wallProblem('a2h')).toBe('sealed')
    expect(() => at('a1 e9 9 9 w a1v').move('a2h')).toThrow()
  })
  it('runs out of walls', () => {
    const p = at('e1 e9 0 10 w -')
    expect(p.wallProblem('a1h')).toBe('none-left')
    expect(p.moves()).toHaveLength(3)
  })
  it('ends at the far row, for either side, and by a jump', () => {
    const p = at('a8 e5 10 10 w -')
    p.move('a9')
    expect(p.outcome()).toEqual({ result: '1-0', reason: 'goal' })
    expect(p.moves()).toEqual([])
    expect(() => p.move('e4')).toThrow()
    const q = at('e2 e3 10 10 b -')
    q.move('e1')
    expect(q.outcome()).toEqual({ result: '0-1', reason: 'goal' })
  })
  it('is a draw when a position comes back a third time', () => {
    const dance = ['d1', 'd9', 'e1', 'e9']
    expect(replayWalls([...dance, ...dance.slice(0, 3)]).outcome()).toBeNull()
    expect(replayWalls([...dance, ...dance]).outcome()).toEqual({ result: '1/2-1/2', reason: 'threefold' })
  })
  it('reads back its own positions and refuses broken ones', () => {
    const p = replayWalls(['e2', 'e8', 'd3h', 'e5v'])
    expect(new Walls(p.fen()).fen()).toBe(p.fen())
    for (const bad of ['', 'e1 e1 10 10 w -', 'e1 e9 10 10 w d4h,e4h', 'j1 e9 10 10 w -', 'e1 e9 10 10 x -', 'a1 e9 8 10 w a1v,a2h']) expect(() => new Walls(bad), bad).toThrow()
  })
  it('agrees with a plain reading of the rules in random games', () => {
    let seed = 5
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
    let sealed = 0
    for (let g = 0; g < 12; g++) {
      const p = new Walls()
      for (let n = 0; n < 70 && !p.isGameOver(); n++) {
        const legal = p.moves()
        expect(sorted(legal), p.fen()).toEqual(sorted(naiveMoves(p)))
        for (const c of ['w', 'b'] as const) expect(p.distance(c)).toBeLessThan(FAR)
        if (p.left(p.turn())) for (const f of 'abcdefgh') for (let r = 1; r < 9; r++) if (p.wallProblem(`${f}${r}h`) === 'sealed') sealed++
        const walls = legal.filter((m) => m.length === 3), steps = legal.filter((m) => m.length === 2)
        const from = walls.length && random() < 0.6 ? walls : steps
        p.move(from[Math.floor(random() * from.length)]!)
      }
    }
    expect(sealed).toBeGreaterThan(0)
  }, 20_000)
})
