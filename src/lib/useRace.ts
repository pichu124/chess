import { useEffect, useRef, useState } from 'react'
import { DOOR, RING, Race, type Rules, STABLE, type Side, type Spot, type Turn, square } from './horses'
import { play } from './sound'

export interface Show {
  /** Rolls already played out on the board. */
  n: number
  at: Spot[][]; side: Side; winner: Side | null
  /** The horse on its way, and one flying back to its stable. */
  walking: { side: Side; horse: number } | null
  flung: { side: Side; horse: number } | null
  /** The number on top, and how often the die has been thrown. */
  face: number; throws: number
  /** Nothing left to show: the next roll or choice may come. */
  idle: boolean
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
export const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
/** Playing out more than this one after another would only keep people waiting. */
const BEHIND = 6

/** Plays out what has happened since: the die, each step of the horse, the kick. `die` is one still waiting for a choice. */
export function useRace(turns: readonly Turn[], rules: Rules, die: number | null): Show {
  const make = (n: number): [Race, Omit<Show, 'walking' | 'flung' | 'throws' | 'idle'>] => {
    const race = new Race(rules.plays, rules.horses, rules.first)
    for (const t of turns.slice(0, n)) race.play(t)
    return [race, { n, at: race.at.map((x) => [...x]), side: race.side, winner: race.winner, face: die ?? Number(turns[n - 1]?.[0] ?? 6) }]
  }
  const race = useRef<Race>(null!), want = useRef({ turns, die }), running = useRef(false), alive = useRef(true), done = useRef(turns.length)
  /** The roll whose die has been thrown on screen. */
  const thrown = useRef(die === null ? -1 : turns.length)
  const [show, setShow] = useState<Show>(() => {
    const [r, s] = make(turns.length)
    race.current = r
    return { ...s, walking: null, flung: null, throws: 0, idle: true }
  })
  const put = (s: Partial<Show>) => { if (alive.current) setShow((x) => ({ ...x, ...s })) }
  const shot = () => ({ at: race.current.at.map((x) => [...x]), side: race.current.side, winner: race.current.winner })
  const toss = async (n: number, face: number, quick: boolean) => {
    if (thrown.current === n) return
    thrown.current = n
    play('dice')
    if (alive.current) setShow((x) => ({ ...x, face, throws: x.throws + 1 }))
    await wait(calm() ? 250 : quick ? 350 : 700)
  }
  const pump = async () => {
    if (running.current) return
    running.current = true
    put({ idle: false })
    let n = done.current
    for (;;) {
      const now = want.current
      if (!alive.current) break
      if (now.turns.length > n) {
        const left = now.turns.length - n
        if (left > BEHIND) { while (n < now.turns.length - 1) race.current.play(now.turns[n++]!); put({ ...shot(), n }); continue }
        const turn = now.turns[n]!, side = race.current.side, quick = left > 2, pace = quick ? 70 : 135
        await toss(n, Number(turn[0]), quick)
        const step = turn[1] === '-' ? null : race.current.step(Number(turn[1]), Number(turn[0]))
        if (step && !calm()) {
          const before = shot().at
          for (let x = step.from + 1; x < step.to; x++) {
            if (step.from === STABLE) break
            before[side]![step.horse] = x
            put({ at: before.map((l) => [...l]), walking: { side, horse: step.horse } })
            play('hoof')
            await wait(pace)
          }
        }
        race.current.play(turn); n++
        put({ ...shot(), n, walking: step && { side, horse: step.horse }, flung: step?.kicked ?? null })
        if (step) play(step.kicked ? 'kick' : 'hoof')
        await wait(calm() ? 200 : step?.kicked ? 850 : step ? 260 : quick ? 150 : 420)
        put({ walking: null, flung: null })
      } else if (now.die !== null && thrown.current !== n) await toss(n, now.die, false)
      else break
    }
    running.current = false; done.current = n
    put({ n, idle: true })
  }
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { want.current = { turns, die }; if (turns.length > done.current || die !== null) void pump() }, [turns.length, die])
  // Between the news and the first frame of it the board is not idle either.
  return { ...show, idle: show.idle && show.n === turns.length && (die === null || thrown.current === turns.length) }
}

type Point = [number, number]
/** The board from the seat at the bottom left: its quarter of the ring, its steps, the middle of its stable. In squares, 15 by 15. */
const QUARTER: Point[] = [...Array.from({ length: 7 }, (_, i): Point => [6, 14 - i]), ...Array.from({ length: 6 }, (_, i): Point => [5 - i, 8]), [0, 7]]
export const turnBy = ([x, y]: Point, q: number): Point => (q === 0 ? [x, y] : turnBy([14 - y, x], q - 1))
/** The corner a seat gets when `bottom` sits at the bottom left: 0 there, then clockwise. */
export const corner = (side: number, bottom: number) => (side - bottom + 4) % 4
export const ringAt = (sq: number, bottom: number): Point => turnBy(QUARTER[sq % 14]!, corner(Math.floor(sq / 14), bottom))
export const stepAt = (k: number, side: number, bottom: number): Point => turnBy([7, 14 - k], corner(side, bottom))
export const stableAt = (side: number, bottom: number): Point => turnBy([2.5, 11.5], corner(side, bottom))
const STALLS: Record<number, Point[]> = { 2: [[-1.65, .1], [1.65, .1]], 3: [[-1.6, -1.35], [1.6, -1.35], [-1.6, 1.6]], 4: [[-1.6, -1.35], [1.6, -1.35], [-1.6, 1.6], [1.6, 1.6]] }
/** Where a horse stands, and which way it looks. */
export function placeOf(side: number, horse: number, at: Spot, horses: number, bottom: number): { x: number; y: number; left: boolean } {
  if (at === STABLE) { const [x, y] = stableAt(side, bottom), [dx, dy] = STALLS[horses]![horse]!; return { x: x + dx, y: y + dy, left: dx > 0 } }
  const here = at > DOOR ? stepAt(at - DOOR, side, bottom) : ringAt(square(side, at)!, bottom)
  const next = at >= DOOR ? [7, 7] : ringAt((square(side, at)! + 1) % RING, bottom)
  return { x: here[0], y: here[1], left: next[0]! < here[0] || (next[0] === here[0] && here[0] > 7) }
}
