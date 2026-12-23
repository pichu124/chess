import { store } from './store'

let ctx: AudioContext | null = null
const NOTES = {
  move: [[190, 0, 0.05]], capture: [[150, 0, 0.06], [240, 0.03, 0.05]],
  good: [[523, 0, 0.1], [784, 0.09, 0.16]], bad: [[196, 0, 0.18]], end: [[392, 0, 0.14], [294, 0.13, 0.24]],
} satisfies Record<string, number[][]>

export function play(name: keyof typeof NOTES) {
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
