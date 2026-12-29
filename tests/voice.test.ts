import { expect, test } from 'vitest'
import { calls, readCards, voice } from '../src/lib/voice'

const id = (n: number) => n.toString(16).padStart(16, '0')
test('reads who is there, whatever the channel says', () => {
  const card = { id: id(2), name: 'An', mic: true, hear: false }
  expect(readCards({ a: [{ ...card, phx_ref: 'x' }], b: [{ id: id(1), name: 'x'.repeat(99), mic: 'yes' }], c: [{ id: '<b>' }, null, 7, {}] as unknown[] })).toEqual([{ id: id(1), name: 'x'.repeat(24), mic: false, hear: true }, card])
  // The newest card of one person counts, and a crowd is cut to the size of a table.
  expect(readCards({ a: [card, { ...card, mic: false }] })).toEqual([{ ...card, mic: false }])
  expect(readCards({ a: Array.from({ length: 50 }, (_, i) => ({ id: id(i) })) })).toHaveLength(12)
})
test('of two browsers exactly one calls', () => { expect([calls(id(1), id(2)), calls(id(2), id(1))]).toEqual([true, false]) })
test('nobody joins while the host has voice off, and nobody is back in by themselves afterwards', async () => {
  voice.shut(true); await voice.join(false); expect(voice.get()).toMatchObject({ shut: true, joined: false })
  voice.shut(false); expect(voice.get()).toMatchObject({ shut: false, joined: false })
})
