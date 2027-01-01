import { useEffect, useMemo, useRef, useState } from 'react'
import type { DrawShape } from 'chessground/draw'
import type { Key } from 'chessground/types'
import { Buddy } from '../components/Buddy'
import { TableSize } from '../components/FourTable'
import { Choice, ConfirmButton, MoveList, NoEngine, PaceChoice, PlayerBar } from '../components/bits'
import { winPercent } from '../lib/analysis'
import { type Clock, newClock, press, remaining, stop } from '../lib/clock'
import { isAbort } from '../lib/engine'
import { PASS } from '../lib/flip'
import { type Color, type Outcome, opposite, winFor } from '../lib/game'
import { LEVELS, nearestLevel, rankOf } from '../lib/levels'
import { play } from '../lib/sound'
import { type Sport, botName, rankIn, reasonText, titleOf, useNav, useSave, useSport } from '../lib/sport'
import { TIME_CONTROLS } from '../lib/text'
import { wait } from '../lib/pace'
import { sown, useLate } from '../lib/useSowing'

interface Config { level: number; me: Color; base: number; inc: number; training: boolean }
interface Game extends Config { id: string; moves: string[]; clock: Clock | null; outcome: Outcome | null }

function loadGame(sport: Sport): Game | null {
  try {
    const g = JSON.parse(localStorage.getItem(sport.saveKey) ?? 'null') as Game | null
    if (!g || !(sport.levels?.map((l) => l.value) ?? LEVELS).includes(g.level) || g.outcome) return null
    const running = sport.rules.replay(g.moves).turn()
    // Time does not run while the page is closed.
    return { ...g, clock: g.clock && { ...g.clock, running, since: Date.now() } }
  } catch { return null }
}
function saveGame(sport: Sport, g: Game | null) {
  try {
    if (!g || g.outcome) return localStorage.removeItem(sport.saveKey)
    const now = Date.now()
    const clock = g.clock && { ...g.clock, w: remaining(g.clock, 'w', now), b: remaining(g.clock, 'b', now), since: now }
    localStorage.setItem(sport.saveKey, JSON.stringify({ ...g, clock }))
  } catch { /* resuming is a convenience */ }
}

export function PlayBot() {
  const sport = useSport()
  const [game, setGame] = useState<Game | null>(() => loadGame(sport))
  useEffect(() => { saveGame(sport, game) }, [game])
  useEffect(() => {
    if (!game) return
    const save = () => saveGame(sport, game)
    window.addEventListener('pagehide', save)
    return () => { window.removeEventListener('pagehide', save); save() }
  }, [game])
  if (!sport.engineReady) return <NoEngine />
  if (!game) return <Setup onStart={(c) => setGame({ ...c, id: crypto.randomUUID?.() ?? String(Date.now()), moves: [], clock: c.base ? newClock(c, Date.now()) : null, outcome: null })} />
  return <BotGame key={game.id} game={game} setGame={setGame} />
}

const TIERS = ['Người mới', 'Vững tay', 'Cao thủ', 'Kiện tướng']

