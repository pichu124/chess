import { describe, expect, it } from 'vitest'
import { stand } from '../src/lib/course'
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

describe('where an endgame lesson stands', () => {
  const of = (goal: EndgameCourse['goal']) => ({ goal }) as EndgameCourse
  const cp = (n: number) => ({ cp: n, mate: null })
  it('goes on while the win is there, and takes back a move that lets it go', () => {
    expect(stand(of('mate'), 'w', null, cp(-500), 3, false)).toBe('on')
    expect(stand(of('mate'), 'w', null, { cp: null, mate: -4 }, 3, false)).toBe('on')
    expect(stand(of('mate'), 'w', null, cp(0), 3, false)).toBe('slip')
  })
  it('needs the new queen to be of use', () => {
    expect(stand(of('queen'), 'w', null, cp(-900), 3, true)).toBe('done')
    expect(stand(of('queen'), 'w', null, cp(0), 3, true)).toBe('slip')
  })
  it('is done once held long enough, or by a draw', () => {
    expect(stand(of(5), 'b', null, cp(20), 4, false)).toBe('on')
    expect(stand(of(5), 'b', null, cp(20), 5, false)).toBe('done')
    expect(stand(of(5), 'b', null, cp(600), 5, false)).toBe('slip')
    expect(stand(of(5), 'b', { result: '1/2-1/2', reason: 'stalemate' }, null, 2, false)).toBe('done')
    expect(stand(of(5), 'b', { result: '1-0', reason: 'checkmate' }, null, 2, false)).toBe('failed')
  })
  it('fails a win that ends in a draw, and takes a stalemate that wins', () => {
    expect(stand(of('mate'), 'w', { result: '1/2-1/2', reason: 'stalemate' }, null, 9, false)).toBe('failed')
    expect(stand(of('mate'), 'w', { result: '1-0', reason: 'stalemate' }, null, 9, false)).toBe('done')
  })
  it('remembers finished lessons once', () => {
    const s = createStore(null)
    s.learn('y'); s.learn('y')
    expect(s.get().learned).toEqual(['y'])
  })
})
