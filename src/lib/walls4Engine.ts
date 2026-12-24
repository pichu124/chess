import type { Seat } from './walls4'
import { thinkFour } from './walls4Bot'

let worker: Worker | null = null
let last = 0
const waiting = new Map<number, (move: string | null) => void>()
/** The machine's move, worked out beside the page. Where that cannot run, the page works it out itself: it takes a blink. */
export async function askFour(moves: string[], first: Seat, level: number, teams = false): Promise<string> {
  const answer = await new Promise<string | null>((resolve) => {
    try {
      if (!worker) {
        worker = new Worker(new URL('./walls4Worker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = (e: MessageEvent<{ id: number; move: string }>) => { waiting.get(e.data.id)?.(e.data.move); waiting.delete(e.data.id) }
        worker.onerror = () => { worker = null; for (const done of waiting.values()) done(null); waiting.clear() }
      }
      const id = ++last
      waiting.set(id, resolve)
      setTimeout(() => { waiting.delete(id); resolve(null) }, 6000)
      worker.postMessage({ id, moves, first, level, teams })
    } catch { resolve(null) }
  })
  return answer ?? thinkFour(moves, first, level, undefined, teams)
}
