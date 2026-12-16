// 모든 소리를 실시간 합성한다 (음원 파일 없음 → 저작권 걱정 없음)
let ac, master, musicBus, musicWet, sfxBus, verb, noiseBuf, ks, cur = null, timer = null, vol = { music: 0.7, sfx: 0.9 }, intense = 0;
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
  musicWet = ac.createGain(); musicWet.connect(verb); // 새 시퀀서의 리버브 센드: 음악 볼륨·duck을 같이 따라간다
  { // 우드(oud) 풍의 줄 소리: Karplus-Strong
    const sr = ac.sampleRate, N = Math.round(sr / 220), L = sr * 2; ks = ac.createBuffer(1, L, sr); const d = ks.getChannelData(0), r = new Float32Array(N); let pv = 0;
    for (let i = 0; i < N; i++) { pv = pv * 0.4 + (Math.random() * 2 - 1) * 0.6; r[i] = pv; }
    for (let i = 0, j = 0; i < L; i++) { const k = (j + 1) % N, v = (r[j] + r[k]) * 0.5 * 0.9965; d[i] = r[j] * Math.min(1, (L - i) / 4000); r[j] = v; j = k; }
  }
  setVolume(vol);
  if (cur) { const c = cur; cur = null; music(c, curOpt); }
}
let ducked = false; // musicWet 은 기본 볼륨(0.7)·duck 해제일 때 1 → 미리듣기와 같은 리버브 비율
export function setVolume(v) { vol = { ...vol, ...v }; if (ac) { musicBus.gain.setTargetAtTime(vol.music * (ducked ? 0.18 : 0.55), now(), 0.05); musicWet.gain.setTargetAtTime(vol.music / 0.7 * (ducked ? 0.18 / 0.55 : 1), now(), 0.05); sfxBus.gain.setTargetAtTime(vol.sfx, now(), 0.05); } }
export function duck(on) { ducked = !!on; if (ac) { musicBus.gain.setTargetAtTime(vol.music * (on ? 0.18 : 0.55), now(), 0.15); musicWet.gain.setTargetAtTime(vol.music / 0.7 * (on ? 0.18 / 0.55 : 1), now(), 0.15); } }
export function suspend(h) { if (ac) h ? ac.suspend() : ac.resume(); }
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function tone(f0, f1, dur, type, v, { t = now(), a = 0.004, bus = sfxBus, wet = 0, lp } = {}) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur); env(g, t, a, v, dur);
  let n = o; if (lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); n = f; } n.connect(g); g.connect(bus); if (wet) { const w = ac.createGain(); w.gain.value = wet; g.connect(w); w.connect(verb); } o.start(t); o.stop(t + a + dur + 0.05);
}
function noise(dur, type, f0, f1, v, { t = now(), q = 1, a = 0.003, bus = sfxBus, wet = 0, wb = verb } = {}) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); env(g, t, a, v, dur); s.connect(f); f.connect(g); g.connect(bus); if (wet) { const w = ac.createGain(); w.gain.value = wet; g.connect(w); w.connect(wb); } s.start(t, Math.random() * 0.8); s.stop(t + a + dur + 0.05);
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
  lamp: () => { tone(1320, 1320, 0.5, 'sine', 0.09, { wet: 0.6 }); tone(1980, 1980, 0.6, 'sine', 0.05, { wet: 0.6, t: now() + 0.04 }); }, lampwarn: () => { for (let i = 0; i < 4; i++) tone(1500, 1500, 0.05, 'sine', 0.05, { t: now() + i * 0.3, wet: 0.3 }); }, lampoff: () => tone(900, 300, 0.3, 'sine', 0.06, { wet: 0.5 }), // 방울등: 켜짐·꺼지기 1.2초 전 째깍·꺼짐
  split: () => { noise(0.18, 'lowpass', 1600, 500, 0.3); tone(520, 760, 0.1, 'triangle', 0.08); }, poof: () => { noise(0.28, 'bandpass', 1200, 300, 0.32, { q: 1.2 }); tone(880, 440, 0.16, 'sine', 0.06); }, part: () => { [784, 988, 1175, 1568].forEach((f, i) => pluck(f, now() + i * 0.08, 0.6, sfxBus)); }, // 먼지토끼 갈라짐·흩어짐, 알람 조각
  // 7장: 김 기둥(보글보글 예고 → 쉬익), 주전자 소라게(깡!, 뚜껑 쾅, 김 뿜기)
  bubble: () => { for (let i = 0; i < 5; i++) tone(320 + Math.random() * 260, 520 + Math.random() * 300, 0.06, 'sine', 0.07, { t: now() + i * 0.08 }); }, steam: () => noise(0.7, 'highpass', 2600, 5200, 0.1, { a: 0.06 }), lift: () => noise(0.3, 'bandpass', 900, 2600, 0.08, { a: 0.04 }),
  clang: () => { tone(1250, 1180, 0.32, 'triangle', 0.12, { wet: 0.5 }); tone(2480, 2400, 0.22, 'sine', 0.06, { wet: 0.5 }); noise(0.04, 'highpass', 3000, 5000, 0.2); }, bonk: () => { tone(520, 300, 0.16, 'triangle', 0.18); tone(1560, 1500, 0.2, 'sine', 0.07, { wet: 0.5 }); },
  rattle: () => { for (let i = 0; i < 6; i++) tone(900 + (i % 2) * 200, 900, 0.03, 'square', 0.035, { t: now() + i * 0.07, lp: 2400 }); }, jet: () => noise(0.5, 'highpass', 3600, 2200, 0.2, { a: 0.02 }),
  puffwarn: () => { tone(700, 1400, 0.3, 'sawtooth', 0.05, { lp: 2600 }); }, puff: () => { noise(0.4, 'highpass', 2800, 1600, 0.22); }, lid: () => { tone(880, 1320, 0.14, 'triangle', 0.12); tone(1320, 1760, 0.16, 'triangle', 0.1, { t: now() + 0.08 }); }, lidshut: () => tone(500, 380, 0.08, 'triangle', 0.1),
  // 8장: 바람 전환 예고(펄럭), 집게까마귀 급강하 예고(울음 = 9·10장 최종 보스도 같은 소리), 급강하·부리 박힘·떨어짐
  gust: () => { noise(0.55, 'bandpass', 500, 1400, 0.14, { a: 0.15, q: 0.8 }); for (let i = 0; i < 4; i++) noise(0.05, 'bandpass', 1800, 1200, 0.08, { t: now() + 0.12 + i * 0.09 }); },
  divewarn: () => { tone(1500, 900, 0.18, 'sawtooth', 0.07, { lp: 3200 }); tone(1350, 800, 0.22, 'sawtooth', 0.06, { lp: 3000, t: now() + 0.2 }); }, dive: () => noise(0.4, 'bandpass', 900, 3000, 0.18, { q: 1.2 }),
  whiff: () => noise(0.06, 'highpass', 3000, 4000, 0.06), peck: () => { tone(220, 90, 0.1, 'square', 0.12, { lp: 800 }); noise(0.1, 'lowpass', 900, 200, 0.25); }, drop: () => { tone(900, 300, 0.25, 'triangle', 0.12); noise(0.12, 'lowpass', 800, 200, 0.25, { t: now() + 0.2 }); },
  rewind: () => { tone(1400, 300, 0.5, 'sawtooth', 0.05, { lp: 1800, wet: 0.8 }); noise(0.5, 'bandpass', 3000, 500, 0.12, { a: 0.1 }); }, ui: () => tone(740, 880, 0.06, 'triangle', 0.12), ok: () => { tone(660, 660, 0.07, 'triangle', 0.14); tone(990, 990, 0.14, 'triangle', 0.14, { t: now() + 0.07, wet: 0.3 }); }, no: () => tone(220, 160, 0.16, 'square', 0.07, { lp: 900 }), page: () => noise(0.3, 'bandpass', 1200, 3000, 0.12, { a: 0.08 }), meow: () => meow(),
};
export function sfx(n, e = {}) { if (!ac || !S[n] || ac.state !== 'running') return; try { S[n](e); } catch { /* 소리 실패는 게임을 막지 않는다 */ } }

