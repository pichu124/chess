import { describe, expect, it } from 'vitest'
import { Engine, parseInfo, type EnginePort } from '../src/lib/engine'
import { LEVELS, chooseHumanMove, engineSetup, nearestLevel, xqEngineSetup } from '../src/lib/levels'

describe('parseInfo', () => {
  it('reads score, line and rank', () => {
    expect(parseInfo('info depth 12 seldepth 18 multipv 2 score cp -34 nodes 1 nps 2 pv e7e5 g1f3')).toEqual({
      depth: 12, multipv: 2, cp: -34, mate: null, pv: ['e7e5', 'g1f3'],
    })
  })
  it('reads mate scores', () => {
    expect(parseInfo('info depth 5 multipv 1 score mate -2 pv a1a2')).toMatchObject({ cp: null, mate: -2 })
  })
  it('ignores bounds and chatter', () => {
    expect(parseInfo('info depth 5 multipv 1 score cp 20 lowerbound nodes 4 pv a1a2')).toBeNull()
    expect(parseInfo('info string NNUE evaluation')).toBeNull()
    expect(parseInfo('info depth 3 currmove e2e4 currmovenumber 1')).toBeNull()
  })
})

describe('levels', () => {
  it('covers 1200 to 2500 in steps of 100', () => {
    expect(LEVELS).toHaveLength(14)
    expect(LEVELS[0]).toBe(1200)
    expect(LEVELS.at(-1)).toBe(2500)
  })
  it('gives every level a setup that never weakens as the level rises', () => {
    const strength = LEVELS.map((l) => { const s = engineSetup(l); return s.kind === 'engine' ? s.elo : -s.temperature })
    for (let i = 1; i < strength.length; i++) expect(strength[i]!).toBeGreaterThan(strength[i - 1]!)
  })
  it('has a xiangqi setup for every level: deeper, or steadier at the same depth', () => {
    const all = LEVELS.map((l) => xqEngineSetup(l)).map((x) => (x.kind === 'human' ? x : null)!)
    for (let i = 1; i < all.length; i++) {
      const [a, b] = [all[i - 1]!, all[i]!]
      expect(b.depth > a.depth || (b.depth === a.depth && b.temperature < a.temperature), String(LEVELS[i])).toBe(true)
    }
  })
  it('snaps a rating to a level', () => {
    expect(nearestLevel(900)).toBe(1200)
    expect(nearestLevel(1460)).toBe(1500)
    expect(nearestLevel(9000)).toBe(2500)
  })
  it('prefers good moves but errs more at high temperature', () => {
    const lines = [{ cp: 50, mate: null, pv: ['a'] }, { cp: -150, mate: null, pv: ['b'] }]
    const share = (t: number) => { let n = 0; for (let i = 0; i < 1000; i++) if (chooseHumanMove(lines, t, () => (i + 0.5) / 1000) === 'b') n++; return n }
    expect(share(60)).toBeLessThan(share(200))
    expect(share(200)).toBeLessThan(500)
  })
})

/** Minimal scripted UCI engine. */
class FakePort implements EnginePort {
  onmessage: ((line: string) => void) | null = null
  onerror: (() => void) | null = null
  sent: string[] = []
  hold = false
  post(cmd: string) {
    this.sent.push(cmd)
    const say = (l: string) => queueMicrotask(() => this.onmessage?.(l))
    if (cmd === 'uci') say('uciok')
    if (cmd === 'isready') say('readyok')
    if (cmd.startsWith('go') && !this.hold) { say('info depth 4 multipv 1 score cp 10 pv e2e4'); say('bestmove e2e4') }
    if (cmd === 'stop') say('bestmove d2d4')
  }
  close() {}
}

describe('Engine', () => {
  it('runs searches one at a time and scores from the side to move', async () => {
    const port = new FakePort()
    const e = new Engine(() => port)
    const [a, b] = await Promise.all([e.search({ moves: [] }, { depth: 4 }), e.search({ moves: ['e2e4'] }, { depth: 4 })])
    expect(a.best).toBe('e2e4')
    expect(b.lines[0]!.cp).toBe(10)
    expect(port.sent.filter((c) => c.startsWith('go'))).toHaveLength(2)
  })
  it('cancels a running search', async () => {
    const port = new FakePort(); port.hold = true
    const e = new Engine(() => port)
    const ctl = new AbortController()
    const p = e.search({ moves: [] }, { depth: 30, signal: ctl.signal })
    await new Promise((r) => setTimeout(r, 5))
    ctl.abort()
    await expect(p).rejects.toThrow(/abort/i)
    port.hold = false
    expect((await e.search({ moves: [] }, { depth: 4 })).best).toBe('e2e4')
  })
  it('skips a search cancelled while still queued', async () => {
    const port = new FakePort()
    const e = new Engine(() => port)
    const ctl = new AbortController(); ctl.abort()
    await expect(e.search({ moves: [] }, { depth: 4, signal: ctl.signal })).rejects.toThrow(/abort/i)
    expect(port.sent.some((c) => c.startsWith('go'))).toBe(false)
  })
  it('reports a failed start and recovers on the next try', async () => {
    let opened = 0
    const e = new Engine(() => {
      const port = new FakePort()
      if (opened++ === 0) port.post = () => queueMicrotask(() => port.onerror?.())
      return port
    })
    await expect(e.search({ moves: [] }, { depth: 4 })).rejects.toThrow(/engine/i)
    expect((await e.search({ moves: [] }, { depth: 4 })).best).toBe('e2e4')
  })
  it('gives up when the engine never answers', async () => {
    const e = new Engine(() => { const port = new FakePort(); port.post = () => {}; return port }, 20)
    await expect(e.search({ moves: [] }, { depth: 4 })).rejects.toThrow(/engine/i)
  })
})