function Setup({ onStart }: { onStart: (c: Config) => void }) {
  const { scale, sides, levels } = useSport()
  const rating = useSave((s) => s.gameRating)
  const last = useSave((s) => s.games.find((g) => g.kind === 'bot')?.level)
  const [level, setLevel] = useState(last ?? (levels ? 1 : nearestLevel(rating)))
  const [color, setColor] = useState<Color | 'random'>('random')
  const [time, setTime] = useState(0)
  const [training, setTraining] = useState(true)
  const start = () => {
    const tc = TIME_CONTROLS[time - 1]
    onStart({ level, me: color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color, base: tc?.base ?? 0, inc: tc?.inc ?? 0, training })
  }
  return (
    <div className="page narrow setup">
      <h1>Đấu với máy</h1>
      <TableSize page="dau-may" />
      {levels ? <>
        <Buddy size={112} rank={level > 2 ? level - 2 : 0} rival />
        <Choice label="Sức của máy" value={level} onChange={setLevel} options={levels} />
        <p className="quiet">{scale}</p>
      </> : <div className="level">
        <Buddy size={112} rank={rankOf(level)} rival />
        <div>
          <label htmlFor="level">Sức cờ của máy</label>
          <output htmlFor="level">{level}</output>
          <strong className="tier">{TIERS[rankOf(level)]}</strong>
        </div>
        <input id="level" type="range" min={1200} max={2500} step={100} value={level} onChange={(e) => setLevel(Number(e.target.value))} />
        <div className="level-ends"><span>1200</span><span>2500</span></div>
        <p className="quiet">{scale}</p>
      </div>}
      <Choice label="Kiểu chơi" value={training ? 'training' : 'match'} onChange={(v) => setTraining(v === 'training')}
        options={[{ value: 'training', label: 'Luyện tập' }, { value: 'match', label: levels ? 'Đấu thật' : 'Đấu tính điểm' }]} />
      <p className="quiet">{training ? `Có gợi ý, đi lại và cảnh báo khi bạn đi hỏng.${levels ? '' : ' Không tính điểm.'}` : levels ? 'Không trợ giúp, không đi lại.' : `Không trợ giúp. Điểm đấu máy của bạn đang là ${rating}.`}</p>
      <Choice label="Bạn cầm quân" value={color} onChange={setColor} options={[{ value: 'w', label: sides.w }, { value: 'b', label: sides.b }, { value: 'random', label: 'Ngẫu nhiên' }]} />
      <Choice label="Thời gian mỗi bên" value={time} onChange={setTime} options={[{ value: 0, label: 'Không giới hạn' }, ...TIME_CONTROLS.map((t, i) => ({ value: i + 1, label: t.label }))]} />
      <button className="btn primary big" onClick={start}>Bắt đầu ván</button>
    </div>
  )
}