// ───────── 음악 ─────────
const MIN = [0, 2, 3, 5, 7, 8, 10], MAJ = [0, 2, 4, 5, 7, 9, 11], LYD = [0, 2, 4, 6, 7, 9, 11], MIX = [0, 2, 4, 5, 7, 9, 10], HMIN = [0, 2, 3, 5, 7, 8, 11];
const DOR = [0, 2, 3, 5, 7, 9, 10]; // 도리안 (6장)
// 메인 테마 머리: '0-2-4---7---6-4-' (1-3-5-8 상행 후 7-5 하행). title·hills·toy·castle·boss·ending 에서 변주.
const THEME_PROG = '0...4...5...3...0...4...3.4.0...'; // I V vi IV I V IV-V I
const AMEL = ['0-2-4---7---6-4-', '6---4-2-1-------', '5-7-9---8-7-5---', '3---2-3-4-----..', '0-2-4---7---6-4-', '6---4-6-8---7---', '7-5-3-5-6-4-1-4-', '7-------6-4-2-1-'];
const AMEL2 = [...AMEL.slice(0, 7), '7---4---0-------'];
const BELL = ['................', '........4-2-1---', '................', '........2-1-0---', '................', '................', '................', '........4-2-4-7-'];
const BELL3 = [...BELL.slice(0, 7), '................'];
const BMEL = ['9-------8---7---', '7-------5---3---', '4-------5---7---', '6-----------....', '9-------a---9---', '8---7---5---3---', '1---3---5---8---', '6-------4---1---'];
const DR_A = { k: 'X.......X.x.....', s: '....s.......s...', h: 'h.h.h.h.h.h.h.h.', v: 0.8 };
// title·ending 공용: 테마를 느리게
const T_A = ['0---2---4-------', '7-------6---4---', '5---7---9-------', '8-------7---5---', '0---2---4-------', '7-------6---8---', '9---8---7---6---', '7---------------'];
const T_B = ['9-------8---7---', '7-------3-------', '4-------7---6---', '4-----------....', '9-------a---9---', '8---7---5---3---', '1---3---5---6---', '4---------------'];
const VI_PROG = '5...3...0...4...5...3...1...4...'; // vi IV I V vi IV ii V

