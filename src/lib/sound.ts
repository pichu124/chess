import { store } from './store'

let ctx: AudioContext | null = null
/** A board that makes its own sounds as it shows a move sets this, so the page does not add another. */
export const board = { speaks: false }
const NOTES = {
  drop: [[430, 0, 0.022]], scoop: [[240, 0, 0.05]], move: [[190, 0, 0.05]], capture: [[150, 0, 0.06], [240, 0.03, 0.05]],
  hoof: [[170, 0, 0.04], [120, 0.03, 0.04]], kick: [[110, 0, 0.12], [880, 0.05, 0.08], [660, 0.16, 0.08], [330, 0.28, 0.16]],
  splash: [[620, 0, 0.05], [410, 0.05, 0.08], [240, 0.12, 0.14]], boom: [[95, 0, 0.26], [150, 0.02, 0.12], [62, 0.06, 0.34]], sink: [[95, 0, 0.26], [62, 0.06, 0.34], [330, 0.3, 0.16], [247, 0.44, 0.18], [165, 0.6, 0.34]],
  howl: [[294, 0, 0.3], [440, 0.22, 0.6], [392, 0.7, 0.5]], dawn: [[392, 0, 0.12], [523, 0.12, 0.12], [659, 0.24, 0.3]],
  clink: [[1950, 0, 0.09], [2630, 0.012, 0.16], [1480, 0.1, 0.1]],
  good: [[523, 0, 0.1], [784, 0.09, 0.16]], bad: [[196, 0, 0.18]], end: [[392, 0, 0.14], [294, 0.13, 0.24]],
} satisfies Record<string, number[][]>

export function play(name: keyof typeof NOTES) {
  if (board.speaks && (name === 'move' || name === 'capture')) return
  if (!store.get().sound || typeof AudioContext === 'undefined') return
  try {
    ctx ??= new AudioContext()
    void ctx.resume()
    for (const [freq, delay, length] of NOTES[name]) {
      const t = ctx.currentTime + delay!
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = freq!
      gain.gain.setValueAtTime(0.18, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + length!)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + length!)
    }
  } catch { /* sound is optional */ }
}
/** A card sliding off the deck. */
export function flick(delay = 0) {
  if (!store.get().sound || typeof AudioContext === 'undefined') return
  try {
    ctx ??= new AudioContext()
    void ctx.resume()
    const t = ctx.currentTime + delay, n = Math.floor(ctx.sampleRate * .06), grain = ctx.createBuffer(1, n, ctx.sampleRate), d = grain.getChannelData(0)
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / n) ** 2
    const swish = ctx.createBufferSource(), high = ctx.createBiquadFilter(), loud = ctx.createGain()
    swish.buffer = grain; swish.playbackRate.value = .9 + Math.random() * .3; high.type = 'highpass'; high.frequency.value = 2600; loud.gain.value = .13
    swish.connect(high).connect(loud).connect(ctx.destination); swish.start(t)
  } catch { /* sound is optional */ }
}
/** Something hard knocking on wood: [seconds from now, how hard from 0 to 1] each. */
export function clack(knocks: [number, number][]) {
  if (!store.get().sound || typeof AudioContext === 'undefined') return
  try {
    ctx ??= new AudioContext()
    void ctx.resume()
    for (const [delay, force] of knocks) {
      const t = ctx.currentTime + delay, n = Math.floor(ctx.sampleRate * .05), grain = ctx.createBuffer(1, n, ctx.sampleRate), d = grain.getChannelData(0)
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (n * .13))
      const snap = ctx.createBufferSource(), band = ctx.createBiquadFilter(), loud = ctx.createGain(), wood = ctx.createOscillator(), body = ctx.createGain()
      snap.buffer = grain; band.type = 'bandpass'; band.frequency.value = 2300 + Math.random() * 700; band.Q.value = 1.4; loud.gain.value = .1 + force * .55
      snap.connect(band).connect(loud).connect(ctx.destination); snap.start(t)
      wood.frequency.setValueAtTime(260 + Math.random() * 40, t); wood.frequency.exponentialRampToValueAtTime(130, t + .06)
      body.gain.setValueAtTime(.02 + force * .2, t); body.gain.exponentialRampToValueAtTime(.001, t + .08)
      wood.connect(body).connect(ctx.destination); wood.start(t); wood.stop(t + .09)
    }
  } catch { /* sound is optional */ }
}
