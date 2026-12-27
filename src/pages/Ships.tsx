import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Buddy } from '../components/Buddy'
import { Afloat, Harbor, Regatta, SeaBoard, seen } from '../components/Sea'
import { Choice, ConfirmButton } from '../components/bits'
import { SHIP_PATH } from '../lib/route'
import { play } from '../lib/sound'
import { useNav } from '../lib/sport'
import { type Fleet, LENGTHS, SHIP_LEVELS, SHIP_NAMES, type Sea, aim, isFleet, justSunk, lost, randomFleet, seaName, seaOf } from '../lib/ships'
import { shipStore, useSettings, useStoreOf } from '../lib/store'
import { SettingsPanel } from './Profile'

export function ShipHome() {
  const { href } = useNav()
  const open = useSettings((s) => s.room), here = open.startsWith(`${SHIP_PATH}/`), games = useStoreOf(shipStore, (s) => s.games)
  return (
    <div className="page ship-home">
      <Regatta />
      <h1>Bắn tàu</h1>
      <p>Giấu năm con tàu trong vùng biển của bạn, rồi thay nhau bắn từng ô để tìm tàu đối thủ. Ai bắn chìm hết trước thì thắng.</p>
      <div className="row"><a className="btn primary big" href={href('/dau-may')}>Đấu với máy</a><a className="btn big" href={here ? `#${open}` : href('/ban-be')}>{here ? 'Quay lại phòng đang chơi' : 'Mở phòng cho bạn bè'}</a></div>
      <a className="btn" href={href('/huong-dan')}>Chưa biết chơi? Xem hướng dẫn</a>
      {games.length > 0 && <p className="quiet">Bạn đã thắng {games.filter((g) => g.result === '1-0').length} trên {games.length} ván.</p>}
    </div>
  )
}

/** What the last shot at this sea came to. `mine`: they fired at us. */
export function tell(sea: Sea, mine: boolean, who: string): string {
  const s = sea.shots.at(-1)
  if (!s) return ''
  const sank = justSunk(sea), at = `ô ${seaName(s.cell)}`
  if (sank !== null) return mine ? `${who} bắn chìm ${SHIP_NAMES[sank]!.toLowerCase()} của bạn` : `Chìm ${SHIP_NAMES[sank]!.toLowerCase()}!`
  return mine ? `${who} bắn ${at}, ${s.hit ? 'trúng tàu bạn' : 'trượt'}` : s.hit ? `Trúng rồi, ${at}!` : `Trượt, ${at}`
}

/** The two seas. Theirs is where one looks and fires, so it is the larger one. */
export function Seas({ foe, mine, foeName, myName = 'Biển của bạn', turn, onShoot, waiting, children }: { foe: Sea; mine: Sea; foeName: string; myName?: string; turn: 'me' | 'foe' | null; onShoot?: (cell: number) => void; waiting?: number | null; children?: ReactNode }) {
  return (
    <div className="seas">
      <section className={`foe${turn === 'me' ? ' active' : ''}`}><header><h2>{foeName}</h2><Afloat sunk={foe.sunk} label={`Tàu của ${foeName}`} /></header><SeaBoard sea={foe} label={foeName} onShoot={onShoot} waiting={waiting} /></section>
      <section className={`mine${turn === 'foe' ? ' active' : ''}`}><header><h2>{myName}</h2><Afloat sunk={mine.sunk} label={`Tàu của ${myName}`} /></header><SeaBoard sea={mine} label={myName} own /></section>
      <div className="bar">{children}</div>
    </div>
  )
}

/** Laying out the ships. The one shown first is already a proper fleet, so somebody in a hurry can start at once. */
export function Placing({ fleet, onFleet, locked, title = 'Giấu tàu của bạn', children }: { fleet: Fleet; onFleet: (f: Fleet) => void; locked?: boolean; title?: string; children: ReactNode }) {
  return (
    <div className="placing">
      <h1>{title}</h1>
      <p className="quiet">{locked ? 'Đội tàu đã vào vị trí.' : 'Kéo tàu để dời chỗ, chạm vào tàu để xoay.'}</p>
      <Harbor fleet={fleet} onFleet={onFleet} locked={locked} />
      <div className="bar">{children}</div>
    </div>
  )
}

