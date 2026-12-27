import { useEffect, useMemo, useState } from 'react'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import { MoveList, NoEngine } from '../components/bits'
import { type GameReport, type Quality, analyseGame, winPercent } from '../lib/analysis'
import { type Line, isAbort } from '../lib/engine'
import { type Color, opposite } from '../lib/game'
import { reasonText, titleOf, useNav, useSport } from '../lib/sport'
import { harvest, worthScanning } from '../lib/own'
import { QUALITY } from '../lib/text'

interface Subject { id?: string; moves: string[]; fen?: string; white: string; black: string; me: Color | null; result?: string; date?: string; title: string }
const reports = new Map<string, GameReport>()
const SUMMARY: Quality[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder']

export function AnalysisPage({ id, query }: { id?: string; query: URLSearchParams }) {
  const sport = useSport()
  const { rules, store, sides } = sport
  const { go } = useNav()
  const [pasted, setPasted] = useState<Subject | null>(null)
  const fen = query.get('fen')
  const subject = useMemo((): Subject | null => {
    if (id) {
      const g = store.get().games.find((x) => x.id === id)
      return g ? { ...g, date: g.at, title: `${titleOf(sport, g.result, g.reason, g.me)}, ${reasonText(sport, g.reason)}` } : null
    }
    if (!fen || !rules.isPlayableFen(fen)) return null
    try {
      const moves = query.get('nuoc')?.split('_').filter(Boolean) ?? []
      rules.replay(moves, fen)
      return { moves, fen, white: sides.w, black: sides.b, me: opposite(rules.replay([], fen).turn()), title: 'Phân tích thế cờ' }
    } catch { return null }
  }, [id, fen, query.get('nuoc')])
  const current = subject ?? pasted
  if (!sport.engineReady) return <NoEngine />
  if (!current) return <Import missing={!!id || !!fen} onOpen={setPasted} />
  return <Analysis key={current.id ?? `${current.fen}${current.moves.join()}`} subject={current} onClose={() => { setPasted(null); go('/phan-tich') }} />
}

function Import({ missing, onOpen }: { missing: boolean; onOpen: (s: Subject) => void }) {
  const sport = useSport()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const open = () => {
    try { onOpen(sport.study.read(text.trim())) } catch { setError(sport.study.importHelp.error) }
  }
  return (
    <div className="page narrow">
      <h1>Phân tích</h1>
      {missing && <p className="notice bad">Không mở được ván này. Ván chỉ được lưu trên trình duyệt đã chơi, và link có thể đã hỏng.</p>}
      <label htmlFor="pgn">{sport.study.importHelp.label}</label>
      <textarea id="pgn" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={sport.study.importHelp.placeholder} />
      {error && <p className="notice bad" role="alert">{error}</p>}
      <div className="row">
        <button className="btn primary" disabled={!text.trim()} onClick={open}>Phân tích</button>
        <button className="btn" onClick={() => onOpen({ moves: [], white: sport.sides.w, black: sport.sides.b, me: 'w', title: 'Bàn phân tích' })}>Mở bàn cờ từ đầu</button>
      </div>
    </div>
  )
}

const evalText = (l: { cp: number | null; mate: number | null }) =>
  l.mate !== null ? `#${Math.abs(l.mate) || ''}` : `${(l.cp ?? 0) > 0 ? '+' : ''}${((l.cp ?? 0) / 100).toFixed(1)}`

function Analysis({ subject, onClose }: { subject: Subject; onClose: () => void }) {
  const { moves, fen } = subject
  const sport = useSport()
  const { rules, store, sides, Board, Facts, spots, study } = sport
  const scoreText = study.score ?? evalText
  const key = `${sport.id}:${subject.id ?? moves.join()}`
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
    sport.study.book().then((book) => analyseGame(moves, sport.engine(), { book, rules, signal: ctl.signal, onProgress: setProgress })).then((r) => {
      reports.set(key, r)
      setReport(r)
      const { w, b } = r.accuracy
      if (subject.id && w !== null && b !== null) store.update((s) => ({ games: s.games.map((g) => (g.id === subject.id ? { ...g, accuracy: { w, b } } : g)) }))
      // What went wrong becomes an exercise. If this is cut short, the training page does it later.
      const game = store.get().games.find((g) => g.id === subject.id)
      if (game && worthScanning(game) && !store.get().scanned.includes(game.id)) void harvest(game, r, sport.engine(), rules, ctl.signal).then((list) => store.addOwn(game.id, list)).catch(() => {})
    }).catch((e) => { if (!isAbort(e)) setError('Phân tích bị gián đoạn. Tải lại trang để chạy lại.') })
    return () => ctl.abort()
  }, [key])

  const path = [...moves.slice(0, ply), ...side]
  const chess = useMemo(() => rules.replay(path, fen), [path.join(), fen])
  const position = chess.fen()
  const ready = !whole || !!report || !!error

  useEffect(() => {
    if (!ready || chess.isGameOver()) return
    const ctl = new AbortController()
    const found: Line[] = []
    sport.engine().search({ fen, moves: path }, { depth: 18, multipv: 3, signal: ctl.signal, onLine: (l) => {
      found[l.multipv - 1] = l
      if (l.depth >= 8) setLines({ fen: position, list: found.filter(Boolean) })
    } }).then(({ lines }) => setLines({ fen: position, list: lines })).catch((e) => { if (!isAbort(e)) setError('Máy phân tích không khởi động được. Kiểm tra mạng rồi tải lại trang.') })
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
  const end = rules.outcomeOf(chess)
  const over = end && (end.result === '1-0' ? 100 : end.result === '0-1' ? 0 : 50)
  const win = over ?? (list[0] ? winPercent(list[0]) : (at?.winWhite ?? 50))
  const shapes: DrawShape[] = []
  if (list[0]) { const [orig, dest] = spots(list[0].pv[0]!) as [Key, Key]; shapes.push({ orig, dest, brush: 'paleBlue' }) }
  const score = list[0] ? scoreText(list[0]) : at ? scoreText(at.evalAfter) : ''
  const pgn = () => sport.study.write({ moves, white: subject.white, black: subject.black, result: subject.result ?? '*', date: subject.date ?? new Date().toISOString() })
  const sanLine = (pv: string[]) => { try { return rules.replay(pv.slice(0, 8), position).history().join(' ') } catch { return '' } }

  return (
    <div className="play">
      <div className="play-board">
        {Facts && <Facts chess={chess} me={flip ? 'b' : 'w'} />}
        <div className="with-eval">
          <div className={`evalbar${flip ? ' flip' : ''}`} role="img" aria-label={`${sides.w} có ${Math.round(win)}% cơ hội`}><div style={{ height: `${win}%` }} /></div>
          <Board chess={chess} orientation={flip ? 'b' : 'w'} movable="both" lastMove={path.at(-1)} onMove={(m) => (!side.length && moves[ply] === m ? step(ply + 1) : setSide([...side, m]))}
            shapes={shapes} marks={at ? { [spots(at.uci)[1]]: `q-${at.quality}` } : undefined} />
        </div>
        <div className="row steps">
          <button className="btn" onClick={() => step(0)} disabled={!ply && !side.length} aria-label="Về đầu ván">⏮</button>
          <button className="btn" onClick={back} disabled={!ply && !side.length} aria-label="Lùi một nước">◀</button>
          <button className="btn" onClick={() => step(ply + 1)} disabled={ply >= moves.length} aria-label="Tiến một nước">▶</button>
          <button className="btn" onClick={() => step(moves.length)} disabled={ply >= moves.length} aria-label="Về cuối ván">⏭</button>
          {/* The paper of caro and the meadow of Cờ lật look the same to both sides. */}
          {sport.id !== 'caro' && sport.id !== 'flip' && <button className="btn" onClick={() => setFlip(!flip)}>Xoay bàn</button>}
        </div>
      </div>
      <aside className="play-side">
        <div className="side-head">
          <h1>{subject.title}</h1>
          {whole && <p>{subject.white} gặp {subject.black}{report?.opening && <>. Khai cuộc: {report.opening.name}{report.opening.eco && ` (${report.opening.eco})`}</>}</p>}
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
          <strong className="score">{end ? (end.result === '1/2-1/2' ? 'Hòa' : reasonText(sport, end.reason).replace(/^./, (c) => c.toUpperCase())) : score || '…'}</strong>
          <ol>{list.map((l) => <li key={l.multipv}><b>{scoreText(l)}</b> {sanLine(l.pv)}</li>)}</ol>
        </div>
        {study.scoreNote && !end && <p className="quiet">{study.scoreNote}</p>}
        {moves.length > 0 && <MoveList sans={rules.replay(moves, fen).history()} ply={side.length ? -1 : ply} onSelect={step} qualities={report?.moves.map((m) => m.quality)} />}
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
          {whole && <button className="btn" onClick={() => void navigator.clipboard?.writeText(pgn()).then(() => setCopied(true))}>{copied ? `Đã chép ${sport.study.copyLabel}` : `Chép ${sport.study.copyLabel}`}</button>}
          <button className="btn" onClick={onClose}>Phân tích ván khác</button>
        </div>
      </aside>
    </div>
  )
}

/** White's winning chances over the game; click to jump to a move. */
function WinGraph({ report, ply, onSelect }: { report: GameReport; ply: number; onSelect: (n: number) => void }) {
  const { sides } = useSport()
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
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Cơ hội thắng của ${sides.w} qua từng nước`}
        onPointerMove={(e) => setHover(pick(e))} onPointerLeave={() => setHover(null)} onClick={(e) => onSelect(pick(e))}>
        <rect className="black" width={W} height={H} />
        <polygon className="white" points={`0,${H} ${values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} ${W},${H}`} />
        <line className="mid" x1={0} x2={W} y1={H / 2} y2={H / 2} />
        <line className="cross" x1={x(h)} x2={x(h)} y1={0} y2={H} />
      </svg>
      <figcaption>{m ? `Nước ${Math.ceil(h / 2)}${h % 2 ? '.' : '…'} ${m.san}: ${sides.w} có ${Math.round(m.winWhite)}% cơ hội` : `Cơ hội thắng của ${sides.w}. Bấm vào biểu đồ để tới nước đó.`}</figcaption>
    </figure>
  )
}
