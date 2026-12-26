import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Account, Arrange, Clock, Mat, Points, Reveal, Sitters, type Sitter, troubles, useReveal } from '../components/BinhMat'
import { HandRanks, PlayingCard } from '../components/Cards'
import { Choice, ConfirmButton } from '../components/bits'
import { BINH_LEVELS, type Lay, WHITES, arrange, byRank, bySuit, dealCards, settle, signed, whiteOf } from '../lib/binh'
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

interface Config { bots: number; level: number; limit: number }
/** `lay` is one's own; the machines lay theirs out when all is opened. `ends` is when the time is up. */
interface Local extends Config { id: string; hand: number; dealt: Lay[]; lay: Lay; shown: Lay[] | null; totals: number[]; since: number }
const KEY = 'o-co:binh:here'
const whole = (l: unknown): l is Lay => Array.isArray(l) && l.length === 13 && l.every((c) => Number.isInteger(c) && c >= 0 && c < 52)
function load(): Local | null {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Local | null
    return g && whole(g.lay) && g.dealt.length === g.bots + 1 && g.dealt.every(whole) && g.totals.length === g.bots + 1 && (!g.shown || g.shown.every(whole)) ? { ...g, since: Date.now() } : null
  } catch { return null }
}
const save = (g: Local | null) => { try { if (g) localStorage.setItem(KEY, JSON.stringify(g)); else localStorage.removeItem(KEY) } catch { /* resuming is a convenience */ } }
const open = (g: Local, lay: Lay): Local => {
  const shown = [lay, ...g.dealt.slice(1).map((c) => arrange(c, g.level))], { net } = settle(shown)
  return { ...g, lay, shown, totals: g.totals.map((n, i) => n + net[i]!) }
}
function next(c: Config, before?: Local): Local {
  const dealt = dealCards(c.bots + 1).map(byRank), g: Local = { bots: c.bots, level: c.level, limit: c.limit, id: before?.id ?? `${Date.now()}`, hand: (before?.hand ?? 0) + 1, dealt, lay: dealt[0]!, shown: null, totals: before?.totals ?? dealt.map(() => 0), since: Date.now() }
  // A hand that wins as dealt is not laid out, nor is one that has nobody left to beat.
  const white = whiteOf(g.lay)
  return white || dealt.slice(1).every((h) => whiteOf(h)) ? open(g, white?.lay ?? arrange(g.lay)) : g
}

export function BinhPlay() {
  const [game, setGame] = useState<Local | null>(load)
  useEffect(() => save(game), [game])
  return game ? <Playing game={game} setGame={setGame} /> : <Setup onStart={(c) => setGame(next(c))} />
}

function Setup({ onStart }: { onStart: (c: Config) => void }) {
  const [bots, setBots] = useState(3)
  const [level, setLevel] = useState(1)
  const [limit, setLimit] = useState(0)
  return (
    <div className="page narrow setup">
      <h1>Đấu bài binh với máy</h1>
      <p>Máy chỉ nhìn bài của nó, không nhìn bài bạn.</p>
      <Choice label="Số máy" value={bots} onChange={setBots} options={[1, 2, 3].map((value) => ({ value, label: `${value} máy` }))} />
      <Choice label="Máy xếp bài" value={level} onChange={setLevel} options={BINH_LEVELS} />
      <Choice label="Thời gian xếp bài" value={limit} onChange={setLimit} options={[{ value: 0, label: 'Không giới hạn' }, { value: 60, label: '1 phút' }, { value: 90, label: '1 phút rưỡi' }]} />
      <button className="btn primary big" onClick={() => onStart({ bots, level, limit })}>Chia bài</button>
    </div>
  )
}