const SONG = { // 꾸꾸_작곡_봇 v2 8곡 (모두 오리지널). form 이 있으면 트래커 시퀀서로 재생
  title: { bpm: 80, root: 174.6, sc: MAJ, form: ['A', 'B'], loop: 0,
    sec: {
      A: { ch: THEME_PROG, mel: { i: 'box', o: 1, v: 1, n: T_A }, arp: { i: 'uke', o: 0, v: 0.55, p: ['0-1-2-1-3-1-2-1-'] }, bass: { v: 0.6, p: ['R---------------'] }, pad: { v: 0.7 } },
      B: { ch: VI_PROG, mel: { i: 'flute', o: 1, v: 0.85, n: T_B }, arp: { i: 'box', o: 0, v: 0.4, p: ['0---1---2---1---'] }, bass: { v: 0.65, p: ['R-------5-------'] }, pad: { v: 0.9 } },
    } },
  hills: { bpm: 116, root: 174.6, sc: MAJ, swing: 0.2, delay: 0.75, form: ['I', 'A', 'A2', 'B', 'A3'], loop: 1,
    sec: {
      I: { ch: '0...4...', mel: { i: 'box', o: 1, v: 0.6, n: ['................', '........6-4-2-1-'] }, comp: { v: 0.45, p: ['d...d.u..ud.d.u.'] }, bass: { v: 0.7, p: ['R-------5-------'] }, pad: { v: 0.6 }, dr: { h: '..h...h...h...h.', v: 0.5 } },
      A: { ch: THEME_PROG, mel: { i: 'box', o: 1, v: 1, n: AMEL }, bass: { v: 1, p: ['R---5---R---5-a-'] }, comp: { v: 0.38, p: ['d...x.u.d...x.u.'] }, pad: { v: 0.55 }, dr: DR_A },
      A2: { from: 'A', mel: { i: 'box', o: 1, v: 1, n: AMEL2 }, cm: { i: 'bell', o: 2, v: 0.8, n: BELL }, dr: { ...DR_A, s: '....s.....g.s..g', v: 0.85 } },
      B: { ch: VI_PROG, mel: { i: 'flute', o: 1, v: 0.9, n: BMEL }, arp: { i: 'box', o: 0, v: 0.42, p: ['0-1-2-3-2-1-2-1-'] }, bass: { v: 0.9, p: ['R-------5---R---'] }, comp: { v: 0.3, p: ['d.......d...d...'] }, pad: { v: 1 },
        dr: { k: 'X...........x...', s: '....r.......r...', h: 'h...h...h...h...', v: 0.65 }, fill: { k: 'X.......X.......', s: '........g.s.ssSS', h: 'h.h.h.h.........', bass: 'R---R---5---a---' } },
      A3: { from: 'A2', mel: { i: 'box', o: 1, v: 1, n: AMEL }, mel2: { i: 'flute', o: 0, v: 0.35, n: AMEL }, cm: { i: 'bell', o: 2, v: 0.8, n: BELL3 }, pad: { v: 0.7 }, dr: { ...DR_A, s: '....s.....g.s..g', t: '....t.......t...', v: 0.9 } },
    } },
  box: { bpm: 100, root: 146.8, sc: MIX, swing: 0.12, delay: 0.5, form: ['A', 'B', 'A2'], loop: 0,
    sec: {
      A: { ch: '0...6...3...0...0...6...3.4.0...',
        mel: { i: 'pluck', o: 1, v: 1.1, n: ['0.0..2.4..4.2...', '6.6..3.1..3.6...', '3.3..5.7..5.3...', '4-2-0-------Z-0-', '0.0..2.4..4.2...', '6.6..3.1..3.6...', '3.5.7.5.4.6.8.6.', '7---6-4-0-------'] },
        arp: { i: 'marimba', o: 0, v: 0.5, p: ['0..1..2.0..1..2.'] }, comp: { v: 0.28, p: ['..x...x...x...x.'] }, bass: { v: 0.9, p: ['R..R..5.R..R..5.'] }, pad: { v: 0.3 },
        dr: { k: 'X.....x...x.....', s: '....r.......r...', w: 'w..w..w...w.w...', v: 0.75 } },
      B: { ch: '3...0...3...6...3...0...1...4...',
        mel: { i: 'marimba', o: 1, v: 1.1, n: ['3---5---7-------', '6---4---2-------', '3---5---8-------', '7-------6-------', '3---5---7---9---', '8-------7-------', '8---6---5---4---', '4---------------'] },
        arp: { i: 'pluck', o: 1, v: 0.45, p: ['..0...1...2...1.'] }, bass: { v: 0.85, p: ['R-------5-------'] }, pad: { v: 0.5 },
        dr: { k: 'X.......x.......', w: '..w...w...w.w.w.', h: 'h.h.h.h.h.h.h.h.', v: 0.7 }, fill: { s: '........g.g.s.sS', bass: 'R---R---5---a---' } },
      A2: { from: 'A', mel2: { i: 'marimba', o: 2, v: 0.45, n: ['0.0..2.4..4.2...', '6.6..3.1..3.6...', '3.3..5.7..5.3...', '4-2-0-------Z-0-', '0.0..2.4..4.2...', '6.6..3.1..3.6...', '3.5.7.5.4.6.8.6.', '7---6-4-0-------'] },
        dr: { k: 'X.....x...x.....', s: '....r.......r...', w: 'w..w..w...w.w...', h: '..h...h...h...h.', v: 0.8 } },
    } },
  toy: { gain: 0.92, bpm: 128, root: 164.8, sc: MAJ, delay: 0.5, form: ['A', 'B', 'A2', 'C'], loop: 0,
    sec: {
      A: { ch: '0...3...0...4...0...3...1.4.0...',
        mel: { i: 'toy', o: 1, v: 1, n: ['4.4.4.2.0...4...', '5.5.5.3.0...5...', '4.5.4.2.0.2.4.7.', '8-------6-------', '4.4.4.2.0...4...', '5.5.5.3.0...5...', '1.3.5.3.4.6.8.6.', '7---4---0-------'] },
        arp: { i: 'box', o: 1, v: 0.35, p: ['0.1.2.1.3.1.2.1.'] }, bass: { v: 0.9, p: ['R...5...R...5...'] }, pad: { v: 0.3 },
        dr: { k: 'X...x...X...x...', s: '....s.......s.s.', h: 'h.h.h.h.h.h.h.h.', v: 0.65 } },
      B: { ch: '5...3...4...0...5...3...4...4...',
        mel: { i: 'bell', o: 1, v: 0.9, n: ['7---5---7---9---', '8-------5-------', '6---8---a---8---', '7-------4-------', '9---7---9---b---', 'a-------8-------', '8---6---4---1---', '4-------........'] },
        arp: { i: 'box', o: 1, v: 0.35, p: ['0.1.2.1.3.1.2.1.'] }, bass: { v: 0.85, p: ['R-------5---R---'] }, pad: { v: 0.6 },
        dr: { k: 'X.......X.......', s: '....s.......s...', h: 'h.h.h.h.h.h.h.h.', v: 0.7 }, fill: { s: '........sss.sSSS', bass: 'R---5---3---a---' } },
      A2: { from: 'A', mel2: { i: 'bell', o: 2, v: 0.4, n: ['4.4.4.2.0...4...', '5.5.5.3.0...5...', '4.5.4.2.0.2.4.7.', '8-------6-------', '4.4.4.2.0...4...', '5.5.5.3.0...5...', '1.3.5.3.4.6.8.6.', '7---4---0-------'] },
        dr: { k: 'X...x...X...x...', s: '....s.......s.s.', h: 'h.h.h.h.h.h.h.h.', t: '....t.......t...', v: 0.7 } },
      C: { ch: THEME_PROG, mel: { i: 'toy', o: 1, v: 1, n: AMEL }, cm: { i: 'bell', o: 2, v: 0.6, n: BELL3 }, arp: { i: 'box', o: 1, v: 0.3, p: ['0.1.2.1.3.1.2.1.'] }, bass: { v: 0.85, p: ['R---5---R---5-a-'] }, pad: { v: 0.5 },
        dr: { k: 'X.......X.......', s: '....r.......r...', h: 'h.h.h.h.h.h.h.h.', v: 0.65 }, fill: { s: '....s...s.s.sSSS' } },
    } },
  candy: { bpm: 92, root: 185, sc: LYD, swing: 0.3, delay: 0.75, form: ['A', 'B', 'A2'], loop: 0,
    sec: {
      A: { ch: '0...1...0...1...5...1...4...0...',
        mel: { i: 'bell', o: 1, v: 1, n: ['0-2-3-4-------..', '5-------3-------', '0-2-3-4---7-----', '8-------5-------', '9---7---5---2---', '8---5---3---1---', '4---6---8---b---', '7---------------'] },
        mel2: { i: 'box', o: 0, v: 0.45, n: ['0-2-3-4-------..', '5-------3-------', '0-2-3-4---7-----', '8-------5-------', '9---7---5---2---', '8---5---3---1---', '4---6---8---b---', '7---------------'] },
        comp: { v: 0.3, p: ['d..u..d...u.d...'] }, bass: { v: 0.8, p: ['R-------5-------'] }, pad: { v: 0.6 },
        dr: { k: 'x.......x.......', s: '........r.......', h: '..h...h...h...h.', v: 0.55 } },
      B: { ch: '5...2...1...4...5...2...1...4...',
        mel: { i: 'flute', o: 1, v: 0.85, n: ['9-------7-------', '6-------4-------', '5---3---1---3---', '4-------........', '9---a---9---7---', '8---6---4---2---', '3---5---8---a---', '8---------------'] },
        arp: { i: 'box', o: 0, v: 0.38, p: ['0-1-2-3-2-1-2-1-'] }, bass: { v: 0.8, p: ['R-------5---R---'] }, comp: { v: 0.22, p: ['d.......d.......'] }, pad: { v: 0.7 },
        dr: { k: 'x.......x.......', h: '..h...h...h...h.', v: 0.5 }, fill: { s: '..........g.r.rr' } },
      A2: { from: 'A', mel2: { i: 'flute', o: 0, v: 0.3, n: ['0-2-3-4-------..', '5-------3-------', '0-2-3-4---7-----', '8-------5-------', '9---7---5---2---', '8---5---3---1---', '4---6---8---b---', '7---------------'] },
        cm: { i: 'box', o: 2, v: 0.4, n: ['........7-9-a-b-', '................', '........7-9-a-b-', '................', '................', '................', '................', '........b-a-9-7-'] } },
    } },
  castle: { gain: 0.66, bpm: 108, root: 155.6, sc: MAJ, delay: 0.75, form: ['A', 'B', 'A2', 'B2'], loop: 0,
    sec: {
      A: { ch: '0...3...0...4...5...3...1.4.0...',
        mel: { i: 'brass', o: 1, v: 0.9, n: ['0--02--4--------', '7--75--3--------', '4--47--9--------', '8-------6---4---', '5--57--9--------', '7---5---3---0---', '3---5---4---6---', '7-------4---0---'] },
        cm: { i: 'flute', o: 1, v: 0.45, n: ['........9---7---', '................', '........b---9---', '................', '........7---5---', '................', '................', '................'] },
        bass: { v: 0.9, p: ['R--R5---R--R5---'] }, pad: { v: 0.8 },
        dr: { k: 'T.....x.T.......', s: 'S..s..s.S..s.s.s', v: 0.7 } },
      B: { ch: '5...2...3...4...5...2...3...4...',
        mel: { i: 'flute', o: 1, v: 0.9, n: ['5-------7---9---', '8-------6---4---', '7-------5---3---', '4-------........', '9-------a---9---', '8---6---4---2---', '3---5---7---a---', '8-----------6---'] },
        cm: { i: 'brass', o: 0, v: 0.45, n: ['5---------------', '4---------------', '5---------------', '6---------------', '5---------------', '4---------------', '5---------------', '6-------4-------'] },
        bass: { v: 0.85, p: ['R-------5-------'] }, pad: { v: 1 },
        dr: { k: 'T.......T.......', s: '....s.......s...', h: 'h...h...h...h...', v: 0.65 }, fill: { s: '........ssssSSSS', bass: 'R---5---3---a---' } },
      A2: { from: 'A', mel2: { i: 'brass', o: 0, v: 0.45, n: ['0--02--4--------', '7--75--3--------', '4--47--9--------', '8-------6---4---', '5--57--9--------', '7---5---3---0---', '3---5---4---6---', '7-------4---0---'] },
        dr: { k: 'T.....x.T.......', s: 'S..s..s.S..s.s.s', h: 'o...............', v: 0.8 } },
      B2: { from: 'B', mel2: { i: 'brass', o: 0, v: 0.4, n: ['5-------7---9---', '8-------6---4---', '7-------5---3---', '4-------........', '9-------a---9---', '8---6---4---2---', '3---5---7---a---', '8-----------6---'] },
        dr: { k: 'T.......T...x...', s: '....S.......S...', h: 'h.h.h.h.h.h.h.h.', v: 0.75 }, fill: { s: 'S.s.S.s.ssssSSSS', bass: 'R---5---3---a---' } },
    } },
  boss: { gain: 0.92, bpm: 146, root: 146.8, sc: HMIN, delay: 0.75, form: ['A', 'B', 'C'], loop: 0,
    sec: {
      A: { ch: '0...0...5...4...0...0...3...4...',
        mel: { i: 'saw', o: 1, v: 0.75, n: ['0-----0-5-4-----', '0-----0-2-1-0-Z-', '5-----5-9-8-7---', '6-------4-------', '0-----0-5-4-----', '0-----0-2-4-7---', '7-----7-5-3-----', '6---4---1---Z---'] },
        arp: { i: 'pluck', o: 0, v: 0.4, p: ['0.1.2.3.2.1.0.1.'] }, bass: { v: 0.8, p: ['R.RRR.RRR.RRo.5.'] }, pad: { v: 0.6 },
        dr: { k: 'X..x..x.X..x..x.', s: '....S.......S...', h: 'h.h.h.h.h.h.h.h.', v: 0.9 },
        p2: { arp: { i: 'pluck', o: 0, v: 0.45, p: ['0123210101232101'] }, mel2: { i: 'saw', o: 0, v: 0.4, n: ['0-----0-5-4-----', '0-----0-2-1-0-Z-', '5-----5-9-8-7---', '6-------4-------', '0-----0-5-4-----', '0-----0-2-4-7---', '7-----7-5-3-----', '6---4---1---Z---'] }, dr: { k: 'X..x..x.X..x..x.', s: '....S.......S..g', h: 'hhhhhhhhhhhhhhhh', v: 1.05 } } },
      B: { ch: '0...5...3...4...0...5...3...4...',
        mel: { i: 'saw', o: 1, v: 0.75, n: ['0-2-4---7---6-4-', '5---4---2---0---', '3-5-7---a---8-7-', '6-------4-------', '0-2-4---7---6-4-', '5---7---9---7---', 'a---9---8---7---', '6-----------....'] },
        arp: { i: 'pluck', o: 0, v: 0.4, p: ['0.1.2.3.2.1.0.1.'] }, bass: { v: 0.85, p: ['R.R.R.R.R.R.R.R.'] }, pad: { v: 0.8 },
        dr: { k: 'X.......X..x....', s: '........S.......', h: 'h.h.h.h.h.h.h.h.', v: 0.9 },
        p2: { cm: { i: 'brass', o: 0, v: 0.45, n: ['0---------------', '2---------------', '3---------------', '1-------Z-------'] }, dr: { k: 'X..x..x.X..x..x.', s: '....S.......S...', h: 'hhhhhhhhhhhhhhhh', v: 1.05 } } },
      C: { ch: '0...0...5...5...3...3...4...4...',
        mel: { i: 'saw', o: 0, v: 0.6, n: ['0---------------', 'Z-------0-------', '5---------------', '4-------5-------', '3---------------', '5-------3-------', '4---------------', '6---4---6---8---'] },
        arp: { i: 'pluck', o: 1, v: 0.35, p: ['0...1...2...1...'] }, bass: { v: 0.8, p: ['R.R.R.R.R.R.R.R.'] }, pad: { v: 1 },
        dr: { k: 'X...X...X...X...', h: '..h...h...h...h.', v: 0.85 }, fill: { s: 'S.s.S.s.SsSsSSSS' },
        p2: { arp: { i: 'pluck', o: 1, v: 0.4, p: ['0.1.2.1.0.1.2.1.'] }, dr: { k: 'X.x.X.x.X.x.X.x.', s: '....S.......S...', h: 'h.h.h.h.h.h.h.h.', v: 1.05 } } },
    } },
  ending: { gain: 0.84, bpm: 84, root: 174.6, sc: MAJ, form: ['A', 'B', 'A2', 'C'], loop: 0, outro: ['O'],
    sec: {
      A: { ch: THEME_PROG, mel: { i: 'box', o: 1, v: 1, n: T_A }, arp: { i: 'uke', o: 0, v: 0.5, p: ['0-1-2-1-3-1-2-1-'] }, pad: { v: 0.6 } },
      B: { ch: VI_PROG, mel: { i: 'flute', o: 1, v: 0.85, n: T_B }, arp: { i: 'box', o: 0, v: 0.38, p: ['0-1-2-3-2-1-2-1-'] }, bass: { v: 0.7, p: ['R-------5-------'] }, pad: { v: 0.9 },
        dr: { k: 'x.......x.......', s: '....g.......g...', v: 0.45 } },
      A2: { ch: THEME_PROG, mel: { i: 'box', o: 1, v: 1, n: T_A }, mel2: { i: 'flute', o: 0, v: 0.35, n: T_A }, cm: { i: 'bell', o: 2, v: 0.7, n: BELL }, comp: { v: 0.38, p: ['d...d.u..ud.d.u.'] }, bass: { v: 0.85, p: ['R-------5---R---'] }, pad: { v: 0.7 },
        dr: { k: 'X.......X.......', s: '....s.......s...', h: '..h...h...h...h.', t: '....t.......t...', v: 0.65 }, fill: { s: '........g.s.ssSS', bass: 'R---R---5---a---' } },
      C: { from: 'A2', root: 196, mel: { i: 'flute', o: 1, v: 0.9, n: T_A }, mel2: { i: 'box', o: 1, v: 0.6, n: T_A }, cm: { i: 'bell', o: 2, v: 0.7, n: BELL3 }, fill: null },
      O: { root: 196, ch: '0...3...4...0...', mel: { i: 'box', o: 1, v: 1, n: ['0---2---4---7---', '9---7---5---3---', '8---6---4---1---', '0---------------'] }, mel2: { i: 'flute', o: 0, v: 0.35, n: ['0---2---4---7---', '9---7---5---3---', '8---6---4---1---', '................'] }, bass: { v: 0.7, p: ['R---------------'] }, pad: { v: 0.8 } },
    } },
  // 6장 침대 밑 먼지 숲: E 도리안, 84BPM. 작은 불빛(벨)과 살금살금 피치카토, B는 헝겊 쥐 길동무 테마(플루트·우쿨렐레, 메인 테마 머리를 도리안으로)
  dust: { gain: 1.0, bpm: 84, root: 164.8, sc: DOR, swing: 0.15, delay: 0.75, form: ['I', 'A', 'B', 'A2'], loop: 1,
    sec: {
      I: { ch: '0...0...', mel: { i: 'bell', o: 2, v: 0.4, n: ['............7...', '........4-------'] }, arp: { i: 'pluck', o: 0, v: 0.4, p: ['0...2.1.0...2...'] }, bass: { v: 0.45, p: ['R---------------'] }, pad: { v: 0.4 }, dr: { w: '......w.......w.', v: 0.35 } },
      A: { ch: '0...3...0...6...2...3...0...4...',
        mel: { i: 'bell', o: 1, v: 0.9, n: ['0---2-3-4-------', '5-----4-3-------', '0---2-3-4---7---', '6-----5-6-------', '7---6-4-2-------', '5---4-3-1-------', '2---1-0-Z-------', '1-----------....'] },
        arp: { i: 'pluck', o: 0, v: 0.4, p: ['0...2.1.0...2...'] }, bass: { v: 0.6, p: ['R.......5.......'] }, pad: { v: 0.5 },
        dr: { k: 'x.......x.......', s: '........r.......', w: '......w.......w.', v: 0.45 } },
      B: { ch: '2...6...3...0...2...6...3...4...',
        mel: { i: 'flute', o: 1, v: 0.85, n: ['2-3-4---7-------', '6---5-4-6-------', '5---3---1---3---', '4-----------....', '0-2-4---7---6-4-', '6---4-2-1-------', '5-7-9---8-7-5---', '4---3---1-------'] },
        arp: { i: 'pluck', o: 0, v: 0.32, p: ['0-1-2-1-0-1-2-1-'] }, comp: { v: 0.22, p: ['d.......d...u...'] }, bass: { v: 0.7, p: ['R-------5---R---'] }, pad: { v: 0.6 },
        dr: { k: 'x.......x.......', s: '....r.......r...', w: '..w...w...w...w.', v: 0.5 }, fill: { s: '........g.r.r.rr' } },
      A2: { from: 'A', mel2: { i: 'flute', o: 0, v: 0.3, n: ['0---2-3-4-------', '5-----4-3-------', '0---2-3-4---7---', '6-----5-6-------', '7---6-4-2-------', '5---4-3-1-------', '2---1-0-Z-------', '1-----------....'] },
        cm: { i: 'bell', o: 2, v: 0.45, n: ['........4-2-----', '................', '........7-6-4---', '................', '........4-2-1---', '................', '................', '........4-3-2-1-'] },
        dr: { k: 'x.......x.......', s: '........r.....g.', w: '......w.......w.', v: 0.5 } },
    } },
  // 7장 달빛 부엌: G장조 108BPM 약스윙. 오르골 반복음 멜로디(분주함) + 마림바 8분 + 우쿨렐레 엇박, B는 플루트 maj7 색(푸른 달빛), A2는 벨이 김처럼 솟는 꾸밈
  kitchen: { bpm: 108, root: 196, sc: MAJ, swing: 0.18, delay: 0.5, form: ['A', 'B', 'A2'], loop: 0,
    sec: {
      A: { ch: '0...3...5...4...0...3...1...4...',
        mel: { i: 'box', o: 1, v: 1, n: ['4-4-2-4-7---4---', '5-5-3-5-7---5---', '6-5-4-2-4---2---', '1---Z---1-2-4---', '4-4-2-4-7---9---', 'a---9-7-5-------', '8---7-5-3-------', '6---5-4-1---4---'] },
        arp: { i: 'marimba', o: 0, v: 0.4, p: ['0-1-2-1-0-1-2-1-'] }, comp: { v: 0.28, p: ['..u...u...u...u.'] }, bass: { v: 0.8, p: ['R---5---R---5-a-'] }, pad: { v: 0.45 },
        dr: { k: 'X.......X.......', s: '....r.......r...', h: '..h...h...h...h.', w: '........w.....w.', v: 0.6 } },
      B: { ch: '3...2...1...4...3...2...5...4...',
        mel: { i: 'flute', o: 1, v: 0.85, n: ['7-------6---4---', '6-------4---2---', '5---4---3---1---', '4-----------....', '7---9---a---9---', '8---6---4---6---', '7---6---4---2---', '1---------------'] },
        cm: { i: 'bell', o: 2, v: 0.4, n: ['............2---', '................', '............0---', '................', '............4---', '................', '........2-1-0---', '................'] },
        arp: { i: 'box', o: 0, v: 0.35, p: ['0---1---2---1---'] }, bass: { v: 0.7, p: ['R-------5-------'] }, pad: { v: 0.7 },
        dr: { k: 'X...............', s: '........r.......', h: '..h...h...h...h.', v: 0.45 }, fill: { s: '..........g.s.ss' } },
      A2: { from: 'A', mel2: { i: 'flute', o: 0, v: 0.3, n: ['4-4-2-4-7---4---', '5-5-3-5-7---5---', '6-5-4-2-4---2---', '1---Z---1-2-4---', '4-4-2-4-7---9---', 'a---9-7-5-------', '8---7-5-3-------', '6---5-4-1---4---'] },
        cm: { i: 'bell', o: 2, v: 0.35, n: ['............0-2-', '................', '............0-2-', '................', '............0-2-', '................', '................', '........4-2-1-Z-'] } },
    } },
  // 8장 빨래 하늘길: A단조 132BPM. A는 탁 트인 밤하늘(플루트 큰 도약, 하프타임, 별 같은 벨), B는 추격(반복음 리프, 질주 베이스, 낮은 금관 = 백작의 눈).
  // p2 = 전투 중 긴장 변주(setIntense(1), 까마귀 2마리 동시전 등): 16분 피치카토·16분 하이햇·금관 찌르기·옥타브 겹침
  skyway: { gain: 0.72, bpm: 132, root: 220, sc: MIN, delay: 0.75, form: ['A', 'B', 'A2', 'B'], loop: 0,
    sec: {
      A: { ch: '0...5...2...6...0...5...3...4...',
        mel: { i: 'flute', o: 1, v: 0.9, n: ['4-------7-------', '5---4---2---0---', '2-------4---7---', '6-------........', '4-------7---9---', '8-----7-5-------', '5---3---1---Z---', '4-------3---1---'] },
        cm: { i: 'bell', o: 2, v: 0.3, n: ['............4---', '................', '............2---', '................', '............4---', '................', '................', '............1---'] },
        arp: { i: 'pluck', o: 0, v: 0.35, p: ['0...2...1...2...'] }, bass: { v: 0.7, p: ['R-------R-------'] }, pad: { v: 0.8 },
        dr: { k: 'X...............', s: '........S.......', h: '..h...h...h...h.', v: 0.6 },
        p2: { arp: { i: 'pluck', o: 0, v: 0.42, p: ['0120012001200121'] }, cm: { i: 'brass', o: 0, v: 0.42, n: ['0-------........', '5-------........', '2-------........', '6-------........'] }, bass: { v: 0.85, p: ['R.R.R.R.R.R.R.R.'] }, dr: { k: 'X..x..x.X..x..x.', s: '....S.......S...', h: 'hhhhhhhhhhhhhhhh', v: 1.0 } } },
      B: { ch: '0...0...5...6...0...0...3...4...',
        mel: { i: 'flute', o: 1, v: 0.9, n: ['0-0-4-0-7---6-4-', '3---2---0-------', '0-0-5-0-8---7-5-', '6-------4-------', '0-0-4-0-7---9---', 'a---9-7-6---4---', '5---3---5---7---', '6---4---Z-------'] },
        cm: { i: 'brass', o: 0, v: 0.35, n: ['0---------------', '................', '5---------------', '6---------------'] },
        arp: { i: 'pluck', o: 0, v: 0.38, p: ['0.1.2.1.0.1.2.1.'] }, bass: { v: 0.8, p: ['R.R.R.R.R.R.R.R.'] }, pad: { v: 0.55 },
        dr: { k: 'X.....x.X.......', s: '....S.......S...', h: 'h.h.h.h.h.h.h.h.', v: 0.8 }, fill: { s: '....S.....s.SSSS' },
        p2: { arp: { i: 'pluck', o: 0, v: 0.45, p: ['0121012101210121'] }, mel2: { i: 'flute', o: 0, v: 0.35, n: ['0-0-4-0-7---6-4-', '3---2---0-------', '0-0-5-0-8---7-5-', '6-------4-------', '0-0-4-0-7---9---', 'a---9-7-6---4---', '5---3---5---7---', '6---4---Z-------'] }, dr: { k: 'X..x..x.X..x..x.', s: '....S.......S..g', h: 'hhhhhhhhhhhhhhhh', v: 1.05 } } },
      A2: { from: 'A', mel2: { i: 'box', o: 1, v: 0.35, n: ['4-------7-------', '5---4---2---0---', '2-------4---7---', '6-------........', '4-------7---9---', '8-----7-5-------', '5---3---1---Z---', '4-------3---1---'] },
        dr: { k: 'X.......X.......', s: '....S.......S...', h: 'h.h.h.h.h.h.h.h.', v: 0.7 }, fill: { s: '........S.s.SSSS' } },
    } },
};

