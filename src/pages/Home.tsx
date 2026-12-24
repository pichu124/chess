import { EmptyBoard } from '../components/bits'
import { Buddy, Icon } from '../components/Buddy'
import { Face } from '../components/FourTable'
import { PuzzleStatus } from '../components/PuzzlePlayer'
import { StreakFloor } from '../components/Tile'
import { WallsBoard } from '../components/WallsBoard'
import { SEATS } from '../lib/walls4'
import { nearestLevel, rankOf } from '../lib/levels'
import { useNav, useSave, useSport } from '../lib/sport'
import { dayKey, mergeDays, store, streak, useSettings, useStoreOf, wallsStore, xqStore } from '../lib/store'
import { replayWalls } from '../lib/walls'
import { usePuzzleFlow } from './Puzzles'

export const useDays = () => mergeDays(useStoreOf(store, (s) => s.days), useStoreOf(xqStore, (s) => s.days), useStoreOf(wallsStore, (s) => s.days))

function Hello({ run, invite }: { run: number; invite: string }) {
  const name = useSettings((x) => x.name).trim()
  return (
    <div className="hello">
      <h1>{name ? `Chào ${name}!` : 'Chào bạn!'}</h1>
      <p>{run ? <><Icon id="flame" /> <strong>{run} ngày</strong> luyện liên tiếp</> : invite}</p>
    </div>
  )
}
function Streak({ run, days }: { run: number; days: Record<string, number> }) {
  return (
    <section className="streak panel">
      <div>
        <h2>{run ? `${run} ngày liên tiếp` : 'Lát viên gạch đầu tiên'}</h2>
        <p>Mỗi ngày luyện, sàn nhà có thêm một viên gạch bông.</p>
      </div>
      <StreakFloor days={days} dayKey={dayKey} />
    </section>
  )
}

function FourDoor() {
  const { href } = useNav()
  return <a className="door d" href={href('/dau-may/4')}><span><strong>Bàn 4 người</strong><small>Đấu với ba máy hoặc rủ cả nhóm</small></span><span className="crowd">{SEATS.map((s) => <Face key={s} seat={s} />)}</span></a>
}

/** A game with a lesson greets newcomers with it; after the first game or puzzle it opens like the others. */
export function Home() {
  const { lesson } = useSport()
  const started = useSave((x) => x.games.length > 0 || x.seen.length > 0)
  return lesson && !started ? <LessonHome /> : <PuzzleHome />
}

/** A position from the middle of a game, to show what the game looks like. */
const SCENE = replayWalls([], 'd5 f6 6 6 w c5h,e5h,d6v,f4v,b3h,g6h,e7v,h3v')

function LessonHome() {
  const { href } = useNav()
  const days = useDays()
  const run = streak(days, new Date())
  return (
    <div className="home">
      <div className="play">
        <div className="play-board"><WallsBoard chess={SCENE} orientation="w" movable={null} label="Một thế đang chơi" /></div>
        <aside className="play-side">
          <Hello run={run} invite="Học luật trong một phút rồi chơi luôn nhé." />
          <div className="panel">
            <h2>Về đích trước là thắng</h2>
            <p>Mỗi lượt bạn chọn một việc: đi một ô, hoặc đặt một bức tường bắt đối thủ đi vòng. Mỗi bên có 10 bức.</p>
            <a className="btn primary big" href={href('/hoc-choi')}>Học chơi</a>
          </div>
          <Streak run={run} days={days} />
        </aside>
      </div>
      <nav className="doors" aria-label="Bắt đầu">
        <a className="door a" href={href('/the-co')}><span><strong>Giải thế cờ</strong><small>Mỗi bài chỉ có một nước thắng</small></span><Buddy size={104} rank={2} mood="think" /></a>
        <a className="door b" href={href('/dau-may')}><span><strong>Đấu với máy</strong><small>5 mức, từ Dễ đến Rất khó</small></span><Buddy size={104} rank={1} rival /></a>
        <a className="door c" href={href('/ban-be')}><span><strong>Mời bạn bè</strong><small>Gửi link là chơi được ngay</small></span><span className="pair"><Buddy size={84} mood="joy" /><Buddy size={84} rival /></span></a>
        <FourDoor />
      </nav>
    </div>
  )
}

function PuzzleHome() {
  const sport = useSport()
  const { href } = useNav()
  const s = useSave((x) => x)
  const days = useDays()
  const { board, view, puzzle, error, load } = usePuzzleFlow('daily')
  const done = view?.status === 'solved' || view?.status === 'shown'
  const earlier = s.daily[dayKey(new Date())]
  const run = streak(days, new Date())
  const level = nearestLevel(s.gameRating)
  return (
    <div className="home">
      <div className="play">
        <div className="play-board">{board ?? <EmptyBoard>{!error && 'Đang tải bài hôm nay…'}</EmptyBoard>}</div>
        <aside className="play-side">
          <Hello run={run} invite={`Khởi động bằng một thế ${sport.called} nhé.`} />
          <div className="panel">
            <h2>Bài hôm nay</h2>
            {earlier && !view?.settled && <p className="quiet">{earlier === 'solved' ? 'Bạn đã giải đúng bài này hôm nay.' : 'Hôm nay bạn đã thử bài này. Giải lại để nhớ lâu hơn.'}</p>}
            {error && <div className="notice bad"><p>{error}</p><button className="btn" onClick={() => void load()}>Thử lại</button></div>}
            {view && puzzle && <PuzzleStatus view={view} puzzle={puzzle} />}
            {view && (done
              ? <a className="btn primary big" href={href('/the-co/luyen')}>Giải thêm bài khác</a>
              : <div className="row"><button className="btn" onClick={view.hint}>Gợi ý</button><button className="btn" onClick={view.show}>Xem lời giải</button></div>)}
          </div>
          <Streak run={run} days={days} />
        </aside>
      </div>
      <nav className="doors" aria-label="Bắt đầu">
        <a className="door a" href={href('/the-co')}><span><strong>Luyện thế cờ</strong><small>Điểm của bạn: {s.puzzleRating}</small></span><Buddy size={104} rank={2} mood="think" /></a>
        <a className="door b" href={href('/dau-may')}><span><strong>Đấu với máy</strong><small>{sport.levels ? '5 mức, từ Dễ đến Rất khó' : `Vừa sức bạn: mức ${level}`}</small></span><Buddy size={104} rank={sport.levels ? 1 : rankOf(level) || 1} rival /></a>
        <a className="door c" href={href('/ban-be')}><span><strong>Mời bạn bè</strong><small>Gửi link là chơi được ngay</small></span><span className="pair"><Buddy size={84} mood="joy" /><Buddy size={84} rival /></span></a>
        {sport.id === 'walls' && <FourDoor />}
      </nav>
    </div>
  )
}
