# Cờ caro, and rounds 2 to 4 of the wish list

**Why.** The owner asked for caro "with the same requirements as the other games", plus three things from the list offered in chat: more fun with friends, finishing the table for four, deeper training. Everything below was in that list or follows from what the other games already have; choices marked *(call)* are ours and easy to change.

## 1. Cờ caro
- 15×15 cells on squared notebook paper. X (red ink) moves first, O (blue ink) second.
- **Rule *(call)*: the one people know in Vietnam.** Five in a row wins unless the other side blocks both ends. Six or more always win. The edge of the paper does not block. A full board is a draw.
- Same as the other games: machine (five named levels, training and match), friend rooms, puzzles (training, daily, timed, mistakes, themes), analysis, profile, a short interactive lesson.
- Fingers: a tap shows a pencil mark first, a second tap (or the button) plays it, because cells on a phone are small. A mouse plays at once.
- **Puzzles are proven.** "Win in N moves": exactly one move wins within N against every defence, at every step. "Save the game": exactly one move stops a forced loss. Longer wins that a solver finds do not count, as in "mate in N".

### Approaches
1. Own engine and own puzzles in the shared sport layer (chosen): no download, same pages, exact rule.
2. A ready-made gomoku engine: strong ones exist (Rapfi, GPL) but need a multi-megabyte download and do more than a five-level machine needs.

## 2. Friends
- Ready-made phrases and faces, sent as a number: nobody can type anything, so nothing has to be moderated. Shown as a bubble by the player's bar; can be muted. Also at the table for four.
- Wins and losses per friend, across games. A friend is recognised by a one-way code made from their seat token, so changing the name does not split the record. Older games are matched by name.
- A link for watching: a running game can already be watched; the link makes it reachable and never takes a seat. Watchers follow a rematch.

## 3. Table for four
- Finished games are kept in the profile and can be stepped through.
- Two against two: partners sit across. A side wins when either partner is home. In a room people can change seats before the start. The machine helps its partner.

## 4. Training
- "Ván của bạn": positions from the person's own games where they went wrong and the engine knows clearly better. Moves that are nearly as good count as right.
- Lessons for chess and xiangqi: openings and endings, a few moves each, played on the board with a line of explanation per move. Every line is checked by the engines.

## Server
One migration, additive: caro in `private.rooms`, phrases in both kinds of rooms, the rival's code, teams for four. Rooms already open and pages opened before the change keep working.

## Plan
- [x] Caro rules, engine, levels, with tests
- [x] Caro board, lesson, pages
- [x] Caro puzzles
- [x] Friends: phrases, record, watching
- [x] Four: saved games, two against two
- [x] Training: own games, lessons
- [x] Browser scenarios, phone screenshots, README, review
