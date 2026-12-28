import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Account, Arrange, Clock, Mat, Points, Reveal, Sitters, type Sitter, troubles, useReveal } from '../components/BinhMat'
import { PastRow, pastHand } from '../components/BinhPast'
import { PayBox, PayList, lastPay, times } from '../components/BinhPay'
import { HandRanks, PlayingCard } from '../components/Cards'
import { Deal, useDeal } from '../components/Deal'
import { LongList } from '../components/LongList'
import { Choice, ConfirmButton, MotionNotice } from '../components/bits'
import type { BinhPast } from '../lib/onlineBinh'
import { ACE, BINH_LEVELS, FOUL, type Lay, PAY, type Pay, SWEEP, WHITES, arrange, byRank, bySuit, dealCards, grown, isPay, samePay, settle, signed, whiteOf } from '../lib/binh'
import { cards } from '../lib/poker'
import { BINH_PATH } from '../lib/route'
import { play } from '../lib/sound'
import { useNav } from '../lib/sport'
import { binhStore, useSettings, useStoreOf } from '../lib/store'
import { SettingsPanel } from './Profile'

const SHOW = cards('Kh Kd 6s Ts 9h 8c 7d 6h Ah Jh 8h 5h 2h')
const Sample = ({ of }: { of: Lay }) => <div className="bi-sample" aria-hidden="true">{[of.slice(10), of.slice(5, 10), of.slice(0, 5)].map((r, i) => <span key={i} className="fan">{r.map((c) => <PlayingCard key={c} c={c} />)}</span>)}</div>

export function BinhHome() {
  const { href } = useNav()
  const open = useSettings((s) => s.room), here = open.startsWith(`${BINH_PATH}/`)
  const last = useStoreOf(binhStore, (s) => s.tables)[0]
  return (
    <div className="page binh-home">
      <Mat><Sample of={[...SHOW.slice(8), ...SHOW.slice(3, 8), ...SHOW.slice(0, 3)]} /></Mat>
      <h1>Bài binh</h1>
      <p>Mỗi người 13 lá, xếp thành ba chi rồi cùng mở bài. Ăn chi nào được cộng điểm chi đó, thua thì trừ. Chơi từ 2 đến 4 người, điểm chỉ để vui.</p>
      <div className="row"><a className="btn primary big" href={href('/dau-may')}>Đấu với máy</a><a className="btn big" href={here ? `#${open}` : href('/ban-be')}>{here ? 'Quay lại phòng đang chơi' : 'Mở phòng cho bạn bè'}</a></div>
      <a className="btn" href={href('/huong-dan')}>Chưa biết chơi? Xem hướng dẫn</a>
      {last && <p className="quiet">Buổi gần nhất: {last.hands} ván, {signed(last.net)} điểm.</p>}
    </div>
  )
}

