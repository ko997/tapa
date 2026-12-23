// 모든 소리를 그 자리에서 합성한다. 녹음 파일은 쓰지 않는다.
const TAU = Math.PI * 2;
export function synth(sr, rnd = Math.random) {
  const buf = s => new Float32Array(Math.ceil(s * sr)), nz = () => rnd() * 2 - 1;
  // 2차 필터
  const bq = (type, f, Q) => { const w = TAU * Math.min(f, sr * .45) / sr, a = Math.sin(w) / (2 * Q), c = Math.cos(w); let b0, b1, b2; if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -1 - c; b0 = b2 = -b1 / 2; } else { b0 = a; b1 = 0; b2 = -a; } const a0 = 1 + a, a1 = -2 * c, a2 = 1 - a; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return x => { const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
  const add = (o, at, dur, fn) => { const s = at * sr | 0, n = Math.min(o.length - s, dur * sr | 0); for (let i = 0; i < n; i++) o[s + i] += fn(i / sr, i); };
  const norm = (o, p = .9) => { let m = 0; for (const v of o) m = Math.max(m, Math.abs(v)); const k = p / (m || 1); for (let i = 0; i < o.length; i++) o[i] *= k; return o; };
  const sat = (o, k) => { for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] * k); return o; };
  // 돌 알갱이 하나: 짧은 잡음으로 때린 비조화 공명
  const grain = (o, at, f, a, d) => { const b1 = bq('bp', f, 5), b2 = bq('bp', f * 1.63, 7), b3 = bq('bp', f * 2.41, 6); add(o, at, d * 6, t => { const x = t < .0016 ? nz() : 0; return a * (b1(x) * 3 + b2(x) * 2 + b3(x) * 1.3) * Math.exp(-t / d) + a * .10 * nz() * Math.exp(-t / (d * .35)); }); };
  const R = {};
  // 키캡이 콘크리트를 때리는 소리
  R.hit = Array.from({ length: 7 }, () => { const o = buf(.5), lp = bq('lp', 2600 + rnd() * 1500, .8), bp = bq('bp', 340 + rnd() * 160, 1.1), f = 62 + rnd() * 26;
    add(o, 0, .5, t => .95 * Math.sin(TAU * (f * t + 34 * (1 - Math.exp(-t * 38)) / 38 * 2.2)) * Math.exp(-t * 17) + 1.9 * bp(nz()) * Math.exp(-t * 34) + 1.1 * lp(nz()) * Math.exp(-t * 95) + (t < .002 ? nz() * .9 : 0));
    let at = .012; for (let i = 0; i < 11; i++) { at += .006 + rnd() * .038; grain(o, at, 700 + rnd() * 3200, .30 * Math.exp(-at * 5) * (.4 + rnd()), .006 + rnd() * .012); } return norm(sat(o, 1.5), .9); });
  // 덩어리가 떨어져 나가는 소리
  R.crumble = Array.from({ length: 4 }, () => { const o = buf(1.7), lp = bq('lp', 520, .7), lp2 = bq('lp', 1700, .7); add(o, 0, 1.4, t => 1.3 * lp(nz()) * Math.exp(-t * 5.5) + .35 * lp2(nz()) * Math.exp(-t * 4) * (.5 + .5 * Math.sin(t * 61 + 3 * Math.sin(t * 23))));
    add(o, 0, .5, t => .9 * Math.sin(TAU * 46 * t) * Math.exp(-t * 11)); let at = 0; while (at < 1.4) { at += -Math.log(1 - rnd()) * .014 * (1 + at * 2.6); const big = rnd() < .18; grain(o, at, big ? 260 + rnd() * 500 : 800 + rnd() * 2600, (big ? .8 : .38) * Math.exp(-at * 2.1) * (.3 + rnd()), big ? .02 : .006 + rnd() * .01); } return norm(sat(o, 1.3), .9); });
  // 물 튀김
  const splash = (dur, big) => { const o = buf(dur), a = bq('bp', big ? 520 : 1250, .7), b = bq('hp', 2400, .7), c = bq('lp', 260, .8); add(o, 0, dur, t => { const e = (1 - Math.exp(-t * 90)) * Math.exp(-t * (big ? 5 : 11)); return 1.2 * a(nz()) * e + .34 * b(nz()) * (1 - Math.exp(-t * 26)) * Math.exp(-t * (big ? 3.6 : 8)) + (big ? 2.2 * c(nz()) * Math.exp(-t * 8) : 0); });
    for (let i = 0; i < (big ? 26 : 9); i++) { const at = .02 + rnd() * dur * .55, f = (big ? 260 : 620) + rnd() * 900, d = .012 + rnd() * .03, g = .12 + rnd() * .16; add(o, at, d * 6, t => g * Math.sin(TAU * f * (t + 7 * t * t)) * Math.exp(-t / d)); } return norm(o, .9); };
  R.plip = [0, 1, 2, 3].map(() => splash(.5, false)); R.splash = [0, 1, 2].map(() => splash(1.5, true));
  // 자판 소리
  R.clack = Array.from({ length: 6 }, () => { const o = buf(.13), a = bq('bp', 1750 + rnd() * 700, 6), b = bq('bp', 3600 + rnd() * 900, 5), c = bq('bp', 310 + rnd() * 90, 3); add(o, 0, .13, t => { const x = (t < .0015 ? nz() : 0) + (t > .011 && t < .0128 ? nz() * 1.3 : 0); return (2.4 * a(x) + 1.6 * b(x) + 3.2 * c(x)) * Math.exp(-t * 30); }); return norm(o, .8); });
  // 거대한 엔터
  R.boom = [0].map(() => { const o = buf(3.2), lp = bq('lp', 170, .8), m = bq('lp', 900, .7); add(o, 0, 3.2, t => 1.6 * Math.sin(TAU * (31 * t + 60 * (1 - Math.exp(-t * 15)) / 15)) * Math.exp(-t * 2.4) + 3.2 * lp(nz()) * Math.exp(-t * 3) + 1.6 * m(nz()) * Math.exp(-t * 13) + (t < .004 ? nz() : 0)); let at = .03; while (at < 2) { at += -Math.log(1 - rnd()) * .017 * (1 + at * 1.8); grain(o, at, 240 + rnd() * 2400, .75 * Math.exp(-at * 1.7) * (.3 + rnd()), .008 + rnd() * .016); } return norm(sat(o, 1.6), .95); });
  R.thunder = [0, 1].map(() => { const o = buf(6), a = bq('lp', 130, .7), b = bq('lp', 420, .7); let e = 0, tg = 1, k = 0; add(o, 0, 6, (t, i) => { if (i % 2205 === 0) tg = .25 + rnd() * rnd() * 1.6; e += (tg - e) * .0009; return (3 * a(nz()) + 1.0 * b(nz()) * Math.exp(-t * 1.6)) * e * (1 - Math.exp(-t * 9)) * Math.exp(-t * .75); }); return norm(o, .9); });
  // 비 (이어지는 고리)
  const loop = (dur, fn) => { const x = .6, o = buf(dur + x); fn(o, dur + x); const n = dur * sr | 0, m = x * sr | 0, r = o.slice(0, n); for (let i = 0; i < m; i++) { const k = i / m; r[i] = o[i] * Math.sqrt(k) + o[n + i] * Math.sqrt(1 - k); } return r; };
  R.rain = [norm(loop(7, (o, d) => { const a = bq('hp', 900, .6), b = bq('lp', 6800, .6), c = bq('bp', 420, .5); add(o, 0, d, () => { const w = nz(); return .30 * b(a(w)) + .20 * c(w); }); for (let i = 0; i < 620; i++) { const f = 900 + rnd() * 3800, g = .05 + rnd() * rnd() * .30, q = .002 + rnd() * .006; add(o, rnd() * (d - .1), q * 7, t => g * Math.sin(TAU * f * (t + 5 * t * t)) * Math.exp(-t / q)); } }), .55)];
  R.wind = [norm(loop(9, (o, d) => { const a = bq('bp', 230, .8), b = bq('bp', 520, 2.5); add(o, 0, d, t => (a(nz()) * (.7 + .3 * Math.sin(TAU * t / 4.5)) + .35 * b(nz()) * (.5 + .5 * Math.sin(TAU * t / 3 + 1)))); }), .5)];
  // 잔잔한 뒤에 울리는 음 (물컵 같은 유리 종)
  R.note = [(() => { const o = buf(4.5); [[1, 1, 1.5], [2.004, .34, 1.0], [3.01, .10, .55], [4.21, .10, .34], [6.8, .03, .12]].forEach(([m, g, d]) => add(o, 0, 4.5, t => g * Math.sin(TAU * 261.63 * m * t) * Math.exp(-t / d) * (1 - Math.exp(-t * 260)))); return norm(o, .8); })()];
  R.ir = [0, 1].map(() => { const o = buf(3.4); let y = 0; for (let i = 0; i < o.length; i++) { const t = i / sr, k = .12 + .55 * Math.exp(-t * 2.1); y += (nz() - y) * k; o[i] = y * Math.exp(-t * 2.0) * (t < .018 ? t / .018 : 1); } return o; });
  return R;
}
export class Sound {
  constructor() { this.vol = 1; this.on = true; this.ctx = null; this.last = {}; }
  get level() { return this.vol ? .62 : .2; }
  start() {
    if (this.dead) return; if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume().catch(() => 0); return; }
    try { this.open(); } catch (e) { console.warn('소리를 켜지 못했습니다', e); this.dead = true; this.ctx?.close?.().catch(() => 0); this.ctx = null; }   // 소리가 안 돼도 게임은 계속된다
  }
  open() {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) { this.dead = true; return; } const c = this.ctx = new C({ latencyHint: 'interactive' }), rate = this.rate || c.sampleRate;
    const raw = this.raw || synth(rate); this.raw = null; this.B = {}; for (const k in raw) this.B[k] = raw[k].map(d => { const b = c.createBuffer(1, d.length, rate); b.copyToChannel(d, 0); return b; });
    // 잔향은 장치의 표본율(44.1, 48, 96kHz …)과 꼭 같아야 해서 맞춰 다시 뽑는다
    const step = rate / c.sampleRate, n = Math.floor((raw.ir[0].length - 1) / step), ir = c.createBuffer(2, n, c.sampleRate); raw.ir.forEach((d, ch) => { const o = ir.getChannelData(ch); for (let i = 0; i < n; i++) { const x = i * step, k = x | 0; o[i] = d[k] + (d[k + 1] - d[k]) * (x - k); } });
    this.master = c.createGain(); this.master.gain.value = this.on ? this.level : 0; const cp = this.cp = c.createDynamicsCompressor(); cp.threshold.value = -20; cp.ratio.value = 3.2; cp.knee.value = 12; cp.attack.value = .004; cp.release.value = .18; const li = c.createDynamicsCompressor(); li.threshold.value = -5; li.ratio.value = 20; li.knee.value = 0; li.attack.value = .001; li.release.value = .09; const tr = c.createGain(); tr.gain.value = .8; this.bus = c.createGain(); this.bus.connect(this.master); this.master.connect(cp).connect(li).connect(tr).connect(c.destination);
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = .55; this.rev.connect(rg).connect(this.master);
    const lo = (n, v) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.B[n][0]; s.loop = true; g.gain.value = 0; g.gain.linearRampToValueAtTime(v, c.currentTime + 1.5); s.connect(g).connect(this.master); s.start(); return g; };
    this.rainG = lo('rain', .30); this.windG = lo('wind', .14);
  }
  play(n, { gain = 1, rate = 1, pan = 0, wet = .15, gap = 0, delay = 0, lp = 0 } = {}) {
    const c = this.ctx; if (!c || !this.on) return; const now = c.currentTime; if (gap && now - (this.last[n] || -9) < gap) return; this.last[n] = now;
    const s = c.createBufferSource(), a = this.B[n]; let k = Math.random() * a.length | 0; if (a.length > 1 && k === this.prev?.[n]) k = (k + 1) % a.length; (this.prev ??= {})[n] = k; s.buffer = a[k]; s.playbackRate.value = rate * (n === 'note' ? 1 : .93 + Math.random() * .14);
    const g = c.createGain(); g.gain.value = gain; let x = s; if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; x = x.connect(f); } x = x.connect(g); if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); x = x.connect(p); }
    x.connect(n === 'boom' || n === 'thunder' || n === 'note' ? this.master : this.bus); if (wet) { const w = c.createGain(); w.gain.value = wet; x.connect(w).connect(this.rev); } s.start(now + delay);
  }
  weather(rain, wind) { if (!this.rainG) return; const t = this.ctx.currentTime; this.rainG.gain.setTargetAtTime(rain * .34, t, .3); this.windG.gain.setTargetAtTime(wind * .17, t, .5); }
  duck() { if (!this.bus) return; const t = this.ctx.currentTime, g = this.bus.gain; g.cancelScheduledValues(t); g.setTargetAtTime(.5, t, .01); g.setTargetAtTime(1, t + .28, .16); }
  // 해가 드는 화음
  pad() {
    const c = this.ctx; if (!c || !this.on) return; const t = c.currentTime, g = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(1300, t + 8); f.frequency.linearRampToValueAtTime(300, t + 20);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.075, t + 5); g.gain.linearRampToValueAtTime(.045, t + 13); g.gain.linearRampToValueAtTime(0, t + 24); f.connect(g).connect(this.master); g.connect(this.rev);
    for (const [h, a] of [[73.42, .9], [110, .8], [146.83, .7], [220, .5], [277.18, .28], [329.63, .3], [440, .14]]) for (const d of [-3, 3]) { const o = c.createOscillator(), q = c.createGain(); o.type = 'triangle'; o.frequency.value = h; o.detune.value = d + Math.random() * 2; q.gain.value = a; o.connect(q).connect(f); o.start(t); o.stop(t + 25); }
  }
  // 보통 → 작게 → 끔
  cycle() { if (this.on && this.vol) this.vol = 0; else if (this.on) this.on = false; else { this.on = true; this.vol = 1; } if (this.master) this.master.gain.setTargetAtTime(this.on ? this.level : 0, this.ctx.currentTime, .03); return this.on ? this.vol ? '소리 보통' : '소리 작게' : '소리 꺼짐'; }
}
