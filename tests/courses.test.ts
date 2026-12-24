import { describe, expect, it } from 'vitest'
import { met, reached, weigh } from '../src/lib/course'
import { COURSES, type EndgameCourse } from '../src/lib/courses'
import { chessRules, xiangqiRules } from '../src/lib/rules'
import { createStore } from '../src/lib/store'

const ALL = [...COURSES.chess!.map((c) => ({ c, rules: chessRules })), ...COURSES.xiangqi!.map((c) => ({ c, rules: xiangqiRules }))]

describe('lessons', () => {
  it('have their own names', () => {
    for (const list of [COURSES.chess!, COURSES.xiangqi!]) expect(new Set(list.map((c) => c.id)).size).toBe(list.length)
  })
  it.each(ALL)('$c.id can be played', ({ c, rules }) => {
    if (c.kind === 'opening') {
      expect(rules.replay(c.line.map(([m]) => m)).history()).toHaveLength(c.line.length)
      // Each move of the learner is explained, and the line ends with one.
      c.line.forEach(([, note], i) => expect(!!note, `move ${i + 1}`).toBe((i % 2 === 0) === (c.side === 'w')))
      expect((c.line.length % 2 === 1) === (c.side === 'w')).toBe(true)
    } else {
      expect(rules.isPlayableFen(c.fen)).toBe(true)
      expect(rules.replay([], c.fen).turn()).toBe(c.side)
      expect(c.tips.length).toBeGreaterThan(1)
    }
  })
})

describe('judging a move in an endgame lesson', () => {
  const of = (goal: EndgameCourse['goal'], side: 'w' | 'b' = 'w') => ({ goal, side }) as EndgameCourse
  /** An engine that gives the score for the side to move: after the learner's move, looked at quickly and deeply, and before it. */
  const engine = (quick: number, deep: number, before: number) => {
    const asked: string[] = []
    return { asked, look: async (moves: string[], depth: number) => { asked.push(`${moves.length}@${depth}`); const cp = moves.length === 1 ? before : depth < 20 ? -quick : -deep; return { best: 'x', lines: [{ depth, multipv: 1, cp, mate: null, pv: ['x'] }] } } }
  }
  const judge = async (goal: EndgameCourse['goal'], ...scores: [number, number, number]) => (await weigh(of(goal), ['a', 'b'], engine(...scores).look)).verdict
  it('asks once when all is well, and looks deeper before refusing', async () => {
    const e = engine(500, 500, 500)
    expect(await weigh(of('mate'), ['a', 'b'], e.look)).toEqual({ verdict: 'fine', reply: 'x' })
    expect(e.asked).toEqual(['2@14'])
    // The quick look thinks little of it, the deep one sees the win.
    expect(await judge('mate', 60, 900, 900)).toBe('fine')
    expect(await judge('mate', 0, 0, 500)).toBe('slip')
  })
  it('never refuses every move: with nothing left to lose the lesson goes on', async () => {
    expect(await judge('mate', 60, 60, 70)).toBe('gone')
    expect(await judge(9, -400, -400, -380)).toBe('gone')
  })
  it('sees a hold spoilt that the quick look only doubts', async () => {
    expect(await judge(9, -88, -280, -20)).toBe('slip')
    expect(await judge(9, -88, -100, -20)).toBe('fine')
  })
  it('knows when the goal is met', () => {
    expect([met(of('queen'), 3, true), met(of('queen'), 3, false), met(of('mate'), 99, true), met(of(5), 4, false), met(of(5), 5, false)]).toEqual([true, false, false, false, true])
    const draw = { result: '1/2-1/2', reason: 'stalemate' } as const
    expect([reached(of('mate'), draw), reached(of(5, 'b'), draw)]).toEqual([false, true])
    expect([reached(of('mate'), { result: '1-0', reason: 'stalemate' }), reached(of(5, 'b'), { result: '1-0', reason: 'checkmate' })]).toEqual([true, false])
  })
  it('remembers finished lessons once', () => {
    const s = createStore(null)
    s.learn('y'); s.learn('y')
    expect(s.get().learned).toEqual(['y'])
  })
})
