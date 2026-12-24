/** Ready-made phrases. Rooms carry only the number, so nobody can write anything of their own.
 *  Pages of different ages meet in one room: numbers keep their meaning, new ones go at the end. */
export type Mood = 'happy' | 'joy' | 'oops' | 'think'
export interface Phrase { code: number; text: string; mood?: Mood }
export const PHRASES: readonly Phrase[] = [
  { code: 0, text: 'Chào bạn!' }, { code: 1, text: 'Hay quá!' }, { code: 2, text: 'Nhanh lên nào!' }, { code: 3, text: 'Để mình nghĩ' },
  { code: 4, text: 'Ối, nhầm rồi' }, { code: 5, text: 'Căng đấy!' }, { code: 6, text: 'Cảm ơn nhé' }, { code: 7, text: 'Ván nữa nhé?' },
]
export const FACES: readonly Phrase[] = [
  { code: 16, text: 'cười to', mood: 'joy' }, { code: 17, text: 'vui', mood: 'happy' }, { code: 18, text: 'suy nghĩ', mood: 'think' }, { code: 19, text: 'méo mặt', mood: 'oops' },
]
const ALL = new Map([...PHRASES, ...FACES].map((p) => [p.code, p]))
export const phraseOf = (code: number) => ALL.get(code)

/** What a room says was said: `n` counts up, `by` is the seat, `age` in milliseconds. */
export interface Said { n: number; by: string; code: number; age: number }
export interface Shown { n: number; code: number; until: number }
/** How long a bubble stays. Someone polling slowly still gets the whole of it. */
export const STAY = 5000

/** Adds what is new since `seen` to the bubbles on screen, one per seat. */
export function hear(shown: Readonly<Record<string, Shown>>, said: readonly Said[], seen: number, now: number): { shown: Record<string, Shown>; seen: number } {
  const next: Record<string, Shown> = {}
  for (const [by, s] of Object.entries(shown)) if (s.until > now) next[by] = s
  for (const s of said) {
    if (s.n <= seen) continue
    seen = s.n
    if (phraseOf(s.code)) next[s.by] = { n: s.n, code: s.code, until: now + STAY }
  }
  return { shown: next, seen }
}
