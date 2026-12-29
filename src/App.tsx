import { useEffect, useState } from 'react'
import { Icon } from './components/Buddy'
import { SportMenu } from './components/SportMenu'
import { ErrorBoundary } from './components/ErrorBoundary'
import { prepareIsolation } from './lib/fairy'
import { isFourId } from './lib/online4'
import { isBinhId } from './lib/onlineBinh'
import { isHorseId } from './lib/onlineHorses'
import { isLandId } from './lib/onlineLand'
import { isWolfId } from './lib/onlineWolf'
import { isUnoId } from './lib/onlineUno'
import { isCrabId } from './lib/onlineCrab'
import { isShipId } from './lib/onlineShips'
import { isPokerId } from './lib/poker'
import { replaceWith, splitSport, useRoute } from './lib/route'
import { type Game, GAMES, SPORTS, SportProvider, isSport } from './lib/sport'
import { store } from './lib/store'
import { AnalysisPage } from './pages/Analysis'
import { FourBot } from './pages/Four'
import { FourReplay } from './pages/FourReplay'
import { FourFriends, FourRoomPage } from './pages/FourRoom'
import { BinhFriends, BinhRoomPage } from './pages/BinhRoom'
import { BinhGuide, BinhHome, BinhPlay, BinhProfile } from './pages/Binh'
import { Home } from './pages/Home'
import { HorseFriends, HorseRoomPage } from './pages/HorseRoom'
import { HorseGuide, HorseHome, HorsePlay, HorseProfile } from './pages/Horses'
import { ShipGuide, ShipHome, ShipPlay, ShipProfile } from './pages/Ships'
import { ShipFriends, ShipRoomPage } from './pages/ShipRoom'
import { LandGuide, LandHome, LandProfile } from './pages/Land'
import { LandFriends, LandRoomPage } from './pages/LandRoom'
import { UnoFriends, UnoGuide, UnoHome, UnoProfile, UnoSolo } from './pages/Uno'
import { UnoRoomPage } from './pages/UnoRoom'
import { CrabFriends, CrabGuide, CrabHome, CrabProfile, CrabSolo } from './pages/Crab'
import { CrabRoomPage } from './pages/CrabRoom'
import { WolfGuide, WolfHome, WolfProfile } from './pages/Wolf'
import { WolfFriends, WolfRoomPage } from './pages/WolfRoom'
import { Learn } from './pages/Learn'
import { Friends, Room } from './pages/Online'
import { OwnTrain } from './pages/Own'
import { LessonPage } from './pages/Lessons'
import { COURSES } from './lib/courses'
import { PlayBot } from './pages/Play'
import { PokerFriends, PokerGuide, PokerHome, PokerJournal, PokerProfile, PokerRoomPage } from './pages/Poker'
import { Profile } from './pages/Profile'
import { PuzzleHub, PuzzleTrain, Rush } from './pages/Puzzles'

const NAV: [string, string][] = [['the-co', 'Thế cờ'], ['dau-may', 'Đấu máy'], ['ban-be', 'Bạn bè'], ['phan-tich', 'Phân tích'], ['ho-so', 'Hồ sơ']]
const POKER_NAV: [string, string][] = [['ban-be', 'Bạn bè'], ['nhat-ky', 'Nhật ký'], ['huong-dan', 'Hướng dẫn'], ['ho-so', 'Hồ sơ']]
const HORSE_NAV: [string, string][] = [['dau-may', 'Chơi luôn'], ['ban-be', 'Bạn bè'], ['huong-dan', 'Hướng dẫn'], ['ho-so', 'Hồ sơ']]
const BINH_NAV: [string, string][] = [['dau-may', 'Đấu máy'], ['ban-be', 'Bạn bè'], ['huong-dan', 'Hướng dẫn'], ['ho-so', 'Hồ sơ']]
const LAND_NAV: [string, string][] = [['ban-be', 'Bạn bè'], ['huong-dan', 'Hướng dẫn'], ['ho-so', 'Hồ sơ']]
const navOf = (game: Game) => (game.id === 'poker' ? POKER_NAV : game.id === 'land' || game.id === 'wolf' ? LAND_NAV : game.id === 'horses' ? HORSE_NAV : game.id === 'binh' || game.id === 'ships' || game.id === 'uno' || game.id === 'crab' ? BINH_NAV : NAV)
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

/** The room of another game under an address of a game with pages of its own: that page finds the right game itself. */
function Elsewhere({ to }: { to: string }) {
  useEffect(() => replaceWith(to), [to])
  return null
}

