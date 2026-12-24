import { useEffect, useMemo, useRef, useState } from 'react'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import { NoEngine } from '../components/bits'
import { Buddy, Burst, Icon } from '../components/Buddy'
import { met, reached, weigh } from '../lib/course'
import { COURSES, type Course, type EndgameCourse, type OpeningCourse } from '../lib/courses'
import { isAbort } from '../lib/engine'
import { play } from '../lib/sound'
import { useNav, useSave, useSport } from '../lib/sport'
import { REASON } from '../lib/text'

const KINDS = [['opening', 'Khai cuộc', 'Xem một lượt, rồi tự đi lại theo trí nhớ.'], ['endgame', 'Cờ tàn', 'Đánh tới cùng với máy mạnh nhất. Đi hỏng thì được đi lại.']] as const

export function LessonPage({ id }: { id?: string }) {
  const list = COURSES[useSport().id]!
  const at = list.findIndex((c) => c.id === id), course = list[at], next = list[at + 1]
  if (!course) return <Hub list={list} />
  return course.kind === 'opening' ? <Opening key={course.id} course={course} next={next} /> : <Endgame key={course.id} course={course} next={next} />
}

function Hub({ list }: { list: Course[] }) {
  const { called } = useSport()
  const { href } = useNav()
  const learned = useSave((s) => s.learned)
  return (
    <div className="page">
      <h1>Bài học {called}</h1>
      {KINDS.map(([kind, title, about]) => (
        <section key={kind}>
          <h2>{title}</h2>
          <p className="quiet">{about}</p>
          <ul className="modes courses">
            {list.filter((c) => c.kind === kind).map((c) => (
              <li key={c.id}><a href={href(`/bai-hoc/${c.id}`)}><Icon id={learned.includes(c.id) ? 'star' : 'hoc-choi'} /><span><strong>{c.name}</strong><small>{learned.includes(c.id) ? 'Đã học xong' : c.intro}</small></span></a></li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function Finished({ course, next, again }: { course: Course; next?: Course; again: () => void }) {
  const { href } = useNav()
  return (
    <>
      <div className="status solved"><Buddy size={76} mood="joy" /><div><h2>Xong bài này</h2><p>{course.end}</p></div></div>
      <div className="row">
        {next ? <a className="btn primary" href={href(`/bai-hoc/${next.id}`)}>Bài tiếp: {next.name}</a> : <a className="btn primary" href={href('/dau-may')}>Đấu với máy</a>}
        <button className="btn" onClick={again}>Làm lại</button>
        <a className="btn" href={href('/bai-hoc')}>Tất cả bài học</a>
      </div>
    </>
  )
}

const REPLY = 700
function Opening({ course, next }: { course: OpeningCourse; next?: Course }) {
  const { rules, Board, sides, spots, store } = useSport()
  const { line, side } = course
  /** First the moves are shown, then they are to be remembered. */
  const [byHeart, setByHeart] = useState(false)
  const [n, setN] = useState(0)
  const [wrong, setWrong] = useState(0)
  const [missed, setMissed] = useState(false)
  const [hint, setHint] = useState(false)
  const mine = (i: number) => (i % 2 === 0) === (side === 'w')
  const chess = useMemo(() => rules.replay(line.slice(0, n).map(([m]) => m)), [n, line, rules])
  const names = useMemo(() => rules.replay(line.map(([m]) => m)).history(), [line, rules])
  const over = n >= line.length, myTurn = !over && mine(n)
  const move = line[n]?.[0] ?? '', [from, to] = spots(move)

  useEffect(() => {
    if (over || mine(n)) return
    const t = setTimeout(() => { setN(n + 1); play('move') }, REPLY)
    return () => clearTimeout(t)
  }, [n, over, byHeart])
  const start = (heart: boolean) => { setByHeart(heart); setN(0); setMissed(false); setHint(false) }
  const tried = (m: string) => {
    if (m !== move) { setWrong(wrong + 1); setMissed(true); play('bad'); return }
    setMissed(false); setHint(false); setN(n + 1); play(n + 1 === line.length ? 'good' : 'move')
    if (n + 1 === line.length && byHeart) store.learn(course.id)
  }
  const shown = !byHeart || hint
  const shapes: DrawShape[] = myTurn && shown ? [{ orig: from as Key, dest: to as Key, brush: 'green' }] : []
  // The learner's latest move, explained while the other side answers.
  const last = n > 0 ? (mine(n - 1) ? n - 1 : n - 2) : -1
  return (
    <div className="play">
      <div className="play-board"><div className="stage">
        <Board key={wrong} chess={chess} orientation={side} movable={myTurn ? side : null} lastMove={line[n - 1]?.[0]} onMove={tried} shapes={shapes} label={`Bài học: ${course.name}`} />
        {over && byHeart && <Burst />}
      </div></div>
      <aside className="play-side">
        <div className="side-head"><h1>{course.name}</h1><p>{course.intro}</p></div>
        {!over && (
          <div className={`status ${missed && byHeart && !hint ? 'wrong' : ''}`} aria-live="polite">
            <Buddy size={76} mood={missed && byHeart && !hint ? 'oops' : 'think'} />
            <div>
              {myTurn && shown ? <><h2>Đi {names[n]}</h2><p>{line[n]![1]}</p></>
                : myTurn ? <><h2>{missed ? 'Bài này đi nước khác' : `${sides[side]} đi gì tiếp?`}</h2><p>{missed ? 'Thử lại, hoặc xem gợi ý.' : last >= 0 ? `Vừa rồi: ${names[last]}. ${line[last]![1]}` : 'Tự đi lại từ đầu, không có mũi tên chỉ.'}</p></>
                  : <><h2>{sides[side === 'w' ? 'b' : 'w']} đi</h2><p>{last >= 0 ? line[last]![1] : 'Chờ đối thủ đi trước.'}</p></>}
            </div>
          </div>
        )}
        {!over && byHeart && myTurn && !hint && <div className="row"><button className="btn" onClick={() => setHint(true)}>Gợi ý</button></div>}
        {over && !byHeart && (
          <>
            <div className="status solved" aria-live="polite"><Buddy size={76} mood="happy" /><div><h2>Đã xem hết</h2><p>Giờ tự đi lại theo trí nhớ nhé.</p></div></div>
            <div className="row"><button className="btn primary" autoFocus onClick={() => start(true)}>Tự đi lại</button><button className="btn" onClick={() => start(false)}>Xem lại lần nữa</button></div>
          </>
        )}
        {over && byHeart && <Finished course={course} next={next} again={() => start(false)} />}
        <p className="line">{names.slice(0, n).map((s, i) => (i % 2 ? s : `${i / 2 + 1}. ${s}`)).join(' ')}</p>
      </aside>
    </div>
  )
}

const LONGEST = 1500
type Talk = { mood: 'think' | 'oops'; title: string; text: string }
function Endgame({ course, next }: { course: EndgameCourse; next?: Course }) {
  const sport = useSport()
  const { rules, Board, sides, spots, store } = sport
  const { side, fen, goal } = course
  const [moves, setMoves] = useState<string[]>([])
  const [state, setState] = useState<'mine' | 'wait' | 'done' | 'failed'>('mine')
  const [tries, setTries] = useState(0)
  const [said, setSaid] = useState<Talk | null>(null)
  const [hint, setHint] = useState('')
  const [tip, setTip] = useState(0)
  const chess = useMemo(() => rules.replay(moves, fen), [moves, fen, rules])
  const mine = Math.ceil(moves.length / 2)
  const ctl = useRef<AbortController | null>(null)
  useEffect(() => () => ctl.current?.abort(), [])
  if (!sport.engineReady) return <NoEngine />

  /** One question at a time: a new one, or starting over, ends the one before. */
  const begin = () => { ctl.current?.abort(); return (ctl.current = new AbortController()).signal }
  const look = (signal: AbortSignal) => (list: string[], depth: number) => sport.engine().search({ fen, moves: list }, { depth, multipv: 1, ms: LONGEST, signal })
  const broken = (e: unknown, signal: AbortSignal, before: string[]) => {
    if (signal.aborted || isAbort(e)) return
    setMoves(before); setTries((t) => t + 1); setState('mine')
    setSaid({ mood: 'oops', title: 'Máy chưa trả lời', text: 'Kiểm tra mạng rồi đi lại nước này.' })
  }
  const restart = () => { ctl.current?.abort(); setMoves([]); setState('mine'); setSaid(null); setHint(''); setTries((t) => t + 1) }
  const settle = (good: boolean, reason?: string) => {
    setState(good ? 'done' : 'failed'); play(good ? 'good' : 'bad')
    if (good) store.learn(course.id)
    else setSaid({ mood: 'oops', title: typeof goal === 'number' ? 'Thua mất rồi' : 'Hòa mất rồi', text: `Ván kết thúc vì ${reason}. Làm lại từ đầu nhé.` })
  }
  const tried = async (m: string) => {
    const before = moves, list = [...moves, m], over = rules.outcomeOf(rules.replay(list, fen)), signal = begin()
    setMoves(list); setHint(''); setSaid(null); setState('wait'); play('move')
    if (over) return settle(reached(course, over), REASON[over.reason]?.toLowerCase())
    try {
      const [{ verdict, reply }] = await Promise.all([weigh(course, list, look(signal)), new Promise((r) => setTimeout(r, REPLY))])
      if (signal.aborted) return
      if (verdict === 'slip') {
        // Taken back, so the lesson does not go on from a position just spoilt.
        play('bad'); setMoves(before); setTries((t) => t + 1); setState('mine')
        return setSaid({ mood: 'oops', title: 'Nước này làm hỏng thế cờ', text: typeof goal === 'number' ? 'Đi vậy thì khó giữ hòa. Thử nước khác.' : 'Đi vậy thì mất thế thắng. Thử nước khác.' })
      }
      if (verdict === 'fine' && met(course, mine + 1, m.length === 5)) return settle(true)
      const after = [...list, reply], end = rules.outcomeOf(rules.replay(after, fen))
      setMoves(after); play('move')
      if (end) return settle(reached(course, end), REASON[end.reason]?.toLowerCase())
      setState('mine')
      if (verdict === 'gone') setSaid({ mood: 'oops', title: 'Thế này khó cứu rồi', text: 'Bạn cứ đi tiếp nếu muốn, nhưng làm lại từ đầu sẽ dễ hơn.' })
    } catch (e) { broken(e, signal, before) }
  }
  const help = async () => {
    const signal = begin()
    setState('wait')
    try { const { best } = await look(signal)(moves, 16); if (!signal.aborted) { setHint(best); setState('mine') } } catch (e) { broken(e, signal, moves) }
  }
  const [from, to] = spots(hint)
  const aim = goal === 'mate' ? (sport.id === 'chess' ? 'Chiếu hết Vua Đen để thắng.' : 'Chiếu hết Tướng Đen, hoặc làm Đen hết nước đi.') : goal === 'queen' ? 'Đưa Tốt lên phong cấp mà không bị ăn.' : `Đứng vững thêm ${Math.max(0, goal - mine)} nước.`
  return (
    <div className="play">
      <div className="play-board"><div className="stage">
        <Board key={tries} chess={chess} orientation={side} movable={state === 'mine' ? side : null} lastMove={moves.at(-1)} onMove={(m) => void tried(m)} shapes={hint ? [{ orig: from as Key, dest: to as Key, brush: 'green' }] : []} label={`Bài học: ${course.name}`} />
        {state === 'done' && <Burst />}
      </div></div>
      <aside className="play-side">
        <div className="side-head"><h1>{course.name}</h1><p>{course.intro}</p></div>
        {state === 'done' ? <Finished course={course} next={next} again={restart} /> : (
          <>
            <div className={`status ${said?.mood === 'oops' ? 'wrong' : ''}`} aria-live="polite">
              <Buddy size={76} mood={said?.mood ?? 'think'} />
              <div><h2>{said?.title ?? `Bạn cầm ${sides[side]}`}</h2><p>{said?.text ?? aim}</p></div>
            </div>
            <div className="tip-row"><p><strong>Mẹo {tip + 1}/{course.tips.length}.</strong> {course.tips[tip]}</p><button className="link" onClick={() => setTip((tip + 1) % course.tips.length)}>Mẹo khác</button></div>
            <div className="row">
              {state !== 'failed' && <button className="btn" disabled={state !== 'mine'} onClick={() => void help()}>Chỉ một nước</button>}
              {moves.length > 0 && <button className={`btn${state === 'failed' ? ' primary' : ''}`} onClick={restart}>Làm lại từ đầu</button>}
            </div>
          </>
        )}
      </aside>
    </div>
  )
}
