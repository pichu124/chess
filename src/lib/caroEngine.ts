import type { Position, SearchOptions, SearchResult } from './engine'
import { setupOf } from './caroLevels'
import type { CaroThought } from './caroSearch'
import type { CaroAsk } from './caroWorker'
import { type Port, Thinker, plain, portTo } from './thinker'

/** Plays caro with the same calls as the UCI engines. */
export class CaroEngine extends Thinker<CaroAsk, CaroThought> {
  constructor(open: () => Port<CaroAsk, CaroThought> = () => portTo(new Worker(new URL('./caroWorker.ts', import.meta.url), { type: 'module' })), timeout = 45_000) { super(open, timeout) }

  async search(pos: Position, { depth, multipv, signal, onLine }: SearchOptions): Promise<SearchResult> {
    const found = await this.ask({ ...plain(pos), limits: { depth, top: multipv ?? 1, nodes: depth > 15 ? 60_000 : 14_000 } }, signal)
    if (onLine) found.lines.forEach(onLine)
    return found
  }
  async play(pos: Position, level: number, signal?: AbortSignal): Promise<string> {
    return (await this.ask({ ...plain(pos), setup: setupOf(level) }, signal)).best
  }
}
