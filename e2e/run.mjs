// Drives the built app in Chromium: puzzles, bot, analysis, and a two-player room.
// Usage: npm run e2e [folder for screenshots]
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { startFake } from './fake-supabase.mjs'

const { chromium } = createRequire('/')('playwright')
const shots = process.argv[2]
const outDir = mkdtempSync(join(tmpdir(), 'o-co-e2e-'))
const built = spawnSync('npx', ['vite', 'build', '--outDir', outDir], { env: { ...process.env, VITE_SUPABASE_URL: 'http://localhost:4274', VITE_SUPABASE_KEY: 'test' }, encoding: 'utf8' })
assert.equal(built.status, 0, built.stderr)
const fake = await startFake(4274)
const server = await preview({ build: { outDir }, preview: { port: 4273, strictPort: true }, logLevel: 'silent' })
const base = 'http://localhost:4273/'
const browser = await chromium.launch()

async function open(opts = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...opts })
  const page = await context.newPage()
  page.problems = []
  page.on('pageerror', (e) => page.problems.push(e.message))
  page.setDefaultTimeout(12_000)
  return page
}
/** Clicks from-square then to-square, whichever way the board faces. */
async function move(page, uci) {
  const board = page.locator('.board-ground')
  const box = await board.boundingBox()
  const black = await board.evaluate((el) => el.classList.contains('orientation-black') || !!el.querySelector('.orientation-black'))
  const [w, h] = await page.locator('.board.xq').count() ? [9, 10] : [8, 8]
  const at = (sq) => {
    let x = sq.charCodeAt(0) - 97, y = 8 - Number(sq[1])
    if (h === 10) y++
    if (black) { x = w - 1 - x; y = h - 1 - y }
    return [box.x + (x + 0.5) * (box.width / w), box.y + (y + 0.5) * (box.height / h)]
  }
  await page.mouse.click(...at(uci.slice(0, 2)))
  await page.mouse.click(...at(uci.slice(2, 4)))
}
const shot = (page, name) => shots && page.screenshot({ path: join(shots, `${name}.png`) })
const saw = (page, text) => page.getByText(text).first().waitFor()

