import RAPIER from 'rapier';
import { createWorld, CAP, CLASSES } from './world.js';
import { fractureBlock, blockWidth, BASE, H } from './fracture.js';
import { Sound, synth } from './audio.js';

const $ = id => document.getElementById(id), Q = new URLSearchParams(location.search), TEST = Q.has('test');
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rng = mulberry(TEST ? 11 : Date.now()), rr = (a, b) => a + (b - a) * rng(), clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)').matches, FONT = '"Black Han Sans","IBM Plex Sans KR",sans-serif';
const FIRST = '스트레스', SUG = ['야근', '월요일', '회의', '마감', '실적', '단톡방', '진상', '출근', '보고서', '상사'];
const GRAV = -13, snd = new Sound();

let backs = [], dry = 0, lastKey = -9, tShow = 0, G, T, phys, bed, state = 'load', chunks = [], batch = null, word = '', wordW = 0, time = 0, tScale = 1, tHold = 0, slow = 0;
let hits = 0, best = 0, stamps = [], charge = 0, heat = 0, startT = 0, stateT = 0, calmT = -1, wind = 1, rainT = 1, simAcc = 0, waterAcc = 0, boltT = 4, giant = null, sinking = [], riseY = 0;
const cam = { shake: 0, sx: 0, sy: 0, push: 0, dist: 11, punch: 0, low: 0 }, V = {};
const caps = [], flying = [], grav = [], parts = [], keysDown = new Set();

/* ---------- 불러오기 ---------- */
// 글꼴이 늦거나 막혀도 기다리다 멈추지 않는다
const font = (f, t, ms = 3000) => Promise.race([document.fonts.load(f, t).catch(() => 0), new Promise(r => setTimeout(r, ms))]);
const say = (t, p) => { $('loadmsg').textContent = t; $('bar').style.width = p + '%'; };
const breathe = () => new Promise(r => setTimeout(r, 0));
async function boot() {
  try {
    let k = 0; const [w] = await Promise.all([createWorld($('view'), () => say('비구름을 모으는 중', 8 + ++k * 8)), RAPIER.init(), font(`40px "Black Han Sans"`, FIRST, 6000), font('600 20px "IBM Plex Sans KR"', 'ㅂㅈAesc', 2500)]);
    G = w; T = G.THREE; for (const k of ['a', 'b', 'c', 'd']) V[k] = new T.Vector3(); V.q = new T.Quaternion(); V.q2 = new T.Quaternion(); V.m = new T.Matrix4(); V.e = new T.Euler(); V.s = new T.Vector3(); V.zero = new T.Matrix4().makeScale(0, 0, 0);
    G.caps.redraw(); phys = new RAPIER.World({ x: 0, y: GRAV, z: 0 }); phys.timestep = 1 / 60;
    bed = phys.createCollider(RAPIER.ColliderDesc.cuboid(60, 1, 60).setTranslation(0, BASE - 1, 0).setFriction(.9).setRestitution(.05));
    G.scene.add(giantMesh()); dmg.init(); resize(); G.updateEnv(true);
    say('콘크리트를 붓는 중', 55); await breathe(); await build(FIRST, true); say('소리를 벼리는 중', 88); await breathe();
    snd.rate = 44100; if (!TEST) { snd.raw = synth(44100); await breathe(); snd.start(); } say('됐습니다', 100); bind(); state = 'play'; stateT = 0; $('hint').hidden = false; hint0();
    if (TEST) { $('load').hidden = true; expose(); } else { requestAnimationFrame(loop); setTimeout(() => { $('load').style.opacity = 0; setTimeout(() => $('load').hidden = true, 1400); }, 200); }
  } catch (e) { window.tapaFail(e); }
}
const hint0 = () => { focusGate(); if (!startT) $('hint').textContent = touch ? '화면을 마구 두드리세요' : document.hasFocus() || TEST ? '아무 키나, 막 치세요' : '화면을 한 번 누르고, 아무 키나 막 치세요'; };
const touch = matchMedia('(pointer: coarse)').matches;

