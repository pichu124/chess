import { useEffect, useState } from 'react'
import { Icon } from './components/Buddy'
import { SportMenu } from './components/SportMenu'
import { ErrorBoundary } from './components/ErrorBoundary'
import { prepareIsolation } from './lib/fairy'
import { isFourId } from './lib/online4'
import { isPokerId } from './lib/poker'
import { replaceWith, splitSport, useRoute } from './lib/route'
import { type Game, GAMES, SPORTS, SportProvider } from './lib/sport'
import { store } from './lib/store'
import { AnalysisPage } from './pages/Analysis'
import { FourBot } from './pages/Four'
import { FourReplay } from './pages/FourReplay'
import { FourFriends, FourRoomPage } from './pages/FourRoom'
import { Home } from './pages/Home'
import { Learn } from './pages/Learn'
import { Friends, Room } from './pages/Online'
import { OwnTrain } from './pages/Own'
import { LessonPage } from './pages/Lessons'
import { COURSES } from './lib/courses'
import { PlayBot } from './pages/Play'
import { PokerFriends, PokerGuide, PokerHome, PokerProfile, PokerRoomPage } from './pages/Poker'
import { Profile } from './pages/Profile'
import { PuzzleHub, PuzzleTrain, Rush } from './pages/Puzzles'

const NAV: [string, string][] = [['the-co', 'Thế cờ'], ['dau-may', 'Đấu máy'], ['ban-be', 'Bạn bè'], ['phan-tich', 'Phân tích'], ['ho-so', 'Hồ sơ']]
const POKER_NAV: [string, string][] = [['ban-be', 'Bạn bè'], ['huong-dan', 'Hướng dẫn'], ['ho-so', 'Hồ sơ']]
const navOf = (game: Game) => (game.id === 'poker' ? POKER_NAV : NAV)
const SECTION: Record<string, string> = { 'bai-hoc': 'the-co', 'tinh-gio': 'the-co', phong: 'ban-be' }

/** Pages that run the xiangqi engine need preparing, with one quick reload the first time. */
function usePrepared(needed: boolean) {
  const [ready, setReady] = useState<boolean | null>(null)
  useEffect(() => {
    if (!needed) return setReady(null)
    let alive = true
    void prepareIsolation().then((ok) => { SPORTS.xiangqi.engineReady = ok; if (alive) setReady(ok) })
    return () => { alive = false }
  }, [needed])
  return !needed || ready !== null
}

// The bare address opens the game played last. Only on arrival: after that the address decides,
// so Back works and another tab cannot switch this one.
const remembered = GAMES.find((s) => s.id === store.get().sport)
if (typeof window !== 'undefined' && !window.location.hash && remembered?.path) window.history.replaceState(null, '', `#${remembered.path}`)

/** The room of another game under a poker address: that page finds the right game itself. */
function Elsewhere({ to }: { to: string }) {
  useEffect(() => replaceWith(to), [to])
  return null
}

export function App() {
  const { raw, parts: all, query } = useRoute()
  const { sport: id, parts } = splitSport(all)
  const sport = GAMES.find((g) => g.id === id)!, nav = navOf(sport)
  const [a, b, c] = parts, watch = c === 'xem'
  const section = SECTION[a ?? ''] ?? a
  const prepared = usePrepared(id === 'xiangqi' && (section === 'dau-may' || section === 'phan-tich' || a === 'bai-hoc' || (section === 'the-co' && b === 'van-cua-ban')))
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${section === 'hoc-choi' ? 'Học chơi' : nav.find(([n]) => n === section)?.[1] ?? (id === 'poker' ? 'Chơi với bạn bè' : 'Chơi cờ mỗi ngày')} | ${sport.name} | Ô Cờ`
  }, [raw, section, sport])
  useEffect(() => {
    document.documentElement.dataset.sport = sport.id
    if (store.get().sport !== sport.id) store.update(() => ({ sport: sport.id }))
  }, [sport])
  const choose = (s: Game) => {
    store.update(() => ({ sport: s.id }))
    // Stay on the same kind of page, except where the address belongs to one game.
    const exists = navOf(s).some(([n]) => n === section)
    const keep = !a || !exists ? '/' : a === 'bai-hoc' ? '/the-co' : a === 'phong' ? '/ban-be' : a === 'phan-tich' ? '/phan-tich' : s.id === 'poker' ? `/${section}` : `/${parts.join('/')}`
    window.location.hash = s.path && keep === '/' ? s.path : s.path + keep
  }

  let page = sport.id === 'poker' ? <PokerHome /> : <Home />
  if (sport.id === 'poker') {
    if (a === 'ban-be') page = <PokerFriends />
    else if (a === 'huong-dan') page = <PokerGuide />
    else if (a === 'ho-so') page = <PokerProfile />
    else if (a === 'phong' && b) page = isPokerId(b.toLowerCase()) ? <PokerRoomPage id={b.toLowerCase()} watch={watch} /> : <Elsewhere to={`/phong/${parts.slice(1).join('/')}`} />
  } else if (a === 'the-co') {
    if (b === 'luyen') page = <PuzzleTrain mode="train" theme={query.get('chu-de') ?? undefined} />
    else if (b === 'moi-ngay') page = <PuzzleTrain mode="daily" />
    else if (b === 'on-tap') page = <PuzzleTrain mode="review" />
    else if (b === 'van-cua-ban') page = <OwnTrain />
    else page = <PuzzleHub />
  } else if (a === 'tinh-gio') page = <Rush minutes={b === '5' ? 5 : 3} />
  else if (a === 'dau-may') page = sport.id === 'walls' && b === '4' ? <FourBot /> : <PlayBot />
  else if (a === 'phan-tich') page = <AnalysisPage id={b} query={query} />
  else if (a === 'bai-hoc' && COURSES[sport.id]) page = <LessonPage id={b} />
  else if ('lesson' in sport && sport.lesson && a === 'hoc-choi') page = <Learn />
  else if (a === 'ban-be') page = sport.id === 'walls' && b === '4' ? <FourFriends /> : <Friends />
  else if (a === 'phong' && b) page = isPokerId(b.toLowerCase()) ? <PokerRoomPage id={b.toLowerCase()} watch={watch} /> : isFourId(b.toLowerCase()) ? <FourRoomPage id={b.toLowerCase()} watch={watch} /> : <Room id={b.toLowerCase()} watch={watch} />
  else if (a === 'ho-so') page = sport.id === 'walls' && b === '4' && c ? <FourReplay id={c} /> : <Profile />

  return (
    <SportProvider value={sport}>
      <header className="top">
        <a className="logo" href={`#${sport.path || '/'}`}><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="34" height="34" />Ô Cờ</a>
        <nav aria-label="Chính">
          {nav.map(([n, label]) => <a key={n} href={`#${sport.path}/${n}`} aria-current={section === n ? 'page' : undefined}><Icon id={n} /><span>{label}</span></a>)}
        </nav>
        <SportMenu onChoose={choose} />
      </header>
      <main><ErrorBoundary key={sport.id + raw}>{prepared ? page : <p className="preparing">Đang bày bàn cờ…</p>}</ErrorBoundary></main>
    </SportProvider>
  )
}
