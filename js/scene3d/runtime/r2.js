
/* ---------------- WebGL2 rasterizer (engine-owned) ---------------- */
const canvas = $('#gl');
const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
const SOFT = !gl;
let PR = null, emptyVao = null;
if (!SOFT) {
const VS = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN;
uniform mat4 uVP, uM; out vec3 vN; out vec3 vW;
void main(){ vec4 w = uM*vec4(aP,1.0); vW = w.xyz; vN = mat3(uM)*aN; gl_Position = uVP*w; }`;
const FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; out vec4 o;
uniform vec3 uCam, uAlb, uEmis, uGhostC, uSky, uGnd; uniform float uMetal, uShin, uSpec, uAlpha, uGhost, uReserve; uniform vec4 uTint;
vec3 env(vec3 r){ vec3 c = mix(uGnd, uSky, smoothstep(-0.35, 0.65, r.y));
  c += 2.2*smoothstep(0.80, 0.97, dot(r, normalize(vec3(-0.45, 0.80, 0.40))));
  c += 0.9*smoothstep(0.86, 0.99, dot(r, normalize(vec3(0.85, 0.25, -0.45))));
  c += 0.5*smoothstep(0.90, 0.995, dot(r, normalize(vec3(0.2, 0.1, 1.0)))); return c; }
void main(){
  vec3 N = normalize(vN); if(!gl_FrontFacing) N = -N; vec3 Vd = normalize(uCam - vW);
  vec3 L1 = normalize(vec3(-0.45, 0.85, 0.55)), L2 = normalize(vec3(0.65, 0.3, -0.7));
  float d1 = max(dot(N, L1), 0.0), d2 = max(dot(N, L2), 0.0);
  vec3 amb = mix(vec3(0.13,0.12,0.11), vec3(0.30,0.32,0.36), N.y*0.5+0.5);
  float ndv = max(dot(N, Vd), 0.0), fr = pow(1.0 - ndv, 5.0);
  vec3 H = normalize(L1 + Vd); float sp = pow(max(dot(N, H), 0.0), uShin) * uSpec;
  vec3 f0 = mix(vec3(0.04), uAlb, uMetal);
  vec3 col = uAlb * (amb + d1*vec3(1.0,0.97,0.93)*0.95 + d2*vec3(0.75,0.82,1.0)*0.35) * (1.0 - 0.55*uMetal)
           + env(reflect(-Vd, N)) * mix(f0, vec3(1.0), fr) * (0.25 + 0.55*uMetal) + sp*vec3(1.0);
  col += uEmis;
  float a = 1.0;
  if(uReserve > 1.5){ col = uAlb; a = 0.92 * clamp(uAlpha, 0.0, 1.0); }
  else if(uReserve > 0.5){ a = 0.24 * clamp(uAlpha, 0.0, 1.0); }
  else if(uGhost > 0.5){ float rim = pow(1.0 - ndv, 2.2); col = mix(uGhostC, col, 0.35) + rim*uGhostC*0.6; a = clamp(uAlpha*(0.45 + 2.2*rim), 0.0, 0.92); }
  col = mix(col, uTint.rgb, uTint.a);
  col = col*(2.51*col + 0.03)/(col*(2.43*col + 0.59) + 0.14);
  o = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0/2.2)), a); }`;
const FS_ID = `#version 300 es
precision highp float; uniform vec3 uId; out vec4 o; void main(){ o = vec4(uId, 1.0); }`;
const VS_FULL = `#version 300 es
out vec2 vUv; void main(){ vec2 p = vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); vUv = p; gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;
const FS_BG = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o; uniform vec3 uTop, uBot; uniform vec2 uAsp;
void main(){ vec3 c = mix(uBot, uTop, smoothstep(0.0, 1.0, vUv.y)); vec2 q = (vUv - vec2(0.5, 0.55))*uAsp; c *= 1.0 - 0.22*dot(q, q); o = vec4(c, 1.0); }`;
const FS_OUT = `#version 300 es
precision highp float; in vec2 vUv; out vec4 o;
uniform sampler2D uIdT; uniform vec2 uTx; uniform float uSel, uHov, uW; uniform vec3 uSelC, uHovC;
float idAt(vec2 uv){ vec4 c = texture(uIdT, uv); return floor(c.r*255.0+0.5) + floor(c.g*255.0+0.5)*256.0; }
void main(){ float c = idAt(vUv), es = 0.0, eh = 0.0;
  for(int i = 0; i < 12; i++){ float a = float(i)*0.5235988; for(int k = 1; k <= 2; k++){ vec2 off = vec2(cos(a), sin(a))*uTx*uW*float(k)*0.5;
    float n = idAt(vUv + off); if(uSel > 0.0 && ((c == uSel) != (n == uSel))) es += 1.0; if(uHov > 0.0 && ((c == uHov) != (n == uHov))) eh += 1.0; } }
  float as = clamp(es/5.0, 0.0, 1.0), ah = clamp(eh/5.0, 0.0, 1.0);
  if(as > 0.0) o = vec4(uSelC, as); else if(ah > 0.0) o = vec4(uHovC, ah*0.85); else discard; }`;
const VS_FLOOR = `#version 300 es
layout(location=0) in vec3 aP; uniform mat4 uVP; out vec3 vW; void main(){ vW = aP; gl_Position = uVP*vec4(aP,1.0); }`;
const FS_FLOOR = `#version 300 es
precision highp float; in vec3 vW; out vec4 o; uniform vec3 uShC, uGrC, uCtr; uniform float uShA, uGrA, uGs; uniform vec2 uShR, uFade;
float grid(vec2 p, float s){ vec2 g = abs(fract(p/s - 0.5) - 0.5)/fwidth(p/s); return 1.0 - min(min(g.x, g.y), 1.0); }
void main(){ vec2 rel = vW.xz - uCtr.xz; vec2 q = rel/uShR; float sh = exp(-dot(q, q)*1.6)*uShA;
  float fade = 1.0 - smoothstep(uFade.x, uFade.y, length(rel)); float gr = max(grid(vW.xz, uGs)*0.45, grid(vW.xz, uGs*5.0))*uGrA*fade;
  float a = 1.0 - (1.0 - sh)*(1.0 - gr); vec3 c = mix(uGrC, uShC, sh/(sh + gr + 1e-4)); o = vec4(c, a); }`;
function prog(vs, fs) { const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
  return { p, u }; }
PR = { main: prog(VS, FS), id: prog(VS, FS_ID), bg: prog(VS_FULL, FS_BG), out: prog(VS_FULL, FS_OUT), floor: prog(VS_FLOOR, FS_FLOOR) };
emptyVao = gl.createVertexArray();
}

function upload(g) {
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  for (let k = 0; k < g.p.length; k += 3) for (let j = 0; j < 3; j++) { mn[j] = Math.min(mn[j], g.p[k + j]); mx[j] = Math.max(mx[j], g.p[k + j]); }
  if (SOFT) return { p: Float32Array.from(g.p), n: Float32Array.from(g.n), i: Uint32Array.from(g.i), count: g.i.length, tris: g.i.length / 3, mn, mx };
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const b = (data, loc) => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0); };
  b(g.p, 0); b(g.n, 1); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(g.i), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: g.i.length, tris: g.i.length / 3, mn, mx }; }
function makeFloor(cx, cz, S, y) {
  const data = new Float32Array([cx - S, y, cz - S, cx + S, y, cz - S, cx + S, y, cz + S, cx - S, y, cz - S, cx + S, y, cz + S, cx - S, y, cz + S]);
  if (SOFT) return { p: data };
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); return vao; }

