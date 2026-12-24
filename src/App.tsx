import { useEffect, useState } from 'react'
import { Icon } from './components/Buddy'
import { SportMenu } from './components/SportMenu'
import { ErrorBoundary } from './components/ErrorBoundary'
import { prepareIsolation } from './lib/fairy'
import { splitSport, useRoute } from './lib/route'
import { type Sport, SPORTS, SportProvider } from './lib/sport'
import { store } from './lib/store'
import { AnalysisPage } from './pages/Analysis'
import { Home } from './pages/Home'
import { Learn } from './pages/Learn'
import { Friends, Room } from './pages/Online'
import { PlayBot } from './pages/Play'
import { Profile } from './pages/Profile'
import { PuzzleHub, PuzzleTrain, Rush } from './pages/Puzzles'

const BOT = ['dau-may', 'Đấu máy'], FRIENDS = ['ban-be', 'Bạn bè'], PROFILE = ['ho-so', 'Hồ sơ']
const STUDY_NAV = [['the-co', 'Thế cờ'], BOT, FRIENDS, ['phan-tich', 'Phân tích'], PROFILE] as [string, string][]
const LEARN_NAV = [['hoc-choi', 'Học chơi'], BOT, FRIENDS, PROFILE] as [string, string][]
const SECTION: Record<string, string> = { 'tinh-gio': 'the-co', phong: 'ban-be' }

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
const remembered = Object.values(SPORTS).find((s) => s.id === store.get().sport)
if (typeof window !== 'undefined' && !window.location.hash && remembered?.path) window.history.replaceState(null, '', `#${remembered.path}`)

export function App() {
  const { raw, parts: all, query } = useRoute()
  const { sport: id, parts } = splitSport(all)
  const sport = SPORTS[id]
  const [a, b] = parts
  const section = SECTION[a ?? ''] ?? a
  const nav = sport.study ? STUDY_NAV : LEARN_NAV
  const prepared = usePrepared(id === 'xiangqi' && (section === 'dau-may' || section === 'phan-tich'))
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${nav.find(([n]) => n === section)?.[1] ?? 'Chơi cờ mỗi ngày'} | ${sport.name} | Ô Cờ`
  }, [raw, section, sport])
  useEffect(() => {
    document.documentElement.dataset.sport = sport.id
    if (store.get().sport !== sport.id) store.update(() => ({ sport: sport.id }))
  }, [sport])
  const choose = (s: Sport) => {
    store.update(() => ({ sport: s.id }))
    // Stay on the same kind of page, except where the address belongs to one game.
    const exists = (s.study ? STUDY_NAV : LEARN_NAV).some(([n]) => n === section)
    const keep = !a || !exists ? '/' : a === 'phong' ? '/ban-be' : a === 'phan-tich' ? '/phan-tich' : `/${parts.join('/')}`
    window.location.hash = s.path && keep === '/' ? s.path : s.path + keep
  }

  let page = <Home />
  if (sport.study && a === 'the-co') {
    if (b === 'luyen') page = <PuzzleTrain mode="train" theme={query.get('chu-de') ?? undefined} />
    else if (b === 'moi-ngay') page = <PuzzleTrain mode="daily" />
    else if (b === 'on-tap') page = <PuzzleTrain mode="review" />
    else page = <PuzzleHub />
  } else if (sport.study && a === 'tinh-gio') page = <Rush minutes={b === '5' ? 5 : 3} />
  else if (a === 'dau-may') page = <PlayBot />
  else if (sport.study && a === 'phan-tich') page = <AnalysisPage id={b} query={query} />
  else if (!sport.study && a === 'hoc-choi') page = <Learn />
  else if (a === 'ban-be') page = <Friends />
  else if (a === 'phong' && b) page = <Room id={b.toLowerCase()} />
  else if (a === 'ho-so') page = <Profile />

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
