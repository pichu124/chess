import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error plain script without types
import { Solver } from '../scripts/walls/solve.mjs'
import { analyseGame } from '../src/lib/analysis'
import { type PuzzleIndex, type PuzzleRow, PuzzleSession, decodePuzzle } from '../src/lib/puzzles'
import { wallsRules } from '../src/lib/rules'
import { WALLS, readWalls } from '../src/lib/sport'
import { WALLS_THEMES } from '../src/lib/text'
import { replayWalls } from '../src/lib/walls'
import { type ThinkPort, WallsEngine } from '../src/lib/wallsEngine'
import { think } from '../src/lib/wallsSearch'

const read = <T,>(n: string) => JSON.parse(readFileSync(`public/puzzles-walls/${n}.json`, 'utf8')) as T
const index = read<PuzzleIndex>('index')
const all = Object.keys(index.buckets).flatMap((b) => read<PuzzleRow[]>(b).map((r) => decodePuzzle(r, index.themes)))
const daily = read<PuzzleRow[]>('daily').map((r) => decodePuzzle(r, index.themes))
const side = (c: string) => (c === 'w' ? 0 : 1)

describe('Vượt Tường puzzle library', () => {
  it('matches its index, has no gaps between ratings and a daily puzzle for a whole year', () => {
    expect(all).toHaveLength(index.total)
    expect(daily).toHaveLength(index.daily)
    expect(daily.length).toBeGreaterThanOrEqual(365)
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length)
    for (let r = 600; r <= 2100; r += 100) expect(index.buckets[r], `band ${r}`).toBeGreaterThanOrEqual(10)
  })
  it('has enough for every theme on the menu', () => {
    expect(index.themes).toEqual(WALLS_THEMES.map((t) => t.id))
    for (const t of WALLS_THEMES) expect(all.filter((p) => p.themes.includes(t.id)).length, t.name).toBeGreaterThanOrEqual(20)
  })
  it('is won by the solver in every puzzle, with the ending shown', () => {
    for (const p of all) {
      const s = new PuzzleSession(p, wallsRules)
      s.start()
      expect(s.position().turn(), p.id).toBe(s.side)
      let r = s.tryMove(s.expected!)
      while (r === 'continue') { s.reply(); r = s.tryMove(s.expected!) }
      expect(r, p.id).toBe('solved')
      expect(wallsRules.outcomeOf(s.position(99)), p.id).toEqual({ result: s.side === 'w' ? '1-0' : '0-1', reason: 'goal' })
    }
  }, 30_000)
  it('has exactly one winning move, proven again for a sample', () => {
    for (const p of all.filter((_, i) => i % 60 === 0)) for (let i = 1; i < p.moves.length; i += 2) {
      const pos = replayWalls(p.moves.slice(0, i), p.fen), me = side(pos.turn())
      for (const m of pos.moves()) {
        const after = replayWalls([m], pos.fen()).fen()
        expect(new Solver(after).within(m === p.moves[i] ? me : 1 - me, 29, 60_000), `${p.id} ${m}`).toBeGreaterThan(0)
      }
    }
  }, 60_000)
})

describe('Vượt Tường proofs', () => {
  it('claims a win only when it is there, within the right number of plies', () => {
    expect(new Solver('c8 e5 5 5 w -').within(0)).toBe(1)
    // An open board and no walls: White has four steps to go and moves first, Black needs five.
    expect(new Solver('a5 i6 0 0 w -').within(0)).toBe(7)
    expect(new Solver('a5 i6 0 0 w -').within(1)).toBe(0)
    expect(new Solver('a5 i5 0 0 b -').within(1)).toBe(7)
  })
  it('leaves the position as it was when it runs out of budget', () => {
    const s = new Solver('e4 e6 2 2 w d3h')
    expect(s.within(0, 29, 300)).toBe(0)
    expect([...s.f.cell, ...s.f.left, s.f.side]).toEqual([31, 49, 2, 2, 0])
    expect(s.key()).toBe(new Solver('e4 e6 2 2 w d3h').key())
  })
})

