import { useEffect } from 'react'
import { ErrorBoundary } from './components/ErrorBoundary'
import { useRoute } from './lib/route'
import { AnalysisPage } from './pages/Analysis'
import { Home } from './pages/Home'
import { Friends, Room } from './pages/Online'
import { PlayBot } from './pages/Play'
import { Profile } from './pages/Profile'
import { PuzzleHub, PuzzleTrain, Rush } from './pages/Puzzles'

const NAV = [['the-co', 'Thế cờ'], ['dau-may', 'Đấu máy'], ['ban-be', 'Bạn bè'], ['phan-tich', 'Phân tích'], ['ho-so', 'Hồ sơ']] as const
const SECTION: Record<string, string> = { 'tinh-gio': 'the-co', phong: 'ban-be' }

export function App() {
  const { raw, parts, query } = useRoute()
  const [a, b] = parts
  const section = SECTION[a ?? ''] ?? a
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${NAV.find(([id]) => id === section)?.[1] ?? 'Giải cờ mỗi ngày'} | Ô Cờ`
  }, [raw, section])

  let page = <Home />
  if (a === 'the-co') {
    if (b === 'luyen') page = <PuzzleTrain key={raw} mode="train" theme={query.get('chu-de') ?? undefined} />
    else if (b === 'moi-ngay') page = <PuzzleTrain key={raw} mode="daily" />
    else if (b === 'on-tap') page = <PuzzleTrain key={raw} mode="review" />
    else page = <PuzzleHub />
  } else if (a === 'tinh-gio') page = <Rush key={raw} minutes={b === '5' ? 5 : 3} />
  else if (a === 'dau-may') page = <PlayBot />
  else if (a === 'phan-tich') page = <AnalysisPage key={raw} id={b} query={query} />
  else if (a === 'ban-be') page = <Friends />
  else if (a === 'phong' && b) page = <Room id={b.toLowerCase()} />
  else if (a === 'ho-so') page = <Profile />

  return (
    <>
      <header className="top">
        <a className="logo" href="#/"><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="30" height="30" />Ô Cờ</a>
        <nav aria-label="Chính">
          {NAV.map(([id, label]) => <a key={id} href={`#/${id}`} aria-current={section === id ? 'page' : undefined}>{label}</a>)}
        </nav>
      </header>
      <main><ErrorBoundary key={raw}>{page}</ErrorBoundary></main>
    </>
  )
}