interface Config { bots: number; level: number; limit: number; nextPay: Pay }
/** `lay` is one's own; the machines lay theirs out when all is opened. `pay` holds for this hand, `nextPay` from the next one on. */
interface Local extends Config { pay: Pay; id: string; hand: number; dealt: Lay[]; lay: Lay; shown: Lay[] | null; totals: number[]; since: number; past: BinhPast[] }
const KEY = 'o-co:binh:here'
const whole = (l: unknown): l is Lay => Array.isArray(l) && l.length === 13 && l.every((c) => Number.isInteger(c) && c >= 0 && c < 52)
function load(): Local | null {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Local | null
    if (g) { g.pay = grown(g.pay) as Pay; g.nextPay = grown(g.nextPay, PAY[ACE]) as Pay; if (Array.isArray(g.past)) g.past = g.past.map((h) => h && { ...h, pay: grown(h.pay) as Pay }) }
    return g && whole(g.lay) && g.dealt.length === g.bots + 1 && g.dealt.every(whole) && g.totals.length === g.bots + 1 && (!g.shown || g.shown.every(whole)) ? { ...g, pay: isPay(g.pay) ? g.pay : PAY, nextPay: isPay(g.nextPay) ? g.nextPay : PAY, past: Array.isArray(g.past) ? g.past.filter((h) => isPay(h?.pay) && Array.isArray(h.laid) && h.laid.every(whole)) : [], since: Date.now() } : null
  } catch { return null }
}
const save = (g: Local | null) => { try { if (g) localStorage.setItem(KEY, JSON.stringify(g)); else localStorage.removeItem(KEY) } catch { /* resuming is a convenience */ } }
/** Hands kept for looking back at. */
const KEEP = 100
const called = (bots: number) => ['Bạn', ...Array.from({ length: bots }, (_, i) => `Máy ${i + 1}`)]
const open = (g: Local, lay: Lay): Local => {
  const shown = [lay, ...g.dealt.slice(1).map((c) => arrange(c, g.level, g.pay))], { net } = settle(shown, g.pay)
  return { ...g, lay, shown, totals: g.totals.map((n, i) => n + net[i]!), past: [{ hand: g.hand, names: called(g.bots), net, laid: shown, pay: g.pay }, ...g.past].slice(0, KEEP) }
}
function next(c: Config, before?: Local): Local {
  const dealt = dealCards(c.bots + 1).map(byRank), g: Local = { bots: c.bots, level: c.level, limit: c.limit, pay: c.nextPay, nextPay: c.nextPay, id: before?.id ?? `${Date.now()}`, hand: (before?.hand ?? 0) + 1, dealt, lay: dealt[0]!, shown: null, totals: before?.totals ?? dealt.map(() => 0), since: Date.now(), past: before?.past ?? [] }
  // A hand that wins as dealt is not laid out, nor is one that has nobody left to beat.
  const white = whiteOf(g.lay, g.pay)
  return white || dealt.slice(1).every((h) => whiteOf(h)) ? open(g, white?.lay ?? arrange(g.lay, 2, g.pay)) : g
}

export function BinhPlay() {
  const [game, setGame] = useState<Local | null>(load)
  // Only a hand dealt here is shown being dealt, not one taken up again.
  const [fresh, setFresh] = useState(false)
  useEffect(() => save(game), [game])
  return game ? <Playing game={game} setGame={setGame} fresh={fresh} /> : <Setup onStart={(c) => { setFresh(true); setGame(next(c)) }} />
}

function Setup({ onStart }: { onStart: (c: Config) => void }) {
  const [bots, setBots] = useState(3)
  const [level, setLevel] = useState(1)
  const [limit, setLimit] = useState(0)
  const [nextPay, setPay] = useState(lastPay)
  return (
    <div className="page narrow setup">
      <h1>Đấu bài binh với máy</h1>
      <p>Máy chỉ nhìn bài của nó, không nhìn bài bạn.</p>
      <Choice label="Số máy" value={bots} onChange={setBots} options={[1, 2, 3].map((value) => ({ value, label: `${value} máy` }))} />
      <Choice label="Máy xếp bài" value={level} onChange={setLevel} options={BINH_LEVELS} />
      <Choice label="Thời gian xếp bài" value={limit} onChange={setLimit} options={[{ value: 0, label: 'Không giới hạn' }, { value: 60, label: '1 phút' }, { value: 90, label: '1 phút rưỡi' }]} />
      <PayBox live pay={nextPay} onSave={setPay} />
      <button className="btn primary big" onClick={() => onStart({ bots, level, limit, nextPay })}>Chia bài</button>
    </div>
  )
}

/** Sorting, a suggestion, and handing in. Rows in the wrong order can be handed in, but not by accident. */
export function LayBar({ lay, dealt, pay = PAY, onLay, onDone, busy, hints = true }: { lay: Lay; pay?: Pay; dealt: Lay; onLay: (l: Lay) => void; onDone: () => void; busy?: boolean; hints?: boolean }) {
  const wrong = troubles(lay)
  return <>
    <p className={wrong.length ? 'bi-warn' : 'quiet'} role="status">{wrong.length ? `Binh lủng: ${wrong.join(', ').replace(/Chi/g, 'chi')}.` : 'Chạm hai lá để đổi chỗ, hoặc kéo lá.'}</p>
    <div className="bi-tools">
      <button className="btn" onClick={() => onLay(byRank(dealt))}>Theo số</button><button className="btn" onClick={() => onLay(bySuit(dealt))}>Theo chất</button>
      {hints && <button className="btn" onClick={() => { play('good'); onLay(arrange(dealt, 2, pay)) }}>Gợi ý</button>}
      {wrong.length ? <ConfirmButton confirm="Lủng, vẫn nộp?" disabled={busy} onConfirm={onDone}>Xếp xong</ConfirmButton> : <button className="btn primary done" disabled={busy} onClick={onDone}>Xếp xong</button>}
    </div>
  </>
}

