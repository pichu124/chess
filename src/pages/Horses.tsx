import { useEffect, useState } from 'react'
import { Buddy } from '../components/Buddy'
import { Die } from '../components/Die'
import { Horse, HorseBoard, type Plate } from '../components/HorseBoard'
import { Choice, ConfirmButton, PaceChoice } from '../components/bits'
import { RACE_LEVELS, Race, SIDES, SIDE_NAMES, type Side, type Turn, chooseStep, replayRace, rollDie, turnOf } from '../lib/horses'
import { HORSE_PATH } from '../lib/route'
import { play } from '../lib/sound'
import { useNav } from '../lib/sport'
import { type RaceRecord, horseStore, useSettings, useStoreOf } from '../lib/store'
import { type Show, useRace } from '../lib/useRace'
import { useGrip } from '../lib/useGrip'
import { SettingsPanel } from './Profile'

export const LENGTHS = [{ value: 2, label: '2 ngựa, khoảng 10 phút' }, { value: 3, label: '3 ngựa, khoảng 20 phút' }, { value: 4, label: '4 ngựa, khoảng 30 phút' }]
const PLACE = ['nhất', 'nhì', 'ba', 'tư']

export function HorseHome() {
  const { href } = useNav()
  const last = useStoreOf(horseStore, (s) => s.races)[0]
  const open = useSettings((s) => s.room)
  return (
    <div className="page horse-home">
      <div className="lineup" aria-hidden="true">{SIDES.map((s) => <Horse key={s} side={s} />)}<Die face={6} /></div>
      <h1>Cá ngựa</h1>
      <p>Gieo xúc xắc, đưa ngựa đi một vòng rồi lên chuồng. Gặp ngựa khác đúng ô thì đá về chuồng luôn. Chơi từ 2 đến 4 người, thiếu người thì máy vào thế.</p>
      <div className="row"><a className="btn primary big" href={href('/dau-may')}>Chơi ngay trên máy này</a><a className="btn big" href={open.startsWith(`${HORSE_PATH}/`) ? `#${open}` : href('/ban-be')}>{open.startsWith(`${HORSE_PATH}/`) ? 'Quay lại phòng đang chơi' : 'Mở phòng cho bạn bè'}</a></div>
      <a className="btn" href={href('/huong-dan')}>Chưa biết chơi? Xem hướng dẫn</a>
      {last && <p className="quiet">Ván gần nhất: {last.place ? `bạn về ${PLACE[last.place - 1]}` : `${last.order[0]} về nhất`}.</p>}
    </div>
  )
}

type Kind = 'me' | 'bot' | 'off'
interface Config { kinds: Kind[]; horses: number; level: number }
interface Local extends Config { id: string; first: Side; turns: Turn[]; die: number | null }
const KEY = 'o-co:horses:here'
const rulesOf = (g: Local) => ({ plays: g.kinds.map((k) => k !== 'off'), horses: g.horses, first: g.first })
function load(): Local | null {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Local | null
    return g && replayRace(g.turns, rulesOf(g)).winner === null ? g : null
  } catch { return null }
}
const save = (g: Local | null) => { try { if (g) localStorage.setItem(KEY, JSON.stringify(g)); else localStorage.removeItem(KEY) } catch { /* resuming is a convenience */ } }
const begin = (c: Config): Local => {
  const seats = SIDES.filter((s) => c.kinds[s] !== 'off')
  return { kinds: c.kinds, horses: c.horses, level: c.level, id: `${Date.now()}`, first: seats[Math.floor(Math.random() * seats.length)]!, turns: [], die: null }
}

export function HorsePlay() {
  const [game, setGame] = useState<Local | null>(load)
  useEffect(() => { save(game && replayRace(game.turns, rulesOf(game)).winner === null ? game : null) }, [game])
  return game ? <Playing key={game.id} game={game} setGame={setGame} /> : <Setup onStart={(c) => setGame(begin(c))} />
}

