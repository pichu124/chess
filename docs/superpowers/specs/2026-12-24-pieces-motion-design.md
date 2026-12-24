# New pieces and motion

Approved from an interactive preview ("bộ tròn"). Goal: the three games look like one set of wooden toys, and every move shows what happened.

**Pieces.** Chess: an own round set (drafted with Gemini, redrawn), replacing cburnett. Xiangqi: discs with thickness and engraved characters, Vietnamese names still selectable. Vượt Tường: Xanh wears a cap, Cam has cat ears, so they differ by shape as well as colour.

**Motion** (0.2 to 0.35 s, never blocks input): pieces slide; knights and horses hop; a cannon flies over its screen, which dips; a captured piece tips over and fades; a checked king shakes once, a mated one falls; pawns hop, or jump over the rival who ducks; bricks drop into place; a refused wall shakes; the winner jumps at the goal. A piece dropped by dragging does not hop. With reduced motion all of it is off and the end states stay.

**Interface.** Captured pieces beside each name (chess, xiangqi), the side to move is highlighted, the person also has a mascot, the chess board gets a thick frame like the other two.

**Left out:** screen shake, particles on captures, a choice of old pieces, sound changes.

**Approaches.** (1) CSS on the classes chessground already sets while a piece moves or fades, and on classes our own boards derive from two consecutive positions: chosen, moves and saved games are untouched. (2) An own chess board: far more risk. (3) An animation library: weight for nothing.

## Plan
- [x] `src/assets/pieces/*.svg` + `src/pieces.css`; `Rules.taken(pos, by)` with tests
- [x] `src/lib/xqMotion.ts` (`follow(before, pos, nextId, dropped)`) with tests; XiangqiBoard, PieceFace
- [x] WallsBoard: Runner, bricks, motion; styles
- [x] PlayerBar: captured pieces, turn, mascot; chess frame
- [ ] Unit, browser scenarios (including reduced motion), phone screenshots, review
