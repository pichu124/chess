import { HALF, type Pose, type Quat, ROUND, type Toss, type V3, mul, resting, slerp } from './toss'

/** How far the eye is above the table and how much it leans towards the person, so that the front of the die shows too. */
const EYE = 125, LEAN = .36
/** The picture reaches this much above the board, for a die high in the air. */
export const TALL = 1.35
const VERTEX = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'
// Every pixel looks at one point of the table; its ray meets the rounded cube or, past it, the shadow on the table.
const FRAGMENT = `precision highp float;
uniform vec2 size;uniform vec3 pos;uniform mat3 rot;
const float H=${HALF.toFixed(3)},R=${ROUND.toFixed(3)};
float box(vec3 p){vec3 q=abs(p)-(H-R);return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-R;}
vec3 slope(vec3 p){vec2 e=vec2(.02,0.);return normalize(vec3(box(p+e.xyy)-box(p-e.xyy),box(p+e.yxy)-box(p-e.yxy),box(p+e.yyx)-box(p-e.yyx)));}
float pip(vec2 u,vec2 c){return length(u-c);}
float pips(float n,vec2 u){float d=9.,s=.5*H;vec2 v=abs(u);
if(n==1.||n==3.||n==5.)d=pip(u,vec2(0.))-(n==1.?.1*H:0.);
if(n==2.||n==3.)d=min(d,min(pip(u,vec2(s,s)),pip(u,vec2(-s,-s))));
if(n>=4.)d=min(d,pip(v,vec2(s,s)));
if(n==6.)d=min(d,pip(v,vec2(s,0.)));
return d-.185*H;}
void main(){
vec2 g=vec2(gl_FragCoord.x/size.x*100.,gl_FragCoord.y/size.x*100.-100.);float px=100./size.x;
vec3 eye=vec3(pos.x,pos.y-${(EYE * LEAN).toFixed(1)},${EYE.toFixed(1)}),dir=normalize(vec3(g,0.)-eye);
vec3 o=(eye-pos)*rot,d=dir*rot,light=normalize(vec3(-.42,.38,1.));
float t=max(0.,-dot(o,d)-H*1.8),near=9.,k=0.;
for(int i=0;i<44;i++){k=box(o+d*t);near=min(near,k);if(k<.004||t>400.)break;t+=k;}
float cover=k<.02?1.:clamp(1.-near/px,0.,1.);
vec3 p=o+d*t,q=abs(p),n=slope(p),l=light*rot;vec4 c=vec4(0.);
if(cover>0.){
float f;vec2 u;
if(q.z>=q.x&&q.z>=q.y){f=p.z>0.?1.:6.;u=p.xy;}else if(q.x>=q.y){f=p.x>0.?2.:5.;u=p.yz;}else{f=p.y>0.?3.:4.;u=p.xz;}
float e=pips(f,u),in_=1.-smoothstep(-px,px,e),dish=smoothstep(-.17*H,0.,e);
float sun=max(dot(n,l),0.),shine=pow(max(dot(reflect(d,n),l),0.),46.);
vec3 body=vec3(1.,.972,.905)*(.6+.5*sun)+vec3(.05,.03,.0)*(1.-sun)+shine*.45;
vec3 ink=(f==1.||f==4.?vec3(.83,.13,.19):vec3(.12,.14,.28))*(.62+.5*sun)*(1.-.35*dish)+shine*.12;
c=vec4(mix(body,ink,in_),1.)*cover;}
float shade=1.;vec3 so=(vec3(g,0.)-pos)*rot;float s=.05;
for(int i=0;i<22;i++){float h=box(so+l*s);shade=min(shade,.5+2.6*h/(s+3.));s+=clamp(h,.35,5.);if(shade<=0.||s>90.)break;}
shade=clamp(shade,0.,1.);shade=shade*shade*(3.-2.*shade);
float rim=clamp(1.-(length(g-pos.xy)-H*1.5)/(9.+pos.z*.8),0.,1.);
float dark=(1.-shade)*mix(.6,.26,clamp((pos.z-H)/28.,0.,1.))*smoothstep(0.,.25,rim);
gl_FragColor=c+vec4(.03,.03,.1,1.)*dark*(1.-c.a);}`

export type Spot = readonly [number, number]
export interface DieView { home: (at: Spot, ms: number) => void; hold: (on: boolean) => void; throw: (t: Toss, ms: number) => void; settle: (at: Spot, face: number) => void; size: () => void; end: () => void }

const ease = (t: number) => t * t * (3 - 2 * t)
/** A die seen a little from the front looks higher up than where it stands. */
export const RISE = HALF * LEAN
/** Where in the throw it lets go of the hand; before that the die is lifted up. */
export const GRAB = .09