/* ---------- 글자 세우기 ---------- */
async function build(w, first) {
  word = w; const cs = [...w], bw = blockWidth(cs.length), n = cs.length; wordW = bw * n;
  await font('40px "Black Han Sans"', w);
  const seeds = Math.round(clamp(176 / n, 34, 78)), fresh = [], nb = [], tough = [1.7, 1.45, 1.2, 1.05, 1, .95][n - 1];
  for (let i = 0; i < n; i++) { const base = fresh.length, cx = (i - (n - 1) / 2) * bw, b = fractureBlock(cs[i], cx, bw, FONT, rng, seeds); nb.push(b.back); for (const c of b) { c.block = i; c.nb = c.nb.map(k => k + base); fresh.push(c); } if (!TEST) { if (first) say('콘크리트를 붓는 중', 55 + 30 * (i + 1) / n); await breathe(); } }
  let nv = 0; for (const c of fresh) nv += c.position.length / 3;
  const old = batch, oldC = chunks; if (old) { G.scene.remove(old); old.dispose(); for (const c of oldC) if (c.body) phys.removeRigidBody(c.body); }
  batch = new T.BatchedMesh(fresh.length, nv + 8, 0, G.matCon); batch.perObjectFrustumCulled = false; batch.sortObjects = false; batch.frustumCulled = false; batch.castShadow = batch.receiveShadow = true;
  for (const c of fresh) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(c.position, 3)); g.setAttribute('normal', new T.BufferAttribute(c.normal, 3)); g.setAttribute('rest', new T.BufferAttribute(c.rest, 3)); g.setAttribute('ext', new T.BufferAttribute(c.ext, 2));
    c.inst = batch.addInstance(batch.addGeometry(g)); g.dispose(); c.position = c.normal = c.rest = c.ext = null;
    c.free = false; c.hp = c.hp0 = c.home[2] > -.08 && rng() < .42 ? rr(.7, 1.3) : (2.7 + Math.min(3.2, c.vol * 55) + rng() * .8) * tough; c.off = new T.Vector3(); c.rot = new T.Quaternion(); c.mass = c.vol * 2300; c.wet = false;
    c.body = phys.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(...c.home));
    const d = RAPIER.ColliderDesc.convexHull(c.hull) || RAPIER.ColliderDesc.ball(c.r * .5); c.col = phys.createCollider(d.setDensity(2.3).setFriction(.85).setRestitution(.06), c.body); c.body.userData = c;
  }
  for (const b of backs) { G.scene.remove(b); b.geometry.dispose(); }
  backs = nb.map(k => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(k.position, 3)); g.setAttribute('normal', new T.BufferAttribute(k.normal, 3)); g.setAttribute('rest', new T.BufferAttribute(k.rest, 3)); g.setAttribute('ext', new T.BufferAttribute(k.ext, 2)); const o = new T.Mesh(g, G.matBack); o.frustumCulled = false; o.receiveShadow = true; G.scene.add(o); return o; });
  chunks = fresh; dry = 0; V.full = null; G.scene.add(batch); dmg.reset(); hits = best = 0; stamps = []; charge = 0; startT = 0; fit(); syncChunks(true);
}
/* 표면 상처를 그리는 도화지: R 패임, G 금 */
const dmg = {
  init() { this.c = document.createElement('canvas'); this.c.width = 1536; this.c.height = 512; this.g = this.c.getContext('2d'); this.t = new T.CanvasTexture(this.c); this.t.colorSpace = T.NoColorSpace; this.t.generateMipmaps = false; this.t.minFilter = T.LinearFilter; G.U.uDamage.value = this.t; },
  reset() { this.g.globalCompositeOperation = 'source-over'; this.g.fillStyle = '#000'; this.g.fillRect(0, 0, 1536, 512); this.t.needsUpdate = true; G.U.uDmgBox.value.set(-wordW / 2 - .1, BASE - .1, wordW + .2, H + .2); },
  hit(x, y, r) {
    const g = this.g, sx = 1536 / (wordW + .2), sy = 512 / (H + .2), u = (x + wordW / 2 + .1) * sx, v = 512 - (y - BASE + .1) * sy; g.save(); g.globalCompositeOperation = 'lighter'; g.translate(u, v); g.scale(sx, sy);
    const k = 9, a0 = rng() * 6.28; g.beginPath(); for (let i = 0; i <= k; i++) { const a = a0 + i / k * 6.283, q = r * (.55 + .6 * Math.abs(Math.sin(i * 2.7 + a0 * 5))); g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, r * 1.15); gr.addColorStop(0, 'rgba(200,0,0,1)'); gr.addColorStop(.6, 'rgba(120,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fill();
    g.lineCap = 'round'; const crack = (px, py, a, len, w) => { while (len > 0) { const s = rr(.03, .09); a += rr(-.6, .6); const qx = px + Math.cos(a) * s, qy = py + Math.sin(a) * s; g.strokeStyle = `rgba(0,${90 + w * 9000 | 0},0,1)`; g.lineWidth = w; g.beginPath(); g.moveTo(px, py); g.lineTo(qx, qy); g.stroke(); px = qx; py = qy; len -= s; w *= .9; if (rng() < .16) crack(px, py, a + rr(-1, 1), len * .5, w * .7); } };
    const n = 2 + (rng() * 3 | 0); for (let i = 0; i < n; i++) { const a = rng() * 6.28; crack(Math.cos(a) * r * .5, Math.sin(a) * r * .5, a, r * rr(1.2, 3.4), .0125); } g.restore(); this.dirty = true;
  }
};
function syncChunks(all) {
  for (const c of chunks) { if (c.free) { if (!c.body) continue; if (c.body.isSleeping() && !all && c.settled) continue; const p = c.body.translation(), r = c.body.rotation(); c.settled = c.body.isSleeping(); V.m.compose(V.a.set(p.x, p.y, p.z), V.q.set(r.x, r.y, r.z, r.w), V.s.set(1, 1, 1)); batch.setMatrixAt(c.inst, V.m); } else if (all || c.moved) { V.m.compose(V.a.set(...c.home).add(c.off), c.rot, V.s.set(1, 1, 1)); V.m.elements[13] += riseY; batch.setMatrixAt(c.inst, V.m); c.moved = false; } }
}
/* ---------- 부수기 ---------- */
function detach(c, vx, vy, vz, spin = 4) {
  if (c.free || !c.body) return; dry = 0; backs[c.block].visible = false; c.free = true; const b = c.body; b.setBodyType(RAPIER.RigidBodyType.Dynamic, true); b.setLinvel({ x: vx, y: vy, z: vz }, true); b.setAngvel({ x: rr(-spin, spin), y: rr(-spin, spin), z: rr(-spin, spin) }, true); b.setLinearDamping(.05); b.setAngularDamping(.25); c.prevY = c.home[1]; c.above = c.home[1] > 0;
}
function blast(x, y, z, r, power, o = {}) {
  let n = 0, best = null, bd = 1e9; const freed = [];
  for (const c of chunks) { if (c.free) continue; const dx = c.home[0] - x, dy = c.home[1] - y, dz = (c.home[2] - z) * .7, d = Math.hypot(dx, dy, dz); if (d < bd) { bd = d; best = c; } if (d > r + c.r * .4) continue; dent(c, power * Math.pow(1 - d / (r + c.r * .4), .7), dx, dy, d); }
  if (best && best.hp > 0) dent(best, power * .55, best.home[0] - x, best.home[1] - y, bd);
  function dent(c, k, dx, dy, d) { c.hp -= k; if (c.hp < c.hp0 * .5) backs[c.block].visible = false; const s = .016 * Math.min(1, 1 - c.hp / c.hp0) + .003; c.off.set(rr(-s, s), rr(-s, s) * .6 - s * .25, rr(-s, s * .4)); c.rot.setFromEuler(V.e.set(rr(-s, s) * 2.2, rr(-s, s) * 2.2, rr(-s, s) * 2.2)); c.moved = true;
    if (c.hp <= 0) { const l = Math.max(.12, d), f = (o.force || 1); const toward = rng() < .62 ? rr(1.2, 3.6) : -rr(1.5, 4); detach(c, (dx / l * rr(.6, 2.1) + rr(-.5, .5)) * f, (Math.max(0, dy / l) * 1.6 + rr(.3, 2)) * f + (o.vy || 0), toward * f, 7); freed.push(c); n++; } }
  // 네 번을 때려도 아무것도 안 떨어지면 가장 약해진 조각을 떨군다
  if (!n && !o.quiet && ++dry >= 3) { let w = null, wv = 1e9; for (const c of chunks) { if (c.free || c.home[2] < -.2) continue; const v = c.hp / c.hp0 + Math.hypot(c.home[0] - x, c.home[1] - y) * 1.1; if (v < wv) { wv = v; w = c; } } if (w) dent(w, 99, w.home[0] - x, w.home[1] - y, .3); }
  if (n || rng() < .5) n += collapse(freed);
  for (const c of freed) { const m = Math.min(1, c.vol * 45); dust(c.home[0], c.home[1], c.home[2] + .1, .2 + m * .3, 1 + (m * 1.6 | 0), 1); chips(c.home[0], c.home[1], c.home[2] + .15, 3 + (m * 5 | 0), 1.2); }
  return n;
}
// 바닥과 이어지지 않은 덩어리는 무너진다
function collapse(freed) {
  const seen = new Uint8Array(chunks.length), st = []; chunks.forEach((c, i) => { if (!c.free && c.ground) { seen[i] = 1; st.push(i); } });
  while (st.length) for (const k of chunks[st.pop()].nb) if (!seen[k] && !chunks[k].free) { seen[k] = 1; st.push(k); }
  for (let pass = 0; pass < 2; pass++) chunks.forEach((c, i) => { if (seen[i] && !c.free && !c.ground && c.nb.filter(k => seen[k] && !chunks[k].free).length < 2) seen[i] = 0; }); // 한 점에만 매달린 조각은 버티지 못한다
  let n = 0; chunks.forEach((c, i) => { if (!c.free && !seen[i]) { detach(c, rr(-.25, .25), rr(-.3, .1), rr(-.2, .5), 1.1); freed?.push(c); n++; } }); if (n > 2) { snd.play('crumble', { gain: clamp(.3 + n * .05, 0, .9), rate: rr(.7, .95), gap: .12, wet: .25 }); shake(clamp(n * .018, .05, .3)); } return n;
}
const left = () => chunks.reduce((s, c) => s + (c.free ? 0 : c.vol), 0) / chunks.reduce((s, c) => s + c.vol, 0);
function shake(a) { if (!calmMotion) cam.shake = Math.min(1, cam.shake + a); }

/* ---------- 자판 ---------- */
const FALL = { code: '?', cls: 0, w: 1, u: .5, row: 2, cell: 60 };
function strike(code, at) {
  snd.start(); const k = G.caps.map[code] || { ...FALL, u: rng(), row: rng() * 4 | 0, cell: 63 }; const pan = k.u * 2 - 1; lastKey = time; snd.play('clack', { gain: state === 'calm' ? .07 : .34, pan: pan * .5, rate: k.w > 1.3 ? .82 : 1.05, wet: .03 });
  if (state === 'calm') return softKey(k, at); if (state === 'finale' || state === 'rise') return toss(k); if (state !== 'play') return;
  const now = time; stamps.push(now); hits++; if (!startT) { startT = now; $('hint').style.opacity = 0; $('hud').hidden = $('enter').hidden = false; }
  if (k.code === 'Enter' && charge >= 1) return dropEnter();
  let tx, ty; if (at) { tx = at.x; ty = at.y; } else { tx = (k.u - .5) * wordW * 1.02 + rr(-.22, .22); ty = [1.88, 1.42, .92, .5, .3][k.row] + rr(-.24, .24); }
  // 아직 서 있는 조각으로 끌어당긴다
  let b = null, bd = 1e9; for (const c of chunks) { if (c.free || c.home[1] < -.12) continue; const d = Math.hypot(c.home[0] - tx, c.home[1] - ty) - c.home[2] * .8; if (d < bd) { bd = d; b = c; } } if (!b) for (const c of chunks) if (!c.free) { b = c; break; } if (!b) return;
  if (Math.hypot(b.home[0] - tx, b.home[1] - ty) > .3) { tx = b.home[0] + rr(-.08, .08); ty = b.home[1] + rr(-.08, .08); } ty = Math.max(.08, ty);
  const tz = Math.max(b.home[2] + b.r * .4, .05), c = takeCap(k); c.fly = { t: 0, d: .082, x0: mix(-1.25, 1.25, k.u) * (cam.dist / 11), y0: G.camera.position.y - 1.05, z0: G.camera.position.z - 1.9, x1: tx, y1: ty, z1: tz + .1 }; c.q.setFromEuler(new T.Euler(rr(.9, 1.5), rr(-.5, .5), rr(-.5, .5))); c.w3 = new T.Vector3(rr(-14, 4), rr(-9, 9), rr(-9, 9)); flying.push(c);
}
// 잔해 위로, 또는 솟는 글자에 계속 던질 수 있다
function toss(k) {
  const pool = state === 'rise' ? chunks : chunks.filter(c => c.free && c.body && c.body.translation().y > -.1), b = pool[rng() * pool.length | 0]; if (!b) return; hits++; const p = state === 'rise' ? { x: b.home[0], y: Math.max(.15, b.home[1] + riseY), z: .3 } : b.body.translation(), c = takeCap(k);
  c.fly = { t: 0, d: .09, x0: mix(-1.25, 1.25, k.u) * (cam.dist / 11), y0: G.camera.position.y - 1.05, z0: G.camera.position.z - 1.9, x1: p.x, y1: p.y + .1, z1: p.z + .15, soft: state === 'finale' ? b : 1 }; c.w3 = new T.Vector3(rr(-14, 4), rr(-9, 9), rr(-9, 9)); flying.push(c);
}
function takeCap(k) {
  const M = G.caps.MAX[k.cls], used = caps.filter(c => c.k.cls === k.cls); let c; if (used.length < M) { c = { slot: used.length, p: new T.Vector3(), q: new T.Quaternion(), s: 1 }; caps.push(c); } else { c = used.reduce((a, b) => a.born < b.born ? a : b); c.sink = 0; if (c.body) { phys.removeRigidBody(c.body); c.body = null; } const f = flying.indexOf(c); if (f >= 0) flying.splice(f, 1); }
  c.k = k; c.born = time + rng() * 1e-3; c.s = 1; c.fade = 0; const m = G.caps.meshes[k.cls]; m.geometry.attributes.cell.setXY(c.slot, k.cell % 8, k.cell / 8 | 0); m.geometry.attributes.cell.needsUpdate = true; m.setColorAt(c.slot, (V.tint ??= new T.Color()).copy(['Escape', 'Enter'].includes(k.code) ? G.caps.col.red : k.mod ? G.caps.col.mod : G.caps.col.alpha).multiplyScalar(rr(.86, 1.04))); m.instanceColor.needsUpdate = true; return c;
}
function land(c) {
  const f = c.fly; c.fly = null; const heavy = c.k.w, p = c.p.set(f.x1, f.y1, f.z1), wide = c.k.w > 5; const power = (.95 + heat * .35) * (wide ? 1.25 : 1 + (heavy - 1) * .35);
  let n = 0; if (f.soft) { if (f.soft.body) f.soft.body.applyImpulse({ x: rr(-1, 1) * f.soft.body.mass(), y: 1.6 * f.soft.body.mass(), z: -1.4 * f.soft.body.mass() }, true); } else if (wide) for (const o of [-.75, 0, .75]) n += blast(f.x1 + o, f.y1, f.z1 - .1, .52, power); else n = blast(f.x1, f.y1, f.z1 - .1, .44 + (heavy - 1) * .12, power);
  if (!f.soft) dmg.hit(f.x1, f.y1, .10 + heavy * .02 + rng() * .05); if (wide && !f.soft) { dmg.hit(f.x1 - .7, f.y1, .14); dmg.hit(f.x1 + .7, f.y1, .14); }
  const pan = clamp(f.x1 / 4, -1, 1); snd.play('hit', { gain: .42 + heavy * .06 + heat * .24, pan: pan * .7, rate: wide ? .66 : 1.16 - heavy * .08 - heat * .16, wet: .10 + heat * .14 }); if (n) snd.play('crumble', { gain: clamp(.22 + n * .07, 0, .75), pan: pan * .6, rate: rr(.95, 1.25), gap: .05, wet: .2 });
  chips(f.x1, f.y1, f.z1, 5 + (rng() * 4 | 0), 1); dust(f.x1, f.y1, f.z1 + .05, .26, 1 + (rng() < .5), 1.1); shake(.055 + heavy * .02 + n * .012); if (wide) tHold = .035;
  if (!f.soft) charge = Math.min(1, charge + 1 / 42);
  // 튕겨 나와 물에 떨어진다
  const b = c.body = phys.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z + .12).setRotation(c.q).setLinvel(rr(-2.2, 2.2) + p.x * .12, rr(1.2, 4.2), rr(1.6, 5.2)).setAngvel({ x: rr(-13, 13), y: rr(-13, 13), z: rr(-13, 13) }).setCcdEnabled(false));
  phys.createCollider(RAPIER.ColliderDesc.cuboid((c.k.w / 2 - .06) * CAP, .26 * CAP, .42 * CAP).setDensity(.35).setRestitution(.35).setFriction(.45), b); c.prevY = p.y; if (state === 'play' && left() < .115) finale();
}
/* 거대한 엔터 */
function giantMesh() { const c = new T.InstancedMesh(G.caps.bigGeo, G.caps.bigMat, 1); c.geometry.setAttribute('cell', new T.InstancedBufferAttribute(new Float32Array(2), 2)); c.setColorAt(0, G.caps.col.red); c.castShadow = c.receiveShadow = true; c.frustumCulled = false; c.setMatrixAt(0, new T.Matrix4()); c.visible = false; V.giant = c; return c; }
const GS = 1.28;
function dropEnter() {
  if (giant?.body) phys.removeRigidBody(giant.body); charge = 0; let bx = 0, bv = -1; for (let i = -12; i <= 12; i++) { const x = i / 12 * wordW * .42; let v = 0; for (const c of chunks) if (!c.free && Math.abs(c.home[0] - x) < 1.15) v += c.vol * (1 + Math.max(0, c.home[1])); if (v > bv) { bv = v; bx = x; } }
  let top = .3; for (const c of chunks) if (!c.free && Math.abs(c.home[0] - bx) < 1.2) top = Math.max(top, c.home[1] + c.r * .6);
  giant = { x: bx, top, y: 9.5, vy: -9, hit: false, done: false, t: 0 }; V.giant.visible = true; flash(.5); shake(.12); snd.play('thunder', { gain: .5, rate: 1.4 });
}
function stepGiant(dt) {
  const g = giant; if (!g) return; g.t += dt; const m = V.giant;
  if (g.body) { const p = g.body.translation(), r = g.body.rotation(); buoy(g.body, .56 * GS, 1.16, dt); m.setMatrixAt(0, V.m.compose(V.a.set(p.x, p.y, p.z), V.q.set(r.x, r.y, r.z, r.w), V.s.setScalar(GS))); m.instanceMatrix.needsUpdate = true; if (g.t > 9) { g.s = (g.s || 0) + dt; g.body.setGravityScale(3, true); if (g.s > 3) { phys.removeRigidBody(g.body); g.body = null; m.visible = false; giant = null; } } return; }
  g.vy -= 30 * dt; g.y += g.vy * dt; const reach = g.y - .32 * GS;
  if (reach < g.top) { if (!g.hit) { g.hit = true; tHold = calmMotion ? 0 : .075; flash(1); shake(.85); cam.punch = 1; snd.duck(); snd.play('boom', { gain: .95, wet: .35 }); snd.play('hit', { gain: .7, rate: .5 }); g.vy = -11; } g.vy = Math.max(g.vy, -11);
    const fr = []; for (const c of chunks) if (!c.free && Math.abs(c.home[0] - g.x) < 1.28 && c.home[1] + c.r * .3 > reach) { const s = Math.sign(c.home[0] - g.x) || 1, e = Math.abs(c.home[0] - g.x) / 1.42; c.hp = 0; detach(c, s * rr(.8, 5) * (.3 + e), rr(-.5, 4.2), rng() < .6 ? rr(1.5, 6) : -rr(1.5, 6), 9); fr.push(c); dmg.hit(c.home[0], c.home[1], .2); }
    if (fr.length) { fr.forEach((c, i) => { if (i % 3 === 0) dust(c.home[0] + Math.sign(c.home[0] - g.x) * .3, c.home[1], .1, .42, 1, 2.2); chips(c.home[0], c.home[1], .25, 6, 2.4); }); collapse(); blast(g.x - 1.5, Math.max(.3, reach), .1, .5, .8); blast(g.x + 1.5, Math.max(.3, reach), .1, .5, .8); shake(.12); } }
  if (g.y < .45) { g.body = phys.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(g.x, g.y, .15).setRotation(q3(.72, 0, .04)).setLinvel(rr(-.4, .4), 1.2, 2.2).setAngvel({ x: .8, y: rr(-.5, .5), z: rr(-.6, .6) })); phys.createCollider(RAPIER.ColliderDesc.cuboid(1.06 * GS, .27 * GS, .42 * GS).setDensity(.45).setFriction(.5), g.body); crown(g.x, .15); snd.play('splash', { gain: .9, rate: .7, wet: .35 }); if (left() < .14) finale(); return; }
  m.setMatrixAt(0, V.m.compose(V.a.set(g.x, g.y, .15), V.q.setFromEuler(V.e.set(.72, 0, .04)), V.s.setScalar(GS))); m.instanceMatrix.needsUpdate = true;
}
// 거대한 키가 수면을 때릴 때: 둘레를 따라 치솟는 물막, 물안개, 거품, 큰 물결
function crown(x, z) {
  const W = 1.45, D = .72; // 앞뒤와 양옆으로 물막이 겹겹이 선다
  for (let i = 0; i < 5; i++) { const u = (i / 4 - .5) * 2; sheet(x + u * W * .9 + rr(-.1, .1), z + D + .25 + rr(-.08, .12), rr(1.1, 1.9), .95, u * .5, .45, rr(0, .09)); sheet(x + u * W * .95 + rr(-.1, .1), z - D * .6 + rr(-.1, .1), rr(1.5, 2.2), .8, u * .5, -.3, rr(0, .06)); }
  for (const u of [-1, 1]) for (let i = 0; i < 3; i++) sheet(x + u * (W + .12 + rr(0, .25)), z + rr(-.5, .75), rr(1.4, 2), .9, u * rr(.6, 1.2), 0, rr(0, .1));
  for (let i = 0; i < 90; i++) { const a = rng() * 6.283, ca = Math.cos(a), sa = Math.sin(a), k = 1 / Math.max(Math.abs(ca), Math.abs(sa)); part(1, x + ca * k * W * rr(.94, 1.1), .03, z + .15 + sa * k * D * rr(.95, 1.2), ca * rr(.8, 3.6), rr(1.6, 6), sa * rr(.5, 3) + .6, rr(.003, .008) + .008 * Math.pow(rng(), 4), rr(.9, 1.8), .9); }
  for (let i = 0; i < 16; i++) { const a = rng() * 6.283, k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); part(0, x + Math.cos(a) * k * W, .12, z + Math.sin(a) * k * D + .2, Math.cos(a) * rr(.4, 1.6), rr(1.2, 3.4), Math.sin(a) * rr(.2, 1.4) + .3, rr(.22, .5), rr(.8, 1.6), rr(.08, .16)); }
  for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283, k = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); G.ripple(x + Math.cos(a) * k * W * 1.05, z + .1 + Math.sin(a) * k * D * 1.15, .34, -.085); }
}
const q3 = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x, y, z));
function flash(a) { if (calmMotion) a *= .25; G.U.uFlash.value = Math.max(G.U.uFlash.value, a); G.U.uFlashDir.value.set(rr(-.5, .55), rr(.16, .4)); }

