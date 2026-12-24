// How hard a puzzle looks, on the scale of Lichess ratings.
// There are no solving records for these positions, so the weights were fitted on 1,000 Lichess
// chess puzzles (rated by real solvers) using features that exist in both games. On 400 puzzles
// kept aside the estimate correlates 0.64 with the true rating: good for ordering, not exact.
const MEAN = 1779
/** A fit pulls towards the average; this restores the spread of real ratings. */
const SPREAD = 1.5

export function difficulty({ moves, mate, settle, legal, cap, chk }) {
  const steps = moves.length / 2
  const raw = 1634.5 + (steps === 1 ? -344.4 : steps === 2 ? -385.4 : steps >= 4 ? 202.6 : 0) - (mate ? 213.7 : 0) - (mate && steps === 1 ? 344.4 : 0)
    + 5 * settle[0] - 1.4 * Math.max(...settle) + 169 * Math.log(legal[0]) - (cap ? 72.8 : 0) - (chk ? 271.8 : 0)
  return Math.round(Math.min(2699, Math.max(500, MEAN + (raw - MEAN) * SPREAD)))
}