/** What a hand came to, said in one line. */
export const verdict = (n: number) => (n > 0 ? `Bạn được ${signed(n)} điểm` : n < 0 ? `Bạn bị ${signed(n)} điểm` : 'Bạn hòa, 0 điểm')

/** Thirteen rounds of one card each. Cards that have a place on the mat fly there, the others to where their owner sits. */
export function BinhDeal({ seats, me }: { seats: number[]; me: number | null }) {
  return <Deal className="binh-deal" back={<PlayingCard c={null} />} deck={(t) => t.querySelector('.bi-mat')}
    to={(t) => Array.from({ length: 13 }, (_, k) => seats.map((i) => (i === me ? t.querySelector(`[data-at="${k}"] .pc`) : null) ?? t.querySelectorAll(`.bi-hands [data-seat="${i}"] .pc`)[k] ?? t.querySelector(`.bi-seats li:nth-child(${i + 1})`))).flat()} />
}

function Playing({ game, setGame, fresh }: { game: Local; setGame: (g: Local | null) => void; fresh: boolean }) {
  const { href } = useNav()
  const names = called(game.bots), over = !!game.shown, deal = useDeal(game.hand, 13 * (game.bots + 1), fresh)
  const [step, skip] = useReveal(over && deal !== 'fly' ? game.hand : 0), net = over ? settle(game.shown!, game.pay).net : null, white = whiteOf(game.dealt[0]!, game.pay)
  useEffect(() => { scrollTo(0, 0) }, [])
  // Counted as soon as the cards are open, whether or not anybody waits for the end.
  useEffect(() => { if (over) binhStore.recordTable({ id: game.id, at: new Date().toISOString(), hands: game.hand, net: game.totals[0]!, names: names.slice(1), bots: true }) }, [over, game.hand])
  const ended = over && step > 3, seen = useRef(ended)
  useEffect(() => { if (ended && !seen.current) play(net![0]! > 0 ? 'good' : net![0]! < 0 ? 'bad' : 'end'); seen.current = ended }, [ended])
  const seats: (Sitter | null)[] = names.map((name, i) => ({ name, total: over && !ended ? game.totals[i]! - net![i]! : game.totals[i]!, ready: over || i > 0, note: over ? undefined : i ? 'Xếp xong' : 'Đang xếp' }))
  const done = (lay: Lay) => setGame(open(game, lay))
  return (
    <div className="play binh">
      <div className={`play-board${deal === 'fly' ? ' dealing' : deal ? ' turning' : ''}`}>
        {deal === 'fly' && <BinhDeal key={game.hand} seats={names.map((_, i) => i)} me={0} />}
        <Sitters seats={seats} me={0} />
        <Mat className={over ? 'open' : ''}>{over ? <Reveal lays={game.shown!} pay={game.pay} names={names} seats={[0, 1, 2, 3]} me={0} step={step} /> : <Arrange key={game.hand} lay={game.lay} pay={game.pay} onLay={(lay) => setGame({ ...game, lay })} />}</Mat>
        <div className="bar">
          {deal === 'fly' && <p role="status">Đang chia bài…</p>}
          {!over && deal !== 'fly' && <>
            {game.limit > 0 && <Clock ms={game.limit * 1000} since={game.since} onEnd={() => done(troubles(game.lay).length ? arrange(game.lay, 1) : game.lay)} />}
            <LayBar lay={game.lay} pay={game.pay} dealt={game.dealt[0]!} onLay={(lay) => setGame({ ...game, lay })} onDone={() => done(game.lay)} />
          </>}
          {over && !ended && deal !== 'fly' && <button className="btn" onClick={skip}>Mở hết luôn</button>}
          {ended && <><p className="bi-verdict" role="status">{white && <>{WHITES[white.kind].name}! </>}{verdict(net![0]!)}</p><button className="btn primary big" onClick={() => setGame(next(game, game))}>Ván tiếp</button></>}
        </div>
      </div>
      <aside className="play-side">
        {ended && <section><h2>Ván {game.hand}</h2><Account lays={game.shown!} pay={game.pay} names={names} me={0} /></section>}
        {!ended && <Rules pay={game.pay} />}
        <div className="row"><a className="btn" href={href('/ban-be')}>Rủ bạn bè</a>{!over || ended ? <ConfirmButton confirm="Chắc chắn nghỉ?" onConfirm={() => setGame(null)}>Nghỉ chơi</ConfirmButton> : null}</div>
        <PayBox pay={game.nextPay} note={samePay(game.pay, game.nextPay) ? undefined : 'Luật mới dùng từ ván sau.'} onSave={(nextPay) => setGame({ ...game, nextPay })} />
        {(() => { const past = game.past.filter((h) => !over || ended || h.hand < game.hand); return past.length > 0 && <section><h2>Các ván trước</h2><p className="quiet">Chạm vào ván để xem lại bài mọi người.</p><LongList label="Các ván trước" more={false} onMore={() => {}}>{past.map((h) => <PastRow key={h.hand} h={pastHand(h)} />)}</LongList></section> })()}
        <MotionNotice what="bài không bay ra chiếu lúc chia" />
        {ended && <Rules pay={game.pay} />}
      </aside>
    </div>
  )
}

