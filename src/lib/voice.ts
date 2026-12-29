import type { RealtimeChannel } from '@supabase/supabase-js'
import { useSyncExternalStore } from 'react'
import { closeChannel, onlineReady, voiceChannel } from './online'

/** Talking at a table. Voices go straight from browser to browser; the channel only carries who is there and how to reach them.
 *  Nobody is in it until they choose to be, and a page that was reloaded starts outside again. */
export interface Member { id: string; name: string; mic: boolean; hear: boolean; me: boolean; state: 'linking' | 'live' | 'failed'; loud: boolean; delay: number }
export interface Voicing { joined: boolean; /** Why the game keeps this microphone shut for now. */ held: string; /** The host has switched voice off for everybody. */ shut: boolean; mic: boolean; hear: boolean; asking: boolean; blocked: boolean; members: Member[]; error: string }
interface Card { id: string; name: string; mic: boolean; hear: boolean }
interface Signal { from: string; to: string; session: string; kind: 'offer' | 'answer' | 'way'; sdp: string }
interface Link { session: string; pc: RTCPeerConnection; audio: HTMLAudioElement; state: Member['state']; tries: number; since: number; timer: ReturnType<typeof setTimeout> | undefined; loud: number; delay: number; heard: [number, number] }

export const voiceReady = onlineReady && typeof RTCPeerConnection !== 'undefined'
const SERVERS: RTCConfiguration = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] }
const TRIES = 3, PATIENCE = 9000, LOUD = .02
const rid = () => [...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, '0')).join('')

/** People as the channel lists them. It is open to everybody at the table, so nothing in it is taken on trust. */
export function readCards(state: Record<string, unknown[]>): Card[] {
  const out = new Map<string, Card>()
  for (const x of Object.values(state).flat() as Partial<Record<keyof Card, unknown>>[]) if (typeof x?.id === 'string' && /^[0-9a-f]{16}$/.test(x.id)) out.set(x.id, { id: x.id, name: typeof x.name === 'string' ? x.name.slice(0, 24) : '', mic: x.mic === true, hear: x.hear !== false })
  // A table never has more people than this.
  return [...out.values()].sort((a, b) => (a.id < b.id ? -1 : 1)).slice(0, 12)
}
/** Of two browsers exactly one calls the other. */
export const calls = (me: string, other: string) => me < other
const isSignal = (x: Partial<Signal>): x is Signal => [x.from, x.to, x.session, x.sdp].every((v) => typeof v === 'string') && (x.kind === 'offer' || x.kind === 'answer' || x.kind === 'way')
/** One message each way is nearly always enough: it waits until this browser knows how it looks from outside, but not for servers that never answer. Ways found later follow on their own. */
const gathered = (pc: RTCPeerConnection) => new Promise<void>((done) => {
  if (pc.iceGatheringState === 'complete') return done()
  let t = setTimeout(done, 2000)
  pc.addEventListener('icecandidate', ({ candidate: c }) => { if (!c) { clearTimeout(t); done() } else if (c.type === 'srflx') { clearTimeout(t); t = setTimeout(done, 120) } })
})
/** Sorts out what comes too late, where the browser can (see voiceGate). Until the worker has said it runs, voices take the usual way, so that it can never silence anybody. */
let gate: Worker | null = null
function openGate() {
  if (gate || typeof RTCRtpScriptTransform === 'undefined') return
  const w = new Worker(new URL('./voiceWorker.ts', import.meta.url), { type: 'module' })
  w.onmessage = () => { gate = w }
}

class Voice {
  private topic = ''
  private heir = ''
  private name = ''
  private channel: RealtimeChannel | null = null
  private closing: Promise<unknown> = Promise.resolve()
  private leaving: ReturnType<typeof setTimeout> | undefined
  private me = rid()
  private cards: Card[] = []
  private links = new Map<string, Link>()
  /** Calls from people the channel has not told us about yet. */
  private early = new Map<string, Signal>()
  private track: MediaStreamTrack | null = null
  private wish = 0
  /** The microphone was on when the game shut it. */
  private resume = false
  private meter: { ctx: AudioContext; node: AnalyserNode; loud: number } | null = null
  private pulse: ReturnType<typeof setInterval> | undefined
  private gauge: ReturnType<typeof setInterval> | undefined
  private state: Voicing = { joined: false, held: '', shut: false, mic: false, hear: true, asking: false, blocked: false, members: [], error: '' }
  private listeners = new Set<() => void>()
  subscribe = (l: () => void) => { this.listeners.add(l); return () => { this.listeners.delete(l) } }
  get = () => this.state

