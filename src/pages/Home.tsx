import { PuzzleStatus } from '../components/PuzzlePlayer'
import { StreakFloor } from '../components/Tile'
import { nearestLevel } from '../lib/levels'
import { dayKey, streak, useStore } from '../lib/store'
import { usePuzzleFlow } from './Puzzles'

export function Home() {
  const s = useStore((x) => x)
  const { board, view, puzzle, error, load } = usePuzzleFlow('daily')
  const done = view?.status === 'solved' || view?.status === 'shown'
  const earlier = s.daily[dayKey(new Date())]
  const run = streak(s.days, new Date())
  return (
    <div className="play home">
      <div className="play-board">{board ?? <div className="board empty">{!error && <span>Đang tải bài hôm nay…</span>}</div>}</div>
      <aside className="play-side">
        <h1 className="today">Bài hôm nay</h1>
        {earlier && !view?.settled && <p className="quiet">{earlier === 'solved' ? 'Bạn đã giải đúng bài này hôm nay.' : 'Hôm nay bạn đã thử bài này. Giải lại để nhớ lâu hơn.'}</p>}
        {error && <div className="notice bad"><p>{error}</p><button className="btn" onClick={() => void load()}>Thử lại</button></div>}
        {view && puzzle && <PuzzleStatus view={view} puzzle={puzzle} />}
        {view && (done
          ? <a className="btn primary" href="#/the-co/luyen">Giải thêm bài khác</a>
          : <div className="row"><button className="btn" onClick={view.hint}>Gợi ý</button><button className="btn" onClick={view.show}>Xem lời giải</button></div>)}
        <nav className="doors" aria-label="Bắt đầu">
          <a href="#/the-co"><strong>Luyện thế cờ</strong><span>Điểm {s.puzzleRating}</span></a>
          <a href="#/dau-may"><strong>Đấu với máy</strong><span>Hợp sức bạn: mức {nearestLevel(s.gameRating)}</span></a>
          <a href="#/ban-be"><strong>Mời bạn bè</strong><span>Gửi link là chơi</span></a>
          <a href="#/phan-tich"><strong>Phân tích ván</strong><span>Dán ván từ chess.com hoặc nơi khác</span></a>
        </nav>
        <section className="streak">
          <h2>{run ? `${run} ngày liên tiếp` : 'Lát viên gạch đầu tiên'}</h2>
          <p className="quiet">Mỗi ngày luyện, sàn có thêm một viên gạch.</p>
          <StreakFloor days={s.days} dayKey={dayKey} />
        </section>
      </aside>
    </div>
  )
}
