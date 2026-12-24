import { useMemo, useState } from 'react'
import { Buddy } from '../components/Buddy'
import { LESSONS, type Verdict } from '../lib/lessons'
import { play } from '../lib/sound'
import { useNav, useSport } from '../lib/sport'

export function Learn() {
  const { href } = useNav()
  const { id, Board, rules } = useSport()
  const { steps, end } = LESSONS[id]!
  const [at, setAt] = useState(0)
  const [moves, setMoves] = useState<string[]>([])
  const [said, setSaid] = useState<Verdict | null>(null)
  const [tries, setTries] = useState(0)
  const step = steps[at]!
  const pos = useMemo(() => rules.replay(moves, step.fen), [moves, step])
  const done = !!said?.ok
  const last = at === steps.length - 1
  const say = (v: Verdict) => { setSaid(v); play(v.ok ? 'good' : 'bad') }
  const tried = (m: string) => {
    const v = step.judge(m)
    say(v)
    // A move that misses the point is taken back, so the step can be tried again.
    if (v.ok) setMoves([m]); else setTries(tries + 1)
  }
  const open = (n: number) => { setAt(n); setMoves([]); setSaid(null); window.scrollTo(0, 0) }
  return (
    <div className="play">
      <div className="play-board">
        <Board key={`${at}-${tries}`} chess={pos} orientation="w" movable={done ? null : 'w'} lastMove={moves[0]} onMove={tried} label={`Bài học: ${step.title}`}
          marks={step.mark ? { [step.mark]: done ? 'bad' : 'hint' } : undefined}
          onRefuse={(_, why) => { if (step.refused && why === 'sealed') say({ ok: true, text: step.refused }) }} />
      </div>
      <aside className="play-side">
        <ol className="lesson" aria-label="Các bước">{steps.map((s, i) => <li key={s.title} aria-current={i === at ? 'step' : undefined} className={i < at || (i === at && done) ? 'done' : ''}><button aria-label={`Bước ${i + 1}: ${s.title}`} onClick={() => open(i)}>{i + 1}</button></li>)}</ol>
        <div className="side-head" aria-live="polite">
          <h1>{step.title}</h1>
          {said ? <div className={`status ${done ? 'solved' : 'wrong'}`}><Buddy size={56} mood={done ? 'joy' : 'think'} /><p>{said.text}</p></div> : <p>{step.task}</p>}
        </div>
        {done && !last && <button className="btn primary big" onClick={() => open(at + 1)}>Bước tiếp theo</button>}
        {done && last && <>
          <p>{end}</p>
          <a className="btn primary big" href={href('/dau-may')}>Đấu ván đầu với máy</a>
          <a className="btn" href={href('/ban-be')}>Rủ bạn bè chơi</a>
          {id === 'walls' && <a className="btn" href={href('/dau-may/4')}>Thử bàn 4 người</a>}
        </>}
      </aside>
    </div>
  )
}