/** `mine` and `foe` are fleets, `at` and `by` the cells we fired at and were fired at. */
interface Local { id: string; at: string; level: number; again: boolean; ready: boolean; mine: Fleet; foe: Fleet; shots: { me: boolean; cell: number }[]; first: boolean; quit?: boolean }
const KEY = 'o-co:ships:here'
function load(): Local | null {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Local | null
    return g && isFleet(g.mine) && isFleet(g.foe) && Array.isArray(g.shots) && g.shots.every((s) => Number.isInteger(s.cell) && s.cell >= 0 && s.cell < 100) && !g.quit && !lost(seaOf(g.foe, cellsBy(g, true), false)) && !lost(seaOf(g.mine, cellsBy(g, false), false)) ? g : null
  } catch { return null }
}
const save = (g: Local | null) => { try { if (g) localStorage.setItem(KEY, JSON.stringify(g)); else localStorage.removeItem(KEY) } catch { /* resuming is a convenience */ } }
const begin = (level: number, again: boolean, first = Math.random() < 0.5): Local => ({ id: `${Date.now()}`, at: new Date().toISOString(), level, again, ready: false, mine: randomFleet(), foe: randomFleet(), shots: [], first })
const cellsBy = (g: Local, me: boolean) => g.shots.filter((s) => s.me === me).map((s) => s.cell)
/** Whether it is our turn. */
function ours(g: Local): boolean {
  const last = g.shots.at(-1)
  if (!last) return g.first
  return g.again && seaOf(last.me ? g.foe : g.mine, cellsBy(g, last.me), true).shots.at(-1)!.hit ? last.me : !last.me
}

export function ShipPlay() {
  const [game, setGame] = useState<Local | null>(load)
  useEffect(() => save(game), [game])
  if (!game) return <Setup onStart={(level, again) => setGame(begin(level, again))} />
  if (!game.ready) return (
    <div className="page ships-page">
      <Placing fleet={game.mine} onFleet={(mine) => setGame({ ...game, mine })}>
        <div className="row"><button className="btn" onClick={() => { play('drop'); setGame({ ...game, mine: randomFleet() }) }}>Xếp ngẫu nhiên</button><button className="btn primary big" onClick={() => { play('good'); setGame({ ...game, ready: true }) }}>Ra khơi</button></div>
        <button className="btn" onClick={() => setGame(null)}>Đổi mức máy</button>
      </Placing>
    </div>
  )
  return <Battle key={game.id} game={game} setGame={setGame} />
}

function Setup({ onStart }: { onStart: (level: number, again: boolean) => void }) {
  const [level, setLevel] = useState(1)
  const [again, setAgain] = useState(0)
  return (
    <div className="page narrow setup">
      <h1>Bắn tàu với máy</h1>
      <Buddy size={112} rank={level > 1 ? level : 0} rival />
      <Choice label="Sức của máy" value={level} onChange={setLevel} options={SHIP_LEVELS} />
      <p className="quiet">Máy chỉ biết những ô nó đã bắn, không nhìn trộm tàu bạn.</p>
      <Choice label="Bắn trúng thì" value={again} onChange={setAgain} options={[{ value: 0, label: 'Đổi lượt' }, { value: 1, label: 'Bắn tiếp' }]} />
      <button className="btn primary big" onClick={() => onStart(level, !!again)}>Xếp tàu</button>
    </div>
  )
}