  private emit(change: Partial<Voicing> = {}) {
    const s = { ...this.state, ...change }, now = Date.now()
    const others = this.cards.filter((c) => c.id !== this.me).map((c): Member => { const l = this.links.get(c.id); return { ...c, me: false, state: l?.state ?? 'linking', loud: c.mic && !!l && now - l.loud < 400, delay: l?.delay ?? 0 } })
    const members = s.joined ? [{ id: this.me, name: this.name, mic: s.mic, hear: s.hear, me: true, state: 'live' as const, loud: s.mic && !!this.meter && now - this.meter.loud < 400, delay: 0 }, ...others] : others
    if (JSON.stringify({ ...s, members }) === JSON.stringify(this.state)) return
    this.state = { ...s, members }
    this.listeners.forEach((l) => l())
  }

  /** The page of a table is open. Without joining, this only tells how many are talking. */
  attach(topic: string): () => void {
    clearTimeout(this.leaving)
    if (topic !== this.topic) {
      const { joined, mic } = this.state, go = joined && topic === this.heir
      this.close(go); this.topic = topic; this.heir = ''
      if (go) this.emit({ joined, mic })
      void this.open(topic)
    }
    // The next game of the same people opens a moment later, and the talk goes on there. Anywhere else the microphone closes at once.
    return () => { this.leaving = setTimeout(() => { this.close(); this.topic = '' }, this.heir && window.location.hash.includes('/phong/') ? 5000 : 50) }
  }
  /** Where these people go on, known just before the page changes. */
  next(heir: string) { this.heir = heir }
  describe(name: string, heir: string) { this.heir = heir; if (name !== this.name) { this.name = name; this.tell() } }

  private async open(topic: string) {
    await this.closing
    if (this.topic !== topic || this.channel) return
    const c = (this.channel = voiceChannel(topic))
    c.on('presence', { event: 'sync' }, () => { if (this.channel === c) this.meet(readCards(c.presenceState())) })
      .on('broadcast', { event: 'signal' }, ({ payload }) => { if (this.channel === c && isSignal(payload)) void this.take(payload) })
      .subscribe((status) => {
        if (this.channel !== c || status !== 'SUBSCRIBED') return
        // Back after a lost connection: the others have let go of us, so everybody starts afresh.
        this.fresh(); this.tell()
      })
  }
  private close(keepMic = false) {
    this.drop()
    if (!keepMic) this.hush()
    const c = this.channel
    this.channel = null; this.cards = []
    if (c) this.closing = closeChannel(c).catch(() => undefined)
    this.emit({ joined: false, mic: false, asking: false, blocked: false, error: '' })
  }
  private drop() { for (const id of [...this.links.keys()]) this.unlink(id); this.early.clear() }
  private fresh() { this.drop(); this.me = rid() }
  private tell() {
    this.emit()
    if (this.state.joined) void this.channel?.track({ id: this.me, name: this.name, mic: this.state.mic, hear: this.state.hear })
  }

