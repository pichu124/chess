import type { Position, SearchOptions, SearchResult } from './engine'
import { flipSetup } from './flipLevels'
import type { FlipThought } from './flipSearch'
import type { FlipAsk } from './flipWorker'
import { type Port, Thinker, plain, portTo } from './thinker'

/** Plays Cờ lật with the same calls as the UCI engines. */
export class FlipEngine extends Thinker<FlipAsk, FlipThought> {
  constructor(open: () => Port<FlipAsk, FlipThought> = () => portTo(new Worker(new URL('./flipWorker.ts', import.meta.url), { type: 'module' })), timeout = 45_000) { super(open, timeout) }

  async search(pos: Position, { depth, multipv, signal, onLine }: SearchOptions): Promise<SearchResult> {
    const found = await this.ask({ ...plain(pos), limits: { depth: 20, top: multipv ?? 1, nodes: depth > 15 ? 250_000 : 70_000, solve: 12 } }, signal)
    if (onLine) found.lines.forEach(onLine)
    return found
  }
  async play(pos: Position, level: number, signal?: AbortSignal): Promise<string> {
    return (await this.ask({ ...plain(pos), setup: flipSetup(level) }, signal)).best
  }
}
