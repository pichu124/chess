import { winFor } from './game'
import type { GameRecord } from './store'

export interface Friend { key: string; name: string; won: number; lost: number; drawn: number; last: string }
/** What a room calls someone who left the name empty. */
const NAMELESS = new Set(['', 'Trắng', 'Đen', 'Đỏ', 'Xanh', 'Cam', 'X', 'O', 'Tre', 'Sen', 'Đêm', 'Ngày'])
const rivalIn = (g: GameRecord) => { const n = (g.me === 'w' ? g.black : g.white).trim(); return NAMELESS.has(n) ? '' : n }
const plain = (name: string) => name.toLocaleLowerCase('vi')

/** Wins and losses against each friend over all games, last played first. A friend is known by the code the two of
 *  you share, whatever name they used. Games from before there was such a code count for whoever has that name. */
export function friendsOf(...lists: GameRecord[][]): Friend[] {
  const games = lists.flat().filter((g) => g.kind === 'friend').sort((a, b) => (a.at < b.at ? 1 : -1))
  const byKey = new Map<string, Friend>(), byName = new Map<string, Friend>()
  const add = (f: Friend, g: GameRecord) => { if (g.result === '1/2-1/2') f.drawn++; else if (g.result === winFor(g.me)) f.won++; else f.lost++ }
  const open = (key: string, g: GameRecord) => { const f = { key, name: rivalIn(g), won: 0, lost: 0, drawn: 0, last: g.at }; byKey.set(key, f); return f }
  for (const g of games) {
    if (!g.pair) continue
    const f = byKey.get(g.pair) ?? open(g.pair, g), name = rivalIn(g)
    // Their newest name is shown; the older ones still lead to them.
    if (!f.name) f.name = name
    if (name && !byName.has(plain(name))) byName.set(plain(name), f)
    add(f, g)
  }
  for (const g of games) {
    if (g.pair) continue
    const name = plain(rivalIn(g)), f = byName.get(name) ?? open(`name:${name}`, g)
    byName.set(name, f)
    if (g.at > f.last) f.last = g.at
    add(f, g)
  }
  return [...byKey.values()].sort((a, b) => (a.last < b.last ? 1 : -1))
}
export const tally = (f: Pick<Friend, 'won' | 'lost' | 'drawn'>) => `${f.won} thắng, ${f.lost} thua${f.drawn ? `, ${f.drawn} hòa` : ''}`
