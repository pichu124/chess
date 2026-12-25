import { EmptyBoard } from '../components/bits'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Buddy, Icon } from '../components/Buddy'
import { PuzzleStatus, usePuzzle } from '../components/PuzzlePlayer'
import { ThemeTile } from '../components/Tile'
import { formatClock } from '../lib/clock'
import { COURSES } from '../lib/courses'
import type { Puzzle } from '../lib/puzzles'
import { hurry } from '../lib/pace'
import { play } from '../lib/sound'
import { useNav, useSave, useSport, useStudy } from '../lib/sport'
import { dayKey } from '../lib/store'

export function PuzzleHub() {
  const s = useSave((x) => x)
  const { lesson, id: sport } = useSport()
  const courses = COURSES[sport]
  const { themes, groups } = useStudy()
  const { href } = useNav()
  return (
    <div className="page">
      <header className="banner">
        <Buddy size={132} mood="happy" rank={2} />
        <div>
          <h1>Luyện thế cờ</h1>
          <p>Điểm của bạn là <strong>{s.puzzleRating}</strong>. Giải đúng thì bài sau khó hơn, sai thì dễ lại.</p>
          <a className="btn primary big" href={href('/the-co/luyen')}>Giải bài tiếp theo</a>
        </div>
      </header>
      <ul className="modes">
        <li><a href={href('/the-co/moi-ngay')}><Icon id="star" /><span><strong>Bài hôm nay</strong><small>Mỗi ngày một bài chung cho mọi người</small></span></a></li>
        <li><a href={href('/tinh-gio/3')}><Icon id="clock" /><span><strong>Tính giờ 3 phút</strong><small>{s.rush.three > 0 ? `Kỷ lục ${s.rush.three} bài` : 'Sai 3 lần là dừng'}</small></span></a></li>
        <li><a href={href('/tinh-gio/5')}><Icon id="clock" /><span><strong>Tính giờ 5 phút</strong><small>{s.rush.five > 0 ? `Kỷ lục ${s.rush.five} bài` : 'Sai 3 lần là dừng'}</small></span></a></li>
        <li><a href={href('/the-co/on-tap')}><Icon id="repeat" /><span><strong>Ôn bài đã sai</strong><small>{s.mistakes.length ? `Còn ${s.mistakes.length} bài` : 'Chưa có bài nào'}</small></span></a></li>
        {courses && <li><a href={href('/bai-hoc')}><Icon id="hoc-choi" /><span><strong>Bài học</strong><small>{s.learned.length ? `Đã xong ${s.learned.length}/${courses.length} bài` : 'Khai cuộc và cờ tàn'}</small></span></a></li>}
        <li><a href={href('/the-co/van-cua-ban')}><Icon id="phan-tich" /><span><strong>Ván của bạn</strong><small>{s.own.length ? `${s.own.length} nước cần xem lại` : 'Tìm lại những nước đã bỏ lỡ'}</small></span></a></li>
      </ul>
      {groups.map(([id, title]) => (
        <section key={id}>
          <h2>{title}</h2>
          <ul className="themes">
            {themes.filter((t) => t.group === id).map((t) => (
              <li key={t.id}><a href={href(`/the-co/luyen?chu-de=${t.id}`)}><ThemeTile id={t.id} /><span><strong>{t.name}</strong><small>{t.tip}</small></span></a></li>
            ))}
          </ul>
        </section>
      ))}
      {lesson && <p className="quiet">Quên luật? <a href={href(lesson)}>Xem lại bài học chơi</a>.</p>}
    </div>
  )
}

type Mode = 'train' | 'daily' | 'review'

