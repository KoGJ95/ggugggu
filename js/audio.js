// 모든 소리를 실시간 합성한다 (음원 파일 없음 → 저작권 걱정 없음)
let ac, master, musicBus, sfxBus, verb, noiseBuf, ks, cur = null, timer = null, vol = { music: 0.7, sfx: 0.9 }, intense = 0;
const now = () => ac.currentTime;
export function initAudio() {
  if (ac) { if (ac.state !== 'running') ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC();
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(ac.destination);
  master = ac.createGain(); master.gain.value = 0.85; master.connect(comp);
  musicBus = ac.createGain(); sfxBus = ac.createGain(); musicBus.connect(master); sfxBus.connect(master);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const ir = ac.createBuffer(2, ac.sampleRate * 2, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3.2); }
  verb = ac.createConvolver(); verb.buffer = ir; const vg = ac.createGain(); vg.gain.value = 0.32; verb.connect(vg); vg.connect(master);
  { // 우드(oud) 풍의 줄 소리: Karplus-Strong
    const sr = ac.sampleRate, N = Math.round(sr / 220), L = sr * 2; ks = ac.createBuffer(1, L, sr); const d = ks.getChannelData(0), r = new Float32Array(N); let pv = 0;
    for (let i = 0; i < N; i++) { pv = pv * 0.4 + (Math.random() * 2 - 1) * 0.6; r[i] = pv; }
    for (let i = 0, j = 0; i < L; i++) { const k = (j + 1) % N, v = (r[j] + r[k]) * 0.5 * 0.9965; d[i] = r[j] * Math.min(1, (L - i) / 4000); r[j] = v; j = k; }
  }
  setVolume(vol);
  if (cur) { const c = cur; cur = null; music(c); }
}
export function setVolume(v) { vol = { ...vol, ...v }; if (ac) { musicBus.gain.setTargetAtTime(vol.music * 0.55, now(), 0.05); sfxBus.gain.setTargetAtTime(vol.sfx, now(), 0.05); } }
export function duck(on) { if (ac) musicBus.gain.setTargetAtTime(vol.music * (on ? 0.18 : 0.55), now(), 0.15); }
export function suspend(h) { if (ac) h ? ac.suspend() : ac.resume(); }
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function tone(f0, f1, dur, type, v, { t = now(), a = 0.004, bus = sfxBus, wet = 0, lp } = {}) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur); env(g, t, a, v, dur);
  let n = o; if (lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); n = f; } n.connect(g); g.connect(bus); if (wet) { const w = ac.createGain(); w.gain.value = wet; g.connect(w); w.connect(verb); } o.start(t); o.stop(t + a + dur + 0.05);
}
function noise(dur, type, f0, f1, v, { t = now(), q = 1, a = 0.003, bus = sfxBus, wet = 0 } = {}) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); env(g, t, a, v, dur); s.connect(f); f.connect(g); g.connect(bus); if (wet) { const w = ac.createGain(); w.gain.value = wet; g.connect(w); w.connect(verb); } s.start(t, Math.random() * 0.8); s.stop(t + a + dur + 0.05);
}
function pluck(f, t, v, bus = musicBus, dur = 1.6) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = ks; s.playbackRate.value = f / 220; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(g); g.connect(bus); const w = ac.createGain(); w.gain.value = 0.5; g.connect(w); w.connect(verb); s.start(t); s.stop(t + dur); }
// 새끼 고양이처럼 높고 짧은 '먀아' (기본음 약 900→1400→950Hz)
export function meow(p = 1, len = 0.3, v = 0.5) {
  if (!ac) return; const t = now(), q = p * (0.97 + Math.random() * 0.06), g = ac.createGain(), body = ac.createGain(), f1 = ac.createBiquadFilter(), f2 = ac.createBiquadFilter(), vib = ac.createOscillator(), vg = ac.createGain();
  const line = (o, m) => { o.frequency.setValueAtTime(900 * q * m, t); o.frequency.linearRampToValueAtTime(1400 * q * m, t + len * 0.38); o.frequency.linearRampToValueAtTime(950 * q * m, t + len); };
  vib.frequency.value = 17; vg.gain.value = 26 * q; vib.connect(vg);
  for (const [type, m, a] of [['triangle', 1, 0.75], ['sawtooth', 1.003, 0.2], ['sine', 2, 0.16]]) { const o = ac.createOscillator(), a1 = ac.createGain(); o.type = type; line(o, m); vg.connect(o.frequency); a1.gain.value = a; o.connect(a1); a1.connect(body); o.start(t); o.stop(t + len + 0.05); }
  f1.type = 'peaking'; f1.Q.value = 2.5; f1.gain.value = 9; f1.frequency.setValueAtTime(1300, t); f1.frequency.linearRampToValueAtTime(2400, t + len * 0.45); f1.frequency.linearRampToValueAtTime(1500, t + len); f2.type = 'lowpass'; f2.frequency.setValueAtTime(2600, t); f2.frequency.linearRampToValueAtTime(5600, t + len * 0.4); f2.frequency.linearRampToValueAtTime(2200, t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v * 0.62, t + len * 0.16); g.gain.setValueAtTime(v * 0.62, t + len * 0.5); g.gain.linearRampToValueAtTime(0.0001, t + len);
  body.connect(f1); f1.connect(f2); f2.connect(g); g.connect(sfxBus); const w = ac.createGain(); w.gain.value = 0.2; g.connect(w); w.connect(verb); vib.start(t); vib.stop(t + len + 0.05);
}
export function purr(len = 1.6) { if (!ac) return; const t = now(); for (let i = 0; i < len * 24; i++) noise(0.03, 'lowpass', 190, 120, 0.22 * Math.sin((i / (len * 24)) * Math.PI), { t: t + i / 24 }); }
const S = {
  jump: () => { noise(0.12, 'bandpass', 500, 1400, 0.12); tone(230, 420, 0.1, 'sine', 0.09); },
  djump: () => { tone(520, 1250, 0.28, 'sine', 0.18, { wet: 0.8 }); tone(780, 1870, 0.28, 'triangle', 0.08, { wet: 0.8 }); },
  leap: () => noise(0.3, 'bandpass', 400, 2200, 0.2), dash: () => noise(0.2, 'bandpass', 1600, 400, 0.3, { q: 0.8 }),
  land: (e) => { const v = Math.min(0.3, (e.v || 200) / 2600); noise(0.08, 'lowpass', 500, 120, v); tone(130, 60, 0.08, 'sine', v); },
  step: () => noise(0.035, 'bandpass', 900 + Math.random() * 500, 500, 0.045), skid: () => noise(0.16, 'highpass', 2400, 1500, 0.06),
  grab: () => { noise(0.05, 'highpass', 2600, 3400, 0.12); tone(170, 110, 0.07, 'triangle', 0.16); }, climb: () => noise(0.14, 'bandpass', 700, 1300, 0.09),
  swipe: (e) => { noise(0.11, 'bandpass', e.n === 3 ? 900 : 1700, e.n === 3 ? 3800 : 4200, 0.22, { q: 1.4 }); if (e.n === 3 || Math.random() < 0.14) meow(1.15, 0.13, 0.26); },
  hit: (e) => { noise(0.09, 'lowpass', 2800, 300, 0.45); tone(e.big || e.crit ? 190 : 250, 55, 0.14, 'square', 0.16, { lp: 900 }); if (e.crit) tone(900, 1800, 0.12, 'triangle', 0.14, { wet: 0.6 }); },
  kill: () => { tone(1500, 2300, 0.07, 'square', 0.07, { lp: 3000 }); tone(1900, 500, 0.3, 'square', 0.07, { t: now() + 0.08, lp: 2600 }); noise(0.2, 'lowpass', 1500, 200, 0.3); },
  parry: () => { for (const f of [1320, 1980, 2790, 3520]) tone(f, f * 0.995, 0.6, 'sine', 0.12, { wet: 0.9 }); noise(0.05, 'highpass', 4000, 6000, 0.3); },
  block: () => { tone(620, 560, 0.14, 'square', 0.08, { lp: 2400, wet: 0.3 }); noise(0.05, 'highpass', 2000, 3000, 0.2); }, guard: () => noise(0.07, 'bandpass', 1400, 2200, 0.08),
  hurt: () => { meow(1.18, 0.2, 0.5); tone(160, 60, 0.16, 'sawtooth', 0.14, { lp: 700 }); }, die: () => { meow(0.86, 0.55, 0.45); tone(660, 220, 0.5, 'triangle', 0.1, { wet: 0.6 }); },
  bell: () => { const k = 1 + Math.random() * 0.05; tone(1760 * k, 1760 * k, 0.32, 'sine', 0.1, { wet: 0.4 }); tone(2637 * k, 2637 * k, 0.42, 'sine', 0.07, { wet: 0.4, t: now() + 0.05 }); },
  churu: () => { purr(0.7); [660, 880, 1100].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.14, { t: now() + i * 0.07, wet: 0.4 })); },
  gold: () => [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, f, 0.5, 'triangle', 0.14, { t: now() + i * 0.08, wet: 0.8 })), heart: () => { S.gold(); meow(1.08, 0.36, 0.45); },
  cp: () => { [587, 740, 880].forEach((f, i) => pluck(f, now() + i * 0.09, 0.5, sfxBus)); purr(0.9); },
  spike: () => { tone(900, 2600, 0.07, 'sawtooth', 0.06, { lp: 4000 }); noise(0.08, 'highpass', 3000, 5000, 0.16); }, crack: () => noise(0.14, 'bandpass', 700, 300, 0.25), tilefall: () => noise(0.25, 'lowpass', 500, 150, 0.25), break: () => { noise(0.3, 'lowpass', 900, 100, 0.4); tone(90, 40, 0.2, 'sine', 0.3); },
  plate: () => { tone(200, 120, 0.09, 'square', 0.12, { lp: 900 }); noise(0.05, 'lowpass', 700, 300, 0.3); }, gate: () => { for (let i = 0; i < 7; i++) noise(0.04, 'bandpass', 1500, 900, 0.14, { t: now() + i * 0.065, q: 3 }); }, gateclose: () => { for (let i = 0; i < 5; i++) noise(0.04, 'bandpass', 1300, 800, 0.13, { t: now() + i * 0.08, q: 3 }); noise(0.2, 'lowpass', 400, 80, 0.45, { t: now() + 0.45 }); },
  chomp: () => { noise(0.06, 'highpass', 1800, 2600, 0.2); tone(150, 70, 0.1, 'square', 0.12, { lp: 700 }); }, swing: () => noise(0.4, 'bandpass', 260, 620, 0.2, { a: 0.12, q: 2 }), dart: () => noise(0.12, 'highpass', 1500, 3600, 0.13), pop: () => noise(0.06, 'bandpass', 1200, 600, 0.1),
  alert: () => { tone(880, 880, 0.07, 'square', 0.07, { lp: 3000 }); tone(1320, 1320, 0.12, 'square', 0.07, { t: now() + 0.08, lp: 3000 }); }, wind: () => tone(1900, 3200, 0.2, 'sine', 0.08, { wet: 0.5 }), slash: () => noise(0.15, 'bandpass', 3600, 900, 0.22, { q: 1.2 }),
  hiss: () => noise(0.4, 'highpass', 4500, 6500, 0.12, { a: 0.1 }), spit: () => tone(700, 250, 0.12, 'triangle', 0.15), screech: () => tone(2300, 3300, 0.22, 'sawtooth', 0.05, { lp: 5000 }),
  roar: () => { tone(120, 62, 0.8, 'sawtooth', 0.3, { lp: 500, a: 0.08, wet: 0.4 }); noise(0.7, 'lowpass', 500, 160, 0.24, { a: 0.06 }); }, slam: () => { tone(110, 32, 0.45, 'sine', 0.6); noise(0.4, 'lowpass', 1000, 60, 0.5); },
  tele: () => { tone(300, 1500, 0.35, 'sine', 0.13, { wet: 0.9 }); tone(1500, 300, 0.35, 'triangle', 0.06, { wet: 0.9 }); }, orb: () => tone(420, 900, 0.22, 'triangle', 0.15, { wet: 0.5 }), rumble: () => noise(0.9, 'lowpass', 140, 90, 0.6, { a: 0.2 }), pillar: () => { noise(0.35, 'lowpass', 1600, 200, 0.4); tone(90, 220, 0.25, 'sawtooth', 0.12, { lp: 600 }); },
  boss: () => { S.roar(); [146.8, 155.6, 220].forEach((f) => tone(f, f, 1.6, 'sawtooth', 0.09, { lp: 900, a: 0.05, wet: 0.8 })); }, win: () => { [587, 740, 880, 1175].forEach((f, i) => pluck(f, now() + i * 0.12, 0.6, sfxBus, 2)); meow(1.08, 0.38, 0.5); },
  rewind: () => { tone(1400, 300, 0.5, 'sawtooth', 0.05, { lp: 1800, wet: 0.8 }); noise(0.5, 'bandpass', 3000, 500, 0.12, { a: 0.1 }); }, ui: () => tone(740, 880, 0.06, 'triangle', 0.12), ok: () => { tone(660, 660, 0.07, 'triangle', 0.14); tone(990, 990, 0.14, 'triangle', 0.14, { t: now() + 0.07, wet: 0.3 }); }, no: () => tone(220, 160, 0.16, 'square', 0.07, { lp: 900 }), page: () => noise(0.3, 'bandpass', 1200, 3000, 0.12, { a: 0.08 }), meow: () => meow(),
};
export function sfx(n, e = {}) { if (!ac || !S[n] || ac.state !== 'running') return; try { S[n](e); } catch { /* 소리 실패는 게임을 막지 않는다 */ } }