function Setup({ onStart }: { onStart: (c: Config) => void }) {
  const [kinds, setKinds] = useState<Kind[]>(['me', 'bot', 'bot', 'bot'])
  const [horses, setHorses] = useState(2)
  const [level, setLevel] = useState(1)
  const people = kinds.filter((k) => k === 'me').length, all = kinds.filter((k) => k !== 'off').length
  return (
    <div className="page narrow setup">
      <h1>Ai cưỡi ngựa nào?</h1>
      <p>Cả nhà chơi chung một máy cũng được: chọn “Người” cho mỗi người, rồi chuyền tay nhau gieo.</p>
      <ul className="riders">{SIDES.map((s) => (
        <li key={s} className={kinds[s] === 'off' ? 'off' : ''}><Horse side={s} /><Choice label={SIDE_NAMES[s]} value={kinds[s]!} onChange={(k) => setKinds(kinds.map((x, i) => (i === s ? k : x)))} options={[{ value: 'me', label: 'Người' }, { value: 'bot', label: 'Máy' }, { value: 'off', label: 'Trống' }]} /></li>
      ))}</ul>
      <Choice label="Số ngựa mỗi người" value={horses} onChange={setHorses} options={LENGTHS} />
      {kinds.includes('bot') && <Choice label="Tính máy" value={level} onChange={setLevel} options={RACE_LEVELS} />}
      {all < 2 && <p className="notice" role="status">Cần ít nhất hai bên.</p>}
      {all > 1 && !people && <p className="notice" role="status">Chọn ít nhất một “Người” để chơi.</p>}
      <button className="btn primary big" disabled={all < 2 || !people} onClick={() => onStart({ kinds, horses, level })}>Bắt đầu ván</button>
    </div>
  )
}

function Playing({ game, setGame }: { game: Local; setGame: (g: Local | null) => void }) {
  const { href } = useNav()
  useEffect(() => { scrollTo(0, 0) }, [])
  const rules = rulesOf(game), show = useRace(game.turns, rules, game.die, (s) => game.kinds[s] === 'me'), [held, grip] = useGrip()
  const people = SIDES.filter((s) => game.kinds[s] === 'me'), one = people.length === 1 ? people[0]! : null
  const name = (s: Side) => (s === one ? 'Bạn' : game.kinds[s] === 'me' ? SIDE_NAMES[s] : `Máy ${SIDE_NAMES[s].toLowerCase()}`)
  const over = show.winner !== null, mine = !over && game.kinds[show.side] === 'me'
  const race = () => { const r = new Race(rules.plays, rules.horses, show.side); r.at = show.at; return r }
  const options = show.idle && mine && game.die !== null ? race().steps(game.die) : []
  const roll = () => {
    const die = rollDie(), can = race().steps(die), bot = !mine
    // With nothing to choose, waiting for a tap would only slow things down.
    if (bot || can.length < 2) setGame({ ...game, die: null, turns: [...game.turns, turnOf(die, bot ? chooseStep(race(), die, game.level) : can[0] ?? null)] })
    else setGame({ ...game, die })
  }
  const pick = (horse: number) => setGame({ ...game, turns: [...game.turns, `${game.die}${horse}`], die: null })
  useEffect(() => {
    if (!show.idle || over || mine) return
    const t = setTimeout(roll, 300)
    return () => clearTimeout(t)
  }, [show.idle, show.n, over])
  const places = over ? replayRace(game.turns, rules).places() : undefined
  useEffect(() => {
    if (!places) return
    play('end')
    horseStore.recordRace({ id: game.id, at: new Date().toISOString(), kind: 'here', horses: game.horses, place: one === null ? null : places.indexOf(one) + 1, order: places.map(name) })
  }, [over])
  const ready = show.idle && mine && game.die === null
  return (
    <div className="play horses">
      <div className="play-board">
        <HorseBoard show={show} plays={rules.plays} horses={game.horses} bottom={one ?? 0} me={one} running places={places}
          plates={SIDES.map((s): Plate | null => (game.kinds[s] === 'off' ? null : { name: game.kinds[s] === 'bot' ? 'Máy' : name(s), bot: game.kinds[s] === 'bot' }))}
          options={options} onPick={pick} onRoll={ready ? roll : undefined} onGrip={grip} shaking={held && ready} />
        <div className="bar"><Prompt roll={show.roll} over={over} ready={ready} choosing={options.length > 0} die={game.die} who={one !== null && mine ? null : name(show.side)} mine={mine} side={show.side} onRoll={roll} onGrip={grip} again={!over && game.turns.length > 0 && show.idle && /^[16]/.test(game.turns.at(-1)!)} /></div>
      </div>
      <aside className="play-side">
        {over && <Finish order={places!.map(name)} won={places![0] === one} side={places![0]!}>
          <button className="btn primary" onClick={() => setGame(begin(game))}>Chơi ván nữa</button><button className="btn" onClick={() => setGame(null)}>Đổi người chơi</button><a className="btn" href={href('/ban-be')}>Rủ bạn bè</a>
        </Finish>}
        <HowTo horses={game.horses} />
        <PaceChoice />
        {!over && <div className="row"><ConfirmButton confirm="Chắc chắn bỏ ván?" onConfirm={() => setGame(null)}>Bỏ ván</ConfirmButton></div>}
      </aside>
    </div>
  )
}

