import { Buddy, Icon, rankOf } from '../components/Buddy'
import { PuzzleStatus } from '../components/PuzzlePlayer'
import { StreakFloor } from '../components/Tile'
import { nearestLevel } from '../lib/levels'
import { useNav, useSave, useSport } from '../lib/sport'
import { dayKey, mergeDays, store, streak, useSettings, useStoreOf, xqStore } from '../lib/store'
import { usePuzzleFlow } from './Puzzles'

export const useDays = () => mergeDays(useStoreOf(store, (s) => s.days), useStoreOf(xqStore, (s) => s.days))

export function Home() {
  const sport = useSport()
  const { href } = useNav()
  const s = useSave((x) => x)
  const name = useSettings((x) => x.name).trim()
  const days = useDays()
  const { board, view, puzzle, error, load } = usePuzzleFlow('daily')
  const done = view?.status === 'solved' || view?.status === 'shown'
  const earlier = s.daily[dayKey(new Date())]
  const run = streak(days, new Date())
  const level = nearestLevel(s.gameRating)
  return (
    <div className="home">
      <div className="play">
        <div className="play-board">{board ?? <div className={`board empty ${sport.id === 'xiangqi' ? 'xq' : ''}`}>{!error && <span>Đang tải bài hôm nay…</span>}</div>}</div>
        <aside className="play-side">
          <div className="hello">
            <h1>{name ? `Chào ${name}!` : 'Chào bạn!'}</h1>
            <p>{run ? <><Icon id="flame" /> <strong>{run} ngày</strong> luyện liên tiếp</> : `Khởi động bằng một thế ${sport.name.toLowerCase()} nhé.`}</p>
          </div>
          <div className="panel">
            <h2>Bài hôm nay</h2>
            {earlier && !view?.settled && <p className="quiet">{earlier === 'solved' ? 'Bạn đã giải đúng bài này hôm nay.' : 'Hôm nay bạn đã thử bài này. Giải lại để nhớ lâu hơn.'}</p>}
            {error && <div className="notice bad"><p>{error}</p><button className="btn" onClick={() => void load()}>Thử lại</button></div>}
            {view && puzzle && <PuzzleStatus view={view} puzzle={puzzle} />}
            {view && (done
              ? <a className="btn primary big" href={href('/the-co/luyen')}>Giải thêm bài khác</a>
              : <div className="row"><button className="btn" onClick={view.hint}>Gợi ý</button><button className="btn" onClick={view.show}>Xem lời giải</button></div>)}
          </div>
          <section className="streak panel">
            <div>
              <h2>{run ? `${run} ngày liên tiếp` : 'Lát viên gạch đầu tiên'}</h2>
              <p>Mỗi ngày luyện, sàn nhà có thêm một viên gạch bông.</p>
            </div>
            <StreakFloor days={days} dayKey={dayKey} />
          </section>
        </aside>
      </div>
      <nav className="doors" aria-label="Bắt đầu">
        <a className="door a" href={href('/the-co')}><span><strong>Luyện thế cờ</strong><small>Điểm của bạn: {s.puzzleRating}</small></span><Buddy size={104} rank={2} mood="think" /></a>
        <a className="door b" href={href('/dau-may')}><span><strong>Đấu với máy</strong><small>Vừa sức bạn: mức {level}</small></span><Buddy size={104} rank={rankOf(level) || 1} rival /></a>
        <a className="door c" href={href('/ban-be')}><span><strong>Mời bạn bè</strong><small>Gửi link là chơi được ngay</small></span><span className="pair"><Buddy size={84} mood="joy" /><Buddy size={84} rival /></span></a>
      </nav>
    </div>
  )
}