  /** Must run from a tap, or phones do not let the voices of others be heard. */
  async join(speak: boolean) {
    if (this.state.shut) return
    this.emit({ joined: true, hear: true, error: '' })
    try { openGate() } catch { /* voices come through without it, only later on a bad line */ }
    clearInterval(this.pulse); this.pulse = setInterval(() => this.listen(), 150); clearInterval(this.gauge); this.gauge = setInterval(() => void this.time(), 2000)
    this.tell(); this.meet(this.cards)
    if (speak) await this.setMic(true)
  }
  leave() {
    this.drop(); this.hush(); this.resume = false
    if (this.state.joined) void this.channel?.untrack()
    this.cards = this.cards.filter((c) => c.id !== this.me); this.me = rid()
    this.emit({ joined: false, mic: false, asking: false, blocked: false, error: '' })
  }
  /** The host switches voice off or on for the whole room. Off, everybody leaves; on again, everybody chooses anew. */
  shut(on: boolean) { if (on === this.state.shut) return; this.emit({ shut: on }); if (on && this.state.joined) this.leave() }
  setHear(hear: boolean) { for (const l of this.links.values()) l.audio.muted = !hear; this.emit({ hear }); this.tell(); if (hear) this.unblock() }
  /** Off means that the browser stops recording, not just that nothing is sent. */
  async setMic(on: boolean) {
    if (on && this.state.held) { this.resume = true; return }
    if (!on) { this.hush(); this.emit({ mic: false, asking: false }); return this.tell() }
    const wish = ++this.wish
    this.emit({ asking: true, error: '' })
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }), track = stream.getAudioTracks()[0]!
      if (wish !== this.wish || !this.state.joined) return stream.getTracks().forEach((t) => t.stop())
      this.track = track
      track.onended = () => { if (this.track === track) void this.setMic(false) }
      try { const ctx = new AudioContext(), node = ctx.createAnalyser(); node.fftSize = 512; ctx.createMediaStreamSource(stream).connect(node); this.meter = { ctx, node, loud: 0 } } catch { /* only shows whether one is heard */ }
      this.send(); this.emit({ mic: true, asking: false }); this.tell()
    } catch (e) {
      if (wish !== this.wish) return
      const name = e instanceof Error ? e.name : ''
      this.emit({ mic: false, asking: false, error: name === 'NotAllowedError' ? 'Trình duyệt chưa cho dùng micro, nên bạn chỉ nghe được. Mở quyền micro cho trang này rồi bật lại.' : name === 'NotFoundError' ? 'Không tìm thấy micro trên máy này. Bạn vẫn nghe được.' : 'Không mở được micro. Có thể ứng dụng khác đang dùng.' })
    }
  }
  /** The game asks for silence, or with '' lets people talk again: a microphone that was on comes back, unless the page is closing. */
  hold(why: string, back = true) {
    if (why === this.state.held) return
    if (why && !this.state.held) this.resume = this.state.mic || this.state.asking
    this.emit({ held: why })
    if (why && (this.state.mic || this.state.asking)) void this.setMic(false)
    if (!why) { if (back && this.resume && this.state.joined) void this.setMic(true); this.resume = false }
  }
  private hush() { this.wish++; this.track?.stop(); this.track = null; void this.meter?.ctx.close().catch(() => undefined); this.meter = null; this.send() }
  private send() { for (const l of this.links.values()) for (const t of l.pc.getTransceivers()) void t.sender.replaceTrack(this.track).catch(() => undefined) }
  /** Starts all connections again. */
  retry() { this.fresh(); this.tell() }
  unblock() { this.emit({ blocked: false }); for (const l of this.links.values()) this.play(l) }
  private play(l: Link) { if (l.audio.srcObject) l.audio.play().catch((e: unknown) => { if (e instanceof Error && e.name === 'NotAllowedError') this.emit({ blocked: true }) }) }

  private listen() {
    if (!this.state.joined) return clearInterval(this.pulse)
    const now = Date.now()
    for (const l of this.links.values()) if ((l.pc.getReceivers()[0]?.getSynchronizationSources?.()[0]?.audioLevel ?? 0) > LOUD) l.loud = now
    if (this.meter) { const d = new Float32Array(512); this.meter.node.getFloatTimeDomainData(d); if (Math.max(...d) > LOUD * 2) this.meter.loud = now }
    this.emit()
  }

  /** About how long a voice takes from mouth to ear, headsets left out: half the way there and back, what the buffer holds, and some 60 ms for packing and playing. */
  private async time() {
    if (!this.state.joined) return clearInterval(this.gauge)
    await Promise.all([...this.links.values()].filter((l) => l.state === 'live').map(async (l) => {
      let way = 0, sum = 0, n = 0
      try { (await l.pc.getStats()).forEach((s: { type: string; nominated?: boolean; currentRoundTripTime?: number; jitterBufferDelay?: number; jitterBufferEmittedCount?: number }) => { if (s.type === 'candidate-pair' && s.nominated) way = (s.currentRoundTripTime ?? 0) * 500; if (s.type === 'inbound-rtp') { sum = s.jitterBufferDelay ?? 0; n = s.jitterBufferEmittedCount ?? 0 } }) } catch { return }
      const more = n - l.heard[1]
      l.delay = more > 0 ? Math.round((way + ((sum - l.heard[0]) / more) * 1000 + 60) / 50) * 50 : 0
      l.heard = [sum, n]
    }))
    this.emit()
  }

  private meet(cards: Card[]) {
    this.cards = cards
    if (this.state.joined) {
      const there = new Set(cards.map((c) => c.id))
      for (const id of [...this.links.keys()]) if (!there.has(id)) this.unlink(id)
      for (const { id } of cards) {
        if (id === this.me) continue
        const call = this.early.get(id)
        if (call) { this.early.delete(id); void this.take(call) }
        else if (!this.links.has(id)) { if (calls(this.me, id)) void this.call(id, 0); else this.link(id, '', 0) }
      }
    }
    this.emit()
  }
  private unlink(id: string) { const l = this.links.get(id); if (!l) return; clearTimeout(l.timer); l.pc.onconnectionstatechange = null; l.pc.ontrack = null; l.pc.close(); l.audio.srcObject = null; this.links.delete(id) }
  private link(id: string, session: string, tries: number): Link {
    const since = this.links.get(id)?.since ?? Date.now()
    this.unlink(id)
    const pc = new RTCPeerConnection(SERVERS), l: Link = { session, pc, audio: new Audio(), state: 'linking', tries, since, timer: undefined, loud: 0, delay: 0, heard: [0, 0] }
    l.audio.muted = !this.state.hear
    pc.ontrack = (e) => { if (gate) try { e.receiver.transform = new RTCRtpScriptTransform(gate) } catch { /* the usual way */ } l.audio.srcObject = new MediaStream([e.track]); this.play(l) }
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') { clearTimeout(l.timer); l.state = 'live'; l.tries = 0; this.emit() }
      if (pc.connectionState === 'failed') this.lost(id, l)
    }
    // Who calls tries again soon; who is called waits as long as the other keeps trying.
    l.timer = setTimeout(() => this.lost(id, l), calls(this.me, id) ? PATIENCE : Math.max(PATIENCE, since + PATIENCE * (TRIES + .5) - Date.now()))
    this.links.set(id, l)
    return l
  }
  private lost(id: string, l: Link) {
    if (this.links.get(id) !== l) return
    clearTimeout(l.timer)
    const was = l.state
    if (calls(this.me, id)) { if (l.tries + 1 < TRIES) return void this.call(id, l.tries + 1); l.state = 'failed' }
    else if (was === 'live') { l.state = 'linking'; l.since = Date.now(); l.timer = setTimeout(() => this.lost(id, l), PATIENCE * TRIES) }
    else l.state = 'failed'
    this.emit()
  }
  private post(to: string, session: string, kind: Signal['kind'], pc: RTCPeerConnection) {
    void this.channel?.send({ type: 'broadcast', event: 'signal', payload: { from: this.me, to, session, kind, sdp: pc.localDescription!.sdp } satisfies Signal })
    if (pc.iceGatheringState !== 'complete') pc.addEventListener('icecandidate', ({ candidate: c }) => { if (c?.candidate) void this.channel?.send({ type: 'broadcast', event: 'signal', payload: { from: this.me, to, session, kind: 'way', sdp: c.candidate } satisfies Signal }) })
  }
  private async call(id: string, tries: number) {
    const l = this.link(id, rid(), tries)
    try {
      void l.pc.addTransceiver('audio', { direction: 'sendrecv' }).sender.replaceTrack(this.track)
      await l.pc.setLocalDescription(await l.pc.createOffer()); await gathered(l.pc)
      if (this.links.get(id) === l) this.post(id, l.session, 'offer', l.pc)
    } catch { /* closed meanwhile, or tried again when its time is up */ }
    this.emit()
  }
  private async take(s: Signal) {
    if (s.to !== this.me || !this.state.joined) return
    // Only people everybody can see in the list are let in.
    if (!this.cards.some((c) => c.id === s.from)) { if (s.kind === 'offer' && this.early.size < 20) this.early.set(s.from, s); return }
    try {
      if (s.kind === 'way') { const l = this.links.get(s.from); if (l?.session === s.session) await l.pc.addIceCandidate({ candidate: s.sdp, sdpMid: '0', sdpMLineIndex: 0 }); return }
      if (s.kind === 'answer') { const l = this.links.get(s.from); if (l?.session === s.session && l.pc.signalingState === 'have-local-offer') await l.pc.setRemoteDescription({ type: 'answer', sdp: s.sdp }); return }
      if (calls(this.me, s.from) || this.links.get(s.from)?.session === s.session) return
      const l = this.link(s.from, s.session, 0)
      await l.pc.setRemoteDescription({ type: 'offer', sdp: s.sdp })
      const t = l.pc.getTransceivers()[0]
      if (t) { t.direction = 'sendrecv'; void t.sender.replaceTrack(this.track) }
      await l.pc.setLocalDescription(await l.pc.createAnswer()); await gathered(l.pc)
      if (this.links.get(s.from) === l) this.post(s.from, s.session, 'answer', l.pc)
    } catch { /* a broken message; the caller tries again */ }
  }
}
export const voice = new Voice()
export const useVoice = () => useSyncExternalStore(voice.subscribe, voice.get)