/** Sorting, a suggestion, and handing in. Rows in the wrong order can be handed in, but not by accident. */
export function LayBar({ lay, dealt, onLay, onDone, busy, hints = true }: { lay: Lay; dealt: Lay; onLay: (l: Lay) => void; onDone: () => void; busy?: boolean; hints?: boolean }) {
  const wrong = troubles(lay)
  return <>
    <p className={wrong.length ? 'bi-warn' : 'quiet'} role="status">{wrong.length ? `Binh lủng: ${wrong.join(', ').replace(/Chi/g, 'chi')}.` : 'Chạm hai lá để đổi chỗ, hoặc kéo lá.'}</p>
    <div className="bi-tools">
      <button className="btn" onClick={() => onLay(byRank(dealt))}>Theo số</button><button className="btn" onClick={() => onLay(bySuit(dealt))}>Theo chất</button>
      {hints && <button className="btn" onClick={() => { play('good'); onLay(arrange(dealt)) }}>Gợi ý</button>}
      {wrong.length ? <ConfirmButton confirm="Lủng, vẫn nộp?" disabled={busy} onConfirm={onDone}>Xếp xong</ConfirmButton> : <button className="btn primary done" disabled={busy} onClick={onDone}>Xếp xong</button>}
    </div>
  </>
}

/** What a hand came to, said in one line. */
export const verdict = (n: number) => (n > 0 ? `Bạn được ${signed(n)} điểm` : n < 0 ? `Bạn bị ${signed(n)} điểm` : 'Bạn hòa, 0 điểm')

function Playing({ game, setGame }: { game: Local; setGame: (g: Local | null) => void }) {
  const { href } = useNav()
  const names = ['Bạn', ...Array.from({ length: game.bots }, (_, i) => `Máy ${i + 1}`)], over = !!game.shown
  const [step, skip] = useReveal(over ? game.hand : 0), net = over ? settle(game.shown!).net : null, white = whiteOf(game.dealt[0]!)
  useEffect(() => { scrollTo(0, 0) }, [])
  // Counted as soon as the cards are open, whether or not anybody waits for the end.
  useEffect(() => { if (over) binhStore.recordTable({ id: game.id, at: new Date().toISOString(), hands: game.hand, net: game.totals[0]!, names: names.slice(1), bots: true }) }, [over, game.hand])
  const ended = over && step > 3, seen = useRef(ended)
  useEffect(() => { if (ended && !seen.current) play(net![0]! > 0 ? 'good' : net![0]! < 0 ? 'bad' : 'end'); seen.current = ended }, [ended])
  const seats: (Sitter | null)[] = names.map((name, i) => ({ name, total: over && !ended ? game.totals[i]! - net![i]! : game.totals[i]!, ready: over || i > 0, note: over ? undefined : i ? 'Xếp xong' : 'Đang xếp' }))
  const done = (lay: Lay) => setGame(open(game, lay))
  return (
    <div className="play binh">
      <div className="play-board">
        <Sitters seats={seats} me={0} />
        <Mat className={over ? 'open' : ''}>{over ? <Reveal lays={game.shown!} names={names} seats={[0, 1, 2, 3]} me={0} step={step} /> : <Arrange key={game.hand} lay={game.lay} onLay={(lay) => setGame({ ...game, lay })} />}</Mat>
        <div className="bar">
          {!over && <>
            {game.limit > 0 && <Clock ms={game.limit * 1000} since={game.since} onEnd={() => done(troubles(game.lay).length ? arrange(game.lay, 1) : game.lay)} />}
            <LayBar lay={game.lay} dealt={game.dealt[0]!} onLay={(lay) => setGame({ ...game, lay })} onDone={() => done(game.lay)} />
          </>}
          {over && !ended && <button className="btn" onClick={skip}>Mở hết luôn</button>}
          {ended && <><p className="bi-verdict" role="status">{white && <>{WHITES[white.kind].name}! </>}{verdict(net![0]!)}</p><button className="btn primary big" onClick={() => setGame(next(game, game))}>Ván tiếp</button></>}
        </div>
      </div>
      <aside className="play-side">
        {ended && <section><h2>Ván {game.hand}</h2><Account lays={game.shown!} names={names} me={0} /></section>}
        {!ended && <Rules />}
        <div className="row"><a className="btn" href={href('/ban-be')}>Rủ bạn bè</a>{!over || ended ? <ConfirmButton confirm="Chắc chắn nghỉ?" onConfirm={() => setGame(null)}>Nghỉ chơi</ConfirmButton> : null}</div>
        {ended && <Rules />}
      </aside>
    </div>
  )
}