const tests = {
  async 'puzzle: wrong move, retry, solve, review queue'() {
    const page = await open()
    // Serve one known puzzle everywhere so the solution is certain.
    const row = ['000Zo', '4r3/1k6/pp3r2/1b2P2p/3R1p2/P1R2P2/1P4PP/6K1 w - - 0 35', 'e5f6 e8e1 g1f2 e1f1', 1363, [13]]
    await page.route('**/puzzles/*.json', (r) => r.fulfill({ json: r.request().url().endsWith('index.json') ? { themes: Array(14).fill('mateIn2'), buckets: { 1300: 1, 1200: 1 }, daily: 1, total: 1 } : [row] }))
    await page.goto(`${base}#/the-co/luyen`)
    await saw(page, 'Tìm nước tốt nhất')
    await page.waitForTimeout(900)
    await move(page, 'b5a4'); await saw(page, 'Chưa đúng')
    await move(page, 'e8e1'); await page.waitForTimeout(900)
    await move(page, 'e1f1'); await saw(page, 'Đúng rồi')
    await saw(page, /Điểm thế cờ -\d+/)
    await shot(page, 'puzzle')
    await page.goto(`${base}#/the-co`); await saw(page, 'Còn 1 bài'); await page.getByText('Ôn bài đã sai').click()
    await page.waitForTimeout(1000)
    await move(page, 'e8e1'); await page.waitForTimeout(900); await move(page, 'e1f1')
    await saw(page, 'Đúng rồi')
    await page.getByRole('button', { name: 'Bài tiếp theo' }).click()
    await saw(page, 'Hết bài cần ôn')
    return page
  },
  async 'puzzle library: real files load, themes and rush start'() {
    const page = await open({ viewport: { width: 375, height: 740 } })
    await page.goto(`${base}#/the-co/luyen?chu-de=mateIn2`); await saw(page, 'Tìm nước tốt nhất')
    await page.getByRole('button', { name: 'Gợi ý' }).click()
    await page.waitForSelector('square.hint')
    await page.goto(`${base}#/tinh-gio/3`); await page.getByRole('button', { name: 'Bắt đầu' }).click()
    await saw(page, 'bài đúng'); await shot(page, 'rush')
    return page
  },
  async 'bot: replies, hint, blunder warning, undo, resume, analysis'() {
    const page = await open()
    await page.goto(`${base}#/dau-may`)
    await page.getByRole('button', { name: 'Trắng', exact: true }).click()
    await page.getByRole('button', { name: '10 phút', exact: true }).click()
    await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
    await page.waitForTimeout(1500)
    await move(page, 'e2e4')
    await page.locator('.moves .mv').nth(1).waitFor()
    await page.getByRole('button', { name: 'Gợi ý' }).click(); await page.waitForSelector('square.hint')
    await page.waitForTimeout(1500)
    await page.reload()
    await page.locator('.moves .mv').nth(1).waitFor()
    await page.waitForTimeout(2000)
    // King walk into the centre: a clear blunder in nearly every position.
    for (const m of ['d1g4', 'g4g7', 'g4d7', 'g4e6', 'e1e2']) {
      await move(page, m); await page.waitForTimeout(2600)
      if (await page.getByText('Nước này hỏng').isVisible()) break
    }
    await saw(page, 'Nước này hỏng'); await shot(page, 'bot-warning')
    const before = await page.locator('.moves .mv').count()
    await page.getByRole('button', { name: 'Đi lại' }).first().click()
    await page.waitForTimeout(300)
    assert.equal(await page.locator('.moves .mv').count(), before - 1)
    await page.getByRole('button', { name: 'Đầu hàng' }).click(); await page.getByRole('button', { name: 'Chắc chắn đầu hàng?' }).click()
    await saw(page, 'Bạn thua')
    await page.getByRole('button', { name: 'Phân tích ván này' }).click()
    await page.locator('.summary').waitFor(); await page.waitForTimeout(1200); await shot(page, 'analysis')
    await page.goto(`${base}#/ho-so`); await saw(page, /Chính xác/)
    return page
  },
  async 'analysis: PGN import, bad input, stepping'() {
    const page = await open({ viewport: { width: 375, height: 740 }, colorScheme: 'dark' })
    await page.goto(`${base}#/phan-tich`)
    await page.fill('textarea', 'xin chào'); await page.getByRole('button', { name: 'Phân tích', exact: true }).click(); await saw(page, 'Không đọc được')
    await page.fill('textarea', '[White "An"]\n[Black "Binh"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6?? 4. Qxf7# 1-0')
    await page.getByRole('button', { name: 'Phân tích', exact: true }).click()
    await page.locator('.summary').waitFor()
    await page.getByRole('button', { name: /^Nf6/ }).click(); await saw(page, 'hỏng nặng'); await page.waitForTimeout(800); await shot(page, 'analysis-phone')
    return page
  },
  async 'bot: engine download fails, then retry works; damaged links open'() {
    const page = await open()
    await page.route('**/engine/*.js', (r) => r.abort())
    await page.goto(`${base}#/dau-may`)
    await page.getByRole('button', { name: 'Trắng', exact: true }).click()
    await page.getByRole('button', { name: 'Đấu tính điểm' }).click()
    await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
    await move(page, 'e2e4')
    await saw(page, 'Máy chơi không khởi động được')
    await page.unroute('**/engine/*.js')
    await page.getByRole('button', { name: 'Thử lại' }).click()
    await page.locator('.moves .mv').nth(1).waitFor()
    await page.goto(`${base}#/the-co/%`); await saw(page, 'Giải bài tiếp theo')
    await page.goto(`${base}#/phan-tich?fen=${encodeURIComponent('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1')}`); await saw(page, 'Không mở được ván này')
    page.problems.length = 0 // the blocked download itself is reported as a page error
    return page
  },
  async 'rush: a network drop pauses loading, not the run'() {
    const page = await open()
    let fail = true
    await page.route('**/puzzles/*.json', (r) => (fail ? r.abort() : r.continue()))
    await page.goto(`${base}#/tinh-gio/3`); await page.getByRole('button', { name: 'Bắt đầu' }).click()
    await saw(page, 'Đang thử lại…')
    assert.equal(await page.locator('.rush').count(), 0, 'clock must not start without a puzzle')
    fail = false
    await page.locator('.rush').waitFor(); assert.equal(await page.getByText('Đang thử lại…').count(), 0)
    return page
  },
  async 'online: nameless host with Black, clock while offline, way back in'() {
    const a = await open(), b = await open()
    await a.goto(`${base}#/ban-be`)
    await a.getByRole('button', { name: 'Đen', exact: true }).click(); await a.getByRole('button', { name: 'Tạo phòng' }).click()
    const link = await a.locator('.link-box').inputValue()
    await b.goto(link); await saw(b, /cầm quân Trắng/); await b.getByRole('button', { name: 'Vào chơi' }).click()
    await b.waitForSelector('.orientation-white'); await a.waitForSelector('.orientation-black')
    await move(b, 'e2e4'); await a.locator('.moves .mv').nth(0).waitFor(); await move(a, 'e7e5'); await b.locator('.moves .mv').nth(1).waitFor()
    await b.goto(`${base}#/ban-be`); await b.getByText('Quay lại ván đang chơi').click(); await b.locator('.moves .mv').nth(1).waitFor()
    await b.waitForTimeout(1500)
    // Drop only this player's connection: their clock must keep falling after the move.
    await b.route('**/rpc/*', (r) => r.abort())
    await move(b, 'g1f3'); await saw(b, 'Mất kết nối')
    const clock = async () => { const [m, s] = (await b.locator('.clock.on').innerText()).split(':').map(Number); return m * 60 + s }
    const first = await clock(); await b.waitForTimeout(2200); assert.ok(await clock() < first, 'clock froze while offline')
    await b.unroute('**/rpc/*'); await a.locator('.moves .mv').nth(2).waitFor()
    return b
  },
  async 'online: invite, play, lost connection, reload, draw, rematch, mate'() {
    const a = await open(), b = await open({ viewport: { width: 375, height: 740 }, hasTouch: true })
    await a.goto(`${base}#/ban-be`)
    await a.fill('input >> nth=0', 'An')
    await a.getByRole('button', { name: 'Trắng', exact: true }).click(); await a.getByRole('button', { name: 'Tạo phòng' }).click()
    const link = await a.locator('.link-box').inputValue(); await shot(a, 'invite')
    await b.goto(link); await saw(b, 'An mời bạn chơi'); await saw(b, /cầm quân Đen/)
    await b.fill('input', 'Bình'); await b.getByRole('button', { name: 'Vào chơi' }).click()
    await saw(a, 'Bình')
    const count = (p, n) => p.waitForFunction((n) => document.querySelectorAll('.moves .mv').length === n, n)
    await move(a, 'f2f3'); await count(b, 1); await move(b, 'e7e5'); await count(a, 2)
    // Server drops: the move must survive and arrive once it is back.
    fake.state.down = true
    await move(a, 'a2a3'); await saw(a, 'Mất kết nối'); await count(a, 3)
    fake.state.down = false
    await count(b, 3)
    await b.reload(); await count(b, 3); await shot(b, 'room-phone')
    const c = await open(); await c.goto(link); await saw(c, 'Bạn đang xem'); await c.context().close()
    await a.getByRole('button', { name: 'Xin hòa' }).click(); await b.getByRole('button', { name: 'Đồng ý hòa' }).click()
    await saw(a, 'hai bên đồng ý hòa')
    await a.getByRole('button', { name: 'Đấu lại, đổi màu' }).click(); await b.getByRole('button', { name: 'Nhận lời đấu lại' }).click()
    await a.waitForFunction((old) => location.href !== old && document.querySelector('.orientation-black'), link)
    await b.waitForFunction((old) => location.href !== old && document.querySelector('.orientation-white'), link)
    await count(b, 0)
    const game = [[b, 'f2f3'], [a, 'e7e5'], [b, 'g2g4'], [a, 'd8h4']]
    for (const [i, [who, m]] of game.entries()) { await move(who, m); await count(who === a ? b : a, i + 1) }
    await saw(a, 'Bạn thắng'); await saw(b, 'Bạn thua'); await shot(a, 'room-mate')
    await a.goBack(); await saw(a, 'Tạo phòng'); assert.notEqual(a.url(), link, 'Back must not bounce through the old room')
    assert.deepEqual(b.problems, [])
    return a
  },
  async 'xiangqi puzzle: wrong move, retry, solve, own review queue'() {
    const page = await open({ serviceWorkers: 'block' }) // the worker's own requests would skip the canned puzzle
    // One rook holds the row below the general, the other mates on the back row.
    const row = ['xt', '3k5/R8/9/1R7/9/9/9/9/8p/4K4 b - - 0 1', 'i1h1 b6b9', 800, [0]]
    await page.route('**/puzzles-xq/*.json', (r) => r.fulfill({ json: r.request().url().endsWith('index.json') ? { themes: ['mateIn1'], buckets: { 800: 1, 1200: 1 }, daily: 1, total: 1 } : [row] }))
    await page.goto(`${base}#/co-tuong/the-co/luyen`)
    await saw(page, 'Tìm nước tốt nhất'); await page.waitForTimeout(900)
    await move(page, 'a8a9'); await saw(page, 'Chưa đúng'); await page.waitForTimeout(300)
    await move(page, 'b6b9'); await saw(page, 'Đúng rồi'); await shot(page, 'xq-puzzle')
    await page.goto(`${base}#/the-co`); await saw(page, 'Chưa có bài nào')
    await page.getByRole('button', { name: 'Cờ tướng' }).click(); await saw(page, 'Còn 1 bài')
    return page
  },
  async 'xiangqi bot: loads after isolating, plays, hints, warns, undoes, resumes, analyses'() {
    const page = await open()
    await page.goto(base); await page.getByRole('button', { name: 'Cờ tướng' }).click()
    await page.getByRole('link', { name: 'Đấu máy' }).click()
    await page.getByRole('button', { name: 'Đỏ', exact: true }).click()
    await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
    await page.locator('.xq .live').waitFor()
    assert.ok(await page.evaluate(() => crossOriginIsolated), 'page must be isolated for the engine')
    await move(page, 'h2e2'); await page.locator('.moves .mv').nth(1).waitFor()
    assert.equal(await page.locator('.moves .mv').first().innerText(), 'P2-5')
    await page.getByRole('button', { name: 'Gợi ý' }).click(); await page.waitForSelector('.xq-mark')
    await page.waitForTimeout(800); await page.reload(); await page.locator('.moves .mv').nth(1).waitFor(); await page.waitForTimeout(1200)
    // Throw the cannon, then a rook, at guarded pieces until the warning shows.
    for (const m of ['e2e6', 'b2b9', 'e6e7', 'a0a2', 'a2d2', 'd2d9']) {
      await move(page, m); await page.waitForTimeout(2600)
      if (await page.getByText('Nước này hỏng').isVisible()) break
    }
    await saw(page, 'Nước này hỏng'); await shot(page, 'xq-bot')
    const before = await page.locator('.moves .mv').count()
    await page.getByRole('button', { name: 'Đi lại' }).first().click(); await page.waitForTimeout(300)
    assert.equal(await page.locator('.moves .mv').count(), before - 1)
    await page.getByRole('button', { name: 'Đầu hàng' }).click(); await page.getByRole('button', { name: 'Chắc chắn đầu hàng?' }).click()
    await saw(page, 'Bạn thua'); await page.getByRole('button', { name: 'Phân tích ván này' }).click()
    await page.locator('.summary').waitFor(); await page.waitForTimeout(1200); await shot(page, 'xq-analysis')
    await page.goto(`${base}#/ho-so`); await saw(page, 'Chưa có ván nào')
    await page.goto(`${base}#/co-tuong/ho-so`); await saw(page, /Chính xác/)
    await page.getByRole('button', { name: 'Chữ Việt' }).click(); await page.goto(`${base}#/co-tuong/dau-may`)
    return page
  },
  async 'xiangqi without service workers: engine says why, puzzles still work'() {
    const page = await open({ serviceWorkers: 'block' })
    await page.goto(`${base}#/co-tuong/the-co/luyen`); await saw(page, 'Tìm nước tốt nhất')
    await page.goto(`${base}#/co-tuong/dau-may`); await saw(page, 'Chưa bật được máy cờ tướng'); await shot(page, 'xq-unsupported')
    return page
  },
  async 'two games side by side: Back, other tabs, last game, second tap, narrow phone'() {
    const page = await open({ viewport: { width: 320, height: 640 } })
    await page.goto(`${base}#/`); await saw(page, 'Bài hôm nay')
    const game = (p, id) => p.waitForFunction((id) => document.documentElement.dataset.sport === id, id)
    await page.getByRole('button', { name: 'Cờ tướng' }).click(); await game(page, 'xiangqi')
    await page.goBack(); await game(page, 'chess')
    const other = await page.context().newPage(); await other.goto(`${base}#/co-tuong/the-co`); await game(other, 'xiangqi')
    await page.waitForTimeout(500); assert.equal(await page.evaluate(() => document.documentElement.dataset.sport), 'chess', 'another tab must not switch this one')
    await other.close()
    const fresh = await page.context().newPage(); await fresh.goto(base); await game(fresh, 'xiangqi')
    await fresh.goto(`${base}#/co-tuong/the-co/luyen`); await saw(fresh, 'Tìm nước tốt nhất'); await fresh.waitForTimeout(900)
    const mine = await fresh.getByText(/^Tìm nước tốt nhất cho Đỏ/).count() ? 'red' : 'black'
    const spot = await fresh.locator(`.xq-piece.${mine}`).first().boundingBox()
    const tap = () => fresh.mouse.click(spot.x + spot.width / 2, spot.y + spot.height / 2)
    await tap(); await fresh.locator('.xq-piece.picked').waitFor(); await tap(); await fresh.waitForTimeout(200)
    assert.equal(await fresh.locator('.xq-piece.picked, .xq-dest').count(), 0, 'a second tap lets go')
    await fresh.close()
    for (const path of ['', 'the-co', 'dau-may', 'ban-be', 'phan-tich', 'ho-so', 'co-tuong', 'co-tuong/dau-may', 'co-tuong/ho-so']) {
      await page.goto(`${base}#/${path}`); await page.waitForTimeout(350)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} is wider than a 320px phone`)
    }
    return page
  },
  async 'xiangqi online: chess-looking link, play on a phone, mate, rematch'() {
    const a = await open(), b = await open({ viewport: { width: 375, height: 740 }, hasTouch: true })
    await a.goto(`${base}#/co-tuong/ban-be`)
    await a.getByRole('button', { name: 'Đỏ', exact: true }).click(); await a.getByRole('button', { name: 'Tạo phòng' }).click()
    const link = await a.locator('.link-box').inputValue()
    assert.match(link, /#\/co-tuong\/phong\//)
    // A link that lost its prefix still opens the right game.
    await b.goto(link.replace('co-tuong/', '')); await saw(b, /cầm quân Đen/); await b.getByRole('button', { name: 'Vào chơi' }).click()
    await b.locator('.xq .orientation-black').waitFor()
    const count = (p, n) => p.waitForFunction((n) => document.querySelectorAll('.moves .mv').length === n, n)
    // Double cannon down the middle file.
    const game = ['h2e2', 'a9a8', 'e2e6', 'a8a9', 'b2b4', 'a9a8', 'b4e4']
    for (const [i, m] of game.entries()) { const me = i % 2 ? b : a; await move(me, m); await count(me === a ? b : a, i + 1); if (i === 3) await shot(b, 'xq-room-phone') }
    await saw(a, 'Bạn thắng'); await saw(b, 'Bạn thua'); await shot(a, 'xq-room')
    await a.getByRole('button', { name: 'Đấu lại, đổi màu' }).click(); await b.getByRole('button', { name: 'Nhận lời đấu lại' }).click()
    await a.waitForFunction((old) => location.href !== old && document.querySelector('.xq .orientation-black'), link)
    assert.deepEqual(b.problems, [])
    return a
  },
}

const only = process.env.ONLY
const results = await Promise.all(Object.entries(tests).filter(([n]) => !only || n.includes(only)).map(async ([name, run]) => {
  const t = Date.now()
  try {
    const page = await run()
    assert.deepEqual(page.problems, [])
    console.log(`ok    ${name} (${((Date.now() - t) / 1000).toFixed(1)}s)`)
    return true
  } catch (e) {
    if (shots) await Promise.all(browser.contexts().flatMap((c) => c.pages()).map((p, i) => p.screenshot({ path: join(shots, `failed-${i}.png`) }).catch(() => {})))
    console.log(`FAIL  ${name}\n${String(e.stack ?? e).split('\n').slice(0, 14).join('\n')}`)
    for (const c of browser.contexts()) for (const p of c.pages()) if (p.problems?.length) console.log('  page error:', p.problems)
    return false
  }
}))
await browser.close(); await server.close(); fake.close()
process.exit(results.every(Boolean) ? 0 : 1)
