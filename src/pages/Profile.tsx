import { type ReactNode, useState } from 'react'
import { LineChart, PaceChoice, type Point } from '../components/bits'
import { Friendships } from '../components/Friendships'
import { winFor } from '../lib/game'
import { StreakFloor } from '../components/Tile'
import { PieceFace } from '../components/XiangqiBoard'
import { reasonText, titleOf, useNav, useSave, useSport } from '../lib/sport'
import { type RatingPoint, dayKey, store, streak, useSettings } from '../lib/store'
import { wonBy } from '../lib/walls4'
import { fourTitle } from './Four'
import { useDays } from './Home'

const points = (h: RatingPoint[]): Point[] => h.map((p) => ({ label: new Date(p.at).toLocaleDateString('vi-VN'), value: p.r }))

const Results = () => {
  const { levels } = useSport()
  const games = useSave((x) => x.games)
  return (
    <section className="panel">
      <h2>Thắng máy</h2>
      <ul className="wins">{levels!.map((l) => {
        const at = games.filter((g) => g.kind === 'bot' && g.level === l.value), won = at.filter((g) => g.result === winFor(g.me)).length
        return <li key={l.value} className={won ? 'won' : ''}><span>{l.label}</span><strong>{won}</strong><small>{at.length ? `trên ${at.length} ván` : 'chưa chơi'}</small></li>
      })}</ul>
      <p className="quiet">Tính cả ván luyện tập.</p>
    </section>
  )
}

/** Finished games for four; each opens move by move. */
const Fours = () => {
  const { href } = useNav()
  const list = useSave((x) => x.fours)
  const [limit, setLimit] = useState(10)
  if (!list.length) return null
  return (
    <section className="panel">
      <h2>Bàn 4 người</h2>
      <ul className="games fours">{list.slice(0, limit).map((g) => (
        <li key={g.id}><a href={href(`/ho-so/4/${g.id}`)}>
          <strong className={`r-${wonBy(g.winner, g.me, g.teams) ? 'win' : g.winner === null ? 'draw' : 'loss'}`}>{fourTitle(g, g.me, g.names, g.teams)}</strong>
          <span className="quiet">{g.teams ? '2 đấu 2' : 'Ai chơi nấy'}, {g.moves.length} lượt</span>
          <time className="quiet" dateTime={g.at}>{new Date(g.at).toLocaleDateString('vi-VN')}</time>
        </a></li>
      ))}</ul>
      {list.length > limit && <button className="btn" onClick={() => setLimit(limit + 20)}>Xem thêm</button>}
    </section>
  )
}

/** Settings shared by all games. */
export function SettingsPanel({ note, children }: { note: string; children?: ReactNode }) {
  const sound = useSettings((x) => x.sound)
  const muted = useSettings((x) => x.muted)
  return (
    <section className="panel">
      <h2>Cài đặt</h2>
      {children}
      <label className="check"><input type="checkbox" checked={sound} onChange={(e) => store.update(() => ({ sound: e.target.checked }))} /> Bật âm thanh</label>
      <label className="check"><input type="checkbox" checked={muted} onChange={(e) => store.update(() => ({ muted: e.target.checked }))} /> Ẩn câu nói của người khác trong phòng chơi</label>
      <p className="quiet">{note}</p>
    </section>
  )
}

export function Profile() {
  const sport = useSport()
  const { href } = useNav()
  const s = useSave((x) => x)
  const pieces = useSettings((x) => x.pieces)
  const days = useDays()
  const [chart, setChart] = useState<'puzzle' | 'game'>('puzzle')
  const [limit, setLimit] = useState(20)
  const run = streak(days, new Date())
  const rate = s.puzzleCount ? Math.round((s.puzzleSolved / s.puzzleCount) * 100) : null
  return (
    <div className="page profile">
      <h1>Hồ sơ {sport.called}</h1>
      {sport.levels && <Results />}
      <section className="panel">
        <div className="row tabs">
          <button aria-pressed={chart === 'puzzle'} onClick={() => setChart('puzzle')}><strong>{s.puzzleRating}</strong> Điểm thế cờ</button>
          {!sport.levels && <button aria-pressed={chart === 'game'} onClick={() => setChart('game')}><strong>{s.gameRating}</strong> Điểm đấu máy</button>}
        </div>
        <LineChart key={chart} name={chart === 'puzzle' ? 'Điểm thế cờ' : 'Điểm đấu máy'} points={points(chart === 'puzzle' ? s.puzzleHistory : s.gameHistory)} />
        <p className="quiet">
          {chart === 'puzzle' ? (rate === null ? 'Giải bài đầu tiên để có điểm.' : `Đã giải đúng ${s.puzzleSolved} trên ${s.puzzleCount} bài tính điểm (${rate}%).`)
            : 'Chỉ tính các ván kiểu "Đấu tính điểm". Hai loại điểm này là thang riêng của app.'}
        </p>
      </section>
      <section className="panel">
        <h2>{run ? `${run} ngày luyện liên tiếp` : 'Chuỗi ngày luyện'}</h2>
        <StreakFloor days={days} dayKey={dayKey} />
      </section>
      <section className="panel">
        <h2>Các ván đã chơi</h2>
        {!s.games.length && <p>Chưa có ván nào. <a href={href('/dau-may')}>Đấu một ván với máy</a>.</p>}
        <ul className="games">
          {s.games.slice(0, limit).map((g) => {
            const row = <>
              <strong className={`r-${titleOf(sport, g.result, g.reason, g.me) === 'Bạn thắng' ? 'win' : g.result === '1/2-1/2' ? 'draw' : 'loss'}`}>{titleOf(sport, g.result, g.reason, g.me)}</strong>
              <span>{g.me === 'w' ? g.black : g.white}</span>
              <span className="quiet">{reasonText(sport, g.reason)}, {Math.ceil(g.moves.length / 2)} nước</span>
              <span className="quiet">{g.accuracy ? `Chính xác ${g.accuracy[g.me]}%` : 'Chưa phân tích'}</span>
              <time className="quiet" dateTime={g.at}>{new Date(g.at).toLocaleDateString('vi-VN')}</time>
            </>
            return <li key={g.id}><a href={href(`/phan-tich/${encodeURIComponent(g.id)}`)}>{row}</a></li>
          })}
        </ul>
        {s.games.length > limit && <button className="btn" onClick={() => setLimit(limit + 20)}>Xem thêm</button>}
      </section>
      <Fours />
      <Friendships />
      <SettingsPanel note="Điểm và ván cờ chỉ lưu trên trình duyệt này. Xóa dữ liệu trình duyệt là mất.">
        {sport.id === 'quan' && <PaceChoice />}
        {sport.id === 'xiangqi' && (
          <fieldset className="choice piece-choice">
            <legend>Chữ trên quân cờ</legend>
            <div>
              {([['han', 'Chữ Hán'], ['viet', 'Chữ Việt']] as const).map(([value, label]) => (
                <button type="button" key={value} aria-pressed={pieces === value || (value === 'han' && pieces !== 'viet')} onClick={() => store.update(() => ({ pieces: value }))}>
                  <span className="xq-sample red"><PieceFace type="n" color="w" viet={value === 'viet'} /></span><span className="xq-sample black"><PieceFace type="c" color="b" viet={value === 'viet'} /></span>{label}
                </button>
              ))}
            </div>
          </fieldset>
        )}
      </SettingsPanel>
    </div>
  )
}