/** What a beginner needs beside the mat. */
export const Rules = (): ReactNode => {
  const { href } = useNav()
  return (
    <section className="howto"><h2>Nhớ nhanh</h2>
      <ul><li><strong>Chi đầu</strong> 5 lá phải mạnh nhất, rồi <strong>chi giữa</strong> 5 lá, yếu nhất là <strong>chi cuối</strong> 3 lá.</li><li>Xếp ngược là binh lủng, thua cả 3 chi.</li><li>Mỗi chi ăn 1 điểm của từng người. Ăn cả 3 chi là sập làng, tính gấp đôi.</li></ul>
      <details><summary>Bài nào mạnh hơn</summary><HandRanks /></details>
      <a href={href('/huong-dan')}>Xem đủ luật</a>
    </section>
  )
}

const RULES: [string, string][] = [
  ['Chia bài', 'Mỗi người 13 lá. Không ai thấy bài của ai cho đến lúc mở.'],
  ['Xếp ba chi', 'Chi đầu 5 lá là mạnh nhất, chi giữa 5 lá yếu hơn hoặc bằng, chi cuối 3 lá yếu nhất. Chi cuối chỉ có sám, đôi hoặc mậu thầu.'],
  ['Binh lủng', 'Xếp sai thứ tự mạnh yếu là binh lủng, coi như thua cả 3 chi với mọi người. Hai người cùng lủng thì hòa.'],
  ['So chi', 'Mọi người cùng mở. Từng cặp so chi đầu với chi đầu, chi giữa với chi giữa, chi cuối với chi cuối. Bằng nhau thì chi đó hòa.'],
  ['Tính điểm', 'Ăn một chi được cộng, thua một chi bị trừ đúng chừng ấy. Cộng điểm cả bàn lúc nào cũng bằng 0, nên điểm có thể âm.'],
  ['Sập làng', 'Ăn cả 3 chi của một người thì điểm với người đó tính gấp đôi.'],
]
const EXTRA: [string, number][] = [['Chi đầu là tứ quý', 4], ['Chi đầu là thùng phá sảnh', 5], ['Chi giữa là cù lũ', 2], ['Chi giữa là tứ quý', 8], ['Chi giữa là thùng phá sảnh', 10], ['Chi cuối là sám', 3]]
export function BinhGuide() {
  const { href } = useNav()
  return (
    <div className="page guide">
      <h1>Cách chơi bài binh</h1>
      <p>Có nơi gọi là mậu binh hay binh xập xám. Được chia 13 lá, bạn xếp sao cho ăn được nhiều chi nhất.</p>
      <section className="panel"><h2>Một bài đã xếp</h2><div className="bi-example"><Sample of={[...SHOW.slice(8), ...SHOW.slice(3, 8), ...SHOW.slice(0, 3)]} /><ul><li><strong>Chi cuối</strong> đôi K</li><li><strong>Chi giữa</strong> sảnh đến 10</li><li><strong>Chi đầu</strong> thùng đến A</li></ul></div></section>
      <section className="panel"><h2>Luật chơi</h2><ol className="steps-list">{RULES.map(([t, d]) => <li key={t}><strong>{t}</strong><p>{d}</p></li>)}</ol></section>
      <section className="panel"><h2>Bài nào mạnh hơn</h2><HandRanks /></section>
      <section className="panel"><h2>Chi ăn nhiều điểm hơn</h2><p>Mỗi chi thường ăn 1 điểm. Thắng bằng các bài hiếm này thì được nhiều hơn.</p><ul className="book tall">{EXTRA.map(([t, n]) => <li key={t}><span>{t}</span><small /><Points n={n} /></li>)}</ul></section>
      <section className="panel"><h2>Tới trắng</h2><p>Chia xong mà có một trong các bài dưới đây thì thắng luôn, không phải xếp. Mỗi người còn lại thua chừng này điểm.</p><ul className="book tall">{Object.values(WHITES).map((w) => <li key={w.name}><span>{w.name}<small>{w.about}</small></span><small /><Points n={w.points} /></li>)}</ul></section>
      <p className="quiet">Mỗi vùng tính điểm hơi khác nhau. App dùng cách tính ở trên cho mọi bàn, và chỉ có điểm, không có tiền.</p>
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