function BotGame({ game, setGame }: { game: Game; setGame: (g: Game | null) => void }) {
  const { moves, clock, outcome, me, level, training } = game
  const sport = useSport()
  const { rules, store, Board, Extra } = sport
  const bot = botName(sport, level)
  const { go } = useNav()
  const [view, setView] = useState<number | null>(null)
  const [hint, setHint] = useState<{ ply: number; move: string; full: boolean } | null>(null)
  const [warn, setWarn] = useState<{ ply: number; loss: number } | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  /** Eval before our move, so a blunder can be spotted right after it. */
  const evalBefore = useRef<{ ply: number; win: number; best: string } | null>(null)
  const accepted = useRef(-1)
  const chess = useMemo(() => rules.replay(moves), [moves])
  const sans = useMemo(() => chess.history(), [chess])
  const turn = chess.turn()
  const them = opposite(me)
  const myTurn = turn === me && !outcome
  const ply = view ?? moves.length
  const live = ply === moves.length
  const lag = sport.lag?.(chess) ?? 0, told = useLate(!!outcome, outcome && ['resign', 'timeout'].includes(outcome.reason) ? 0 : lag)

  const finish = (g: Game, o: Outcome): Game => {
    void sown(['resign', 'timeout'].includes(o.reason) ? 0 : sport.lag?.(rules.replay(g.moves)) ?? 0).then(() => play('end'))
    store.recordGame({
      id: g.id, at: new Date().toISOString(), kind: 'bot', moves: g.moves, me, level, result: o.result, reason: o.reason, rated: !training && !sport.levels,
      white: me === 'w' ? 'Bạn' : bot, black: me === 'b' ? 'Bạn' : bot,
    })
    return { ...g, outcome: o, clock: g.clock && stop(g.clock, Date.now()) }
  }
  const flagFall = () => setGame(finish(game, rules.timeoutOutcome(chess, me)))
  const apply = (uci: string) => {
    if (outcome) return
    if (clock && turn === me && remaining(clock, me, Date.now()) <= 0) return flagFall()
    const next = rules.replay([...moves, uci])
    play(rules.lastMove(next)!.captured ? 'capture' : 'move')
    const g: Game = { ...game, moves: [...moves, uci], clock: clock && press(clock, Date.now()) }
    // Nobody pays for the time the stones take on the board.
    if (g.clock) g.clock.since += sport.lag?.(next) ?? 0
    // A locked phone or a slow first download must not cost the machine the game.
    if (g.clock && turn === them) g.clock[them] = Math.max(g.clock[them], 1000)
    const o = rules.outcomeOf(next)
    setHint(null); setView(null)
    setGame(o ? finish(g, o) : g)
  }

  // Only the person can lose on time; the machine always answers.
  useEffect(() => {
    if (!clock || outcome || clock.running !== me) return
    const t = setTimeout(flagFall, Math.max(0, clock.since - Date.now()) + remaining(clock, me, Date.now()))
    return () => clearTimeout(t)
  }, [clock, outcome])

  // Training: judge our move, then let the machine answer.
  useEffect(() => {
    if (outcome || turn === me) return
    const ctl = new AbortController()
    const started = Date.now(), rested = sown(lag)
    const run = async () => {
      try {
        const engine = sport.engine()
        const before = evalBefore.current
        if (training && before?.ply === moves.length - 1 && accepted.current !== moves.length && before.best !== moves.at(-1)) {
          const { lines } = await engine.search({ moves }, { depth: 10, signal: ctl.signal })
          const loss = lines[0] ? before.win - (100 - winPercent(lines[0])) : 0
          if (loss >= 15) {
            play('bad'); setWarn({ ply: moves.length, loss })
            if (clock) setGame({ ...game, clock: stop(clock, Date.now()) }) // no one loses time while deciding
            return
          }
        }
        const uci = await engine.play({ moves }, level, ctl.signal)
        // Think a little, but never enough to matter on the clock.
        const left = clock ? remaining(clock, turn, Date.now()) : Infinity
        const pause = Math.min(500 + Math.random() * 900, left / 40) - (Date.now() - started)
        await Promise.all([rested, wait(pause)])
        if (!ctl.signal.aborted) apply(uci)
      } catch (e) {
        if (!isAbort(e) && !ctl.signal.aborted) setError('Máy chơi không khởi động được. Kiểm tra mạng rồi thử lại.')
      }
    }
    void run()
    return () => ctl.abort()
  }, [moves.length, outcome, retry])

  // Training: evaluate our position in the background.
  useEffect(() => {
    if (!training || outcome || turn !== me) return
    const ctl = new AbortController()
    sport.engine().search({ moves }, { depth: 12, signal: ctl.signal })
      .then(({ best, lines }) => { evalBefore.current = { ply: moves.length, win: lines[0] ? winPercent(lines[0]) : 50, best } }).catch(() => {})
    return () => ctl.abort()
  }, [moves.length, outcome])

  const undo = () => {
    // Back to our previous turn: one move if the machine has not answered, otherwise two.
    let n = moves.length - (turn === me ? 2 : 1)
    // A turn that was lost gave nothing to choose, so further back to one that did.
    while (n >= 2 && moves[n] === PASS) n -= 2
    if (n < 0) return
    accepted.current = -1
    setWarn(null); setHint(null); setView(null)
    setGame({ ...game, moves: moves.slice(0, n), clock: clock && { ...stop(clock, Date.now()), running: me, since: Date.now() } })
  }
  const keep = () => {
    accepted.current = moves.length
    setWarn(null); setRetry((n) => n + 1)
    if (clock) setGame({ ...game, clock: { ...clock, running: turn, since: Date.now() } })
  }
  const askHint = async () => {
    if (hint) return setHint({ ...hint, full: true })
    const known = evalBefore.current
    const at = moves.length
    try {
      const best = known?.ply === at ? known.best : (await sport.engine().search({ moves }, { depth: 12 })).best
      setHint({ ply: at, move: best, full: sport.spots(best)[0] === sport.spots(best)[1] })
    } catch { setError('Chưa lấy được gợi ý. Thử lại sau giây lát.') }
  }

  const shown = useMemo(() => (live ? chess : rules.replay(moves.slice(0, ply))), [chess, live, ply])
  const activeHint = hint && hint.ply === moves.length && live ? hint : null
  const [hintFrom, hintTo] = sport.spots(activeHint?.move ?? '')
  const shapes: DrawShape[] = activeHint?.full ? [{ orig: hintFrom as Key, dest: hintTo as Key, brush: 'green' }] : []
  const time = (c: Color) => clock && { ms: clock[c], since: clock.since, on: clock.running === c }

  return (
    <div className="play">
      <div className="play-board">
        <PlayerBar face={<Buddy size={40} rank={rankIn(sport, level)} rival mood={outcome ? 'happy' : turn === them && !warn ? 'think' : 'happy'} />} name={bot} note={!outcome && turn === them && !warn ? 'đang nghĩ…' : undefined} clock={time(them)} active={!outcome && turn === them} extra={<Extra chess={shown} color={them} />} />
        <Board chess={shown} orientation={me} movable={myTurn && live ? me : null} lastMove={moves[ply - 1]} onMove={apply} shapes={shapes}
          marks={activeHint ? { [hintFrom]: 'hint' } : warn && live ? { [sport.spots(moves.at(-1)!)[1]]: 'bad' } : undefined} />
        <PlayerBar face={<Buddy size={40} mood={told && outcome?.result === winFor(me) ? 'joy' : 'happy'} />} name="Bạn" clock={time(me)} active={!outcome && turn === me} extra={<Extra chess={shown} color={me} />} />
      </div>
      <aside className="play-side">
        {outcome && told && (
          <div className="status solved" aria-live="polite">
            <Buddy size={76} mood={outcome.result === winFor(me) ? 'joy' : outcome.result === '1/2-1/2' ? 'happy' : 'oops'} />
            <div>
            <h2>{titleOf(sport, outcome.result, outcome.reason, me)}</h2>
            <p>Kết thúc do {reasonText(sport, outcome.reason)}.</p>
            <div className="row">
              <button className="btn primary" onClick={() => go(`/phan-tich/${game.id}`)}>Phân tích ván này</button>
              <button className="btn" onClick={() => setGame({ ...game, id: `${game.id}+`, me: them, moves: [], outcome: null, clock: game.base ? newClock(game, Date.now()) : null })}>Đấu lại, đổi màu</button>
              <button className="btn" onClick={() => setGame(null)}>Ván mới</button>
            </div>
            </div>
          </div>
        )}
        {warn && !outcome && (
          <div className="notice bad" role="alert">
            <h2>Nước này hỏng</h2>
            <p>Cơ hội thắng của bạn giảm khoảng {Math.round(warn.loss)}%. Bạn có muốn đi lại?</p>
            <div className="row">
              <button className="btn primary" onClick={undo}>Đi lại</button>
              <button className="btn" onClick={keep}>Giữ nước này</button>
            </div>
          </div>
        )}
        {error && <div className="notice bad"><p>{error}</p><button className="btn" onClick={() => { setError(''); setRetry((n) => n + 1) }}>Thử lại</button></div>}
        <MoveList sans={sans} ply={ply} onSelect={(p) => setView(p === moves.length ? null : p)} />
        {!live && <button className="btn" onClick={() => setView(null)}>Về thế hiện tại</button>}
        {!outcome && (
          <div className="row">
            {training && <button className="btn" disabled={!myTurn || !live} onClick={() => void askHint()}>{activeHint && !activeHint.full ? 'Hiện nước đi' : 'Gợi ý'}</button>}
            {training && <button className="btn" disabled={moves.length < (turn === me ? 2 : 1)} onClick={undo}>Đi lại</button>}
            {moves.length < 2
              ? <button className="btn" onClick={() => setGame(null)}>Bỏ ván</button>
              : <ConfirmButton confirm="Chắc chắn đầu hàng?" onConfirm={() => setGame(finish(game, { result: winFor(them), reason: 'resign' }))}>Đầu hàng</ConfirmButton>}
          </div>
        )}
        {sport.id === 'quan' && <PaceChoice />}
      </aside>
    </div>
  )
}
