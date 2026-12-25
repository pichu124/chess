import { useEffect, useRef, useState } from 'react'
import { type Event, type Ply, type Quan, type Yard, isQuan, nameOf } from './quan'
import { board, play } from './sound'

const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** More moves than this waiting to be shown are skipped over. */
const BEHIND = 3

/** Long sowings go faster, so that no move takes for ever. */
const beat = (p: Ply) => { const n = p.events.length; return n > 45 ? 45 : n > 22 ? 75 : 125 }
const time = (e: Event, drop: number) => ({ lift: drop * 1.6, drop, eat: 520, young: 650, fill: 520, sweep: 700 })[e.kind]
export const lagOf = (p: Ply) => (calm() ? 0 : p.events.reduce((ms, e) => ms + time(e, beat(p)), 150))

export interface Show {
  n: number[]; big: readonly [boolean, boolean]; score: readonly [number, number]
  /** Stones on their way, above a cell. */
  hand: { cell: number; n: number } | null
  /** What is being taken: from where, and by whom. */
  prey: { cell: number; n: number; quan: boolean; side: 0 | 1 } | null
  /** A word about something that needs one. */
  note: string
  idle: boolean
}
const rest = (y: Yard): Show => ({ n: [...y.n], big: [...y.big], score: [...y.score], hand: null, prey: null, note: '', idle: true })

/** Plays out each new move stone by stone. Going back, or to another position, shows at once. */
export function useSowing(pos: Quan): Show {
  const [show, setShow] = useState<Show>(() => rest(pos.yard))
  const want = useRef(pos), shown = useRef(pos.plies.map((p) => p.move)), from = useRef(pos.start), run = useRef(0), busy = useRef(false)
  const follows = (p: Quan) => p.start === from.current && p.plies.length >= shown.current.length && shown.current.every((m, i) => p.plies[i]!.move === m)
  const settle = (p: Quan) => { run.current++; busy.current = false; from.current = p.start; shown.current = p.plies.map((x) => x.move); setShow(rest(p.yard)) }

  const pump = async () => {
    if (busy.current) return
    busy.current = true
    const mine = ++run.current, off = () => run.current !== mine
    while (!off() && want.current.plies.length > shown.current.length) {
      const p = want.current.plies[shown.current.length]!, y = p.before.copy(), side = y.side, drop = beat(p)
      const put = (s: Partial<Show>) => { if (!off()) setShow({ n: [...y.n], big: [...y.big], score: [...y.score], hand: null, prey: null, note: '', idle: false, ...s }) }
      let hand = 0
      put({}); await wait(150)
      for (const e of p.events) {
        if (off()) return
        if (e.kind === 'lift') { hand = e.n; y.n[e.cell] = 0; put({ hand: { cell: e.cell, n: hand } }); play('scoop') }
        else if (e.kind === 'drop') { y.n[e.cell]!++; hand--; put({ hand: hand ? { cell: e.cell, n: hand } : null }); play('drop') }
        else if (e.kind === 'eat') {
          y.n[e.cell] = 0
          if (e.quan) y.big[e.cell === 5 ? 0 : 1] = false
          put({ prey: { cell: e.cell, n: e.n, quan: e.quan, side }, note: e.quan ? `Ăn quan! +${e.n + 10}` : `Ăn ${e.n} dân` })
          play(e.quan ? 'good' : 'kick')
          y.score[side] += e.n + (e.quan ? 10 : 0)
        } else if (e.kind === 'young') put({ note: 'Quan còn non, chưa ăn được' })
        else if (e.kind === 'fill') { for (let c = e.side * 6; c < e.side * 6 + 5; c++) y.n[c] = 1; y.score[e.side] -= 5; put({ note: `${e.side ? 'Sen' : 'Tre'} hết dân, bỏ 5 dân ra rải lại` }); play('scoop') }
        else { for (let c = 0; c < 12; c++) if (!isQuan(c)) { y.score[c < 5 ? 0 : 1] += y.n[c]!; y.n[c] = 0 } put({ note: 'Hết ván, thu quân về' }); play('scoop') }
        await wait(time(e, drop))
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
    if (!follows(pos) || calm() || pos.plies.length - shown.current.length > BEHIND) settle(pos)
    else if (pos.plies.length > shown.current.length) void pump()
  }, [pos.fen(), pos.plies.length, pos.start])
  // Between the news and the first frame of it the board is not idle either.
  return { ...show, idle: show.idle && follows(pos) && shown.current.length === pos.plies.length }
}
/** The last move in words, for people who listen rather than look. */
export const tell = (p: Ply | undefined) => (p ? `Vừa rải ô ${nameOf(p.move).replace('→', ' về phía ')}${p.won ? `, ăn ${p.won} điểm` : ''}` : '')

/** False until `ms` after `on` turned true, so that a result does not come before the board has shown it. */
export function useLate(on: boolean, ms: number): boolean {
  const [late, setLate] = useState(on)
  useEffect(() => {
    if (!on || !ms) return setLate(on)
    const t = setTimeout(() => setLate(true), ms)
    return () => clearTimeout(t)
  }, [on])
  return on && (late || !ms)
}
