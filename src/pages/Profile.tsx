import { useState } from 'react'
import { LineChart, type Point } from '../components/bits'
import { StreakFloor } from '../components/Tile'
import { type RatingPoint, dayKey, store, streak, useStore } from '../lib/store'
import { REASON, resultTitle } from '../lib/text'

const points = (h: RatingPoint[]): Point[] => h.map((p) => ({ label: new Date(p.at).toLocaleDateString('vi-VN'), value: p.r }))

export function Profile() {
  const s = useStore((x) => x)
  const [chart, setChart] = useState<'puzzle' | 'game'>('puzzle')
  const [limit, setLimit] = useState(20)
  const run = streak(s.days, new Date())
  const rate = s.puzzleCount ? Math.round((s.puzzleSolved / s.puzzleCount) * 100) : null
  return (
    <div className="page profile">
      <h1>Hồ sơ</h1>
      <section>
        <div className="row tabs">
          <button aria-pressed={chart === 'puzzle'} onClick={() => setChart('puzzle')}><strong>{s.puzzleRating}</strong> Điểm thế cờ</button>
          <button aria-pressed={chart === 'game'} onClick={() => setChart('game')}><strong>{s.gameRating}</strong> Điểm đấu máy</button>
        </div>
        <LineChart key={chart} name={chart === 'puzzle' ? 'Điểm thế cờ' : 'Điểm đấu máy'} points={points(chart === 'puzzle' ? s.puzzleHistory : s.gameHistory)} />
        <p className="quiet">
          {chart === 'puzzle' ? (rate === null ? 'Giải bài đầu tiên để có điểm.' : `Đã giải đúng ${s.puzzleSolved} trên ${s.puzzleCount} bài tính điểm (${rate}%).`)
            : 'Chỉ tính các ván kiểu "Đấu tính điểm". Hai loại điểm này là thang riêng của app.'}
        </p>
      </section>
      <section>
        <h2>{run ? `${run} ngày luyện liên tiếp` : 'Chuỗi ngày luyện'}</h2>
        <StreakFloor days={s.days} dayKey={dayKey} />
      </section>
      <section>
        <h2>Các ván đã chơi</h2>
        {!s.games.length && <p>Chưa có ván nào. <a href="#/dau-may">Đấu một ván với máy</a>.</p>}
        <ul className="games">
          {s.games.slice(0, limit).map((g) => (
            <li key={g.id}><a href={`#/phan-tich/${encodeURIComponent(g.id)}`}>
              <strong className={`r-${resultTitle(g.result, g.reason, g.me) === 'Bạn thắng' ? 'win' : g.result === '1/2-1/2' ? 'draw' : 'loss'}`}>{resultTitle(g.result, g.reason, g.me)}</strong>
              <span>{g.me === 'w' ? g.black : g.white}</span>
              <span className="quiet">{REASON[g.reason]}, {Math.ceil(g.moves.length / 2)} nước</span>
              <span className="quiet">{g.accuracy ? `Chính xác ${g.accuracy[g.me]}%` : 'Chưa phân tích'}</span>
              <time className="quiet" dateTime={g.at}>{new Date(g.at).toLocaleDateString('vi-VN')}</time>
            </a></li>
          ))}
        </ul>
        {s.games.length > limit && <button className="btn" onClick={() => setLimit(limit + 20)}>Xem thêm</button>}
      </section>
      <section>
        <h2>Cài đặt</h2>
        <label className="check"><input type="checkbox" checked={s.sound} onChange={(e) => store.update(() => ({ sound: e.target.checked }))} /> Bật âm thanh</label>
        <p className="quiet">Điểm và ván cờ chỉ lưu trên trình duyệt này. Xóa dữ liệu trình duyệt là mất.</p>
      </section>
    </div>
  )
}
