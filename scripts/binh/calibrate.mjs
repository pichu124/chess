// Works out which hands of Bài binh a player usually meets (src/lib/binhMet.ts), then lets the machines play each other.
// Usage: node scripts/binh/calibrate.mjs [hands] ; with "learn" as second word it prints new ones first.
import { createServer } from 'vite'
const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } })
const { PAY, arrange, dealCards, metAs, readMet, settle, whiteOf } = await server.ssrLoadModule('/src/lib/binh.ts'), { MET } = await server.ssrLoadModule('/src/lib/binhMet.ts')
const hands = Number(process.argv[2] ?? 1500)
let met = MET && readMet(MET)
if (process.argv[3] === 'learn') {
  // Each time the hands are laid out against those of the time before, starting with a beginner's.
  const learn = (n, level, from) => { let out = ''; while (out.length < n * 13) { const [cards] = dealCards(1); if (!whiteOf(cards)) out += metAs(arrange(cards, level, PAY, from)) } return out }
  let text = learn(300, 1, [])
  for (let i = 0; i < 3; i++) text = learn(300, 2, readMet(text))
  text = learn(2500, 2, readMet(text)); met = readMet(text)
  console.log(text)
}
for (const [a, b] of [[1, 2]]) {
  let sum = 0, squares = 0, won = 0, time = 0
  for (let i = 0; i < hands; i++) {
    const [x, y] = dealCards(2), t = performance.now(), n = settle([arrange(x, a, PAY, met), arrange(y, b, PAY, met)]).net[1]
    time += performance.now() - t; sum += n; squares += n * n; won += n > 0 ? 1 : 0
  }
  const mean = sum / hands
  console.log(`${b} against ${a}: ${mean.toFixed(2)} ± ${(2 * Math.sqrt((squares / hands - mean * mean) / hands)).toFixed(2)} a hand, ahead in ${(100 * won / hands).toFixed(0)}%, ${(time / hands / 2).toFixed(0)} ms each`)
}
await server.close()
