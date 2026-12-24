# Vượt Tường for four

**Why.** The game is made for playing with friends, and friends often come in threes and fours. Approved on 2026-12-24, including one new table on Supabase.

**Not in this round.** Puzzles, analysis and saved history for four players; teams of two; passing one phone around.

## Rules
- Seats clockwise from the bottom: Xanh (e1, to row 9), Tím (a5, to column i), Cam (e9, to row 1), Hồng (i5, to column a). A random seat starts. First to reach the far edge wins; the four corners count for both edges they touch.
- Five walls each. A wall may not cut off anyone still playing.
- Jump over one neighbouring pawn. If a wall, the edge or another pawn is right behind it, step to its side instead. Never over two pawns.
- Someone boxed in with no wall left passes. The same position three times is a draw.
- Whoever leaves is taken off the board; their walls stay. The last one left wins.

## Playing
- Everyone sees their own pawn at the bottom, going up.
- Against three machines: levels Dễ, Vừa, Khó, checked by self-play. Time per turn or no limit, take back a move.
- With friends: one link, up to four people. The host starts whenever they like; machines take the empty seats.
- 30, 60 or 120 seconds per turn. Out of time: the app takes one step along the shortest way. Twice in a row: out of the game. Against machines the game waits for the person instead.

## Approaches
1. Own rules, machine, table and pages for four, sharing the drawing and touch handling of the board (chosen): chess and xiangqi rooms are not touched.
2. Turn the two-player code into code for any number: less repetition, but it changes rooms people are using.
3. Three machines only, rooms later: quickest, but not for friends.

## How the room works
- `private.four_rooms`, reached only through `four_*` functions. Codes have nine characters starting with 4, so a code typed anywhere leads to the right page. Address: `/vuot-tuong/phong/4…`.
- `moves` holds steps, walls, `pass` and `-0`…`-3` for a seat that left. The server knows the turn order, who left, who holds which seat, and the time. It does not know the rules of walking; browsers check each other's moves, as in the other rooms.
- A machine's move is worked out in a player's browser: the first person still playing sends it, the others only step in when nothing comes. The server takes the first and ignores repeats.
- Playing again: whoever presses first opens a new room, the others are shown a button to join it.

## Plan
- [x] Rules (`walls4.ts`) with tests
- [x] Machine (`walls4Bot.ts`), three levels checked by self-play
- [x] Board shared by two and four, rabbit and pig, against three machines
- [x] Rooms: table, functions, tests; then the pages
- [x] Browser scenarios, phone screenshots, README, review
