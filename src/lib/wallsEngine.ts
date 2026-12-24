import type { Position, SearchOptions, SearchResult } from './engine'
import { pickWalls, wallsSetup } from './wallsLevels'
import { replayWalls } from './walls'
import type { Limits, Thought } from './wallsSearch'
import type { Ask } from './wallsWorker'

export interface ThinkPort { post(ask: Ask): void; onmessage: ((t: Thought) => void) | null; onerror: (() => void) | null; close(): void }

function workerPort(): ThinkPort {
  const worker = new Worker(new URL('./wallsWorker.ts', import.meta.url), { type: 'module' })
  const port: ThinkPort = { post: (a) => worker.postMessage(a), onmessage: null, onerror: null, close: () => worker.terminate() }
  worker.onmessage = (e) => port.onmessage?.(e.data as Thought)
  worker.onerror = () => port.onerror?.()
  return port
}

/** Plays Vượt Tường with the same calls as the UCI engines. Thinking cannot be interrupted, so giving up drops the worker. */
export class WallsEngine {
  private port: ThinkPort | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private readonly open: () => ThinkPort
  private readonly timeout: number
  constructor(open: () => ThinkPort = workerPort, timeout = 45_000) { this.open = open; this.timeout = timeout }

  private ask(pos: Position, limits: Limits, signal?: AbortSignal): Promise<Thought> {
    const run = () => new Promise<Thought>((resolve, reject) => {
      const drop = (e: Error) => { finish(); this.close(); reject(e) }
      const quit = () => drop(new DOMException('Aborted', 'AbortError'))
      const timer = setTimeout(() => drop(new Error('Engine did not answer')), this.timeout)
      const finish = () => { clearTimeout(timer); signal?.removeEventListener('abort', quit) }
      if (signal?.aborted) { finish(); return reject(new DOMException('Aborted', 'AbortError')) }
      signal?.addEventListener('abort', quit, { once: true })
      try {
        const port = (this.port ??= this.open())
        port.onmessage = (t) => { finish(); resolve(t) }
        port.onerror = () => drop(new Error('Engine failed'))
        port.post({ moves: [...pos.moves], fen: pos.fen, limits })
      } catch (e) { drop(e as Error) }
    })
    const result = this.queue.then(run, run)
    this.queue = result.catch(() => {})
    return result
  }
  /** A deeper search also gets more positions to look at; the depth alone would hardly matter here. */
  async search(pos: Position, { depth, multipv, signal, onLine }: SearchOptions): Promise<SearchResult> {
    const found = await this.ask(pos, { depth, top: multipv ?? 1, nodes: depth > 15 ? 150_000 : 60_000 }, signal)
    if (onLine) found.lines.forEach(onLine)
    return found
  }
  async play(pos: Position, level: number, signal?: AbortSignal): Promise<string> {
    const setup = wallsSetup(level, pos.moves.length)
    const now = replayWalls(pos.moves, pos.fen)
    return pickWalls(await this.ask(pos, { depth: setup.depth, nodes: setup.nodes, all: setup.all }, signal), setup, now.left('w') + now.left('b'))
  }
  close() { this.port?.close(); this.port = null }
}
