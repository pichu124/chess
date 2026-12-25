// A die thrown on a table, worked out as a real rigid body. The throw is computed first; then the numbers are put on the
// die so that the wanted one comes out on top. Lengths are in hundredths of the board, x right, y away, z up.
export type V3 = [number, number, number]
export type Quat = [number, number, number, number]
export interface Pose { p: V3; q: Quat }
export interface Toss { poses: Pose[]; hits: { t: number; force: number }[] }

/** Half the edge of the die and how round its corners are. */
export const HALF = 5.4, ROUND = 1.25
const G = 640, DT = 1 / 480, BOUNCE = .42, GRIP = .2, I = (4 * HALF * HALF) / 6
const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((i): V3 => [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1].map((s) => s * (HALF - ROUND)) as V3)
/** Which way each number looks on the die itself; opposite ones add up to seven. */
export const FACES: Record<number, V3> = { 1: [0, 0, 1], 6: [0, 0, -1], 2: [1, 0, 0], 5: [-1, 0, 0], 3: [0, 1, 0], 4: [0, -1, 0] }

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const mul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
const unit = (q: Quat): Quat => { const n = Math.hypot(...q); return [q[0] / n, q[1] / n, q[2] / n, q[3] / n] }
export const turn = (q: Quat, v: V3): V3 => { const u: V3 = [q[0], q[1], q[2]], t = cross(u, v).map((x) => 2 * x) as V3, c = cross(u, t); return [v[0] + q[3] * t[0] + c[0], v[1] + q[3] * t[1] + c[1], v[2] + q[3] * t[2] + c[2]] }
/** The shortest turn that brings `a` to `b`. */
export function between(a: V3, b: V3): Quat {
  const d = dot(a, b)
  if (d < -.99999) return Math.abs(a[0]) > .9 ? [0, 1, 0, 0] : [1, 0, 0, 0]
  return unit([...cross(a, b), 1 + d])
}
export function slerp(a: Quat, b: Quat, t: number): Quat {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = d < 0 ? -1 : 1, w = Math.acos(Math.min(1, Math.abs(d)))
  if (w < 1e-4) return b
  const x = Math.sin((1 - t) * w) / Math.sin(w), y = (s * Math.sin(t * w)) / Math.sin(w)
  return unit([a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y, a[3] * x + b[3] * y])
}
/** The number lying on top. */
export const topOf = (q: Quat) => Number(Object.entries(FACES).sort((a, b) => turn(q, b[1])[2] - turn(q, a[1])[2])[0]![0])
/** At rest with this number on top, turned by `yaw`. */
export const resting = (face: number, yaw: number): Quat => mul([0, 0, Math.sin(yaw / 2), Math.cos(yaw / 2)], between(FACES[face]!, [0, 0, 1]))

function run(dir: number, rnd: () => number): { poses: Pose[]; hits: Toss['hits']; twirl: number } | null {
  const speed = 16 + rnd() * 14, side = (rnd() - .5) * .3
  const p: V3 = [0, 0, 13 + rnd() * 3], v: V3 = [Math.cos(dir + side) * speed, Math.sin(dir + side) * speed, 212 + rnd() * 26]
  // Tossed high, tumbling backwards so that it does not run away, and twirling about itself, which it keeps doing on the table.
  const spin = -(9 + rnd() * 8), w: V3 = [-Math.sin(dir) * spin + (rnd() - .5) * 12, Math.cos(dir) * spin + (rnd() - .5) * 12, (rnd() < .5 ? -1 : 1) * (17 + rnd() * 12)]
  let q = unit([rnd() - .5, rnd() - .5, rnd() - .5, rnd() - .5]), still = 0, last = -1, twirl = 0
  const poses: Pose[] = [{ p: [...p], q }], hits: Toss['hits'] = []
  for (let n = 1; n < 2.8 / DT; n++) {
    v[2] -= G * DT
    let force = 0, deep = 0, touching = 0
    const arms = CORNERS.map((c) => turn(q, c))
    for (const a of arms) deep = Math.min(deep, p[2] + a[2] - ROUND)
    for (let k = 0; k < 4; k++) for (const a of arms) {
      if (p[2] + a[2] - ROUND > .02) continue
      if (!k) touching++
      const r: V3 = [a[0], a[1], a[2] - ROUND], u = cross(w, r), vn = v[2] + u[2]
      if (vn >= 0) continue
      const rn = cross(r, [0, 0, 1]), j = (-vn * (1 + (vn < -14 && !k ? BOUNCE : 0))) / (1 + dot(rn, rn) / I)
      const tx = v[0] + u[0], ty = v[1] + u[1], slip = Math.hypot(tx, ty), t: V3 = slip > 1e-6 ? [-tx / slip, -ty / slip, 0] : [0, 0, 0]
      const rt = cross(r, t), f = Math.min(GRIP * j, slip / (1 + dot(rt, rt) / I)), J: V3 = [t[0] * f, t[1] * f, j], tq = cross(r, J)
      for (let i = 0; i < 3; i++) { v[i]! += J[i]!; w[i]! += tq[i]! / I }
      force += j
    }
    if (touching) { const d = touching > 2 ? .985 : .998; for (let i = 0; i < 3; i++) { w[i]! *= d; if (i < 2) v[i]! *= d } }
    for (let i = 0; i < 3; i++) p[i]! += v[i]! * DT
    p[2] -= deep
    const h = DT / 2; q = unit([q[0] + h * (w[0] * q[3] + w[1] * q[2] - w[2] * q[1]), q[1] + h * (w[1] * q[3] + w[2] * q[0] - w[0] * q[2]), q[2] + h * (w[2] * q[3] + w[0] * q[1] - w[1] * q[0]), q[3] - h * (w[0] * q[0] + w[1] * q[1] + w[2] * q[2])])
    if (force > 22 && n - last > .035 / DT) { hits.push({ t: n, force }); last = n }
    if (hits.length) twirl += Math.abs(w[2]) * DT
    if (n % 4 === 0) poses.push({ p: [...p], q })
    still = touching > 2 && Math.hypot(...v) < 9 && Math.hypot(...w) < 1.2 ? still + 1 : 0
    if (still > 8) {
      const up = turn(q, FACES[topOf(q)]!)
      if (up[2] < .998) return null
      return { poses, hits: hits.map((x) => ({ t: x.t / n, force: x.force })), twirl }
    }
  }
  return null
}