/** Loads and scores puzzles for one mode; shared by the training page and Home. */
export function usePuzzleFlow(mode: Mode, theme?: string) {
  const { store } = useSport()
  const { library } = useStudy()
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
      } else next = mode === 'daily' ? await library.daily(dayKey(new Date())) : await library.next(s.puzzleRating, s.seen, theme)
      if (mine === turn.current) setPuzzle(next ? { ...next } : null)
    } catch {
      if (mine === turn.current) setError('Không tải được thế cờ. Kiểm tra mạng rồi thử lại.')
    }
  }, [mode, theme, store, library])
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
  const rating = useSave((s) => s.puzzleRating)
  const left = useSave((s) => s.mistakes.length)
  const { themes } = useStudy()
  const { href } = useNav()
  const { board, view, puzzle, error, delta, load, empty } = usePuzzleFlow(mode, theme)
  const title = mode === 'daily' ? 'Bài hôm nay' : mode === 'review' ? 'Ôn bài đã sai' : theme ? (themes.find((t) => t.id === theme)?.name ?? 'Theo chủ đề') : 'Luyện thế cờ'
  const done = view?.status === 'solved' || view?.status === 'shown'

  if (mode === 'review' && empty) {
    return (
      <div className="page narrow">
        <Buddy size={120} mood="rest" />
        <h1>Hết bài cần ôn</h1>
        <p>Bài nào bạn giải sai sẽ nằm ở đây cho tới khi giải đúng.</p>
        <a className="btn primary" href={href('/the-co/luyen')}>Giải bài mới</a>
      </div>
    )
  }
  return (
    <div className="play">
      <div className="play-board">{board ?? <EmptyBoard>{!error && 'Đang tải thế cờ…'}</EmptyBoard>}</div>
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
            {done && mode === 'daily' && <a className="btn primary" href={href('/the-co/luyen')}>Giải thêm bài khác</a>}
            {done && <a className="btn" href={href(`/phan-tich?fen=${encodeURIComponent(puzzle.fen)}&nuoc=${puzzle.moves.join('_')}`)}>Phân tích thế này</a>}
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
  const { store, sides } = useSport()
  const { library } = useStudy()
  const { go } = useNav()
  const best = useSave((s) => s.rush[field])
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
        const p = await library.next(level.current, used.current)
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
    level.current = START
    setLog([]); setOver(false); setError(''); setPuzzle(null); setLoading(true)
    const before = store.get().rush[field]
    // Skip what came up lately, but never so much that a small collection has no easy puzzles left to start with.
    used.current = store.get().seen.slice(0, Math.min(500, Math.ceil((await library.total().catch(() => 5000)) / 10)))
    await next()
    setLoading(false)
    // The clock starts once the first puzzle is on the board, not while it downloads.
    if (alive.current) { setNow(Date.now()); setRun({ ends: Date.now() + minutes * 60_000, before }) }
  }
  useEffect(() => { hurry.on = true; return () => { hurry.on = false; alive.current = false } }, [])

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
      <div className="play-board">{board ?? <EmptyBoard>{run || alive.current ? 'Đang tải thế cờ…' : 'Bàn cờ sẽ hiện khi bạn bắt đầu.'}</EmptyBoard>}</div>
      <aside className="play-side">
        <div className="side-head"><h1>{minutes} phút</h1><p>{best ? `Kỷ lục: ${best} bài` : 'Chưa có kỷ lục'}</p></div>
        {run && !over && (
          <div className="rush">
            <div className={`clock on${left < 20_000 ? ' low' : ''}`} role="timer">{formatClock(Math.max(0, left))}</div>
            <p><strong>{solved}</strong> bài đúng</p>
            <p>{view && `${sides[view.side]} đi`}</p>
          </div>
        )}
        {over && (
          <div className="status solved">
            <Buddy size={76} mood={solved ? 'joy' : 'happy'} />
            <div>
            <h2>{solved} bài đúng</h2>
            <p>{run && solved > run.before ? 'Kỷ lục mới.' : strikes >= 3 ? 'Dừng vì sai 3 lần.' : 'Hết giờ.'}{strikes > 0 && ' Các bài sai đã vào phần ôn tập.'}</p>
            </div>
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
