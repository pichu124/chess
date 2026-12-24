import type { Position } from './engine'

/** What the workers of our own machines answer with. */
export interface Port<Ask, Thought> { post(ask: Ask): void; onmessage: ((t: Thought) => void) | null; onerror: (() => void) | null; close(): void }

export function portTo<Ask, Thought>(worker: Worker): Port<Ask, Thought> {
  const port: Port<Ask, Thought> = { post: (a) => worker.postMessage(a), onmessage: null, onerror: null, close: () => worker.terminate() }
  worker.onmessage = (e) => port.onmessage?.(e.data as Thought)
  worker.onerror = () => port.onerror?.()
  return port
}

/** Queues questions for one worker. Thinking cannot be interrupted, so giving up drops the worker. */
export class Thinker<Ask, Thought> {
  private port: Port<Ask, Thought> | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private readonly open: () => Port<Ask, Thought>
  private readonly timeout: number
  constructor(open: () => Port<Ask, Thought>, timeout: number) { this.open = open; this.timeout = timeout }

  protected ask(question: Ask, signal?: AbortSignal): Promise<Thought> {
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
        port.post(question)
      } catch (e) { drop(e as Error) }
    })
    const result = this.queue.then(run, run)
    this.queue = result.catch(() => {})
    return result
  }
  close() { this.port?.close(); this.port = null }
}
/** Our workers take the moves as a plain list. */
export const plain = (pos: Position) => ({ moves: [...pos.moves], fen: pos.fen })
