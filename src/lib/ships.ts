/** Bắn tàu: two seas of ten by ten. A cell is y * 10 + x; a ship is its first cell * 2, plus 1 when it stands upright. */
export const SIDE = 10
export const CELLS = SIDE * SIDE
export const LENGTHS = [5, 4, 3, 3, 2] as const
export const SHIP_NAMES = ['Tàu sân bay', 'Thiết giáp hạm', 'Tàu tuần dương', 'Tàu ngầm', 'Tàu tuần tra'] as const
/** One code for each of the five ships. */
export type Fleet = number[]
export interface Shot { cell: number; hit: boolean }
/** One player's waters, as somebody may see them. */
export interface Sea {
  /** What was fired at them, oldest first. */
  shots: Shot[]
  /** Where each ship lies, for those that are known: all of one's own, and of others the ones that went down. */
  ships: (number | null)[]
  sunk: boolean[]
}
export const seaName = (c: number) => 'ABCDEFGHIJ'[c % SIDE]! + (Math.floor(c / SIDE) + 1)

/** The cells a ship covers, or none where it would stick out of the sea. */
export function cellsOf(ship: number, code: number): number[] {
  const n = LENGTHS[ship]!, c = code >> 1, up = code & 1
  if (!Number.isInteger(code) || code < 0 || code >= 2 * CELLS || (up ? Math.floor(c / SIDE) : c % SIDE) + n > SIDE) return []
  return Array.from({ length: n }, (_, i) => c + i * (up ? SIDE : 1))
}
export function fits(fleet: readonly (number | null)[], ship: number, code: number): boolean {
  const cells = cellsOf(ship, code)
  return cells.length > 0 && !fleet.some((other, i) => i !== ship && other !== null && cellsOf(i, other).some((c) => cells.includes(c)))
}
export const isFleet = (f: unknown): f is Fleet => Array.isArray(f) && f.length === LENGTHS.length && f.every((code, i) => fits(f as Fleet, i, code as number))

/** The free place nearest to the one asked for. */
export function nearest(fleet: Fleet, ship: number, code: number): number {
  const at = code >> 1, x = at % SIDE, y = Math.floor(at / SIDE)
  let best = fleet[ship]!, far = Infinity
  for (let c = 0; c < CELLS; c++) {
    const d = (c % SIDE - x) ** 2 + (Math.floor(c / SIDE) - y) ** 2
    if (d < far && fits(fleet, ship, c * 2 + (code & 1))) { far = d; best = c * 2 + (code & 1) }
  }
  return best
}
/** Turns a ship about its middle, or as near to that as there is room. */
export function turn(fleet: Fleet, ship: number): Fleet {
  const code = fleet[ship]!, half = Math.floor((LENGTHS[ship]! - 1) / 2), up = code & 1, c = code >> 1
  const x = Math.max(0, c % SIDE + (up ? -half : half)), y = Math.max(0, Math.floor(c / SIDE) + (up ? half : -half))
  return fleet.map((v, i) => (i === ship ? nearest(fleet, ship, (y * SIDE + x) * 2 + (up ? 0 : 1)) : v))
}
export function randomFleet(random: () => number = Math.random): Fleet {
  const fleet: (number | null)[] = LENGTHS.map(() => null)
  for (let i = 0; i < LENGTHS.length; i++) {
    const free = Array.from({ length: 2 * CELLS }, (_, code) => code).filter((code) => fits(fleet, i, code))
    fleet[i] = free[Math.floor(random() * free.length)]!
  }
  return fleet as Fleet
}

/** What a fleet looks like after some shots. `mine`: seen by its owner, who knows where everything is. */
export function seaOf(fleet: Fleet, cells: readonly number[], mine: boolean): Sea {
  const all = new Set(fleet.flatMap((code, i) => cellsOf(i, code))), shot = new Set(cells)
  const sunk = fleet.map((code, i) => cellsOf(i, code).every((c) => shot.has(c)))
  return { shots: cells.map((cell) => ({ cell, hit: all.has(cell) })), ships: fleet.map((code, i) => (mine || sunk[i] ? code : null)), sunk }
}
export const lost = (s: Sea) => s.sunk.every(Boolean)
/** The ship that the last shot sent down. */
export function justSunk(s: Sea): number | null {
  const last = s.shots.at(-1)
  const i = last?.hit ? s.ships.findIndex((code, n) => s.sunk[n] && code !== null && cellsOf(n, code).includes(last.cell)) : -1
  return i < 0 ? null : i
}

export const SHIP_LEVELS = [{ value: 1, label: 'Dễ' }, { value: 2, label: 'Vừa' }, { value: 3, label: 'Khó' }]
/** Where the machine fires. It knows no more than a person would: the shots so far and the ships that went down. */
export function aim(sea: Sea, level: number, random: () => number = Math.random): number {
  const pick = (l: number[]) => l[Math.floor(random() * l.length)]!
  const shot = new Set(sea.shots.map((s) => s.cell)), down = new Set(sea.ships.flatMap((code, i) => (sea.sunk[i] && code !== null ? cellsOf(i, code) : [])))
  const free = Array.from({ length: CELLS }, (_, c) => c).filter((c) => !shot.has(c))
  /** Hits on ships that are still afloat. */
  const open = sea.shots.filter((s) => s.hit && !down.has(s.cell)).map((s) => s.cell), hot = new Set(open)
  const beside = (c: number) => [c % SIDE ? c - 1 : -1, c % SIDE < SIDE - 1 ? c + 1 : -1, c - SIDE, c + SIDE].filter((x) => x >= 0 && x < CELLS)
  if (level < 3) {
    const near = open.flatMap(beside).filter((c) => !shot.has(c))
    if (level === 1) return near.length && random() < 0.55 ? pick(near) : pick(free)
    // Two hits in a row point along the ship.
    const along = open.flatMap((c) => beside(c).filter((n) => hot.has(n)).map((n) => 2 * c - n)).filter((c) => near.includes(c))
    if (along.length) return pick(along)
    if (near.length) return pick(near)
    // Every ship covers a cell of either colour of a chequered sea, so half of the cells will do.
    const dark = free.filter((c) => (c % SIDE + Math.floor(c / SIDE)) % 2 === 0)
    return pick(dark.length ? dark : free)
  }
  // Counts in how many ways the ships still afloat can lie over each cell.
  const w = new Array<number>(CELLS).fill(0)
  LENGTHS.forEach((_, i) => {
    if (sea.sunk[i]) return
    for (let code = 0; code < 2 * CELLS; code++) {
      const cells = cellsOf(i, code)
      if (!cells.length || cells.some((c) => down.has(c) || (shot.has(c) && !hot.has(c)))) continue
      const n = cells.filter((c) => hot.has(c)).length
      if (open.length && !n) continue
      for (const c of cells) if (!shot.has(c)) w[c]! += 12 ** n
    }
  })
  const top = Math.max(...free.map((c) => w[c]!))
  return pick(free.filter((c) => w[c] === top))
}
