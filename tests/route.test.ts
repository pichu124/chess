import { describe, expect, it } from 'vitest'
import { parseRoute, splitSport } from '../src/lib/route'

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

describe('which game an address belongs to', () => {
  it('leaves chess addresses as they were', () => {
    expect(splitSport(['the-co', 'luyen'])).toEqual({ sport: 'chess', parts: ['the-co', 'luyen'] })
    expect(splitSport([])).toEqual({ sport: 'chess', parts: [] })
  })
  it('finds xiangqi pages under their own prefix', () => {
    expect(splitSport(['co-tuong', 'phong', 'abcd2345'])).toEqual({ sport: 'xiangqi', parts: ['phong', 'abcd2345'] })
    expect(splitSport(['co-tuong'])).toEqual({ sport: 'xiangqi', parts: [] })
  })
})

describe('the wall game', () => {
  it('lives under its own prefix, however bare', () => {
    expect(splitSport(['vuot-tuong', 'hoc-choi'])).toEqual({ sport: 'walls', parts: ['hoc-choi'] })
    expect(splitSport(['vuot-tuong'])).toEqual({ sport: 'walls', parts: [] })
  })
})

describe('poker', () => {
  it('has its own prefix too', () => {
    expect(splitSport(['poker', 'phong', '5abcd2345', 'xem'])).toEqual({ sport: 'poker', parts: ['phong', '5abcd2345', 'xem'] })
  })
})
