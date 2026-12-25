import { useEffect, useRef, useState } from 'react'
import { pace, wait } from './pace'
import { type Event, type Ply, type Quan, type Yard, CELLS, isQuan, labelOf, nameOf, partsOf } from './quan'
import { board, play } from './sound'

/** More moves than this waiting to be shown are skipped over. */
const BEHIND = 3

/** Long sowings go faster, so that no move takes for ever. */
const beat = (p: Ply) => { const n = p.events.length; return (n > 40 ? 130 : n > 20 ? 190 : 270) * pace() }
const LEAD = 250, AIM = 350, FLY = 800
const time = (e: Event, drop: number) => (e.kind === 'drop' ? drop : e.kind === 'lift' ? drop * 2 : { eat: AIM + FLY, young: 1000, fill: 900, sweep: 1100 }[e.kind] * pace())
export const lagOf = (p: Ply) => p.events.reduce((ms, e) => ms + time(e, beat(p)), LEAD * pace())
/** Heard when somebody would not wait for the stones, so that nothing else waits for them either. */
const SKIP = 'o-co:skip'
/** Once the stones of a move have come to rest: after `ms`, or as soon as they are skipped. */
export const sown = (ms: number) => new Promise<void>((done) => {
  if (ms <= 0) return done()
  const end = () => { clearTimeout(t); removeEventListener(SKIP, end); done() }, t = setTimeout(end, ms)
  addEventListener(SKIP, end)
})

export interface Show {
  n: number[]; big: readonly [boolean, boolean]; score: readonly [number, number]
  /** Stones on their way, above a cell. */
  hand: { cell: number; n: number } | null
  /** The cell to look at. */
  lit: number | null
  /** How long one stone takes, and a catch on its way to the winnings. */
  beat: number; fly: number
  /** What is being taken: from where, and by whom. */
  prey: { cell: number; n: number; quan: boolean; side: 0 | 1 } | null
  /** A word about something that needs one. */
  note: string
  idle: boolean
}
const STILL = { hand: null, lit: null, prey: null, note: '', beat: 160, fly: FLY }
const rest = (y: Yard): Show => ({ n: [...y.n], big: [...y.big], score: [...y.score], ...STILL, idle: true })

/** Plays out each new move stone by stone. Going back, or to another position, shows at once. */
export function useSowing(pos: Quan): Show & { skip: () => void } {
  const [show, setShow] = useState<Show>(() => rest(pos.yard))
  const want = useRef(pos), shown = useRef(pos.plies.map((p) => p.move)), from = useRef(pos.start), run = useRef(0), busy = useRef(false)
  const follows = (p: Quan) => p.start === from.current && p.plies.length >= shown.current.length && shown.current.every((m, i) => p.plies[i]!.move === m)
  const settle = (p: Quan) => { run.current++; busy.current = false; from.current = p.start; shown.current = p.plies.map((x) => x.move); setShow(rest(p.yard)) }

  const pump = async () => {
    if (busy.current) return
    busy.current = true
    const mine = ++run.current, off = () => run.current !== mine
    while (!off() && want.current.plies.length > shown.current.length) {
      const p = want.current.plies[shown.current.length]!, y = p.before.copy(), side = y.side, drop = beat(p), k = pace(), { way } = partsOf(p.move)
      const put = (s: Partial<Show>) => { if (!off()) setShow({ n: [...y.n], big: [...y.big], score: [...y.score], ...STILL, beat: drop, fly: FLY * k, idle: false, ...s }) }
      let hand = 0
      put({ lit: partsOf(p.move).cell }); await wait(LEAD * k)
      for (const e of p.events) {
        if (off()) return
        if (e.kind === 'lift') { hand = e.n; y.n[e.cell] = 0; put({ hand: { cell: e.cell, n: hand }, lit: e.cell }); play('scoop'); await wait(time(e, drop)) }
        else if (e.kind === 'drop') {
          // The hand comes first, then lets one stone go.
          put({ hand: { cell: e.cell, n: hand }, lit: e.cell }); await wait(drop * .55)
          if (off()) return
          y.n[e.cell]!++; hand--
          put({ hand: hand ? { cell: e.cell, n: hand } : null, lit: e.cell }); play('drop'); await wait(drop * .45)
        }
        else if (e.kind === 'eat') {
          // The empty cell is what allows the catch, so it is pointed at before.
          const gap = (e.cell - way + CELLS) % CELLS, word = e.quan ? `Ăn quan! +${e.n + 10}` : `Ăn ${e.n} dân`
          put({ lit: gap, note: `${isQuan(gap) ? 'Ô quan' : `Ô ${labelOf(gap)}`} trống. ${word}` }); play('drop'); await wait(AIM * k)
          if (off()) return
          y.n[e.cell] = 0
          if (e.quan) y.big[e.cell === 5 ? 0 : 1] = false
          put({ prey: { cell: e.cell, n: e.n, quan: e.quan, side }, lit: e.cell, note: `${isQuan(gap) ? 'Ô quan' : `Ô ${labelOf(gap)}`} trống. ${word}` })
          play(e.quan ? 'good' : 'kick')
          await wait(FLY * k)
          y.score[side] += e.n + (e.quan ? 10 : 0)
        } else if (e.kind === 'young') { put({ lit: e.cell, note: 'Quan còn non, chưa ăn được' }); await wait(time(e, drop)) }
        else if (e.kind === 'fill') { for (let c = e.side * 6; c < e.side * 6 + 5; c++) y.n[c] = 1; y.score[e.side] -= 5; put({ note: `${e.side ? 'Sen' : 'Tre'} hết dân, bỏ 5 dân ra rải lại` }); play('scoop'); await wait(time(e, drop)) }
        else { for (let c = 0; c < 12; c++) if (!isQuan(c)) { y.score[c < 5 ? 0 : 1] += y.n[c]!; y.n[c] = 0 } put({ note: 'Hết ván, thu quân về' }); play('scoop'); await wait(time(e, drop)) }
      }
      if (off()) return
      shown.current = [...shown.current, p.move]
    }
    if (off()) return
    busy.current = false
    setShow(rest(want.current.yard))
  }
  useEffect(() => { board.speaks = true; return () => { board.speaks = false; run.current++ } }, [])
  useEffect(() => {
    want.current = pos
    if (!follows(pos) || pos.plies.length - shown.current.length > BEHIND) settle(pos)
    else if (pos.plies.length > shown.current.length) void pump()
  }, [pos.fen(), pos.plies.length, pos.start])
  // Between the news and the first frame of it the board is not idle either.
  return { ...show, idle: show.idle && follows(pos) && shown.current.length === pos.plies.length, skip: () => { settle(want.current); dispatchEvent(new Event(SKIP)) } }
}
/** The last move in words, for people who listen rather than look. */
export const tell = (p: Ply | undefined) => (p ? `Vừa rải ô ${nameOf(p.move).replace('→', ' về phía ')}${p.won ? `, ăn ${p.won} điểm` : ''}` : '')

/** False until `ms` after `on` turned true, so that a result does not come before the board has shown it. */
export function useLate(on: boolean, ms: number): boolean {
  const [late, setLate] = useState(on)
  useEffect(() => {
    if (!on || !ms) return setLate(on)
    let here = true
    void sown(ms).then(() => { if (here) setLate(true) })
    return () => { here = false }
  }, [on])
  return on && (late || !ms)
}
