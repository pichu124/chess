// Drives the built app in Chromium: puzzles, bot, analysis, and a two-player room.
// Usage: npm run e2e [folder for screenshots]
import { Chess } from 'chess.js'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { preview } from 'vite'
import { Race, chooseStep, turnOf } from '../src/lib/horses.ts'
import { fakeRealtime } from './fake-realtime.mjs'
import { startFake } from './fake-supabase.mjs'

const { chromium } = createRequire('/')('playwright')
const shots = process.argv[2]
/** PART=1/3 runs the first of three shares of the scenarios. Each share has ports of its own, so two can run side by side. */
const [share, shares] = (process.env.PART ?? '1/1').split('/').map(Number), port = 4271 + share * 2
const outDir = mkdtempSync(join(tmpdir(), 'o-co-e2e-'))
const built = spawnSync('npx', ['vite', 'build', '--outDir', outDir], { env: { ...process.env, VITE_SUPABASE_URL: `http://localhost:${port + 1}`, VITE_SUPABASE_KEY: 'test' }, encoding: 'utf8' })
assert.equal(built.status, 0, built.stderr)
const fake = await startFake(port + 1)
const server = await preview({ build: { outDir }, preview: { port, strictPort: true }, logLevel: 'silent' })
const base = `http://localhost:${port}/`
// The pretend microphone beeps once a second, and every page may use it.
const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })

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
/** Where a cell or a wall of the wall game is on screen. */
async function spot(page, name) {
  await page.locator('.wl.live').scrollIntoViewIfNeeded()
  const box = await page.locator('.wl').boundingBox()
  const black = await page.locator('.wl.orientation-black').count() > 0
  const size = 9 * 10 + 8 * 2.6 + 4.8, wall = name.length === 3
  let x = 2.4 + (name.charCodeAt(0) - 97) * 12.6 + (wall ? 11.3 : 5), y = size - (2.4 + (Number(name[1]) - 1) * 12.6 + (wall ? 11.3 : 5))
  if (black) { x = size - x; y = size - y }
  // Four at the table: the board can also stand on column a or on column i.
  if (await page.locator('.wl.orientation-left').count()) [x, y] = [y, size - x]
  else if (await page.locator('.wl.orientation-right').count()) [x, y] = [size - y, x]
  return [box.x + (x / size) * box.width, box.y + (y / size) * box.height]
}
/** Aims at one half of a wall, as a finger would. */
async function tapGap(page, wall) {
  const [x, y] = await spot(page, wall), off = (await page.locator('.wl').boundingBox()).width * .035
  const flat = (wall[2] === 'h') === !await page.locator('.wl.orientation-left, .wl.orientation-right').count()
  await page.mouse.click(flat ? x + off : x, flat ? y : y + off)
}
const step = async (page, cell) => page.mouse.click(...await spot(page, cell))
async function build(page, wall) { await tapGap(page, wall); await page.getByRole('button', { name: 'Đặt tường', exact: true }).click() }
/** Plays a move against the machine: either the app warns or the machine answers. A move that is no longer legal does neither. */
async function warned(page, uci) {
  const n = await page.locator('.moves .mv').count()
  await move(page, uci)
  try { await page.waitForFunction((n) => document.querySelectorAll('.moves .mv').length > n, n, { timeout: 1500 }) } catch { return false }
  await page.waitForFunction((n) => document.body.innerText.includes('Nước này hỏng') || document.querySelectorAll('.moves .mv').length >= n + 2, n, { timeout: 6000 }).catch(() => {})
  await page.waitForTimeout(400)
  return page.getByText('Nước này hỏng').isVisible()
}
/** Where a cell of the caro paper is on screen; row 1 is at the bottom for everyone. */
async function ink(page, cell) {
  await page.locator('.ca.board-ground').scrollIntoViewIfNeeded()
  const box = await page.locator('.ca.board-ground').boundingBox(), size = 158.4
  return [box.x + ((6 + (cell.charCodeAt(0) - 97) * 10 + 5) / size) * box.width, box.y + ((2.4 + (15 - Number(cell.slice(1))) * 10 + 5) / size) * box.height]
}
const pen = async (page, cell) => page.mouse.click(...await ink(page, cell))
const stone = (page, cell) => page.locator(`[data-stone="${cell}"]`).waitFor()
/** Sows a cell of the yard; `m` is written like in the app, "3r". */
async function sow(page, m) {
  const c = Number(m.slice(0, -1)), to = (c + (m.endsWith('r') ? 1 : -1))
  await page.getByRole('button', { name: new RegExp(`^Ô ${c}, `) }).click({ timeout: 25_000 })
  await page.getByRole('button', { name: `Rải về phía ${to === 0 || to === 11 || (c === 5 && to === 6) || (c === 6 && to === 5) ? 'ô quan' : `ô ${to}`}`, exact: true }).click()
}
const won = (page, side, n) => page.locator(`[data-score="${side}"]`).getByText(n, { exact: true }).waitFor({ timeout: 25_000 })
const pickSport = async (page, name) => { await page.getByRole('button', { name: /^Đổi môn/ }).click(); await page.locator('#sport-list').getByRole('button', { name }).click() }
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
const shot = (page, name) => shots && page.screenshot({ path: join(shots, `${name}.png`) })
/** The host of a room for two begins the game once somebody has come. */
const start = (host) => host.getByRole('button', { name: 'Bắt đầu ván' }).click()
/** The host lets in whoever has asked first. */
const admit = (host) => host.locator('.ask-bar').getByRole('button', { name: 'Đồng ý' }).click()
const saw = (page, text) => page.getByText(text).first().waitFor()

const live = (page) => page.locator('.wl.live').waitFor({ timeout: 25_000 })
/** Where a pawn stands on screen, in cells from the left and from the bottom. */
const stands = (page, pawn) => page.evaluate((pawn) => {
  const b = document.querySelector('.wl').getBoundingClientRect(), p = document.querySelector(`[data-pawn="${pawn}"] .body`).getBoundingClientRect()
  return [Math.floor(((p.x + p.width / 2 - b.x) / b.width) * 9), 8 - Math.floor(((p.y + p.height / 2 - b.y) / b.height) * 9)]
}, pawn)

/** Four at the table, the second to sit one step from home and everybody else far away. */
const NEAR = ['b5', 'e8', 'i6', 'e2', 'c5', 'e9', 'i7', 'e1', 'd5', 'e8', 'i6', 'e2', 'e5', 'e9', 'i7', 'e1', 'f5', 'e8', 'i6', 'e2', 'g5', 'e9', 'i7', 'e1', 'h5', 'e8', 'i6', 'e2']
/** The move an arrow on a chess board shows, seen from White. */
const arrow = async (page) => {
  const l = page.locator('cg-container svg.cg-shapes line, svg.cg-shapes line').first(); await l.waitFor({ state: 'attached' })
  const at = await l.evaluate((e) => ['x1', 'y1', 'x2', 'y2'].map((k) => Number(e.getAttribute(k))))
  const sq = (x, y) => String.fromCharCode(97 + Math.round(x + 3.5)) + (Math.round(3.5 - y) + 1)
  return sq(at[0], at[1]) + sq(at[2], at[3])
}

/** Plays a cell of Cờ lật once it is on offer. */
const flip = (page, cell) => page.locator(`button[data-cell="${cell}"]`).click({ timeout: 25_000 })
const disc = (page, cell, side) => page.locator(`[data-cell="${cell}"][data-disc="${side}"]`).waitFor()
/** One puzzle of Cờ lật. */
const FLIP_ROW = ['f1rq9r8c', '1oooooo1/o1oxxo2/oxxoxxoo/oxxxooxo/ooxxooxo/oxxxoxoo/oxxxxo1o/ooooooo1 b', 'g7 h8 b2 h2', 808, [0], 'g2 h1 pass a1']

/** One puzzle of Ô ăn quan, so that the answer is known. */
const QUAN_ROW = { fen: '0,0,1,1,0,8,0,1,0,1,0,0 33 25 b', moves: ['9r', '3r'], rest: [], wrong: '3l' }

