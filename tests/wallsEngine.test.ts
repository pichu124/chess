import { describe, expect, it } from 'vitest'
import { isAbort } from '../src/lib/engine'
import { type ThinkPort, WallsEngine } from '../src/lib/wallsEngine'
import { WALLS_LEVELS } from '../src/lib/wallsLevels'
import { think } from '../src/lib/wallsSearch'
import { replayWalls } from '../src/lib/walls'

/** Answers a moment later, like a worker. `mute` never answers. */
function fake(mute = () => false) {
  const log = { opened: 0, closed: 0, asked: 0 }
  const open = (): ThinkPort => {
    log.opened++
    let shut = false
    const port: ThinkPort = {
      onmessage: null, onerror: null, close: () => { shut = true; log.closed++ },
      post: (a) => { log.asked++; if (!mute()) setTimeout(() => { if (!shut) port.onmessage?.(think(a.moves, { ...a.limits, nodes: Math.min(a.limits.nodes, 3000) }, a.fen)) }, 5) },
    }
    return port
  }
  return { open, log }
}

describe('Vượt Tường engine', () => {
  it('plays a legal move at every level', async () => {
    const engine = new WallsEngine(fake().open)
    for (const { value } of WALLS_LEVELS) expect(replayWalls(['e2']).moves()).toContain(await engine.play({ moves: ['e2'] }, value))
  })
  it('answers in order and keeps one worker', async () => {
    const { open, log } = fake()
    const engine = new WallsEngine(open)
    const [a, b] = await Promise.all([engine.search({ moves: [] }, { depth: 2 }), engine.search({ moves: ['e2'] }, { depth: 2 })])
    expect(a.best).toBe('e2'); expect(replayWalls(['e2']).moves()).toContain(b.best)
    expect(log.opened).toBe(1)
  })
  it('gives up at once when told to, and the next question is not held up', async () => {
    let mute = true
    const { open, log } = fake(() => mute)
    const engine = new WallsEngine(open), ctl = new AbortController()
    const first = engine.search({ moves: [] }, { depth: 2, signal: ctl.signal })
    await new Promise((r) => setTimeout(r, 5))
    mute = false; ctl.abort()
    await expect(first).rejects.toSatisfy(isAbort)
    expect((await engine.search({ moves: [] }, { depth: 2 })).best).toBe('e2')
    expect(log).toMatchObject({ opened: 2, closed: 1 })
    await expect(engine.search({ moves: [] }, { depth: 2, signal: ctl.signal })).rejects.toSatisfy(isAbort)
    expect(log.asked).toBe(2)
  })
  it('reports a worker that never answers or cannot start, then recovers', async () => {
    let mute = true
    const engine = new WallsEngine(fake(() => mute).open, 20)
    await expect(engine.play({ moves: [] }, 3)).rejects.toThrow('did not answer')
    mute = false
    expect(await engine.play({ moves: [] }, 5)).toBe('e2')
    const broken = new WallsEngine(() => { throw new Error('no workers') })
    await expect(broken.play({ moves: [] }, 1)).rejects.toThrow('no workers')
  })
})
