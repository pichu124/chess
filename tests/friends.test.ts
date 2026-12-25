import { describe, expect, it } from 'vitest'
import { friendsOf, tally } from '../src/lib/friends'
import { FACES, PHRASES, STAY, hear, phraseOf } from '../src/lib/says'
import { type FourRecord, type GameRecord, createStore } from '../src/lib/store'
import { codeIn } from '../src/lib/online4'

let n = 0
const game = (rival: string, result: GameRecord['result'], more: Partial<GameRecord> = {}): GameRecord =>
  ({ id: `g${++n}`, at: `2026-12-01T00:00:${String(n).padStart(2, '0')}Z`, kind: 'friend', moves: ['a'], white: 'Tôi', black: rival, me: 'w', result, reason: 'resign', rated: false, ...more })

describe('the record against friends', () => {
  it('follows a person through name changes and across games', () => {
    const chess = [game('Bình', '1-0', { pair: 'p1' }), game('Bi', '0-1', { pair: 'p1' })], caro = [game('Bi', '1/2-1/2', { pair: 'p1' }), game('Chi', '1-0', { pair: 'p2' })]
    expect(friendsOf(chess, caro)).toMatchObject([{ key: 'p2', name: 'Chi', won: 1, lost: 0 }, { key: 'p1', name: 'Bi', won: 1, lost: 1, drawn: 1 }])
  })
  it('counts older games for whoever has that name, in any letter case', () => {
    const old = [game('bình', '1-0'), game('Lan', '0-1')], now = [game('Bình', '1-0', { pair: 'p1' })]
    expect(friendsOf(old, now)).toMatchObject([{ key: 'p1', name: 'Bình', won: 2 }, { name: 'Lan', lost: 1 }])
  })
  it('keeps two people with the same name apart', () => {
    expect(friendsOf([game('An', '1-0', { pair: 'a' }), game('An', '0-1', { pair: 'b' })])).toHaveLength(2)
  })
  it('knows which side I had, leaves out machines, and gives the nameless one line', () => {
    const list = friendsOf([game('Tôi', '0-1', { me: 'b', white: 'Đỏ' }), game('Đen', '1-0'), game('Máy 1200', '1-0', { kind: 'bot' })])
    expect(list).toMatchObject([{ name: '', won: 2, lost: 0 }])
    expect(tally({ won: 2, lost: 0, drawn: 0 })).toBe('2 thắng, 0 thua')
    expect(tally({ won: 2, lost: 1, drawn: 3 })).toBe('2 thắng, 1 thua, 3 hòa')
  })
  it('does not lose games with friends to a long row of games with machines', () => {
    const s = createStore(null)
    s.recordGame(game('Bình', '1-0'))
    for (let i = 0; i < 320; i++) s.recordGame(game('Máy', '1-0', { kind: 'bot' }))
    expect(s.get().games).toHaveLength(300)
    expect(friendsOf(s.get().games)).toMatchObject([{ name: 'Bình', won: 1 }])
  })
})

describe('phrases on screen', () => {
  const said = (n: number, by = 'w', code = 1) => ({ n, by, code, age: 0 })
  it('shows each once, however often the room repeats it, then lets it go', () => {
    const a = hear({}, [said(1)], 0, 1000)
    expect(a.shown.w).toMatchObject({ code: 1, until: 1000 + STAY })
    const b = hear(a.shown, [said(1)], a.seen, 3000)
    expect(b.shown.w!.until).toBe(1000 + STAY)
    expect(hear(b.shown, [said(1)], b.seen, 1000 + STAY).shown).toEqual({})
  })
  it('replaces what the same seat said before and leaves the other alone', () => {
    const a = hear({}, [said(1), said(2, 'b', 3)], 0, 0), b = hear(a.shown, [said(3, 'w', 5)], a.seen, 100)
    expect([b.shown.w!.code, b.shown.b!.code, b.seen]).toEqual([5, 3, 3])
  })
  it('skips numbers this page does not know', () => {
    expect(hear({}, [said(1, 'w', 31)], 0, 0)).toEqual({ shown: {}, seen: 1 })
  })
  it('has a different number for everything, within what the server takes', () => {
    const all = [...PHRASES, ...FACES]
    expect(new Set(all.map((p) => p.code)).size).toBe(all.length)
    for (const p of all) { expect(p.code).toBeGreaterThanOrEqual(0); expect(p.code).toBeLessThanOrEqual(31); expect(phraseOf(p.code)).toBe(p) }
  })
})

describe('saved games for four', () => {
  const four = (id: string): FourRecord => ({ id, at: '2026-12-01', kind: 'bot', moves: ['e2'], first: 0, me: 0, names: [], teams: false, winner: 0, reason: 'goal' })
  it('are kept once each, the newest sixty', () => {
    const s = createStore(null)
    s.recordFour(four('a')); s.recordFour(four('a'))
    expect(s.get().fours).toHaveLength(1)
    for (let i = 0; i < 70; i++) s.recordFour(four(`x${i}`))
    expect(s.get().fours).toHaveLength(60)
    expect(s.get().fours[0]!.id).toBe('x69')
  })
})

it('finds the code in a link for watching', () => {
  expect(codeIn('https://x.io/#/co-caro/phong/abcd2345/xem')).toBe('abcd2345')
  expect(codeIn('https://x.io/#/vuot-tuong/phong/4abcd2345/xem/')).toBe('4abcd2345')
  expect(codeIn('https://x.io/#/poker/phong/5abcd2345')).toBe('5abcd2345')
})
