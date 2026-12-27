// Stands in for the live channels of Supabase, for pages that ask for it: who is there, and messages to everyone else.
// Only for talking: rooms are refused, so that they go on polling.
const text = new TextDecoder(), bytes = new TextEncoder()
export function fakeRealtime() {
  const socks = new Set()
  let n = 0
  const everyone = (topic) => [...socks].filter((s) => s.topics.has(topic))
  const leave = (me, topic) => {
    const meta = me.topics.get(topic)
    me.topics.delete(topic)
    if (meta) for (const s of everyone(topic)) s.send(topic, 'presence_diff', { joins: {}, leaves: { [me.key]: { metas: [meta] } } })
  }
  return async (context) => context.routeWebSocket(/realtime\/v1\/websocket/, (ws) => {
    const me = { key: `k${++n}`, topics: new Map(), send: (topic, event, payload) => ws.send(JSON.stringify([null, null, topic, event, payload])), ws }
    socks.add(me)
    ws.onClose(() => { for (const t of [...me.topics.keys()]) leave(me, t); socks.delete(me) })
    ws.onMessage((raw) => {
      if (typeof raw !== 'string') {
        const [, j, r, t, e, m] = raw, at = 7 + j + r, topic = text.decode(raw.subarray(at, at + t)), event = raw.subarray(at + t, at + t + e), body = raw.subarray(at + t + e + m)
        for (const s of everyone(topic)) if (s !== me) s.ws.send(Buffer.concat([Buffer.from([4, t, e, 0, 1]), bytes.encode(topic), event, body]))
        return
      }
      const [join, ref, topic, event, payload] = JSON.parse(raw)
      if (!topic.startsWith('realtime:voice:') && topic !== 'phoenix') return ws.send(JSON.stringify([join, ref, topic, 'phx_reply', { status: 'error', response: { reason: 'refused' } }]))
      if (event === 'phx_join') me.topics.set(topic, null)
      ws.send(JSON.stringify([join, ref, topic, 'phx_reply', { status: 'ok', response: event === 'phx_join' ? { postgres_changes: [] } : {} }]))
      if (event === 'phx_join') me.send(topic, 'presence_state', Object.fromEntries(everyone(topic).filter((s) => s.topics.get(topic)).map((s) => [s.key, { metas: [s.topics.get(topic)] }])))
      if (event === 'phx_leave') leave(me, topic)
      if (event === 'presence') {
        const old = me.topics.get(topic), now = payload.event === 'track' ? { ...payload.payload, phx_ref: String(++n), ...(old ? { phx_ref_prev: old.phx_ref } : {}) } : null
        me.topics.set(topic, now)
        for (const s of everyone(topic)) s.send(topic, 'presence_diff', { joins: now ? { [me.key]: { metas: [now] } } : {}, leaves: old ? { [me.key]: { metas: [old] } } : {} })
      }
    })
  })
}
