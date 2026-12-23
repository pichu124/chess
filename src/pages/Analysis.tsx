import { useEffect, useMemo, useState } from 'react'
import { Chess } from 'chess.js'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import { Board } from '../components/Board'
import { MoveList } from '../components/bits'
import { type GameReport, type Quality, analyseGame, winPercent } from '../lib/analysis'
import { type Line, getEngine, isAbort } from '../lib/engine'
import { type Color, START_FEN, isPlayableFen, replay, toPgn, toSan, uciOf } from '../lib/game'
import { loadBook } from '../lib/openings'
import { go } from '../lib/route'
import { store } from '../lib/store'
import { QUALITY, REASON, resultTitle } from '../lib/text'

interface Subject { id?: string; moves: string[]; fen?: string; white: string; black: string; me: Color | null; result?: string; date?: string; title: string }
const reports = new Map<string, GameReport>()
const SUMMARY: Quality[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder']

export function AnalysisPage({ id, query }: { id?: string; query: URLSearchParams }) {
  const [pasted, setPasted] = useState<Subject | null>(null)
  const fen = query.get('fen')
  const subject = useMemo((): Subject | null => {
    if (id) {
      const g = store.get().games.find((x) => x.id === id)
      return g ? { ...g, date: g.at, title: resultTitle(g.result, g.reason, g.me) + `, ${REASON[g.reason]}` } : null
    }
    if (!fen || !isPlayableFen(fen)) return null
    try {
      const moves = query.get('nuoc')?.split('_').filter(Boolean) ?? []
      replay(moves, fen)
      return { moves, fen, white: 'Trắng', black: 'Đen', me: fen.split(' ')[1] === 'w' ? 'b' : 'w', title: 'Phân tích thế cờ' }
    } catch { return null }
  }, [id, fen, query.get('nuoc')])
  const current = subject ?? pasted
  if (!current) return <Import missing={!!id || !!fen} onOpen={setPasted} />
  return <Analysis key={current.id ?? `${current.fen}${current.moves.join()}`} subject={current} onClose={() => { setPasted(null); go('/phan-tich') }} />
}

function Import({ missing, onOpen }: { missing: boolean; onOpen: (s: Subject) => void }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const open = () => {
    const raw = text.trim()
    const chess = new Chess()
    try {
      if (/^[1-8pnbrqkPNBRQK/]+ [wb] /.test(raw)) {
        if (!isPlayableFen(raw)) throw new Error('unplayable')
        chess.load(raw)
        return onOpen({ moves: [], fen: chess.fen(), white: 'Trắng', black: 'Đen', me: chess.turn(), title: 'Phân tích thế cờ' })
      }
      chess.loadPgn(raw)
      const history = chess.history({ verbose: true })
      if (!history.length) throw new Error('empty')
      const h = chess.getHeaders()
      const start = history[0]!.before
      onOpen({ moves: history.map(uciOf), fen: start === START_FEN ? undefined : start, white: h.White || 'Trắng', black: h.Black || 'Đen', me: null, result: h.Result ?? undefined, title: 'Ván đã nhập' })
    } catch { setError('Không đọc được. Dán nguyên phần PGN (danh sách nước đi) hoặc một dòng FEN hợp lệ.') }
  }
  return (
    <div className="page narrow">
      <h1>Phân tích</h1>
      {missing && <p className="notice bad">Không mở được ván này. Ván chỉ được lưu trên trình duyệt đã chơi, và link có thể đã hỏng.</p>}
      <label htmlFor="pgn">Dán PGN hoặc FEN. Trên chess.com, mở ván đấu rồi chọn Chia sẻ, PGN.</label>
      <textarea id="pgn" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="1. e4 e5 2. Nf3 Nc6 …" />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <div className="row">
        <button className="btn primary" disabled={!text.trim()} onClick={open}>Phân tích</button>
        <button className="btn" onClick={() => onOpen({ moves: [], white: 'Trắng', black: 'Đen', me: 'w', title: 'Bàn phân tích' })}>Mở bàn cờ từ đầu</button>
      </div>
    </div>
  )
}

const evalText = (l: { cp: number | null; mate: number | null }) =>
  l.mate !== null ? `#${Math.abs(l.mate) || ''}` : `${(l.cp ?? 0) > 0 ? '+' : ''}${((l.cp ?? 0) / 100).toFixed(1)}`

function Analysis({ subject, onClose }: { subject: Subject; onClose: () => void }) {
  const { moves, fen } = subject
  const key = subject.id ?? moves.join()
  const [report, setReport] = useState<GameReport | null>(reports.get(key) ?? null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState('')
  const [ply, setPly] = useState(0)
  const [side, setSide] = useState<string[]>([])
  const [flip, setFlip] = useState(subject.me === 'b')
  const [lines, setLines] = useState<{ fen: string; list: Line[] }>({ fen: '', list: [] })
  const [copied, setCopied] = useState(false)
  const whole = !!moves.length && !fen

  useEffect(() => {
    if (report || !whole) return
    const ctl = new AbortController()
    loadBook().then((book) => analyseGame(moves, getEngine(), { book, signal: ctl.signal, onProgress: setProgress })).then((r) => {
      reports.set(key, r)
      setReport(r)
      const { w, b } = r.accuracy
      if (subject.id && w !== null && b !== null) store.update((s) => ({ games: s.games.map((g) => (g.id === subject.id ? { ...g, accuracy: { w, b } } : g)) }))
    }).catch((e) => { if (!isAbort(e)) setError('Phân tích bị gián đoạn. Tải lại trang để chạy lại.') })
    return () => ctl.abort()
  }, [key])

  const path = [...moves.slice(0, ply), ...side]
  const chess = useMemo(() => replay(path, fen), [path.join(), fen])
  const position = chess.fen()
  const ready = !whole || !!report || !!error

  useEffect(() => {
    if (!ready || chess.isGameOver()) return
    const ctl = new AbortController()
    const found: Line[] = []
    getEngine().search({ fen, moves: path }, { depth: 18, multipv: 3, signal: ctl.signal, onLine: (l) => {
      found[l.multipv - 1] = l
      if (l.depth >= 8) setLines({ fen: position, list: found.filter(Boolean) })
    } }).catch((e) => { if (!isAbort(e)) setError('Máy phân tích không khởi động được. Kiểm tra mạng rồi tải lại trang.') })
    return () => ctl.abort()
  }, [position, ready])

  const step = (to: number) => { setSide([]); setPly(Math.max(0, Math.min(moves.length, to))) }
  const back = () => (side.length ? setSide(side.slice(0, -1)) : step(ply - 1))
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea')) return
      if (e.key === 'ArrowLeft') back()
      else if (e.key === 'ArrowRight') step(ply + 1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const sign = chess.turn() === 'w' ? 1 : -1
  const list = lines.fen === position ? lines.list.map((l) => ({ ...l, cp: l.cp === null ? null : l.cp * sign, mate: l.mate === null ? null : l.mate * sign })) : []
  const at = side.length ? null : report?.moves[ply - 1]
  const over = chess.isCheckmate() ? (chess.turn() === 'w' ? 0 : 100) : chess.isDraw() ? 50 : null
  const win = over ?? (list[0] ? winPercent(list[0]) : (at?.winWhite ?? 50))
  const shapes: DrawShape[] = []
  if (list[0]) shapes.push({ orig: list[0].pv[0]!.slice(0, 2) as Key, dest: list[0].pv[0]!.slice(2, 4) as Key, brush: 'paleBlue' })
  const score = list[0] ? evalText(list[0]) : at ? evalText(at.evalAfter) : ''
  const pgn = () => toPgn({ moves, white: subject.white, black: subject.black, result: subject.result ?? '*', date: subject.date ?? new Date().toISOString() })
  const sanLine = (pv: string[]) => { try { return replay(pv.slice(0, 8), position).history().join(' ') } catch { return '' } }

  return (
    <div className="play">
      <div className="play-board">
        <div className="with-eval">
          <div className={`evalbar${flip ? ' flip' : ''}`} role="img" aria-label={`Trắng có ${Math.round(win)}% cơ hội`}><div style={{ height: `${win}%` }} /></div>
          <Board chess={chess} orientation={flip ? 'b' : 'w'} movable="both" lastMove={path.at(-1)} onMove={(m) => (!side.length && moves[ply] === m ? step(ply + 1) : setSide([...side, m]))}
            shapes={shapes} marks={at ? { [at.uci.slice(2, 4)]: `q-${at.quality}` } : undefined} />
        </div>
        <div className="row steps">
          <button className="btn" onClick={() => step(0)} disabled={!ply && !side.length} aria-label="Về đầu ván">⏮</button>
          <button className="btn" onClick={back} disabled={!ply && !side.length} aria-label="Lùi một nước">◀</button>
          <button className="btn" onClick={() => step(ply + 1)} disabled={ply >= moves.length} aria-label="Tiến một nước">▶</button>
          <button className="btn" onClick={() => step(moves.length)} disabled={ply >= moves.length} aria-label="Về cuối ván">⏭</button>
          <button className="btn" onClick={() => setFlip(!flip)}>Xoay bàn</button>
        </div>
      </div>
      <aside className="play-side">
        <div className="side-head">
          <h1>{subject.title}</h1>
          {whole && <p>{subject.white} gặp {subject.black}{report?.opening && <>. Khai cuộc: {report.opening.name} ({report.opening.eco})</>}</p>}
        </div>
        {error && <p className="notice bad" role="alert">{error}</p>}
        {whole && !report && !error && <div className="progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-label="Đang phân tích"><div style={{ width: `${progress * 100}%` }} /><span>Đang phân tích ván, {Math.round(progress * 100)}%</span></div>}
        {report && <WinGraph report={report} ply={ply} onSelect={step} />}
        {at && (
          <div className={`verdict q-${at.quality}`}>
            <strong>{at.san}: {QUALITY[at.quality].label.toLowerCase()}</strong>
            {at.best !== at.uci && !['book', 'forced', 'best', 'great', 'brilliant'].includes(at.quality) && <span>Tốt nhất là {at.bestSan}. <button className="link" onClick={() => { setPly(ply - 1); setSide([at.best]) }}>Xem trên bàn</button></span>}
          </div>
        )}
        {side.length > 0 && moves.length > 0 && <p className="quiet">Bạn đang thử nhánh khác. <button className="link" onClick={() => setSide([])}>Về ván chính</button></p>}
        <div className="lines">
          <strong className="score">{over !== null ? (chess.isCheckmate() ? 'Chiếu hết' : 'Hòa') : score || '…'}</strong>
          <ol>{list.map((l) => <li key={l.multipv}><b>{evalText(l)}</b> {sanLine(l.pv)}</li>)}</ol>
        </div>
        {moves.length > 0 && <MoveList sans={toSan(moves, fen)} ply={side.length ? -1 : ply} onSelect={step} qualities={report?.moves.map((m) => m.quality)} />}
        {side.length > 0 && !moves.length && <MoveList sans={chess.history()} ply={side.length} onSelect={(n) => setSide(side.slice(0, n))} />}
        {report && (
          <table className="summary">
            <thead><tr><th scope="col">Chất lượng</th><th scope="col">{subject.white}</th><th scope="col">{subject.black}</th></tr></thead>
            <tbody>
              <tr className="acc"><th scope="row">Độ chính xác</th><td>{report.accuracy.w ?? '–'}</td><td>{report.accuracy.b ?? '–'}</td></tr>
              {SUMMARY.map((q) => {
                const n = (c: Color) => report.moves.filter((m) => m.color === c && m.quality === q).length
                return n('w') + n('b') > 0 && <tr key={q} className={`q-${q}`}><th scope="row"><i>{QUALITY[q].sign}</i> {QUALITY[q].label}</th><td>{n('w')}</td><td>{n('b')}</td></tr>
              })}
            </tbody>
          </table>
        )}
        <div className="row">
          {whole && <button className="btn" onClick={() => void navigator.clipboard?.writeText(pgn()).then(() => setCopied(true))}>{copied ? 'Đã chép PGN' : 'Chép PGN'}</button>}
          <button className="btn" onClick={onClose}>Phân tích ván khác</button>
        </div>
      </aside>
    </div>
  )
}

/** White's winning chances over the game; click to jump to a move. */
function WinGraph({ report, ply, onSelect }: { report: GameReport; ply: number; onSelect: (n: number) => void }) {
  const [hover, setHover] = useState<number | null>(null)
  const values = [50, ...report.moves.map((m) => m.winWhite)]
  const W = 600, H = 110
  const x = (i: number) => (i / (values.length - 1)) * W
  const y = (v: number) => H - (v / 100) * H
  const pick = (e: React.PointerEvent | React.MouseEvent) => {
    const box = e.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(values.length - 1, Math.round(((e.clientX - box.left) / box.width) * (values.length - 1))))
  }
  const h = hover ?? ply
  const m = report.moves[h - 1]
  return (
    <figure className="wingraph">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Cơ hội thắng của Trắng qua từng nước"
        onPointerMove={(e) => setHover(pick(e))} onPointerLeave={() => setHover(null)} onClick={(e) => onSelect(pick(e))}>
        <rect className="black" width={W} height={H} />
        <polygon className="white" points={`0,${H} ${values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} ${W},${H}`} />
        <line className="mid" x1={0} x2={W} y1={H / 2} y2={H / 2} />
        <line className="cross" x1={x(h)} x2={x(h)} y1={0} y2={H} />
      </svg>
      <figcaption>{m ? `Nước ${Math.ceil(h / 2)}${h % 2 ? '.' : '…'} ${m.san}: Trắng có ${Math.round(m.winWhite)}% cơ hội` : 'Cơ hội thắng của Trắng. Bấm vào biểu đồ để tới nước đó.'}</figcaption>
    </figure>
  )
}
