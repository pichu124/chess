# Vượt Tường, round 2: puzzles, a daily puzzle, game analysis

**Why.** Round 1 let people play. This round gives Vượt Tường what the other two games already have, as offered when round 1 was agreed.

**Not in this round.** Four players, a rating for games against the machine, positions with many walls in hand.

## Puzzles
- There is no collection for this game, so ours is made: walls as they stand late in a machine game, pawns and walls in hand set anew, at most two walls each.
- **A puzzle has exactly one winning move at every step of the solver.** `scripts/walls/solve.mjs` proves it: the move wins against every legal answer, and after every other legal move the rival provably wins. Unproven positions are thrown away.
- The puzzle ends with the last move that takes thought. If the goal is still some steps away, the app says who needs how many.
- Difficulty: how often the five machine levels find the whole solution, spread over the same scale as the other games. It orders puzzles; it is not a measured rating.
- Themes: moves to win (2–3, 4–5, more) and ideas (a wall that decides, keeping your walls for later, choosing the right way, a jump, winning from behind, stopping a runner at the last moment).
- Same files, pages and progress as the other games: training, daily, timed, mistakes, themes.
- Both players' steps to go and walls left are shown with the board, since a puzzle cannot be read without them.
- First hint: walk or build. Second: the move.

## Analysis
- The machine search can return its best few moves. Scores are in steps to the goal, plus something for walls in hand and for having the move. The winning-chance curve is the one the other games use: fitted on 132 machine games of this game it came out nearly the same (`scripts/walls/curve.mjs`).
- No opening names. A game can be copied as a move list and pasted back.

## Approaches
1. Prove every puzzle (chosen): small collection, no wrong answers.
2. Trust the strong level's opinion: many more puzzles, some with a second or wrong solution.
3. Hand-made puzzles: a few dozen at most.

## Screens
Vượt Tường gets the same five tabs as the others. The lesson moves to its home page, first for newcomers, and stays linked from the puzzle page.

## Plan
- [x] Solver, generator, difficulty and files, with tests
- [x] Search: several lines, moves to the end; engine and win curve, with tests
- [x] Study for Vượt Tường; puzzle, home, profile, navigation, play pages
- [x] Analysis page, reading and writing games
- [x] Browser scenarios, phone screenshots, README, review