/* ---------- 끝과 고요 ---------- */
function finale() {
  if (state !== 'play') return; state = 'finale'; stateT = 0; slow = calmMotion ? .3 : 1.5; let i = 0; for (const c of chunks) if (!c.free) { detach(c, rr(-1.6, 1.6), rr(.8, 3.4), rr(-1.5, 3.2), 5); if (i++ % 2 === 0) dust(c.home[0], c.home[1], c.home[2], .5, 1, 1.5); chips(c.home[0], c.home[1], .2, 4, 1.8); }
  shake(.5); flash(.8); snd.duck(); snd.play('boom', { gain: .85, wet: .4, rate: .85 }); snd.play('crumble', { gain: .9, rate: .6, wet: .35 }); $('enter').hidden = $('hud').hidden = true; $('hint').style.opacity = 0;
  const s = Math.max(1, Math.round(time - startT)); V.sec = s;
}
function josa(w) { const c = w.charCodeAt(w.length - 1); return c >= 0xAC00 && c <= 0xD7A3 ? ((c - 0xAC00) % 28 ? '을' : '를') : ','; }
function panel(title, stat, delay) {
  const el = $('calm'); $('done').textContent = title; $('stat').textContent = stat; el.hidden = false; clearTimeout(tShow); clearTimeout(V.th); el.classList.remove('show'); if (delay) tShow = setTimeout(() => el.classList.add('show'), TEST ? 0 : delay); else { void el.offsetWidth; el.classList.add('show'); } fillSug();
}
function enterCalm() { state = 'calm'; stateT = 0; document.body.classList.add('dawn'); $('soft').hidden = false; $('back').hidden = true; panel(`${word}${josa(word)} 부쉈습니다`, `${hits}번 두드렸고, 가장 빠를 때 1초에 ${best}번이었습니다.`, 2800); snd.pad(); }
// 하던 판을 멈추고 다른 말을 고른다. 돌아갈 수 있다.
function pause() { state = 'pause'; $('soft').hidden = true; $('back').hidden = false; $('hud').hidden = $('enter').hidden = true; $('hint').hidden = true; panel('무엇을 부술까요', '', 0); $('word').focus(); }
function resume() { if (state !== 'pause') return; state = 'play'; hide(); $('word').blur(); $('hint').hidden = false; if (startT) $('hud').hidden = $('enter').hidden = false; }
function hide() { clearTimeout(tShow); const el = $('calm'); el.classList.remove('show'); clearTimeout(V.th); V.th = setTimeout(() => el.hidden = true, 900); }
function fillSug() {
  const s = SUG.filter(x => x !== word).sort(() => rng() - .5).slice(0, 5), box = $('sug'); box.replaceChildren(...s.map(t => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => next(t); return b; }));
}
const SCALE = [0, 2, 4, 7, 9];
function softKey(k, at) {
  const i = Math.round(k.u * 9) + (3 - k.row) * 2, st = SCALE[((i % 5) + 5) % 5] + 12 * Math.floor(i / 5) - 10; snd.play('note', { rate: Math.pow(2, st / 12), gain: .30 / (1 + .28 * Math.max(0, stamps.length - 2)), pan: (k.u * 2 - 1) * .6, wet: .7, gap: .045 }); stamps.push(time);
  const x = at ? at.wx : (k.u - .5) * 8.5 + rr(-.2, .2), z = at ? at.wz : 1.8 + k.row * .85 + rr(-.2, .2); G.ripple(x, z, .13, -.030); part(1, x, .05, z, 0, 1.7, 0, .016, .8, .9); 
}
const clean = w => [...w.replace(/\s+/g, '')].filter(c => !/\p{Extended_Pictographic}|\p{M}|\u200d/u.test(c));
function next(w) {
  w = clean(w).slice(0, 6).join(''); if (!w || state === 'build' || state === 'rise') return false; hide(); document.body.classList.remove('dawn'); document.activeElement?.blur(); state = 'build'; stateT = 0; hits = best = 0; stamps = []; startT = 0; heat = 0; slow = tHold = 0; $('hint').hidden = false; $('hint').style.opacity = 0;
  if (giant) { if (giant.body) phys.removeRigidBody(giant.body); giant = null; V.giant.visible = false; } for (const c of flying) c.s = 0; flying.length = 0;
  for (const c of caps) if (c.body) c.sink = rr(.01, .5); V.sunk = 0; for (const c of chunks) if (c.body) { phys.removeRigidBody(c.body); c.body = null; } sinking = chunks; V.next = w; snd.play('thunder', { gain: .55, rate: .9, wet: .3 }); return true;
}