/** What to do now, under the board. `who` is null when it is simply "you". */
export function Prompt({ over, ready, choosing, die, who, mine, side, onRoll, onGrip, again, busy, roll }: { roll: Show['roll']; over: boolean; ready: boolean; choosing: boolean; die: number | null; who: string | null; mine: boolean; side: Side; onRoll: () => void; onGrip: () => void; again: boolean; busy?: boolean }) {
  if (over) return null
  if (ready || busy) return <button className={`btn primary big roll s${side}`} disabled={busy} onPointerDown={onGrip} onClick={onRoll}>{who ? `${who} gieo${again ? ' lần nữa' : ''}` : again ? 'Gieo lần nữa' : 'Gieo xúc xắc'}</button>
  if (choosing) return <p role="status"><strong>{who ? `${who} được ${die}.` : `Được ${die}.`}</strong> Chạm vào ngựa muốn đi.</p>
  if (roll) return <p className="rolled" role="status"><strong>{who ?? 'Bạn'} được {roll.die}</strong>{roll.stuck && ', chưa ngựa nào đi được'}</p>
  return <p className="quiet">{mine ? '\u00a0' : `Đến lượt ${who}`}</p>
}
export function Finish({ order, won, side, children }: { order: string[]; won: boolean; side: Side; children: React.ReactNode }) {
  return (
    <div className="status solved" aria-live="polite">
      <Buddy size={76} mood={won ? 'joy' : 'happy'} />
      <div>
        <h2>{won ? 'Bạn về nhất!' : `${order[0]} về nhất`}</h2>
        <ol className={`podium s${side}`}>{order.slice(1).map((n, i) => <li key={i}>Về {PLACE[i + 1]}: {n}</li>)}</ol>
        <div className="row">{children}</div>
      </div>
    </div>
  )
}
export const HowTo = ({ horses }: { horses: number }) => {
  const { href } = useNav()
  return (
    <section className="howto"><h2>Nhớ nhanh</h2>
      <ul><li>Gieo được <strong>1</strong> hoặc <strong>6</strong> thì ngựa ra chuồng, và được gieo thêm.</li><li>Dừng đúng ô có ngựa khác thì đá nó về chuồng. Không được nhảy qua ngựa nào.</li><li>Dừng đúng ô cửa chuồng, rồi gieo được mấy thì lên bậc ấy.</li><li>Thắng khi {horses === 2 ? 'hai ngựa đứng ở bậc 6 và 5' : horses === 3 ? 'ba ngựa đứng ở bậc 6, 5 và 4' : 'bốn ngựa đứng ở bậc 6, 5, 4 và 3'}.</li></ul>
      <a href={href('/huong-dan')}>Xem đủ luật</a>
    </section>
  )
}

