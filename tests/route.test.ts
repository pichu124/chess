import { describe, expect, it } from 'vitest'
import { parseRoute } from '../src/lib/route'

describe('parseRoute', () => {
  it('splits path and query', () => {
    const r = parseRoute('/the-co/luyen?chu-de=pin')
    expect(r.parts).toEqual(['the-co', 'luyen'])
    expect(r.query.get('chu-de')).toBe('pin')
  })
  it('survives a damaged link', () => {
    expect(parseRoute('/the-co/%').parts).toEqual(['the-co', '%'])
  })
})
