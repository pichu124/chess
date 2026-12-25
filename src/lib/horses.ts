/** Cá ngựa: up to four stables, one die, 56 squares around the board and six steps up to each stable's door. */
export type Side = 0 | 1 | 2 | 3
export const SIDES: Side[] = [0, 1, 2, 3]
export const SIDE_NAMES = ['Đỏ', 'Vàng', 'Xanh lá', 'Xanh dương'] as const
/** Where one horse is, counted from its own start: -1 in the stable, 0 to 55 around the board, 56 to 61 on steps 1 to 6. */
export type Spot = number
export const STABLE = -1, DOOR = 55, TOP = 61, RING = 56
/** One roll as rooms and saved games keep it: the die, then the horse that moved or '-'. */
export type Turn = string

/** The square of the ring a horse stands on, the same number for every side; null when it is on none. */
export const square = (side: number, at: Spot) => (at >= 0 && at <= DOOR ? (side * 14 + at) % RING : null)
export const goesOut = (die: number) => die === 1 || die === 6
/** A one or a six is worth another roll. */
export const rollsAgain = goesOut

export interface Step { horse: number; from: Spot; to: Spot; kicked: { side: Side; horse: number } | null }
export class Race {
  /** at[side][horse] */
  at: Spot[][]
  side: Side
  winner: Side | null = null
  readonly plays: readonly boolean[]
  readonly horses: number
  constructor(plays: readonly boolean[], horses: number, first: Side) {
    this.plays = plays; this.horses = horses
    this.at = SIDES.map(() => Array<Spot>(horses).fill(STABLE))
    this.side = first
  }
  private on(sq: number) {
    for (const s of SIDES) if (this.plays[s]) for (let h = 0; h < this.horses; h++) if (square(s, this.at[s]![h]!) === sq) return { side: s, horse: h }
    return null
  }
  /** Where this horse goes with this die, or null when it may not. */
  step(horse: number, die: number): Step | null {
    const mine = this.at[this.side]!, from = mine[horse]!
    let to: Spot
    if (from === STABLE) { if (!goesOut(die)) return null; to = 0 }
    else if (from < DOOR) to = from + die
    // From the door the die names the step; on the steps only the next number moves a horse up one.
    else if (from === DOOR) to = DOOR + die
    else { if (die !== from - DOOR + 1) return null; to = from + 1 }
    if ((from < DOOR && to > DOOR) || to > TOP) return null
    if (from >= DOOR) return mine.some((x, i) => i !== horse && x > from && x <= to) ? null : { horse, from, to, kicked: null }
    // Nobody jumps over a horse, one's own or another's.
    if (from !== STABLE) for (let x = from + 1; x < to; x++) if (this.on(square(this.side, x)!)) return null
    const there = this.on(square(this.side, to)!)
    return there?.side === this.side ? null : { horse, from, to, kicked: there }
  }
  /** The moves this die allows. Horses still in the stable are all the same, so one of them stands for all. */
  steps(die: number): Step[] {
    const mine = this.at[this.side]!
    return mine.flatMap((x, h) => (x === STABLE && mine.indexOf(STABLE) !== h ? [] : this.step(h, die) ?? []))
  }
  /** Plays a whole roll and returns what moved. */
  play(turn: Turn): Step | null {
    const die = Number(turn[0]), can = this.steps(die)
    const s = turn[1] === '-' ? null : can.find((x) => x.horse === Number(turn[1])) ?? null
    if (!/^[1-6][-0-3]$/.test(turn) || this.winner !== null || (s ? false : turn[1] !== '-' || can.length > 0)) throw new Error('Illegal turn')
    if (s) {
      this.at[this.side]![s.horse] = s.to
      if (s.kicked) this.at[s.kicked.side]![s.kicked.horse] = STABLE
      if (this.isHome(this.side)) { this.winner = this.side; return s }
    }
    if (!rollsAgain(die)) this.side = this.next()
    return s
  }
  next(): Side { for (let i = 1; i < 4; i++) { const s = (this.side + i) % 4; if (this.plays[s]) return s as Side } return this.side }
  /** All horses on the highest steps: 6, 5, 4 and 3 for four of them. */
  isHome(side: Side) { return this.at[side]!.every((x) => x > TOP - this.horses) }
  /** How far a side has come, for the places behind the winner. */
  far(side: Side) { return this.at[side]!.reduce((n, x) => n + x + 1, 0) }
  /** Everybody who played, best first. */
  places(): Side[] { return SIDES.filter((s) => this.plays[s]).sort((a, b) => Number(b === this.winner) - Number(a === this.winner) || this.far(b) - this.far(a) || a - b) }
}
export interface Rules { plays: readonly boolean[]; horses: number; first: Side }
export function replayRace(turns: readonly Turn[], r: Rules): Race {
  const race = new Race(r.plays, r.horses, r.first)
  for (const t of turns) race.play(t)
  return race
}

export const RACE_LEVELS = [{ value: 1, label: 'Hiền, ít khi đá' }, { value: 2, label: 'Khôn, hay đá' }]
/** What a machine thinks of a move. The server counts the same way for the machines in its rooms. */
export function worth(race: Race, s: Step, level: number): number {
  const danger = (at: Spot) => {
    const sq = square(race.side, at)
    if (sq === null) return 0
    let n = 0
    for (const o of SIDES) if (race.plays[o] && o !== race.side) for (const x of race.at[o]!) {
      const there = square(o, x), gap = there === null ? 0 : (sq - there + RING) % RING
      // Whoever would have to pass their own door cannot reach us.
      if (gap >= 1 && gap <= 6 && x + gap <= DOOR) n++
    }
    return n
  }
  let v = s.to - Math.max(0, s.from)
  if (s.kicked) v += level === 1 ? -200 : 60 + race.at[s.kicked.side]![s.kicked.horse]!
  if (s.from === STABLE) v += 45
  else if (s.from >= DOOR) v += 20
  else if (s.to === DOOR) v += 40
  if (level > 1) v += danger(Math.max(0, s.from)) * (s.from === STABLE ? 0 : 10 + (s.from >> 1)) - danger(s.to) * (10 + (s.to >> 1))
  return v
}
export function chooseStep(race: Race, die: number, level: number): Step | null {
  let best: Step | null = null, top = -Infinity
  for (const s of race.steps(die)) { const v = worth(race, s, level); if (v > top) { top = v; best = s } }
  return best
}
export const turnOf = (die: number, s: Step | null): Turn => `${die}${s ? s.horse : '-'}`
/** An even roll of a die that nobody can guess beforehand. */
export function rollDie(): number {
  const b = new Uint8Array(1)
  do crypto.getRandomValues(b); while (b[0]! >= 252)
  return (b[0]! % 6) + 1
}
