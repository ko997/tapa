// 글자를 새긴 콘크리트 블록을 만들고, 3D 보로노이 조각으로 미리 쪼갠다.
// 부호 거리장(SDF)을 조각마다 표면망(surface nets)으로 뽑기 때문에 어떤 글자든 된다.
export const H = 2.5, BASE = -0.42;              // 블록 높이, 물속에 잠긴 바닥 높이
const INSET = 0.005, BACK = -0.34, SLAB = 0.02, FRONT = 0.27;   // 뒷면, 판 앞면, 돋을새김 앞면

function edt1(f, n, out) {
  const v = new Int32Array(n), z = new Float64Array(n + 1); let k = 0;
  v[0] = 0; z[0] = -1e20; z[1] = 1e20;
  for (let q = 1; q < n; q++) {
    let s;
    do { const r = v[k]; s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1);
    k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const d = q - v[k]; out[q] = d * d + f[v[k]]; }
}
function edt(a, w, h) {
  const n = Math.max(w, h), f = new Float64Array(n), o = new Float64Array(n);
  for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = a[y * w + x]; edt1(f, h, o); for (let y = 0; y < h; y++) a[y * w + x] = o[y]; }
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = a[y * w + x]; edt1(f, w, o); for (let x = 0; x < w; x++) a[y * w + x] = o[x]; }
  return a;
}
// 글자 하나의 2D 거리장 (안쪽이 음수, 단위 m)
function glyphSDF(ch, bw, font) {
  const S = 100, m = 10, w = Math.round(bw * S) + 2 * m, h = Math.round(H * S) + 2 * m;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.font = `200px ${font}`; g.textBaseline = 'alphabetic';
  const t = g.measureText(ch), gw = t.actualBoundingBoxLeft + t.actualBoundingBoxRight, gh = t.actualBoundingBoxAscent + t.actualBoundingBoxDescent;
  const aw = bw * S * 0.86, top = m + 0.13 * S, bot = m + (H + BASE - 0.16) * S, ah = bot - top;
  const sy = Math.min(ah / gh, 1.25 * aw / gw), sx = Math.min(aw / gw, sy * 1.12);
  g.translate(w / 2, (top + bot) / 2); g.scale(sx, sy);
  g.fillText(ch, (t.actualBoundingBoxLeft - t.actualBoundingBoxRight) / 2, (t.actualBoundingBoxAscent - t.actualBoundingBoxDescent) / 2);
  const d = g.getImageData(0, 0, w, h).data, N = w * h, A = new Float64Array(N), B = new Float64Array(N);
  for (let i = 0; i < N; i++) { const a = d[i * 4 + 3] > 127; A[i] = a ? 0 : 1e12; B[i] = a ? 1e12 : 0; }
  edt(A, w, h); edt(B, w, h);
  const s = new Float32Array(N); for (let i = 0; i < N; i++) s[i] = (Math.sqrt(A[i]) - Math.sqrt(B[i])) / S;
  return (x, y) => {                              // x: -bw/2..bw/2, y: BASE..BASE+H
    let u = (x + bw / 2) * S + m - .5, v = (BASE + H - y) * S + m - .5;
    u = Math.max(0, Math.min(w - 1.001, u)); v = Math.max(0, Math.min(h - 1.001, v));
    const i = u | 0, j = v | 0, p = u - i, q = v - j, k = j * w + i;
    return (s[k] * (1 - p) + s[k + 1] * p) * (1 - q) + (s[k + w] * (1 - p) + s[k + w + 1] * p) * q;
  };
}
function noise3(rng) {
  const n = 16, a = new Float32Array(n * n * n); for (let i = 0; i < a.length; i++) a[i] = rng() * 2 - 1;
  const at = (x, y, z) => a[((z & 15) << 8) | ((y & 15) << 4) | (x & 15)];
  return (x, y, z) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(at(i, j, k), at(i + 1, j, k), u), l(at(i, j + 1, k), at(i + 1, j + 1, k), u), v),
      l(l(at(i, j, k + 1), at(i + 1, j, k + 1), u), l(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), u), v), w);
  };
}
export const blockWidth = n => n <= 3 ? 2.35 : n === 4 ? 2.1 : n === 5 ? 1.75 : 1.5;

