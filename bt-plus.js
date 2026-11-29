/* B TOWER viewer add-on (D-36 TEST). Loaded after the viewer's main script; index.html itself is not edited.
   P1 inertia, P2 twist rotate, P3 no jump on finger lift, P4 orbit about building centre, P5 fixed sun + cached shadow,
   P6 lighter resolution while moving (slow phones only), P7 time based auto-rotate, 360 tour, Real look.  Units: feet. */
"use strict";
(function(){
const SWIPE_DEG = 240;      // one full-width swipe (ASSUMPTION - confirm)
const TAU = 0.35;           // seconds, inertia decay (ASSUMPTION - confirm)
const ORBIT_FAR = 200;      // above this distance rotate about the building centre
let vy = 0, vp = 0, lastT = 0, quality = 1, slow = 16, sunBase = -1.09, TOUR = null, internal = false;

/* ---------- P4 + rotation ---------- */
function orbit(dy, dp){
  if (!TOUR && cam.dist > ORBIT_FAR){
    const c = Math.cos(dy), s = Math.sin(dy), x = cam.t[0], y = cam.t[1];
    cam.t = [c*x - s*y, s*x + c*y, cam.t[2]];
  }
  cam.yaw += dy; cam.pitch += dp;
}
function gains(){
  const r = canvas.getBoundingClientRect();
  if (TOUR){ const k = 2*Math.tan(vfov()/2)/r.height; return [k, -k]; }
  return [-SWIPE_DEG*D2R/Math.max(r.width, 320), 140*D2R/Math.max(r.height, 320)];
}

/* ---------- P1 P2 P3 : touch + mouse (replaces the old pointer handlers) ---------- */
const G = {pts:new Map(), mode:null, samples:[], prev:null, twist:0, multi:false};
const stage = $('stage');
function onDown(e){
  if (e.target !== canvas) return; e.stopPropagation();
  try{ canvas.setPointerCapture(e.pointerId); }catch(_){}
  anim = null; vy = vp = 0; hideHelp(); if (popEl.style.display !== 'none') hidePop();
  G.pts.set(e.pointerId, {x:e.clientX, y:e.clientY}); drag.active = true;
  if (G.pts.size === 1){
    G.multi = false; G.mode = (e.button === 2 || e.button === 1 || e.shiftKey || e.ctrlKey) ? 'pan' : 'rot';
    G.t0 = performance.now(); G.moved = 0; G.samples = [];
  } else { G.mode = 'two'; G.multi = true; G.prev = null; G.twist = 0; G.samples = []; }
  clearOn(); req();
}
function onMove(e){
  if (e.target !== canvas) return; e.stopPropagation();
  const p = G.pts.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; G.moved += Math.abs(dx) + Math.abs(dy);
  if (G.mode === 'rot'){
    const [ky, kp] = gains(), a = dx*ky, b = dy*kp; orbit(a, b);
    G.samples.push([performance.now(), a, b]); if (G.samples.length > 12) G.samples.shift();
  } else if (G.mode === 'pan'){ if (!TOUR) panBy(dx, dy); }
  else if (G.mode === 'two' && G.pts.size >= 2){
    const [a, b] = [...G.pts.values()];
    const cx = (a.x+b.x)/2, cy = (a.y+b.y)/2, d = Math.hypot(a.x-b.x, a.y-b.y), ang = Math.atan2(b.y-a.y, b.x-a.x);
    const q = G.prev;
    if (q){
      if (d > 10 && q.d > 10){ if (TOUR) cam.fov *= q.d/d; else cam.dist *= q.d/d; }
      let da = ang - q.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
      G.twist += da;
      if (Math.abs(G.twist) > 7*D2R && d > 40) orbit(da, 0);
      if (TOUR){ const [ky, kp] = gains(); orbit((cx-q.cx)*ky, (cy-q.cy)*kp); } else panBy(cx-q.cx, cy-q.cy);
    }
    G.prev = {cx, cy, d, ang};
  }
  req();
}
function onUp(e){
  if (e.target !== canvas) return; e.stopPropagation();
  if (!G.pts.has(e.pointerId)) return;
  G.pts.delete(e.pointerId);
  if (G.pts.size > 0){ G.mode = 'wait'; G.prev = null; return; }   // P3: wait until every finger is up
  drag.active = false;
  const now = performance.now();
  if (G.mode === 'rot' && !G.multi){
    const s = G.samples.filter(v => now - v[0] < 100);
    if (s.length > 1 && G.moved > 10){
      vy = clamp(s.reduce((n,v) => n+v[1], 0)/0.1, -6, 6); vp = clamp(s.reduce((n,v) => n+v[2], 0)/0.1, -2.5, 2.5);
    }
    if (G.moved < 10 && now - G.t0 < 300) tap(e.clientX, e.clientY);
  }
  G.mode = null; lastT = 0; req();
}
function tap(x, y){
  if (TOUR) return;
  const now = performance.now();
  if (now - drag.lastTap < 450 && Math.hypot(x - drag.lastTapXY[0], y - drag.lastTapXY[1]) < 35){
    clearTimeout(drag.pendT); drag.lastTap = 0; let hit = null;
    if (PL.cur){ const q = pickPlan(x, y); if (q) hit = q.pt; }
    if (!hit && !(PL.cur && PL.cur.basement)) hit = pick(x, y);
    if (hit) flyTo(hit, clamp(cam.dist*0.45, 18, cam.dist));
  } else {
    drag.lastTap = now; drag.lastTapXY = [x, y];
    if (PL.cur){ clearTimeout(drag.pendT); drag.pendT = setTimeout(() => { const q = pickPlan(x, y); if (q) showPop(q.gid, x, y); else hidePop(); }, 330); }
  }
}
stage.addEventListener('pointerdown', onDown, true); stage.addEventListener('pointermove', onMove, true);
stage.addEventListener('pointerup', onUp, true); stage.addEventListener('pointercancel', onUp, true);
stage.addEventListener('wheel', e => { if (!TOUR || e.target !== canvas) return; e.preventDefault(); e.stopPropagation(); cam.fov *= Math.exp(clamp(e.deltaY,-200,200)*0.0008); req(); }, {capture:true, passive:false});

/* ---------- P6 resolution ---------- */
function setQ(q){
  const r = canvas.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  let s = clamp(dpr, 1.5, 2.0); const maxPix = 5.5e6; if (r.width*r.height*s*s > maxPix) s = Math.sqrt(maxPix/(r.width*r.height));
  s *= q; quality = q;
  const w = Math.max(2, Math.round(r.width*s)), h = Math.max(2, Math.round(r.height*s));
  if (canvas.width !== w || canvas.height !== h){ canvas.width = w; canvas.height = h; }
}
resize = function(){ setQ(1); req(); };
window.addEventListener('resize', () => resize());

/* ---------- frame loop (P1 P6 P7) ---------- */
frame = function(now){
  raf = 0;
  const gap = lastT ? (now - lastT)/1000 : 0.016, dt = clamp(gap, 0.001, 0.05); lastT = now;
  let moving = stepAnim(now);
  if (!drag.active && !anim && (Math.abs(vy) > 0.02 || Math.abs(vp) > 0.02)){
    orbit(vy*dt, vp*dt); const k = Math.exp(-dt/TAU); vy *= k; vp *= k; moving = true;
  } else if (!drag.active) vy = vp = 0;
  if (opt.spin && !drag.active){ orbit(0.15*dt, 0); moving = true; }
  const motion = moving || drag.active;
  if (motion && gap < 0.1) slow = slow*0.9 + gap*1000*0.1;
  let redraw = dirty || moving;
  if (motion && slow > 26 && quality === 1){ setQ(0.65); redraw = true; }
  if (!motion && quality !== 1){ setQ(1); redraw = true; slow = 16; }
  if (redraw){ draw(); dirty = false; }
  if (moving || anim) raf = requestAnimationFrame(frame); else if (!drag.active) lastT = 0;
};

/* ---------- P5 fixed sun + cached shadow map ---------- */
sunDir = function(){
  const az = sunBase + opt.sun*D2R, el = (opt.dusk ? 24 : 44)*D2R;
  return [Math.cos(el)*Math.cos(az), Math.cos(el)*Math.sin(az), Math.sin(el)];
};
let skip = false, boundFB = null, keptLVP = null, keptKey = '';
const oBind = gl.bindFramebuffer.bind(gl), oClear = gl.clear.bind(gl), oDraw = gl.drawArrays.bind(gl), oMat = gl.uniformMatrix4fv.bind(gl);
gl.bindFramebuffer = (t, f) => { boundFB = f; oBind(t, f); };
gl.clear = m => { if (skip && boundFB === shadowFB) return; oClear(m); };
gl.drawArrays = (m, a, n) => { if (skip && boundFB && boundFB === shadowFB) return; oDraw(m, a, n); };
gl.uniformMatrix4fv = (loc, tr, v) => {
  const sh = P_SH && loc === P_SH.u.uLVP, sc = P_SC && loc === P_SC.u.uLVP;
  if ((sh || sc) && TOUR){            // tour: one shadow map covering the whole site
    const L = sunDir(), C = [0,-60,30];
    v = mat4mul(ortho(-330,330,-330,330,1,3200), lookAt(V3.add(C, V3.mul(L,1500)), C, [0,0,1]));
  }
  if (sh && !skip) keptLVP = v;
  if ((sh || sc) && skip) v = keptLVP;
  oMat(loc, tr, v);
};
const baseDraw = draw;
draw = function(){
  if (!P_SC) return;
  constrain();
  const ext = clamp(cam.dist*1.15, 140, 700), step = TOUR ? 1e6 : Math.max(40, ext*0.25);
  const key = [sunDir().map(v => v.toFixed(3)), Math.round(Math.log(ext)/0.18), Math.round(cam.t[0]/step), Math.round(cam.t[1]/step),
               hideMask(), PL.cur ? PL.cur.key : '-', TOUR ? TOUR.i : '-'].join('|');
  skip = opt.shadow && keptLVP !== null && key === keptKey;
  setCamUniforms();
  baseDraw();
  if (opt.shadow) keptKey = key;
  skip = false;
  if (TOUR) tourOverlay();
};

/* ---------- 360 tour ---------- */
const SPOTS = [   // eye / look-at in feet; Road side = -Y, Lobby-shop side = +X.  Positions are ASSUMPTION - confirm
  {n:'Road side',            g:'out', e:[40,-268,6],   a:[0,-150,30]},
  {n:'Forecourt',            g:'out', e:[7,-212,6],    a:[0,-140,22]},
  {n:'Entrance · Lobby-shop side', g:'out', e:[26,-104,6], a:[14,-60,12]},
  {n:'Drive-through · Other side', g:'out', e:[-26,-118,6], a:[-14,-85,9]},
  {n:'G.F. lobby',           g:'in',  floor:4, e:[8,-67,7.5],  a:[16,-67,7]},
  {n:'1st floor passage',    g:'in',  floor:5, e:[0,-20,21.5], a:[0,40,20.5]},
  {n:'Terrace cafeteria',    g:'ter', e:[3,-112,88],   a:[0,-150,85]},
  {n:'Terrace event space',  g:'ter', e:[2,92,88],     a:[0,135,86]},
  {n:'Aerial',               g:'air', e:[110,-340,170],a:[0,-60,30]},
];
const css = document.createElement('style');
css.textContent = '#tbar{position:absolute;left:0;right:0;bottom:8px;display:none;gap:7px;overflow-x:auto;padding:0 10px;z-index:6}'
 + '#tbar button{flex:0 0 auto;border:1px solid #c9d3de;background:rgba(255,255,255,.94);color:#0B2545;border-radius:17px;padding:8px 13px;font:600 13px system-ui,sans-serif}'
 + '#tbar button.on{background:#0B2545;color:#fff}#tbar button.x{background:#B9973E;border-color:#B9973E}'
 + '.hot{position:absolute;z-index:5;transform:translate(-50%,-50%);border:2px solid #B9973E;background:rgba(11,37,69,.86);color:#fff;border-radius:18px;padding:6px 11px;font:600 12px system-ui,sans-serif;white-space:nowrap}'
 + '#fade{position:absolute;inset:0;background:#0B2545;opacity:0;pointer-events:none;transition:opacity .22s;z-index:4}'
 + '#tools #t360{font-size:12px}';
document.head.appendChild(css);
const el = (tag, id, parent) => { const n = document.createElement(tag); if (id) n.id = id; parent.appendChild(n); return n; };
const fade = el('div','fade',stage), tbar = el('div','tbar',stage);
const t360 = el('button','t360',$('tools')); t360.textContent = '360°'; t360.title = '360 tour';
const hots = SPOTS.map((s, i) => { const b = el('button', null, stage); b.className = 'hot'; b.textContent = '◉ ' + s.n; b.style.display = 'none'; b.onclick = () => goSpot(i); return b; });
SPOTS.forEach((s, i) => { const b = el('button', null, tbar); b.textContent = s.n; b.onclick = () => goSpot(i); });
const bx = el('button', null, tbar); bx.className = 'x'; bx.textContent = '✕ 3D'; bx.onclick = () => exitTour(true);

const baseConstrain = constrain;
constrain = function(){
  if (!TOUR) return baseConstrain();
  cam.dist = 6; cam.pitch = clamp(cam.pitch, -70*D2R, 70*D2R); cam.fov = clamp(cam.fov, 35, 100);
  const e = TOUR.eye, cp = Math.cos(cam.pitch);
  cam.t = [e[0] - 6*cp*Math.cos(cam.yaw), e[1] - 6*cp*Math.sin(cam.yaw), e[2] - 6*Math.sin(cam.pitch)];
};
function lookFrom(s){
  const d = V3.sub(s.e, s.a); cam.yaw = Math.atan2(d[1], d[0]); cam.pitch = Math.asin(d[2]/V3.len(d)); cam.fov = 80;
  sunBase = cam.yaw;
}
async function goSpot(i){
  const s = SPOTS[i]; if (!s || (TOUR && TOUR.busy)) return;
  const saved = TOUR ? TOUR.saved : {t:cam.t.slice(), yaw:cam.yaw, pitch:cam.pitch, dist:cam.dist, fov:cam.fov, sel:PL.sel};
  if (TOUR) TOUR.busy = true;
  fade.style.opacity = 1; await new Promise(r => setTimeout(r, 230));
  const want = s.floor !== undefined ? s.floor : 0;
  if (PL.sel !== want){
    internal = true;
    if (want === 0){ PL.sel = 0; PL.cur = null; floorButtons(); $('popts').style.display = 'none'; $('fl').style.display = 'none'; }
    else await baseSelectFloor(want);
    internal = false;
    if (want !== 0 && PL.sel !== want){ fade.style.opacity = 0; if (TOUR) TOUR.busy = false; return; }   // floor could not load
  }
  anim = null; vy = vp = 0; hidePop();
  TOUR = {i, eye:s.e, saved, busy:false};
  lookFrom(s); clearOn();
  $('views').parentElement.style.display = 'none'; tbar.style.display = 'flex'; $('help').style.display = 'none';
  [...tbar.children].forEach((b, k) => b.classList.toggle('on', k === i));
  resize(); fade.style.opacity = 0;
}
function tourOverlay(){
  const r = canvas.getBoundingClientRect(), VP = lastVP, here = SPOTS[TOUR.i];
  $('face').textContent = '360° · ' + here.n; $('fl').style.display = 'none';
  const used = [];
  SPOTS.forEach((s, i) => {
    const b = hots[i], x = s.e[0], y = s.e[1], z = s.e[2] - 1.5;
    const w = VP[3]*x + VP[7]*y + VP[11]*z + VP[15];
    if (i === TOUR.i || s.g !== here.g || w <= 1){ b.style.display = 'none'; return; }
    const sx = ((VP[0]*x + VP[4]*y + VP[8]*z + VP[12])/w*0.5 + 0.5)*r.width;
    const sy = (1 - ((VP[1]*x + VP[5]*y + VP[9]*z + VP[13])/w*0.5 + 0.5))*r.height;
    if (sx < 0 || sx > r.width || sy < 0 || sy > r.height - 60){ b.style.display = 'none'; return; }
    b.style.display = 'block';
    const bw = b.offsetWidth, left = clamp(sx, bw/2 + 4, r.width - bw/2 - 4); let top = sy;
    while (used.some(u => Math.abs(u.x - left) < (u.w + bw)/2 + 4 && Math.abs(u.y - top) < 36)) top -= 38;
    used.push({x:left, y:top, w:bw}); b.style.left = left + 'px'; b.style.top = top + 'px';
  });
}
function exitTour(restore){
  if (!TOUR) return;
  const s = TOUR.saved; TOUR = null; vy = vp = 0;
  tbar.style.display = 'none'; hots.forEach(b => b.style.display = 'none'); $('views').parentElement.style.display = '';
  if (restore){
    const done = () => { anim = null; Object.assign(cam, {t:s.t, yaw:s.yaw, pitch:s.pitch, dist:s.dist, fov:s.fov}); sunBase = s.yaw; resize(); };
    if (PL.sel !== s.sel) selectFloor(s.sel).then(done); else done();
  } else cam.fov = 50;
  resize();
}
t360.onclick = () => { if (TOUR) exitTour(true); else goSpot(0); };
const baseGoView = goView;
goView = function(i, ms){
  if (TOUR && !internal) exitTour(false);
  const v = VIEWS[i]; sunBase = Math.atan2(v[1][1]-v[2][1], v[1][0]-v[2][0]); vy = vp = 0;
  baseGoView(i, ms);
};
const baseSelectFloor = selectFloor;
selectFloor = async function(i){ if (TOUR && !internal) exitTour(false); await baseSelectFloor(i); };
['zin','zout','home'].forEach(id => {
  const old = $(id).onclick;
  $(id).onclick = ev => { vy = vp = 0; if (!TOUR) return old(ev); if (id === 'home') lookFrom(SPOTS[TOUR.i]); else cam.fov *= id === 'zin' ? 0.85 : 1/0.85; req(); };
});

/* ---------- Real look (same geometry, better light, glass and sky) ---------- */
const FS_REAL = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vPos; in vec3 vNor; in vec3 vCol; flat in int vMat; flat in float vId;
uniform vec3 uEye; uniform vec3 uSun; uniform mat4 uLVP; uniform sampler2DShadow uShadow;
uniform float uClip; uniform float uSel; uniform float uDusk; uniform int uShadowOn; uniform float uBias; uniform float uTexel; uniform vec3 uHor; uniform vec3 uTop; uniform float uAlpha;
layout(location=0) out vec4 oCol; layout(location=1) out vec4 oId;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float shadowVis(vec3 N){
  vec4 lp=uLVP*vec4(vPos+N*0.3,1.0); vec3 q=lp.xyz*0.5+0.5;
  if(q.x<0.0||q.x>1.0||q.y<0.0||q.y>1.0||q.z>1.0) return 1.0;
  float d=q.z-uBias, s=0.0;
  for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) s+=texture(uShadow,vec3(q.xy+vec2(float(i),float(j))*uTexel*1.6,d));
  return s/9.0; }
void main(){
  if(vPos.z>uClip) discard;
  vec3 N=normalize(vNor); vec3 V=uEye-vPos; float dist=length(V); V/=max(dist,1e-4);
  if(dot(N,V)<0.0) N=-N;
  float dusk=step(0.5,uDusk);
  float lam=max(dot(N,uSun),0.0);
  float vis=(uShadowOn==1 && lam>0.0)? shadowVis(N) : 1.0;
  vec3 sunC=mix(vec3(1.10,1.02,0.88), vec3(0.95,0.55,0.32), dusk);
  vec3 amb=mix( mix(vec3(0.46,0.43,0.39),vec3(0.60,0.66,0.76),N.z*0.5+0.5), mix(vec3(0.26,0.23,0.24),vec3(0.34,0.38,0.54),N.z*0.5+0.5), dusk);
  vec3 base=vCol;
  if(N.z>0.9 && vPos.z<1.0){ float n=noise(vPos.xy*0.9)*0.6+noise(vPos.xy*0.12)*0.4; base*=0.95+0.09*n; }
  float ao=1.0; if(abs(N.z)<0.5) ao=mix(0.80,1.0,smoothstep(0.0,7.0,vPos.z));
  vec3 col;
  if(vMat==1){ col=vCol; }
  else if(vMat>=3 && dusk>0.5){
    col = vMat==3? vec3(232.,190.,128.)/255. : vMat==4? vec3(246.,206.,140.)/255. : vMat==5? vec3(250.,214.,150.)/255. : vec3(220.,170.,100.)/255.;
  } else {
    col=base*(amb*ao+sunC*lam*vis*0.55);
    if(vMat>=3){
      vec3 R=reflect(-V,N);
      float c=noise(R.xy/(abs(R.z)+0.25)*2.2);
      vec3 sky=mix(uHor,uTop,clamp(R.z*1.7,0.0,1.0)); sky=mix(sky,vec3(0.97),smoothstep(0.55,0.85,c)*0.5);
      vec3 env=R.z<0.0? mix(uHor*0.75,vec3(0.34,0.34,0.32),clamp(-R.z*3.0,0.0,1.0)) : sky;
      float f=0.18+0.62*pow(1.0-abs(dot(N,V)),4.0);
      col=mix(col*0.72,env,f)+sunC*pow(max(dot(R,uSun),0.0),160.0)*vis*0.8;
    }
  }
  float a=1.0-exp(-dist/3200.0); col=mix(col,uHor,a);
  if(abs(vId-uSel)<0.5) col=mix(col,vec3(1.0,0.78,0.15),0.42);
  oCol=vec4(col*uAlpha,uAlpha);
  float id=vId; oId=vec4(mod(id,256.0),mod(floor(id/256.0),256.0),floor(id/65536.0),255.0)/255.0;
}`;
const FS_REALPOST = `#version 300 es
precision highp float;
uniform sampler2D uCol; uniform sampler2D uId; uniform vec3 uHor; uniform vec3 uTop; uniform int uLines; uniform vec2 uSize;
uniform vec3 uF; uniform vec3 uR; uniform vec3 uU; uniform vec2 uTan;
out vec4 o;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p*=2.03; a*=0.5; } return s; }
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy); ivec2 mx=ivec2(uSize)-1;
  vec4 c=texelFetch(uCol,p,0);
  vec2 n=gl_FragCoord.xy/uSize*2.0-1.0;
  vec3 d=normalize(uF+uR*n.x*uTan.x+uU*n.y*uTan.y);
  vec3 sky=mix(uHor,uTop,pow(clamp(d.z*1.8,0.0,1.0),0.7));
  if(d.z>0.0){ float k=fbm(d.xy/(d.z+0.14)*1.5+3.7); sky=mix(sky,mix(vec3(0.98),uHor,0.25),smoothstep(0.48,0.78,k)*smoothstep(0.0,0.12,d.z)*0.85); }
  vec3 col=c.rgb+sky*(1.0-c.a);
  vec3 i0=texelFetch(uId,p,0).rgb; float edge=0.0; vec3 sum=vec3(0.0);
  ivec2 off[4]=ivec2[4](ivec2(1,0),ivec2(-1,0),ivec2(0,1),ivec2(0,-1));
  for(int i=0;i<4;i++){ ivec2 q=clamp(p+off[i],ivec2(0),mx); vec4 s=texelFetch(uCol,q,0); sum+=s.rgb+sky*(1.0-s.a);
    if(any(greaterThan(abs(i0-texelFetch(uId,q,0).rgb),vec3(0.001)))) edge=1.0; }
  if(edge>0.5){ col=mix(col,sum*0.25,0.5); if(uLines==1) col*=0.95; }
  col=mix(col,col*col*(3.0-2.0*col),0.28);
  float l=dot(col,vec3(0.299,0.587,0.114)); col=mix(vec3(l),col,1.08);
  vec2 v=n*0.5; col*=1.0-0.16*dot(v,v);
  o=vec4(clamp(col,0.0,1.0),1.0);
}`;
let plain = null, real = null, useReal = true;
function setCamUniforms(){
  if (!useReal || !real) return;
  const eye = eyeOf(cam), f = V3.norm(V3.sub(cam.t, eye)), r = V3.norm(V3.cross(f, [0,0,1])), u = V3.cross(r, f), th = Math.tan(vfov()/2);
  gl.useProgram(P_PO.p); const U = P_PO.u;
  gl.uniform3fv(U.uF, f); gl.uniform3fv(U.uR, r); gl.uniform3fv(U.uU, u); gl.uniform2f(U.uTan, th*canvas.width/canvas.height, th);
}
function applyLook(){
  if (!plain) return; const set = (useReal && real) ? real : plain; P_SC = set.sc; P_PO = set.po; req();
}
const lab = document.createElement('label'); lab.className = 'tg'; lab.innerHTML = '<input type="checkbox" id="oReal" checked>Real look';
$('opts').insertBefore(lab, $('opts').firstChild);
$('oReal').addEventListener('change', e => { useReal = e.target.checked; applyLook(); });

const baseStart = window.btStart;
window.btStart = function(meta, b64){
  baseStart(meta, b64);
  if (window.__err) return;
  plain = {sc:P_SC, po:P_PO};
  try{ real = {sc:prog(VS_SCENE, FS_REAL), po:prog(VS_POST, FS_REALPOST)}; }
  catch(err){ console.log('real look off: ' + err.message); window.__realErr = String(err.message); }
  applyLook();
  window.__plus = true;
};
window.__bt = {SPOTS, goSpot, exitTour, state:() => ({vy, vp, quality, tour:TOUR && TOUR.i, skipKey:keptKey})};
})();
