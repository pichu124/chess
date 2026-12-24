import { START_FEN } from './game'
import { type EngineSetup, chooseHumanMove, engineSetup } from './levels'

export interface Line { depth: number; multipv: number; cp: number | null; mate: number | null; pv: string[] }
export interface SearchResult { best: string; lines: Line[] }
export interface Position { fen?: string; moves: readonly string[] }
export interface SearchOptions { depth: number; multipv?: number; elo?: number; /** Stop after this many milliseconds with what was found; only the UCI engines heed it. */ ms?: number; signal?: AbortSignal; onLine?: (l: Line) => void }

/** Scores are from the side to move. Bound-only scores are skipped. */
export function parseInfo(text: string): Line | null {
  if (!text.startsWith('info ') || / (lower|upper)bound/.test(text)) return null
  const score = / score (cp|mate) (-?\d+)/.exec(text)
  const pv = / pv (.+)$/.exec(text)
  if (!score || !pv) return null
  const num = (key: string, fallback: number) => Number(new RegExp(` ${key} (\\d+)`).exec(text)?.[1] ?? fallback)
  const value = Number(score[2])
  return {
    depth: num('depth', 0), multipv: num('multipv', 1),
    cp: score[1] === 'cp' ? value : null, mate: score[1] === 'mate' ? value : null, pv: pv[1]!.trim().split(' '),
  }
}

export interface EnginePort { post(cmd: string): void; onmessage: ((line: string) => void) | null; onerror?: (() => void) | null; close(): void }

export function workerPort(): EnginePort {
  const worker = new Worker(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`)
  const port: EnginePort = { post: (c) => worker.postMessage(c), onmessage: null, onerror: null, close: () => worker.terminate() }
  worker.onerror = () => port.onerror?.()
  worker.onmessage = (e) => { for (const l of String(e.data).split('\n')) port.onmessage?.(l) }
  return port
}

const aborted = () => new DOMException('Aborted', 'AbortError')
export const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'

/** One UCI engine; searches are queued so callers never interleave. */
export class Engine {
  private port: EnginePort | null = null
  private listener: ((line: string) => void) | null = null
  private fail: ((e: Error) => void) | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private options = new Map<string, string>()

  constructor(private readonly open: () => EnginePort = workerPort, private readonly startTimeout = 45_000,
    private readonly setupOf: (level: number) => EngineSetup = engineSetup, private readonly init: readonly string[] = []) {}

  private wait(command: string, done: (line: string) => boolean): Promise<void> {
    return new Promise((resolve, reject) => {
      this.fail = reject
      this.listener = (l) => { if (done(l)) { this.listener = null; this.fail = null; resolve() } }
      this.port!.post(command)
    })
  }
  private async ready() {
    if (this.port) return
    this.port = this.open()
    this.port.onmessage = (l) => this.listener?.(l)
    this.port.onerror = () => this.crash()
    // A download that stalls gives no error, so a silent start also counts as a failure.
    const timer = setTimeout(() => this.crash(), this.startTimeout)
    try { await this.wait('uci', (l) => l.startsWith('uciok')) } finally { clearTimeout(timer) }
    for (const c of this.init) this.port.post(c)
  }
  /** Drops the broken engine so the next search starts a new one. */
  private crash() {
    const fail = this.fail
    this.fail = null
    this.listener = null
    this.close()
    fail?.(new Error('Engine failed'))
  }
  private set(name: string, value: string) {
    if (this.options.get(name) === value) return
    this.options.set(name, value)
    this.port!.post(`setoption name ${name} value ${value}`)
  }

  search(pos: Position, opts: SearchOptions): Promise<SearchResult> {
    const run = async () => {
      if (opts.signal?.aborted) throw aborted()
      await this.ready()
      this.set('MultiPV', String(opts.multipv ?? 1))
      this.set('UCI_LimitStrength', String(!!opts.elo))
      if (opts.elo) this.set('UCI_Elo', String(opts.elo))
      const start = !pos.fen || pos.fen === START_FEN ? 'startpos' : `fen ${pos.fen}`
      this.port!.post(`position ${start}${pos.moves.length ? ` moves ${pos.moves.join(' ')}` : ''}`)
      const lines: Line[] = []
      let best = ''
      const stop = () => this.port?.post('stop')
      if (opts.signal?.aborted) throw aborted()
      opts.signal?.addEventListener('abort', stop, { once: true })
      await this.wait(`go depth ${opts.depth}${opts.ms ? ` movetime ${opts.ms}` : ''}`, (l) => {
        if (l.startsWith('bestmove')) { best = l.split(' ')[1] ?? ''; return true }
        const info = parseInfo(l)
        if (info) { lines[info.multipv - 1] = info; opts.onLine?.(info) }
        return false
      })
      opts.signal?.removeEventListener('abort', stop)
      if (opts.signal?.aborted) throw aborted()
      return { best, lines: lines.filter(Boolean) }
    }
    const result = this.queue.then(run)
    this.queue = result.catch(() => {})
    return result
  }

  /** The bot's move at a given level. */
  async play(pos: Position, level: number, signal?: AbortSignal): Promise<string> {
    const setup = this.setupOf(level)
    if (setup.kind === 'engine') return (await this.search(pos, { depth: setup.depth, elo: setup.elo, signal })).best
    const { best, lines } = await this.search(pos, { depth: setup.depth, multipv: setup.multipv, signal })
    return lines.length ? chooseHumanMove(lines, setup.temperature) : best
  }

  close() { this.port?.close(); this.port = null; this.options.clear() }
}