export function App() {
  const { raw, parts: all, query } = useRoute()
  const { sport: id, parts } = splitSport(all)
  const sport = GAMES.find((g) => g.id === id)!, nav = navOf(sport)
  const [a, b, c] = parts
  const section = SECTION[a ?? ''] ?? a
  const prepared = usePrepared(id === 'xiangqi' && (section === 'dau-may' || section === 'phan-tich' || a === 'bai-hoc' || (section === 'the-co' && b === 'van-cua-ban')))
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${section === 'hoc-choi' ? 'Học chơi' : nav.find(([n]) => n === section)?.[1] ?? (id === 'poker' ? 'Chơi với bạn bè' : id === 'horses' ? 'Gieo xúc xắc, đá ngựa' : id === 'binh' ? 'Xếp bài, ăn chi' : id === 'ships' ? 'Giấu tàu, đoán ô' : id === 'land' ? 'Dựng làng, đổi tài nguyên' : id === 'uno' ? 'Hợp màu, hợp số, hết bài trước' : id === 'crab' ? 'Đặt sáu hình, mở bát ba xúc xắc' : id === 'wolf' ? 'Đêm cắn người, ngày treo sói' : 'Chơi cờ mỗi ngày')} | ${sport.name} | Ô Cờ`
  }, [raw, section, sport])
  useEffect(() => {
    document.documentElement.dataset.sport = sport.id
    if (store.get().sport !== sport.id) store.update(() => ({ sport: sport.id }))
  }, [sport])
  const choose = (s: Game) => {
    store.update(() => ({ sport: s.id }))
    // Stay on the same kind of page, except where the address belongs to one game.
    const exists = navOf(s).some(([n]) => n === section)
    const keep = !a || !exists ? '/' : a === 'bai-hoc' ? '/the-co' : a === 'phong' ? '/ban-be' : a === 'phan-tich' ? '/phan-tich' : !isSport(s) ? `/${section}` : `/${parts.join('/')}`
    window.location.hash = s.path && keep === '/' ? s.path : s.path + keep
  }

  let page = sport.id === 'poker' ? <PokerHome /> : sport.id === 'horses' ? <HorseHome /> : sport.id === 'binh' ? <BinhHome /> : sport.id === 'ships' ? <ShipHome /> : sport.id === 'land' ? <LandHome /> : sport.id === 'uno' ? <UnoHome /> : sport.id === 'crab' ? <CrabHome /> : sport.id === 'wolf' ? <WolfHome /> : <Home />
  const room = b?.toLowerCase() ?? ''
  // Links from before there was only one for everybody.
  if (a === 'phong' && c === 'xem') page = <Elsewhere to={`${sport.path}/phong/${b}`} />
  else if (a === 'phong' && isPokerId(room)) page = <PokerRoomPage id={room} />
  else if (a === 'phong' && isBinhId(room)) page = <BinhRoomPage id={room} />
  else if (a === 'phong' && isShipId(room)) page = <ShipRoomPage id={room} />
  else if (a === 'phong' && isLandId(room)) page = <LandRoomPage id={room} />
  else if (a === 'phong' && isUnoId(room)) page = <UnoRoomPage id={room} />
  else if (a === 'phong' && isCrabId(room)) page = <CrabRoomPage id={room} />
  else if (a === 'phong' && isWolfId(room)) page = <WolfRoomPage id={room} />
  else if (a === 'phong' && isHorseId(room)) page = <HorseRoomPage id={room} />
  else if (a === 'phong' && b && !isSport(sport)) page = <Elsewhere to={`/phong/${parts.slice(1).join('/')}`} />
  else if (sport.id === 'horses') {
    if (a === 'dau-may') page = <HorsePlay />
    else if (a === 'ban-be') page = <HorseFriends />
    else if (a === 'huong-dan') page = <HorseGuide />
    else if (a === 'ho-so') page = <HorseProfile />
  } else if (sport.id === 'land') {
    if (a === 'ban-be') page = <LandFriends />
    else if (a === 'huong-dan') page = <LandGuide />
    else if (a === 'ho-so') page = <LandProfile />
  } else if (sport.id === 'uno') {
    if (a === 'dau-may') page = <UnoSolo />
    else if (a === 'ban-be') page = <UnoFriends />
    else if (a === 'huong-dan') page = <UnoGuide />
    else if (a === 'ho-so') page = <UnoProfile />
  } else if (sport.id === 'crab') {
    if (a === 'dau-may') page = <CrabSolo />
    else if (a === 'ban-be') page = <CrabFriends />
    else if (a === 'huong-dan') page = <CrabGuide />
    else if (a === 'ho-so') page = <CrabProfile />
  } else if (sport.id === 'wolf') {
    if (a === 'ban-be') page = <WolfFriends />
    else if (a === 'huong-dan') page = <WolfGuide />
    else if (a === 'ho-so') page = <WolfProfile />
  } else if (sport.id === 'ships') {
    if (a === 'dau-may') page = <ShipPlay />
    else if (a === 'ban-be') page = <ShipFriends />
    else if (a === 'huong-dan') page = <ShipGuide />
    else if (a === 'ho-so') page = <ShipProfile />
  } else if (sport.id === 'binh') {
    if (a === 'dau-may') page = <BinhPlay />
    else if (a === 'ban-be') page = <BinhFriends />
    else if (a === 'huong-dan') page = <BinhGuide />
    else if (a === 'ho-so') page = <BinhProfile />
  } else if (sport.id === 'poker') {
    if (a === 'ban-be') page = <PokerFriends />
    else if (a === 'nhat-ky') page = <PokerJournal />
    else if (a === 'huong-dan') page = <PokerGuide />
    else if (a === 'ho-so') page = <PokerProfile />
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
  else if (a === 'phong' && b) page = isFourId(room) ? <FourRoomPage id={room} /> : <Room id={room} />
  else if (a === 'ho-so') page = sport.id === 'walls' && b === '4' && c ? <FourReplay id={c} /> : <Profile />

  return (
    <SportProvider value={sport}>
      <header className="top">
        <a className="logo" href={`#${sport.path || '/'}`}><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="34" height="34" />Ô Cờ</a>
        <nav aria-label="Chính">
          {nav.map(([n, label]) => <a key={n} href={`#${sport.path}/${n}`} aria-current={section === n ? 'page' : undefined}><Icon id={n} /><span>{label}</span></a>)}
        </nav>
        <div id="voice-spot" />
        <SportMenu onChoose={choose} />
      </header>
      <main><ErrorBoundary key={sport.id + raw}>{prepared ? page : <p className="preparing">Đang bày bàn cờ…</p>}</ErrorBoundary></main>
    </SportProvider>
  )
}