function Battle({ game, setGame }: { game: Local; setGame: (g: Local | null) => void }) {
  const { href } = useNav()
  const foe = seaOf(game.foe, cellsBy(game, true), false), mine = seaOf(game.mine, cellsBy(game, false), true)
  const won = lost(foe), over = won || lost(mine) || !!game.quit, me = !over && ours(game), n = game.shots.length
  // The next shot waits until the last one has been seen.
  const [calm, setCalm] = useState(n), quiet = calm === n
  const latest = useRef(game); latest.current = game
  useEffect(() => { scrollTo(0, 0) }, [])
  useEffect(() => { if (quiet) return; const t = setTimeout(() => setCalm(n), seen() * (over || !me ? .8 : .7)); return () => clearTimeout(t) }, [n, quiet])
  const shoot = (byMe: boolean, cell: number) => { const g = latest.current; setGame({ ...g, shots: [...g.shots, { me: byMe, cell }] }) }
  useEffect(() => {
    if (over || me || !quiet) return
    const t = setTimeout(() => shoot(false, aim(seaOf(game.mine, cellsBy(game, false), false), game.level)), 650 + Math.random() * 500)
    return () => clearTimeout(t)
  }, [over, me, quiet, n])
  const record = (g: Local, win: boolean, quit = false) => shipStore.recordGame({ id: g.id, at: g.at, kind: 'bot', moves: g.shots.map((s) => `${s.me ? '' : '-'}${seaName(s.cell)}`), white: 'Bạn', black: `Máy (${SHIP_LEVELS[g.level - 1]?.label.toLowerCase()})`, me: 'w', level: g.level, result: win ? '1-0' : '0-1', reason: quit ? 'resign' : 'sunk', rated: false })
  useEffect(() => { if (over && !game.quit) record(game, won) }, [over])
  const ended = over && (quiet || game.quit), done = useRef(ended)
  useEffect(() => { if (ended && !done.current) play(won ? 'good' : 'end'); done.current = ended }, [ended])
  const last = game.shots.at(-1), said = quiet && last ? tell(last.me ? foe : mine, !last.me, 'Máy') : ''
  return (
    <div className="play ships">
      <div className="play-board">
        <Seas foe={ended ? seaOf(game.foe, cellsBy(game, true), true) : foe} mine={mine} foeName="Biển của máy" turn={over ? null : me ? 'me' : 'foe'} onShoot={me && quiet ? (c) => shoot(true, c) : undefined}>
          {ended ? <><Buddy size={64} mood={won ? 'joy' : 'oops'} /><h2>{won ? 'Bạn thắng!' : 'Bạn thua'}</h2><p>{game.quit ? 'Bạn đã đầu hàng.' : won ? `Bạn bắn chìm cả đội tàu sau ${cellsBy(game, true).length} phát.` : 'Máy đã bắn chìm hết tàu của bạn.'}</p>
            <div className="row"><button className="btn primary" onClick={() => setGame(begin(game.level, game.again, !game.first))}>Ván nữa</button><button className="btn" onClick={() => setGame(null)}>Đổi mức máy</button></div></>
            : <><p className="ship-said" role="status">{said || (n ? '' : 'Hai đội tàu đã sẵn sàng')}</p><p className="ship-turn">{over ? '' : me ? 'Lượt bạn: chọn một ô để bắn' : 'Máy đang ngắm…'}</p></>}
        </Seas>
      </div>
      <aside className="play-side">
        <ShipRules again={game.again} />
        <div className="row">{!over && <ConfirmButton confirm="Chắc chắn đầu hàng?" onConfirm={() => { record(game, false, true); setGame({ ...game, quit: true }) }}>Đầu hàng</ConfirmButton>}<a className="btn" href={href('/ban-be')}>Rủ bạn bè</a></div>
      </aside>
    </div>
  )
}

/** What a beginner needs beside the seas. */
export const ShipRules = ({ again }: { again: boolean }) => (
  <section className="howto"><h2>Nhớ nhanh</h2><ul><li>Mỗi lượt bắn một ô. {again ? 'Trúng thì được bắn tiếp.' : 'Trúng hay trượt cũng đổi lượt.'}</li><li>Ngọn lửa là trúng, vòng trắng là trượt.</li><li>Trúng hết các ô của một tàu thì tàu chìm và hiện ra.</li></ul></section>
)

