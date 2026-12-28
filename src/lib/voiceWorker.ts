import { lateGate } from './voiceGate'

// Between the network and the browser's own buffer, away from the page so that a busy board never holds a voice up.
interface Bit { timestamp?: number; getMetadata?: () => { rtpTimestamp?: number } }
interface Way { readable: ReadableStream<Bit>; writable: WritableStream<Bit> }
const here = self as unknown as { onrtctransform: (e: { transformer: Way }) => void; postMessage: (m: unknown) => void }
here.onrtctransform = ({ transformer: { readable, writable } }) => {
  const lets = lateGate()
  void readable.pipeThrough(new TransformStream<Bit, Bit>({ transform(bit, out) {
    const stamp = bit.getMetadata?.().rtpTimestamp ?? bit.timestamp
    if (stamp === undefined || lets(performance.now(), stamp)) out.enqueue(bit)
  } })).pipeTo(writable).catch(() => undefined)
}
here.postMessage('ready')
