import { describe, expect, it } from 'vitest'
import { type RoomState, RoomError, legalPrefix, newer, seatToken } from '../src/lib/online'

describe('online client', () => {
  it('stops at the first illegal move from the other side', () => {
    expect(legalPrefix(['e2e4', 'e7e5', 'e4e6', 'd7d5'])).toEqual(['e2e4', 'e7e5'])
    expect(legalPrefix(['a7a8q'])).toEqual([])
  })
  it('never replaces a newer state with an older one', () => {
    const s = (version: number, id = 'a') => ({ id, version }) as RoomState
    expect(newer(s(5), s(4)).version).toBe(5)
    expect(newer(s(5), s(6)).version).toBe(6)
    expect(newer(s(5), s(1, 'b')).id).toBe('b')
    expect(newer(null, s(0)).version).toBe(0)
  })
  it('makes a valid token that stays the same without storage', () => {
    expect(seatToken()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(seatToken()).toBe(seatToken())
  })
  it('retries network trouble only', () => {
    expect(new RoomError('NETWORK').retry).toBe(true)
    expect(new RoomError('ROOM_FULL').retry).toBe(false)
  })
})