// ───────── 음악 ─────────
const MIN = [0, 2, 3, 5, 7, 8, 10], MAJ = [0, 2, 4, 5, 7, 9, 11], LYD = [0, 2, 4, 6, 7, 9, 11], MIX = [0, 2, 4, 5, 7, 9, 10];
const SONG = { // 밝은 장조 + 오르골과 우쿨렐레 느낌
  title: { bpm: 84, root: 174.6, sc: MAJ, mel: ['4...2...4.5.7...', '6...4...2.......', '3...5...4.3.2...', '1...2...0.......'], bass: ['0...4...', '5...4...', '3...5...', '4...0...'], dr: null, pad: 0.035, chime: 1 },
  hills: { bpm: 112, root: 174.6, sc: MAJ, mel: ['0.2.4.4.5.4.2...', '3.3.2.2.1...4...', '0.2.4.4.5.7.5.4.', '3.2.1.2.0.......', '7...5.4.5...4.2.', '3.4.5.3.4.......', '7...5.4.5.7.4.2.', '1.2.3.1.0.......'], bass: ['0.4.0.4.', '3.5.4.4.', '0.4.5.4.', '3.4.0.0.'], dr: 'D..kt..kD.Dkt..k', pad: 0.02, chime: 1 },
  box: { bpm: 96, root: 146.8, sc: MIX, mel: ['0...2.0.4...2...', '6.5.4.2.4.......', '0...2.0.4.5.6...', '5.4.2.1.0.......', '................', '4.4.2...5.5.4...'], bass: ['0...4.0.', '6...4...', '3...0...', '4...0.4.'], dr: 'D...t.k.D.k.t...', pad: 0.022 },
  toy: { bpm: 128, root: 164.8, sc: MAJ, mel: ['0.4.2.4.0.4.2.4.', '1.5.3.5.4.......', '0.4.2.4.5.7.6.5.', '4.3.2.1.0.......', '7.7.6.5.4.2.4...', '5.5.4.3.2...1...'], bass: ['0.4.2.4.', '1.5.4.4.', '3.5.0.4.', '4.4.0.0.'], dr: 'Dkt.Dkt.DktkDkt.', pad: 0.015, chime: 1 },
  candy: { bpm: 92, root: 185, sc: LYD, mel: ['4.2.7...6.4.2...', '3.1.5...4.2.0...', '4.2.7...8.7.6...', '4.5.4.2.0.......', '................', '2.4.6.4.2.4.1...'], bass: ['0...4...', '3...0...', '5...3...', '4...0...'], dr: 'D..k..t.D..k..t.', pad: 0.035, chime: 1 },
  castle: { bpm: 108, root: 155.6, sc: MAJ, mel: ['0...4...7.6.5.4.', '5...3...4.......', '2...4...7.8.9...', '7.6.5.6.7.......', '4.4.5.4.2...0...', '3.3.4.3.1...4...'], bass: ['0.4.0.4.', '5.4.3.4.', '3.5.4.5.', '4.4.0.4.'], dr: 'D.k.t.k.D.Dkt.k.', pad: 0.035, chime: 1 },
  boss: { bpm: 146, root: 146.8, sc: MIN, mel: ['0.0.2.0.4.2.0...', '4.4.5.4.7.5.4...', '7.6.5.4.5.4.2...', '1.2.4.2.1.1.0...'], bass: ['00.00.4.', '00.00.4.', '33.33.5.', '44.44.0.'], dr: 'DktkDktkDkDktktk', pad: 0.035 },
  ending: { bpm: 88, root: 174.6, sc: MAJ, mel: ['2.4.7...6.4.2...', '3.5.7...5.4.2...', '2.4.7.8.9.8.7...', '4.3.2.1.0.......'], bass: ['0...4...', '3...4...', '5...3...', '4...0...'], dr: null, pad: 0.04, chime: 1 },
};
export function setIntense(v) { intense = v; }
export function music(name) {
  if (cur === name) return; cur = name; if (!ac) return; clearInterval(timer); if (!name) return;
  const M = SONG[name], st = 60 / M.bpm / 4; let n = 0, nt = now() + 0.15; const deg = (d, o = 0) => M.root * Math.pow(2, (M.sc[d % 7] + 12 * (Math.floor(d / 7) + o)) / 12);
  const tick = () => {
    if (ac.state !== 'running') return; if (nt < now() - 0.3) nt = now() + 0.05;
    while (nt < now() + 0.22) {
      const bar = Math.floor(n / 32), s8 = (n % 32) >> 1, on8 = n % 2 === 0, ml = M.mel[bar % M.mel.length][s8];
      if (on8 && ml !== '.') { const d = +ml; pluck(deg(d, 1), nt, 0.34); if (Math.random() < 0.3) pluck(deg(d, 1), nt + st * 1.5, 0.12); if (M.chime) tone(deg(d, 2), deg(d, 2), 0.9, 'sine', 0.035, { t: nt, bus: musicBus, wet: 0.9 }); if (bar % (M.mel.length * 2) >= M.mel.length && s8 % 4 === 0) ney(deg(d, 1), nt, st * 7); }
      const b = M.bass[(bar >> 0) % M.bass.length][(n % 32) >> 2 & 7]; if (n % 4 === 0 && b !== '.') pluck(deg(+b, -1), nt, 0.5);
      if (M.dr || intense) { const c = (M.dr || 'D.tkD.t.D.tkDkt.')[n % 16], v = intense ? 1.35 : 0.8; if (c === 'D') { tone(125, 52, 0.2, 'sine', 0.36 * v, { t: nt, bus: musicBus }); noise(0.03, 'lowpass', 600, 200, 0.2 * v, { t: nt, bus: musicBus }); } else if (c === 't') { noise(0.06, 'bandpass', 2600, 1900, 0.17 * v, { t: nt, bus: musicBus, q: 1.5 }); tone(430, 380, 0.05, 'sine', 0.1 * v, { t: nt, bus: musicBus }); } else if (c === 'k') noise(0.035, 'bandpass', 3600, 3000, 0.07 * v, { t: nt, bus: musicBus, q: 2 }); if (intense && n % 2 === 0) noise(0.04, 'highpass', 6500, 7500, 0.05, { t: nt, bus: musicBus }); }
      if (n % 32 === 0 && M.pad) for (const d of [0, 4]) for (const det of [0.997, 1.003]) tone(deg(d + +(M.bass[bar % M.bass.length][0]), 0) * det, deg(d + +(M.bass[bar % M.bass.length][0]), 0) * det, st * 30, 'sawtooth', M.pad, { t: nt, a: st * 8, bus: musicBus, lp: 620, wet: 0.5 });
      n++; nt += st;
    }
  };
  tick(); timer = setInterval(tick, 60);
}
function ney(f, t, d) { const o = ac.createOscillator(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f * 0.97, t); o.frequency.linearRampToValueAtTime(f, t + 0.08); l.frequency.value = 5.2; lg.gain.value = f * 0.008; l.connect(lg); lg.connect(o.frequency); env(g, t, 0.09, 0.075, d); o.connect(g); g.connect(musicBus); g.connect(verb); o.start(t); l.start(t); o.stop(t + d + 0.2); l.stop(t + d + 0.2); noise(d * 0.8, 'bandpass', f * 2, f * 2, 0.012, { t, q: 4, a: 0.08, bus: musicBus }); }