// ───────── 새 시퀀서(트래커) ─────────
// 음표 문자: 0~9 = 음계 도수, a~f = 10~15, Z/Y/X… = -1/-2/-3…, '-' = 앞 음 늘임, '.' = 쉼. 한 마디 = 16칸(16분음표).
// ch(화음): 한 마디 4칸(박), 숫자 = 그 음계 도수 위에 쌓은 3화음, '.' = 앞 화음 유지.
// bass: R=근음 3=3음 5=5음 o=옥타브 a=다음 화음 근음의 반음 아래(어프로치). arp: 0~4 = 화음 구성음 순번.
// comp(우쿨렐레): d=다운 스트럼, u=업 스트럼, x=뮤트 '착'.
// dr: k(킥 X/x, 팀파니 T) s(스네어 S/s, 고스트 g, 림 r) h(하이햇 h, 열림 o) t(탬버린 t) w(우드블록 w).
// 구간: from=물려받기, root=조 바꿈, fill=마지막 마디 교체, p2=보스 페이즈2 강화층(setIntense(1)일 때 겹쳐 덮어씀).
// 곡: form, loop(반복 시작 구간 번호), outro(종결, music(name, { finish: true })일 때만), gain, swing, delay.
const NOTE = 'STUVWXYZ0123456789abcdef', nv = (c) => NOTE.indexOf(c) - 8;
const KS_SEC = 1.0; // 우쿨렐레·피치카토 음높이별 KS 버퍼 길이(초). 모바일 메모리를 위해 1.0초
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hsh(a, b, c) { let x = (a * 73856093) ^ (b * 19349663) ^ (c * 83492791); x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x >>> 0) % 1000) / 1000; }
const fold = (f, lo) => { while (f < lo) f *= 2; while (f >= lo * 2) f /= 2; return f; };
const DEF_DR = { k: 'X.......X.......', s: '....s.......s...', v: 0.6 }; // 드럼 없는 곡에서 setIntense(1)일 때
const boost = (d) => { const b = d || DEF_DR, h = [...(b.h || '................')].map((c, i) => (c !== '.' ? c : i % 2 ? '.' : 'h')).join(''); return { ...b, h, v: b.v * 1.35 }; };
function prep(S) { // 구간 물려받기·필인·페이즈2·드럼 강화를 미리 풀어 둔다
  if (S._secs) return S._secs;
  const secs = {}, withFill = (s) => { s.drF = s.fill ? { ...s.dr, ...s.fill } : s.dr; s.hd = boost(s.dr); s.hdF = s.fill ? { ...s.hd, ...s.fill } : s.hd; return s; };
  for (const k of Object.keys(S.sec)) { const s = S.sec[k], r = s.from ? { ...secs[s.from], ...s } : { ...s }; delete r.from; delete r.hi; r.bars = r.ch.length / 4; r.name = k; secs[k] = r; }
  for (const s of Object.values(secs)) { withFill(s); if (s.p2) { s.hi = withFill({ ...s, ...s.p2 }); S._p2 = true; } }
  return (S._secs = secs);
}
let ksCache = new Map(), ksSong = null; const ksR = rng(7);
function ksBuf(f) {
  const key = Math.round(f * 2) / 2; let b = ksCache.get(key); if (b) return b;
  const sr = ac.sampleRate, N = Math.max(2, Math.round(sr / key)), L = Math.floor(sr * KS_SEC), d = (b = ac.createBuffer(1, L, sr)).getChannelData(0), r = new Float32Array(N); let pv = 0;
  for (let i = 0; i < N; i++) { pv = pv * 0.5 + (ksR() * 2 - 1) * 0.5; r[i] = pv; }
  for (let i = 0, j = 0; i < L; i++) { const k = (j + 1) % N, v = (r[j] + r[k]) * 0.5 * 0.996; d[i] = r[j] * Math.min(1, (L - i) / 3000); r[j] = v; j = k; }
  ksCache.set(key, b); return b;
}
function tracker(S, finish) {
  const st = 60 / S.bpm / 4, secs = prep(S), nodes = [], P = { finish: !!finish };
  if (ksSong !== S) { ksCache = new Map(); ksSong = S; } // 곡이 바뀌면 이전 곡의 KS 버퍼는 놓아준다(메모리 상한 = 한 곡 분량)
  const mk = (n) => (nodes.push(n), n), gain = (v) => { const g = mk(ac.createGain()); g.gain.value = v; return g; };
  const bus = gain((S.gain || 0.78) * (ac.createStereoPanner ? 1 : Math.SQRT1_2)), wb = gain(1); bus.connect(musicBus); wb.connect(musicWet); // StereoPanner(팬 0 = -3dB)가 없는 기기는 팬 없이 같은 음량으로
  const deg = (d, o, r) => { const m = ((d % 7) + 7) % 7; return r * Math.pow(2, (S.sc[m] + 12 * (Math.floor(d / 7) + o)) / 12); };
  const bars = []; let loopStart = 0; S.form.forEach((k, fi) => { if (fi === S.loop) loopStart = bars.length; for (let i = 0; i < secs[k].bars; i++) bars.push({ sec: secs[k], i }); });
  const formEnd = bars.length; (S.outro || []).forEach((k) => { for (let i = 0; i < secs[k].bars; i++) bars.push({ sec: secs[k], i }); });
  // 공간: 점8분(곡마다 다름) 딜레이 센드 → 곡 버스, 리버브 센드 → musicWet(볼륨·duck을 따라감)
  const dIn = gain(1), dl = mk(ac.createDelay(2)), fb = gain(0.3), dlp = mk(ac.createBiquadFilter()), dOut = gain(0.45);
  dl.delayTime.value = st * 4 * (S.delay || 0.75); dlp.type = 'lowpass'; dlp.frequency.value = 2600;
  dIn.connect(dl); dl.connect(dlp); dlp.connect(fb); fb.connect(dl); dlp.connect(dOut); dOut.connect(bus);
  const out = (node, pan = 0, wet = 0, dly = 0) => { let last = node; if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; node.connect(p); last = p; } last.connect(bus); if (wet) { const w = ac.createGain(); w.gain.value = wet; last.connect(w); w.connect(wb); } if (dly) { const w = ac.createGain(); w.gain.value = dly; last.connect(w); w.connect(dIn); } };
  const osc = (type, f, t, end) => { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(end); return o; };
  const nz = (dest, dur, type, f0, f1, v, o) => noise(dur, type, f0, f1, v, { ...o, bus: dest, wb });
  const partials = (f, t, v, list, g) => { for (const [m, a, d] of list) { if (f * m > 15000) continue; const o = osc('sine', f * m, t, t + d + 0.05), e = ac.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(a * v, t + 0.002); e.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(e); e.connect(g); } };
  // 우쿨렐레·피치카토 몸통(곡마다 하나)
  const uIn = gain(1), uHp = mk(ac.createBiquadFilter()), uPk = mk(ac.createBiquadFilter()), uLp = mk(ac.createBiquadFilter());
  uHp.type = 'highpass'; uHp.frequency.value = 120; uPk.type = 'peaking'; uPk.frequency.value = 480; uPk.gain.value = 4; uLp.type = 'lowpass'; uLp.frequency.value = 5200;
  uIn.connect(uHp); uHp.connect(uPk); uPk.connect(uLp); out(uLp, 0.3, 0.22);
  const pIn = gain(1), pLp = mk(ac.createBiquadFilter()); pLp.type = 'lowpass'; pLp.frequency.value = 2600; pIn.connect(pLp); out(pLp, -0.25, 0.3, 0.15);
  const ks = (f, t, v, d, dest, tau, lp) => { const s = ac.createBufferSource(), g = ac.createGain(), key = Math.round(f * 2) / 2; s.buffer = ksBuf(f); s.playbackRate.value = f / key; g.gain.setValueAtTime(v, t); g.gain.setTargetAtTime(0.0001, t + d, tau); let n = s; if (lp) { const l = ac.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = lp; s.connect(l); n = l; } n.connect(g); g.connect(dest); s.start(t); s.stop(Math.min(t + d + tau * 8, t + KS_SEC / s.playbackRate.value)); };
  // ── 음색 ──
  const V = {
    box(f, t, v) { const g = ac.createGain(), k = Math.pow(440 / f, 0.3); partials(f, t, v, [[1, 1, 2.0 * k], [1.003, 0.3, 1.5 * k], [2, 0.2, 0.7 * k], [4.16, 0.11, 0.28 * k], [6.9, 0.05, 0.1 * k]], g); nz(g, 0.012, 'highpass', 6000, 8000, v * 0.12, { t, a: 0.001 }); out(g, -0.2, 0.45, 0.3); },
    bell(f, t, v) { const g = ac.createGain(); partials(f, t, v, [[1, 1, 1.4], [2.76, 0.32, 0.5], [5.4, 0.14, 0.18], [8.93, 0.05, 0.08]], g); out(g, 0.35, 0.6, 0.25); },
    toy(f, t, v) { const g = ac.createGain(), k = Math.pow(440 / f, 0.25); partials(f, t, v, [[1, 1, 1.0 * k], [2, 0.3, 0.35 * k], [3.9, 0.22, 0.2], [9.2, 0.08, 0.05]], g); const o = osc('triangle', f * 2, t, t + 0.08), e = ac.createGain(); env(e, t, 0.001, v * 0.18, 0.05); o.connect(e); e.connect(g); out(g, -0.15, 0.35, 0.2); },
    marimba(f, t, v) { const g = ac.createGain(), k = Math.pow(440 / f, 0.4); partials(f, t, v, [[1, 1, 0.8 * k], [3.98, 0.22, 0.12 * k], [9.9, 0.05, 0.04]], g); nz(g, 0.01, 'bandpass', f * 3, f * 2, v * 0.15, { t, q: 2, a: 0.001 }); out(g, 0.25, 0.3); },
    pluck(f, t, v, dur) { ks(f, t, v * 2.4, Math.min(dur, 0.22), pIn, 0.05, 2800); },
    flute(f, t, v, dur) {
      const g = ac.createGain(), end = t + dur + 0.2, o1 = osc('sine', f * 0.985, t, end), o2 = osc('triangle', f * 0.985, t, end), lfo = osc('sine', 5.3, t, end), lg = ac.createGain(), m2 = ac.createGain();
      for (const o of [o1, o2]) o.frequency.linearRampToValueAtTime(f, t + 0.07);
      lg.gain.setValueAtTime(0, t); lg.gain.setValueAtTime(0, t + Math.min(0.25, dur * 0.4)); lg.gain.linearRampToValueAtTime(f * 0.006, t + Math.min(0.6, dur * 0.8)); lfo.connect(lg); lg.connect(o1.frequency); lg.connect(o2.frequency);
      m2.gain.value = 0.35; o1.connect(g); o2.connect(m2); m2.connect(g);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.07); g.gain.linearRampToValueAtTime(v * 0.8, t + Math.max(0.1, dur * 0.8)); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.15);
      nz(g, dur * 0.9, 'bandpass', f * 1.5, f * 1.5, v * 0.5, { t, q: 2, a: 0.05 });
      out(g, 0.1, 0.5, 0.12);
    },
    brass(f, t, v, dur) { // 부드러운 금관풍: 디튠 톱니 + 열리는 필터 + 늦은 비브라토
      const g = ac.createGain(), lp = ac.createBiquadFilter(), end = t + dur + 0.25, o1 = osc('sawtooth', f * 0.996, t, end), o2 = osc('sawtooth', f * 1.004, t, end), lfo = osc('sine', 5, t, end), lg = ac.createGain();
      lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.004, t + Math.min(0.5, dur)); lfo.connect(lg); lg.connect(o1.frequency); lg.connect(o2.frequency);
      lp.type = 'lowpass'; lp.Q.value = 1.2; lp.frequency.setValueAtTime(f * 1.2, t); lp.frequency.linearRampToValueAtTime(f * 6, t + 0.07); lp.frequency.setTargetAtTime(f * 3.2, t + 0.08, 0.15);
      o1.connect(lp); o2.connect(lp); lp.connect(g);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.04); g.gain.setTargetAtTime(v * 0.75, t + 0.05, 0.1); g.gain.setValueAtTime(v * 0.75, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.15);
      out(g, -0.05, 0.4, 0.1);
    },
    saw(f, t, v, dur) { // 보스 리드: 거친 톱니 + 서브 사각
      const g = ac.createGain(), lp = ac.createBiquadFilter(), end = t + dur + 0.15, o1 = osc('sawtooth', f, t, end), o2 = osc('sawtooth', f * 1.007, t, end), o3 = osc('square', f / 2, t, end), a3 = ac.createGain(); a3.gain.value = 0.3;
      lp.type = 'lowpass'; lp.Q.value = 3; lp.frequency.setValueAtTime(4200, t); lp.frequency.setTargetAtTime(1700, t + 0.01, 0.12);
      o1.connect(lp); o2.connect(lp); o3.connect(a3); a3.connect(lp); lp.connect(g);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.01); g.gain.setValueAtTime(v * 0.85, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.08);
      out(g, 0, 0.3, 0.15);
    },
    uke(f, t, v, dur, muted) { if (muted) ks(f, t, v, 0.05, uIn, 0.015, 900); else ks(f, t, v, Math.min(dur, 1.5), uIn, 0.08); },
    bass(f, t, v, dur) {
      const g = ac.createGain(), lp = ac.createBiquadFilter(), end = t + dur + 0.15; lp.type = 'lowpass'; lp.Q.value = 2; lp.frequency.setValueAtTime(1500, t); lp.frequency.exponentialRampToValueAtTime(300, t + 0.25);
      const o1 = osc('triangle', f, t, end), o2 = osc('sine', f, t, end), o3 = osc('sine', f * 2, t, end), a3 = ac.createGain(); a3.gain.value = 0.22;
      o1.connect(lp); o2.connect(lp); o3.connect(a3); a3.connect(lp); lp.connect(g);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.006); g.gain.setTargetAtTime(v * 0.55, t + 0.01, 0.12); g.gain.setTargetAtTime(0.0001, t + dur, 0.04);
      out(g, 0, 0.06);
    },
    pad(fs, t, dur, v) {
      const lp = ac.createBiquadFilter(), g = ac.createGain(), end = t + dur + 1; lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.setValueAtTime(600, t); lp.frequency.linearRampToValueAtTime(1100, t + dur * 0.5); lp.frequency.linearRampToValueAtTime(800, t + dur);
      fs.forEach((f) => { for (const [type, det] of [['sawtooth', 0.997], ['triangle', 1.003]]) osc(type, f * det, t, end).connect(lp); });
      lp.connect(g); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + Math.min(0.5, dur * 0.3)); g.gain.setValueAtTime(v, t + dur); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.8);
      out(g, 0, 0.6);
    },
  };
  const D = {
    X: (t, v) => D.x(t, v * 1.15),
    x: (t, v) => { const o = osc('sine', 150, t, t + 0.25), g = ac.createGain(); o.frequency.exponentialRampToValueAtTime(46, t + 0.16); env(g, t, 0.003, 0.5 * v, 0.18); o.connect(g); out(g); nz(bus, 0.012, 'lowpass', 1800, 600, 0.12 * v, { t }); },
    T: (t, v) => { const o = osc('sine', 98, t, t + 0.7), g = ac.createGain(); o.frequency.exponentialRampToValueAtTime(82, t + 0.5); env(g, t, 0.004, 0.45 * v, 0.55); o.connect(g); out(g, 0, 0.35); nz(bus, 0.25, 'lowpass', 400, 120, 0.15 * v, { t }); },
    s: (t, v) => { nz(bus, 0.13, 'bandpass', 1900, 1500, 0.32 * v, { t, q: 0.8, wet: 0.25 }); nz(bus, 0.08, 'highpass', 5000, 5000, 0.12 * v, { t }); const o = osc('triangle', 200, t, t + 0.12), g = ac.createGain(); o.frequency.exponentialRampToValueAtTime(160, t + 0.07); env(g, t, 0.002, 0.18 * v, 0.07); o.connect(g); out(g, 0.05); },
    S: (t, v) => D.s(t, v * 1.25), g: (t, v) => D.s(t, v * 0.28),
    r: (t, v) => { const o = osc('triangle', 1750, t, t + 0.06), g = ac.createGain(); env(g, t, 0.001, 0.1 * v, 0.03); o.connect(g); out(g, 0.1, 0.2); nz(bus, 0.02, 'bandpass', 2600, 2600, 0.16 * v, { t, q: 3 }); },
    h: (t, v) => nz(bus, 0.035, 'highpass', 7500, 7500, 0.1 * v, { t }), o: (t, v) => nz(bus, 0.2, 'highpass', 7000, 7000, 0.08 * v, { t }),
    t: (t, v) => { for (const dt of [0, 0.012, 0.026]) nz(bus, 0.05, 'bandpass', 9000, 8000, 0.09 * v, { t: t + dt, q: 1.2 }); },
    w: (t, v) => { const o = osc('sine', 1150, t, t + 0.06), g = ac.createGain(); o.frequency.exponentialRampToValueAtTime(1000, t + 0.04); env(g, t, 0.001, 0.16 * v, 0.04); o.connect(g); out(g, -0.3, 0.2); nz(bus, 0.02, 'bandpass', 1600, 1600, 0.12 * v, { t, q: 8 }); },
  };
  // ── 시퀀서 ──
  const chStr = (B) => B.sec.ch.substr(B.i * 4, 4);
  const chordAt = (bi, s) => { for (let b = bi; b >= 0; b--) { const str = chStr(bars[b]); for (let q = b === bi ? s >> 2 : 3; q >= 0; q--) if (str[q] !== '.') return +str[q]; } return 0; };
  const nextBi = (bi) => (bi + 1 === formEnd && !(P.finish && S.outro) ? loopStart : bi + 1 >= bars.length ? -1 : bi + 1);
  const holdLen = (str, s) => { let e = s + 1; while (e < 16 && str[e] === '-') e++; return e - s; };
  const nextHit = (str, s) => { let e = s + 1; while (e < 16 && str[e] === '.') e++; return e - s; };
  let bi = 0, s = 0, nt = now() + 0.12, ended = false;
  function step() {
    const B = bars[bi], base = B.sec, i = B.i, last = i === base.bars - 1, sw = (S.swing || 0) * st, p2 = intense && base.hi;
    const sec = p2 || base, RT = sec.root || S.root, dg = (d, o = 0) => deg(d, o, RT);
    const t0 = nt + (s % 4 === 2 ? sw : s % 2 === 1 ? sw * 0.5 : 0);
    const hv = (k) => 1 + (hsh(bi, s, k) - 0.5) * 0.16, ht = (k) => (hsh(bi, s, k + 50) - 0.5) * 0.012; // 결정적 휴머나이즈(매번 같은 연주)
    const accent = s % 4 === 0 ? 1 : 0.86, ch = chordAt(bi, s);
    if (sec.pad && s % 4 === 0) { const str = chStr(B), q = s >> 2; if (str[q] !== '.') { let e = q + 1; while (e < 4 && str[e] === '.') e++; V.pad([ch, ch + 2, ch + 4].map((d) => fold(dg(d), 174)), t0, (e * 4 - s) * st, 0.034 * sec.pad.v); } }
    for (const key of ['mel', 'mel2', 'cm', 'arp']) {
      const tr = sec[key]; if (!tr) continue;
      const str = (tr.n || tr.p)[i % (tr.n || tr.p).length], c = str[s]; if (c === '.' || c === '-') continue;
      const d = key === 'arp' ? [ch, ch + 2, ch + 4, ch + 7, ch + 9][+c] : nv(c), dur = holdLen(str, s) * st;
      V[tr.i](dg(d, tr.o), t0 + ht(1), 0.15 * tr.v * accent * hv(1), dur);
    }
    if (sec.bass) { const str = last && sec.fill && sec.fill.bass ? sec.fill.bass : sec.bass.p[i % sec.bass.p.length], c = str[s];
      if (c !== '.' && c !== '-') { const r = fold(dg(ch), 73), nb = nextBi(bi); const f = c === 'R' ? r : c === '3' ? fold(dg(ch + 2), 73) : c === '5' ? fold(dg(ch + 4), 73) : c === 'o' ? r * 2 : fold(deg(nb < 0 ? ch : chordAt(nb, 0), 0, (nb >= 0 && bars[nb].sec.root) || S.root), 73) * Math.pow(2, -1 / 12);
        V.bass(f, t0, 0.065 * sec.bass.v * accent * hv(2), holdLen(str, s) * st * 0.92); } }
    if (sec.comp) { const str = sec.comp.p[i % sec.comp.p.length], c = str[s];
      if (c === 'd' || c === 'u' || c === 'x') { const fs = [ch, ch + 2, ch + 4].map((d) => fold(dg(d), 220)).sort((a, b) => a - b); if (fs[0] * 2 < 600) fs.push(fs[0] * 2); fs.sort((a, b) => a - b);
        const v = 0.34 * sec.comp.v * hv(3), dur = Math.min(1.4, nextHit(str, s) * st);
        if (c === 'u') fs.slice(1).reverse().forEach((f, k) => V.uke(f, t0 + k * 0.009, v * 0.7, dur));
        else fs.forEach((f, k) => V.uke(f, t0 + k * 0.011, c === 'x' ? v * 0.6 : v, dur, c === 'x')); } }
    const fillBar = last && sec.fill, dr = intense && !S._p2 ? (fillBar ? sec.hdF : sec.hd) : fillBar ? sec.drF : sec.dr; // 보스 외 곡은 setIntense(1)이면 드럼 강화
    if (dr) for (const ln of ['k', 's', 'h', 't', 'w']) { const str = dr[ln]; if (!str) continue; const c = str[s]; if (c === '.') continue; const fn = ln === 't' ? D.t : ln === 'w' ? D.w : D[c]; if (fn) fn(t0 + (ln === 'k' ? 0 : ht(4) * 0.5), dr.v * hv(5)); }
    s++; nt += st; if (s === 16) { s = 0; bi = nextBi(bi); if (bi < 0) ended = true; }
  }
  P.advance = (until) => { if (nt < now() - 0.3) nt = now() + 0.05; while (!ended && nt < until) step(); }; // 탭이 멈췄다 돌아오면 밀린 음은 건너뛴다
  P.stop = (tau = 0.08) => { const t = now(); bus.gain.cancelScheduledValues(t); bus.gain.setTargetAtTime(0.0001, t, tau); wb.gain.setTargetAtTime(0.0001, t, tau); setTimeout(() => nodes.forEach((n) => n.disconnect()), tau * 12000 + 400); };
  return P;
}
function legacy(M) { // form 없는 예전 형식 SONG 재생(기존 방식 그대로)
  const st = 60 / M.bpm / 4; let n = 0, nt = now() + 0.15; const deg = (d, o = 0) => M.root * Math.pow(2, (M.sc[d % 7] + 12 * (Math.floor(d / 7) + o)) / 12);
  return { stop() {}, advance(until) {
    if (nt < now() - 0.3) nt = now() + 0.05;
    while (nt < until) {
      const bar = Math.floor(n / 32), s8 = (n % 32) >> 1, on8 = n % 2 === 0, ml = M.mel[bar % M.mel.length][s8];
      if (on8 && ml !== '.') { const d = +ml; pluck(deg(d, 1), nt, 0.34); if (Math.random() < 0.3) pluck(deg(d, 1), nt + st * 1.5, 0.12); if (M.chime) tone(deg(d, 2), deg(d, 2), 0.9, 'sine', 0.035, { t: nt, bus: musicBus, wet: 0.9 }); if (bar % (M.mel.length * 2) >= M.mel.length && s8 % 4 === 0) ney(deg(d, 1), nt, st * 7); }
      const b = M.bass[(bar >> 0) % M.bass.length][(n % 32) >> 2 & 7]; if (n % 4 === 0 && b !== '.') pluck(deg(+b, -1), nt, 0.5);
      if (M.dr || intense) { const c = (M.dr || 'D.tkD.t.D.tkDkt.')[n % 16], v = intense ? 1.35 : 0.8; if (c === 'D') { tone(125, 52, 0.2, 'sine', 0.36 * v, { t: nt, bus: musicBus }); noise(0.03, 'lowpass', 600, 200, 0.2 * v, { t: nt, bus: musicBus }); } else if (c === 't') { noise(0.06, 'bandpass', 2600, 1900, 0.17 * v, { t: nt, bus: musicBus, q: 1.5 }); tone(430, 380, 0.05, 'sine', 0.1 * v, { t: nt, bus: musicBus }); } else if (c === 'k') noise(0.035, 'bandpass', 3600, 3000, 0.07 * v, { t: nt, bus: musicBus, q: 2 }); if (intense && n % 2 === 0) noise(0.04, 'highpass', 6500, 7500, 0.05, { t: nt, bus: musicBus }); }
      if (n % 32 === 0 && M.pad) for (const d of [0, 4]) for (const det of [0.997, 1.003]) tone(deg(d + +(M.bass[bar % M.bass.length][0]), 0) * det, deg(d + +(M.bass[bar % M.bass.length][0]), 0) * det, st * 30, 'sawtooth', M.pad, { t: nt, a: st * 8, bus: musicBus, lp: 620, wet: 0.5 });
      n++; nt += st;
    }
  } };
}
let player = null, curOpt = {};
export function setIntense(v) { intense = v; }
export const audioState = () => ({ cur, intense }); // QA: 지금 곡과 긴장 변주 여부
// music(name): 곡 전환(같은 곡이면 그대로). music('ending', { finish: true }): 루프 대신 종결(outro)로 끝냄. 이미 그 곡이 돌고 있으면 끊지 않고 다음 끝에서 종결로 넘어간다.
export function music(name, opt = {}) {
  if (cur === name) { curOpt = opt; if (player && 'finish' in player) player.finish = !!opt.finish; return; }
  cur = name; curOpt = opt; if (!ac) return; clearInterval(timer); if (player) player.stop(name ? 0.08 : 0.25); player = null; if (!name) return;
  const M = SONG[name]; if (!M) return; player = M.form ? tracker(M, opt.finish) : legacy(M);
  const tick = () => { if (ac.state === 'running' && player) player.advance(now() + 0.22); };
  tick(); timer = setInterval(tick, 60);
}
function ney(f, t, d) { const o = ac.createOscillator(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f * 0.97, t); o.frequency.linearRampToValueAtTime(f, t + 0.08); l.frequency.value = 5.2; lg.gain.value = f * 0.008; l.connect(lg); lg.connect(o.frequency); env(g, t, 0.09, 0.075, d); o.connect(g); g.connect(musicBus); g.connect(verb); o.start(t); l.start(t); o.stop(t + d + 0.2); l.stop(t + d + 0.2); noise(d * 0.8, 'bandpass', f * 2, f * 2, 0.012, { t, q: 4, a: 0.08, bus: musicBus }); }
