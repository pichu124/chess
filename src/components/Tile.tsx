/** Gạch bông: each tactic is drawn as the geometry of the idea on a floor tile. */
const GLYPH: Record<string, string> = {
  fork: 'M20 31V22M20 22L9 10M20 22L31 10', pin: 'M7 20h26M20 13v14M31 14v12', skewer: 'M8 32L32 8M13 19l8 8M21 11l8 8',
  discoveredAttack: 'M7 28h26M20 23L20 8M15 13l5-5 5 5', sacrifice: 'M20 7v26M12 15h16M14 33h12', deflection: 'M8 30L20 18V7M20 18l12 6',
  attraction: 'M20 8v9M20 32v-9M8 20h9M32 20h-9', hangingPiece: 'M20 7v11M14 24a6 6 0 1 0 12 0 6 6 0 1 0-12 0', trappedPiece: 'M10 10h20v20H10zM17 17h6v6h-6z',
  intermezzo: 'M8 20h7M25 20h7M20 9v22', defensiveMove: 'M10 9h20v11c0 6-5 10-10 12-5-2-10-6-10-12z', quietMove: 'M9 20c4-7 7-7 11 0s7 7 11 0',
  mateIn1: 'M20 9v22', mateIn2: 'M15 9v22M25 9v22', mateIn3: 'M11 9v22M20 9v22M29 9v22',
  backRankMate: 'M8 10h24M12 20h4M18 20h4M24 20h4M20 10v0', smotheredMate: 'M11 11h18v18H11zM20 20v11h7', exposedKing: 'M20 7v10M15 12h10M11 32c0-8 4-12 9-12s9 4 9 12',
  pawnEndgame: 'M16 13a4 4 0 1 0 8 0 4 4 0 1 0-8 0M20 17l-6 14h12z', rookEndgame: 'M12 9v7h16V9M20 9v7M14 16v15h12V16', queenEndgame: 'M9 12l5 18h12l5-18-7 8-4-11-4 11z',
  bishopEndgame: 'M20 8c-6 6-7 13-3 18h6c4-5 3-12-3-18M13 31h14M20 14v6', knightEndgame: 'M12 9v14h16v8', promotion: 'M20 32V10M12 18l8-8 8 8M10 7h20',
  winPiece: 'M20 7v11M14 24a6 6 0 1 0 12 0 6 6 0 1 0-12 0', discoveredCheck: 'M7 28h26M20 23L20 8M15 13l5-5 5 5',
  doubleCannon: 'M20 8v3M16 17a4 4 0 1 0 8 0 4 4 0 1 0-8 0M16 28a4 4 0 1 0 8 0 4 4 0 1 0-8 0', horseCannon: 'M20 7v4M13 20h7v-5M20 20v3M16 28a4 4 0 1 0 8 0 4 4 0 1 0-8 0',
  openGeneral: 'M13 8h14v6H13zM13 26h14v6H13zM20 17v6', twoRooks: 'M8 13h24M8 27h24M12 9v8M12 23v8',
  pawnEnding: 'M16 13a4 4 0 1 0 8 0 4 4 0 1 0-8 0M20 17l-6 14h12z', rookEnding: 'M12 9v7h16V9M20 9v7M14 16v15h12V16', horseEnding: 'M12 9v14h16v8',
  cannonEnding: 'M10 20h12M22 14v12M27 20h5',
  decider: 'M8 15h24v10H8zM16 15v10M24 15v10', patience: 'M13 8h14M13 32h14M15 8c0 7 10 17 10 24M25 8c0 7-10 17-10 24', way: 'M20 32V21L10 11M20 21l10-10M10 17v-6h6M30 17v-6h-6',
  behind: 'M9 28l8-8 5 5 10-13M25 12h7v7', lastStand: 'M9 9h22M20 32V17M15 22l5-5 5 5', jump: 'M8 28c2-16 22-16 24 0M27 24l5 4 3-5M20 25v6',
  fourThree: 'M8 14h24M8 9v10M16 9v10M24 9v10M32 9v10M12 23v10M20 23v10M28 23v10', doubleFour: 'M8 32L32 8M8 8l24 24', doubleThree: 'M9 20h22M20 9v22M9 20v0', runOfFours: 'M8 12h16l-5-5M24 12l-5 5M16 28h16l-5-5M32 28l-5 5',
  counter: 'M10 9h12v11c0 6-3 9-6 11-3-2-6-5-6-11zM26 15l7 5-7 5', rescue: 'M20 8a12 12 0 1 0 0 24 12 12 0 1 0 0-24M20 15a5 5 0 1 0 0 10 5 5 0 1 0 0-10',
  five2: 'M12 12l8 8M20 12l-8 8M27 28h0M24 26l6 6M30 26l-6 6', five4: 'M9 9l7 7M16 9l-7 7M24 9l7 7M31 9l-7 7M9 24l7 7M16 24l-7 7M24 24l7 7M31 24l-7 7', five5: 'M7 33L33 7M9 25l6 6M17 17l6 6M25 9l6 6',
  win3: 'M12 32V8l15 6-15 6', win5: 'M10 32V8l12 5-12 5M24 32V18l8 3-8 3', win9: 'M8 32V12l7 3-7 3M18 32V12l7 3-7 3M28 32V12l5 3-5 3',
}

export function ThemeTile({ id }: { id: string }) {
  return (
    <svg className="tile" viewBox="0 0 40 40" aria-hidden="true">
      <path className="tile-bg" d="M0 0h40v40H0z" />
      <path className="tile-corner" d="M0 0h9A9 9 0 0 1 0 9zM40 0v9a9 9 0 0 1-9-9zM0 40v-9a9 9 0 0 1 9 9zM40 40h-9a9 9 0 0 1 9-9z" />
      <path className="tile-line" d={GLYPH[id] ?? 'M10 20h20M20 10v20'} />
    </svg>
  )
}

const DAY = 86_400_000
/** The last five weeks as a floor: every day of practice lays one tile. */
export function StreakFloor({ days, dayKey }: { days: Record<string, number>; dayKey: (d: Date) => string }) {
  const noon = new Date(); noon.setHours(12, 0, 0, 0)
  const cells = Array.from({ length: 35 }, (_, i) => new Date(noon.getTime() - (34 - i) * DAY))
  return (
    <div className="floor" role="img" aria-label={`${cells.filter((d) => days[dayKey(d)]).length} ngày luyện trong 5 tuần qua`}>
      {cells.map((d) => {
        const n = days[dayKey(d)] ?? 0
        return <span key={dayKey(d)} className={n ? 'laid' : ''} title={`${d.toLocaleDateString('vi-VN')}: ${n ? `${n} lượt luyện` : 'chưa luyện'}`} />
      })}
    </div>
  )
}
