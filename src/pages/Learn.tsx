import { useMemo, useState } from 'react'
import { Buddy } from '../components/Buddy'
import { WallsBoard } from '../components/WallsBoard'
import { play } from '../lib/sound'
import { useNav } from '../lib/sport'
import { isWall, replayWalls } from '../lib/walls'

type Verdict = { ok: boolean; text: string }
interface Step {
  title: string
  task: string
  fen: string
  mark?: string
  judge(move: string): Verdict
  /** For the step that is about a wall being refused. */
  refused?: string
}
const distance = (fen: string, moves: string[], side: 'w' | 'b') => replayWalls(moves, fen).distance(side)

const BLOCK = 'e4 c3 10 10 w -'
const STEPS: Step[] = [
  {
    title: 'Đi một bước', fen: 'e1 e9 10 10 w -',
    task: 'Bạn là quân Xanh. Về tới hàng xanh trên cùng trước là thắng. Chạm một ô sáng để đi.',
    judge: (m) => (isWall(m) ? { ok: false, text: 'Đó là đặt tường, bước sau sẽ học. Giờ hãy chạm một ô sáng.' } : { ok: true, text: 'Đúng rồi! Mỗi lượt bạn đi một ô: tới, lui hoặc sang ngang.' }),
  },
  {
    title: 'Đặt tường cản đường', fen: BLOCK,
    task: 'Quân Cam chỉ còn 2 bước là về hàng cam dưới cùng. Chạm khe ngay dưới chân Cam, rồi bấm Đặt tường.',
    judge(m) {
      const more = isWall(m) ? distance(BLOCK, [m], 'b') - 2 : 0
      if (more > 0) return { ok: true, text: `Hay lắm! Cam phải đi thêm ${more} bước. Mỗi lượt bạn chọn một việc: đi hoặc đặt tường. Cả ván có 10 bức.` }
      return { ok: false, text: isWall(m) ? 'Bức này chưa cản được Cam. Thử đặt nằm ngang ngay dưới chân Cam.' : 'Lượt này hãy đặt tường: chạm khe giữa hai ô.' }
    },
  },
  {
    title: 'Nhảy qua đầu', fen: 'e4 e5 5 5 w -',
    task: 'Hai quân đứng sát mặt nhau thì được nhảy qua đầu. Chạm ô sáng phía sau quân Cam.',
    judge: (m) => (m === 'e6' ? { ok: true, text: 'Lợi hẳn một bước! Nếu sau lưng Cam là tường, bạn được bước chéo sang bên cạnh Cam.' } : { ok: false, text: 'Đi vậy cũng được, nhưng nhảy qua đầu lợi hơn. Thử lại nhé.' }),
  },
  {
    title: 'Luôn chừa một lối', fen: 'e3 a9 9 10 w a8v', mark: 'a7h',
    task: 'Quân Cam đang ở góc. Thử đặt tường vào chỗ đang sáng để nhốt Cam lại xem sao.',
    refused: 'Không được! Tường có thể làm đường dài ra, nhưng không bao giờ được bịt kín lối về đích của ai.',
    judge: () => ({ ok: false, text: 'Nước này đúng luật. Nhưng hãy thử đúng chỗ đang sáng.' }),
  },
]

export function Learn() {
  const { href } = useNav()
  const [at, setAt] = useState(0)
  const [moves, setMoves] = useState<string[]>([])
  const [said, setSaid] = useState<Verdict | null>(null)
  const [tries, setTries] = useState(0)
  const step = STEPS[at]!
  const pos = useMemo(() => replayWalls(moves, step.fen), [moves, step])
  const done = !!said?.ok
  const last = at === STEPS.length - 1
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
        <WallsBoard key={`${at}-${tries}`} chess={pos} orientation="w" movable={done ? null : 'w'} lastMove={moves[0]} onMove={tried} label={`Bài học: ${step.title}`}
          marks={step.mark ? { [step.mark]: done ? 'bad' : 'hint' } : undefined}
          onRefuse={(_, why) => { if (step.refused && why === 'sealed') say({ ok: true, text: step.refused }) }} />
      </div>
      <aside className="play-side">
        <ol className="lesson" aria-label="Các bước">{STEPS.map((s, i) => <li key={s.title} aria-current={i === at ? 'step' : undefined} className={i < at || (i === at && done) ? 'done' : ''}><button aria-label={`Bước ${i + 1}: ${s.title}`} onClick={() => open(i)}>{i + 1}</button></li>)}</ol>
        <div className="side-head" aria-live="polite">
          <h1>{step.title}</h1>
          {said ? <div className={`status ${done ? 'solved' : 'wrong'}`}><Buddy size={56} mood={done ? 'joy' : 'think'} /><p>{said.text}</p></div> : <p>{step.task}</p>}
        </div>
        {done && !last && <button className="btn primary big" onClick={() => open(at + 1)}>Bước tiếp theo</button>}
        {done && last && <>
          <p>Vậy là bạn đã biết chơi rồi! Còn một luật nhỏ: cùng một thế lặp lại ba lần thì ván hòa.</p>
          <a className="btn primary big" href={href('/dau-may')}>Đấu ván đầu với máy</a>
          <a className="btn" href={href('/ban-be')}>Rủ bạn bè chơi</a>
          <a className="btn" href={href('/dau-may/4')}>Thử bàn 4 người</a>
        </>}
      </aside>
    </div>
  )
}