/** Lying cornerwise the number is harder to read: 0 up to about 28 degrees, then rising. */
const skew = (q: Quat) => { const l = Object.values(FACES).map((f) => turn(q, f)).filter((v) => Math.abs(v[2]) < .5), a = Math.min(...l.map((v) => Math.abs(Math.atan2(v[1], v[0])))); return Math.max(0, a - .5) }

/** How far from where it ends it ever is, sideways. */
const reach = (l: Pose[]) => { const [x, y] = l.at(-1)!.p; return Math.max(...l.map(({ p }) => Math.hypot(p[0] - x, p[1] - y))) }

function good(dir: number, rnd: () => number) {
  let best: ReturnType<typeof run> = null, bad = Infinity
  for (let i = 0; i < 60 && bad > 0; i++) {
    const r = run(dir, rnd)
    if (!r) continue
    // Neither dropped dead nor rolling for ever, heard to bounce a few times, twirling once more on the table, and never off the board.
    const s = r.poses.length * 4 * DT, b = Math.max(0, 1.45 - s) * 3 + Math.max(0, s - 1.85) * 3 + (r.hits.length < 3 ? 1 : 0) + Math.max(0, 7 - r.twirl) * .25 + Math.max(0, reach(r.poses) - 27) * .2 + skew(r.poses.at(-1)!.q)
    if (b < bad) { bad = b; best = r }
  }
  return best
}
/** Finding a good throw takes a moment, which would be felt between letting go and the die taking off. */
const stock = new Map<number, ReturnType<typeof run>>()
export const prepare = (dir: number) => { if (!stock.get(dir)) stock.set(dir, good(dir, Math.random)) }

/** A throw in this direction that comes to rest at `to` with `face` on top. */
export function toss(face: number, dir: number, to: readonly [number, number], rnd?: () => number): Toss {
  const best = (!rnd && stock.get(dir)) || good(dir, rnd ?? Math.random)
  if (!rnd) stock.delete(dir)
  if (!best) { const q = resting(face, .3), p: V3 = [to[0], to[1], HALF]; return { poses: [{ p: [to[0], to[1], 24], q }, { p, q }], hits: [{ t: .99, force: 60 }] } }
  const { poses, hits } = best, end = poses.at(-1)!, n = poses.length
  const mark = between(FACES[face]!, FACES[topOf(end.q)]!), flat = mul(between(turn(end.q, FACES[topOf(end.q)]!), [0, 0, 1]), end.q)
  return {
    hits,
    poses: poses.map(({ p, q }, i) => {
      const e = Math.max(0, (i - n + 13) / 12)
      return { p: [p[0] - end.p[0] + to[0], p[1] - end.p[1] + to[1], p[2] + (HALF - end.p[2]) * e], q: mul(slerp(q, flat, e), mark) }
    }),
  }
}
