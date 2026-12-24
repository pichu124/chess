# Vượt Tường (Quoridor-style) as the third game: first round

**Why.** The owner wants a foreign board game in the app and said "thử" (try it): get it playable soon, then decide whether puzzles are worth making. Approved in chat on 2026-12-24.

**Goals.** Learn it in a minute, play the machine, play a friend by link. Same quality on a phone as chess and xiangqi. Nothing changes for the two existing games.

**Not in this round.** Puzzles, daily puzzle, game analysis, four players, ratings.

**Name.** "Vượt Tường". The working name "Cờ Tường" is one accent away from "Cờ tướng" and shares its address, so it is not used. The product name Quoridor and its artwork or rulebook text appear nowhere in the app.

## Rules
- 9x9 cells. Xanh starts on e1 and heads for row 9, Cam starts on e9 and heads for row 1. Xanh moves first. 10 walls each.
- A turn is one pawn step (up, down, left, right) or one wall. A wall covers two cells' length and lies between cells; walls may not overlap or cross.
- Facing pawns: jump straight over; if a wall or the edge is behind the other pawn, step diagonally beside it.
- A wall may never cut either pawn off from its goal row.
- First to the far row wins. The same position with the same side to move three times is a draw (our addition, so a game cannot run forever).

## On screen
- Tap a lit cell to move. Tap a gap to preview a wall, tap the preview to turn it, drag to slide it, then press "Đặt tường". An impossible wall shows red and says why.
- Each player's bar shows walls left. Goal rows are tinted in their owner's colour.
- "Học chơi": four interactive steps (step, wall, jump, never seal off).
- Machine: Dễ, Vừa, Khá, Khó, Rất khó. "Luyện tập" has hints, undo and blunder warnings; "Đấu thật" has none. No rating; the profile counts wins per level.
- Own colours (sky and brick) and own mascot (a brick). The two-way switch in the header becomes a list of games.

## Approaches considered
1. **Plug into the shared sport layer, own small engine in a worker (chosen).** Rooms, clocks, profile and layout come for free; no download; works in every browser.
2. Separate mini app: no risk to the others, but every shared screen is written twice.
3. A ready-made Quoridor engine: none found that is maintained, small and licence-compatible enough to be worth it.
