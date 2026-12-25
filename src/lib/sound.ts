import { store } from './store'

let ctx: AudioContext | null = null
/** A board that makes its own sounds as it shows a move sets this, so the page does not add another. */
export const board = { speaks: false }
const NOTES = {
  drop: [[430, 0, 0.022]], scoop: [[240, 0, 0.05]], move: [[190, 0, 0.05]], capture: [[150, 0, 0.06], [240, 0.03, 0.05]],
  dice: [[620, 0, 0.03], [360, 0.42, 0.07], [620, 0.44, 0.04], [430, 0.62, 0.05], [500, 0.74, 0.04], [330, 0.94, 0.05]], hoof: [[170, 0, 0.04], [120, 0.03, 0.04]], kick: [[110, 0, 0.12], [880, 0.05, 0.08], [660, 0.16, 0.08], [330, 0.28, 0.16]],
  good: [[523, 0, 0.1], [784, 0.09, 0.16]], bad: [[196, 0, 0.18]], end: [[392, 0, 0.14], [294, 0.13, 0.24]],
} satisfies Record<string, number[][]>

/** `stretch` multiplies when each note comes, not how long it sounds. */
export function play(name: keyof typeof NOTES, stretch = 1) {
  if (board.speaks && (name === 'move' || name === 'capture')) return
  if (!store.get().sound || typeof AudioContext === 'undefined') return
  try {
    ctx ??= new AudioContext()
    void ctx.resume()
    for (const [freq, delay, length] of NOTES[name]) {
      const t = ctx.currentTime + delay! * stretch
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