const RULES: [string, string][] = [
  ['Ra chuồng', 'Gieo được 1 hoặc 6 thì đưa một ngựa ra ô xuất phát có hình móng ngựa. Được 1 hay 6 thì lúc nào cũng gieo thêm lần nữa.'],
  ['Chạy một vòng', 'Ngựa chạy theo chiều kim đồng hồ, gieo được bao nhiêu thì đi bấy nhiêu ô. Có nhiều ngựa ở ngoài thì bạn chọn con nào đi.'],
  ['Bị chặn', 'Không ngựa nào nhảy qua được ngựa khác, kể cả ngựa nhà. Bị chặn thì con đó phải đứng yên.'],
  ['Đá ngựa', 'Dừng đúng ô có ngựa của người khác thì đá nó về chuồng, phải đi lại từ đầu. Đứng ở ô xuất phát hay ở cửa chuồng vẫn bị đá.'],
  ['Lên chuồng', 'Phải dừng đúng ô cửa, ô có vòm cổng cùng màu với mình. Từ cửa, gieo được mấy thì lên bậc ấy. Đang ở trên bậc thì phải gieo đúng số của bậc kế tiếp mới lên được một bậc. Ở trên bậc thì không ai đá được nữa.'],
  ['Về nhất', 'Ai xếp hết ngựa vào các bậc cao nhất trước thì thắng. Chơi 2 ngựa là bậc 6 và 5, chơi đủ 4 ngựa là bậc 6, 5, 4 và 3.'],
]
const TIPS = ['Đừng để ngựa đứng ngay trước mặt ngựa khác trong vòng 6 ô.', 'Cho thêm ngựa ra sớm. Có nhiều con để chọn thì ít khi mất lượt.', 'Ngựa sắp về mà bị đá thì tiếc nhất, nên ưu tiên đưa nó vào cửa.', 'Nhiều nhà chơi luật hơi khác nhau. Luật ở đây là kiểu một xúc xắc quen thuộc nhất.']
export function HorseGuide() {
  const { href } = useNav()
  return (
    <div className="page guide">
      <h1>Cách chơi cá ngựa</h1>
      <p>Mỗi người một chuồng, một màu. Đưa hết ngựa của mình chạy một vòng rồi lên các bậc giữa bàn trước mọi người là thắng.</p>
      <section className="panel"><h2>Luật chơi</h2><ol className="steps-list">{RULES.map(([t, d]) => <li key={t}><strong>{t}</strong><p>{d}</p></li>)}</ol></section>
      <section className="panel"><h2>Mẹo nhỏ</h2><ul className="tips">{TIPS.map((t) => <li key={t}>{t}</li>)}</ul></section>
      <a className="btn primary big" href={href('/dau-may')}>Chơi thử một ván</a>
    </div>
  )
}

export function HorseProfile() {
  const { href } = useNav()
  const list = useStoreOf(horseStore, (s) => s.races)
  const [limit, setLimit] = useState(20)
  const own = list.filter((r) => r.place !== null), line = (r: RaceRecord) => (r.place ? `Bạn về ${PLACE[r.place - 1]}` : `${r.order[0]} về nhất`)
  return (
    <div className="page profile">
      <h1>Hồ sơ cá ngựa</h1>
      <section className="panel">
        <h2>Các ván đã chơi</h2>
        {!list.length ? <p>Chưa có ván nào. <a href={href('/dau-may')}>Chơi một ván</a>.</p> : <>
          <ul className="wins"><li><span>Số ván</span><strong>{list.length}</strong><small>{list.filter((r) => r.kind === 'friend').length} ván với bạn bè</small></li><li><span>Về nhất</span><strong>{own.filter((r) => r.place === 1).length}</strong><small>trên {own.length} ván của bạn</small></li></ul>
          <ul className="book">{list.slice(0, limit).map((r) => <li key={r.id}><span>{line(r)}</span><small>{r.order.length} bên, {new Date(r.at).toLocaleDateString('vi-VN')}</small><b>{r.horses} ngựa</b></li>)}</ul>
        </>}
        {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 20)}>Xem thêm</button>}
      </section>
      <SettingsPanel note="Các ván chỉ lưu trên trình duyệt này. Xóa dữ liệu trình duyệt là mất."><PaceChoice /></SettingsPanel>
    </div>
  )
}