/** Draws the die on this canvas. Null where the browser has no 3D graphics. */
export function dieView(canvas: HTMLCanvasElement, at: Spot, face: number, lost: () => void): DieView | null {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true })
  if (!gl) return null
  const program = gl.createProgram()!
  for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) { const s = gl.createShader(kind)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(program, s) }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const a = gl.getAttribLocation(program, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0)
  const size = gl.getUniformLocation(program, 'size'), pos = gl.getUniformLocation(program, 'pos'), rot = gl.getUniformLocation(program, 'rot')
  canvas.addEventListener('webglcontextlost', lost)

  let now: Pose = { p: [at[0], -at[1], HALF], q: resting(face, .22) }, frame = 0, step: ((t: number) => boolean) | null = null, held = false
  const draw = () => {
    const { p, q: [x, y, z, w] } = now, W = canvas.width, k = W / 100, pad = 13 + p[2] * .8
    gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, W, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT)
    // Only the part around the die and its shadow is worth working out.
    gl.enable(gl.SCISSOR_TEST); gl.scissor((p[0] - pad) * k, (100 + p[1] - pad) * k, pad * 2 * k, pad * 2 * k)
    gl.uniform2f(size, W, canvas.height); gl.uniform3f(pos, ...p)
    gl.uniformMatrix3fv(rot, false, [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)])
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  const tick = (t: number) => { frame = 0; if (step && !step(t)) step = null; draw(); if (step) frame = requestAnimationFrame(tick) }
  const go = (s: typeof step) => { step = s; if (!frame) frame = requestAnimationFrame(tick) }
  const view: DieView = {
    size: () => { const w = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2.5)); if (w && w !== canvas.width) { canvas.width = w; canvas.height = Math.round(w * TALL); draw() } },
    settle: (to, f) => { step = null; held = false; now = { p: [to[0], -to[1], HALF], q: resting(f, .22) }; draw() },
    home: (to, ms) => {
      const from = now, end: V3 = [to[0], -to[1], HALF], far = Math.hypot(end[0] - from.p[0], end[1] - from.p[1]), t0 = performance.now()
      if (far < .5 && from.p[2] < HALF + .1) return
      go((t) => { const u = Math.min(1, Math.max(0, (t - t0) / ms)), e = ease(u); now = { p: [from.p[0] + (end[0] - from.p[0]) * e, from.p[1] + (end[1] - from.p[1]) * e, from.p[2] + (HALF - from.p[2]) * e + Math.min(9, far * .3) * 4 * u * (1 - u)], q: from.q }; return u < 1 })
    },
    // In the hand: lifted and rattled about for as long as it is held.
    hold: (on) => {
      if (on === held) return
      held = on
      const from = now, t0 = performance.now()
      if (on) go((t) => {
        const s = Math.max(0, t - t0) / 1000, up = Math.min(1, s / .1), a = s * 21, r: Quat = [Math.sin(a) * .3, Math.sin(a * 1.31 + 1) * .3, Math.sin(a * .77) * .2, 1], n = Math.hypot(...r)
        now = { p: [from.p[0] + up * 1.5 * Math.sin(a * 1.13), from.p[1] + up * 1.3 * Math.cos(a * .93), from.p[2] + up * (9 + 1.4 * Math.sin(a * 1.7)) * (from.p[2] > HALF + 4 ? 0 : 1)], q: slerp(from.q, mul([r[0] / n, r[1] / n, r[2] / n, r[3] / n], from.q), up) }
        return true
      })
      else go((t) => { const u = Math.min(1, Math.max(0, (t - t0) / 140)); now = { p: [from.p[0], from.p[1], from.p[2] + (HALF - from.p[2]) * u * u], q: slerp(from.q, resting(face, .22), u) }; return u < 1 })
    },
    throw: ({ poses }, ms) => {
      const from = now, first = poses[0]!, t0 = performance.now(), n = poses.length - 1
      held = false
      go((t) => {
        const u = Math.min(1, Math.max(0, (t - t0) / ms))
        if (u < GRAB) { const v = u / GRAB, e = v * v; now = { p: [0, 1, 2].map((i) => from.p[i]! + (first.p[i]! - from.p[i]!) * e) as V3, q: slerp(from.q, first.q, e) } }
        else { const x = ((u - GRAB) / (1 - GRAB)) * n, i = Math.min(n - 1, Math.floor(x)), b = poses[i]!, c = poses[i + 1]!, e = x - i; now = { p: [0, 1, 2].map((j) => b.p[j]! + (c.p[j]! - b.p[j]!) * e) as V3, q: slerp(b.q, c.q, e) } }
        return u < 1
      })
    },
    end: () => { cancelAnimationFrame(frame); canvas.removeEventListener('webglcontextlost', lost) },
  }
  view.size(); draw()
  return view
}
