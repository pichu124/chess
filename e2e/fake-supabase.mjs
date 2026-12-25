// Stands in for Supabase in tests: the real migration on PGlite behind the same RPC URLs.
// Live signals are not offered, so the app also proves it works on polling alone.
import { readFileSync, readdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { PGlite } from '@electric-sql/pglite'

export async function startFake(port) {
  const db = new PGlite()
  await db.exec('create role anon; create role authenticated; grant usage on schema public to anon, authenticated;')
  const folder = new URL('../supabase/migrations/', import.meta.url)
  for (const f of readdirSync(folder).sort()) await db.exec(readFileSync(new URL(f, folder), 'utf8'))
  await db.exec('set role anon')
  /** The room whose requests get no answer; the scenarios share this server, so it never goes away for all. */
  const state = { down: '' }
  const server = createServer(async (req, res) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' }
    if (req.method === 'OPTIONS') return res.writeHead(204, headers).end()
    const fn = /^\/rest\/v1\/rpc\/(\w+)$/.exec(req.url)?.[1]
    if (!fn) return res.writeHead(404, headers).end('{}')
    let body = ''
    for await (const c of req) body += c
    if (state.down && body.includes(state.down)) return req.socket.destroy()
    const args = Object.entries(JSON.parse(body))
    const list = args.map(([k], i) => `${k} => $${i + 1}`).join(', ')
    try {
      const { rows } = await db.query(`select public.${fn}(${list}) as r`, args.map(([, v]) => v))
      res.writeHead(200, headers).end(JSON.stringify(rows[0].r))
    } catch (e) {
      res.writeHead(400, headers).end(JSON.stringify({ message: e.message, code: 'P0001' }))
    }
  })
  await new Promise((r) => server.listen(port, r))
  /** Changes the database as its owner, to move time or set up a position. */
  const admin = (sql, args) => db.transaction(async (tx) => { await tx.query('reset role'); await tx.query(sql, args); await tx.query('set role anon') })
  /** How many rolls a room of Cá ngựa has seen. */
  const count = (id) => db.transaction(async (tx) => { await tx.query('reset role'); const { rows } = await tx.query('select cardinality(turns) as n from private.horse_rooms where id = $1', [id]); await tx.query('set role anon'); return rows[0].n })
  return { state, admin, count, close: () => server.close() }
}
