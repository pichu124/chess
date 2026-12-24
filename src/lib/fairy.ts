import type { EnginePort } from './engine'

/** The app writes ranks 0–9; Fairy-Stockfish writes 1–10. */
export function toEngine(command: string): string {
  // Only the move list: a row of a position such as `b3b4` (two elephants) reads just like a move.
  const at = command.indexOf(' moves ')
  if (at < 0) return command
  return command.slice(0, at) + command.slice(at).replace(/\b([a-i])(\d)([a-i])(\d)\b/g, (_, a, b, c, d) => `${a}${+b + 1}${c}${+d + 1}`)
}
export const fromEngine = (text: string) => text.replace(/\b([a-i])(10|[1-9])([a-i])(10|[1-9])\b/g, (_, a, b, c, d) => `${a}${b - 1}${c}${d - 1}`)

interface FairyModule { postMessage(cmd: string): void; addMessageListener(fn: (line: string) => void): void; terminate?: () => void }
declare global { interface Window { Stockfish?: (options?: object) => Promise<FairyModule> } }

const folder = () => new URL(`${import.meta.env.BASE_URL}engine/fairy/`, window.location.href.split('#')[0]).href

function loadScript(): Promise<void> {
  if (window.Stockfish) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const el = document.createElement('script')
    el.src = `${folder()}stockfish.js`
    el.onload = () => resolve()
    el.onerror = () => { el.remove(); reject(new Error('Engine download failed')) }
    document.head.append(el)
  })
}

/** Commands sent before the engine has loaded wait in line. */
export function fairyPort(): EnginePort {
  let engine: FairyModule | null = null
  let closed = false
  const waiting: string[] = []
  const port: EnginePort = {
    post: (c) => { if (engine) engine.postMessage(toEngine(c)); else waiting.push(c) },
    onmessage: null, onerror: null,
    close: () => { closed = true; engine?.postMessage('quit') },
  }
  const start = async () => {
    await loadScript()
    const made = await window.Stockfish!({ locateFile: (f: string) => folder() + f })
    if (closed) return made.postMessage('quit')
    engine = made
    made.addMessageListener((l) => { for (const line of String(l).split('\n')) port.onmessage?.(fromEngine(line)) })
    waiting.splice(0).forEach((c) => made.postMessage(toEngine(c)))
  }
  start().catch(() => port.onerror?.())
  return port
}

const TRIED = 'o-co:isolate'
export const isolated = () => typeof window !== 'undefined' && window.crossOriginIsolated === true

/**
 * Makes the page able to run the engine. The first time this needs one reload, done before
 * anything is on screen. Resolves false when this browser cannot do it.
 */
export async function prepareIsolation(): Promise<boolean> {
  if (isolated()) return true
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return false
  let last = 0
  try { last = Number(sessionStorage.getItem(TRIED)) || 0 } catch { return false }
  // A reload that did not help must not turn into a loop.
  if (Date.now() - last < 60_000) return false
  try {
    const worker = navigator.serviceWorker.register(`${import.meta.env.BASE_URL}isolate.js`).then(() => navigator.serviceWorker.ready)
    await Promise.race([worker, new Promise((_, no) => setTimeout(() => no(new Error('slow')), 8000))])
    sessionStorage.setItem(TRIED, String(Date.now()))
    if (sessionStorage.getItem(TRIED) === null) return false
  } catch { return false }
  window.location.reload()
  return new Promise(() => {}) // the page is going away
}