/* ---------- 입자 ---------- */
function part(kind, x, y, z, vx, vy, vz, s, life, al) { if (parts.length >= G.parts.PN) parts.shift(); parts.push({ kind, x, y, z, vx, vy, vz, s, s0: s, life, t: 0, al, r: rng() * 6.28, w: rr(-.5, .5), cell: rng() * 4 | 0, b: rr(.85, 1.1), hitw: 0 }); }
function dust(x, y, z, s, n, sp) { for (let i = 0; i < n; i++) part(0, x + rr(-.1, .1), y + rr(-.1, .1), z + rr(0, .12), rr(-.9, .9) * sp, rr(-.1, .9) * sp, rr(.2, 1.5) * sp, s * rr(.7, 1.3), rr(.8, 1.7), rr(.16, .32)); }
function chips(x, y, z, n, sp) { for (let i = 0; i < n; i++) { const s = Math.pow(rng(), 2.2) * .052 + .010; const g = { x: x + rr(-.08, .08), y: y + rr(-.08, .08), z: z + rr(0, .1), vx: rr(-2.6, 2.6) * sp, vy: rr(.2, 4.6) * sp, vz: rr(.4, 5) * sp, s, q: new T.Quaternion().random(), ax: new T.Vector3(rr(-1, 1), rr(-1, 1), rr(-1, 1)).normalize(), w: rr(4, 22) }; if (grav.length < G.GN) grav.push(g); else grav[rng() * G.GN | 0] = g; } }
// 물막 한 장: 폭 w, 세기 k
function sheet(x, z, w, al = 1, vx = 0, vz = 0, wait = 0) { part(2, x, 0, z, vx, rng() < .5 ? -1 : 1, vz, w * .5 / .82, .62 + .5 * Math.sqrt(w / 1.4), al); parts[parts.length - 1].t = -wait; }
function splash(x, z, r, v) {
  const w = Math.min(1.25, r * (1.6 + .20 * v)) * rr(.85, 1.2); sheet(x, z + r * .25, w, .92); if (r > .2) sheet(x + rr(-.5, .5) * r, z - r * .5, w * rr(.7, .95), .8);
  const n = clamp(r * 20 * Math.min(1.4, v / 3), 2, 18) | 0; for (let i = 0; i < n; i++) { const a = rng() * 6.283, o = rr(.5, 1), sp = v * rr(.12, .36); part(1, x + Math.cos(a) * r * o * .7, .02, z + Math.sin(a) * r * o * .7, Math.cos(a) * sp * rr(.3, 1), v * rr(.25, .85) * (1.15 - .4 * o), Math.sin(a) * sp * rr(.3, 1), rr(.003, .008) * (1 + r * .6), rr(.6, 1.5), .9); }
  if (r > .16) for (let i = 0; i < 1 + r * 4; i++) part(0, x + rr(-r, r) * .5, .08, z + rr(-r, r) * .4, rr(-.4, .4), rr(.5, 1.5) * Math.min(1.5, v / 3), rr(-.1, .5), r * rr(.5, .9), rr(.5, 1), .20);
  G.ripple(x, z, Math.max(.11, r * .8), clamp(-.02 * v * r * 2, -.09, -.005)); if (r > .15) snd.play('splash', { gain: clamp(r * v * .22, .05, .6), rate: clamp(1.5 - r, .7, 1.4), pan: clamp(x / 5, -1, 1), gap: .045, wet: .15 }); else snd.play('plip', { gain: clamp(.05 + v * .04, .05, .3), rate: rr(.9, 1.4), pan: clamp(x / 5, -1, 1), gap: .03 });
}
function buoy(b, half, k, dt) { const p = b.translation(), sub = clamp((half * .55 - p.y) / (half * 1.1)); if (sub <= 0) { b.setLinearDamping(.04); b.setAngularDamping(.15); return; } const v = b.linvel(), m = b.mass(); b.applyImpulse({ x: 0, y: m * (-GRAV * k * 1.55 * sub) * dt, z: 0 }, true); b.setLinearDamping(3.2 * sub + .4); b.setAngularDamping(3.4 * sub + .3); }
/* ---------- 한 걸음 ---------- */
function physStep() {
  const dt = 1 / 60;
  for (const c of caps) if (c.body && !c.sink) { buoy(c.body, .26 * CAP * 1.2, 1.02, dt); if (c.body.translation().y < .1) { V.q.copy(c.body.rotation()); V.a.set(0, 1, 0).applyQuaternion(V.q); const k = c.body.mass() * .0007 * c.k.w; c.body.applyTorqueImpulse({ x: -V.a.z * k, y: 0, z: V.a.x * k }, true); } }
  for (const c of chunks) if (c.free && c.body && !c.body.isSleeping()) { const y = c.body.translation().y; const u = y < 0; if (u !== c.wet) { c.wet = u; c.body.setLinearDamping(u ? 2.6 : .05); c.body.setAngularDamping(u ? 3 : .25); } }
  phys.step();
  for (const c of chunks) if (c.free && c.body && !c.body.isSleeping()) { const p = c.body.translation(), lo = p.y - c.r * .55; if (c.above && lo < 0) { const v = c.body.linvel(), s = Math.hypot(v.x, v.y, v.z); c.above = false; if (s > .8) splash(p.x, p.z, clamp(c.r * .85, .1, .5), Math.min(6, s)); } else if (!c.above && lo > .1) c.above = true; }
  for (const c of caps) if (c.body) { const p = c.body.translation(); if (c.prevY > .02 && p.y <= .02) { const v = c.body.linvel(); if (v.y < -1) splash(p.x, p.z, .10 * Math.sqrt(c.k.w), Math.min(5, -v.y)); } c.prevY = p.y; if (Math.abs(p.x) > 30 || p.z > 14 || p.y < -4) { phys.removeRigidBody(c.body); c.body = null; c.s = 0; } }
}
function step(real) {
  real = Math.min(real, .05); if (tHold > 0) { tHold -= real; tScale = .02; } else if (slow > 0) { slow -= real; tScale = slow > .5 ? .22 : mix(1, .22, ease(slow / .5)); } else tScale = 1; const dt = real * tScale; time += real; stateT += real;
  const U = G.U; U.uTime.value += real; while (stamps.length && time - stamps[0] > 1) stamps.shift(); const kps = stamps.length; best = Math.max(best, kps); heat += (clamp(kps / 11) - heat) * (1 - Math.exp(-real * 2.2));
  // 날아가는 키캡
  for (let i = flying.length - 1; i >= 0; i--) { const c = flying[i], f = c.fly; f.t += real; const t = clamp(f.t / f.d); c.p.set(mix(f.x0, f.x1, t), mix(f.y0, f.y1, t) + Math.sin(t * Math.PI) * .22, mix(f.z0, f.z1, t)); V.q2.setFromAxisAngle(V.a.copy(c.w3).normalize(), c.w3.length() * real); c.q.premultiply(V.q2); if (t >= 1) { flying.splice(i, 1); land(c); } }
  simAcc += dt; let n = 0; while (simAcc >= 1 / 60 && n++ < 3) { physStep(); simAcc -= 1 / 60; } if (n >= 3) simAcc = 0; stepGiant(dt);
  // 키캡 그리기
  for (const c of caps) { if (c.body) { const p = c.body.translation(), r = c.body.rotation(), a = c.lp ? 0 : 0; c.p.set(p.x, p.y, p.z); c.q.set(r.x, r.y, r.z, r.w); if (p.y < .1) { c.p.y += Math.sin(time * 1.7 + c.born * 9) * .008 * (.3 + wind); } if (c.sink) { c.sink += real; if (c.sink > .9) { c.p.y -= (c.sink - .9) * .5; if (c.sink > 2.4) { phys.removeRigidBody(c.body); c.body = null; c.s = 0; c.sink = 0; } } } } G.caps.meshes[c.k.cls].setMatrixAt(c.slot, V.m.compose(c.p, c.q, V.s.setScalar(CAP * c.s))); } for (const m of G.caps.meshes) m.instanceMatrix.needsUpdate = true;
  // 잔돌
  for (let i = grav.length - 1; i >= 0; i--) { const g = grav[i]; g.vy += GRAV * dt; g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt; g.q.premultiply(V.q2.setFromAxisAngle(g.ax, g.w * dt)); if (g.y < 0 && !g.dead) { g.dead = true; if (g.s > .02 || rng() < .35) { G.ripple(g.x, g.z, .10, -.004 - g.s * .25); for (let k = 0; k < 2; k++) part(1, g.x, .01, g.z, rr(-.4, .4), rr(.6, 1.8), rr(-.4, .4), rr(.004, .009), .6, .9); if (g.s > .03) snd.play('plip', { gain: .10, rate: rr(1.1, 1.7), pan: clamp(g.x / 5, -1, 1), gap: .04 }); } g.vx *= .2; g.vz *= .2; g.vy = -.7; } if (g.y < -.6) { grav[i] = grav[grav.length - 1]; grav.pop(); } }
  for (let i = 0; i < G.GN; i++) { const g = grav[i]; G.gravel.setMatrixAt(i, g ? V.m.compose(V.a.set(g.x, g.y, g.z), g.q, V.s.setScalar(g.s)) : V.zero); if (!g && !(V.gmax > i)) break; } V.gmax = grav.length; G.gravel.count = Math.max(1, grav.length); G.gravel.instanceMatrix.needsUpdate = true;
  // 입자
  const { pA, pB, pC, pg } = G.parts; for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.t += dt; if (p.kind === 2) { p.x += p.vx * dt; p.z += p.vz * dt; if (p.t >= p.life) parts.splice(i, 1); continue; } if (p.kind) { p.vy += GRAV * .8 * dt; if (p.y < 0 && p.vy < 0) p.t = 9; } else { const d = Math.exp(-dt * 2.6); p.vx = p.vx * d + (.12 * wind) * dt; p.vy = p.vy * d - .10 * dt; p.vz *= d; p.s = p.s0 * (1 + 2.3 * (1 - Math.exp(-p.t * 1.9))); p.r += p.w * dt; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.t >= p.life) parts.splice(i, 1); }
  parts.sort((a, b) => a.z - b.z); parts.forEach((p, i) => { const u = p.t / p.life, al = p.kind === 2 ? u < 0 ? 0 : p.al * Math.min(1, (1 - u) * 4) : p.kind ? p.al : p.al * Math.min(1, u * 14) * Math.pow(1 - u, 1.5); pA.setXYZW(i, p.x, p.y, p.z, p.s); pB.setXYZW(i, p.kind === 2 ? p.vy : p.vx, p.vy, p.vz, p.kind); pC.setXYZW(i, al, p.r, p.kind === 2 ? Math.max(0, u) * 14.6 : p.cell, p.b); }); pg.instanceCount = parts.length; pA.needsUpdate = pB.needsUpdate = pC.needsUpdate = true;
  weather(real); if (state === 'finale' && stateT > 2.2) enterCalm();
  if (state === 'build') building(real); if (state === 'rise') rising(real);
  syncChunks(state === 'rise'); if (dmg.dirty) { dmg.t.needsUpdate = true; dmg.dirty = false; }
  waterAcc += real; n = 0; while (waterAcc >= 1 / 60 && n++ < 3) { if (U.uRain.value > .1 && rng() < .5) G.ripple(rr(-7, 7), rr(-3, 8), .09, -.004); G.stepWater(); waterAcc -= 1 / 60; } if (n >= 3) waterAcc = 0;
  camera(real); hud(kps);
}
function building(dt) { // 잔해가 가라앉고 새 글자가 솟는다
  V.sunk += dt; const y = -Math.pow(Math.max(0, V.sunk), 1.9) * 1.5; for (const b of backs) b.position.y = y; if (!sinking.length) return; for (const c of sinking) { if (!c.sm) { c.sm = new T.Matrix4(); batch.getMatrixAt(c.inst, c.sm); c.sy = c.sm.elements[13]; } c.sm.elements[13] = c.sy + y; batch.setMatrixAt(c.inst, c.sm); }
  if (V.sunk > 1.25 && !V.busy) { V.busy = true; sinking = []; chunks = []; build(V.next).then(() => { V.busy = false; riseY = -H - .4; for (const c of chunks) c.body.setTranslation({ x: c.home[0], y: c.home[1], z: c.home[2] }, false); state = 'rise'; stateT = 0; syncChunks(true); snd.play('crumble', { gain: .5, rate: .42, wet: .4 }); snd.play('boom', { gain: .45, rate: .7 }); }); }
}
function rising(dt) { const t = clamp(stateT / 1.5), e = 1 - Math.pow(1 - t, 2.6); riseY = (-H - .4) * (1 - e); for (const b of backs) b.position.y = riseY; if (t < .92) { shake(.012); for (let i = 0; i < 2; i++) { const x = rr(-wordW / 2, wordW / 2); G.ripple(x, rr(.25, .5), .16, rr(-.02, .02)); if (rng() < .7) part(1, x, rr(.02, Math.max(.05, H + riseY)), .3, rr(-.2, .2), rr(-.5, .6), rr(.2, .8), rr(.006, .014), 1.2, .9); } } if (t >= 1) { riseY = 0; state = 'play'; stateT = 0; for (const b of backs) b.position.y = 0; syncChunks(true); $('hint').style.opacity = 1; $('hint').textContent = touch ? '두드리세요' : '치세요'; V.greet = time; hits = 0; } }
function weather(dt) {
  const U = G.U, k = (a, b, s) => a + (b - a) * (1 - Math.exp(-dt * s)); if (state === 'calm') { const t = stateT; U.uCalm.value = ease(clamp((t - .2) / 7)); rainT = 1 - ease(clamp(t / 3.6)); wind = k(wind, .012, .6); } else { U.uCalm.value = state === 'build' || state === 'rise' ? Math.max(0, U.uCalm.value - dt / 3.4) : U.uCalm.value > 0 ? Math.max(0, U.uCalm.value - dt / 3.4) : 0; rainT = k(rainT, state === 'finale' ? .5 : .62 + .38 * heat, .9); wind = k(wind, .55 + heat * .75, .8); }
  G.waterU.uWall.value.set(-wordW / 2, wordW / 2, .22, state === 'play' || state === 'pause' ? 1 : state === 'rise' ? .8 : Math.max(.35, 1 - stateT)); U.uRain.value = rainT; U.uWind.value = wind; U.uFlash.value *= Math.exp(-dt * 7); if (V.re > 0) { V.re -= dt; if (V.re <= 0) flash(V.reA); }
  boltT -= dt * (.35 + heat * 1.5); if (state === 'play' && startT && boltT < 0) { boltT = rr(4, 9); const a = rr(.35, .8); flash(a); V.re = rr(.09, .16); V.reA = a * .8; snd.play('thunder', { gain: .35 + a * .4, delay: rr(.25, .9), rate: rr(.8, 1.1), wet: .3 }); } snd.weather(rainT, wind);
}
function fit() { const c = G.camera, hf = 2 * Math.atan(Math.tan(c.fov * Math.PI / 360) * c.aspect); cam.distT = Math.max(8.9, wordW * (c.aspect < .8 ? 1.1 : 1.24) / 2 / Math.tan(hf / 2) + .4); if (!cam.dist || state === 'load') cam.dist = cam.distT; }
function camera(dt) {
  const c = G.camera; cam.dist += (cam.distT - cam.dist) * (1 - Math.exp(-dt * 1.4)); cam.push += (((state === 'play' ? heat : state === 'finale' ? .5 : 0) - cam.push)) * (1 - Math.exp(-dt * 1.2)); cam.shake *= Math.exp(-dt * 6.5); cam.punch *= Math.exp(-dt * 5); cam.low += ((state === 'calm' ? 1 : 0) - cam.low) * (1 - Math.exp(-dt * .35));
  const s = cam.shake * cam.shake * .30 + cam.shake * .035, t = time, d = cam.dist * (1 - cam.push * .055) + cam.low * 1.1, w = calmMotion ? 0 : 1; const nx = Math.sin(t * 71) * .6 + Math.sin(t * 113 + 1) * .4, ny = Math.sin(t * 83 + 2) * .6 + Math.sin(t * 131) * .4;
  const py = mix(1.42, 1.18, cam.low) * mix(1, d / 11, .5); c.position.set(Math.sin(t * .17) * .16 * w + nx * s, py + Math.sin(t * .23) * .035 * w + ny * s, d); c.lookAt(Math.sin(t * .13) * .06 * w + nx * s * .4, mix(.98, 1.20, cam.low) * mix(1, d / 11, .35) + ny * s * .6, 0); c.rotation.z += Math.sin(t * 67) * s * .05; const f = 36 + cam.push * 1.5 - cam.punch * 2.2; if (Math.abs(f - c.fov) > .001) { c.fov = f; c.updateProjectionMatrix(); } G.grade.uniforms.uHit.value = cam.shake * cam.shake;
}
function hud(kps) { if (state !== 'play' || $('hud').hidden) return; if ($('n').textContent !== '' + hits) $('n').textContent = hits; if ($('kps').textContent !== '' + kps) $('kps').textContent = kps; $('fill').style.transform = `scaleX(${charge})`; const full = charge >= 1; if (full !== V.full) { V.full = full; $('enter').classList.toggle('full', full); if (full && (V.told || 0) < 2) { V.told = (V.told || 0) + 1; const h = $('hint'); h.textContent = touch ? '오른쪽 아래 Enter' : 'Enter를 내려치세요'; h.style.opacity = 1; } if (!full && startT) $('hint').style.opacity = 0; } }