// 한 글자 → 조각 목록. 좌표는 단어 전체의 '원래 위치' 기준.
export function fractureBlock(ch, cx, bw, font, rng, nSeeds) {
  const glyph = glyphSDF(ch, bw, font), V = 0.05, noise = noise3(rng), hw = bw / 2 - 0.02;
  const nx = Math.ceil(bw / V) + 5, ny = Math.ceil(H / V) + 5, nz = Math.ceil((FRONT - BACK) / V) + 5;
  const x0 = -bw / 2 - 2 * V, y0 = BASE - 2 * V, z0 = BACK - 2 * V, NN = nx * ny * nz;
  const lean = (rng() - .5) * .02;
  // 거푸집에서 나온 듯 모서리를 살짝 둥글린 합·교집합
  const smax = (a, b, k) => { const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.max(a, b) + h * h * k * .25; }, smin = (a, b, k) => -smax(-a, -b, k);
  const shape = (x, y, z) => {
    const r = .05, qx = Math.abs(x) - hw + r, qy = Math.abs(y - BASE - H / 2) - H / 2 + r;
    const box = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
    const slab = smax(smax(box, z - SLAB, .075), BACK - z, .075), rel = smax(smax(Math.max(glyph(x, y), box), z - FRONT, .062), BACK - z, .06);
    return smin(slab, rel, .03);
  };
  // 씨앗: 앞쪽일수록 잘게
  const seeds = []; let guard = 0;
  while (seeds.length < nSeeds && guard++ < 5000) {
    const p = [(rng() - .5) * bw, BASE + rng() * H, BACK + .06 + rng() * (FRONT - BACK - .06)];
    if (shape(...p) > -.02) continue;
    const md = .30 * Math.sqrt(48 / nSeeds) * (.6 + rng() * .6);
    if (seeds.every(s => Math.hypot(s[0] - p[0], s[1] - p[1], (s[2] - p[2]) * .9) > md || guard > 2500)) seeds.push(p);
  }
  const K = seeds.length, F = new Float32Array(NN), near = new Uint8Array(NN), D1 = new Float32Array(NN), D2 = new Float32Array(NN), P = new Float32Array(NN * 3);
  const box = Array.from({ length: K }, () => [1e9, 1e9, 1e9, -1, -1, -1]);
  for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let l = 0; l < nx; l++, i++) {
    const x = x0 + l * V, y = y0 + j * V, z = z0 + k * V; F[i] = shape(x, y, z);
    // 깨진 면이 평평하지 않도록 좌표를 흔든다
    const a = .075, b = .022, px = x + noise(x * 3.1, y * 3.1, z * 3.1 + 5) * a + noise(x * 11, y * 11, z * 11) * b, py = y + noise(x * 3.1 + 7, y * 3.1, z * 3.1) * a + noise(x * 11 + 3, y * 11, z * 11) * b, pz = z + noise(x * 3.1, y * 3.1 + 9, z * 3.1) * a * .6;
    P[i * 3] = px; P[i * 3 + 1] = py; P[i * 3 + 2] = pz;
    let b1 = 1e9, b2 = 1e9, bi = 0;
    for (let s = 0; s < K; s++) { const q = seeds[s], e = (q[0] - px) ** 2 + (q[1] - py) ** 2 + (q[2] - pz) ** 2 * .7; if (e < b1) { b2 = b1; b1 = e; bi = s; } else if (e < b2) b2 = e; }
    D1[i] = Math.sqrt(b1); D2[i] = Math.sqrt(b2); near[i] = bi;
    if (F[i] < V) { const B = box[bi]; if (l < B[0]) B[0] = l; if (j < B[1]) B[1] = j; if (k < B[2]) B[2] = k; if (l > B[3]) B[3] = l; if (j > B[4]) B[4] = j; if (k > B[5]) B[5] = k; }
  }
  // 이웃 관계
  const adj = Array.from({ length: K }, () => new Map()), sx = 1, sy = nx, sz = nx * ny;
  for (let i = 0; i < NN - sz; i++) if (F[i] < 0) for (const s of [sx, sy, sz]) { const o = i + s; if (F[o] < 0 && near[o] !== near[i]) { const a = near[i], b = near[o]; adj[a].set(b, (adj[a].get(b) || 0) + 1); adj[b].set(a, (adj[b].get(a) || 0) + 1); } }
  // 겉면은 온전한 블록에서 한 번만 뽑고, 삼각형을 조각 경계로 정확히 잘라 나눈다 → 부서지기 전엔 금이 없다
  const skin = nets(F, nx, ny, nz, x0, y0, z0, V, shape, null), skins = Array.from({ length: K }, () => []);
  {
    const p = skin.pos, n = skin.nor, e = skin.ext, dist = (x, y, z) => { const a = .075, b = .022, px = x + noise(x * 3.1, y * 3.1, z * 3.1 + 5) * a + noise(x * 11, y * 11, z * 11) * b, py = y + noise(x * 3.1 + 7, y * 3.1, z * 3.1) * a + noise(x * 11 + 3, y * 11, z * 11) * b, pz = z + noise(x * 3.1, y * 3.1 + 9, z * 3.1) * a * .6; return seeds.map(q => Math.sqrt((q[0] - px) ** 2 + (q[1] - py) ** 2 + (q[2] - pz) ** 2 * .7)); };
    const memo = new Map(), at = i => { const k = p[i * 3] + ',' + p[i * 3 + 1] + ',' + p[i * 3 + 2]; let d = memo.get(k); if (!d) memo.set(k, d = dist(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])); return d; };
    for (let t = 0; t < p.length / 3; t += 3) {
      const D = [at(t), at(t + 1), at(t + 2)], cand = new Set(); for (const d of D) { let m = 1e9; for (const v of d) m = Math.min(m, v); d.forEach((v, i) => { if (v < m + .09) cand.add(i); }); }
      for (const c of cand) {
        let poly = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
        for (const j of cand) { if (j === c || poly.length < 3) continue; const h = D.map(d => d[c] - d[j]), out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], u = a[0] * h[0] + a[1] * h[1] + a[2] * h[2], v = b[0] * h[0] + b[1] * h[1] + b[2] * h[2]; if (u <= 0) out.push(a); if (u < 0 !== v < 0 && u !== v) { const s = u / (u - v); out.push([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s]); } } poly = out; }
        const S = skins[c]; for (let i = 1; i < poly.length - 1; i++) for (const w of [poly[0], poly[i], poly[i + 1]]) { const f = (A, k, m) => A[t * m + k] * w[0] + A[(t + 1) * m + k] * w[1] + A[(t + 2) * m + k] * w[2]; S.push(f(p, 0, 3), f(p, 1, 3), f(p, 2, 3), f(n, 0, 3), f(n, 1, 3), f(n, 2, 3), 1, f(e, 1, 2)); }
      }
    }
  }
  const chunks = [];
  for (let c = 0; c < K; c++) {
    const B = box[c]; if (B[3] < 0) continue;
    const a = [Math.max(0, B[0] - 2), Math.max(0, B[1] - 2), Math.max(0, B[2] - 2)], e = [Math.min(nx - 1, B[3] + 2), Math.min(ny - 1, B[4] + 2), Math.min(nz - 1, B[5] + 2)];
    const mx = e[0] - a[0] + 1, my = e[1] - a[1] + 1, mz = e[2] - a[2] + 1, f = new Float32Array(mx * my * mz), vv = new Float32Array(mx * my * mz), sd = seeds[c];
    for (let k = 0, q = 0; k < mz; k++) for (let j = 0; j < my; j++) for (let l = 0; l < mx; l++, q++) {
      const i = (k + a[2]) * sz + (j + a[1]) * sy + l + a[0];
      let v;
      if (near[i] === c) v = (D1[i] - D2[i]) * .5;
      else { const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2]; v = (Math.sqrt((sd[0] - px) ** 2 + (sd[1] - py) ** 2 + (sd[2] - pz) ** 2 * .7) - D1[i]) * .5; }
      vv[q] = v; f[q] = Math.max(F[i] + INSET, v);
    }
    const m = nets(f, mx, my, mz, x0 + a[0] * V, y0 + a[1] * V, z0 + a[2] * V, V, (x, y, z) => shape(x, y, z) + INSET, vv, shape); if (!m || m.vol < .0006) continue;
    { // 안쪽 깨진 면 + 잘라 온 겉면
      const S = skins[c], keep = []; for (let t = 0; t < m.pos.length / 9; t++) if (m.ext[t * 6] < .5) keep.push(t); const nv = keep.length * 3 + S.length / 8, P2 = new Float32Array(nv * 3), N2 = new Float32Array(nv * 3), E2 = new Float32Array(nv * 2); let o = 0;
      for (const t of keep) for (let q = 0; q < 3; q++, o++) { for (let k = 0; k < 3; k++) { P2[o * 3 + k] = m.pos[t * 9 + q * 3 + k]; N2[o * 3 + k] = m.nor[t * 9 + q * 3 + k]; } E2[o * 2] = 0; E2[o * 2 + 1] = 1; }
      for (let i = 0; i < S.length; i += 8, o++) { P2[o * 3] = S[i]; P2[o * 3 + 1] = S[i + 1]; P2[o * 3 + 2] = S[i + 2]; N2[o * 3] = S[i + 3]; N2[o * 3 + 1] = S[i + 4]; N2[o * 3 + 2] = S[i + 5]; E2[o * 2] = 1; E2[o * 2 + 1] = S[i + 7]; }
      m.pos = P2; m.nor = N2; m.ext = E2;
    }
    let ground = false; const p = m.pos; for (let i = 1; i < p.length; i += 3) if (p[i] < BASE + .07) { ground = true; break; }
    // 중심을 원점으로
    const [ox, oy, oz] = m.center;
    const rest = new Float32Array(p.length); for (let i = 0; i < p.length; i += 3) { rest[i] = p[i] + cx; rest[i + 1] = p[i + 1]; rest[i + 2] = p[i + 2]; p[i] -= ox; p[i + 1] -= oy; p[i + 2] -= oz; }
    chunks.push({ id: c, position: p, normal: m.nor, rest, ext: m.ext, hull: hullPoints(p), home: [ox + cx, oy, oz], vol: m.vol, ground, adj: adj[c], r: m.r });
  }
  const map = new Map(chunks.map((c, i) => [c.id, i]));
  // 첫 조각이 떨어질 때까지 뒤를 받쳐 주는 온전한 겉면 (이음매의 실틈을 막는다)
  const bp = new Float32Array(skin.pos.length), br = new Float32Array(skin.pos.length); for (let i = 0; i < bp.length; i++) { bp[i] = skin.pos[i] - skin.nor[i] * .0035; br[i] = skin.pos[i]; } for (let i = 0; i < bp.length; i += 3) { bp[i] += cx; br[i] += cx; }
  chunks.back = { position: bp, normal: skin.nor, rest: br, ext: skin.ext };
  for (const c of chunks) c.nb = [...c.adj].filter(([k, n]) => n >= 3 && map.has(k)).map(([k]) => map.get(k));
  return chunks;
}
function hullPoints(p) {
  // 방향별 극점만 골라 볼록 껍질 재료로
  const out = new Set(), n = p.length / 3;
  for (let i = 0; i < 26; i++) { const t = Math.acos(1 - 2 * (i + .5) / 26), a = i * 2.39996, d = [Math.sin(t) * Math.cos(a), Math.sin(t) * Math.sin(a), Math.cos(t)]; let b = -1e9, k = 0; for (let j = 0; j < n; j++) { const v = p[j * 3] * d[0] + p[j * 3 + 1] * d[1] + p[j * 3 + 2] * d[2]; if (v > b) { b = v; k = j; } } out.add(k); }
  const r = []; for (const k of out) r.push(p[k * 3] * .95, p[k * 3 + 1] * .95, p[k * 3 + 2] * .95); return new Float32Array(r);
}
function nets(f, nx, ny, nz, ox, oy, oz, V, shape, vv) {
  // 갈라진 선이 부서지기 전에는 보이지 않도록, 경계에 걸친 점을 '겉면=0, 조각면=0' 곡선 위로 옮긴다
  const cell = (x, y, z) => { let u = (x - ox) / V, v = (y - oy) / V, w = (z - oz) / V; u = Math.max(0, Math.min(nx - 1.001, u)); v = Math.max(0, Math.min(ny - 1.001, v)); w = Math.max(0, Math.min(nz - 1.001, w)); const i = u | 0, j = v | 0, k = w | 0, p = u - i, q = v - j, r = w - k, b = k * nx * ny + j * nx + i, l = (o) => (vv[o] * (1 - p) + vv[o + 1] * p) * (1 - q) + (vv[o + nx] * (1 - p) + vv[o + nx + 1] * p) * q; return l(b) * (1 - r) + l(b + nx * ny) * r; };
  const grad = (fn, x, y, z, e) => [(fn(x + e, y, z) - fn(x - e, y, z)) / (2 * e), (fn(x, y + e, z) - fn(x, y - e, z)) / (2 * e), (fn(x, y, z + e) - fn(x, y, z - e)) / (2 * e)];
  const snap = (x, y, z) => { if (!vv || Math.abs(shape(x, y, z)) > V * 1.1 || Math.abs(cell(x, y, z)) > V * 1.1) return [x, y, z]; let X = x, Y = y, Z = z;
    for (let n = 0; n < 5; n++) for (const [fn, e] of [[cell, V * .5], [shape, .008]]) { const d = fn(X, Y, Z), g = grad(fn, X, Y, Z, e), l = Math.max(.25, g[0] * g[0] + g[1] * g[1] + g[2] * g[2]); X -= g[0] * d / l; Y -= g[1] * d / l; Z -= g[2] * d / l; }
    return Math.hypot(X - x, Y - y, Z - z) < V * 1.3 ? [X, Y, Z] : [x, y, z]; };
  const idx = new Int32Array(nx * ny * nz).fill(-1), vs = [], sy = nx, sz = nx * ny, co = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const b = k * sz + j * sy + i; let m = 0; for (let q = 0; q < 8; q++) if (f[b + co[q]] < 0) m |= 1 << q; if (m === 0 || m === 255) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [p, q] of E) { if (((m >> p) & 1) === ((m >> q) & 1)) continue; const A = f[b + co[p]], B = f[b + co[q]], t = A / (A - B); const l = (s) => ((p >> s) & 1) + (((q >> s) & 1) - ((p >> s) & 1)) * t; x += l(0); y += l(1); z += l(2); n++; }
    idx[b] = vs.length / 3; vs.push(...snap(ox + (i + x / n) * V, oy + (j + y / n) * V, oz + (k + z / n) * V));
  }
  if (vs.length < 12) return null;
  const T = [], quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? T.push(a, c, b, b, c, d) : T.push(a, b, c, b, d, c); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const b = k * sz + j * sy + i, s = f[b] < 0;
    if (s !== f[b + 1] < 0) quad(idx[b - sy - sz], idx[b - sz], idx[b - sy], idx[b], !s);
    if (s !== f[b + sy] < 0) quad(idx[b - 1 - sz], idx[b - 1], idx[b - sz], idx[b], !s);
    if (s !== f[b + sz] < 0) quad(idx[b - 1 - sy], idx[b - sy], idx[b - 1], idx[b], !s);
  }
  const nT = T.length / 3; if (nT < 8) return null;
  // 부피·무게중심
  let vol = 0, cx = 0, cy = 0, cz = 0; const fn = new Float32Array(nT * 3);
  for (let t = 0; t < nT; t++) {
    const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, ax = vs[a], ay = vs[a + 1], az = vs[a + 2], bx = vs[b], by = vs[b + 1], bz = vs[b + 2], dx = vs[c], dy = vs[c + 1], dz = vs[c + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az, wx = dx - ax, wy = dy - ay, wz = dz - az; let X = uy * wz - uz * wy, Y = uz * wx - ux * wz, Z = ux * wy - uy * wx;
    const v = (ax * X + ay * Y + az * Z) / 6; vol += v; cx += v * (ax + bx + dx) / 4; cy += v * (ay + by + dy) / 4; cz += v * (az + bz + dz) / 4;
    fn[t * 3] = X; fn[t * 3 + 1] = Y; fn[t * 3 + 2] = Z;
  }
  if (Math.abs(vol) < 1e-5) return null; const sgn = Math.sign(vol); cx /= vol; cy /= vol; cz /= vol;
  if (sgn < 0) for (let t = 0; t < nT; t++) { const q = T[t * 3 + 1]; T[t * 3 + 1] = T[t * 3 + 2]; T[t * 3 + 2] = q; fn[t * 3] *= -1; fn[t * 3 + 1] *= -1; fn[t * 3 + 2] *= -1; }
  // 모서리는 살리고 완만한 면만 부드럽게
  const inc = new Map(); T.forEach((v, i) => { let a = inc.get(v); if (!a) inc.set(v, a = []); a.push(i / 3 | 0); });
  const pos = new Float32Array(nT * 9), nor = new Float32Array(nT * 9), ext = new Float32Array(nT * 6); let r = 0;
  for (let t = 0; t < nT; t++) {
    const X = fn[t * 3], Y = fn[t * 3 + 1], Z = fn[t * 3 + 2], L = Math.hypot(X, Y, Z) || 1; let mx = 0, my = 0, mz = 0;
    for (let q = 0; q < 3; q++) { const v = T[t * 3 + q] * 3; mx += vs[v] / 3; my += vs[v + 1] / 3; mz += vs[v + 2] / 3; }
    const outer = !vv || shape(mx, my, mz) > cell(mx, my, mz) ? 1 : 0;
    for (let q = 0; q < 3; q++) {
      const v = T[t * 3 + q], o = t * 9 + q * 3; let nxs = 0, nys = 0, nzs = 0;
      for (const u of inc.get(v)) { const a = fn[u * 3], b = fn[u * 3 + 1], c = fn[u * 3 + 2], l = Math.hypot(a, b, c) || 1; if ((a * X + b * Y + c * Z) / (l * L) > .62) { nxs += a; nys += b; nzs += c; } }
      if (outer) { const g1 = grad(shape, vs[v * 3], vs[v * 3 + 1], vs[v * 3 + 2], .02); nxs = g1[0]; nys = g1[1]; nzs = g1[2]; }
      const l = Math.hypot(nxs, nys, nzs) || 1; nor[o] = nxs / l; nor[o + 1] = nys / l; nor[o + 2] = nzs / l;
      const x = vs[v * 3], y = vs[v * 3 + 1], z = vs[v * 3 + 2]; pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; r = Math.max(r, Math.hypot(x - cx, y - cy, z - cz));
      let ao = 1; if (outer) { const s1 = shape(x + nor[o] * .07, y + nor[o + 1] * .07, z + nor[o + 2] * .07) / .07, s2 = shape(x + nor[o] * .2, y + nor[o + 1] * .2, z + nor[o + 2] * .2) / .2; ao = Math.max(.25, Math.min(1, .2 + .35 * Math.min(1, s1) + .5 * Math.min(1, s2))); }
      const e = t * 6 + q * 2; ext[e] = outer; ext[e + 1] = ao;
    }
  }
  return { pos, nor, ext, vol: Math.abs(vol), center: [cx, cy, cz], r };
}