describe('Vượt Tường analysis', () => {
  const quick = (): ThinkPort => {
    const port: ThinkPort = { onmessage: null, onerror: null, close() {}, post: (a) => { setTimeout(() => port.onmessage?.(think(a.moves, { ...a.limits, nodes: 3000 }, a.fen)), 0) } }
    return port
  }
  const MOVES = 'e2 e8 e3 e7 e4 e6 e6h b2v e5 d6 e6 d5'.split(' ')
  it('scores several moves, best first, like a full look does', () => {
    const full = think(MOVES.slice(0, 8), { depth: 2, nodes: 1e6, all: true }).lines, top = think(MOVES.slice(0, 8), { depth: 2, nodes: 1e6, top: 3 }).lines
    expect(top.map((l) => l.cp)).toEqual(full.slice(0, 3).map((l) => l.cp))
    expect(top.map((l) => l.multipv)).toEqual([1, 2, 3])
    expect(new Set(top.map((l) => l.pv[0])).size).toBe(3)
    // Also when the budget runs out half-way.
    for (let nodes = 500; nodes < 12_000; nodes += 500) {
      const lines = think(MOVES.slice(0, 8), { depth: 18, nodes, top: 3 }).lines.map((l) => l.cp ?? 1e4 * Math.sign(l.mate!))
      expect(lines, String(nodes)).toEqual([...lines].sort((a, b) => b - a))
    }
  })
  it('counts the steps to a certain win', () => {
    expect(think([], { depth: 6, nodes: 20_000 }, 'a6 i7 0 0 w -').lines[0]!.mate).toBe(3)
    expect(think([], { depth: 2, nodes: 20_000 }, 'a5 i9 0 0 w -').lines[0]!.mate).toBe(4)
    expect(think([], { depth: 2, nodes: 20_000 }, 'a2 i5 0 0 w -').lines[0]!.mate).toBe(-4)
  })
  it('looks at every wall before it calls a position lost', () => {
    const fen = 'c6 h3 1 1 b d1h,f1h,a2h,c2h,g2h,h3h,c4h,e4h,g4h,h4v,g5v,a6v,c6h,e6h,g6h,h7h,e8h'
    const [quick, deep] = [60_000, 150_000].map((nodes) => think([], { depth: 18, nodes, top: 3 }, fen).lines[0]!)
    expect(quick!.mate).toBeNull()
    expect(deep!.pv[0]).toBe('h1v')
    expect(deep!.mate).toBeGreaterThan(0)
  })
  it('judges a whole game and finds the wasted move', async () => {
    const lost = ['e2', 'e8', 'a1h', 'e7', 'e3', 'e6']
    const r = await analyseGame(lost, new WallsEngine(quick), { book: {}, rules: wallsRules })
    expect(r.moves).toHaveLength(6)
    expect(['inaccuracy', 'mistake', 'blunder']).toContain(r.moves[2]!.quality)
    expect(r.moves[0]!.quality).toBe('best')
    expect(r.accuracy.b!).toBeGreaterThan(r.accuracy.w!)
  })
  it('reads back what it writes, and refuses anything else', () => {
    const text = WALLS.study.write({ moves: MOVES, white: 'An', black: 'Máy (dễ)', result: '*', date: '' })
    expect(text).toContain('Ngang e6 Dọc b2')
    expect(readWalls(text)).toMatchObject({ moves: MOVES, white: 'An', black: 'Máy (dễ)' })
    expect(readWalls('e2 e8 e6h').moves).toEqual(['e2', 'e8', 'e6h'])
    expect(readWalls('1.e2 e8 2.ngang  d3').moves).toEqual(['e2', 'e8', 'd3h'])
    expect(readWalls('d5 f6 6 6 b c5h')).toMatchObject({ moves: [], me: 'b' })
    expect(readWalls(text.normalize('NFD'))).toMatchObject({ moves: MOVES, black: 'Máy (dễ)' })
    expect(readWalls(text.replace(/\s+/g, ' '))).toMatchObject({ moves: MOVES, white: 'An', black: 'Máy (dễ)' })
    expect(readWalls(text.replace(/^/gm, '  '))).toMatchObject({ moves: MOVES, white: 'An' })
    expect(readWalls('1. e2 e8 1-0')).toMatchObject({ moves: ['e2', 'e8'], result: '1-0' })
    for (const bad of ['', 'xin chào', '1. e4 e5', 'e2 e8 e9', 'd9 f6 6 6 w -']) expect(() => readWalls(bad), bad).toThrow()
  })
})
