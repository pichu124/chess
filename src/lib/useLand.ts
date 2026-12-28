import { useEffect, useRef, useState } from 'react'
import type { LandEvent, LandRoom } from './land'
import { pace, still, wait } from './pace'
import { play } from './sound'

/** What the board shows: the room as it was until the dice have landed, then as it is. */
export interface LandShow {
  s: LandRoom
  dice: [number, number]; throws: number; ms: number; out: boolean; pace: number
  /** The sum, from when the dice lie still until they are taken up again. */
  rolled: number | null
  /** What has just happened, once it may be seen. */
  news: LandEvent[]
  /** Nothing left to show. */
  idle: boolean
}
const TOSS = 1700, READ = 450, LINGER = 1500

export function useLand(s: LandRoom): LandShow {
  const [show, setShow] = useState<Omit<LandShow, 'idle'>>(() => ({ s, dice: s.dice ?? [5, 3], throws: 0, ms: TOSS, out: false, pace: pace(), rolled: null, news: [] }))
  const newest = useRef(s), seen = useRef(s), busy = useRef(false), alive = useRef(true), throws = useRef(0)
  newest.current = s
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    const run = async () => {
      if (busy.current) return
      busy.current = true
      while (alive.current && seen.current !== newest.current) {
        const next = newest.current, news = next.log.filter((e) => e.n > seen.current.noted), roll = news.findLast((e) => e.t === 'roll'), k = pace()
        // A room that was out of sight for long just shows how things are now.
        if (roll?.t === 'roll' && news.length < 12) {
          const quick = still(), ms = quick ? 0 : TOSS * k, n = ++throws.current
          setShow((x) => ({ ...x, dice: roll.dice, throws: n, ms, out: true, pace: k, rolled: null, news: [] }))
          await wait(ms + (quick ? 200 : READ * k))
          if (!alive.current) return
          setShow((x) => ({ ...x, s: next, rolled: roll.dice[0] + roll.dice[1], news }))
          setTimeout(() => { if (alive.current && throws.current === n) setShow((x) => ({ ...x, out: false, rolled: null })) }, LINGER * k)
        } else setShow((x) => ({ ...x, s: next, news: news.length < 12 ? news : [] }))
        for (const e of news.length < 12 ? news : []) if (['home', 'road', 'town'].includes(e.t)) play('drop'); else if (e.t === 'rob') play('capture'); else if (['longest', 'army', 'deal'].includes(e.t)) play('good')
        seen.current = next
      }
      busy.current = false
    }
    void run()
  }, [s])
  return { ...show, idle: show.s === s }
}
