// The two engines the app ships, for checking lessons: Stockfish in node, Fairy-Stockfish in Chromium,
// because its build needs a browser.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const parse = (l) => {
  const m = /^info depth (\d+) .*multipv (\d+) .*?score (cp|mate) (-?\d+).* pv (.+)$/.exec(l)
  return m && !l.includes('bound') ? { n: +m[2], depth: +m[1], cp: m[3] === 'cp' ? +m[4] : null, mate: m[3] === 'mate' ? +m[4] : null, pv: m[5].trim().split(' ') } : null
}
class Asked {
  lines = []; done = null
  hear(l) { const i = parse(l); if (i) this.lines[i.n - 1] = i; if (l.startsWith('bestmove')) this.done?.(this.lines.filter(Boolean)) }
  ask(fen, moves, go, multipv) {
    this.lines = []
    this.send(`setoption name MultiPV value ${multipv}`); this.send(`position ${fen ? `fen ${fen}` : 'startpos'} moves ${moves.join(' ')}`)
    return new Promise((r) => { this.done = r; this.send(`go ${go}`) })
  }
}

export async function chessEngine() {
  const p = spawn(process.execPath, [createRequire(import.meta.url)('stockfish').findEngine('lite-single')], { stdio: ['pipe', 'pipe', 'ignore'] }), e = new Asked()
  let buf = ''
  p.stdout.on('data', (d) => { buf += d; const parts = buf.split('\n'); buf = parts.pop(); parts.forEach((l) => e.hear(l.trim())) })
  e.send = (c) => p.stdin.write(c + '\n')
  e.close = () => p.kill()
  return e
}

export async function xiangqiEngine() {
  const { chromium } = createRequire('/')('playwright'), { preview } = await import('vite')
  const server = await preview({ preview: { port: 4290, strictPort: false }, logLevel: 'silent' }), browser = await chromium.launch(), page = await browser.newPage(), e = new Asked()
  await page.goto(`${server.resolvedUrls.local[0]}#/co-tuong/dau-may`)
  await page.waitForFunction(() => window.crossOriginIsolated, null, { timeout: 20_000 })
  await page.waitForTimeout(500)
  await page.exposeFunction('hear', (l) => l.split('\n').forEach((x) => e.hear(x.replace(/\b([a-i])(10|[1-9])([a-i])(10|[1-9])\b/g, (_, a, b, c, d) => `${a}${b - 1}${c}${d - 1}`).trim())))
  await page.evaluate(async () => {
    if (!window.Stockfish) await new Promise((r) => { const s = document.createElement('script'); s.src = '/engine/fairy/stockfish.js'; s.onload = r; document.head.append(s) })
    window.sf = await window.Stockfish({ locateFile: (f) => '/engine/fairy/' + f }); window.sf.addMessageListener((l) => window.hear(String(l)))
  })
  let queue = Promise.resolve()
  e.send = (c) => {
    const at = c.indexOf(' moves '), text = at < 0 ? c : c.slice(0, at) + c.slice(at).replace(/\b([a-i])(\d)([a-i])(\d)\b/g, (_, a, b, d, f) => `${a}${+b + 1}${d}${+f + 1}`)
    queue = queue.then(() => page.evaluate((t) => window.sf.postMessage(t), text))
  }
  e.close = async () => { await browser.close(); await server.close() }
  e.send('uci'); e.send('setoption name UCI_Variant value xiangqi')
  return e
}