/** What a beginner needs beside the mat. */
export const Rules = ({ pay }: { pay: Pay }): ReactNode => {
  const { href } = useNav()
  return (
    <section className="howto"><h2>Nhớ nhanh</h2>
      <ul><li><strong>Chi đầu</strong> 5 lá phải mạnh nhất, rồi <strong>chi giữa</strong> 5 lá, yếu nhất là <strong>chi cuối</strong> 3 lá.</li><li>Xếp ngược là binh lủng, thua cả 3 chi{pay[FOUL]! > 1 && `, tính ${times(pay[FOUL]!)}`}.</li><li>Mỗi chi thường ăn 1 điểm của từng người. Ăn cả 3 chi là sập làng{pay[SWEEP]! > 1 && `, tính ${times(pay[SWEEP]!)}`}.</li>{!!pay[ACE] && <li>Mỗi lá A được {pay[ACE]} điểm của từng người. Hai người cùng có thì trừ cho nhau.</li>}</ul>
      <details><summary>Bài nào mạnh hơn</summary><HandRanks /></details>
      <a href={href('/huong-dan')}>Xem đủ luật</a>
    </section>
  )
}

const RULES: [string, string][] = [
  ['Chia bài', 'Mỗi người 13 lá. Không ai thấy bài của ai cho đến lúc mở.'],
  ['Xếp ba chi', 'Chi đầu 5 lá là mạnh nhất, chi giữa 5 lá yếu hơn hoặc bằng, chi cuối 3 lá yếu nhất. Chi cuối chỉ có sám, đôi hoặc mậu thầu.'],
  ['Binh lủng', 'Xếp sai thứ tự mạnh yếu là binh lủng, coi như thua cả 3 chi với mọi người và cũng tính gấp đôi. Hai người cùng lủng thì hòa.'],
  ['So chi', 'Mọi người cùng mở. Từng cặp so chi đầu với chi đầu, chi giữa với chi giữa, chi cuối với chi cuối. Bằng nhau thì chi đó hòa.'],
  ['Tính điểm', 'Ăn một chi được cộng, thua một chi bị trừ đúng chừng ấy. Cộng điểm cả bàn lúc nào cũng bằng 0, nên điểm có thể âm.'],
  ['Sập làng', 'Ăn cả 3 chi của một người thì điểm với người đó tính gấp đôi.'],
  ['Lá A', 'Mỗi lá A được thêm 1 điểm của từng người, dù thắng, thua hay binh lủng. Bạn có 2 lá, người kia có 1 lá thì bạn được 1 điểm của người đó. Điểm lá A không bị nhân lên khi sập làng.'],
]
export function BinhGuide() {
  const { href } = useNav()
  return (
    <div className="page guide">
      <h1>Cách chơi bài binh</h1>
      <p>Có nơi gọi là mậu binh hay binh xập xám. Được chia 13 lá, bạn xếp sao cho ăn được nhiều chi nhất.</p>
      <section className="panel"><h2>Một bài đã xếp</h2><div className="bi-example"><Sample of={[...SHOW.slice(8), ...SHOW.slice(3, 8), ...SHOW.slice(0, 3)]} /><ul><li><strong>Chi cuối</strong> đôi K</li><li><strong>Chi giữa</strong> sảnh đến 10</li><li><strong>Chi đầu</strong> thùng đến A</li></ul></div></section>
      <section className="panel"><h2>Luật chơi</h2><ol className="steps-list">{RULES.map(([t, d]) => <li key={t}><strong>{t}</strong><p>{d}</p></li>)}</ol></section>
      <section className="panel"><h2>Bài nào mạnh hơn</h2><HandRanks /></section>
      <section className="panel"><h2>Tới trắng</h2><p>Chia xong mà có một trong các bài dưới đây thì thắng luôn, không phải xếp. Hai người cùng tới trắng thì bài nhiều điểm hơn thắng.</p><ul className="book tall">{Object.values(WHITES).map((w) => <li key={w.name}><span>{w.name}<small>{w.about}</small></span></li>)}</ul></section>
      <section className="panel"><h2>Số điểm</h2><p>Thắng bằng bài hiếm thì được nhiều hơn. Đây là luật mặc định, mỗi người thua phải trả chừng này.</p><PayList pay={PAY} /><p>Mỗi vùng tính hơi khác nhau, nên bàn nào cũng chỉnh được: bấm <strong>Chỉnh sửa luật</strong> lúc mở bàn hoặc trong lúc chơi. Luật mới dùng từ ván sau. Chỉ có điểm, không có tiền.</p></section>
      <a className="btn primary big" href={href('/dau-may')}>Chơi thử một ván</a>
    </div>
  )
}

