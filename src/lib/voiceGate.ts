/** Decides which bits of somebody's voice still reach the ear.
 *  When a network stalls for a moment, everything held back arrives at once. Browsers answer by playing all that follows later, and stay there for many seconds.
 *  Without the bits that come too late there is a short gap instead, and the talk goes on as promptly as before.
 *  `now` is in ms, `stamp` counts 48,000 a second; how far apart they are says how late a bit is, next to the most punctual one of late. */
const SPAN = 8000, LEAST = 60, RUN = 8
export function lateGate(): (now: number, stamp: number) => boolean {
  let seen: { at: number; late: number }[] = [], run = 0, first = 0
  return (now, stamp) => {
    const late = now - stamp / 48
    while (seen.length && seen[0]!.at < now - SPAN) seen.shift()
    let low = seen.reduce((a, b) => Math.min(a, b.late), late)
    // The count starts again after a pause, or runs over: nothing from before compares.
    if (seen.some((x) => Math.abs(x.late - late) > 3000)) { seen = []; low = late; run = 0 }
    seen.push({ at: now, late })
    // On a line that is uneven all the time, late is what most are not.
    const all = seen.map((x) => x.late - low).sort((a, b) => a - b), over = late - low
    if (over <= Math.max(LEAST, all[Math.floor(all.length * .8)]! * 1.5)) { run = 0; return true }
    if (!run++) first = over
    // What a stall held back comes in a rush, each bit less late than the one before. If not, the way has become longer for good.
    if (run >= RUN && over > first - RUN * 10) { seen = [{ at: now, late }]; run = 0; return true }
    return false
  }
}