const RULES: [string, string][] = [
  ['Giấu tàu', 'Mỗi người có năm tàu: 5, 4, 3, 3 và 2 ô. Tàu nằm ngang hoặc dọc, không đè lên nhau, nằm sát nhau thì được.'],
  ['Bắn', 'Hai bên thay nhau chọn một ô trên biển của đối thủ. Trúng thì ô đó bốc cháy, trượt thì nước bắn lên.'],
  ['Chìm tàu', 'Bắn trúng mọi ô của một tàu thì tàu chìm. Lúc ấy bạn mới biết đó là tàu nào.'],
  ['Thắng', 'Ai bắn chìm cả năm tàu của người kia trước thì thắng.'],
  ['Trúng thì bắn tiếp', 'Khi mở ván có thể chọn luật này: còn trúng thì còn được bắn. Ván nhanh và kịch tính hơn.'],
]
const TIPS = ['Lúc dò tàu, bắn cách ô như bàn cờ vua. Tàu nhỏ nhất dài 2 ô nên vẫn không lọt được.', 'Trúng một ô thì bắn bốn ô xung quanh. Trúng ô thứ hai là biết tàu nằm ngang hay dọc.', 'Nhìn hàng tàu nhỏ trên mỗi vùng biển để biết còn phải tìm tàu nào.', 'Đừng lúc nào cũng giấu tàu sát mép, bạn bè sẽ nhớ thói quen của bạn.']
export function ShipGuide() {
  const { href } = useNav()
  return (
    <div className="page guide">
      <h1>Cách chơi bắn tàu</h1>
      <p>Trò đoán chỗ giấu tàu cho hai người. Nhiều người từng chơi trên giấy ô ly.</p>
      <section className="panel"><h2>Luật chơi</h2><ol className="steps-list">{RULES.map(([t, d]) => <li key={t}><strong>{t}</strong><p>{d}</p></li>)}</ol></section>
      <section className="panel"><h2>Đội tàu</h2><Afloat sunk={LENGTHS.map(() => false)} label="Năm con tàu" /><p>{SHIP_NAMES.map((s, i) => `${s} ${LENGTHS[i]} ô`).join(', ')}.</p></section>
      <section className="panel"><h2>Mẹo nhỏ</h2><ul className="tips">{TIPS.map((t) => <li key={t}>{t}</li>)}</ul></section>
      <a className="btn primary big" href={href('/dau-may')}>Chơi thử một ván</a>
    </div>
  )
}

export function ShipProfile() {
  const { href } = useNav()
  const list = useStoreOf(shipStore, (s) => s.games)
  const [limit, setLimit] = useState(20)
  const count = (kind: 'bot' | 'friend') => { const l = list.filter((g) => g.kind === kind); return [l.filter((g) => g.result === '1-0').length, l.length] as const }
  const [[botWon, bots], [won, friends]] = [count('bot'), count('friend')]
  return (
    <div className="page profile">
      <h1>Hồ sơ bắn tàu</h1>
      <section className="panel">
        <h2>Các ván đã chơi</h2>
        {!list.length ? <p>Chưa có ván nào. <a href={href('/dau-may')}>Chơi một ván</a>.</p> : <>
          <ul className="wins"><li><span>Thắng máy</span><strong>{botWon}</strong><small>trên {bots} ván</small></li><li><span>Thắng bạn bè</span><strong>{won}</strong><small>trên {friends} ván</small></li></ul>
          <ul className="book">{list.slice(0, limit).map((g) => <li key={g.id}><span>{g.black || 'Một người'}</span><small>{g.moves.length} phát, {new Date(g.at).toLocaleDateString('vi-VN')}</small><b className={g.result === '1-0' ? 'up' : 'down'}>{g.result === '1-0' ? 'Thắng' : 'Thua'}</b></li>)}</ul>
        </>}
        {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 20)}>Xem thêm</button>}
      </section>
      <SettingsPanel note="Các ván chỉ lưu trên trình duyệt này. Xóa dữ liệu trình duyệt là mất." />
    </div>
  )
}