const tests = {
  async 'caro alone: a machine game taken up again, puzzles, analysis, every page on a small phone'() {
    const page = await open()
    await page.goto(base); await pickSport(page, /Cờ caro/)
    await page.goto(`${base}#/co-caro/dau-may`); await page.getByRole('button', { name: 'X', exact: true }).click(); await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
    await pen(page, 'h8'); await page.waitForFunction(() => document.querySelectorAll('.moves .mv').length === 2)
    await page.reload(); await stone(page, 'h8'); await shot(page, 'caro-bot')
    await page.evaluate(() => localStorage.setItem('o-co:caro:v1', JSON.stringify({ games: [{ id: 'g1', at: new Date().toISOString(), kind: 'bot', moves: ['h8', 'h9', 'a1', 'i9', 'a3', 'j9', 'o15', 'k9', 'o13', 'l9'], white: 'Bạn', black: 'Máy (dễ)', me: 'w', result: '0-1', reason: 'five', rated: true, level: 1 }] })))
    await page.goto(`${base}#/co-caro/ho-so`); await page.reload(); await shot(page, 'caro-profile'); await page.getByRole('link', { name: /Bạn thua/ }).click()
    await page.locator('.wingraph').waitFor({ timeout: 40_000 }); await saw(page, 'Độ chính xác'); await page.locator('.moves .mv').nth(6).click()
    await page.locator('.verdict').waitFor(); assert.match(await page.locator('.verdict').innerText(), /o15: (chưa chính xác|sai lầm|hỏng nặng)/); await page.locator('.lines li').first().waitFor(); await shot(page, 'caro-analysis')
    await page.goto(`${base}#/co-caro/phan-tich`); await page.locator('textarea').fill('1. h8 h9 2. a1 i9'); await page.getByRole('button', { name: 'Phân tích', exact: true }).click()
    await page.locator('.wingraph').waitFor({ timeout: 40_000 }); assert.equal(await page.locator('.moves .mv').count(), 4)
    // The library is stood in for by one puzzle, so the answer is known.
    const row = ['ca', 'f4,h4,f5,i5,e6,h8,j8,k10 g5,f6,h6,k6,i7,k7,k8,k9 w', 'k5 j7', 900, [0], 'l7 i6 l9 j6 l6 g6']
    await page.route('**/puzzles-caro/*.json', (r) => r.fulfill({ json: r.request().url().includes('index') ? { themes: ['fourThree'], buckets: { 900: 1 }, daily: 1, total: 1 } : [row] }))
    await page.evaluate(() => localStorage.removeItem('o-co:caro:v1')); await page.reload()
    await page.goto(`${base}#/co-caro/the-co/luyen`); await saw(page, 'Chỉ một ô đúng'); await stone(page, 'k5'); await page.waitForTimeout(400)
    await pen(page, 'a15'); await saw(page, 'Chưa đúng'); await page.getByRole('button', { name: 'Gợi ý' }).click(); await page.getByRole('button', { name: 'Gợi ý' }).click(); await shot(page, 'caro-puzzle')
    await pen(page, 'j7'); await saw(page, 'Đúng rồi'); await page.getByRole('button', { name: 'Xem đoạn về đích' }).click(); await stone(page, 'g6')
    await page.goto(`${base}#/co-caro/the-co/on-tap`); await saw(page, 'Còn 1 bài')
    await page.setViewportSize({ width: 320, height: 568 })
    for (const p of ['', '/hoc-choi', '/the-co', '/the-co/moi-ngay', '/tinh-gio/3', '/dau-may', '/ban-be', '/phan-tich', '/ho-so']) { await page.goto(`${base}#/co-caro${p}`); await page.waitForTimeout(150); assert.equal(await wide(page), false, p) }
    return page
  },
  async 'lessons: an opening shown then by heart, an endgame with a slip taken back'() {
    const page = await open()
    await page.goto(`${base}#/the-co`); await page.getByRole('link', { name: /Bài học/ }).click(); await page.getByRole('link', { name: /Chặn chiếu hết 4 nước/ }).click()
    const mine = ['e7e5', 'b8c6', 'g7g6', 'g8f6', 'f8g7']
    const count = (n) => page.waitForFunction((n) => (document.querySelector('.line')?.innerText.replace(/\d+\./g, '').trim().split(/\s+/).filter(Boolean).length ?? 0) >= n, n)
    for (const [i, m] of mine.entries()) { await count(2 * i + 1); await saw(page, /^Đi /); await move(page, m); await count(2 * i + 2) }
    await page.getByRole('button', { name: 'Tự đi lại' }).click(); await count(1); await saw(page, 'Đen đi gì tiếp?')
    await move(page, 'a7a6'); await saw(page, 'Bài này đi nước khác'); await page.getByRole('button', { name: 'Gợi ý' }).click(); await saw(page, /^Đi /); await shot(page, 'lesson-opening')
    // One slip is told once, not for the rest of the lesson.
    for (const [i, m] of mine.entries()) { await count(2 * i + 1); if (i) await saw(page, 'Đen đi gì tiếp?'); await move(page, m); await count(2 * i + 2) }
    await saw(page, 'Xong bài này'); await page.getByRole('link', { name: 'Tất cả bài học' }).click(); await saw(page, 'Đã học xong')
    await page.getByRole('link', { name: /Vua và Hậu/ }).click()
    await move(page, 'd1d4'); await saw(page, 'Nước này làm hỏng thế cờ')
    // Starting over while the machine thinks really starts over.
    await page.waitForTimeout(300); await move(page, 'd1d7'); await page.getByRole('button', { name: 'Làm lại từ đầu' }).click(); await page.waitForTimeout(1500)
    assert.equal(await page.getByRole('button', { name: 'Làm lại từ đầu' }).count(), 0); await saw(page, 'Bạn cầm Trắng')
    for (let i = 0; i < 30 && !await page.getByText('Xong bài này').isVisible(); i++) {
      await page.getByRole('button', { name: 'Chỉ một nước' }).click()
      await move(page, await arrow(page))
      await page.waitForFunction(() => document.body.innerText.includes('Xong bài này') || document.querySelector('.btn:not([disabled])')?.innerText === 'Chỉ một nước')
      await page.waitForTimeout(250)
    }
    await saw(page, 'Xong bài này'); await shot(page, 'lesson-endgame')
    return page
  },
  async 'own games: missed moves become exercises, solved ones are put away'() {
    const page = await open({ viewport: { width: 390, height: 844 } })
    const moves = ['h8', 'h9', 'a1', 'i9', 'a3', 'j9', 'o15', 'k9', 'o13', 'l9']
    await page.goto(base); await page.evaluate((moves) => localStorage.setItem('o-co:caro:v1', JSON.stringify({ games: [{ id: 'g1', at: new Date().toISOString(), kind: 'friend', moves, white: 'Bạn', black: 'Bình', me: 'w', result: '0-1', reason: 'five', rated: false }] })), moves)
    // No machine, no claim that the games were fine.
    await page.route('**/caroWorker*', (r) => r.abort())
    await page.goto(`${base}#/co-caro/the-co`); await page.reload(); await page.getByRole('link', { name: /Ván của bạn/ }).click()
    await saw(page, 'Chưa soát được ván của bạn'); await page.unroute('**/caroWorker*'); await page.getByRole('button', { name: 'Thử lại' }).click()
    await saw(page, 'Ở đây bạn đã bỏ lỡ một nước hay hơn'); await saw(page, 'Ván với Bình'); await page.waitForTimeout(700); await shot(page, 'own-phone')
    const left = await page.evaluate(() => JSON.parse(localStorage.getItem('o-co:caro:v1')).own)
    assert.ok(left.length >= 1)
    const [first] = left
    await pen(page, 'o1'); await pen(page, 'o1'); await saw(page, 'Chưa đúng')
    await page.getByRole('button', { name: 'Xem lời giải' }).click(); await saw(page, `Trong ván bạn đã đi ${first.played}`)
    await page.getByRole('button', { name: 'Bài tiếp theo' }).click(); await saw(page, 'Ở đây bạn đã bỏ lỡ'); await page.waitForTimeout(800)
    const now = await page.evaluate(() => JSON.parse(localStorage.getItem('o-co:caro:v1')).own)
    assert.equal(now.at(-1).id, first.id)
    await pen(page, now[0].moves[1]); await pen(page, now[0].moves[1]); await saw(page, 'Đúng rồi')
    assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('o-co:caro:v1')).own)).length, left.length - 1)
    return page
  },
  async 'walls for four: two against two with machines, saved, and looked at again'() {
    const page = await open()
    await page.goto(`${base}#/vuot-tuong/dau-may/4`); await page.getByRole('button', { name: /2 đấu 2/ }).click(); await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
    await saw(page, 'đồng đội'); await live(page)
    await page.evaluate((moves) => localStorage.setItem('o-co:walls:four', JSON.stringify({ level: 1, me: 1, teams: true, turnMs: 30000, id: 'x', first: 1, moves })), NEAR)
    await page.reload(); await live(page); await saw(page, 'đồng đội'); await shot(page, 'teams-bot')
    await step(page, 'i5'); await saw(page, /đội/i); await page.getByRole('link', { name: 'Xem lại ván' }).click()
    await page.waitForURL(/ho-so\/4\/x/); await page.getByRole('button', { name: 'Tiến một nước' }).click(); await page.locator('.four-moves [aria-current]').waitFor(); await shot(page, 'teams-replay')
    await page.goto(`${base}#/vuot-tuong/ho-so`); await page.getByRole('heading', { name: 'Bàn 4 người' }).waitFor(); await page.getByRole('link', { name: /Đội bạn thắng/ }).waitFor()
    return page
  },
  async 'walls for four: three machines, walls from the side, take back, resume, win'() {
    const page = await open({ viewport: { width: 390, height: 844 } })
    await page.goto(`${base}#/vuot-tuong/dau-may`); await page.getByRole('link', { name: '4 người' }).click()
    await page.getByRole('button', { name: 'Tím', exact: true }).click()
    await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
    await live(page)
    assert.deepEqual(await stands(page, 'r'), [4, 0])
    assert.deepEqual([await stands(page, 'b'), await stands(page, 'p'), await stands(page, 'w')].filter(([x, y]) => y >= 2).length, 3)
    await tapGap(page, 'd2v'); await page.getByRole('button', { name: 'Đặt tường', exact: true }).waitFor()
    await page.locator('.wl-wall.draft').waitFor()
    await page.getByRole('button', { name: 'Đặt tường', exact: true }).click()
    await page.locator('[data-wall="d2v"]').waitFor()
    await saw(page, '4 tường')
    await live(page); await page.locator('[data-step]').first().click({ force: true })
    await live(page)
    const n = await page.locator('.four-moves li').count()
    await page.reload(); await live(page)
    assert.equal(await page.locator('.four-moves li').count(), n)
    await page.getByRole('button', { name: 'Đi lại' }).click()
    await page.waitForFunction((n) => document.querySelectorAll('.four-moves li').length < n, n)
    assert.equal(await wide(page), false); await shot(page, 'four-bot')
    // One step from home, with everybody else far away.
    await page.evaluate((NEAR) => {
      localStorage.setItem('o-co:walls:four', JSON.stringify({ level: 1, me: 1, turnMs: 30000, id: 'x', first: 1, moves: NEAR }))
    }, NEAR)
    // Time runs out while a finger is still down: the step the app takes counts, the late finger does nothing.
    await page.reload(); await live(page)
    const press = await spot(page, 'h4'); await page.clock.install(); await page.reload(); await live(page)
    await page.mouse.move(...press); await page.mouse.down(); await page.clock.runFor(31_000)
    await page.mouse.up(); await saw(page, 'Bạn thắng!'); assert.deepEqual(page.problems, [])
    await page.evaluate(() => 0)
    await saw(page, 'Bạn thắng!'); await shot(page, 'four-won')
    await page.getByRole('button', { name: 'Chơi ván nữa' }).click()
    await page.locator('.four-moves, .quiet').first().waitFor()
    return page
  },
  async 'walls for four: a room of three and a machine, leaving, running out of time, playing again'() {
    const [an, ba, chi] = await Promise.all([open(), open({ viewport: { width: 390, height: 844 } }), open({ viewport: { width: 320, height: 640 } })])
    await an.goto(`${base}#/vuot-tuong/ban-be`); await an.getByRole('link', { name: '4 người' }).click(); await saw(an, 'Chơi 4 người với bạn bè')
    await an.getByLabel('Tên của bạn').fill('An'); await an.getByRole('button', { name: '30 giây' }).click()
    await an.getByRole('button', { name: 'Tạo phòng' }).click()
    const link = await an.getByLabel('Link mời').inputValue(), id = link.split('/').pop()
    assert.match(id, /^4[a-z2-9]{8}$/)
    await ba.goto(link); await saw(ba, 'An mời bạn chơi 4 người'); await ba.getByLabel('Tên của bạn').fill('Ba'); await ba.getByRole('button', { name: 'Vào chơi' }).click(); await admit(an)
    // The third types the code on the page of another game.
    await chi.goto(`${base}#/ban-be`); await chi.getByLabel('Có mã phòng hoặc link').fill(id); await chi.getByRole('button', { name: 'Vào phòng' }).click()
    await chi.getByLabel('Tên của bạn').fill('Chi'); await chi.getByRole('button', { name: 'Vào chơi', exact: true }).click(); await admit(an)
    await saw(chi, 'Đang chờ An bấm bắt đầu'); await an.locator('.chairs .filled').nth(2).waitFor(); await chi.evaluate(() => scrollTo(0, 0)); await shot(chi, 'four-lobby')
    assert.equal(await wide(chi), false)
    await an.getByRole('button', { name: 'Bắt đầu luôn với 1 máy' }).click()
    for (const [page, pawn] of [[an, 'w'], [ba, 'b'], [chi, 'r']]) { await page.locator('.places').waitFor(); assert.ok((await stands(page, pawn))[1] <= 1, pawn) }
    // The board is set so that Chi, on the left edge, is to move.
    const put = async (moves, side, first = 0) => { await fake.admin(`update private.four_rooms set moves = $2, side = $3, first = $4, turn_at = now(), version = version + 5, lapses = '{0,0,0,0}' where id = $1`, [id, moves, side, first]) }
    await put(['e2'], 1)
    // Whoever really started, wait until the new position has arrived.
    await chi.getByRole('button', { name: 'Xanh: e2', exact: true }).waitFor(); await live(chi); await build(chi, 'd3v')
    await an.locator('[data-wall="d3v"]').waitFor(); await live(ba); await step(ba, 'e8')
    // The machine in the last seat answers by itself, then it is An's turn.
    await live(an); assert.equal(await an.locator('.four-moves li').count(), 4); await shot(an, 'four-room')
    // An dozes off: the app steps for An, and the second time running An is out.
    await fake.admin(`update private.four_rooms set turn_at = now() - interval '31 seconds' where id = $1`, [id])
    await live(chi); await step(chi, await chi.locator('[data-step]').first().getAttribute('data-step'))
    await live(ba); await step(ba, await ba.locator('[data-step]').first().getAttribute('data-step'))
    await live(an); await saw(an, 'Hết giờ lần nữa là rời ván')
    await fake.admin(`update private.four_rooms set turn_at = now() - interval '31 seconds' where id = $1`, [id])
    await saw(an, 'Bạn đã rời ván'); await saw(chi, 'đã rời ván')
    assert.equal(await chi.locator('[data-pawn="w"]').count(), 0)
    await live(chi)
    // An is out, so the room is Chi's by now.
    await chi.getByRole('button', { name: 'Rời ván', exact: true }).click(); await chi.getByRole('button', { name: 'Giao cho Ba rồi rời' }).click()
    await live(ba)
    await put(['e2', 'b5', 'e8', 'h5', '-0', '-1', 'e7', 'g5', 'e6', 'f5', 'd6', 'f6', 'd5', 'f5', 'd4', 'f6', 'd3', 'f5', 'd2', 'f6'], 2)
    await ba.locator('[data-step="d1"]').waitFor(); await step(ba, 'd1')
    await saw(ba, 'Bạn thắng!'); await saw(an, 'Ba thắng'); await saw(chi, 'Ba thắng')
    await ba.getByRole('button', { name: 'Chơi ván nữa' }).click(); await saw(ba, 'Gửi link này cho cả nhóm')
    await an.getByRole('button', { name: 'Vào ván mới' }).click(); await saw(an, 'Đang chờ Ba bấm bắt đầu')
    // Ba leaves the lobby and An becomes the host.
    await ba.getByRole('button', { name: 'Rời phòng' }).click(); await saw(ba, 'Trước khi rời, bạn muốn'); await shot(ba, 'four-leaving'); await ba.getByRole('button', { name: 'Giao cho An rồi rời' }).click()
    await saw(ba, 'Chơi 4 người với bạn bè'); await an.getByRole('button', { name: 'Bắt đầu luôn với 3 máy' }).waitFor()
    assert.deepEqual([...ba.problems, ...chi.problems], [])
    return an
  },
  async 'o an quan alone: lessons, a machine game with stones sown one by one, a puzzle, analysis, small phones'() {
    const page = await open({ viewport: { width: 1280, height: 800 }, hasTouch: true })
    await page.goto(base); await pickSport(page, /Ô ăn quan/); await shot(page, 'quan-home')
    await page.goto(`${base}#/o-an-quan/hoc-choi`)
    for (const [i, m] of ['3r', '1r', '5r', '4l', '2r'].entries()) { await sow(page, m); if (i < 4) await page.getByRole('button', { name: 'Bước tiếp theo' }).click(); else await saw(page, 'Đấu ván đầu với máy') }
    await page.goto(`${base}#/o-an-quan/dau-may`); await page.getByRole('button', { name: 'Tre', exact: true }).click(); await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
    await sow(page, '3r'); await page.locator('.qu-hand').waitFor(); await saw(page, 'Tre rải ô 3 về phía 4'); await shot(page, 'quan-sowing')
    // Nothing can be picked while the stones are on their way.
    assert.equal(await page.locator('.qu-cell').count(), 0)
    await page.waitForFunction(() => document.querySelectorAll('.moves .mv').length === 2 && document.querySelector('.qu-cell'), null, { timeout: 25_000 }); await shot(page, 'quan-bot')
    await page.reload(); await page.locator('.qu-cell').first().waitFor()
    await page.evaluate(() => localStorage.setItem('o-co:quan:v1', JSON.stringify({ games: [{ id: 'g1', at: new Date().toISOString(), kind: 'bot', moves: ['1r', '9r', '1r', '9r', '5l'], white: 'Bạn', black: 'Máy (dễ)', me: 'w', result: '1-0', reason: 'most', rated: true, level: 1 }] })))
    await page.goto(`${base}#/o-an-quan/ho-so`); await page.reload(); await page.getByRole('link', { name: /Bạn thắng/ }).click()
    await page.locator('.wingraph').waitFor({ timeout: 40_000 }); await saw(page, 'Độ chính xác'); await page.locator('.moves .mv').nth(3).click(); await page.locator('.verdict').waitFor(); await shot(page, 'quan-analysis')
    await page.goto(`${base}#/o-an-quan/phan-tich`); await page.locator('textarea').fill('1. 3→4+6 7→8 2. 2→3 8→9'); await page.getByRole('button', { name: 'Phân tích', exact: true }).click()
    await page.locator('.wingraph').waitFor({ timeout: 40_000 }); assert.equal(await page.locator('.moves .mv').count(), 4)
    const row = ['qa', QUAN_ROW.fen, QUAN_ROW.moves.join(' '), 900, [0], ...(QUAN_ROW.rest.length ? [QUAN_ROW.rest.join(' ')] : [])]
    await page.route('**/puzzles-quan/*.json', (r) => r.fulfill({ json: r.request().url().includes('index') ? { themes: ['takeQuan'], buckets: { 900: 1 }, daily: 1, total: 1 } : [row] }))
    await page.evaluate(() => localStorage.removeItem('o-co:quan:v1')); await page.reload()
    await page.goto(`${base}#/o-an-quan/the-co/luyen`); await saw(page, 'Chỉ một cách rải')
    await sow(page, QUAN_ROW.wrong); await saw(page, 'Chưa đúng'); await page.getByRole('button', { name: 'Gợi ý' }).click(); await page.getByRole('button', { name: 'Gợi ý' }).click(); await shot(page, 'quan-puzzle')
    await page.getByRole('button', { name: 'Gợi ý' }).waitFor({ state: 'visible' }).catch(() => {})
    await sow(page, QUAN_ROW.moves[1]); await saw(page, 'Đúng rồi')
    await page.setViewportSize({ width: 320, height: 568 })
    for (const p of ['', '/hoc-choi', '/the-co', '/the-co/moi-ngay', '/tinh-gio/3', '/dau-may', '/ban-be', '/phan-tich', '/ho-so']) { await page.goto(`${base}#/o-an-quan${p}`); await page.waitForTimeout(150); assert.equal(await wide(page), false, p) }
    return page
  },
  async 'o an quan with a friend: two screens agree, someone watching, more than half the points wins'() {
    const [a, b, c] = await Promise.all([open(), open({ viewport: { width: 390, height: 844 }, hasTouch: true }), open({ reducedMotion: 'reduce' })])
    await a.goto(`${base}#/o-an-quan/ban-be`); await a.getByLabel('Tên của bạn').fill('An')
    await a.getByRole('button', { name: 'Tre', exact: true }).click(); await a.getByRole('button', { name: 'Tạo phòng' }).click()
    const link = await a.getByLabel('Link mời').inputValue()
    await b.goto(link); await saw(b, 'An mời bạn chơi ô ăn quan'); await b.getByLabel('Tên của bạn').fill('Bình'); await b.getByRole('button', { name: 'Vào chơi' }).click(); await admit(a); await start(a)
    await c.goto(`${link}/xem`); await saw(c, 'Bạn đang xem ván này')
    await sow(a, '1r'); for (const p of [a, b, c]) await won(p, 'w', '6')
    await sow(b, '9r'); await sow(a, '1r'); for (const p of [a, b, c]) await won(p, 'w', '15')
    assert.equal(await wide(b), false); await shot(b, 'quan-room-phone'); await shot(a, 'quan-room')
    await sow(b, '9r'); await sow(a, '5l')
    // The result waits until the board has shown how it came about; whoever does not care to watch has it at once.
    await c.waitForFunction(() => document.querySelectorAll('.moves .mv').length === 5); await c.getByRole('button', { name: 'Bỏ qua' }).click(); await c.getByText('Tre thắng').first().waitFor({ timeout: 1500 })
    assert.equal(await a.getByText('Bạn thắng').count(), 0)
    await saw(a, 'Bạn thắng'); await saw(b, 'Bạn thua'); await saw(a, 'hơn nửa'); await won(a, 'w', '48'); await won(b, 'w', '48'); await shot(b, 'quan-won')
    assert.deepEqual([...b.problems, ...c.problems], [])
    return a
  },
  async 'co lat alone: lessons, a machine game, a puzzle, analysis, small phones'() {
    const page = await open({ viewport: { width: 1280, height: 800 }, hasTouch: true })
    await page.goto(base); await pickSport(page, /Cờ lật/); await page.waitForTimeout(400); await shot(page, 'flip-home')
    await page.goto(`${base}#/co-lat/hoc-choi`)
    for (const [i, m] of ['d3', 'c5', 'a1', 'g4', 'b5', 'h8'].entries()) { await flip(page, m); if (i === 1) await shot(page, 'flip-lesson'); if (i < 5) await page.getByRole('button', { name: 'Bước tiếp theo' }).click(); else await saw(page, 'Đấu ván đầu với máy') }
    await page.goto(`${base}#/co-lat/dau-may`); await page.getByRole('button', { name: 'Đêm', exact: true }).click(); await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
    await flip(page, 'd3'); await disc(page, 'd3', 'w'); await disc(page, 'd4', 'w'); await page.waitForTimeout(230); await shot(page, 'flip-turning')
    await page.waitForFunction(() => document.querySelectorAll('.moves .mv').length === 2 && document.querySelector('.fl-cell.open'), null, { timeout: 25_000 }); await page.waitForTimeout(600); await shot(page, 'flip-bot')
    await page.reload(); await page.locator('.fl-cell.open').first().waitFor()
    const moves = 'e6 f4 e3 f6 g5 d6 e7 f5 c5'.split(' ')
    await page.evaluate((moves) => localStorage.setItem('o-co:flip:v1', JSON.stringify({ games: [{ id: 'g1', at: new Date().toISOString(), kind: 'bot', moves, white: 'Bạn', black: 'Máy (dễ)', me: 'w', result: '1-0', reason: 'counted', rated: true, level: 1 }] })), moves)
    await page.goto(`${base}#/co-lat/ho-so`); await page.reload(); await page.getByRole('link', { name: /Bạn thắng/ }).click()
    await page.locator('.wingraph').waitFor({ timeout: 40_000 }); await saw(page, 'Độ chính xác'); await page.locator('.moves .mv').nth(3).click(); await page.locator('.verdict').waitFor(); await page.waitForTimeout(600); await shot(page, 'flip-analysis')
    await page.goto(`${base}#/co-lat/phan-tich`); await page.locator('textarea').fill('1. c4 c3 2. e6 b4 3. a4 a5 4. c2 a3 5. mất lượt'); await page.getByRole('button', { name: 'Phân tích', exact: true }).click()
    await page.locator('.wingraph').waitFor({ timeout: 40_000 }); assert.equal(await page.locator('.moves .mv').count(), 9)
    await page.route('**/puzzles-flip/*.json', (r) => r.fulfill({ json: r.request().url().includes('index') ? { themes: ['corner'], buckets: { 800: 1 }, daily: 1, total: 1 } : [FLIP_ROW] }))
    await page.evaluate(() => localStorage.removeItem('o-co:flip:v1')); await page.reload()
    await page.goto(`${base}#/co-lat/the-co/luyen`); await saw(page, 'Chỉ một ô giữ chắc')
    await flip(page, 'g2'); await saw(page, 'Chưa đúng'); await page.waitForTimeout(700); await shot(page, 'flip-puzzle')
    await flip(page, 'h8'); await disc(page, 'b2', 'b'); await flip(page, 'h2'); await saw(page, 'Đúng rồi')
    await page.setViewportSize({ width: 320, height: 568 })
    for (const p of ['', '/hoc-choi', '/the-co', '/the-co/moi-ngay', '/tinh-gio/3', '/dau-may', '/ban-be', '/phan-tich', '/ho-so']) { await page.goto(`${base}#/co-lat${p}`); await page.waitForTimeout(150); assert.equal(await wide(page), false, p) }
    return page
  },
  async 'co lat with a friend: a turn lost by itself, someone watching, the count at the end'() {
    const [a, b, c] = await Promise.all([open(), open({ viewport: { width: 390, height: 844 }, hasTouch: true }), open({ reducedMotion: 'reduce' })])
    const enter = async () => {
      await a.goto(`${base}#/co-lat/ban-be`); await a.getByLabel('Tên của bạn').fill('An')
      await a.getByRole('button', { name: 'Đêm', exact: true }).click(); await a.getByRole('button', { name: 'Tạo phòng' }).click()
      const link = await a.getByLabel('Link mời').inputValue()
      await b.goto(link); await saw(b, 'An mời bạn chơi cờ lật'); await b.getByLabel('Tên của bạn').fill('Bình'); await b.getByRole('button', { name: 'Vào chơi' }).click(); await admit(a); await start(a)
      await c.goto(`${link}/xem`); await saw(c, 'Bạn đang xem ván này')
    }
    const both = async (list) => { for (const [i, m] of list.split(' ').entries()) { const [me, side] = i % 2 ? [b, 'b'] : [a, 'w']; await flip(me, m); for (const p of [a, b, c]) await disc(p, m, side) } }
    await enter(); await both('c4 c3 e6 b4 a4 a5 c2 a3')
    // An has nowhere to go, so the board gives the turn back without being asked.
    await saw(a, 'không có nước đi, mất lượt'); await b.waitForTimeout(500); await shot(b, 'flip-room-phone'); await b.locator('.fl-cell.open').first().waitFor(); await saw(b, 'đi tiếp'); assert.equal(await wide(b), false)
    await enter(); await both('e6 f4 e3 f6 g5 d6 e7 f5 c5')
    await saw(a, 'Bạn thắng'); await saw(b, 'Bạn thua'); await saw(c, 'Đêm thắng'); await saw(a, 'đếm quân'); await a.waitForTimeout(500); await shot(a, 'flip-won')
    assert.deepEqual([...b.problems, ...c.problems], [])
    return a
  },
  async 'caro with a friend: phrases, someone watching, five in a row, the record, a rematch to follow'() {
    const [a, b, c] = await Promise.all([open(), open({ viewport: { width: 390, height: 844 }, hasTouch: true }), open()])
    await a.goto(`${base}#/co-caro/ban-be`); await a.getByLabel('Tên của bạn').fill('An')
    await a.getByRole('button', { name: 'X', exact: true }).click(); await a.getByRole('button', { name: 'Tạo phòng' }).click()
    const link = await a.getByLabel('Link mời').inputValue(), id = link.split('/').pop()
    // Someone with the link for watching never gets a seat, not even while one is free.
    await c.goto(`${link}/xem`); await saw(c, 'Chỉ muốn xem thì cứ ở đây'); assert.equal(c.url(), link, 'an old link for watching leads to the one for everybody')
    await b.goto(link); await saw(b, 'An mời bạn chơi cờ caro'); await b.getByLabel('Tên của bạn').fill('Bình'); await b.getByRole('button', { name: 'Vào chơi' }).click(); await admit(a); await start(a)
    await saw(a, 'Bình'); await saw(c, 'Bạn đang xem ván này')
    await pen(a, 'h8'); await stone(b, 'h8'); await stone(c, 'h8')
    // A finger pencils the mark in first, the button plays it.
    await b.touchscreen.tap(...await ink(b, 'h9')); await b.locator('[data-draft="h9"]').waitFor(); assert.equal(await b.locator('[data-stone="h9"]').count(), 0)
    await b.getByRole('button', { name: 'Đánh ô h9' }).click(); await stone(a, 'h9')
    await a.getByRole('button', { name: 'Nói một câu' }).click(); await a.getByRole('button', { name: 'Nhanh lên nào!' }).click()
    for (const page of [a, b, c]) await page.locator('.bubble').getByText('Nhanh lên nào!').waitFor()
    assert.equal(await wide(b), false); await shot(b, 'caro-room-phone')
    await b.getByRole('button', { name: 'Nói một câu' }).click(); await b.getByLabel('Ẩn câu nói của người khác').check(); await b.getByRole('button', { name: 'Mặt cười to' }).click()
    await a.locator('.bubble.face').waitFor(); await b.locator('.bubble.face').waitFor(); await shot(a, 'caro-room')
    await a.waitForFunction(() => !document.querySelector('.bubble'), null, { timeout: 9000 })
    assert.equal(await c.getByRole('button', { name: 'Nói một câu' }).count(), 0)
    await a.getByRole('button', { name: 'Mời bạn bè' }).click(); assert.equal(await a.locator('.link-box').inputValue(), link)
    for (const [x, o] of [['i8', 'i9'], ['j8', 'j9'], ['k8', 'k9']]) { await pen(a, x); await stone(b, x); await b.touchscreen.tap(...await ink(b, o)); await b.getByRole('button', { name: `Đánh ô ${o}` }).click(); await stone(a, o) }
    await pen(a, 'l8'); await saw(a, 'Bạn thắng'); await saw(b, 'Bạn thua'); await saw(c, 'X thắng'); await shot(c, 'caro-won')
    await a.getByRole('button', { name: /^Đấu lại/ }).click(); await b.getByRole('button', { name: 'Nhận lời đấu lại' }).click()
    for (const page of [a, b, c]) await page.waitForFunction((id) => !location.href.includes(id), id)
    await saw(c, 'Bạn đang xem ván này')
    await pen(b, 'h8'); await stone(a, 'h8'); await pen(a, 'a1'); await stone(b, 'a1')
    await b.getByRole('button', { name: 'Đầu hàng' }).click(); await b.getByRole('button', { name: 'Chắc chắn đầu hàng?' }).click()
    await saw(a, 'Bạn với Bình: 2 thắng, 0 thua')
    await a.goto(`${base}#/ho-so`); await saw(a, 'Bạn với bạn bè'); await saw(a, '2 thắng, 0 thua'); await shot(a, 'friends-record')
    await b.goto(`${base}#/co-caro/ban-be`); await saw(b, '0 thắng, 2 thua')
    assert.deepEqual([...b.problems, ...c.problems], [])
    return a
  },
  async 'walls for four: two against two in a room, choosing partners, one leaves, watching, looking back'() {
    const [an, ba, chi, xem] = await Promise.all([open(), open({ viewport: { width: 390, height: 844 } }), open(), open({ viewport: { width: 390, height: 844 } })])
    await an.goto(`${base}#/vuot-tuong/ban-be/4`); await an.getByLabel('Tên của bạn').fill('An'); await an.getByRole('button', { name: '2 đấu 2' }).click(); await saw(an, 'Đồng đội ngồi đối diện')
    await an.getByRole('button', { name: 'Tạo phòng' }).click()
    const link = await an.getByLabel('Link mời').inputValue(), id = link.split('/').pop()
    await xem.goto(`${link}/xem`); await saw(xem, 'An mời bạn chơi 4 người')
    for (const [page, name] of [[ba, 'Ba'], [chi, 'Chi']]) { await page.goto(link); await page.getByLabel('Tên của bạn').fill(name); await page.getByRole('button', { name: 'Vào chơi' }).click(); await admit(an); await saw(page, 'Đang chờ An') }
    // Ba sits across from An. An takes Chi for a partner by changing places with Ba.
    await an.locator('.chairs .filled').nth(2).waitFor(); await an.evaluate(() => scrollTo(0, 0)); await shot(an, 'teams-lobby'); await shot(ba, 'teams-lobby-phone'); assert.equal(await wide(ba), false)
    await chi.locator('[data-chair="3"]').getByRole('button', { name: 'Ngồi đây' }).click(); await saw(chi, 'bạn')
    await an.locator('[data-chair="3"]').getByText('Chi').waitFor(); await an.locator('[data-chair="2"]').getByRole('button', { name: 'Đổi chỗ' }).click()
    await an.locator('[data-chair="0"]').getByText('Ba').waitFor(); await an.locator('[data-chair="1"]').getByRole('button', { name: 'Ngồi đây' }).click()
    await an.locator('[data-chair="1"]').getByText('An', { exact: true }).waitFor()
    await an.getByRole('button', { name: 'Bắt đầu luôn với 1 máy' }).click()
    await chi.locator('[data-place="1"]').getByText('đồng đội').waitFor(); await xem.locator('.places').waitFor(); assert.equal(await xem.getByText('đồng đội').count(), 0)
    const put = async (moves, side, first = 0) => { await fake.admin(`update private.four_rooms set moves = $2, side = $3, first = $4, turn_at = now(), version = version + 5 where id = $1`, [id, moves, side, first]) }
    await put(['e2', 'b5', 'e8', 'h5'], 0)
    await an.getByRole('button', { name: 'Hồng: h5', exact: true }).waitFor()
    // Ba leaves; a machine plays on in that seat and everybody stays in the game.
    await ba.getByRole('button', { name: 'Rời ván', exact: true }).click(); await ba.getByRole('button', { name: 'Chắc chắn rời ván?' }).click()
    await live(an); assert.equal(await an.locator('.wl-pawn, [data-pawn]').count() > 0, true); assert.equal(await an.locator('[data-pawn="w"]').count(), 1); await shot(an, 'teams-room')
    await an.getByRole('button', { name: 'Nói một câu' }).click(); await an.getByRole('button', { name: 'Hay quá!' }).click(); await chi.locator('.bubble').waitFor(); await xem.locator('.bubble').waitFor()
    // Chi, not An, steps home: both win.
    await put(['e2', 'a6', 'e8', 'h5', 'e1', 'a7', 'e9', 'g5', 'e2', 'a6', 'e8', 'f5', 'e1', 'a7', 'e9', 'e5', 'e2', 'a6', 'e8', 'd5', 'e1', 'a7', 'e9', 'c5', 'e2', 'a6', 'e8', 'b5', 'e1', 'a7', 'e9'], 3)
    await chi.locator('[data-step="a5"]').waitFor(); await step(chi, 'a5')
    await saw(chi, 'Đội bạn thắng!'); await saw(an, 'Đội bạn thắng!'); await saw(xem, 'Chi và An thắng')
    await an.getByRole('link', { name: 'Xem lại ván' }).click(); await saw(an, 'Ván 2 đấu 2 ngày')
    await an.getByRole('button', { name: 'Tiến một nước' }).click(); await an.keyboard.press('ArrowRight'); assert.equal(await an.locator('.four-moves [aria-current]').innerText(), 'a6')
    await an.getByRole('button', { name: 'Về cuối ván' }).click(); await shot(an, 'four-replay')
    await an.goto(`${base}#/vuot-tuong/ho-so`); await an.locator('.games.fours a').click(); await saw(an, 'Đội bạn thắng!')
    await chi.getByRole('button', { name: 'Chơi ván nữa' }).click(); await chi.locator('[data-chair="3"].filled').waitFor()
    await xem.getByRole('link', { name: 'Xem ván tiếp theo' }).click(); await saw(xem, 'mời bạn chơi 4 người')
    assert.deepEqual([...ba.problems, ...chi.problems, ...xem.problems], [])
    return an
  },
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
      if (await warned(page, m)) break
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
    await b.goto(link); await saw(b, /cầm quân Trắng/); await b.getByRole('button', { name: 'Vào chơi' }).click(); await admit(a); await start(a)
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
    await b.fill('input', 'Bình'); await b.getByRole('button', { name: 'Vào chơi' }).click(); await admit(a); await start(a)
    await saw(a, 'Bình')
    const count = (p, n) => p.waitForFunction((n) => document.querySelectorAll('.moves .mv').length === n, n)
    await move(a, 'f2f3'); await count(b, 1); await move(b, 'e7e5'); await count(a, 2)
    // Server drops: the move must survive and arrive once it is back.
    fake.state.down = link.split('/').pop()
    await move(a, 'a2a3'); await saw(a, 'Mất kết nối'); await count(a, 3)
    fake.state.down = ''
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
    await pickSport(page, 'Cờ tướng'); await saw(page, 'Còn 1 bài')
    return page
  },
  async 'motion: moves, captures and mate are shown, captured pieces listed, nothing moves when motion is off'() {
    const game = (moves) => ({ id: 'm', level: 1200, me: 'w', moves, clock: null, outcome: null, base: 0, inc: 0, training: false })
    const chess = game('e2e4 e7e5 g1f3 b8c6 f1c4 c6d4 f3e5 d8g5 e5f7 g5g2 h1f1 g2e4 c4e2 d4f3'.split(' '))
    const xq = game('h2e2 h9g7 h0g2 i9h9 i0h0 b9c7 e2e6 g7e6'.split(' '))
    const css = (page, sel, prop, pseudo) => page.locator(sel).first().evaluate((el, [p, ps]) => getComputedStyle(el, ps)[p], [prop, pseudo])
    const at = (page, n) => page.locator('.moves .mv').nth(n - 1).click()
    const play = async (options) => {
      const page = await open(options)
      await page.goto(base); await page.evaluate(([c, x]) => { localStorage.setItem('o-co:bot', JSON.stringify(c)); localStorage.setItem('o-co:xq:bot', JSON.stringify(x)) }, [chess, xq])
      await page.goto(`${base}#/dau-may`)
      await page.locator('.board[data-mate=w]').waitFor()
      assert.match(await css(page, 'piece.king.white', 'backgroundImage', '::before'), /svg/)
      assert.equal(await page.getByLabel('Đã ăn 2 quân').count(), 2)
      return page
    }
    const page = await play()
    await page.waitForTimeout(900); assert.notEqual(await css(page, 'piece.king.white', 'transform', '::before'), 'none', 'the mated king lies down')
    await at(page, 12); await page.waitForTimeout(900); assert.equal(await page.locator('.board').getAttribute('data-check'), 'w')
    assert.equal(await css(page, 'piece.king.white', 'transform', '::before'), 'none', 'and stands up again')
    await at(page, 8); await page.waitForTimeout(500); assert.equal(await page.locator('piece.fading, piece.anim').count(), 0)
    await at(page, 9); await page.locator('piece.knight.anim').waitFor(); await page.locator('piece.fading').waitFor({ state: 'attached' })
    await page.waitForTimeout(500); assert.equal(await page.locator('cg-board piece').count(), 30)

    await page.goto(`${base}#/co-tuong/dau-may`); await page.locator('.xq').waitFor(); assert.equal(await page.getByLabel('Đã ăn 1 quân').count(), 2)
    await at(page, 6); await at(page, 7); await page.locator('.xq-piece.fly').waitFor(); assert.equal(await page.locator('.xq-piece.duck').count(), 1)
    await page.waitForTimeout(600); assert.equal(await css(page, '.xq-gone', 'opacity'), '0'); assert.equal(await page.locator('.xq-piece').count(), 31)
    await at(page, 6); assert.equal(await page.locator('.xq-gone').count(), 0); assert.equal(await page.locator('.xq-piece').count(), 32)

    const still = await play({ reducedMotion: 'reduce' })
    assert.notEqual(await css(still, 'piece.king.white', 'transform', '::before'), 'none')
    await still.goto(`${base}#/co-tuong/dau-may`); await still.locator('.xq').waitFor(); await at(still, 6); await at(still, 7)
    assert.equal(await css(still, '.xq-gone', 'opacity'), '0'); assert.equal(await css(still, '.xq-piece.fly svg', 'animationName'), 'none')
    assert.deepEqual(still.problems, [])
    return page
  },
  async 'crowded bars: long names, a clock and many captures fit a small phone'() {
    // The same greedy game every time: take whenever possible, until both sides hold a long list.
    const chess = new Chess(), won = { w: 0, b: 0 }
    for (let i = 0; i < 200 && (Math.min(won.w, won.b) < 11 || i % 2); i++) {
      const all = chess.moves({ verbose: true }), takes = all.filter((m) => m.captured && m.captured !== 'q'), from = takes.length ? takes : all
      const m = from[(i * 7) % from.length]
      if (m.captured) won[m.color]++
      chess.move(m)
    }
    assert.ok(Math.min(won.w, won.b) >= 9 && !chess.isGameOver(), `the game must be long enough: ${JSON.stringify(won)}`)
    const moves = chess.history({ verbose: true }).map((m) => m.lan)
    const page = await open({ viewport: { width: 320, height: 568 }, hasTouch: true })
    await page.goto(base)
    await page.evaluate((moves) => localStorage.setItem('o-co:bot', JSON.stringify({ id: 'c', level: 1200, me: 'w', moves, clock: { w: 6e5, b: 6e5, inc: 0, running: 'w', since: 0 }, outcome: null, base: 600, inc: 0, training: false })), moves)
    await page.goto(`${base}#/dau-may`); await page.locator('.player .clock').first().waitFor()
    await page.locator('.player-name strong').evaluateAll((all) => all.forEach((el) => { el.firstChild.data = 'Nguyễn Hoàng Bảo Trâm Anh' }))
    await shot(page, 'crowded')
    assert.equal(await wide(page), false, 'no sideways scroll')
    for (const bar of await page.locator('.player').all()) {
      const clock = await bar.locator('.clock').boundingBox(), last = await bar.locator('.taken b').last().boundingBox()
      assert.ok(last.x + last.width <= clock.x + 1, 'captured pieces stop before the clock')
      assert.ok((await bar.boundingBox()).height < 70, 'one line for the name, one for the pieces')
    }
    return page
  },
  async 'xiangqi bot: loads after isolating, plays, hints, warns, undoes, resumes, analyses'() {
    const page = await open()
    await page.goto(base); await pickSport(page, 'Cờ tướng')
    await page.getByRole('link', { name: 'Đấu máy' }).click()
    await page.getByRole('button', { name: 'Đỏ', exact: true }).click()
    await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
    await page.locator('.xq .live').waitFor()
    assert.ok(await page.evaluate(() => crossOriginIsolated), 'page must be isolated for the engine')
    await move(page, 'h2e2'); await page.locator('.moves .mv').nth(1).waitFor()
    assert.equal(await page.locator('.moves .mv').first().innerText(), 'P2-5')
    await page.getByRole('button', { name: 'Gợi ý' }).click(); await page.waitForSelector('.xq-mark')
    await page.waitForTimeout(800); await page.reload(); await page.locator('.moves .mv').nth(1).waitFor(); await page.waitForTimeout(1200)
    // From a known position, so the first throw of the cannon is a blunder whatever the bot had answered.
    await page.addInitScript(() => {
      if (sessionStorage.getItem('set')) return
      sessionStorage.setItem('set', '1')
      const g = JSON.parse(localStorage.getItem('o-co:xq:bot')); g.moves = ['h2e2', 'h9g7']; localStorage.setItem('o-co:xq:bot', JSON.stringify(g))
    })
    // The warning compares with the engine's view of the position before the move, so it needs time to form one.
    await page.reload(); await page.locator('.moves .mv').nth(1).waitFor(); await page.waitForTimeout(5000)
    for (const m of ['e2e6', 'b2b9', 'e6e7', 'a0a2', 'a2d2', 'd2d9']) {
      if (await warned(page, m)) break
    }
    await saw(page, 'Nước này hỏng'); await shot(page, 'xq-bot')
    const before = await page.locator('.moves .mv').count()
    await page.getByRole('button', { name: 'Đi lại' }).first().click(); await page.waitForTimeout(300)
    assert.equal(await page.locator('.moves .mv').count(), before - 1)
    await page.getByRole('button', { name: 'Đầu hàng' }).click(); await page.getByRole('button', { name: 'Chắc chắn đầu hàng?' }).click()
    await saw(page, 'Bạn thua'); await page.getByRole('button', { name: 'Phân tích ván này' }).click()
    await page.locator('.summary').waitFor({ timeout: 40_000 }); await page.waitForTimeout(1200); await shot(page, 'xq-analysis')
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
    await pickSport(page, 'Cờ tướng'); await game(page, 'xiangqi')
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
      // Xiangqi pages may be reloading once to isolate themselves.
      assert.equal(await wide(page).catch(() => page.waitForTimeout(800).then(() => wide(page))), false, `${path} is wider than a 320px phone`)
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
    await b.goto(link.replace('co-tuong/', '')); await saw(b, /cầm quân Đen/); await b.getByRole('button', { name: 'Vào chơi' }).click(); await admit(a); await start(a)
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
  async 'walls lesson: four steps on a small phone, wrong tries explained'() {
    const page = await open({ viewport: { width: 320, height: 640 }, hasTouch: true })
    await page.goto(base); await pickSport(page, 'Vượt Tường')
    await page.locator('.play-side').getByRole('link', { name: 'Học chơi' }).click()
    await page.touchscreen.tap(...await spot(page, 'e2')); await saw(page, 'Đúng rồi'); await page.getByRole('button', { name: 'Bước tiếp theo' }).click()
    await build(page, 'f7h'); await saw(page, 'chưa cản được Cam')
    await build(page, 'c2h'); await saw(page, 'Hay lắm'); await shot(page, 'walls-lesson'); await page.getByRole('button', { name: 'Bước tiếp theo' }).click()
    await step(page, 'd4'); await saw(page, 'nhảy qua đầu lợi hơn')
    await step(page, 'e6'); await saw(page, 'Lợi hẳn một bước'); await page.getByRole('button', { name: 'Bước tiếp theo' }).click()
    await tapGap(page, 'a7h'); await saw(page, 'không bao giờ được bịt kín'); await shot(page, 'walls-sealed')
    assert.equal(await wide(page), false)
    await page.getByRole('link', { name: 'Đấu ván đầu với máy' }).click(); await saw(page, 'Sức của máy')
    for (const p of ['', '/dau-may', '/ban-be', '/ho-so']) { await page.goto(`${base}#/vuot-tuong${p}`); await page.waitForTimeout(250); assert.equal(await wide(page), false, p) }
    return page
  },
  async 'walls bot: step, place, turn and slide a wall, hint, undo, resume, resign'() {
    const page = await open({ viewport: { width: 390, height: 780 }, hasTouch: true })
    await page.goto(`${base}#/vuot-tuong/dau-may`)
    await page.getByRole('button', { name: 'Xanh', exact: true }).click(); await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
    const count = (n) => page.waitForFunction((n) => document.querySelectorAll('.moves .mv').length === n && document.querySelector('.wl.live'), n)
    await step(page, 'e2'); await count(2)
    // The machine may put its first wall where this test wants one. Then it answers again.
    while (await page.locator(':is([data-wall^=b], [data-wall^=a], [data-wall^=c], [data-wall^=f], [data-wall^=g], [data-wall^=h])').count()) { await page.getByRole('button', { name: 'Đi lại' }).click(); await page.waitForFunction(() => !document.querySelector('.moves .mv')); await step(page, 'e2'); await count(2) }
    // A wall being placed never goes up by itself, and a tap on a lit cell only puts it away.
    await tapGap(page, 'b4h'); await tapGap(page, 'b4h'); await page.locator('.wl-wall.draft').waitFor()
    await page.locator('.wl-wall.draft[transform*=rotate]').waitFor()
    await step(page, 'e3'); assert.equal(await page.locator('.wl-wall.draft').count(), 0); await count(2)
    // Pressing a lit cell and sliding off it plays nothing.
    const [px, py] = await spot(page, 'e3')
    await page.mouse.move(px, py); await page.mouse.down(); await page.mouse.move(px, py - 60, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(150); await count(2)
    const [x, y] = await spot(page, 'b4h'), [x2, y2] = await spot(page, 'g3h')
    await page.mouse.move(x + 8, y); await page.mouse.down(); await page.mouse.move((x + x2) / 2, y, { steps: 5 }); await page.mouse.move(x2, y2, { steps: 5 }); await page.mouse.up()
    await shot(page, 'walls-draft')
    await page.getByRole('button', { name: 'Đặt tường' }).click()
    await page.locator('[data-wall=g3h]').waitFor()
    // After some replies of the machine this wall is a poor one, and the app says so first.
    const keep = page.getByRole('button', { name: 'Giữ nước này' })
    await Promise.race([count(4), keep.waitFor().then(() => keep.click()).catch(() => {})]); await count(4)
    await page.getByLabel('Xanh còn 9 tường').waitFor()
    // Crossing it is refused with the reason, and the button stays off.
    await tapGap(page, 'g3h'); await page.getByRole('button', { name: 'Xoay' }).click(); await saw(page, 'vướng bức tường khác')
    assert.equal(await page.getByRole('button', { name: 'Đặt tường' }).isDisabled(), true)
    await page.getByRole('button', { name: 'Bỏ', exact: true }).click()
    await page.getByRole('button', { name: 'Gợi ý' }).click(); await page.locator('.wl-mark.hint, .wl-wall.hint').first().waitFor(); await shot(page, 'walls-hint')
    await page.getByRole('button', { name: 'Đi lại' }).click(); await count(2); assert.equal(await page.locator('[data-wall=g3h], .wl-wall.draft').count(), 0)
    await page.reload(); await count(2)
    await page.getByRole('button', { name: 'Đầu hàng' }).click(); await page.getByRole('button', { name: 'Chắc chắn đầu hàng?' }).click(); await saw(page, 'Bạn thua')
    await page.goto(`${base}#/vuot-tuong/ho-so`); await saw(page, 'Máy (dễ)'); await shot(page, 'walls-profile')
    // The other games keep their own record.
    await page.goto(`${base}#/ho-so`); await saw(page, 'Chưa có ván nào')
    return page
  },
  async 'walls: a win against the machine is counted, strongest level stays responsive'() {
    const page = await open()
    // One step from the line, saved as an unfinished game.
    await page.addInitScript(() => { if (!localStorage.getItem('o-co:walls:bot') && !localStorage.getItem('o-co:walls:v1')) localStorage.setItem('o-co:walls:bot', JSON.stringify({ level: 5, me: 'w', base: 0, inc: 0, training: false, id: 'x1', outcome: null, clock: null, moves: ['e2', 'd9', 'e3', 'c9', 'e4', 'b9', 'e5', 'a9', 'e6', 'b9', 'e7'] })) })
    await page.goto(`${base}#/vuot-tuong/dau-may`)
    const t = Date.now(); await page.locator('.wl.live').waitFor(); assert.ok(Date.now() - t < 9000)
    await page.locator('.moves .mv').nth(11).waitFor(); await shot(page, 'walls-bot')
    // The same again with the line one step away.
    const other = await open()
    await other.addInitScript(() => { if (!localStorage.getItem('o-co:walls:v1')) localStorage.setItem('o-co:walls:bot', JSON.stringify({ level: 5, me: 'w', base: 0, inc: 0, training: false, id: 'x2', outcome: null, clock: null, moves: ['e2', 'd9', 'e3', 'c9', 'e4', 'b9', 'e5', 'a9', 'e6', 'b9', 'e7', 'a9', 'e8', 'b9'] })) })
    await other.goto(`${base}#/vuot-tuong/dau-may`); await other.locator('.wl.live').waitFor(); await step(other, 'e9'); await saw(other, 'Bạn thắng')
    await other.goto(`${base}#/vuot-tuong/ho-so`); assert.equal(await other.locator('.wins .won').innerText().then((t) => t.replace(/\s+/g, ' ')), 'Rất khó 1 trên 1 ván')
    assert.deepEqual(other.problems, [])
    return page
  },
  async 'walls: newcomers meet the lesson, menu, last game, Back'() {
    const page = await open()
    for (const p of ['', '/gi-do']) { await page.goto(`${base}#/vuot-tuong${p}`); await saw(page, 'Về đích trước là thắng') }
    await page.goto(`${base}#/vuot-tuong/phan-tich/abc`); await saw(page, 'Không mở được ván này')
    await page.goto(`${base}#/vuot-tuong/tinh-gio/3`); await saw(page, 'Chưa có kỷ lục')
    await page.goto(`${base}#/the-co`); await pickSport(page, 'Vượt Tường'); await saw(page, 'Bức tường quyết định')
    await page.getByRole('link', { name: 'Xem lại bài học chơi' }).click(); await saw(page, 'Đi một bước')
    await pickSport(page, 'Cờ vua'); await saw(page, 'Bài hôm nay')
    await page.goto(`${base}#/vuot-tuong/dau-may`); await pickSport(page, 'Cờ vua'); await saw(page, 'Sức cờ của máy')
    await page.goBack(); await saw(page, 'Sức của máy')
    await page.goto('about:blank'); await page.goto(base); await saw(page, 'Về đích trước là thắng')
    await page.getByRole('button', { name: /^Đổi môn/ }).click(); await page.keyboard.press('Escape'); assert.equal(await page.locator('#sport-list').count(), 0)
    await page.goto(`${base}#/hoc-choi`); await saw(page, 'Bài hôm nay')
    // The xiangqi pages isolate the site; this game's worker must still start afterwards.
    await page.goto(`${base}#/co-tuong/dau-may`); await saw(page, 'Sức cờ của máy'); await page.waitForFunction(() => crossOriginIsolated)
    await page.goto(`${base}#/vuot-tuong/dau-may`); await page.getByRole('button', { name: 'Cam', exact: true }).click(); await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
    await page.locator('.moves .mv').first().waitFor(); assert.equal(await page.evaluate(() => crossOriginIsolated), true)
    return page
  },
  async 'walls puzzles: wrong try, hint in words, solve with a wall, the ending, own review queue'() {
    const page = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, serviceWorkers: 'block' })
    const other = ['wu', 'a2 d4 1 0 b a1h,c1h,f1h,h1h,c2h,e2h,g2h,a3v,f3v,g3h,b4h,d4h,f4h,h4h,a5v,c6h,e7h', 'd3 a3', 1300, [1], 'd4 a4 e4 a5 f4 a6 f3 a7 f4 a8 f3 a9']
    const row = ['wt', 'c7 g6 0 1 w c1h,e1h,f1v,c2h,h2h,a4h,b5h,c5v,d5h,f5h,a6h,b7h,c7v,d7h,e8v,h8h', 'b7 a7v', 1200, [0, 6], 'c7 h6 c6 h5 c7 h4 c6 h3 c7 g3 c6 g2 c7 g1']
    await page.route('**/puzzles-walls/*.json', (r) => r.fulfill({ json: r.request().url().endsWith('index.json') ? { themes: ['decider', 'patience', 'way', 'behind', 'lastStand', 'jump', 'win3'], buckets: { 1200: 2 }, daily: 1, total: 2 } : [row, other] }))
    await page.goto(`${base}#/vuot-tuong/the-co/luyen`)
    await saw(page, 'Chỉ một nước giữ chắc phần thắng'); await page.locator('.wl.live').waitFor()
    await saw(page, '1 tường'); await saw(page, 'hết tường'); await shot(page, 'walls-puzzle')
    await build(page, 'c3h'); await saw(page, 'Chưa đúng')
    await page.getByRole('button', { name: 'Gợi ý' }).click(); await saw(page, 'hãy đặt tường')
    assert.equal(await page.locator('[data-wall=c3h]').count(), 0)
    await build(page, 'a7v'); await saw(page, 'Đúng rồi'); await saw(page, 'bức tường quyết định')
    await page.getByRole('button', { name: 'Xem đoạn về đích' }).click(); await saw(page, 'tới đích'); await page.locator('.wl-seat.cheer[data-pawn=b]').waitFor({ timeout: 9000 }); await shot(page, 'walls-puzzle-end')
    await page.getByRole('button', { name: 'Bài tiếp theo' }).click(); await saw(page, 'Chỉ một nước giữ chắc phần thắng'); await page.locator('.wl.live').waitFor()
    // Missed once, so it waits in the review queue; there the hint comes in words, then on the board.
    await page.goto(`${base}#/vuot-tuong/the-co/on-tap`); await page.locator('.wl.live').waitFor()
    await page.getByRole('button', { name: 'Gợi ý' }).click(); await saw(page, 'hãy đặt tường'); assert.equal(await page.locator('.wl-wall.hint').count(), 0)
    await page.getByRole('button', { name: 'Gợi ý' }).click(); await page.locator('.wl-wall.hint').waitFor()
    await page.getByRole('button', { name: 'Xem lời giải' }).click(); await page.locator('[data-wall=a7v]').waitFor()
    await page.getByRole('link', { name: 'Phân tích thế này' }).click(); await saw(page, 'Phân tích thế cờ'); await page.locator('.lines li').first().waitFor()
    for (const p of ['', '/the-co', '/the-co/moi-ngay', '/tinh-gio/3', '/phan-tich', '/ho-so']) { await page.setViewportSize({ width: 320, height: 568 }); await page.goto(`${base}#/vuot-tuong${p}`); await page.waitForTimeout(400); assert.equal(await wide(page), false, p) }
    // The other games keep their own list.
    await page.goto(`${base}#/the-co`); await saw(page, 'Chưa có bài nào')
    return page
  },
  async 'walls analysis: a finished game, best moves on the board, copy and paste back'() {
    const page = await open()
    const moves = 'e2 e8 e3 e7 a1h e6 e4 d6 e5 d5 e6 d4 e7 d3 e8 d2 e9'.split(' ')
    await page.goto(base); await page.evaluate((moves) => localStorage.setItem('o-co:walls:v1', JSON.stringify({ games: [{ id: 'g1', at: new Date().toISOString(), kind: 'bot', moves, white: 'Bạn', black: 'Máy (dễ)', me: 'w', level: 1, result: '1-0', reason: 'goal', rated: false }] })), moves)
    await page.goto(`${base}#/vuot-tuong/ho-so`); await page.reload(); await page.getByRole('link', { name: /Bạn thắng/ }).click()
    await page.locator('.wingraph').waitFor({ timeout: 40_000 }); await saw(page, 'Độ chính xác')
    await page.locator('.moves .mv').nth(4).click(); await page.locator('.verdict').waitFor(); assert.match(await page.locator('.verdict').innerText(), /Ngang a1: (chưa chính xác|sai lầm|hỏng nặng)/)
    await page.locator('.wl-wall.mark').first().waitFor(); await page.locator('.lines li').first().waitFor(); await shot(page, 'walls-analysis')
    await page.getByRole('button', { name: 'Xem trên bàn' }).click(); await saw(page, 'Bạn đang thử nhánh khác')
    await page.keyboard.press('ArrowLeft'); await page.getByRole('button', { name: 'Về cuối ván' }).click(); await page.locator('.lines .score', { hasText: 'Sang tới bờ bên kia' }).waitFor()
    await page.goto(`${base}#/vuot-tuong/phan-tich`)
    await page.locator('textarea').fill('e2 e8 e2'); await page.getByRole('button', { name: 'Phân tích', exact: true }).click(); await saw(page, 'Không đọc được')
    await page.locator('textarea').fill('Xanh: An\nCam: Bình\n\n1. e2 e8 2. e3 Ngang d3 3. d3'); await page.getByRole('button', { name: 'Phân tích', exact: true }).click(); await saw(page, 'An gặp Bình')
    await page.locator('.wingraph').waitFor({ timeout: 40_000 }); assert.equal(await page.locator('.moves .mv').count(), 5)
    return page
  },
  async 'walls online: phone sees its own side below, walls travel, win, rematch'() {
    const a = await open(), b = await open({ viewport: { width: 375, height: 740 }, hasTouch: true })
    await a.goto(`${base}#/vuot-tuong/ban-be`)
    await a.getByRole('button', { name: 'Xanh', exact: true }).click(); await a.getByRole('button', { name: 'Tạo phòng' }).click()
    const link = await a.locator('.link-box').inputValue()
    assert.match(link, /#\/vuot-tuong\/phong\//)
    // Typing the link on another game's page still finds the room.
    await b.goto(`${base}#/ban-be`); await b.getByLabel('Có mã phòng hoặc link').fill(link); await b.getByRole('button', { name: 'Vào phòng' }).click()
    await saw(b, /cầm quân Cam/); await b.getByRole('button', { name: 'Vào chơi' }).click(); await admit(a); await start(a); await b.locator('.wl.orientation-black').waitFor()
    const count = (p, n) => p.waitForFunction((n) => document.querySelectorAll('.moves .mv').length === n, n)
    const game = ['e2', 'a5h', 'e3', 'd9', 'g6v', 'c9', 'e4', 'b9', 'e5', 'a9', 'e6', 'b9', 'e7', 'a9', 'e8', 'b9', 'e9']
    for (const [i, m] of game.entries()) {
      const me = i % 2 ? b : a
      await me.locator('.wl.live').waitFor(); await (m.length === 3 ? build : step)(me, m); await count(me === a ? b : a, i + 1)
      if (i === 5) { await shot(b, 'walls-room-phone'); assert.equal(await a.locator('[data-wall=a5h]').count(), 1); assert.equal(await b.locator('[data-wall=g6v]').count(), 1) }
    }
    await saw(a, 'Bạn thắng'); await saw(b, 'Bạn thua'); await saw(b, 'sang tới bờ bên kia'); await shot(a, 'walls-room')
    await a.getByRole('button', { name: 'Đấu lại, đổi màu' }).click(); await b.getByRole('button', { name: 'Nhận lời đấu lại' }).click()
    await a.waitForFunction((old) => location.href !== old && document.querySelector('.wl.orientation-black'), link)
    assert.deepEqual(b.problems, [])
    return a
  },
  async 'poker: a table for friends'() {
    const code = (x) => '23456789TJQKA'.indexOf(x[0]) * 4 + 'shdc'.indexOf(x[1]), row = (t) => `{${t.split(' ').map((x) => (x === '-' ? 'null' : code(x))).join(',')}}`
    const deal = (id, holes, board) => fake.admin('update private.poker_rooms set holes = $2::int[], deck = $3::int[] || deck, version = version + 1 where id = $1', [id, row(holes), row(board)])
    const later = (id, s) => fake.admin("update private.poker_rooms set turn_at = turn_at - $2::int * interval '1 second', next_at = next_at - $2::int * interval '1 second', version = version + 1 where id = $1", [id, s])
    const a = await open(), b = await open({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }), w = await open()
    await a.goto(`${base}#/poker`); await a.getByRole('link', { name: 'Mở bàn' }).click()
    await a.getByRole('button', { name: 'Mở bàn' }).click()
    // Straight to the table. Without a name yet, the chosen seat waits for one; before the first hand seats can still be changed.
    await saw(a, 'Chọn một ghế để ngồi'); assert.equal(await a.locator('.pod.free button').count(), 8); await shot(a, 'poker-seats')
    await a.getByRole('button', { name: 'Ngồi đây, ghế 3' }).click(); await saw(a, 'Bạn đã chọn ghế 3'); await a.keyboard.type('An'); await a.getByRole('button', { name: 'Ngồi vào bàn' }).click()
    await saw(a, 'Đang chờ người thứ hai'); await a.getByRole('button', { name: 'Đổi chỗ, ghế 1' }).click(); await a.locator('.pod.own[data-seat="0"]').waitFor(); await shot(a, 'poker-alone')
    const link = await a.getByLabel('Link mời').inputValue(), id = link.split('/').pop(); assert.match(id, /^5[a-z2-9]{8}$/)
    // The code alone leads there from another game.
    await b.goto(`${base}#/co-tuong/ban-be`); await b.getByLabel('Có mã phòng hoặc link').fill(id); await b.getByRole('button', { name: 'Vào phòng' }).click()
    await saw(b, 'An mời bạn chơi poker'); assert.equal(await wide(b), false); await b.getByLabel('Tên của bạn').fill('Bình'); await shot(b, 'poker-seats-phone'); await b.getByRole('button', { name: 'Ngồi đây, ghế 5' }).click(); await admit(a); await b.locator('.pod.own').waitFor()
    await w.goto(`${link}/xem`); await saw(w, 'Chọn một ghế để ngồi')
    await saw(a, 'Sẵn sàng chia bài'); await shot(a, 'poker-wait'); await a.getByRole('button', { name: 'Chia bài' }).click(); assert.equal(await b.getByRole('button', { name: 'Chia bài' }).count(), 0); await b.locator('.flying').first().waitFor({ state: 'attached' }); assert.equal(await b.locator('.flying').count(), 4); await b.waitForTimeout(330); await shot(b, 'poker-deal-phone'); await saw(b, 'Đang chờ An')
    await deal(id, 'As Kh - - - - - - Qs Qh - - - - - -', 'Ah 7d 2c Kd 3s')
    // Seat 0 is An and seat 4 Bình. Nobody's page holds a card that is not theirs.
    const own = (p) => p.locator('.pod.own [data-card]').evaluateAll((l) => l.map((x) => Number(x.dataset.card)))
    // Both cards: the deal before this one may by chance have held one of them.
    const got = (p, ...l) => p.waitForFunction((l) => [...document.querySelectorAll('.pod.own [data-card]')].map((x) => x.dataset.card).join() === l, l.map(code).join()); await got(a, 'As', 'Kh'); await got(b, 'Qs', 'Qh')
    assert.deepEqual(await own(a), [code('As'), code('Kh')]); assert.deepEqual(await own(b), [code('Qs'), code('Qh')])
    await saw(w, 'Đang chờ An')
    for (const [p, n] of [[a, 2], [b, 2], [w, 0]]) assert.equal(await p.locator('.felt [data-card]').count(), n)
    await saw(b, 'Pair of Qs'); assert.equal(await w.locator('.pc.back').count(), 4)
    await a.getByRole('button', { name: 'Call 5' }).focus(); fake.state.down = id; await a.keyboard.press('Enter'); await saw(a, 'Mất kết nối'); fake.state.down = ''; await saw(a, 'Đang chờ Bình'); assert.ok(await a.evaluate(() => document.activeElement.classList.contains('bar'))); await b.getByRole('button', { name: 'Check', exact: true }).click()
    await saw(b, 'Pair of Qs'); await b.setViewportSize({ width: 360, height: 600 }); await b.evaluate(() => scrollTo(0, 0)); await b.getByRole('button', { name: 'Bet', exact: true }).evaluate((e) => e.click())
    // Choosing an amount keeps one's own cards in sight, above the menu at the bottom.
    await b.waitForTimeout(700); const [top, end, menu] = await b.evaluate(() => [document.querySelector('.pod.own .held').getBoundingClientRect().top, document.querySelector('.acts').getBoundingClientRect().bottom, document.querySelector('.top nav').getBoundingClientRect().top])
    assert.ok(top > 0 && end <= menu, `${top} ${end} ${menu}`); await b.getByRole('button', { name: /^Pot/ }).click(); await shot(b, 'poker-raise-phone')
    assert.ok(await b.evaluate(() => scrollY) > 0); await b.getByRole('button', { name: 'Bet 20' }).click(); await b.waitForFunction(() => scrollY === 0); await b.setViewportSize({ width: 360, height: 740 })
    await saw(a, 'Bạn có: Pair of As'); await shot(a, 'poker-table')
    await b.getByRole('button', { name: 'Nói một câu' }).click(); await b.locator('.phrases button').first().click(); await a.locator('.pod .bubble').waitFor()
    await a.getByRole('button', { name: 'Raise', exact: true }).click()
    // Her own four amounts, there for the next time too.
    await a.getByRole('button', { name: 'Chỉnh 4 mức bet nhanh' }).click(); const own4 = a.locator('.acts .bet-levels'); await own4.getByLabel('Số của mức 1').fill('200'); await own4.getByRole('group', { name: 'Mức 2' }).getByRole('button', { name: 'BB' }).click(); await own4.getByLabel('Số của mức 2').fill('12'); await shot(a, 'poker-levels'); await own4.getByRole('button', { name: 'Xong' }).click()
    assert.deepEqual((await a.locator('.quick .btn').allInnerTexts()).map((t) => t.split(/\s*\n\s*/)), [['200%', '140'], ['12 BB', '120'], ['75%', '65'], ['Pot', '80'], ['All-in', '990']]); await a.getByRole('button', { name: /^12 BB/ }).click(); await a.getByRole('button', { name: 'Raise to 120' }).waitFor()
    await a.getByRole('button', { name: /^All-in/ }).first().click(); await a.locator('.acts .btn.primary', { hasText: 'All-in 990' }).click()
    // The rest is turned over slowly, and the winner is not given away before.
    await b.getByRole('button', { name: 'All-in 970' }).click(); await saw(b, 'đang lật nốt bài chung'); assert.equal(await b.getByText('thắng 2.000').count(), 0)
    for (const p of [a, b, w]) await p.locator('.outcome').waitFor()
    await saw(a, 'Bạn thắng 2.000 chip, Two pair, As and Ks'); await saw(b, 'An thắng 2.000 chip'); await saw(w, 'An thắng 2.000 chip'); assert.equal(await w.locator('.pc.lit').count(), 5)
    await shot(b, 'poker-end-phone'); await saw(b, 'Bạn hết chip rồi'); await saw(a, 'Đang chờ đủ hai người')
    await b.getByRole('button', { name: 'Rebuy 1.000 chip' }).click(); await saw(a, 'Ván sau trong')
    // The journal: both turned their cards over, so each finds the other's there. Whoever only watched has none.
    const seen = (p) => p.locator('.ends [data-card]').evaluateAll((l) => l.map((x) => Number(x.dataset.card)).sort((x, y) => x - y)), four = ['As', 'Kh', 'Qs', 'Qh'].map(code).sort((x, y) => x - y)
    for (const p of [a, b]) { await p.getByRole('button', { name: /^Ván 1/ }).click(); await saw(p, 'Two pair, As and Ks'); assert.deepEqual(await seen(p), four); await p.locator('.story').getByText('All-in').first().waitFor(); assert.equal(await wide(p), false) }
    await b.locator('.hand-row').scrollIntoViewIfNeeded(); await shot(b, 'poker-journal-phone'); await saw(w, 'Các ván vừa rồi'); assert.equal(await w.locator('.hand-row').count(), 0); await b.evaluate(() => scrollTo(0, 0))
    await later(id, 30)
    await a.waitForFunction(() => document.querySelectorAll('.pod.own .pc').length === 2 && !document.querySelector('.outcome'))
    // Bình deals now and acts first; out of time means folding.
    await saw(b, 'Call 5'); await later(id, 30); await saw(a, 'Bạn thắng 10 chip, mọi người khác đã fold'); await saw(b, 'Ván sau trong')
    // Nobody had to show anything this time, and nobody finds out later.
    for (const p of [a, b]) { await p.getByRole('button', { name: /^Ván 1/ }).click(); await p.getByRole('button', { name: /^Ván 2/ }).click(); await saw(p, 'Không mở bài'); assert.equal((await seen(p)).length, 2); assert.equal(await p.locator('.ends .pc.back').count(), 2) }
    assert.equal(await b.evaluate(() => JSON.parse(localStorage.getItem('o-co:poker:hands')).find((h) => h.hand === 2).result.shown[0]), undefined)
    await a.locator('.play-side').getByRole('button', { name: 'Sit out từ ván sau' }).click(); await saw(a, 'Bạn đang sit out'); await saw(b, 'Đang chờ đủ hai người')
    await b.getByRole('button', { name: 'Rời bàn' }).click(); await b.getByRole('button', { name: 'Chắc chắn rời bàn?' }).click(); await saw(b, 'Ngồi ghế bất kỳ')
    // Whoever takes the seat of a winner did not win; and blinds that put someone all in still turn the cards slowly.
    await fake.admin("update private.poker_rooms set result = jsonb_set(result, '{won}', '[0,0,0,0,10,0,0,0]') where id = $1", [id])
    await b.getByLabel('Tên của bạn').fill('Chi'); await b.getByRole('button', { name: 'Ngồi ghế bất kỳ' }).click(); await b.locator('.pod.own').waitFor()
    assert.equal(await b.locator('.outcome').getByText('Bạn thắng').count(), 0); assert.equal(await b.locator('.pod.own.won').count(), 0)
    await fake.admin('update private.poker_rooms set stacks[5] = 4 where id = $1', [id]); await a.getByRole('button', { name: 'Quay lại chơi' }).click(); await later(id, 30)
    await saw(b, 'đang lật nốt bài chung'); assert.equal(await b.locator('.outcome').count(), 0); await b.locator('.outcome').waitFor()
    await a.goto(`${base}#/poker/ho-so`); await saw(a, '3 ván'); await shot(a, 'poker-profile'); await a.goto(`${base}#/poker/nhat-ky`); await saw(a, 'Chơi với'); assert.equal(await a.locator('.hand-row').count(), 3); await a.getByRole('button', { name: 'Có showdown' }).click(); await a.getByRole('button', { name: /^Ván 1/ }).click(); await shot(a, 'poker-journal'); await a.goto(`${base}#/poker`); await saw(a, 'Quay lại bàn đang chơi')
    assert.deepEqual([...b.problems, ...w.problems], [])
    return a
  },
  async 'poker: pages, menu and small screens'() {
    const page = await open({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true })
    await page.goto(`${base}#/co-caro/the-co`); await page.getByRole('button', { name: /Đổi môn/ }).click(); await page.getByRole('button', { name: /^Poker/ }).click()
    await saw(page, 'Poker với bạn bè'); assert.equal(await page.locator('.top nav a').count(), 4)
    await shot(page, 'poker-home')
    for (const path of ['', '/ban-be', '/nhat-ky', '/huong-dan', '/ho-so', '/the-co']) { await page.goto(`${base}#/poker${path}`); await page.locator('h1').waitFor(); assert.equal(await wide(page), false, path) }
    await page.goto(`${base}#/poker/huong-dan`); await shot(page, 'poker-guide'); await page.getByRole('button', { name: /Đổi môn/ }).click(); await page.getByRole('button', { name: /^Cờ vua/ }).click(); await saw(page, 'Thế cờ')
    // The game shown last opens again, and a room of another game under this address still finds its way.
    await page.goto(`${base}#/poker/ban-be`); await saw(page, 'Mở bàn poker'); await page.goto('about:blank'); await page.goto(base); await saw(page, 'Poker với bạn bè')
    await page.goto(`${base}#/poker/phong/abcd2345`); await saw(page, 'Không vào được phòng'); await page.goto(`${base}#/phong/5abcd2345`); await saw(page, 'Không vào được bàn'); assert.match(page.url(), /#\/poker\/phong\/5abcd2345$/)
    return page
  },
  async 'binh: against machines'() {
    const hand = (t) => t.split(' ').map((x) => '23456789TJQKA'.indexOf(x[0]) * 4 + 'shdc'.indexOf(x[1])), at = (page, i) => page.locator(`[data-at="${i}"]`)
    const page = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })
    await page.goto(`${base}#/bai-binh`); await saw(page, 'Chưa biết chơi'); assert.equal(await wide(page), false); await shot(page, 'binh-home'); await page.getByRole('link', { name: 'Đấu với máy' }).click()
    await page.getByRole('button', { name: '1 máy' }).click(); await shot(page, 'binh-setup')
    // The table's own points: kept for the next table, and refused while a number is missing.
    await saw(page, 'Luật mặc định'); await page.getByRole('button', { name: 'Chỉnh sửa luật' }).click(); await page.getByRole('button', { name: 'Thêm điểm Chi cuối sám' }).click(); await page.getByLabel('Điểm Sảnh rồng', { exact: true }).fill(''); await saw(page, 'Mỗi ô cần một số từ 1 đến 99'); assert.equal(await page.getByRole('button', { name: 'Chỉnh xong' }).isDisabled(), true)
    await page.getByLabel('Điểm Sảnh rồng', { exact: true }).fill('20'); await page.getByRole('group', { name: 'Ăn cả 3 chi (sập làng)' }).getByRole('button', { name: 'Gấp ba' }).click(); assert.equal(await wide(page), false); await shot(page, 'binh-pay'); await page.getByRole('button', { name: 'Chỉnh xong' }).click(); await saw(page, 'Luật riêng')
    // Dealing right after a change, without closing the form, uses it too.
    await page.getByRole('button', { name: 'Chỉnh sửa luật' }).click(); await page.getByRole('button', { name: 'Thêm điểm Sáu đôi' }).click()
    await page.getByRole('button', { name: 'Chia bài' }).click(); await page.locator('.bi-mat,.bi-verdict').first().waitFor(); assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('o-co:binh:here')).pay), [4, 5, 2, 8, 10, 4, 3, 2, 26, 20, 7, 6, 6, 1])
    // A known deal: the person can win all three rows.
    const dealt = [hand('As Ah Ks Qd 7c Qs Qh Jd 9d 8c Kh 5s 3d'), hand('Kd Jc Js Tc 9s 7h 7d 5c 4d 4h 3s 2c 2h')], game = { bots: 1, level: 2, limit: 0, id: 'x', hand: 1, dealt, lay: dealt[0], shown: null, totals: [0, 0], since: 0 }
    await page.evaluate((g) => localStorage.setItem('o-co:binh:here', JSON.stringify(g)), game); await page.reload(); await saw(page, 'Chạm hai lá để đổi chỗ')
    // Two taps swap. Without one of its aces the first row is weaker than the second.
    await at(page, 0).tap(); await at(page, 9).tap(); assert.equal(await at(page, 9).getAttribute('data-card'), String(dealt[0][0])); await saw(page, 'Binh lủng: chi giữa đang mạnh hơn chi đầu'); await shot(page, 'binh-wrong')
    await page.getByRole('button', { name: 'Xếp xong' }).click(); await saw(page, 'Lủng, vẫn nộp?')
    // Dragging swaps as well.
    const [p, q] = [await at(page, 9).boundingBox(), await at(page, 0).boundingBox()]
    await page.mouse.move(p.x + 15, p.y + 20); await page.mouse.down(); await page.mouse.move(p.x + 40, p.y + 40, { steps: 3 }); await page.mouse.move(q.x + 15, q.y + 20, { steps: 5 }); await shot(page, 'binh-drag'); await page.mouse.up()
    assert.equal(await at(page, 0).getAttribute('data-card'), String(dealt[0][0])); await saw(page, 'Chạm hai lá để đổi chỗ')
    await page.getByRole('button', { name: 'Theo chất' }).click(); await page.getByRole('button', { name: 'Gợi ý' }).click(); await shot(page, 'binh-hint'); assert.equal(await page.locator('.bi-row.wrong').count(), 0); assert.equal(await wide(page), false)
    const mine = await page.locator('[data-at]').evaluateAll((l) => l.map((x) => x.dataset.card)); assert.deepEqual(mine.map(Number).sort((a, b) => b - a), [...dealt[0]].sort((a, b) => b - a))
    await page.getByRole('button', { name: 'Xếp xong' }).click(); await page.locator('.bi-line.now').first().waitFor(); assert.ok(await page.locator('.bi-hands .pc.back').count() > 0); await page.waitForTimeout(500); await shot(page, 'binh-open')
    await page.locator('.bi-verdict').waitFor(); await shot(page, 'binh-end'); const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('o-co:binh:here')).totals)
    const [won, lost] = await kept(); assert.equal(won + lost, 0); assert.ok(won > 0); await saw(page, `Bạn được +${won} điểm`); await saw(page, 'Máy 1')
    // The hand is still there after a reload, and is counted once.
    await page.reload(); await saw(page, `Bạn được +${won} điểm`); assert.deepEqual(await kept(), [won, lost])
    await page.getByRole('button', { name: 'Ván tiếp' }).click(); await page.waitForFunction(() => JSON.parse(localStorage.getItem('o-co:binh:here')).hand === 2)
    // Out of time: the rows are put in order, whatever lies there.
    await page.evaluate((g) => localStorage.setItem('o-co:binh:here', JSON.stringify({ ...g, limit: 1, hand: 3, bots: 3, totals: [-4, 1, 1, 2], dealt: [...g.dealt, ...g.more] })), { ...game, more: [hand('Ac Kd Qc Jh Th 9h 8s 7h 6d 5c 4s 3s 2h'), hand('Kc Ts Td 9c 8d 7d 6c 5d 4d 4c 3c 2s 2d')] }); await page.reload()
    await page.locator('.bi-verdict').waitFor({ timeout: 12_000 }); assert.equal(await page.locator('.bi-hands > li').count(), 4); assert.equal((await kept()).reduce((a, b) => a + b), 0); assert.equal(await wide(page), false); await page.evaluate(() => scrollTo(0, 0)); await shot(page, 'binh-four')
    await page.getByRole('button', { name: 'Nghỉ chơi' }).click(); await page.getByRole('button', { name: 'Chắc chắn nghỉ?' }).click(); await saw(page, 'Đấu bài binh với máy')
    await page.goto(`${base}#/bai-binh/ho-so`); await saw(page, 'Các buổi đã chơi'); await shot(page, 'binh-profile')
    return page
  },
  async 'binh: a room for friends'() {
    const code = (x) => '23456789TJQKA'.indexOf(x[0]) * 4 + 'shdc'.indexOf(x[1]), A = 'As Ah Ks 9d 2c Qs Qh 8d 7c 3s Kh Jd 5c', B = 'Kd Kc Jh 6s 4s Ts Th 9c 6d 2h Qd Jc 8h', C = 'Jh Js 9s 5h 3d 9h 9c 7d 4c 2d Ac Td 6h'
    const deal = (id, ...some) => { const hands = [0, 1, 2, 3].map((i) => some[i]), v = `{${hands.map((h) => (h ? h.split(' ').map(code).join(',') : Array(13).fill('null').join(','))).join(',')}}`; return fake.admin("update private.binh_rooms set status = 'playing', result = null, next_at = null, turn_at = now(), dealt = $3::boolean[], done = '{f,f,f,f}', cards = private.sorted($2::int[]), laid = $2::int[], version = version + 1 where id = $1", [id, v, `{${hands.map(Boolean).join(',')}}`]) }
    // Only here: puts thirteen after thirteen in the order in which the server keeps what it dealt.
    await fake.admin('create or replace function private.sorted(c integer[]) returns integer[] language sql as $$ select array_agg(x order by (n - 1) / 13, x desc) from unnest(c) with ordinality as e(x, n) $$')
    const later = (id, s) => fake.admin("update private.binh_rooms set turn_at = turn_at - $2::int * interval '1 second', next_at = next_at - $2::int * interval '1 second', version = version + 1 where id = $1", [id, s])
    const a = await open(), b = await open({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }), c = await open({ viewport: { width: 390, height: 780 }, hasTouch: true }), w = await open()
    await a.goto(`${base}#/bai-binh/ban-be`); await a.getByRole('button', { name: 'Mở phòng', exact: true }).click()
    // Straight to the mat, where a seat is chosen.
    await saw(a, 'Chạm vào một chỗ trống để ngồi'); assert.equal(await a.locator('.bi-seats button').count(), 4); await a.getByRole('button', { name: 'Ngồi chỗ 2' }).click(); await saw(a, 'Bạn chọn chỗ 2'); await a.keyboard.type('An'); await a.getByRole('button', { name: 'Ngồi vào chiếu' }).click()
    await saw(a, 'Gửi link này cho bạn bè'); await a.getByRole('button', { name: 'Ngồi chỗ 1' }).click(); await a.locator('.bi-seats li:first-child.own').waitFor(); await shot(a, 'binh-alone')
    const link = await a.getByLabel('Link mời').inputValue(), id = link.split('/').pop(); assert.match(id, /^7[a-z0-9]{8}$/)
    await b.goto(`${base}#/ban-be`); await b.getByLabel('Có mã phòng hoặc link').fill(id); await b.getByRole('button', { name: 'Vào phòng' }).click()
    await saw(b, 'An mời bạn chơi bài binh'); await b.getByLabel('Tên của bạn').fill('Bình'); await shot(b, 'binh-seats-phone'); await b.getByRole('button', { name: 'Ngồi chỗ 2' }).click(); await admit(a); await b.locator('.bi-seats .own').waitFor()
    await c.goto(link); await c.getByLabel('Tên của bạn').fill('Chi'); await c.getByRole('button', { name: 'Ngồi chỗ bất kỳ' }).click(); await admit(a); await c.locator('.bi-seats .own').waitFor(); await w.goto(`${link}/xem`); await saw(w, '3 người đã ngồi vào chiếu')
    assert.equal(await b.getByRole('button', { name: 'Chia bài' }).count(), 0); await a.getByRole('button', { name: 'Chia bài' }).click(); await b.locator('.flying').first().waitFor({ state: 'attached' }); await b.waitForTimeout(900); await shot(b, 'binh-deal-phone'); await w.waitForFunction(() => !document.body.innerText.includes('đã ngồi vào chiếu'))
    // A hand that wins as dealt could come up; known cards follow.
    await deal(id, A, B, C); await a.locator(`[data-at="0"][data-card="${code('As')}"]`).waitFor(); await b.locator(`[data-at="0"][data-card="${code('Kd')}"]`).waitFor(); await c.locator(`[data-at="0"][data-card="${code('Jh')}"]`).waitFor()
    await saw(w, 'Mọi người đang xếp bài'); assert.equal(await w.locator('.bi-mat .pc').count(), 0); assert.equal(await wide(b), false); await shot(b, 'binh-lay-phone'); await shot(a, 'binh-lay')
    await a.getByRole('button', { name: 'Xếp xong' }).click(); await saw(a, 'Bạn đã nộp bài'); await b.locator('.bi-seats .ready').waitFor(); await a.getByRole('button', { name: 'Xếp lại' }).click(); await a.getByRole('button', { name: 'Xếp xong' }).click(); await saw(a, 'Bạn đã nộp bài')
    await b.getByRole('button', { name: 'Xếp xong' }).click(); await c.getByRole('button', { name: 'Xếp xong' }).click(); await saw(a, 'Bạn được +10 điểm'); await saw(b, 'Bạn bị −8 điểm'); await saw(c, 'Bạn bị −2 điểm')
    await saw(a, 'ăn cả 3 chi, sập làng gấp đôi, lá A +2'); await saw(c, 'ăn chi cuối, thua chi đầu và chi giữa, lá A −1'); await saw(a, 'Mỗi lá A được 1 điểm của từng người'); assert.equal(await w.locator('.bi-hands .pc:not(.back)').count(), 39); assert.equal(await wide(b), false); await shot(a, 'binh-result'); await b.evaluate(() => scrollTo(0, 0)); await shot(b, 'binh-result-phone')
    // The host changes the points. Everybody hears of it, and the hand on the mat keeps its own.
    await a.getByRole('button', { name: 'Chỉnh sửa luật' }).click(); await a.getByRole('button', { name: 'Chỉ đếm chi' }).click(); assert.equal(await wide(a), false); await a.getByRole('button', { name: 'Lưu luật' }).click(); assert.equal(await b.getByRole('button', { name: 'Chỉnh sửa luật' }).count(), 0); await saw(b, 'Chỉ đếm chi. An vừa đổi, dùng từ ván sau.'); await saw(w, 'An vừa đổi'); await saw(a, 'sập làng gấp đôi'); assert.equal(await w.getByRole('button', { name: 'Chỉnh sửa luật' }).count(), 0); await shot(a, 'binh-pay-room')
    // Everybody has seen enough, so the next hand comes at once. Then a time runs out: Bình's cards lie in order and are handed in; Chi has gone offline.
    await a.getByRole('button', { name: 'Ván tiếp' }).click(); await saw(a, 'Chờ mọi người xem xong'); await b.getByRole('button', { name: 'Ván tiếp' }).click(); await c.getByRole('button', { name: 'Ván tiếp' }).click(); await a.waitForFunction(() => !document.querySelector('.bi-verdict')); await saw(a, 'Ăn cả 3 chi là sập làng.'); assert.equal(await a.getByText('vừa đổi').count(), 0)
    await deal(id, A, B, C); await a.locator(`[data-at="0"][data-card="${code('As')}"]`).waitFor(); await b.locator(`[data-at="0"][data-card="${code('Kd')}"]`).waitFor(); await c.context().close(); await a.getByRole('button', { name: 'Xếp xong' }).click(); await saw(a, 'Bạn đã nộp bài'); await later(id, 86) // A few seconds are left, for every page to hear of it first.
    await a.locator('.bi-verdict').waitFor({ timeout: 25_000 }); await saw(a, 'Ván 2'); assert.equal(await b.getByText('Bạn hết giờ').count(), 0); const book = (await a.locator('.play-side .book:not(.duels) b').allInnerTexts()).map((x) => Number(x.replace('−', '-'))); assert.equal(book.length, 3); assert.equal(book.reduce((x, y) => x + y), 0)
    // Leaving frees the seat, and the total stays in the book.
    await b.getByRole('button', { name: 'Rời phòng' }).click(); await b.getByRole('button', { name: 'Chắc chắn rời phòng?' }).click(); await b.locator('.bi-seats button').first().waitFor(); await a.locator('.bi-seats li:nth-child(2).free').waitFor(); assert.equal(await a.locator('.play-side .book:not(.duels) li').count(), 3)
    assert.deepEqual([...b.problems, ...w.problems], []); return a
  },
  async 'binh: pages and small screens'() {
    const page = await open({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true })
    await page.goto(`${base}#/co-caro/the-co`); await page.getByRole('button', { name: /Đổi môn/ }).click(); await shot(page, 'binh-menu'); await page.getByRole('button', { name: /^Bài binh/ }).click(); await saw(page, 'Mỗi người 13 lá')
    for (const path of ['', '/dau-may', '/ban-be', '/huong-dan', '/ho-so', '/the-co']) { await page.goto(`${base}#/bai-binh${path}`); await page.locator('h1').waitFor(); assert.equal(await wide(page), false, path) }
    await page.goto(`${base}#/bai-binh/huong-dan`); await saw(page, 'Tới trắng'); await (shots && page.screenshot({ path: join(shots, 'binh-guide.png'), fullPage: true }))
    await page.goto(`${base}#/bai-binh/dau-may`); await page.getByRole('button', { name: 'Chia bài' }).click(); await page.locator('.bi-mat').waitFor(); assert.equal(await wide(page), false); await shot(page, 'binh-small')
    await page.goto(`${base}#/phong/7abcd2345`); await saw(page, 'Không vào được phòng'); assert.match(page.url(), /#\/bai-binh\/phong\/7abcd2345$/)
    return page
  },
  async 'horses: a game on one screen'() {
    // A whole game played out beforehand, up to the roll that wins it for the person.
    const kinds = ['me', 'bot', 'me', 'off'], plays = kinds.map((k) => k !== 'off'), rolls = (n) => ((n * 7919 + (n >> 3) * 31 + 17) % 97) % 6 + 1
    let turns, last, at
    for (let seed = 1; ; seed += 1000) {
      const race = new Race(plays, 2, 0); turns = []
      for (let n = seed; race.winner === null; n++) { const die = rolls(n); last = [die, chooseStep(race, die, race.side === 0 ? 2 : 1)]; at = race.steps(die).findIndex((x) => x.horse === last[1]?.horse); race.play(turnOf(...last)); turns.push(turnOf(...last)) }
      if (race.winner === 0) break
    }
    const page = await open({ viewport: { width: 390, height: 760 }, hasTouch: true })
    await page.goto(`${base}#/ca-ngua`); await saw(page, 'Chưa biết chơi'); await shot(page, 'horses-home'); await page.getByRole('link', { name: 'Chơi ngay' }).click()
    await saw(page, 'Ai cưỡi ngựa nào?'); const seat = (n) => page.locator('.riders li').nth(n)
    for (const n of [1, 2, 3]) await seat(n).getByRole('button', { name: 'Trống' }).click()
    assert.equal(await page.getByRole('button', { name: 'Bắt đầu ván' }).isDisabled(), true)
    await seat(1).getByRole('button', { name: 'Máy' }).click(); await shot(page, 'horses-setup'); assert.equal(await wide(page), false)
    await page.getByRole('button', { name: 'Bắt đầu ván' }).click()
    await page.getByRole('button', { name: 'Nhanh', exact: true }).click()
    // Held down the die rattles; letting go elsewhere puts it back, letting go on the button throws it.
    const grip = page.locator('.btn.roll:enabled'), look = () => page.locator('.die-table').evaluate((c) => c.toDataURL()); await grip.waitFor()
    const box = await grip.boundingBox(), still = await look(); await page.mouse.move(box.x + 40, box.y + 20); await page.mouse.down(); await page.waitForTimeout(250); assert.notEqual(await look(), still)
    await page.mouse.move(5, 5); await page.mouse.up(); await page.waitForTimeout(400); assert.equal(await page.locator('.tally').count(), 0); assert.equal(await grip.count(), 1)
    await page.mouse.move(box.x + 40, box.y + 20); await page.mouse.down(); await page.waitForTimeout(100); await page.mouse.up(); await page.locator('.tally').first().waitFor()
    assert.equal(await page.locator('.tally').first().innerText().catch(() => page.locator('.die-table').getAttribute('data-up')), await page.locator('.die-table').getAttribute('data-up'))
    // The person rolls and the machine answers, however the die falls.
    for (let i = 0, mine = 0; mine < 3 && i < 250; i++) {
      const can = page.locator('.steed.can'), roll = page.locator('.btn.roll:enabled')
      if (await can.count()) await can.first().click({ force: true, timeout: 800 }).catch(() => {})
      else if (await roll.count()) { await roll.click({ timeout: 800 }).then(() => mine++, () => {}) } else await page.waitForTimeout(150)
    }
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('o-co:horses:here')))
    assert.ok(saved.turns.length >= 3, 'the game goes on'); await page.reload(); await page.locator('.race').waitFor()
    assert.ok((await page.evaluate(() => JSON.parse(localStorage.getItem('o-co:horses:here')).turns.length)) >= saved.turns.length, 'and is still there after a reload')
    await page.evaluate((g) => localStorage.setItem('o-co:horses:here', JSON.stringify(g)), { id: 'end', kinds, horses: 2, level: 1, first: 0, turns: turns.slice(0, -1), die: last[0] })
    await page.goto('about:blank'); await page.goto(`${base}#/ca-ngua/dau-may`); await saw(page, `Đỏ được ${last[0]}.`); await shot(page, 'horses-choose')
    await page.locator('.steed.can').nth(at).click({ force: true })
    await saw(page, 'Đỏ về nhất'); await shot(page, 'horses-end'); assert.equal(await page.locator('.steed.won').count(), 2)
    await page.goto(`${base}#/ca-ngua/ho-so`); await saw(page, 'Đỏ về nhất'); await page.goto(`${base}#/ca-ngua/huong-dan`); await saw(page, 'Đá ngựa'); assert.equal(await wide(page), false)
    return page
  },
  async 'horses: friends in one room'() {
    const a = await open({ viewport: { width: 375, height: 667 }, hasTouch: true }), b = await open(), w = await open()
    await a.goto(`${base}#/ca-ngua/ban-be`); await a.getByRole('button', { name: 'Mở phòng' }).click(); await a.locator('.race').waitFor()
    const id = /phong\/(6[a-z0-9]{8})/.exec(a.url())[1], url = `${base}#/ca-ngua/phong/${id}`
    // Choosing a stable asks for a name first, then the board turns so that it lies nearest.
    await a.getByRole('button', { name: 'Ngồi chuồng xanh lá' }).click(); await a.getByLabel('Tên của bạn').fill('An'); await a.getByRole('button', { name: 'Ngồi vào chuồng' }).click()
    await a.getByRole('button', { name: 'Thêm máy vàng' }).click(); await a.locator('.plate.s1:not(.vacant)').waitFor(); await shot(a, 'horses-room')
    await b.goto(`${base}#/phong/${id}`); await saw(b, 'An mời bạn chơi cá ngựa'); await b.getByLabel('Tên của bạn').fill('Bình'); await b.getByRole('button', { name: 'Ngồi chuồng đỏ' }).click(); await admit(a)
    await a.locator('.plate.s0').getByText('Bình').waitFor(); await w.goto(`${url}/xem`); await saw(w, 'ván hiện ra ở đây'); await saw(b, 'Đang chờ An bấm bắt đầu'); assert.equal(await b.getByRole('button', { name: /^Thêm máy/ }).count(), 0)
    await a.getByRole('button', { name: 'Bắt đầu ván' }).click()
    await b.locator('.steed').first().waitFor(); for (const p of [a, b]) await p.getByRole('button', { name: 'Nhanh', exact: true }).click()
    // Whoever's turn it is, the machine plays by itself and the people roll: the game reaches a few turns.
    const length = async () => (await a.evaluate(() => document.querySelectorAll('.steed').length)) && Number(await fake.count(id))
    for (let i = 0; i < 250 && (await length()) < 6; i++) for (const p of [a, b]) {
      if (await p.locator('.steed.can').count()) await p.locator('.steed.can').first().click({ force: true, timeout: 600 }).catch(() => {})
      else if (await p.locator('.btn.roll:enabled').count()) await p.locator('.btn.roll:enabled').click({ timeout: 600 }).catch(() => {})
      else await p.waitForTimeout(80)
    }
    assert.ok((await length()) >= 6); await shot(b, 'horses-play')
    // All three screens come to rest on the same board.
    const where = (p) => p.evaluate(() => [...document.querySelectorAll('[data-horse]')].map((h) => `${h.dataset.horse}:${h.dataset.at}`).sort().join())
    let same = false; for (let i = 0; i < 60 && !same; i++) { const [x, y, z] = await Promise.all([a, b, w].map(where)); same = x.length > 20 && x === y && y === z; if (!same) await a.waitForTimeout(150) }
    assert.ok(same, 'the same horses in the same places')
    await a.getByRole('button', { name: 'Nói một câu' }).click(); await a.getByRole('button', { name: 'Hay quá!' }).click(); await b.locator('.plate.s2 .bubble').getByText('Hay quá!').waitFor()
    // Bình leaves: a machine takes the horses, and the watcher's link still gives no way in.
    await b.getByRole('button', { name: 'Rời phòng' }).click(); await b.getByRole('button', { name: 'Chắc chắn rời phòng?' }).click(); await b.getByRole('button', { name: 'Vào chơi thay máy' }).waitFor()
    await b.getByRole('button', { name: 'Vào chơi thay máy' }).click(); await b.getByRole('button', { name: 'Rời phòng' }).waitFor()
    for (const p of [a, b, w]) assert.equal(await wide(p), false)
    assert.deepEqual([...b.problems, ...w.problems], [])
    return a
  },
  async 'horses: a device that asks for less motion can be told to show it here'() {
    const page = await open({ reducedMotion: 'reduce' }), look = () => page.locator('.die-table').evaluate((c) => c.toDataURL())
    await page.goto(`${base}#/ca-ngua`); await page.evaluate(() => localStorage.setItem('o-co:horses:here', JSON.stringify({ id: 'x', kinds: ['me', 'me', 'me', 'me'], horses: 2, level: 1, first: 0, turns: [], die: null })))
    await page.goto(`${base}#/ca-ngua/dau-may`); await saw(page, 'nên xúc xắc và quân không bay')
    await page.locator('.btn.roll:enabled').click(); await page.locator('.tally').first().waitFor(); const at = await look(); await page.waitForTimeout(200); assert.equal(await look(), at)
    await page.getByRole('button', { name: 'Bật chuyển động' }).click(); await saw(page, 'vẫn diễn đủ'); assert.equal(await page.locator('html[data-still]').count(), 0)
    await page.locator('.btn.roll:enabled').click({ timeout: 25_000 }); await page.waitForTimeout(300); const one = await look(); await page.waitForTimeout(150); assert.notEqual(await look(), one)
    await page.reload(); await page.locator('.die-table').waitFor(); assert.equal(await page.locator('html[data-still]').count(), 0)
    return page
  },
  async 'horses: small screens and the way between rooms'() {
    const page = await open({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true })
    for (const path of ['', '/dau-may', '/ban-be', '/huong-dan', '/ho-so', '/the-co']) { await page.goto(`${base}#/ca-ngua${path}`); await page.locator('h1').waitFor(); assert.equal(await wide(page), false, path) }
    await page.goto(`${base}#/phong/6abcd2345`); await saw(page, 'Không vào được phòng'); assert.match(page.url(), /#\/ca-ngua\/phong\/6abcd2345$/)
    await page.goto(`${base}#/ca-ngua/phong/5abcd2345`); await saw(page, 'Không vào được bàn'); await page.goto(`${base}#/ca-ngua/phong/abcd2345`); await page.waitForURL(/#\/phong\/abcd2345$/)
    await page.goto(`${base}#/ca-ngua/ban-be`); await page.getByLabel('Có mã phòng hoặc link').fill('6abcd2345'); await page.getByRole('button', { name: 'Vào phòng' }).click(); await page.waitForURL(/ca-ngua\/phong\/6abcd2345$/)
    return page
  },
  async 'talking at the table: speaking, only listening, staying out, and muting the whole table'() {
    const live = fakeRealtime(), size = { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }
    const a = await open(), b = await open(size), c = await open(), w = await open()
    for (const p of [a, b, c, w]) { await live(p.context()); await p.addInitScript(() => { window.links = 0; window.voices = []; const S = Audio; window.Audio = class extends S { constructor() { super(); window.voices.push(this) } }; const R = RTCPeerConnection; window.RTCPeerConnection = class extends R { constructor(x) { super({ ...x, iceServers: [] }); window.links++ } } }) }
    await b.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('', 'NotAllowedError')) })
    const now = (p) => p.locator('.voice-now'), row = (p, name) => p.locator('#voice-box li').filter({ has: p.getByText(name, { exact: true }) }), flip = (p, name) => p.getByRole('switch', { name })
    await a.goto(`${base}#/bai-binh/ban-be`); await a.getByRole('button', { name: 'Mở phòng', exact: true }).click(); await a.getByRole('button', { name: 'Ngồi chỗ 1' }).click(); assert.equal(await now(a).count(), 0)
    await a.getByLabel('Tên của bạn').fill('An'); await a.getByRole('button', { name: 'Ngồi vào chiếu' }).click(); await now(a).waitFor()
    const link = await a.getByLabel('Link mời').inputValue()
    for (const [p, name] of [[b, 'Bình'], [c, 'Chi']]) { await p.goto(link); await p.getByLabel('Tên của bạn').fill(name); await p.getByRole('button', { name: 'Ngồi chỗ bất kỳ' }).click(); await admit(a); await now(p).waitFor() }
    await w.goto(`${link}/xem`); await saw(w, 'ngồi vào chiếu'); assert.equal(await now(w).count(), 0, 'whoever only watches is not at the table')
    await now(a).click(); await shot(a, 'voice-out'); await a.getByRole('button', { name: 'Vào nói chuyện' }).click(); await flip(a, 'Micro của bạn').waitFor(); await a.waitForFunction(() => document.querySelector('[role=switch]').ariaChecked === 'true'); await saw(a, 'Chưa có ai khác')
    // Everybody sees that someone is talking, and hears nothing before choosing to.
    await c.locator('.voice-now b').waitFor(); assert.equal(await c.locator('.voice-now b').innerText(), '1'); assert.equal(await c.evaluate(() => window.links), 0)
    await now(b).click(); await row(b, 'An').waitFor(); await b.getByRole('button', { name: 'Chỉ nghe' }).click()
    await row(b, 'An').getByText('Đang nói').waitFor(); assert.ok(b.workers().some((k) => k.url().includes('voiceWorker'))); await row(a, 'Bình').getByText('Chỉ nghe').waitFor(); assert.equal(await flip(b, 'Micro của bạn').getAttribute('aria-checked'), 'false'); assert.equal(await wide(b), false); await shot(b, 'voice-phone'); await shot(a, 'voice')
    assert.deepEqual(await b.evaluate(() => window.voices.filter((x) => x.srcObject).map((x) => x.muted || x.paused)), [false])
    // Not listening to the table; the others can tell.
    await flip(b, 'Nghe cả bàn').click(); await row(a, 'Bình').getByText('Đang tắt tiếng và micro').waitFor(); await b.keyboard.press('Escape'); assert.match(await now(b).getAttribute('aria-label'), /đang tắt tiếng bàn/); assert.deepEqual(await b.evaluate(() => window.voices.filter((x) => x.srcObject).map((x) => x.muted)), [true]); await now(b).click()
    await flip(b, 'Nghe cả bàn').click(); await row(a, 'Bình').getByText('Chỉ nghe').waitFor()
    // No permission for the microphone: listening goes on.
    await flip(b, 'Micro của bạn').click(); await saw(b, 'Trình duyệt chưa cho dùng micro'); await row(b, 'An').getByText('Đang nói').waitFor()
    await flip(a, 'Micro của bạn').click(); await row(b, 'An').getByText('Chỉ nghe').waitFor(); await flip(a, 'Micro của bạn').click(); await row(b, 'An').getByText('Đang nói').waitFor()
    // Someone who reloads starts outside again, and can come back.
    await b.reload(); await now(b).waitFor(); await a.waitForFunction(() => document.querySelectorAll('#voice-box li').length === 1)
    await now(b).click(); await b.getByRole('button', { name: 'Chỉ nghe' }).click(); await row(b, 'An').getByText('Đang nói').waitFor()
    await a.getByRole('button', { name: 'Rời voice' }).click(); await b.waitForFunction(() => document.querySelectorAll('#voice-box li').length === 1); await a.getByRole('button', { name: 'Vào nói chuyện' }).waitFor()
    await a.getByRole('button', { name: 'Vào nói chuyện' }).click(); await row(b, 'An').getByText('Đang nói').waitFor()
    // Leaving the page ends it.
    await a.goto(`${base}#/bai-binh`); await b.waitForFunction(() => document.querySelectorAll('#voice-box li').length === 1); assert.equal(await now(a).count(), 0)
    assert.deepEqual([...b.problems, ...c.problems, ...w.problems], [])
    return a
  },
  async 'talking in every game, and on into the next game of the same two'() {
    const live = fakeRealtime()
    const a = await open(), b = await open(), w = await open()
    for (const p of [a, b, w]) { await live(p.context()); await p.addInitScript(() => { const R = RTCPeerConnection; window.RTCPeerConnection = class extends R { constructor(x) { super({ ...x, iceServers: [] }) } } }) }
    const now = (p) => p.locator('.voice-now'), row = (p, name) => p.locator('#voice-box li').filter({ has: p.getByText(name, { exact: true }) })
    for (const [path, open, sit, go] of [['poker', 'Mở bàn', 'Ngồi đây, ghế 1', 'Ngồi vào bàn'], ['ca-ngua', 'Mở phòng', 'Ngồi chuồng xanh lá', 'Ngồi vào chuồng']]) {
      await a.goto(`${base}#/${path}/ban-be`); await a.getByRole('button', { name: open, exact: true }).click(); await a.getByRole('button', { name: sit }).click()
      if (path === 'poker') { await a.getByLabel('Tên của bạn').fill('An'); await a.getByRole('button', { name: go }).click() }
      await now(a).waitFor()
    }
    await a.goto(`${base}#/vuot-tuong/ban-be/4`); await a.getByRole('button', { name: 'Tạo phòng' }).click()
    const four = await a.getByLabel('Link mời').inputValue(); await b.goto(four); await b.getByLabel('Tên của bạn').fill('Bình'); await b.getByRole('button', { name: 'Vào chơi' }).click(); await admit(a)
    for (const p of [a, b]) { await now(p).click(); await p.getByRole('button', { name: 'Vào nói chuyện' }).click() }
    await row(a, 'Bình').getByText('Đang nói').waitFor(); await a.getByRole('button', { name: 'Bắt đầu luôn' }).click(); await a.locator('.wl').waitFor()
    // A new game is another room; those who talked go on talking there.
    await fake.admin("update private.four_rooms set status = 'over', winner = 0, reason = 'last', version = version + 1 where id = $1", [four.split('/').pop()])
    await a.getByRole('button', { name: 'Chơi ván nữa' }).click(); await a.waitForURL((u) => u.href !== four); await b.getByRole('button', { name: 'Vào ván mới' }).click(); await b.waitForURL((u) => u.href !== four)
    await now(b).click(); await row(b, 'An').getByText('Đang nói').waitFor(); await row(b, 'Bạn').getByText(/Đang/).waitFor(); await b.getByRole('button', { name: 'Rời voice' }).click(); await b.keyboard.press('Escape')
    await a.goto(`${base}#/co-caro/ban-be`); await a.getByRole('button', { name: 'X', exact: true }).click(); await a.getByRole('button', { name: 'Tạo phòng' }).click()
    const link = await a.getByLabel('Link mời').inputValue(); await b.goto(link); await b.getByLabel('Tên của bạn').fill('Bình'); await b.getByRole('button', { name: 'Vào chơi' }).click(); await admit(a); await now(a).waitFor(); await w.goto(`${link}/xem`)
    // Those who talk while waiting go on talking once the game begins.
    for (const p of [a, b]) { await now(p).click(); await p.getByRole('button', { name: 'Vào nói chuyện' }).click() }
    await row(b, 'An').getByText('Đang nói').waitFor(); await start(a); for (const p of [a, b]) { await p.getByRole('button', { name: 'Hủy ván' }).waitFor(); await now(p).click() }
    await row(a, 'Bình').getByText('Đang nói').waitFor(); await row(b, 'An').getByText('Đang nói').waitFor(); assert.equal(await now(w).count(), 0)
    await a.keyboard.press('Escape'); await b.keyboard.press('Escape'); await pen(a, 'h8'); await stone(b, 'h8'); await pen(b, 'i8'); await stone(a, 'i8')
    await a.getByRole('button', { name: 'Đầu hàng' }).click(); await a.getByRole('button', { name: /^Chắc chắn/ }).click()
    await a.getByRole('button', { name: /^Đấu lại/ }).click(); await b.getByRole('button', { name: 'Nhận lời đấu lại' }).click(); await a.waitForURL((u) => !u.href.endsWith(link.split('/').pop())); await b.waitForURL((u) => !u.href.endsWith(link.split('/').pop()))
    await b.waitForTimeout(1500); await now(b).click(); await row(b, 'An').getByText('Đang nói').waitFor(); assert.equal(await b.locator('#voice-box [role=switch]').first().getAttribute('aria-checked'), 'true')
    // The host silences the whole room; once it is on again everybody chooses anew.
    const all = a.getByRole('switch', { name: 'Voice cho cả phòng' }); await now(a).click(); await all.click(); await saw(b, 'Chủ phòng đang tắt voice của cả phòng'); assert.equal(await b.locator('.voice.on').count() + await a.locator('.voice.on').count(), 0); assert.equal(await b.getByRole('switch').count(), 0); await shot(a, 'voice-shut')
    await all.click(); await b.getByRole('button', { name: 'Vào nói chuyện' }).waitFor(); assert.equal(await b.locator('.voice.on').count(), 0)
    assert.deepEqual([...b.problems, ...w.problems], [])
    return a
  },
  'bat tau alone: hiding the fleet, sinking every ship, records and small phones': async () => {
    const page = await open({ viewport: { width: 1280, height: 800 } }), here = () => page.evaluate(() => JSON.parse(localStorage.getItem('o-co:ships:here')))
    await page.goto(base); await pickSport(page, /Bắn tàu/); await page.getByRole('heading', { name: 'Bắn tàu', level: 1 }).waitFor(); await shot(page, 'sh-home')
    await page.getByRole('link', { name: 'Xem hướng dẫn' }).click(); await page.getByRole('heading', { name: 'Cách chơi bắn tàu' }).waitFor(); await shot(page, 'sh-guide')
    await page.getByRole('link', { name: 'Chơi thử một ván' }).click(); await page.getByRole('button', { name: 'Khó', exact: true }).click(); await page.getByRole('button', { name: 'Bắn tiếp', exact: true }).click(); await shot(page, 'sh-setup'); await page.getByRole('button', { name: 'Xếp tàu' }).click()
    // A fleet that is known: drag one ship, tap one to turn it, and move one with the keys.
    await page.evaluate(() => { const k = 'o-co:ships:here', g = JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify({ ...g, first: true, mine: [0, 20, 40, 60, 80], foe: [0, 20, 40, 60, 80] })) }); await page.reload()
    const at = async (x, y) => { const b = await page.locator('.harbor').boundingBox(), u = b.width / 107; return [b.x + u * (7 + 10 * x + 5), b.y + u * (7 + 10 * y + 5)] }
    await page.locator('.harbor [data-ship="4"]').waitFor(); await page.mouse.move(...await at(0, 4)); await page.mouse.down(); await page.mouse.move(...await at(3, 7), { steps: 5 }); await page.mouse.move(...await at(6, 8), { steps: 5 }); await page.mouse.up()
    assert.equal((await here()).mine[4], 86 * 2)
    await page.mouse.click(...await at(6, 8)); assert.equal((await here()).mine[4] % 2, 1); await shot(page, 'sh-place')
    // Let go on top of another ship, it goes to the nearest free water.
    await page.mouse.move(...await at(0, 3)); await page.mouse.down(); await page.mouse.move(...await at(0, 1), { steps: 6 }); await page.mouse.up(); assert.notEqual((await here()).mine[3], 20)
    await page.locator('.harbor [data-ship="0"]').focus(); await page.keyboard.press('ArrowRight'); assert.equal((await here()).mine[0], 2)
    await page.setViewportSize({ width: 320, height: 568 }); assert.equal(await wide(page), false); await shot(page, 'sh-place-320'); await page.setViewportSize({ width: 1280, height: 800 })
    await page.getByRole('button', { name: 'Ra khơi' }).click()
    const fire = (cell) => page.locator(`.foe.active .live button[data-cell="${cell}"]`).click({ timeout: 40_000 })
    await saw(page, 'Lượt bạn: chọn một ô để bắn'); await fire(40); await page.locator('.foe [data-shot="40"][data-hit=true]').waitFor(); await page.waitForTimeout(650); await shot(page, 'sh-hit'); await saw(page, 'Trúng rồi, ô A5!')
    await fire(41); await saw(page, 'Chìm tàu tuần tra!'); await page.locator('.foe .ship.down').waitFor(); await fire(99); await page.waitForTimeout(700); await shot(page, 'sh-miss')
    await page.locator('.mine [data-shot]').first().waitFor({ timeout: 20_000 }); await page.reload(); await page.locator('.foe [data-shot="99"][data-hit=false]').waitFor()
    await fire(0); await shot(page, 'sh-play'); await page.keyboard.press('ArrowRight'); await page.locator('.foe.active .live').waitFor(); await page.keyboard.press('Enter'); await page.locator('.foe [data-shot="1"]').waitFor()
    for (const [w, h] of [[320, 568], [390, 844]]) { await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(200); assert.equal(await wide(page), false); await shot(page, `sh-play-${w}`) }
    for (const c of [2, 3, 4, 10, 11, 12, 13, 20, 21, 22, 30, 31, 32]) await fire(c)
    await page.getByRole('heading', { name: 'Bạn thắng!' }).waitFor({ timeout: 20_000 }); await shot(page, 'sh-won-390'); await page.setViewportSize({ width: 1280, height: 800 }); await shot(page, 'sh-won')
    await page.getByRole('button', { name: 'Ván nữa' }).click(); await page.getByRole('button', { name: 'Xếp ngẫu nhiên' }).click(); await page.getByRole('button', { name: 'Ra khơi' }).click()
    await page.getByRole('button', { name: 'Đầu hàng' }).click(); await page.getByRole('button', { name: /^Chắc chắn/ }).click(); await page.getByRole('heading', { name: 'Bạn thua' }).waitFor()
    await page.goto(`${base}#/ban-tau/ho-so`); await page.getByRole('heading', { name: 'Hồ sơ bắn tàu' }).waitFor(); assert.equal(await page.locator('.book li').count(), 2); await saw(page, 'trên 2 ván')
    await page.setViewportSize({ width: 320, height: 568 })
    for (const p of ['', '/huong-dan', '/ho-so', '/ban-be', '/dau-may']) { await page.goto(`${base}#/ban-tau${p}`); await page.locator('h1').first().waitFor(); assert.equal(await wide(page), false, p) }
    return page
  },
  'bat tau with a friend: hidden ships, shots on both screens, a watcher, another round': async () => {
    const [a, b, w] = [await open({ viewport: { width: 1280, height: 800 } }), await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), await open()], sent = []
    b.on('response', async (r) => { if (/rpc\/ship_/.test(r.url())) sent.push(await r.text().catch(() => '')) })
    await a.goto(`${base}#/ban-tau/ban-be`); await a.getByLabel('Tên của bạn').fill('An'); await shot(a, 'sh-friends'); await a.getByRole('button', { name: 'Mở phòng' }).click()
    const link = await a.getByLabel('Link mời').inputValue(), id = link.split('/').pop(), now = async (sql) => fake.admin(sql, [id]); await shot(a, 'sh-lobby')
    await a.getByRole('button', { name: 'Ra khơi' }).click(); await a.getByRole('heading', { name: 'Chờ bạn của bạn vào' }).waitFor()
    await w.goto(`${link}/xem`); await w.getByRole('heading', { name: 'An mời bạn chơi bắn tàu' }).waitFor()
    await b.goto(link); await b.getByRole('heading', { name: 'An mời bạn chơi bắn tàu' }).waitFor(); await b.getByLabel('Tên của bạn').fill('Bình'); await shot(b, 'sh-invited'); await b.getByRole('button', { name: 'Vào chơi' }).click(); await admit(a); await start(a)
    await saw(b, 'An đã sẵn sàng, đang chờ bạn.'); await now("update private.ship_rooms set fleets[1:5] = '{0,20,40,60,80}', first = 1, version = version + 1 where id = $1"); await b.getByRole('button', { name: 'Ra khơi' }).click()
    await now("update private.ship_rooms set fleets = '{0,20,40,60,80,0,20,40,60,80}', version = version + 1 where id = $1")
    const fire = (p, cell) => p.locator(`.foe.active .live button[data-cell="${cell}"]`).click({ timeout: 25_000 }), hit = (p, sea, cell, yes) => p.locator(`${sea} [data-shot="${cell}"][data-hit=${yes}]`).waitFor()
    await fire(a, 40); for (const [p, sea] of [[a, '.foe'], [b, '.mine'], [w, '.mine, .foe']]) await p.locator(`:is(${sea}) [data-shot="40"][data-hit=true]`).waitFor()
    await saw(b, 'An bắn ô A5, trúng tàu bạn'); await fire(b, 99); await hit(a, '.mine', 99, false); await fire(a, 41); await saw(a, 'Chìm tàu tuần tra!'); await saw(b, 'An bắn chìm tàu tuần tra của bạn'); await shot(a, 'sh-room'); await shot(b, 'sh-room-390')
    // Neither the friend's browser nor a watcher's was ever told where a ship is that has not gone down.
    for (const s of sent.filter((x) => x.includes('"playing"'))) assert.deepEqual(JSON.parse(s).seas[0].ships, [null, null, null, null, null])
    assert.equal(await w.locator('.ship').count(), 1); await shot(w, 'sh-watch')
    await a.locator('.play-side').getByRole('button', { name: /Nói|nói/ }).first().waitFor()
    // Down to the last cell of An's last ship.
    await now("update private.ship_rooms set shots = shots || array[200,201,202,203,204,210,211,212,213,220,221,222,230,231,232,240], version = version + 1 where id = $1")
    await hit(b, '.foe', 0, true); await fire(b, 41); await b.getByRole('heading', { name: 'Bạn thắng!' }).waitFor(); await a.getByRole('heading', { name: 'Bạn thua' }).waitFor(); await w.getByRole('heading', { name: 'Bình thắng' }).waitFor(); await shot(a, 'sh-lost')
    await a.getByRole('button', { name: 'Ván nữa' }).click(); await saw(a, 'Chờ Bình đồng ý chơi tiếp.'); await b.getByRole('button', { name: 'Chơi tiếp với An' }).click()
    for (const p of [a, b]) await p.getByRole('button', { name: 'Ra khơi' }).click()
    // Bình fires first now, and leaves it too long.
    await b.locator('.foe.active .live').waitFor(); await now("update private.ship_rooms set turn_at = now() - interval '1 hour', version = version + 1 where id = $1"); await a.locator('.foe.active .live').waitFor({ timeout: 15_000 })
    await b.getByRole('button', { name: 'Đầu hàng' }).click(); await b.getByRole('button', { name: /^Chắc chắn/ }).click(); await saw(a, 'Bình đã đầu hàng.'); assert.equal(await wide(b), false)
    await b.getByRole('button', { name: 'Rời phòng' }).click(); await b.getByRole('button', { name: /^Chắc chắn/ }).click(); await a.getByRole('button', { name: 'Chờ người mới' }).click(); await a.getByLabel('Link mời').waitFor()
    await a.goto(`${base}#/ban-tau/ho-so`); await saw(a, 'trên 2 ván')
    assert.deepEqual([...b.problems, ...w.problems], [])
    return a
  },
  'khai hoang: three settle an island, trade, build, meet the robber and win': async () => {
    const a = await open(), b = await open({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true }), c = await open({ colorScheme: 'dark' }), all = [a, b, c]
    await a.goto(`${base}#/khai-hoang`); await saw(a, 'Dựng làng, làm đường'); await a.waitForTimeout(1200); await shot(a, 'land-home'); await a.goto(`${base}#/khai-hoang/huong-dan`); await saw(a, 'Năm loại thẻ'); await shot(a, 'land-guide')
    await a.getByRole('link', { name: 'Bạn bè', exact: true }).click(); await a.getByRole('button', { name: '7 điểm, ván ngắn' }).click(); await a.getByRole('button', { name: 'Mở phòng', exact: true }).click()
    await a.getByRole('button', { name: 'Ngồi màu đỏ' }).click(); await a.getByLabel('Tên của bạn').fill('An'); await a.getByRole('button', { name: 'Ngồi vào', exact: true }).click(); await saw(a, 'Gửi link cho bạn bè')
    const link = a.url(), id = link.split('/').at(-1); await shot(a, 'land-waiting')
    for (const [p, colour, name] of [[b, 'xanh', 'Bình'], [c, 'tím', 'Chi']]) { await p.goto(link); await p.getByRole('button', { name: `Ngồi màu ${colour}` }).click(); await p.getByLabel('Tên của bạn').fill(name); await p.getByRole('button', { name: 'Ngồi vào', exact: true }).click(); await admit(a); await saw(p, 'Đang chờ An bấm bắt đầu') }
    await start(a)
    // Everybody settles twice; whoever has the lit places is to move.
    for (let n = 0; n < 12; n++) {
      const p = await Promise.any(all.map((x) => x.locator('.spots .spot').first().waitFor().then(() => x))), spots = p.locator('.spots .spot'), what = n % 2 ? 'Làm đường ở đây' : 'Dựng làng ở đây'
      if (n % 2 === 0) assert.ok(await spots.count() > 20)
      if (n === 4) await shot(p, 'land-settle')
      await spots.nth(n % 2 ? 0 : Math.floor(await spots.count() / 2)).locator('.hit').click(); await p.getByRole('button', { name: what }).click(); await a.waitForFunction((k) => document.querySelectorAll('[data-home], [data-road]').length === k, n + 1)
      await Promise.all(all.map((x) => x.waitForFunction((k) => document.querySelectorAll('[data-home], [data-road]').length === k, n + 1)))
    }
    await Promise.all(all.map((x) => x.locator('.score').first().waitFor())); assert.equal(await a.locator('.score').first().innerText(), '2')
    const put = (set, ...args) => fake.admin(`update private.land_rooms set ${set}, turn_at = clock_timestamp(), step = step + 1, version = version + 1 where id = $1`, [id, ...args])
    // An rolls: the dice fly and everybody reads the same sum.
    await put("side = 1, phase = 'roll', rolled = false"); await a.getByRole('button', { name: 'Gieo xúc xắc' }).click(); await a.locator('.sum').waitFor(); await shot(a, 'land-rolled'); await b.locator('.past .land-row', { hasText: 'An gieo được' }).waitFor(); await shot(c, 'land-dark')
    // A trade with Bình on the phone, turned down by Chi.
    await put("side = 1, phase = 'main', rolled = true, owes = '{0,0,0,0}', hands = '{3,1,2,1,3, 0,2,1,0,1, 0,0,1,0,0, 0,0,0,0,0}'"); await a.getByRole('button', { name: 'Trao đổi' }).click()
    await a.getByRole('group', { name: 'Bạn đưa' }).getByRole('button', { name: 'Thêm gỗ' }).click(); await a.getByRole('group', { name: 'Bạn muốn' }).getByRole('button', { name: 'Thêm gạch' }).click(); await shot(a, 'land-trade'); await a.getByRole('button', { name: 'Rao với mọi người' }).click()
    await b.getByRole('button', { name: 'Đồng ý đổi' }).waitFor(); await shot(b, 'land-offer'); await b.evaluate(() => scrollTo(0, 0)); await b.getByRole('button', { name: 'Phóng to' }).click(); await b.waitForTimeout(900); await shot(b, 'land-near'); await b.getByRole('button', { name: 'Thu nhỏ' }).click(); await shot(b, 'land-phone'); assert.equal(await wide(b), false); assert.ok(await c.getByRole('button', { name: 'Bạn không đủ để đổi' }).isDisabled())
    await b.getByRole('button', { name: 'Đồng ý đổi' }).click(); await c.getByRole('button', { name: 'Không đổi' }).click(); await a.getByRole('button', { name: 'Đổi với Bình' }).click(); await a.locator('.flights span').first().waitFor(); await a.waitForTimeout(350); await shot(a, 'land-flying')
    await a.locator('.land-row', { hasText: 'Bạn đổi với Bình: 1 gỗ lấy 1 gạch' }).waitFor(); await b.locator('.land-row', { hasText: 'An đổi với Bạn' }).waitFor(); await b.waitForFunction(() => document.querySelector('[data-at="good-0"] b').textContent === '1')
    // A road, a town, a card.
    await a.getByRole('button', { name: /^Đường/ }).click(); await a.locator('.spots .spot').first().click(); await shot(a, 'land-build'); await a.getByRole('button', { name: 'Làm đường ở đây' }).click()
    await a.getByRole('button', { name: /^Thành phố/ }).click(); await a.locator('.spots .spot').first().click(); await a.getByRole('button', { name: 'Lên thành phố', exact: true }).click(); await a.waitForFunction(() => document.querySelector('.score').textContent === '3')
    await put("hands[3:5] = '{1,1,1}', deck[1] = 1"); await a.getByRole('button', { name: /^Mua thẻ/ }).click(); await a.getByRole('button', { name: 'Lính gác' }).click(); await saw(a, 'Thẻ mới mua, lượt sau mới dùng được')
    // A seven: Bình throws away half on the phone, then the robber takes one from him.
    await put("phase = 'drop', hands = '{1,0,0,0,0, 2,2,2,2,0, 0,0,0,0,0, 0,0,0,0,0}', owes = '{0,4,0,0}'"); await saw(a, 'Đang chờ Bình bỏ bớt bài'); const drop = b.getByRole('group', { name: 'Chọn lá để bỏ' })
    for (const g of ['gỗ', 'gạch', 'lúa', 'trâu']) await drop.getByRole('button', { name: `Thêm ${g}` }).click()
    await shot(b, 'land-drop'); await b.getByRole('button', { name: 'Bỏ 4 lá' }).click(); await saw(a, 'Chọn ô để đưa tướng cướp tới'); await shot(a, 'land-robber')
    const near = await a.evaluate(() => 0).then(async () => { const n = await a.locator('.spots .spot').count(); for (let i = 0; i < n; i++) { await a.locator('.spots .spot').nth(i).click({ position: { x: 12, y: 30 } }); if (await a.getByRole('button', { name: 'Lấy của Bình' }).count()) return i } return -1 }); assert.ok(near >= 0)
    await a.getByRole('button', { name: 'Lấy của Bình' }).click(); await a.locator('.land-row', { hasText: /lấy 1 (gỗ|gạch|lúa|trâu) của Bình/ }).waitFor(); await c.locator('.land-row', { hasText: 'An dời tướng cướp, lấy 1 lá của Bình' }).waitFor()
    // A watcher sees the island but nobody's hand.
    const w = await open(); await w.goto(`${link}/xem`); await saw(w, 'Bạn đang xem ván này'); assert.equal(await w.locator('.goods').count(), 0)
    // Bình leaves, the machine goes on for him; then hidden points win it for An.
    await b.getByRole('button', { name: 'Rời phòng' }).click(); await b.getByRole('button', { name: 'Chắc chắn rời phòng?' }).click(); await a.getByRole('button', { name: 'Hết lượt' }).click(); await a.locator('.land-row', { hasText: /Máy xanh gieo được/ }).waitFor({ timeout: 20_000 })
    await put("side = 1, phase = 'main', rolled = true, owes = '{0,0,0,0}', cards[2] = 4, hands = '{0,0,2,0,3, 0,0,0,0,0, 0,0,0,0,0, 0,0,0,0,0}'"); await a.getByRole('button', { name: /^Thành phố/ }).click(); await a.locator('.spots .spot').first().click(); await a.getByRole('button', { name: 'Lên thành phố', exact: true }).click()
    await saw(a, 'Bạn thắng!'); await saw(c, 'An thắng'); await shot(a, 'land-over'); assert.equal(await wide(b), false)
    await a.getByRole('button', { name: 'Chơi ván nữa' }).click(); await a.waitForFunction(() => !document.querySelector('[data-home]'))
    for (const p of [b, c, w]) assert.deepEqual(p.problems, [])
    return a
  },
  'la cuoi: friends, machines, colours, a forgotten call and a stack of draw cards': async () => {
    const phone = { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }, a = await open(), b = await open(phone), c = await open({ ...phone, colorScheme: 'dark' }), w = await open(), btn = (p, name, exact = false) => p.getByRole('button', { name, exact })
    await a.goto(`${base}#/la-cuoi`); await saw(a, 'Luật kiểu Uno'); await shot(a, 'uno-home'); await a.goto(`${base}#/la-cuoi/huong-dan`); await saw(a, 'Các lá bài'); await shot(a, 'uno-guide')
    await b.goto(`${base}#/la-cuoi/huong-dan`); await saw(b, 'Các lá bài'); await b.waitForTimeout(600); await shot(b, 'uno-guide-phone'); assert.equal(await wide(b), false)
    await a.getByRole('link', { name: 'Bạn bè', exact: true }).click(); await shot(a, 'uno-new'); await btn(a, 'Mở phòng', true).click(); await btn(a, 'Ngồi ghế 1', true).click(); await a.getByLabel('Tên của bạn').fill('An'); await btn(a, 'Ngồi vào ghế').click(); await saw(a, 'Bạn là chủ phòng')
    const link = a.url(), id = link.split('/').at(-1); assert.match(id, /^2[a-z0-9]{8}$/)
    for (const [p, n, name] of [[b, 3, 'Bình'], [c, 5, 'Chi']]) { await p.goto(link); await btn(p, `Ngồi ghế ${n}`, true).click(); await p.getByLabel('Tên của bạn').fill(name); await btn(p, 'Ngồi vào ghế').click(); await saw(p, 'Đang chờ An đồng ý'); if (n === 3) await shot(a, 'uno-ask'); await admit(a); await saw(p, 'bấm chia bài') }
    await btn(a, 'Thêm máy ghế 7').click(); await saw(a, 'Máy 1'); await a.waitForTimeout(500); await shot(a, 'uno-waiting'); if (shots) { await a.setViewportSize({ width: 360, height: 740 }); await a.waitForTimeout(300); await shot(a, 'uno-waiting-host-phone'); await a.setViewportSize({ width: 1280, height: 860 }) } await shot(b, 'uno-waiting-phone'); assert.equal(await wide(b), false); await w.goto(link); await saw(w, 'Bạn đang xem')
    await btn(a, 'Chia bài', true).click(); await a.waitForTimeout(550); await shot(a, 'uno-deal'); await a.waitForTimeout(2200); await shot(a, 'uno-hand'); await shot(b, 'uno-hand-phone'); await shot(c, 'uno-hand-dark'); assert.equal(await wide(b), false); assert.equal(await w.locator('.un-hand').count(), 0); await shot(w, 'uno-watch')
    // Kinds as numbers: colour * 13 + face. Red 5 on top; seats 0, 2 and 4 are people, 6 is the machine.
    const put = (hands, top, turn, set = '') => fake.admin(`update private.uno_rooms set hands = $2::jsonb, pile = array[$3::int], colour = $3::int / 13, deck = array(select g from generate_series(0, 215) g where (case when g % 54 >= 52 then true when g % 54 % 13 = 0 then g < 54 else g < 108 end) and g <> $3::int and not exists (select 1 from jsonb_array_elements($2::jsonb) h, jsonb_array_elements_text(h) x where x::int = g)), turn = $4, dir = 1, due = 0, drawn = null, naked = 0, away = array_fill(false, array[8]), lapses = array_fill(0, array[8]), turn_ms = 60000${set}, turn_at = clock_timestamp(), step = step + 1, version = version + 1 where id = $1`, [id, JSON.stringify(hands), top, turn])
    const cards = (p) => p.locator('.un-hand li').count(), has = (p, n) => p.waitForFunction((n) => document.querySelectorAll('.un-hand li').length === n, n)
    await put([[1, 52], [], [2, 15, 28], [], [3, 16, 40], [], [29, 30, 31], []], 5, 1); await btn(a, 'Đánh đổi màu').waitFor(); await btn(a, 'Đánh 1 đỏ').click()
    await saw(a, 'An').catch(() => {}); await btn(a, 'Lá cuối!', true).waitFor(); await btn(b, 'Bắt An quên hô!').waitFor(); await shot(b, 'uno-catch-phone'); await btn(b, 'Bắt An quên hô!').click(); await saw(a, 'Bạn quên hô, bị Bình bắt và rút 2 lá'); await has(a, 3)
    // Said in time, with a wild card and its colour chosen.
    await put([[1, 52], [], [2, 15, 28], [], [3, 16, 40], [], [29, 30, 31], []], 5, 1); await has(a, 2); await btn(a, 'Hô “Lá cuối!”').click(); await btn(a, 'Đánh đổi màu').click(); await saw(a, 'Chọn màu cho lá'); await shot(a, 'uno-colour'); await btn(a, 'Xanh lá', true).click()
    await saw(b, 'Màu xanh lá'); await b.locator('.un-seat', { hasText: 'Lá cuối!' }).waitFor(); assert.equal(await btn(b, 'Bắt An quên hô!').count(), 0)
    // Two draw cards in a row: Chi has none and takes four.
    await put([[1, 14, 27], [], [12, 15, 28], [], [3, 16, 40], [], [25, 30, 31], []], 5, 3); await btn(b, 'Đánh cộng 2 đỏ').click(); await btn(c, 'Rút 2 lá').first().waitFor(); await c.waitForTimeout(600); await shot(c, 'uno-due-dark'); await c.locator('.un-do').getByRole('button', { name: 'Rút 2 lá' }).click(); await has(c, 5); await saw(b, 'Chi phải rút 2 lá')
    // Many cards on a small phone.
    await put([[1, 14, 27], [], Array.from({ length: 24 }, (_, i) => i * 2 + 1), [], [3, 16, 40], [], [25, 30, 31], []], 5, 3); await has(b, 24); await b.waitForTimeout(700); await shot(b, 'uno-many-phone'); assert.equal(await wide(b), false)
    if (shots) await b.screenshot({ path: join(shots, 'uno-many-full.png'), fullPage: true })
    // The last card, then the hands of the others for everybody to see, and the next hand once all agree.
    await put([[1], [], [2, 15, 53], [], [3, 16, 40], [], [25, 30, 31], []], 5, 1); await has(a, 1); await btn(a, 'Đánh 1 đỏ').click(); await saw(a, 'thắng ván này!'); await saw(b, 'An thắng ván này'); await a.waitForTimeout(500); await shot(a, 'uno-over'); await shot(c, 'uno-over-dark'); assert.equal(await wide(c), false)
    for (const p of [a, b, c]) await btn(p, 'Ván tiếp').click(); await a.locator('.un-hand').waitFor(); await saw(a, 'Ván 1')
    await fake.admin('update private.uno_rooms set turn = 7, turn_at = clock_timestamp(), step = step + 1, version = version + 1 where id = $1', [id]); await a.waitForFunction(() => /Máy 1 (đánh|rút)/.test(document.querySelector('.un-log')?.textContent ?? ''))
    // Somebody new takes the machine's cards at once.
    await w.getByLabel('Tên của bạn').fill('Dũng'); await btn(w, 'Vào chơi thay máy').click(); await admit(a); await w.locator('.un-hand').waitFor(); await saw(a, 'Dũng')
    await a.goto(`${base}#/la-cuoi/ho-so`); await saw(a, 'An').catch(() => {}); await saw(a, 'Tổng điểm'); await shot(a, 'uno-profile')
    // Alone against seven machines.
    const z = await open(phone); await z.goto(`${base}#/la-cuoi/dau-may`); await btn(z, '7 máy').click(); await z.getByLabel('Tên của bạn').fill('Em'); await shot(z, 'uno-solo'); await btn(z, /^Đổi môn/).click(); await z.waitForTimeout(300); await shot(z, 'uno-menu-phone'); await z.keyboard.press('Escape'); if (await z.locator('#sport-list').isVisible()) await btn(z, /^Đổi môn/).click(); await btn(z, 'Chia bài', true).click(); await z.locator('.un-hand li').nth(6).waitFor(); await z.waitForTimeout(2600); await shot(z, 'uno-eight-phone'); assert.equal(await wide(z), false)
    if (shots) await z.screenshot({ path: join(shots, 'uno-eight-full.png'), fullPage: true })
    for (const p of [a, b, c, w, z]) assert.deepEqual(p.problems, [])
    return a
  },
  'bau cua: friends around the mat, the bank, a forgotten round and machines': async () => {
    const phone = { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }, a = await open(), b = await open(phone), c = await open({ ...phone, colorScheme: 'dark' }), w = await open(), btn = (p, name, exact = false) => p.getByRole('button', { name, exact })
    await a.goto(`${base}#/bau-cua`); await saw(a, 'Trò ngày Tết'); await shot(a, 'crab-home'); await a.goto(`${base}#/bau-cua/huong-dan`); await saw(a, 'Sáu hình'); await shot(a, 'crab-guide')
    await b.goto(`${base}#/bau-cua`); await saw(b, 'Trò ngày Tết'); await shot(b, 'crab-home-phone'); assert.equal(await wide(b), false); await b.goto(`${base}#/bau-cua/huong-dan`); await saw(b, 'Sáu hình'); if (shots) await b.screenshot({ path: join(shots, 'crab-guide-phone.png'), fullPage: true }); assert.equal(await wide(b), false)
    await a.getByRole('link', { name: 'Bạn bè', exact: true }).click(); await btn(a, 'Chủ phòng', true).click(); await shot(a, 'crab-new'); await btn(a, 'Mở phòng', true).click(); await btn(a, 'Ngồi ghế 1', true).click(); await a.getByLabel('Tên của bạn').fill('An'); await btn(a, 'Ngồi vào ghế').click(); await saw(a, 'Bạn')
    const link = a.url(), id = link.split('/').at(-1); assert.match(id, /^1[a-z0-9]{8}$/)
    for (const [p, n, name] of [[b, 3, 'Bình'], [c, 5, 'Chi']]) { await p.goto(link); await btn(p, `Ngồi ghế ${n}`, true).click(); await p.getByLabel('Tên của bạn').fill(name); await btn(p, 'Ngồi vào ghế').click(); await saw(p, 'Đang chờ An đồng ý'); await admit(a); await saw(a, name); await p.locator('.un-seat', { hasText: 'Bạn' }).waitFor() }
    await w.goto(link); await btn(a, 'Thêm máy ghế 7').click(); await saw(a, 'Máy 1'); await a.waitForTimeout(400); await shot(a, 'crab-waiting'); await shot(b, 'crab-waiting-phone'); assert.equal(await wide(b), false)
    // The host has the bank: the others put down, a mistake is taken back, and the bowl goes up at the host's word.
    await btn(a, 'Xóc bát', true).click(); await saw(a, 'Đang xóc'); await a.waitForTimeout(300); await shot(a, 'crab-shake'); await saw(a, 'Ván này bạn cầm cái'); assert.equal(await btn(a, 'Mở bát').isDisabled(), true)
    const put = (p, chip, name) => btn(p, `Đặt ${chip} vào ${name}`).click(), total = (p, n) => p.locator('.cr-chips').getByText(`Đã đặt ${n}/20`).waitFor()
    await btn(b, '5 điểm', true).click(); await put(b, 5, 'cua'); await put(b, 5, 'cua'); await put(b, 5, 'gà'); await total(b, 15); await btn(b, 'Hoàn tác').click(); await total(b, 10); await btn(b, '2 điểm', true).click(); await put(b, 2, 'tôm'); await total(b, 12)
    await btn(c, '10 điểm', true).click(); await put(c, 10, 'nai'); await put(c, 10, 'nai'); await put(c, 10, 'nai'); await saw(c, 'Đủ mức 20')
    await a.locator('.cr-mat li', { hasText: 'Cua' }).locator('.cr-chip', { hasText: '10' }).waitFor(); await a.waitForTimeout(2800); await shot(a, 'crab-bank'); await shot(b, 'crab-bet-phone'); await shot(c, 'crab-bet-dark'); assert.equal(await wide(b), false)
    assert.equal(await w.locator('.cr-chips').count(), 0); assert.equal(await w.locator('.cr-dish .dice').isVisible(), false)
    await btn(b, 'Đặt xong').click(); await btn(c, 'Đặt xong').click(); await saw(a, 'Mọi người đặt xong rồi'); await btn(a, 'Mở bát').click()
    await a.waitForTimeout(450); await shot(a, 'crab-lift'); await a.waitForTimeout(350); await shot(a, 'crab-lift-2'); for (const p of [a, b, c, w]) await p.locator('.cr-mat.told').waitFor(); await a.waitForTimeout(900); await shot(a, 'crab-told'); await shot(b, 'crab-told-phone'); await shot(c, 'crab-told-dark'); await shot(w, 'crab-watch')
    // What everybody sees adds up: what the pictures show, what it pays, and the bank on the other side.
    const read = (p) => p.evaluate(() => ({ dice: document.querySelector('.cr-dish').getAttribute('aria-label').split(': ')[1].split(', '), pts: Object.fromEntries([...document.querySelectorAll('.cr-table [data-seat]')].map((e) => [e.dataset.seat, Number(e.querySelector('.pts').textContent.replace('−', '-'))])) }))
    const { dice, pts } = await read(b), n = (x) => dice.filter((d) => d === x).length, pay = (x, bet) => bet * (n(x) || -1)
    assert.equal(pts[2], pay('cua', 10) + pay('tôm', 2)); assert.equal(pts[4], pay('nai', 20)); assert.equal(pts[0] + pts[2] + pts[4] + pts[6], 0); assert.deepEqual(await read(w), { dice, pts })
    for (const p of [a, b, c]) await btn(p, 'Ván tiếp').click(); await saw(a, 'Ván 1'); await btn(b, 'Đặt như ván trước').waitFor(); await b.waitForFunction(() => !document.querySelector('.cr-dish.shake')); await btn(b, 'Đặt như ván trước').click(); await total(b, 12)
    // Nobody says that is all: the time runs out and the bowl goes up by itself.
    await a.waitForTimeout(500); await fake.admin("update private.crab_rooms set due_at = clock_timestamp(), step = step + 1, version = version + 1 where id = $1", [id]); await btn(a, 'Ván tiếp').waitFor()
    // Somebody new sits down in the middle and may put down at once.
    await w.getByLabel('Tên của bạn').fill('Dũng'); await btn(w, 'Ngồi vào chơi').click(); await admit(a); await w.locator('.un-seat', { hasText: 'Bạn' }).waitFor()
    await a.goto(`${base}#/bau-cua/ho-so`); await saw(a, 'Các buổi đã chơi'); await saw(a, '2 ván'); await shot(a, 'crab-profile')
    // Alone against seven machines on a small phone.
    const z = await open(phone); await z.goto(`${base}#/bau-cua/dau-may`); await btn(z, '7 máy').click(); await btn(z, 'App', true).click(); await z.getByLabel('Tên của bạn').fill('Em'); await shot(z, 'crab-solo'); await btn(z, /^Đổi môn/).click(); await z.waitForTimeout(300); await shot(z, 'crab-menu-phone'); await z.keyboard.press('Escape')
    await btn(z, 'Xóc bát', true).click(); await btn(z, 'Đặt 2 vào cá').click(); await btn(z, 'Đặt xong').click(); await z.evaluate(() => scrollTo(0, 0)); await z.waitForTimeout(300); await shot(z, 'crab-eight-phone'); assert.equal(await wide(z), false); await btn(z, 'Ván tiếp').waitFor(); await z.waitForTimeout(700); await shot(z, 'crab-eight-told')
    if (shots) await z.screenshot({ path: join(shots, 'crab-eight-full.png'), fullPage: true })
    for (const p of [a, b, c, w, z]) assert.deepEqual(p.problems, [])
    return a
  },
  'ma soi: a village of six through nights, votes, a hunter and a witch': async () => {
    const phone = { viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true }, a = await open(), b = await open(phone), c = await open({ colorScheme: 'dark' }), d = await open(), e = await open(), f = await open(), all = [a, b, c, d, e, f], names = ['An', 'Bình', 'Chi', 'Dũng', 'Em', 'Phúc']
    await a.goto(`${base}#/ma-soi`); await saw(a, 'app làm quản trò'); await shot(a, 'wolf-home'); await a.goto(`${base}#/ma-soi/huong-dan`); await saw(a, 'Sáu vai'); await shot(a, 'wolf-guide')
    await a.getByRole('link', { name: 'Bạn bè', exact: true }).click(); await a.getByRole('button', { name: '2 phút' }).click(); await shot(a, 'wolf-new'); await a.getByRole('button', { name: 'Mở phòng', exact: true }).click(); await saw(a, 'Làng đang tụ họp')
    const link = a.url(), id = link.split('/').at(-1)
    for (const [i, p] of all.entries()) { if (i) await p.goto(link); await p.getByRole('button', { name: `Ngồi ghế ${i + 1}`, exact: true }).click(); await p.getByLabel('Tên của bạn').fill(names[i]); await p.getByRole('button', { name: 'Ngồi vào', exact: true }).click(); if (i) await admit(a); await p.locator('.wo-folk .me').waitFor(); if (i === 1) { await saw(a, 'Còn thiếu 2 người'); await shot(b, 'wolf-waiting-phone') } }
    await saw(a, '6/12 người'); await shot(a, 'wolf-waiting'); const w = await open(); await w.goto(`${link}/xem`); await saw(w, 'Chủ phòng bấm bắt đầu là ván')
    await start(a); await saw(a, 'Đêm 1'); await a.locator('.wo-mine').waitFor()
    const put = (set) => fake.admin(`update private.wolf_rooms set ${set}, turn_at = clock_timestamp(), step = step + 1, version = version + 1 where id = $1`, [id]), tap = (p, what) => p.getByRole('button', { name: what }).click()
    await put("cast_ = '{1,2,3,4,5,6,0,0,0,0,0,0}'"); await saw(a, 'Bạn là Ma sói'); await saw(b, 'Bạn là Tiên tri'); await a.waitForTimeout(1300); await shot(a, 'wolf-night'); assert.equal(await b.getByRole('button', { name: 'Nói một câu' }).count(), 0)
    await tap(b, 'Soi An'); await shot(b, 'wolf-seer-phone'); await b.getByRole('button', { name: 'Soi An', exact: true }).last().click(); await saw(b, 'An là ma sói!'); assert.equal(await wide(b), false)
    await tap(c, 'Che cho Bình'); await c.getByRole('button', { name: 'Che cho Bình', exact: true }).last().click(); await saw(c, 'Bạn chọn che cho Bình')
    await tap(a, 'Cắn Phúc'); await a.getByRole('button', { name: 'Cắn Phúc', exact: true }).last().click(); await saw(d, 'Đêm nay sói cắn Phúc'); assert.equal(await e.getByText('sói cắn').count(), 0)
    await tap(d, 'Cứu Phúc'); await shot(d, 'wolf-witch'); await tap(d, /^Chốt: cứu Phúc/); await saw(e, 'Đêm qua không ai chết'); await e.waitForTimeout(1300); await shot(e, 'wolf-day')
    for (const p of [a, b, c, d]) await tap(p, /Sẵn sàng bỏ phiếu/)
    // The hunter hangs and takes the witch along.
    await saw(b, 'Ngày 1, bỏ phiếu'); for (const p of [a, c, d]) { await tap(p, 'Treo Em'); await p.getByRole('button', { name: 'Treo Em', exact: true }).last().click(); await saw(p, 'treo Em') }
    await shot(b, 'wolf-vote-phone'); await tap(b, 'Treo An'); await b.getByRole('button', { name: 'Treo An', exact: true }).last().click(); await b.waitForTimeout(900); await shot(c, 'wolf-vote-dark'); await tap(e, 'Không treo ai'); await tap(f, 'Không treo ai')
    await saw(e, 'vừa chết'); await tap(e, 'Bắn Dũng'); await shot(e, 'wolf-hunter'); await e.getByRole('button', { name: 'Bắn Dũng', exact: true }).last().click(); await saw(b, 'Em bắn Dũng (Phù thủy)'); await b.waitForTimeout(900); await shot(b, 'wolf-verdict-phone')
    assert.equal(await d.getByRole('button', { name: 'Nói một câu' }).count(), 0); await saw(a, 'Đêm 2'); await saw(d, 'Bạn đã chết nên thấy hết mọi vai'); await d.waitForTimeout(1300); await shot(d, 'wolf-ghost')
    await saw(w, 'Đêm 2'); assert.equal(await w.locator('.wo-folk .role-sign').count(), 2); await shot(w, 'wolf-watch')
    // Bình bitten, Chi leaves: two wolves' worth of quiet, and the wolf has won.
    await tap(a, 'Cắn Bình'); await a.getByRole('button', { name: 'Cắn Bình', exact: true }).last().click(); await tap(c, 'Che cho Phúc'); await c.getByRole('button', { name: 'Che cho Phúc', exact: true }).last().click(); await tap(b, 'Soi Phúc'); await b.getByRole('button', { name: 'Soi Phúc', exact: true }).last().click(); await saw(c, 'Đêm qua Bình (Tiên tri) chết')
    await c.getByRole('button', { name: 'Rời phòng' }).click(); await c.getByRole('button', { name: 'Chắc chắn rời phòng?' }).click(); await saw(a, 'Phe sói thắng, bạn thắng!'); await saw(f, 'Phe sói thắng, bạn thua'); await a.waitForTimeout(1300); await shot(a, 'wolf-over'); await shot(b, 'wolf-over-phone'); assert.equal(await wide(b), false)
    await tap(a, 'Chơi ván nữa'); await saw(f, 'Đêm 1'); await f.goto(`${base}#/ma-soi/ho-so`); await saw(f, 'Dân làng'); await shot(f, 'wolf-profile')
    for (const p of [b, c, d, e, f, w]) assert.deepEqual(p.problems, [])
    return a
  },
  'ma soi: the village keeps every microphone shut at night, and those of the dead for good': async () => {
    const live = fakeRealtime(), a = await open(), b = await open(), mic = (p) => p.locator('#voice-box [role=switch]').first(), is = (p, on, text) => p.waitForFunction(([on, text]) => { const x = document.querySelector('#voice-box [role=switch]'); return x?.ariaChecked === on && x.textContent.includes(text) }, [on, text])
    for (const p of [a, b]) { await live(p.context()); await p.addInitScript(() => { const R = RTCPeerConnection; window.RTCPeerConnection = class extends R { constructor(x) { super({ ...x, iceServers: [] }) } } }) }
    await a.goto(`${base}#/ma-soi/ban-be`); await a.getByRole('button', { name: 'Mở phòng', exact: true }).click(); await saw(a, 'Làng đang tụ họp'); const link = a.url(), id = link.split('/').at(-1); await b.goto(link)
    for (const [p, name] of [[a, 'An'], [b, 'Bình']]) { await p.getByLabel('Tên của bạn').fill(name); await p.getByRole('button', { name: 'Ngồi chỗ bất kỳ' }).click(); if (p === b) await admit(a); await p.locator('.voice-now').click(); await p.getByRole('button', { name: p === a ? 'Vào nói chuyện' : 'Chỉ nghe' }).click() }
    await a.locator('.voice-now').click(); // letting somebody in was a tap outside the box
    await is(a, 'true', 'Micro của bạn'); await is(b, 'false', 'Micro của bạn')
    const put = (set) => fake.admin(`update private.wolf_rooms set ${set}, turn_at = clock_timestamp(), step = step + 1, version = version + 1 where id = $1`, [id])
    await put("tokens[3] = gen_random_uuid(), tokens[4] = gen_random_uuid(), names[3] = 'Chi', names[4] = 'Dũng'"); await saw(a, '4/12 người'); await a.keyboard.press('Escape'); await start(a); await a.locator('.voice-now').click()
    await is(a, 'false', 'Micro tắt đến sáng'); assert.ok(await mic(a).isDisabled()); await shot(a, 'wolf-voice')
    // Morning: whoever was talking talks again, whoever only listened still does.
    await put("phase = 'day', limit_ms = 90000"); await is(a, 'true', 'Micro của bạn'); await is(b, 'false', 'Micro của bạn')
    await put('alive[1] = false'); await is(a, 'false', 'Người chết không nói'); assert.ok(await mic(a).isDisabled()); assert.ok(await mic(b).isEnabled())
    assert.deepEqual(b.problems, []); return a
  },
  'hosts: settings, passing the room on, taking over, closing, and rooms nobody joins': async () => {
    const a = await open(), b = await open({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true })
    // For two: the friend waits for the host, who changes sides and time first.
    await a.goto(`${base}#/co-caro/ban-be`); await a.getByLabel('Tên của bạn').fill('An'); await a.getByRole('button', { name: 'X', exact: true }).click(); await a.getByRole('button', { name: 'Tạo phòng' }).click()
    const two = await a.getByLabel('Link mời').inputValue(); await saw(a, /tự đóng sau/); await shot(a, 'host-two-alone'); assert.equal(await a.getByRole('button', { name: 'Bắt đầu ván' }).count(), 0)
    await b.goto(two); await b.getByLabel('Tên của bạn').fill('Bình'); await b.getByRole('button', { name: 'Vào chơi' }).click(); await admit(a); await saw(b, 'Đang chờ An bấm bắt đầu'); assert.equal(await b.getByText('Cài đặt').count(), 0); await shot(b, 'host-two-guest'); assert.equal(await wide(b), false)
    await saw(a, 'Bình đã vào phòng'); assert.equal(await a.getByText(/tự đóng sau/).count(), 0); await a.locator('.host-box').getByRole('button', { name: 'O', exact: true }).click(); await a.locator('.host-box').getByRole('button', { name: '30 phút' }).click(); await saw(b, 'Bạn cầm quân X, 30 phút'); await shot(a, 'host-two')
    // Passed on, the friend begins; the first host may simply go.
    await a.getByRole('button', { name: 'Rời phòng' }).click(); await shot(a, 'host-two-leave'); await a.getByRole('button', { name: 'Ở lại' }).click()
    await a.getByRole('button', { name: 'Giao quyền chủ phòng' }).click(); await a.getByRole('button', { name: 'Bình', exact: true }).click(); await saw(b, 'Bạn là chủ phòng'); await saw(a, 'Đang chờ Bình bấm bắt đầu')
    await a.getByRole('button', { name: 'Rời phòng' }).click(); await a.getByRole('button', { name: 'Chắc chắn rời phòng?' }).click(); await a.waitForURL(/ban-be$/); await saw(b, 'Gửi link này cho bạn của bạn')
    await b.getByRole('button', { name: 'Đóng phòng' }).click(); await b.getByRole('button', { name: 'Đóng phòng thật?' }).click(); await b.waitForURL(/ban-be$/); await a.goto(two); await saw(a, 'Phòng đã đóng')
    // Poker: a host who goes quiet is replaced, and closing sends everybody away.
    await a.goto(`${base}#/poker/ban-be`); await a.getByRole('button', { name: 'Mở bàn' }).click(); await a.getByRole('button', { name: 'Ngồi đây, ghế 1', exact: true }).click(); await a.locator('.pod.own').waitFor(); await saw(a, 'Bạn là chủ bàn')
    const link = await a.getByLabel('Link mời').inputValue(), id = link.split('/').pop(); await b.goto(link); await b.getByRole('button', { name: 'Ngồi đây, ghế 5', exact: true }).click(); await admit(a); await b.locator('.pod.own').waitFor()
    await a.locator('.host-box').getByLabel('Small blind').fill('25'); await a.keyboard.press('Enter'); await saw(b, 'blinds 25/50'); await a.locator('.host-box').getByLabel('Buy-in', { exact: true }).fill('100'); await a.keyboard.press('Enter'); await saw(b, 'Buy-in 100 chip, blinds 5/10'); await shot(a, 'host-poker-stakes'); await b.locator('.host-box').scrollIntoViewIfNeeded(); await saw(b, 'Chủ bàn: An'); await shot(b, 'host-poker-guest')
    await a.goto('about:blank'); await fake.admin("update private.poker_rooms set owner_at = now() - interval '3 minutes', version = version + 1 where id = $1", [id]); await b.getByRole('button', { name: 'Làm chủ bàn' }).click(); await saw(b, 'Bạn là chủ bàn')
    await a.goto(link); await saw(a, 'Chủ bàn: Bình'); await b.getByRole('button', { name: 'Rời bàn' }).click(); await b.locator('.leaving').scrollIntoViewIfNeeded(); await shot(b, 'host-poker-leave'); assert.equal(await wide(b), false)
    await b.getByRole('button', { name: 'Đóng bàn cho mọi người' }).click(); await b.getByRole('button', { name: 'Đóng thật?' }).click(); await b.waitForURL(/ban-be$/); await saw(a, 'Bàn đã đóng'); await saw(a, 'Chủ phòng đã đóng'); await shot(a, 'host-closed')
    await a.goto(`${base}#/poker`); assert.equal(await a.getByText('Quay lại bàn đang chơi').count(), 0)
    // Five minutes without company.
    await a.goto(`${base}#/ca-ngua/ban-be`); await a.getByRole('button', { name: 'Mở phòng' }).click(); await a.locator('.race').waitFor(); await saw(a, /tự đóng sau/); await shot(a, 'host-horses')
    await fake.admin("update private.horse_rooms set alone_at = now() - interval '6 minutes', version = version + 1 where id = $1", [a.url().split('/').pop()]); await saw(a, 'Phòng đã đóng'); await saw(a, 'Sau 5 phút không có ai vào')
    assert.deepEqual(b.problems, []); return a
  },
  'poker stakes: dragged or typed, one amount follows the other': async () => {
    const a = await open(), b = await open({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true, colorScheme: 'dark' }), box = (p, name) => p.getByLabel(name, { exact: true }), is = (p, name, v) => p.waitForFunction(([n, v]) => document.querySelector(`input[aria-label="${n}"]`).value === v, [name, v])
    for (const p of [a, b]) { await p.goto(`${base}#/poker/ban-be`); await is(p, 'Buy-in', '1.000'); await is(p, 'Small blind', '5'); await is(p, 'Big blind', '10'); await saw(p, 'Bằng 100 big blind') }
    await shot(a, 'stakes'); await shot(b, 'stakes-phone'); assert.equal(await wide(b), false)
    // Dragging far up and back again leaves the buy-in as it was, since only letting go counts.
    const bar = a.getByRole('slider', { name: 'Blinds (small/big)' }), r = await bar.boundingBox(), y = r.y + r.height / 2, start = await bar.evaluate((e) => Number(e.value) / Number(e.max))
    await a.mouse.move(r.x + 8 + (r.width - 16) * start, y); await a.mouse.down(); await a.mouse.move(r.x + r.width, y, { steps: 5 }); await is(a, 'Big blind', '1.000'); await is(a, 'Buy-in', '1.000'); await a.mouse.move(r.x + r.width * .5, y, { steps: 5 }); await a.mouse.up(); await is(a, 'Small blind', '50'); await is(a, 'Buy-in', '1.000')
    await bar.press('End'); await is(a, 'Small blind', '500'); await is(a, 'Buy-in', '10.000')
    // Typed: anything goes, and what the server would refuse is put right.
    await box(a, 'Big blind').fill('25'); await box(a, 'Buy-in').click(); await is(a, 'Big blind', '26'); await box(a, 'Buy-in').fill('5'); await a.keyboard.press('Enter'); await is(a, 'Buy-in', '20'); await is(a, 'Big blind', '2'); await box(a, 'Buy-in').fill(''); await a.keyboard.press('Enter'); await is(a, 'Buy-in', '20')
    // Straight from typing to the button, as people do.
    await box(b, 'Small blind').fill('30'); await box(b, 'Buy-in').fill('99999999'); await b.getByRole('button', { name: 'Mở bàn' }).click(); await b.waitForURL(/phong/); await saw(b, 'Buy-in 100.000 chip, blinds 30/60')
    await b.getByRole('button', { name: 'Ngồi đây, ghế 1', exact: true }).click(); await b.getByLabel('Tên của bạn').fill('Bình'); await b.getByRole('button', { name: 'Ngồi vào bàn' }).click(); await b.locator('.pod.own').waitFor(); await b.waitForTimeout(400); await shot(b, 'stakes-table'); assert.equal(await wide(b), false); await b.locator('.host-box .slide').first().scrollIntoViewIfNeeded(); await shot(b, 'stakes-host')
    assert.deepEqual(b.problems, []); return a
  },
  'doors: one link, and the host says who plays': async () => {
    const phone = { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }, a = await open(phone), b = await open(phone), c = await open(), bar = (p) => p.locator('.ask-bar')
    await a.goto(`${base}#/poker/ban-be`); await a.getByRole('button', { name: 'Mở bàn' }).click(); await a.getByRole('button', { name: 'Ngồi đây, ghế 1', exact: true }).click(); await a.getByLabel('Tên của bạn').fill('An'); await a.getByRole('button', { name: 'Ngồi vào bàn' }).click(); await a.locator('.pod.own').waitFor()
    const link = await a.getByLabel('Link mời').inputValue(), id = link.split('/').pop(), ask = async (p, name, seat) => { await p.getByLabel('Tên của bạn').fill(name); await p.getByRole('button', { name: `Ngồi đây, ghế ${seat}`, exact: true }).click(); await bar(p).getByText('Đang chờ An đồng ý').waitFor() }
    await b.goto(link); await c.goto(`${link}/xem`); await saw(c, 'Bạn đang xem'); assert.equal(c.url(), link)
    await ask(b, 'Bình', 5); await ask(c, 'Chi', 3); await bar(a).getByText('Bình').waitFor(); await bar(a).getByText('và 1 người nữa').waitFor(); await a.locator('.pod .asked').nth(1).waitFor(); await shot(a, 'door-host-phone'); await shot(b, 'door-guest-phone'); await shot(c, 'door-guest'); for (const p of [a, b, c]) assert.equal(await wide(p), false)
    // The first is let in and sits down without doing anything more, the second is not.
    await admit(a); await b.locator('.pod.own').waitFor(); assert.equal(await bar(b).count(), 0)
    await bar(a).getByText('Chi').waitFor(); await bar(a).getByRole('button', { name: 'Từ chối' }).click(); await bar(c).getByText('An chưa cho bạn vào chơi').waitFor(); await shot(c, 'door-refused'); assert.equal(await bar(a).count(), 0)
    await c.getByRole('button', { name: 'Đã hiểu' }).click(); await c.getByRole('button', { name: 'Ngồi đây, ghế 3', exact: true }).click(); await saw(c, 'Chờ khoảng một phút')
    // Between hands or not, whoever was let in once comes back without asking.
    await a.getByRole('button', { name: 'Chia bài' }).click(); await b.locator('.i-have').waitFor(); await b.getByRole('button', { name: 'Rời bàn' }).click(); await b.getByRole('button', { name: 'Chắc chắn rời bàn?' }).click(); await b.getByRole('button', { name: 'Ngồi ghế bất kỳ' }).click(); await b.locator('.pod.own').waitFor()
    // Asking while a hand is on, giving up, and asking again.
    await fake.admin("update private.asks set at = now() - interval '2 minutes' where room = $1 and state = 'no'", [id]); await c.waitForTimeout(1800); await c.getByRole('button', { name: 'Ngồi đây, ghế 3', exact: true }).click(); await bar(a).getByText('Chi').waitFor(); await shot(a, 'door-host-playing')
    await bar(c).getByRole('button', { name: 'Thôi' }).click(); await bar(a).waitFor({ state: 'detached' }); await c.getByRole('button', { name: 'Ngồi đây, ghế 3', exact: true }).click(); await bar(a).waitFor()
    // An open door lets everybody in who waits.
    const free = a.getByRole('switch', { name: 'Ai cũng vào chơi được' }); assert.equal(await free.getAttribute('aria-checked'), 'false'); await free.click(); await c.locator('.pod.own').waitFor(); await saw(a, 'ai có link cũng ngồi vào chơi được luôn'); await a.locator('.host-box').scrollIntoViewIfNeeded(); await shot(a, 'door-switches')
    // A guest who goes to another page no longer waits.
    const d = await open(); await free.click(); await saw(a, 'ai muốn chơi thì bạn duyệt'); await d.goto(link); await ask(d, 'Dũng', 7); await bar(a).getByText('Dũng').waitFor(); await d.goto(`${base}#/poker`); await bar(a).waitFor({ state: 'detached' }); await a.goto(`${base}#/poker`); await a.goto(link); await a.locator('.pod.own').waitFor()
    // A machine is replaced in the middle of a race.
    await a.goto(`${base}#/ca-ngua/ban-be`); await a.getByRole('button', { name: 'Mở phòng' }).click(); await a.locator('.race').waitFor(); await a.getByRole('button', { name: 'Ngồi chuồng xanh lá' }).click(); const race = a.url()
    await d.goto(race); await d.getByRole('button', { name: 'Ngồi chuồng đỏ' }).click(); await a.locator('.inside .asked').getByText('Dũng').waitFor(); await shot(a, 'door-race-phone'); await bar(a).getByRole('button', { name: 'Từ chối' }).click()
    await a.getByRole('button', { name: 'Thêm máy đỏ' }).click(); await start(a); await b.goto(race); await b.getByRole('button', { name: 'Vào chơi thay máy' }).click(); await admit(a); await b.getByRole('button', { name: 'Rời phòng' }).waitFor()
    // Rooms where nobody picks a seat, and the other tables.
    await a.goto(`${base}#/ban-be`); await a.getByRole('button', { name: 'Tạo phòng' }).click(); await b.goto(await a.getByLabel('Link mời').inputValue()); await b.getByRole('button', { name: 'Vào chơi' }).click(); await a.locator('.chairs .asked').getByText('Bình').waitFor(); await shot(a, 'door-two-phone'); await shot(b, 'door-two-guest'); assert.equal(await wide(b), false); await admit(a); await saw(b, 'Bạn đã vào phòng')
    for (const [path, open, pick, mark, sit] of [['vuot-tuong/ban-be/4', 'Tạo phòng', 'Vào chơi', '.chairs .asked'], ['ban-tau/ban-be', 'Mở phòng', 'Vào chơi', '.ships .asked'], ['bai-binh/ban-be', 'Mở phòng', 'Ngồi chỗ 2', '.bi-seats .asked', 'Ngồi chỗ 1'], ['khai-hoang/ban-be', 'Mở phòng', 'Ngồi màu xanh', '.tribe .asked', 'Ngồi màu đỏ'], ['ma-soi/ban-be', 'Mở phòng', 'Ngồi ghế 2', '.wo-one .asked', 'Ngồi ghế 1']]) {
      await a.goto(`${base}#/${path}`); await a.getByRole('button', { name: open, exact: true }).click(); await a.waitForURL(/phong/); if (sit) await a.getByRole('button', { name: sit, exact: true }).click()
      await b.goto(a.url()); await b.getByRole('button', { name: pick, exact: true }).click(); await a.locator(mark).getByText('Bình').waitFor(); await shot(a, `door-${path.split('/')[0]}`); assert.equal(await wide(a), false, path); await admit(a); await bar(b).waitFor({ state: 'detached' }); await b.locator('.host-box').getByText('An').waitFor()
    }
    assert.deepEqual([...b.problems, ...c.problems, ...d.problems], []); return a
  },
  'journals: old hands come as one scrolls': async () => {
    const a = await open({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true }), hands = 47, list = a.locator('.past.long')
    const names = ['An', 'Bình', '', ''], laid = [[48, 49, 44, 30, 2, 40, 41, 26, 23, 7, 45, 39, 15], [47, 46, 37, 16, 8, 32, 33, 31, 19, 1, 43, 38, 25], null, null], open_ = (hand) => ({ hand, names, net: [hand, -hand, 0, 0], laid, pay: [4, 3, 2, 8, 10, 4, 3, 2, 26, 13, 6, 6, 6] })
    await a.goto(`${base}#/bai-binh/ban-be`); await a.getByRole('button', { name: 'Mở phòng', exact: true }).click(); await a.locator('.bi-mat').waitFor(); const id = a.url().split('/').pop()
    await fake.admin("insert into private.binh_hands (room, hand, open) select $1, (h ->> 'hand')::int, h from jsonb_array_elements($2::jsonb) h", [id, JSON.stringify(Array.from({ length: hands }, (_, i) => open_(i + 1)))])
    await fake.admin("update private.binh_rooms set hand = 47, past = $2::jsonb, version = version + 1 where id = $1", [id, JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ hand: hands - i, net: [{ name: 'An', net: 1 }, { name: 'Bình', net: -1 }] })))])
    await list.waitFor(); assert.equal(await list.locator('.hand-row').count(), 10)
    for (let i = 0; i < 60 && (await list.locator('.hand-row').count()) < hands; i++) { await list.evaluate((l) => l.scrollTo(0, l.scrollHeight)); await a.waitForTimeout(100) }
    assert.equal(await list.locator('.hand-row').count(), hands); assert.equal(await list.locator('.older').count(), 0)
    await a.getByRole('button', { name: /^Ván 1\b.*−1/ }).click(); await list.locator('.bi-hands .pc').first().waitFor(); assert.equal(await list.locator('.bi-hands .pc').count(), 26); assert.equal(await wide(a), false); await list.scrollIntoViewIfNeeded(); await shot(a, 'journal-binh')
    // One of the ten that came with the room fetches its cards.
    await a.getByRole('button', { name: /^Ván 47/ }).click(); await a.waitForFunction(() => document.querySelectorAll('.past.long .bi-hands .pc').length === 52)
    return a
  },
  'keyboard: moves are typed in every board game': async () => {
    const page = await open()
    for (const [path, good, bad, done] of [['', 'e4', 'e5', 'e4'], ['co-tuong/', 'h2e2', 'a0a9', 'P2-5'], ['vuot-tuong/', 'ngang e3', 'e9', 'Ngang e3'], ['co-caro/', 'h8', 'z9', 'h8']]) {
      await page.goto(`${base}#/${path}dau-may`); await page.getByRole('group', { name: 'Bạn cầm quân' }).getByRole('button').first().click(); await page.getByRole('button', { name: 'Bắt đầu ván' }).click(); await page.locator('.type-move').waitFor({ state: 'attached' })
      const field = page.locator('.type-move input'), up = () => page.locator('.type-move').evaluate((f) => getComputedStyle(f).opacity)
      assert.equal(await up(), '0')
      for (let i = 0; i < 60 && await up() === '0'; i++) await page.keyboard.press('Tab')
      assert.equal(await up(), '1'); await page.keyboard.type(bad); await page.keyboard.press('Enter'); await saw(page, 'Không có nước đi'); await page.waitForTimeout(200); await shot(page, `typed-${path.replace('/', '') || 'co-vua'}`)
      await field.fill(''); await page.keyboard.type(good); await page.keyboard.press('Enter'); await page.locator('.moves .mv').first().getByText(done).waitFor()
      await page.goto(`${base}#/`)
    }
    return page
  },
  'found in review: coming back to a hand of bài binh, long names, and a result nobody played': async () => {
    const [a, b, c] = await Promise.all([open(), open({ viewport: { width: 360, height: 740 } }), open()]), long = 'Nguyễnvănkhôngcókhoảngtrắng'.slice(0, 20)
    await a.goto(`${base}#/bai-binh/ban-be`); await a.getByRole('button', { name: 'Mở phòng', exact: true }).click(); await a.getByRole('button', { name: 'Ngồi chỗ 1' }).click(); await a.getByLabel('Tên của bạn').fill('An'); await a.getByRole('button', { name: 'Ngồi vào chiếu' }).click(); await a.locator('.bi-seats li:first-child.own').waitFor()
    for (const [p, n] of [[b, 2], [c, 3]]) { await p.goto(a.url()); await p.getByLabel('Tên của bạn').fill(long); await p.getByRole('button', { name: `Ngồi chỗ ${n}` }).click(); await admit(a); await p.locator('.bi-seats .own').waitFor() }
    await a.getByRole('button', { name: 'Chia bài' }).click(); await b.locator('[data-at="0"]').waitFor(); assert.equal(await wide(b), false)
    const id = a.url().split('/').pop(), fix = () => fake.admin("update private.binh_rooms set status = 'playing', done = '{f,f,f,f}', result = null, turn_at = now(), version = version + 1 where id = $1", [id]); await fix()
    await b.getByRole('button', { name: 'Rời phòng' }).first().click(); await b.getByRole('button', { name: /^Chắc chắn/ }).click()
    await b.goto(`${base}#/`); await b.goto(a.url()); await b.getByRole('button', { name: 'Quay lại chơi' }).waitFor(); assert.equal(await b.locator('[data-at]').count(), 0); await shot(b, 'binh-left')
    await b.getByRole('button', { name: 'Quay lại chơi' }).click(); await b.locator('.bi-seats .own').waitFor()
    // A dishonest browser says that it has won after one move.
    await a.goto(`${base}#/co-caro/ban-be`); await a.getByRole('button', { name: 'Tạo phòng' }).click(); const link = await a.getByLabel('Link mời').inputValue(), room = link.split('/').pop()
    await c.goto(link); await c.getByRole('button', { name: 'Vào chơi' }).click(); await admit(a); await a.getByRole('button', { name: 'Bắt đầu ván' }).click(); await c.locator('.ca').waitFor()
    await fake.admin("update private.rooms set moves = '{h8}', status = 'over', result = '1-0', reason = 'five', version = version + 1 where id = $1", [room])
    await saw(c, 'không khớp với các nước đã đi'); await shot(c, 'claimed'); assert.equal(await c.evaluate(() => JSON.stringify(localStorage).includes('"five"')), false)
    return a
  },
  'found in review: rooms go on when the first seats are away and nothing but polling works': async () => {
    const a = await open(), b = await open()
    await a.goto(`${base}#/bau-cua/ban-be`); await a.getByRole('button', { name: 'Mở phòng', exact: true }).click(); await a.getByRole('button', { name: 'Ngồi ghế 1' }).click(); await a.getByLabel('Tên của bạn').fill('An'); await a.getByRole('button', { name: /^Ngồi vào ghế/ }).click(); const id = a.url().split('/').pop()
    await b.goto(a.url()); await b.getByRole('button', { name: 'Ngồi ghế 6' }).click(); await b.getByLabel('Tên của bạn').fill('Bình'); await b.getByRole('button', { name: /^Ngồi vào ghế/ }).click(); await admit(a); await b.waitForTimeout(500)
    // Four more who have sat down and do nothing: they are all asked before the one who is still looking.
    await fake.admin('update private.crab_rooms set door = false where id = $1', [id])
    for (const n of [2, 3, 4, 5]) { const r = await fetch(`http://localhost:${port + 1}/rest/v1/rpc/crab_join`, { method: 'POST', body: JSON.stringify({ p_id: id, p_token: crypto.randomUUID(), p_name: `Vắng ${n}`, p_seat: n - 1 }) }); assert.equal(r.status, 200) }
    await a.waitForTimeout(1700)
    await a.getByRole('button', { name: 'Xóc bát' }).click(); await b.waitForTimeout(500)
    // The first one closes the page; the one left is the last in line.
    await a.goto('about:blank'); await fake.admin("update private.crab_rooms set due_at = now() + interval '1 second', version = version + 1 where id = $1", [id])
    const t = Date.now(); let over = false
    while (!over && Date.now() - t < 12000) { await b.waitForTimeout(300); over = await b.evaluate(async ([url, room]) => { const r = await (await fetch(url, { method: 'POST', body: JSON.stringify({ p_id: room, p_token: null }) })).json(); return r.status === 'between' || r.round > 1 }, [`http://localhost:${port + 1}/rest/v1/rpc/crab_state`, id]) }
    assert.equal(over, true); return b
  },
}

const only = process.env.ONLY
const results = await Promise.all(Object.entries(tests).filter(([n], i) => (!only || only.split('|').some((o) => n.includes(o))) && i % shares === share - 1).map(async ([name, run]) => {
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
