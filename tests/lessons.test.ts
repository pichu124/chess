import { describe, expect, it } from 'vitest'
import { LESSONS } from '../src/lib/lessons'
import { caroRules, flipRules, quanRules, wallsRules } from '../src/lib/rules'
import { cellAt, replayCaro } from '../src/lib/caro'

describe('lessons', () => {
  it('can be passed at every step, and not by every move', () => {
    for (const [id, rules] of [['walls', wallsRules], ['caro', caroRules], ['quan', quanRules], ['flip', flipRules]] as const) {
      const { steps, door } = LESSONS[id]!
      expect(rules.isPlayableFen(door.scene)).toBe(true)
      steps.forEach((s, i) => {
        expect(rules.isPlayableFen(s.fen), s.title).toBe(true)
        const pos = rules.replay([], s.fen) as unknown as { moves(): string[] }
        const right = pos.moves().filter((m) => s.judge(m).ok)
        if (s.refused) return expect(right).toEqual([])
        expect(right.length, s.title).toBeGreaterThan(0)
        if (i) expect(right.length, s.title).toBeLessThan(6)
      })
    }
  })
  it('teaches the rule about both ends with a row that really is shut', () => {
    const shut = LESSONS.caro!.steps[2]!
    expect(shut.judge('h9').ok).toBe(false)
    expect(replayCaro(['h9'], shut.fen).isGameOver()).toBe(false)
    expect(replayCaro([], shut.fen).grid.at[cellAt('h9')]).toBe(0)
  })
})
