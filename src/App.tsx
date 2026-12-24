import { useEffect, useState } from 'react'
import { Icon } from './components/Buddy'
import { ErrorBoundary } from './components/ErrorBoundary'
import { PieceFace } from './components/XiangqiBoard'
import { prepareIsolation } from './lib/fairy'
import { XQ_PATH, splitSport, useRoute } from './lib/route'
import { type Sport, SPORTS, SportProvider } from './lib/sport'
import { store } from './lib/store'
import { AnalysisPage } from './pages/Analysis'
import { Home } from './pages/Home'
import { Friends, Room } from './pages/Online'
import { PlayBot } from './pages/Play'
import { Profile } from './pages/Profile'
import { PuzzleHub, PuzzleTrain, Rush } from './pages/Puzzles'

const NAV = [['the-co', 'Thế cờ'], ['dau-may', 'Đấu máy'], ['ban-be', 'Bạn bè'], ['phan-tich', 'Phân tích'], ['ho-so', 'Hồ sơ']] as const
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
if (typeof window !== 'undefined' && !window.location.hash && store.get().sport === 'xiangqi') window.history.replaceState(null, '', `#${XQ_PATH}`)

export function App() {
  const { raw, parts: all, query } = useRoute()
  const { sport: id, parts } = splitSport(all)
  const sport = SPORTS[id]
  const [a, b] = parts
  const section = SECTION[a ?? ''] ?? a
  const prepared = usePrepared(id === 'xiangqi' && (section === 'dau-may' || section === 'phan-tich'))
  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = `${NAV.find(([n]) => n === section)?.[1] ?? 'Giải cờ mỗi ngày'} | ${sport.name} | Ô Cờ`
  }, [raw, section, sport])
  useEffect(() => {
    document.documentElement.dataset.sport = sport.id
    if (store.get().sport !== sport.id) store.update(() => ({ sport: sport.id }))
  }, [sport])
  const choose = (s: Sport) => {
    store.update(() => ({ sport: s.id }))
    // Stay on the same kind of page, except where the address belongs to one game.
    const keep = a && !['phong', 'phan-tich'].includes(a) ? `/${parts.join('/')}` : a === 'phong' ? '/ban-be' : a ? `/${a}` : '/'
    window.location.hash = s.path + (s.id === 'xiangqi' && keep === '/' ? '' : keep)
  }

  let page = <Home />
  if (a === 'the-co') {
    if (b === 'luyen') page = <PuzzleTrain mode="train" theme={query.get('chu-de') ?? undefined} />
    else if (b === 'moi-ngay') page = <PuzzleTrain mode="daily" />
    else if (b === 'on-tap') page = <PuzzleTrain mode="review" />
    else page = <PuzzleHub />
  } else if (a === 'tinh-gio') page = <Rush minutes={b === '5' ? 5 : 3} />
  else if (a === 'dau-may') page = <PlayBot />
  else if (a === 'phan-tich') page = <AnalysisPage id={b} query={query} />
  else if (a === 'ban-be') page = <Friends />
  else if (a === 'phong' && b) page = <Room id={b.toLowerCase()} />
  else if (a === 'ho-so') page = <Profile />

  return (
    <SportProvider value={sport}>
      <header className="top">
        <a className="logo" href={`#${sport.path || '/'}`}><img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" width="34" height="34" />Ô Cờ</a>
        <nav aria-label="Chính">
          {NAV.map(([n, label]) => <a key={n} href={`#${sport.path}/${n}`} aria-current={section === n ? 'page' : undefined}><Icon id={n} /><span>{label}</span></a>)}
        </nav>
        <div className="sports" role="group" aria-label="Chọn môn cờ">
          <button aria-pressed={sport.id === 'chess'} onClick={() => choose(SPORTS.chess)}><span className="sport-icon cg-wrap"><piece className="knight white" /></span>Cờ vua</button>
          <button aria-pressed={sport.id === 'xiangqi'} onClick={() => choose(SPORTS.xiangqi)}><span className="sport-icon red"><PieceFace type="k" color="w" viet={false} /></span>Cờ tướng</button>
        </div>
      </header>
      <main><ErrorBoundary key={sport.id + raw}>{prepared ? page : <p className="preparing">Đang bày bàn cờ…</p>}</ErrorBoundary></main>
    </SportProvider>
  )
}
