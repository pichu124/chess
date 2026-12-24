# Vượt Tường Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A playable third game: lesson, bot with five levels, friend rooms.
**Architecture:** `Walls` implements `Pos`; `wallsRules` implements `Rules`; a `WALLS` sport plugs into the existing screens. Search is pure TypeScript in a module worker behind the same `play`/`search` calls as `Engine`.
**Tech Stack:** as the app. No new dependencies.
**Spec:** docs/superpowers/specs/2026-12-24-vuot-tuong-design.md

## Global Constraints
- Sport id `walls`, path `/vuot-tuong`, saves `o-co:walls:v1` and `o-co:walls:bot`. The word Quoridor never appears in the UI.
- `w` = Xanh (e1 to row 9), `b` = Cam (e9 to row 1).
- Moves: pawn `e2` (target cell); wall `e3h` / `e3v`: anchored at the corner above and right of cell e3, files a-h, rows 1-8.
- Position text: `<w cell> <b cell> <w walls> <b walls> <turn> <walls comma separated or ->`.
- Chess and xiangqi behaviour, addresses and saves stay as they are; old clients keep working against the database.

## Review Focus
- Wall that seals a pawn off only together with the board edge or other walls: refused with its reason.
- Jump and diagonal step when a wall stands behind or beside the other pawn: exactly the legal cells light up.
- Finger lands between a cell and a gap on a 320px phone: nothing irreversible happens without the button.
- Walls page opened at a puzzle or analysis address: lands on the game's home, no crash.
- Slow phone: the strongest level answers within a few seconds and the page stays responsive.

### Task 1: Rules
**Files:** Create `src/lib/walls.ts`; modify `src/lib/rules.ts`, `game.ts` (EndReason `goal`), `text.ts`. Test `tests/walls.test.ts`.
**Produces:** `class Walls implements Pos { cell(c): string; left(c): number; walls(): string[]; steps(): string[]; wallProblem(w): null|'none-left'|'blocked'|'sealed'; moves(): string[]; distance(c): number; move(m): void; outcome(): Outcome|null }`, `WALLS_START`, `wallsRules`.
- [x] Tests: 3 steps and 128 walls at the start; overlap, cross, adjacency allowed; straight jump, diagonal with wall behind, no diagonal without it, edge behind; sealing refused; goal wins; threefold draws; random playouts agree with a naive legality check.

### Task 2: Engine and levels
**Files:** Create `src/lib/wallsSearch.ts`, `wallsWorker.ts`, `wallsEngine.ts`, `scripts/walls/calibrate.mjs`. Test `tests/wallsSearch.test.ts`.
**Produces:** `think(pos, {nodes, depth}): {best, lines}`; `WallsEngine` with `search(pos, opts)` and `play(pos, level, signal)`; levels 1-5.
- [x] Tests: takes a win in one, blocks a win in one, wins a pure race, only legal moves. Calibration: each level scores at least 65% against the one below.

### Task 3: Rooms
**Files:** Create `supabase/migrations/20261224120000_rooms_walls.sql`; extend `tests/rooms.test.ts`.
- [x] Tests: wall moves accepted only in walls rooms; `goal` only there and only for the mover; chess and xiangqi unchanged; rematch keeps the game. Then apply to the live project.

### Task 4: Screens
**Files:** Create `src/components/WallsBoard.tsx`, `src/components/SportMenu.tsx`, `src/pages/Learn.tsx`; modify `sport.tsx`, `App.tsx`, `Buddy.tsx`, `Play.tsx`, `Online.tsx`, `Home.tsx`, `Profile.tsx`, `styles.css`, `route.ts`, `store.ts`.
- [x] `Sport` gains `puzzles: boolean`, `levels: {value, label}[] | null`, `Extra` for the player bar.

### Task 5: Whole
- [x] Browser scenarios: lesson, bot game with a wall, hint, undo, resume; room to the finish on a phone; stray addresses; no sideways scroll at 320px. All earlier scenarios pass. Fresh reviewer. README. Ask before publishing.
