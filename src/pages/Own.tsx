import { useCallback, useEffect, useRef, useState } from 'react'
import { EmptyBoard } from '../components/bits'
import { Buddy } from '../components/Buddy'
import { PuzzleStatus, usePuzzle } from '../components/PuzzlePlayer'
import { analyseGame } from '../lib/analysis'
import { isAbort } from '../lib/engine'
import { type OwnPuzzle, harvest, rivalOf, worthScanning } from '../lib/own'
import { useNav, useSave, useSport } from '../lib/sport'

/** Enough waiting for one sitting; the rest of the games is searched when these run low. */
const PLENTY = 12

/** Searches one's games for missed moves, the newest first, while this page is open. */
function useScan() {
  const sport = useSport()
  const { store, rules, study } = sport
  const [progress, setProgress] = useState(0)
  const [failed, setFailed] = useState(false)
  /** The game that failed last. */
  const stuck = useRef('')
  const next = useSave((s) => (s.own.length < PLENTY ? s.games.find((g) => worthScanning(g) && !s.scanned.includes(g.id)) : undefined))
  const id = sport.engineReady && !failed ? next?.id : undefined
  useEffect(() => {
    const g = store.get().games.find((x) => x.id === id)
    if (!g) return
    const ctl = new AbortController()
    setProgress(0)
    void (async () => {
      const report = await analyseGame(g.moves, sport.engine(), { book: await study.book(), rules, signal: ctl.signal, onProgress: (f) => setProgress(f * 0.9) })
      const list = await harvest(g, report, sport.engine(), rules, ctl.signal), { w, b } = report.accuracy
      if (w !== null && b !== null) store.update((s) => ({ games: s.games.map((x) => (x.id === g.id ? { ...x, accuracy: { w, b } } : x)) }))
      store.addOwn(g.id, list)
    })().catch((e) => {
      if (isAbort(e)) return
      // One damaged game must not keep the others waiting: after a second try it is left out.
      if (stuck.current === g.id && navigator.onLine) store.addOwn(g.id, [])
      stuck.current = g.id; setFailed(true)
    })
    return () => ctl.abort()
  }, [id])
  return { game: id ? next! : null, progress, failed: failed || (!sport.engineReady && !!next), retry: () => setFailed(false) }
}

export function OwnTrain() {
  const { store, sides, engineReady: ready } = useSport()
  const { href } = useNav()
  const waiting = useSave((s) => s.own)
  const games = useSave((s) => s.games)
  const scan = useScan()
  const [puzzle, setPuzzle] = useState<OwnPuzzle | null>(() => store.get().own[0] ?? null)
  // The first one found opens by itself.
  useEffect(() => { if (!puzzle && waiting[0]) setPuzzle({ ...waiting[0] }) }, [waiting, puzzle])
  const { board, view } = usePuzzle(puzzle, useCallback((p, { solved }) => {
    store.recordPuzzle({ id: p.id, rating: 0, solved, rated: false })
    store.settleOwn(p.id, solved)
  }, [store]))
  const done = view?.status === 'solved' || view?.status === 'shown'
  const from = puzzle && games.find((g) => g.id === puzzle.game)
  const about = from ? `Ván với ${rivalOf(from) || 'bạn bè'}, ${new Date(from.at).toLocaleDateString('vi-VN')}.` : 'Từ một ván cũ của bạn.'
  const status = scan.game
    ? <div className="scan" role="status"><p className="quiet">Đang soát ván với {rivalOf(scan.game) || 'bạn bè'}, {new Date(scan.game.at).toLocaleDateString('vi-VN')}</p><div className="progress"><div style={{ width: `${scan.progress * 100}%` }} /><span>{Math.round(scan.progress * 100)}%</span></div></div>
    : scan.failed ? <div className="notice bad"><p>Chưa soát được ván mới vì máy phân tích không chạy.</p><button className="btn" onClick={scan.retry}>Thử lại</button></div> : null

  if (!puzzle && !scan.game && scan.failed) {
    return (
      <div className="page narrow">
        <Buddy size={120} mood="oops" />
        <h1>Chưa soát được ván của bạn</h1>
        <p>{ready ? 'Máy phân tích không chạy được lúc này. Kiểm tra mạng rồi thử lại.' : 'Trình duyệt này không chạy được máy phân tích. Thử mở app bằng trình duyệt khác.'}</p>
        <div className="row">{ready && <button className="btn primary" onClick={scan.retry}>Thử lại</button>}<a className="btn" href={href('/the-co')}>Về Thế cờ</a></div>
      </div>
    )
  }
  if (!puzzle && !scan.game) {
    const any = games.some(worthScanning)
    return (
      <div className="page narrow">
        <Buddy size={120} mood={any ? 'joy' : 'rest'} />
        <h1>{any ? 'Không còn nước nào cần xem lại' : 'Chưa có ván nào để soát'}</h1>
        <p>{any ? 'Các ván gần đây của bạn không còn chỗ hỏng rõ ràng. Chơi thêm rồi quay lại nhé.' : 'Chơi vài ván với máy hoặc bạn bè. App sẽ tìm những chỗ bạn bỏ lỡ nước hay và đưa thành bài tập ở đây.'}</p>
        {status}
        <a className="btn primary" href={href('/dau-may')}>Đấu với máy</a>
      </div>
    )
  }
  return (
    <div className="play">
      <div className="play-board">{board ?? <EmptyBoard>Đang tìm trong các ván của bạn…</EmptyBoard>}</div>
      <aside className="play-side">
        <div className="side-head"><h1>Ván của bạn</h1><p>{puzzle ? about : 'Bài đầu tiên sẽ hiện ra khi soát xong một ván.'}</p></div>
        {view && puzzle && <PuzzleStatus view={view} puzzle={puzzle} task={`Ở đây bạn đã bỏ lỡ một nước hay hơn. ${sides[view.side]} nên đi gì?`} after={`Trong ván bạn đã đi ${puzzle.played}.`} />}
        {view && puzzle && (
          <div className="row">
            {!done && <button className="btn" onClick={view.hint}>Gợi ý</button>}
            {!done && <button className="btn" onClick={view.show}>Xem lời giải</button>}
            {done && <button className="btn primary" autoFocus onClick={() => setPuzzle(waiting[0] ? { ...waiting[0] } : null)}>{waiting.length ? 'Bài tiếp theo' : 'Xong'}</button>}
            {done && from && <a className="btn" href={href(`/phan-tich/${encodeURIComponent(from.id)}`)}>Xem lại cả ván</a>}
          </div>
        )}
        {waiting.length > 0 && <p className="quiet">Còn {waiting.length} nước cần xem lại. Giải đúng thì bài được cất đi.</p>}
        {status}
      </aside>
    </div>
  )
}
