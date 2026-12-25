import { useEffect, useMemo, useRef, useState } from 'react'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import { play } from '../lib/sound'
import { type Puzzle, PuzzleSession } from '../lib/puzzles'
import { useSport, useStudy } from '../lib/sport'
import { Buddy, Burst } from './Buddy'

const REPLY_DELAY = 450

export interface Finish { solved: boolean }
export interface PuzzleView {
  status: 'playing' | 'wrong' | 'solved' | 'shown'
  side: 'w' | 'b'
  /** The first result is final; later tries are only for learning. */
  settled: boolean
  hint: () => void
  show: () => void
  /** Plays the rest of the game out; null when there is none, or it has been shown. */
  playOn: (() => void) | null
  /** What kind of move comes next, once a hint was asked for. */
  nudge: string
}

/** Runs one puzzle on a board. `onFinish` fires once, with the result that counts. */
export function usePuzzle(puzzle: Puzzle | null, onFinish: (p: Puzzle, f: Finish) => void, opts: { stopOnWrong?: boolean; paused?: boolean } = {}) {
  const { rules, Board, Facts, sides, spots, study, lag } = useSport()
  const session = useMemo(() => (puzzle ? new PuzzleSession(puzzle, rules) : null), [puzzle, rules])
  const [status, setStatus] = useState<PuzzleView['status']>('playing')
  const [hints, setHints] = useState(0)
  const [busy, setBusy] = useState(true)
  /** Moves shown after the solution, with the puzzle they belong to: the next puzzle must not start with them. */
  const [ending, setEnding] = useState<{ of: PuzzleSession; n: number } | null>(null)
  const more = ending && ending.of === session ? ending.n : 0
  const [, redraw] = useState(0)
  const settled = useRef<string | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  /** On a phone the buttons sit below the board: bring it back into view before moves are shown on it. */
  const look = () => stage.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const finish = useRef(onFinish)
  finish.current = onFinish

  /** How long the last move shown takes on the board, on top of the usual pause. */
  const pause = (n = 0) => (session && lag ? lag(session.position(n)) : 0)
  const later = (ms: number, fn: () => void) => { timers.current.push(setTimeout(fn, ms)) }
  const settle = (solved: boolean) => {
    if (!puzzle || settled.current === puzzle.id) return
    settled.current = puzzle.id
    finish.current(puzzle, { solved })
  }

  useEffect(() => {
    setStatus('playing'); setHints(0); setEnding(null); setBusy(true)
    settled.current = null
    if (session) {
      session.moves = []; session.failed = false; session.solved = false
      redraw((n) => n + 1)
      later(500, () => { session.start(); play('move'); setBusy(false); redraw((n) => n + 1) })
    }
    return () => { timers.current.forEach(clearTimeout); timers.current = [] }
  }, [session])

  const onMove = (uci: string) => {
    if (!session || busy) return
    const outcome = session.tryMove(uci)
    setHints(0)
    if (outcome === 'wrong') {
      play('bad'); setStatus('wrong'); settle(false)
      return
    }
    if (outcome === 'solved') {
      play('good'); setStatus('solved'); settle(!session.failed)
      return
    }
    play('move'); setStatus('playing'); setBusy(true)
    later(REPLY_DELAY + pause(), () => { session.reply(); play('move'); setBusy(false); redraw((n) => n + 1) })
  }

  const view: PuzzleView | null = session && {
    status, side: session.side, settled: settled.current === session.puzzle.id,
    hint: () => { session.failed = true; settle(false); setHints((h) => Math.min(2, h + 1)) },
    show: () => {
      session.failed = true; settle(false); setStatus('shown'); setHints(0); setBusy(true); look()
      const step = () => {
        if (session.moves.length >= session.puzzle.moves.length) return
        session.reply(); play('move'); redraw((n) => n + 1); later(700 + pause(), step)
      }
      later(200, step)
    },
    nudge: hints && session.expected ? study.nudge?.(session.expected) ?? '' : '',
    playOn: session.puzzle.rest && !more && session.moves.length >= session.puzzle.moves.length ? () => {
      const step = (n: number) => { setEnding({ of: session, n }); play('move'); if (n < session.puzzle.rest!.length) later(420 + pause(n), () => step(n + 1)) }
      look(); later(350, () => step(1))
    } : null,
  }

  let board = null
  if (session) {
    const next = session.expected
    const [from, to] = spots(next ?? '')
    // Where a move is a single place, marking it tells all: the first hint is given in words instead.
    const whole = from === to
    const shapes: DrawShape[] = hints === 2 && next ? [{ orig: from as Key, dest: to as Key, brush: 'green' }] : []
    const last = more ? session.puzzle.rest![more - 1] : session.moves.at(-1)
    const chess = session.position(more)
    const locked = busy || opts.paused || status === 'solved' || status === 'shown' || (opts.stopOnWrong && status === 'wrong')
    board = (
      <div className="stage" ref={stage}>
      {Facts && <Facts chess={chess} me={session.side} />}
      <Board chess={chess} orientation={session.side} movable={locked ? null : session.side} lastMove={last} onMove={onMove} shapes={shapes}
        marks={hints && next && !whole ? { [from]: 'hint' } : status === 'solved' && last && !more ? { [spots(last)[1]]: 'good' } : undefined}
        label={`Thế cờ, ${sides[session.side]} đi`} />
      {status === 'solved' && !session.failed && <Burst />}
      </div>
    )
  }
  return { board, view }
}

export function PuzzleStatus({ view, puzzle, delta, task, after }: { view: PuzzleView; puzzle: Puzzle; delta?: number | null; task?: string; after?: string }) {
  const { sides } = useSport()
  const { themes, ask } = useStudy()
  const names = puzzle.themes.flatMap((id) => themes.find((t) => t.id === id)?.name ?? [])
  const side = sides[view.side]
  const said = after ?? `Bài ${puzzle.rating} điểm${names.length ? `: ${names.join(', ').toLowerCase()}` : ''}.`
  return (
    <div className={`status ${view.status}`} aria-live="polite">
      <Buddy size={76} mood={({ playing: 'think', wrong: 'oops', solved: 'joy', shown: 'happy' } as const)[view.status]} />
      <div>
      {view.status === 'playing' && <><h2>{side} đi</h2><p>{view.nudge || (task ?? ask ?? `Tìm nước tốt nhất cho ${side}.`)}</p></>}
      {view.status === 'wrong' && <><h2>Chưa đúng</h2><p>{view.nudge || 'Thử nước khác, hoặc xem lời giải.'}</p></>}
      {view.status === 'solved' && <><h2>Đúng rồi</h2><p>{said}</p></>}
      {view.status === 'shown' && <><h2>Lời giải</h2><p>{said}</p></>}
      {view.playOn && <button className="link" onClick={view.playOn}>Xem đoạn về đích</button>}
      {delta != null && delta !== 0 && <p className="delta">Điểm thế cờ {delta > 0 ? `+${delta}` : delta}</p>}
      </div>
    </div>
  )
}
