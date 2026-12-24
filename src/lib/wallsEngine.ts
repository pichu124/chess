import type { Position, SearchOptions, SearchResult } from './engine'
import { type Port, Thinker, plain, portTo } from './thinker'
import { pickWalls, wallsSetup } from './wallsLevels'
import { replayWalls } from './walls'
import type { Thought } from './wallsSearch'
import type { Ask } from './wallsWorker'

export type ThinkPort = Port<Ask, Thought>

/** Plays Vượt Tường with the same calls as the UCI engines. */
export class WallsEngine extends Thinker<Ask, Thought> {
  constructor(open: () => ThinkPort = () => portTo(new Worker(new URL('./wallsWorker.ts', import.meta.url), { type: 'module' })), timeout = 45_000) { super(open, timeout) }

  /** A deeper search also gets more positions to look at; the depth alone would hardly matter here. */
  async search(pos: Position, { depth, multipv, signal, onLine }: SearchOptions): Promise<SearchResult> {
    const found = await this.ask({ ...plain(pos), limits: { depth, top: multipv ?? 1, nodes: depth > 15 ? 150_000 : 60_000 } }, signal)
    if (onLine) found.lines.forEach(onLine)
    return found
  }
  async play(pos: Position, level: number, signal?: AbortSignal): Promise<string> {
    const { temperature, ...limits } = wallsSetup(level, pos.moves.length)
    const now = replayWalls(pos.moves, pos.fen)
    return pickWalls(await this.ask({ ...plain(pos), limits }, signal), { temperature, ...limits }, now.left('w') + now.left('b'))
  }
}
