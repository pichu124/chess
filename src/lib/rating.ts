export const START_RATING = 1200

export const expected = (own: number, opponent: number) => 1 / (1 + 10 ** ((opponent - own) / 400))

/** Elo update that moves fast for the first 30 results, then settles. */
export function updateRating(own: number, opponent: number, score: number, played: number): number {
  const k = played < 30 ? 40 : 20
  return Math.max(100, Math.round(own + k * (score - expected(own, opponent))))
}