/* ---------- 입력 ---------- */
function bind() {
  addEventListener('keydown', e => {
    const ae = document.activeElement, combo = e.ctrlKey || e.metaKey || e.altKey && e.key.length > 1 && !/^Alt/.test(e.key);
    if (e.key === 'Escape' && state === 'pause') { e.preventDefault(); return resume(); }
    if (ae === $('word')) { if (e.key === 'Escape') ae.blur(); if (e.key === 'Enter' && !e.isComposing && time - V.focusT < .8) e.preventDefault(); return; }
    if (state === 'pause') return; if (state === 'calm' && (e.key === 'Tab' || ae?.tagName === 'BUTTON' && /^(Enter|Space)$/.test(e.code))) return;
    if (/^F(11|12)$/.test(e.key)) return; if (e.code === 'F5' && state !== 'play') return; if (combo && !/^(Control|Meta|Alt)/.test(e.key)) { if (state === 'play' && /^[a-z]$/i.test(e.key)) e.preventDefault(); return; }
    e.preventDefault(); if (e.repeat) return; if (ae?.tagName === 'BUTTON') ae.blur();
    if (state === 'calm' && e.code === 'Enter' && $('calm').classList.contains('show') && time - lastKey > 1.2) { $('word').focus(); return; }
    strike(e.code || 'KeyA');
  });
  // 여섯 자 넘는 글자와 그림 문자는 조합이 끝난 뒤 걸러 내고 알려 준다
  const tidy = () => { const v = $('word').value, all = [...v.replace(/\s+/g, '')], ok = clean(v), n = ok.length; $('cnt').textContent = `${Math.min(n, 6)}/6`; if (all.length > ok.length) $('note').textContent = '그림 문자는 새길 수 없습니다.'; else if (n > 6) $('note').textContent = '여섯 자까지 새길 수 있습니다.'; else if (n < 6) $('note').textContent = ''; if (n > 6 || all.length > n) $('word').value = ok.slice(0, 6).join(''); };
  $('word').addEventListener('input', e => { if (!e.isComposing) tidy(); else $('cnt').textContent = `${Math.min(6, clean($('word').value).length)}/6`; }); $('word').addEventListener('compositionend', tidy); $('word').addEventListener('focus', () => V.focusT = time); $('back').onclick = resume;
  addEventListener('pointerdown', e => { if (e.target !== $('view')) return; document.activeElement?.blur(); const r = $('view').getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 2 - 1, y = 1 - (e.clientY - r.top) / r.height * 2; V.a.set(x, y, .5).unproject(G.camera).sub(G.camera.position); const o = G.camera.position, a = (.25 - o.z) / V.a.z, al = G.caps.list.filter(k => /^Key/.test(k.code)), k = al[rng() * al.length | 0]; const at = { x: o.x + V.a.x * a, y: o.y + V.a.y * a, wx: 0, wz: 3 }; if (V.a.y < -.01) { const b = -o.y / V.a.y; at.wx = o.x + V.a.x * b; at.wz = o.z + V.a.z * b; } strike(k.code, at); });
  $('enter').onclick = e => { e.target.blur?.(); $('enter').blur(); if (charge >= 1) strike('Enter'); }; $('mute').onclick = () => { $('mute').textContent = snd.cycle(); $('mute').blur(); };
  $('again').onclick = () => { $('again').blur(); if (state === 'play') pause(); else if (state === 'pause') resume(); else if (state === 'calm') { clearTimeout(tShow); $('calm').classList.add('show'); $('word').focus(); } };
  const fs = document.documentElement; if (!document.fullscreenEnabled) $('full').hidden = true; $('full').onclick = async () => { $('full').blur(); try { if (document.fullscreenElement) await document.exitFullscreen(); else { await fs.requestFullscreen(); await navigator.keyboard?.lock?.(); } } catch { $('full').hidden = true; } };
  $('carve').onsubmit = e => { e.preventDefault(); const w = $('word').value.trim(); if (w && next(w)) { $('word').value = ''; $('cnt').textContent = '0/6'; $('note').textContent = ''; } }; addEventListener('resize', resize); addEventListener('focus', hint0); addEventListener('blur', hint0); $('go0').onclick = () => { window.focus(); $('view').focus({ preventScroll: true }); snd.start(); hint0(); }; setInterval(focusGate, 400); document.addEventListener('visibilitychange', () => { if (snd.ctx) document.hidden ? snd.ctx.suspend() : snd.ctx.resume(); });
}
/* 화질은 기기에 맞춰 스스로 고른다: 낮춰서 빨라지지 않으면 되돌린다 */
const TIER = [{ msaa: 4, rms: 2, shadow: 2048, mp: 2.5 }, { msaa: 4, rms: 0, shadow: 2048, mp: 1.75 }, { msaa: 2, rms: 0, shadow: 1024, mp: 1.3 }, { msaa: 2, rms: 0, shadow: 1024, mp: .85 }, { msaa: 0, rms: 0, shadow: 1024, mp: .5 }];
const qf = Q.get('q') ? +Q.get('q') : 0; let tierN = TEST ? 0 : touch ? 2 : 1; const perf = { n: 0, sum: 0, probe: null, floor: 9, cool: 0, up: true };
function resize() { const w = Math.max(2, innerWidth), h = Math.max(2, innerHeight), d = Math.min(devicePixelRatio || 1, 2), t = TIER[tierN]; G.tier(t); G.resize(w, h, qf || Math.min(d, Math.sqrt(t.mp * 1e6 / (w * h)))); fit(); }
function setTier(n) { tierN = n; resize(); perf.cool = 12; perf.n = perf.sum = 0; }
function govern(dt) {
  if (dt > .25) return; if (perf.cool > 0) { perf.cool--; return; } perf.n++; perf.sum += dt; if (perf.n < 45) return; const a = perf.sum / perf.n; perf.n = perf.sum = 0;
  if (perf.probe) { const p = perf.probe; perf.probe = null; if (p.dir > 0 && a > p.a * .9) { perf.floor = p.from; return setTier(p.from); } if (p.dir < 0 && a > Math.max(p.a * 1.15, 1 / 55)) { perf.up = false; return setTier(p.from); } return; }
  if (a > 1 / 47 && tierN < TIER.length - 1 && tierN + 1 <= perf.floor) { if (tierN === perf.floor) return; perf.probe = { from: tierN, dir: 1, a }; return setTier(tierN + 1); }
  if (perf.up && tierN > 0 && a < 1 / 57 && (state === 'calm' || !startT)) { perf.probe = { from: tierN, dir: -1, a }; setTier(tierN - 1); }
}
// 키 입력이 게임으로 오지 않는 동안(다른 곳에 커서가 있을 때)에는 누를 곳을 크게 보여 준다
function focusGate() { const need = !TEST && !touch && state !== 'load' && !document.hasFocus() && !$('calm').classList.contains('show'); if ($('gate').hidden === need) { $('gate').hidden = !need; $('go0').textContent = startT ? '눌러서 계속하기' : '눌러서 시작하기'; $('hint').style.visibility = need ? 'hidden' : ''; } }
let lastT = 0, bad = 0; function loop(t) { requestAnimationFrame(loop); const dt = (t - lastT) / 1000 || .016; lastT = t; if (document.hidden || state === 'dead') return; try { step(dt); } catch (e) { if (!bad++) console.error(e); if (bad > 120) { state = 'dead'; window.tapaFail(e); throw e; } } G.render(); if (time > 1.5) govern(dt); }
function expose() { window.tapa = { step, render: () => G.render(), strike, next, resize, get s() { return { state, left: chunks.length ? left() : 0, hits, charge, heat, caps: caps.length, parts: parts.length, grav: grav.length, chunks: chunks.length, tri: G.renderer.info.render.triangles, calls: G.renderer.info.render.calls, time, stateT }; }, G, cam, get hist() { return dry; }, pause, resume, get chunks() { return chunks; }, set charge(v) { charge = v; }, dropEnter, finale, list: () => G.caps.list }; }
boot();
