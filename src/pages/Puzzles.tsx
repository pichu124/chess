import { useCallback, useEffect, useRef, useState } from 'react'
import { PuzzleStatus, usePuzzle } from '../components/PuzzlePlayer'
import { ThemeTile } from '../components/Tile'
import { formatClock } from '../lib/clock'
import { type Puzzle, dailyPuzzle, nextPuzzle } from '../lib/puzzles'
import { go } from '../lib/route'
import { play } from '../lib/sound'
import { dayKey, store, useStore } from '../lib/store'
import { THEMES, themeName } from '../lib/text'

const GROUPS = [['tactic', 'Đòn phối hợp'], ['mate', 'Chiếu hết'], ['ending', 'Tàn cuộc']] as const

export function PuzzleHub() {
  const s = useStore((x) => x)
  return (
    <div className="page">
      <header className="lead">
        <h1>Thế cờ</h1>
        <p>Điểm của bạn là <strong>{s.puzzleRating}</strong>. Bài kế tiếp sẽ khó lên hay dễ đi theo điểm này.</p>
        <div className="row">
          <a className="btn primary" href="#/the-co/luyen">Giải bài tiếp theo</a>
          <a className="btn" href="#/the-co/moi-ngay">Bài hôm nay</a>
          {s.mistakes.length > 0 && <a className="btn" href="#/the-co/on-tap">Ôn {s.mistakes.length} bài đã sai</a>}
        </div>
      </header>
      <section>
        <h2>Tính giờ</h2>
        <p>Giải được càng nhiều càng tốt. Sai 3 lần là dừng.</p>
        <div className="row">
          <a className="btn" href="#/tinh-gio/3">3 phút{s.rush.three > 0 && `, kỷ lục ${s.rush.three}`}</a>
          <a className="btn" href="#/tinh-gio/5">5 phút{s.rush.five > 0 && `, kỷ lục ${s.rush.five}`}</a>
        </div>
      </section>
      {GROUPS.map(([id, title]) => (
        <section key={id}>
          <h2>{title}</h2>
          <ul className="themes">
            {THEMES.filter((t) => t.group === id).map((t) => (
              <li key={t.id}><a href={`#/the-co/luyen?chu-de=${t.id}`}><ThemeTile id={t.id} /><span><strong>{t.name}</strong><small>{t.tip}</small></span></a></li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

type Mode = 'train' | 'daily' | 'review'

/** Loads and scores puzzles for one mode; shared by the training page and Home. */
export function usePuzzleFlow(mode: Mode, theme?: string) {
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [error, setError] = useState('')
  const [delta, setDelta] = useState<number | null>(null)
  const [empty, setEmpty] = useState(false)
  const turn = useRef(0)

  const load = useCallback(async () => {
    const mine = ++turn.current
    setError(''); setDelta(null)
    try {
      const s = store.get()
      let next: Puzzle | undefined
      if (mode === 'review') {
        // Oldest mistake first; the one just missed goes to the back of the line.
        next = s.mistakes.at(-1)
        setEmpty(!next)
      } else next = mode === 'daily' ? await dailyPuzzle(dayKey(new Date())) : await nextPuzzle(s.puzzleRating, s.seen, theme)
      if (mine === turn.current) setPuzzle(next ? { ...next } : null)
    } catch {
      if (mine === turn.current) setError('Không tải được thế cờ. Kiểm tra mạng rồi thử lại.')
    }
  }, [mode, theme])
  useEffect(() => { void load(); return () => { turn.current++ } }, [load])

  const flow = usePuzzle(puzzle, (p, { solved }) => {
    const before = store.get().puzzleRating
    const day = dayKey(new Date())
    const already = mode === 'daily' && !!store.get().daily[day]
    store.recordPuzzle({ id: p.id, rating: p.rating, solved, rated: !theme && mode === 'train' })
    if (mode === 'daily' && !already) store.update((s) => ({ daily: { ...s.daily, [day]: solved ? 'solved' : 'failed' } }))
    if (!solved) store.addMistake(p)
    else if (mode === 'review') store.clearMistake(p.id)
    setDelta(store.get().puzzleRating - before)
  })
  return { ...flow, puzzle, error, delta, load, empty }
}

export function PuzzleTrain({ mode, theme }: { mode: Mode; theme?: string }) {
  const rating = useStore((s) => s.puzzleRating)
  const left = useStore((s) => s.mistakes.length)
  const { board, view, puzzle, error, delta, load, empty } = usePuzzleFlow(mode, theme)
  const title = mode === 'daily' ? 'Bài hôm nay' : mode === 'review' ? 'Ôn bài đã sai' : theme ? (themeName(theme) ?? 'Theo chủ đề') : 'Luyện thế cờ'
  const done = view?.status === 'solved' || view?.status === 'shown'

  if (mode === 'review' && empty) {
    return (
      <div className="page narrow">
        <h1>Hết bài cần ôn</h1>
        <p>Bài nào bạn giải sai sẽ nằm ở đây cho tới khi giải đúng.</p>
        <a className="btn primary" href="#/the-co/luyen">Giải bài mới</a>
      </div>
    )
  }
  return (
    <div className="play">
      <div className="play-board">{board ?? <div className="board empty">{!error && <span>Đang tải thế cờ…</span>}</div>}</div>
      <aside className="play-side">
        <div className="side-head">
          <h1>{title}</h1>
          <p>{mode === 'review' ? `Còn ${left} bài` : theme ? 'Luyện theo chủ đề không tính điểm.' : mode === 'daily' ? new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' }) : `Điểm thế cờ: ${rating}`}</p>
        </div>
        {error && <div className="notice bad"><p>{error}</p><button className="btn" onClick={() => void load()}>Thử lại</button></div>}
        {view && puzzle && <PuzzleStatus view={view} puzzle={puzzle} delta={delta} />}
        {view && puzzle && (
          <div className="row">
            {!done && <button className="btn" onClick={view.hint}>Gợi ý</button>}
            {!done && <button className="btn" onClick={view.show}>Xem lời giải</button>}
            {done && mode !== 'daily' && <button className="btn primary" autoFocus onClick={() => void load()}>Bài tiếp theo</button>}
            {done && mode === 'daily' && <a className="btn primary" href="#/the-co/luyen">Giải thêm bài khác</a>}
            {done && <a className="btn" href={`#/phan-tich?fen=${encodeURIComponent(puzzle.fen)}&nuoc=${puzzle.moves.join('_')}`}>Phân tích thế này</a>}
          </div>
        )}
        {view && !view.settled && mode === 'train' && !theme && <p className="quiet">Dùng gợi ý hoặc xem lời giải thì bài tính là chưa giải được.</p>}
      </aside>
    </div>
  )
}

const START = 600
export function Rush({ minutes }: { minutes: 3 | 5 }) {
  const field = minutes === 3 ? 'three' : 'five'
  const best = useStore((s) => s.rush[field])
  const [run, setRun] = useState<{ ends: number; before: number } | null>(null)
  const [now, setNow] = useState(Date.now())
  const [log, setLog] = useState<{ id: string; ok: boolean; rating: number }[]>([])
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)
  const [loading, setLoading] = useState(false)
  const used = useRef<string[]>([])
  const level = useRef(START)
  const alive = useRef(false)

  const solved = log.filter((l) => l.ok).length
  const strikes = log.length - solved
  const left = run ? run.ends - now : minutes * 60_000

  /** Keeps trying while the run is alive: a network drop must not throw the run away. */
  const next = async () => {
    while (alive.current) {
      try {
        const p = await nextPuzzle(level.current, used.current)
        if (!alive.current) return
        used.current.push(p.id)
        setError(''); setPuzzle(p)
        return
      } catch {
        if (!alive.current) return
        setError('Không tải được thế cờ. Đang thử lại…')
        await new Promise((r) => setTimeout(r, 1500))
      }
    }
  }
  const start = async () => {
    alive.current = true
    used.current = store.get().seen.slice(0, 500)
    level.current = START
    setLog([]); setOver(false); setError(''); setPuzzle(null); setLoading(true)
    const before = store.get().rush[field]
    await next()
    setLoading(false)
    // The clock starts once the first puzzle is on the board, not while it downloads.
    if (alive.current) { setNow(Date.now()); setRun({ ends: Date.now() + minutes * 60_000, before }) }
  }
  useEffect(() => () => { alive.current = false }, [])

  const ended = !!run && !over && (left <= 0 || strikes >= 3)
  useEffect(() => {
    if (!run || over) return
    const t = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(t)
  }, [run, over])
  useEffect(() => {
    if (!ended) return
    alive.current = false
    setOver(true); play('end')
    store.update((s) => ({ rush: { ...s.rush, [field]: Math.max(s.rush[field], solved) } }))
  }, [ended, field, solved])

  const { board, view } = usePuzzle(puzzle, (p, { solved: ok }) => {
    if (!alive.current) return
    store.recordPuzzle({ id: p.id, rating: p.rating, solved: ok, rated: false })
    if (!ok) store.addMistake(p)
    setLog((l) => [...l, { id: p.id, ok, rating: p.rating }])
    level.current += ok ? 50 : 0
    setTimeout(() => { if (alive.current) void next() }, ok ? 250 : 700)
  }, { stopOnWrong: true, paused: over })

  return (
    <div className="play">
      <div className="play-board">{board ?? <div className="board empty"><span>{run || alive.current ? 'Đang tải thế cờ…' : 'Bàn cờ sẽ hiện khi bạn bắt đầu.'}</span></div>}</div>
      <aside className="play-side">
        <div className="side-head"><h1>{minutes} phút</h1><p>{best ? `Kỷ lục: ${best} bài` : 'Chưa có kỷ lục'}</p></div>
        {run && !over && (
          <div className="rush">
            <div className={`clock on${left < 20_000 ? ' low' : ''}`} role="timer">{formatClock(Math.max(0, left))}</div>
            <p><strong>{solved}</strong> bài đúng</p>
            <p>{view && `${view.side === 'w' ? 'Trắng' : 'Đen'} đi`}</p>
          </div>
        )}
        {over && (
          <div className="status solved">
            <h2>{solved} bài đúng</h2>
            <p>{run && solved > run.before ? 'Kỷ lục mới.' : strikes >= 3 ? 'Dừng vì sai 3 lần.' : 'Hết giờ.'}{strikes > 0 && ' Các bài sai đã vào phần ôn tập.'}</p>
          </div>
        )}
        {log.length > 0 && <ul className="marks" aria-label="Kết quả từng bài">{log.map((l) => <li key={l.id} className={l.ok ? 'ok' : 'no'}>{l.ok ? '✓' : '✕'} {l.rating}</li>)}</ul>}
        {error && <div className="notice bad"><p>{error}</p></div>}
        {!loading && (!run || over) && (
          <div className="row">
            <button className="btn primary" onClick={() => { setRun(null); void start() }}>{over ? 'Chơi lại' : 'Bắt đầu'}</button>
            {over && strikes > 0 && <button className="btn" onClick={() => go('/the-co/on-tap')}>Ôn bài sai</button>}
          </div>
        )}
        {!run && <p className="quiet">Bài đầu rất dễ rồi khó dần. Sai 3 lần là dừng. Không ảnh hưởng điểm thế cờ.</p>}
      </aside>
    </div>
  )
}
