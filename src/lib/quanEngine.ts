import type { Position, SearchOptions, SearchResult } from './engine'
import { quanSetup } from './quanLevels'
import type { QuanThought } from './quanSearch'
import type { QuanAsk } from './quanWorker'
import { type Port, Thinker, plain, portTo } from './thinker'

/** Plays Ô ăn quan with the same calls as the UCI engines. */
export class QuanEngine extends Thinker<QuanAsk, QuanThought> {
  constructor(open: () => Port<QuanAsk, QuanThought> = () => portTo(new Worker(new URL('./quanWorker.ts', import.meta.url), { type: 'module' })), timeout = 45_000) { super(open, timeout) }

  async search(pos: Position, { depth, multipv, signal, onLine }: SearchOptions): Promise<SearchResult> {
    const found = await this.ask({ ...plain(pos), limits: { depth: 30, top: multipv ?? 1, nodes: depth > 15 ? 400_000 : 110_000 } }, signal)
    if (onLine) found.lines.forEach(onLine)
    return found
  }
  async play(pos: Position, level: number, signal?: AbortSignal): Promise<string> {
    return (await this.ask({ ...plain(pos), setup: quanSetup(level) }, signal)).best
  }
}