export function BinhProfile() {
  const { href } = useNav()
  const list = useStoreOf(binhStore, (s) => s.tables)
  const [limit, setLimit] = useState(20)
  const sum = (of: (t: (typeof list)[number]) => number) => list.reduce((n, t) => n + of(t), 0)
  return (
    <div className="page profile">
      <h1>Hồ sơ bài binh</h1>
      <section className="panel">
        <h2>Các buổi đã chơi</h2>
        {!list.length ? <p>Chưa có buổi nào. <a href={href('/dau-may')}>Chơi một ván</a>.</p> : <>
          <ul className="wins"><li><span>Buổi</span><strong>{list.length}</strong><small>{sum((t) => t.hands)} ván</small></li><li><span>Với bạn bè</span><strong>{signed(sum((t) => (t.bots ? 0 : t.net)))}</strong><small>điểm, {list.filter((t) => !t.bots).length} buổi</small></li><li><span>Với máy</span><strong>{signed(sum((t) => (t.bots ? t.net : 0)))}</strong><small>điểm, {list.filter((t) => t.bots).length} buổi</small></li></ul>
          <ul className="book">{list.slice(0, limit).map((t) => <li key={t.id}><span>{t.bots ? `${t.names.length} máy` : t.names.join(', ') || 'Bạn bè'}</span><small>{t.hands} ván, {new Date(t.at).toLocaleDateString('vi-VN')}</small><Points n={t.net} /></li>)}</ul>
        </>}
        {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 20)}>Xem thêm</button>}
      </section>
      <SettingsPanel note="Điểm chỉ lưu trên trình duyệt này. Xóa dữ liệu trình duyệt là mất." />
    </div>
  )
}
