import { T, DT, isEnemy, STEAM, CRAB } from './world.js';
import { THEMES, VH, LAYER, glow, cloud, paintSky, paintLayers, gearSprite, paintTile, paintDecor } from './art.js';
import { CatRig, drawEnemy, OUTFITS, chain } from './rig.js';
import { clamp, lerp, TAU, smooth, hash2 } from './util.js';
import { HD, refresh, anim, frame } from './hd/sheets.js';
import * as hd from './hd/draw.js';
import * as v3 from './v3.js';

const CH = 8; // 청크 타일 수
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

export class View {
  constructor(canvas) {
    this.cv = canvas; this.x = canvas.getContext('2d', { alpha: false });
    this.rig = new CatRig(); this.shRig = new CatRig(); this.titleRig = new CatRig(); this.off = []; this.light = mk(1, 1);
    this.parts = []; this.texts = []; this.ghosts = []; this.cam = { x: 0, y: 0, z: 1 }; this.shake = 0; this.flash = 0; this.t = 0; this.shakeOn = true; this.lowfx = false; this.outfit = OUTFITS[0]; this.rewindFx = 0; this.slowFrames = 0; this.quality = 1;
    this.cs = new hd.CatSprite(); this.titleCs = new hd.CatSprite(); this.titleSit = new hd.CatSprite('kkukku_title'); this.hdv = -1; refresh(true); // 안 B 손그림 에셋 (있는 것만)
    this.resize();
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = this.cv.clientWidth || innerWidth, h = this.cv.clientHeight || innerHeight; this.cw = w; this.ch = h; let k = dpr * this.quality; const px = w * h * k * k; if (px > 2.6e6) k *= Math.sqrt(2.6e6 / px);
    this.cv.width = Math.round(w * k); this.cv.height = Math.round(h * k); this.S = this.cv.height / VH; this.VW = this.cv.width / this.S; hd.smoothOn(this.x); this.light = mk(this.cv.width / 5, this.cv.height / 5); this.sky = null; this.layers = null; this.chunks = new Map(); this.off = [];
  }
  // 회전 직후나 확대 중에는 브라우저가 옛 크기를 알려 주기도 해서, 실제 캔버스 크기와 다르면 다시 맞춘다
  fit() { const c = this.cv; if (c.clientWidth && (c.clientWidth !== this.cw || c.clientHeight !== this.ch)) this.resize(); }
  setTheme(name) { if (this.name === name && this.layers) return; this.name = name; this.th = THEMES[name]; this.sky = null; this.layers = null; this.chunks = new Map(); }
  ensure() {
    if (!this.sky) this.sky = paintSky(this.th, this.cv.width, this.cv.height);
    if (!this.layers) { const k = Math.min(1.5, this.S); this.layers = paintLayers(this.name, this.th, k); this.gears = (this.layers.gears || []).map(([x, y, r, s, d]) => ({ x, y, r, s, d, c: gearSprite(this.th, r, k, d) })); }
  }
  setWorld(w) { refresh(); this.setTheme(w.level.theme); this.w = w; this.chunks = new Map(); this.parts = []; this.texts = []; this.ghosts = []; this.owlFly = null; this.fsSeen = {}; this.rig.snap = true; const p = w.s.p; this.cam.x = p.x; this.cam.y = p.y - 80; this.look = 0; this.rig.c.rot = 0; }

  // ───────── 이벤트 → 연출 ─────────
  p(o) { if (this.parts.length < (this.lowfx ? 160 : 420)) this.parts.push({ vx: 0, vy: 0, g: 0, t: 0, life: 0.5, s: 3, c: '#fff', k: 'dot', ...o }); }
  burst(x, y, n, o) { for (let i = 0; i < n; i++) { const a = o.a !== undefined ? o.a + (Math.random() - 0.5) * (o.spread || 1) : Math.random() * TAU, v = (o.v || 120) * (0.4 + Math.random() * 0.8); this.p({ x: x + (Math.random() - 0.5) * (o.w || 4), y: y + (Math.random() - 0.5) * (o.hh || 4), vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: o.g || 0, life: (o.life || 0.5) * (0.6 + Math.random() * 0.7), s: (o.s || 3) * (0.6 + Math.random() * 0.7), c: Array.isArray(o.c) ? o.c[(Math.random() * o.c.length) | 0] : o.c, k: o.k || 'dot' }); } }
  say(x, y, s, c = '#fff', z = 1) { this.texts.push({ x, y, s, c, z, t: 0 }); }
  quake(v) { if (this.shakeOn) this.shake = Math.max(this.shake, v); }
  event(e, lang) {
    this.cs.react(e); const { x, y } = e, ko = lang === 'ko', dust = { c: ['#d9cdbb', '#b7a996'], k: 'puff', life: 0.5, g: -30 };
    switch (e.t) {
      case 'jump': this.burst(x, y, 5, { ...dust, v: 50, a: Math.PI / 2, spread: 2.6, s: 5 }); break;
      case 'djump': this.burst(x, y, 16, { c: ['#fff3c8', '#cfe0ff', '#ffffff'], v: 130, a: Math.PI / 2, spread: 2.4, k: 'star', life: 0.6, s: 4 }); this.p({ x, y, k: 'ring', life: 0.35, s: 40, c: '#e6f0ff' }); break;
      case 'leap': case 'dash': this.burst(x - (e.dir || 0) * 10, y, 8, { ...dust, v: 90, a: e.dir > 0 ? Math.PI : 0, spread: 1, s: 6 }); break;
      case 'land': if (e.v > 250) this.burst(x, y, Math.min(12, e.v / 70), { ...dust, v: 70 + e.v / 10, a: -Math.PI / 2, spread: 3, s: 6 }); if (e.v > 820) this.quake(4); break;
      case 'skid': this.burst(x, y, 6, { ...dust, v: 80, a: e.dir > 0 ? -0.4 : Math.PI + 0.4, spread: 0.6, s: 5 }); break;
      case 'grab': this.burst(x, y, 4, { c: '#e9dcc5', v: 50, g: 300, s: 2 }); break;
      case 'swipe': this.p({ x, y, k: 'claw', life: 0.17, s: e.n, d: e.dir, c: '#fff' }); break;
      case 'hit': this.burst(x, y, e.big || e.crit ? 18 : 10, { c: ['#fff6d0', '#ffd24a', '#ff8a5a'], v: 260, a: e.dir > 0 ? 0 : Math.PI, spread: 1.8, g: 300, life: 0.4, k: 'line', s: 3 }); this.p({ x, y, k: 'pow', life: 0.16, s: e.crit ? 46 : 30, c: '#fff3b8' }); this.quake(e.big || e.crit ? 5 : 2.5); if (e.crit) this.say(x, y - 34, ko ? '반격!' : 'COUNTER!', '#ffd24a', 1.15); else if (Math.random() < 0.6) this.say(x + (Math.random() - 0.5) * 20, y - 26, ko ? ['팡!', '찹!', '냥!', '퍽!'][(Math.random() * 4) | 0] : ['POW!', 'SWAT!', 'NYA!', 'BAP!'][(Math.random() * 4) | 0], '#fff'); break;
      case 'kill': this.burst(x, y, 22, { c: ['#fff', '#d8c9ff', '#ffd24a'], v: 190, life: 0.8, k: 'star', s: 4 }); this.burst(x, y, 10, { ...dust, v: 80, s: 9 }); this.quake(6); break;
      case 'parry': this.flash = 0.35; this.p({ x, y, k: 'ring', life: 0.32, s: 74, c: '#fff6c8' }); this.p({ x, y, k: 'pow', life: 0.2, s: 52, c: '#ffffff' }); this.burst(x, y, 24, { c: ['#fff', '#ffe28a', '#9fe0ff'], v: 340, k: 'line', life: 0.45, s: 3, g: 200 }); this.quake(5); this.say(x, y - 40, ko ? '패링!' : 'PARRY!', '#9fe8ff', 1.25); break;
      case 'block': this.burst(x, y, 8, { c: ['#fff', '#ffd98a'], v: 170, k: 'line', g: 300, life: 0.3, s: 2.5 }); break;
      case 'hurt': this.flash = -0.5; this.quake(8); this.burst(x, y, 12, { c: ['#ff6b5a', '#ffb0a0'], v: 200, g: 400, k: 'dot', life: 0.5 }); break;
      case 'die': this.quake(10); this.flash = -0.8; this.burst(x, y - 20, 26, { c: ['#ffe9a8', '#fff', '#f7cf54'], v: 160, life: 1.2, k: 'star', g: -60, s: 4 }); break;
      case 'dart': this.burst(x, y, 6, { a: e.dir > 0 ? 0 : Math.PI, spread: 2.2, c: ['#f6d2a0', '#ff9fb2', '#fff3e0'], v: 80, k: 'petal', life: 0.9, s: 2.6 }); break;
      case 'bell': this.rig.mood = Math.max(this.rig.mood, 0.35); this.burst(x, y, 8, { c: ['#fff6c8', '#f7cf54'], v: 90, k: 'star', life: 0.45, s: 3.4 }); break;
      case 'churu': this.rig.mood = 1.2; this.burst(x, y - 14, 10, { c: ['#ff8fb4', '#ffd0e0'], v: 80, k: 'heart', life: 0.9, g: -80, s: 5 }); break;
      case 'gold': case 'heart': this.rig.mood = 1.6; this.flash = 0.3; this.burst(x, y, 36, { c: ['#fff6c8', '#f7cf54', '#ff9d5a'], v: 230, k: 'star', life: 1.1, s: 5 }); this.p({ x, y, k: 'ring', life: 0.6, s: 110, c: '#ffe28a' }); this.say(x, y - 34, e.t === 'gold' ? (ko ? '황금 츄르!' : 'GOLDEN CHURU!') : ko ? '최대 체력 +1!' : 'MAX HEALTH +1!', '#ffd24a', 1.2); break;
      case 'lamp': this.burst(x, y, 14, { c: ['#fff6c8', '#ffe28a'], v: 120, k: 'star', life: 0.7, s: 4 }); this.p({ x, y, k: 'ring', life: 0.45, s: 70, c: '#ffe6a0' }); break;
      case 'lampoff': this.burst(x, y, 6, { c: ['#b9a9c0'], v: 40, k: 'puff', life: 0.5, g: -20, s: 4 }); break;
      case 'split': this.burst(x, y, 14, { c: ['#d8d0e8', '#a99cb8'], v: 140, k: 'puff', life: 0.5, g: -20, s: 7 }); break;
      case 'poof': this.burst(x, y, 26, { c: ['#e8e0f0', '#b9a9c0', '#fff'], v: 170, k: 'puff', life: 0.7, g: -40, s: 8 }); break;
      case 'part': { const n = PART_NAME[e.id] || PART_NAME.spring; this.rig.mood = 1.6; this.flash = 0.35; this.burst(x, y, 36, { c: ['#fff6c8', '#f7cf54', '#c0e8ff'], v: 230, k: 'star', life: 1.1, s: 5 }); this.say(x, y - 60, ko ? `알람 조각: ${n[0]}!` : `Alarm piece: ${n[1]}!`, '#ffe28a'); break; }
      // 7장 김 기둥·주전자 소라게
      case 'lift': this.burst(x, y, 8, { c: ['#ffffff', '#e8f0ff'], v: 60, a: -Math.PI / 2, spread: 1.4, k: 'puff', life: 0.6, g: -60, s: 8 }); break;
      case 'bubble': this.burst(x, y - 6, 6, { c: ['#ffc98a', '#ffffff'], v: 40, a: -Math.PI / 2, spread: 1.2, k: 'dot', life: 0.5, g: -40, s: 4 }); break;
      case 'steam': this.burst(x, y - 10, 14, { c: ['#ffffff', '#eef4ff'], v: 160, a: -Math.PI / 2, spread: 0.7, k: 'puff', life: 0.7, g: -80, s: 10 }); break;
      case 'clang': this.burst(x, y, 10, { c: ['#ffffff', '#cfe4ff'], v: 200, k: 'line', g: 300, life: 0.3, s: 2.5 }); this.say(x, y - 22, ko ? '깡!' : 'CLANG!', '#cfe4ff', 1.1); break;
      case 'bonk': this.p({ x, y, k: 'ring', life: 0.35, s: 56, c: '#ffe28a' }); this.say(x, y - 30, ko ? '뚜껑 쾅!' : 'LID BONK!', '#ffd24a', 1.2); this.quake(5); break;
      case 'rattle': this.p({ x, y, k: 'glint', life: 0.3, s: 26, c: '#ffffff' }); break;
      case 'jet': this.burst(x, y, 18, { c: ['#ffffff', '#e6eeff'], v: 300, a: e.dir > 0 ? 0 : Math.PI, spread: 0.5, k: 'puff', life: 0.5, s: 10, g: -40 }); break;
      case 'puffwarn': this.say(x, y - 30, '!!', '#ff8a5a', 1.4); break;
      case 'puff': for (const d of [-1, 1]) this.burst(x + d * 18, y, 14, { c: ['#ffffff', '#ffd2b0'], v: 220, a: d > 0 ? 0 : Math.PI, spread: 0.7, k: 'puff', life: 0.5, s: 9, g: -40 }); break;
      case 'lid': this.p({ x, y, k: 'ring', life: 0.4, s: 60, c: '#ffe28a' }); this.say(x, y - 36, ko ? '뚜껑이 열렸다!' : 'Lid open!', '#ffd24a', 1.1); break;
      case 'lidshut': this.burst(x, y, 6, { c: '#ffffff', v: 60, k: 'puff', life: 0.4, s: 6 }); break;
      // 8장 집게까마귀 (예고 모양·소리는 9·10장 최종 보스 급강하도 같이 쓴다)
      case 'divewarn': this.p({ x, y, k: 'glint', life: 0.4, s: e.owl ? 48 : 34, c: '#fff3a0' }); break;
      case 'tock': this.flash = Math.max(this.flash, 0.06); break;
      case 'unwind': this.burst(x, y, 10, { c: ['#ffd24a', '#d9d9e6'], v: 140, k: 'star', life: 0.6, s: 4 }); this.say(x, y - 10, ko ? '휘청!' : 'Wobble!', '#ffd24a'); break;
      case 'dbell': this.flash = 0.5; this.burst(x, y, 26, { c: ['#fff6c8', '#ffd9a0', '#ffb0c8'], v: 200, k: 'star', life: 1.1, s: 5 }); this.p({ x, y, k: 'ring', life: 0.8, s: 140, c: '#ffe6a0' }); break;
      case 'phase': this.flash = 0.4; this.quake(8); break;
      case 'feather': this.burst(x, y, 4, { c: ['#f3e6d0'], v: 60, k: 'puff', life: 0.4, s: 4 }); break;
      case 'owlwin': this.flash = 0.9; this.quake(10); break;
      case 'alarm': this.flash = 1; this.quake(16); this.burst(x, y, 40, { c: ['#fff6c8', '#ffd24a', '#ffb0c8'], v: 320, k: 'star', life: 1.4, s: 6 }); for (let i = 0; i < 3; i++) this.p({ x, y, k: 'ring', life: 0.9 + i * 0.3, s: 160 + i * 80, c: '#fff3b0' }); this.say(x, y - 60, ko ? '따르르릉!' : 'RIIING!', '#fff3b0', 1.6); break;
      case 'dive': this.burst(x, y, 8, { c: ['#3a3f6a', '#6a6fa8'], v: 80, k: 'line', life: 0.3, s: 2.5 }); break;
      case 'whiff': this.burst(x, y, 5, { c: ['#cfd6ff'], v: 120, k: 'line', life: 0.2, s: 2 }); break;
      case 'peck': this.quake(4); this.burst(x, y, 12, { ...dust, v: 140, a: -Math.PI / 2, spread: 2.4, s: 6 }); break;
      case 'drop': this.burst(x, y, 14, { c: ['#fff6c8', '#ffe28a'], v: 160, k: 'star', life: 0.6, s: 4 }); break;
      case 'cp': this.rig.mood = 1.2; this.burst(x, y - 10, 16, { c: ['#ffd0e0', '#ff8fb4', '#fff'], v: 100, k: 'heart', life: 1, g: -70, s: 5 }); this.say(x, y - 64, ko ? '방석에서 한숨 돌렸다' : 'Checkpoint!', '#ffd0e0'); break;
      case 'crack': this.burst(x, y + 8, 6, { c: th(this).light, v: 50, g: 600, life: 0.4 }); break;
      case 'break': this.burst(x, y, 16, { c: [th(this).light, th(this).base], v: 190, g: 800, k: 'box', life: 0.8, s: 6 }); this.quake(3); break;
      case 'gateclose': this.burst(x, y, 8, { ...dust, v: 80, s: 6 }); break;
      case 'pop': this.burst(x, y, 7, { c: e.k === 'venom' ? ['#a6e05a', '#5f9a3a'] : e.k === 'orb' ? ['#ff9fd8', '#fff'] : ['#d9cdbb'], v: 110, life: 0.35 }); break;
      case 'alert': this.say(x, y - 4, '!', '#ff6b5a', 1.6); break;
      case 'wind': this.p({ x, y, k: 'glint', life: 0.3, s: 26, c: '#ffffff' }); break;
      case 'slam': this.quake(12); this.burst(x, y, 22, { ...dust, v: 210, a: -Math.PI / 2, spread: 2.8, s: 9, g: 200 }); this.burst(x, y, 10, { c: th(this).light, v: 260, a: -Math.PI / 2, spread: 2, g: 800, k: 'box', life: 0.8, s: 5 }); break;
      case 'roar': this.quake(5); this.p({ x, y, k: 'ring', life: 0.5, s: 120, c: '#ffb0a0' }); break;
      case 'tele': this.burst(x, y, 22, { c: ['#d08aff', '#ff8ad8', '#5a2a9a'], v: 160, life: 0.6, k: 'puff', s: 9 }); this.p({ x, y, k: 'ring', life: 0.35, s: 60, c: '#e0b0ff' }); break;
      case 'orb': this.burst(x, y, 8, { c: '#ff9fd8', v: 90, life: 0.3 }); break;
      case 'pillar': this.quake(5); this.burst(x, y, 16, { c: ['#ffd27a', '#e0a040'], v: 300, a: -Math.PI / 2, spread: 0.7, g: 500, life: 0.7, s: 4 }); break;
      case 'boss': this.quake(8); break;
    }
  }

  // ───────── 업데이트 ─────────
  update(dt, w, rew) {
    this.t += dt; const s = w.s, p = s.p; this.rig.update(p, dt); this.cs.update(p, dt);
    for (const q of this.parts) { q.t += dt; q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; const d = Math.exp(-dt * (q.k === 'puff' ? 4 : 1.5)); q.vx *= d; if (!q.g) q.vy *= d; } this.parts = this.parts.filter((q) => q.t < q.life);
    for (const q of this.texts) q.t += dt; this.texts = this.texts.filter((q) => q.t < 0.95);
    this.shake = Math.max(0, this.shake - dt * 28); this.flash = this.flash > 0 ? Math.max(0, this.flash - dt * 2) : Math.min(0, this.flash + dt * 2); this.rewindFx = lerp(this.rewindFx, rew ? 1 : 0, 1 - Math.exp(-dt * 14));
    if (p.dT > 0 || (Math.abs(p.vx) > 340 && !p.g) || rew) { this.gT = (this.gT || 0) - dt; if (this.gT <= 0) { this.gT = 0.03; this.ghosts.push({ x: p.x, y: p.y, d: p.dir, t: 0, c: { ...this.rig.c }, rew }); if (this.ghosts.length > 14) this.ghosts.shift(); } }
    for (const g of this.ghosts) g.t += dt; this.ghosts = this.ghosts.filter((g) => g.t < (g.rew ? 0.5 : 0.24));
    // 카메라
    const boss = s.bossOn && w.level.meta.arena, fight = s.ents.some((e) => isEnemy(e) && !e.gone && ['chase', 'wind', 'strike', 'rec', 'guard', 'stun'].includes(e.st) && Math.abs(e.x - p.x) < 300);
    this.look = lerp(this.look, clamp(p.vx / 300, -1, 1) * (fight ? 20 : 95), 1 - Math.exp(-dt * 2.2)); const tz = boss ? 0.98 : fight ? 1.1 : 1; this.cam.z = lerp(this.cam.z, tz, 1 - Math.exp(-dt * 2.5));
    const vw = this.VW / this.cam.z, vh = VH / this.cam.z; let tx = p.x + this.look, ty = p.y - 62 + (p.vy > 500 ? 50 : 0); if (boss) { tx = (boss[0] + boss[1]) / 2 * 0.55 + p.x * 0.45; ty = p.y - 110; }
    tx = w.W * T > vw ? clamp(tx, vw / 2, w.W * T - vw / 2) : w.W * T / 2; ty = Math.min(ty, w.H * T - vh / 2); if (w.level.indoor) ty = Math.max(ty, vh / 2 - 60);
    this.cam.x = lerp(this.cam.x, tx, 1 - Math.exp(-dt * 7)); this.cam.y = lerp(this.cam.y, ty, 1 - Math.exp(-dt * (p.g || p.vy > 400 ? 7 : 2.6)));
    if (p.g && Math.abs(p.vx) > 230 && !p.dT && Math.random() < dt * 9) this.burst(p.x - p.dir * 14, p.y, 1, { c: '#cfc3b2', k: 'puff', v: 25, life: 0.4, s: 4, g: -30 });
    if (Math.random() < dt * (this.lowfx ? 3 : 8)) { const m = this.th.mk; this.p({ x: this.cam.x + (Math.random() - 0.5) * vw, y: this.cam.y + (Math.random() - 0.5) * vh, vx: -14 + Math.random() * 10, vy: m === 'petal' ? 18 : -8, life: 4, s: m === 'petal' ? 3.4 : m === 'star' ? 3 : 2, c: this.th.mote, k: m === 'star' ? 'twink' : m }); }
  }

  // ───────── 배경 ─────────
  backdrop(camX, camY) {
    const x = this.x, S = this.S; x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.setTransform(S, 0, 0, S, 0, 0); if (hd.backdrop(x, this.name, this.VW, VH, camX, camY)) return; // 손그림 패럴랙스가 있으면 그것만
    this.ensure(); x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(this.sky, 0, 0); x.setTransform(S, 0, 0, S, 0, 0);
    if (this.th.sun) { if (!this.cl) { this.cl = mk(420, 240); cloud(this.cl.getContext('2d'), 210, 145, 2, '#ffffff', 'rgba(150,180,225,.2)'); } for (let i = 0; i < 5; i++) { const s = 0.4 + hash2(i, 3) * 0.5, w = 420 * s, X = ((hash2(i, 1) * 1600 + this.t * (5 + i * 2) - camX * (0.03 + i * 0.012)) % (this.VW + w * 2) + this.VW + w * 2) % (this.VW + w * 2) - w; x.globalAlpha = 0.8; x.drawImage(this.cl, X, 20 + hash2(i, 7) * 170, w, 240 * s); } x.globalAlpha = 1; }
    this.layers.forEach((L, i) => {
      if (i === 1) for (const g of this.gears) { const gx = ((g.x - camX * 0.2) % 1500 + 1500) % 1500, r = g.r + 10; for (const o of [-1500, 0]) { if (gx + o + r < 0 || gx + o - r > this.VW) continue; x.save(); x.translate(gx + o, g.y - (camY - 400) * 0.12); x.rotate(this.t * g.s); x.drawImage(g.c, -r, -r, r * 2, r * 2); x.restore(); } }
      const oy = VH - 90 - LAYER.base + (520 - camY) * L.vy; let ox = -((camX * L.f) % LAYER.w + LAYER.w) % LAYER.w; for (; ox < this.VW; ox += LAYER.w) x.drawImage(L.c, ox, oy, LAYER.w + 0.6, LAYER.h);
    });
    const g = x.createLinearGradient(0, VH * 0.45, 0, VH); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, this.th.fog); x.fillStyle = g; x.fillRect(0, 0, this.VW, VH);
    if (this.name === 'observatory' && HD.dawnK > 0) { const k = clamp(HD.dawnK / 3, 0, 1), d = x.createLinearGradient(0, 0, 0, VH); d.addColorStop(0, `rgba(120,90,190,${k * 0.35})`); d.addColorStop(0.6, `rgba(255,150,190,${k * 0.4})`); d.addColorStop(1, `rgba(255,210,150,${k * 0.55})`); x.fillStyle = d; x.fillRect(0, 0, this.VW, VH); } // 10장: 밤 → 남색 → 보라 → 분홍
  }
  chunk(cx, cy) {
    const key = cx + ',' + cy; let c = this.chunks.get(key); if (c) { this.chunks.delete(key); this.chunks.set(key, c); return c; }
    const k = Math.min(2, this.S * 1.02), P = 24, N = CH * T; c = mk((N + P * 2) * k, (N + P * 2) * k); const x = c.getContext('2d'); hd.smoothOn(x); x.setTransform(k, 0, 0, k, (P - cx * N) * k, (P - cy * N) * k); x.beginPath(); x.rect(cx * N - P, cy * N - P, N + P * 2, N + P * 2); x.clip(); let any = false;
    for (let ty = cy * CH - 8; ty < cy * CH + CH + 2; ty++) for (let tx = cx * CH - 1; tx <= cx * CH + CH; tx++) paintDecor(x, this.w, this.th, this.name, tx, ty);
    { x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-atop'; x.globalAlpha = 0.3; x.fillStyle = this.th.sky[2]; x.fillRect(0, 0, c.width, c.height); x.restore(); } // 장식은 옅게 → 발판과 구분
    x.beginPath(); x.rect(cx * N, cy * N - P, N, N + P); x.clip();
    for (let ty = cy * CH - 1; ty < cy * CH + CH; ty++) for (let tx = cx * CH - 1; tx <= cx * CH + CH; tx++) if (tx >= 0 && tx < this.w.W && ty >= 0 && !this.w.hid?.has(ty * this.w.W + tx) && !this.w.tk?.has(ty * this.w.W + tx)) { if (!hd.tile(x, this.w, this.name, tx, ty)) paintTile(x, this.w, this.th, tx, ty, this.name); any = true; } else if (this.w.level.indoor && ty < 0) { x.fillStyle = this.th.deep; x.fillRect(tx * T, ty * T, T + 1, T + 1); paintTile(x, { W: this.w.W, H: this.w.H, tile: () => 1 }, this.th, tx, ty, this.name); }
    this.chunks.set(key, c); if (this.chunks.size > 34) this.chunks.delete(this.chunks.keys().next().value); return c;
  }
  // 캐릭터를 따로 그려 달빛 테두리를 입힌다
  rimmed(i, X, Y, dir, hw, up, dn, fn, rim, alpha = 1, rot = 0) {
    const x = this.x, k = this.S * this.cam.z, w = hw * 2, h = up + dn; let o = this.off[i]; const cw = Math.ceil(w * k), chh = Math.ceil(h * k);
    if (!o) o = this.off[i] = [mk(8, 8), mk(8, 8)]; for (const c of o) if (c.width < cw || c.height < chh) { c.width = Math.max(cw, c.width); c.height = Math.max(chh, c.height); } else c.getContext('2d').clearRect(0, 0, c.width, c.height);
    const a = o[0].getContext('2d'), b = o[1].getContext('2d'); a.setTransform(k * dir, 0, 0, k, hw * k, up * k); fn(a); a.setTransform(1, 0, 0, 1, 0, 0);
    b.setTransform(1, 0, 0, 1, 0, 0); b.globalCompositeOperation = 'source-over'; b.drawImage(o[0], 0, 0); b.globalCompositeOperation = 'source-in'; b.fillStyle = rim; b.fillRect(0, 0, b.canvas.width, b.canvas.height); b.globalCompositeOperation = 'source-over';
    x.save(); x.translate(X, Y); if (rot) x.rotate(rot); x.globalAlpha = alpha * 0.95; for (const [a, b] of this.lowfx ? [[0, -1.4], [0, 1.2]] : [[-1.5, 0], [1.5, 0], [0, -1.5], [0, 1.5], [1.1, 1.1], [-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1]]) x.drawImage(o[1], 0, 0, cw, chh, -hw + a, -up + b, w, h); x.globalAlpha = alpha; x.drawImage(o[0], 0, 0, cw, chh, -hw, -up, w, h); x.restore(); x.globalAlpha = 1;
  }

  hdCat() { // 손그림 꾸꾸 (옷은 반다나 색 치환 + 납품되면 소품 오버레이, hd/sheets.js dress·draw.js wear)
    this.cs.fit = this.titleCs.fit = this.titleSit.fit = this.outfit; const why = HD.cat ? null : HD.catFail || '꾸꾸 시트를 아직 받는 중';
    if (why !== this.rigWhy) { this.rigWhy = why; if (why) console.warn('[kk-art] 꾸꾸를 코드 그림(rig.js)으로 그립니다: ' + why); } // 폴백 이유가 바뀔 때만 한 번 남긴다
    return !why;
  }
  render(w, rew, time) {
    const x = this.x, S = this.S, s = w.s, p = s.p, t = this.t, z = this.cam.z; this.ensure(); if (this.hdv !== HD.ver) { this.hdv = HD.ver; this.chunks = new Map(); } // 새 손그림 에셋이 들어오면 지형을 다시 굽는다
    if (w.level.id === 10) HD.dawnK = lerp(HD.dawnK || 0, (s.dawn || 0) * 0.75, 0.03); else HD.dawnK = 0;
    const sh = this.shake, cxm = this.cam.x + (sh ? Math.sin(t * 71) * sh * 0.6 : 0), cym = this.cam.y + (sh ? Math.cos(t * 83) * sh * 0.6 : 0); this.backdrop(this.cam.x, this.cam.y); this.eyes(w, t);
    const vw = this.VW / z, vh = VH / z, x0 = cxm - vw / 2, y0 = cym - vh / 2, k = S * z, setW = () => x.setTransform(k, 0, 0, k, -x0 * k, -y0 * k), on = (a, b, m = 80) => a > x0 - m && a < x0 + vw + m && b > y0 - m - 100 && b < y0 + vh + m + 100; setW();
    this.foreshadow(w, t, setW, on);
    const lights = [];
    for (const q of w.torches) if (on(q.x, q.y, 220)) { this.torch(q.x, q.y); lights.push([q.x, q.y - 8, 210 + Math.sin(t * 9 + q.x) * 8, this.th.warm, 0.95]); }
    for (const e of s.ents) if (on(e.x, e.y)) this.entBack(e, t, lights, w);
    if (w.level.meta.arena && s.ents.some((e) => e.k === 'owl')) v3.bigBell(x, w, t); // 10장 보스방 큰 종
    const N = CH * T; for (let cy = Math.floor((y0 - 24) / N); cy <= Math.floor((y0 + vh) / N); cy++) for (let cx = Math.floor((x0 - 24) / N); cx <= Math.floor((x0 + vw + 24) / N); cx++) if (cx >= 0 && cx * CH < w.W && cy * CH < w.H + 8) x.drawImage(this.chunk(cx, cy), cx * N - 24, cy * N - 24, N + 48, N + 48);
    for (const e of s.ents) if (on(e.x, e.y, 120)) this.entFront(e, t, w);
    for (const m of w.movers) { const [mx, my] = w.moverPos(m, s.t); if (this.name === 'clocktower') v3.gearPlat(x, mx, my, m.w * T, t); else if (!(this.name === 'hills' && hd.mover(x, this.name, mx, my, m.w))) this.carpet(mx, my, m.w * T, t); lights.push([mx + m.w * 24, my + 10, 130, '#b07aff', 0.5]); }
    // 조명
    lights.push([p.x, p.y - 24, w.level.dark ? 250 : 190, '#fff0dc', w.level.dark ? 1 : 0.75]); if (w.level.dark) lights.push([p.x, p.y - 24, 170, '#fff0dc', 0.6]); // 어두운 장: 꾸꾸 둘레 3칸은 늘 밝게 for (const q of s.pr) if (q.k === 'orb') lights.push([q.x, q.y, 130, '#ff7ac8', 0.9]); for (const e of s.ents) if (e.k === 'boss' && !e.gone) lights.push([e.x, e.y - 40, 190, '#c080ff', 0.8]);
    const L = this.light, lx = L.getContext('2d'), q5 = L.height / VH * z; lx.setTransform(1, 0, 0, 1, 0, 0); lx.globalCompositeOperation = 'source-over'; lx.globalAlpha = 1; lx.fillStyle = this.th.amb; lx.fillRect(0, 0, L.width, L.height); lx.globalCompositeOperation = 'lighter'; for (const [a, b, r, c, al] of lights) { lx.globalAlpha = al; lx.drawImage(glow(c), (a - x0 - r) * q5, (b - y0 - r) * q5, r * 2 * q5, r * 2 * q5); }
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'multiply'; x.drawImage(L, 0, 0, this.cv.width, this.cv.height); x.globalCompositeOperation = 'lighter'; setW(); for (const [a, b, r, c, al] of lights) { if (c === '#fff0dc') continue; x.globalAlpha = al * 0.2; x.drawImage(glow(c), a - r * 0.8, b - r * 0.8, r * 1.6, r * 1.6); } x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    // 아이템, 적, 꾸꾸 (조명 영향 없이 또렷하게)
    if (w.tkList?.length) v3.tickTiles(x, w, t, on, this.name); // 9장 째깍 발판 (지형 그림에 굽지 않고 매 프레임)
    if (w.hidList?.length) this.hidden(w, t, on); if (w.level.dark) this.darkMarks(w, t, on); // 숨은 발판과 어둠 속 함정 윤곽 (조명 뒤에 그려 늘 보이게)
    for (const e of s.ents) if (on(e.x, e.y)) this.item(e, t);
    if (w.steam.length) this.steamFx(w, t, on); if (w.windZ.length) this.windFx(w, t, x0, y0, vw, vh, setW);
    if (s.bossOn && w.level.meta.arena) { const bx = w.level.meta.arena[0], by = p.y; for (let i = 0; i < 9; i++) { x.globalAlpha = 0.35 + Math.sin(t * 4 + i) * 0.2; x.drawImage(glow('#c060ff'), bx - 46 + Math.sin(t * 2 + i * 2) * 8, w.level.up * T - 40 - i * 46, 70, 80); } x.globalAlpha = 1; }
    let oi = 2; for (const e of s.ents) if (isEnemy(e) && !e.gone && on(e.x, e.y)) this.enemy(e, t, oi++);
    this.shadowCat(w, t);
    if (w.level.id >= 6 && !p.dead && p.st !== 'climb') { const X = p.x - p.dir * 7, Y = p.y - 33 + Math.sin(t * 3) * 0.8; if (!this.mouse(X, Y, t, p.dir, 30)) { x.fillStyle = '#c9b8a0'; x.beginPath(); x.ellipse(X, Y - 6, 7, 5.5, 0, 0, TAU); x.fill(); x.beginPath(); x.ellipse(X + p.dir * 4, Y - 11, 3, 3, 0, 0, TAU); x.fill(); } } // 2막: 길동무 헝겊 쥐 찍자르가 꾸꾸 스카프 위에
    for (const g of this.ghosts) { x.save(); x.translate(g.x, g.y); x.scale(g.d, 1); x.globalAlpha = (1 - g.t / (g.rew ? 0.5 : 0.24)) * 0.34; const c = g.c, col = g.rew ? '#ffffff' : '#ff9fb2'; chain(x, [[c.hx - 1, c.hy, 10], [(c.hx + c.sx) / 2, (c.hy + c.sy) / 2, 10.5], [c.sx, c.sy, 11], [c.dx, c.dy, 12]]); x.fillStyle = col; x.fill(); x.restore(); } x.globalAlpha = 1;
    const blink = p.inv > 0.3 && p.hurt <= 0 && !p.dead && p.dT <= 0 && Math.sin(t * 44) > 0.2, A = p.dead ? clamp(1.3 - p.dead, 0.25, 1) : blink ? 0.4 : 1;
    if (!(p.dead && p.dk === 'fall')) { if (p.g) { x.fillStyle = 'rgba(90,60,110,.2)'; x.beginPath(); x.ellipse(p.x, p.y + 1, 27, 4, 0, 0, TAU); x.fill(); } if (!(this.hdCat() && this.cs.draw(x, p, p.x, p.y, p.dir, A))) this.rimmed(0, p.x, p.y, p.dir, 86, 92, 46, (c) => this.rig.draw(c, { outfit: this.outfit }), p.gT >= 0 ? '#7fdcff' : this.th.rim, A); }
    if (p.gT >= 0) { x.strokeStyle = p.gT < 0.2 ? 'rgba(60,190,255,.95)' : 'rgba(90,170,230,.45)'; x.lineWidth = 2.5; x.beginPath(); x.arc(p.x + p.dir * 8, p.y - 28, 34, p.dir > 0 ? -0.9 : Math.PI - 0.9, p.dir > 0 ? 0.9 : Math.PI + 0.9); x.stroke(); }
    if (p.dead && p.dk !== 'fall') this.ghostCat(p.x, p.y - 30 - p.dead * 46, t, clamp(p.dead * 2, 0, 0.9) * clamp(2.6 - p.dead, 0, 1));
    if ((this.zzz = this.hdCat() ? this.cs.asleep : p.idle > hd.REST.LIE)) { x.fillStyle = '#7d6bb0'; for (let i = 0; i < 3; i++) { const u = (t * 0.5 + i / 3) % 1; x.globalAlpha = Math.sin(u * Math.PI); x.font = `${8 + u * 8}px Jua, sans-serif`; x.fillText('z', p.x + p.dir * 24 + u * 16, p.y - 30 - u * 34); } x.globalAlpha = 1; }
    for (const q of s.pr) this.proj(q, t); v3.darkness(this, w, t, setW); this.particles(); this.fore(x0, y0, vw, vh);
    for (const q of this.texts) { const u = q.t / 0.95, sc = q.z * (u < 0.15 ? lerp(0.4, 1.2, u / 0.15) : lerp(1.2, 1, clamp((u - 0.15) * 5, 0, 1))); x.save(); x.translate(q.x, q.y - u * 20); x.scale(sc, sc); x.globalAlpha = u > 0.7 ? (1 - u) / 0.3 : 1; x.font = '20px Jua, sans-serif'; x.textAlign = 'center'; x.lineWidth = 5; x.lineJoin = 'round'; x.strokeStyle = '#5a3f6a'; x.strokeText(q.s, 0, 0); x.fillStyle = q.c; x.fillText(q.s, 0, 0); x.restore(); }
    this.post(rew);
  }
  post(rew) {
    const x = this.x; x.setTransform(this.S, 0, 0, this.S, 0, 0); if (!this.vig || this.vigW !== this.VW) { this.vig = x.createRadialGradient(this.VW / 2, VH / 2, VH * 0.55, this.VW / 2, VH / 2, Math.max(this.VW, VH) * 0.64); this.vig.addColorStop(0, 'rgba(255,255,255,0)'); this.vig.addColorStop(1, 'rgba(255,250,240,.34)'); this.vigW = this.VW; } x.fillStyle = this.vig; x.fillRect(0, 0, this.VW, VH);
    if (this.flash > 0) { x.fillStyle = `rgba(255,250,220,${this.flash * 0.5})`; x.fillRect(0, 0, this.VW, VH); } if (this.flash < 0) { x.fillStyle = `rgba(200,20,30,${-this.flash * 0.35})`; x.fillRect(0, 0, this.VW, VH); }
    if (this.rewindFx > 0.02) { const r = this.rewindFx; x.globalCompositeOperation = 'color'; x.globalAlpha = r * 0.6; x.fillStyle = '#b79cff'; x.fillRect(0, 0, this.VW, VH); x.globalCompositeOperation = 'lighter'; x.globalAlpha = r * 0.16; for (let i = 0; i < 9; i++) { const y = ((i / 9 - this.t * 0.9) % 1 + 1) % 1 * VH; x.fillStyle = '#ffe2a8'; x.fillRect(0, y, this.VW, 2 + (i % 3) * 5); } x.globalCompositeOperation = 'source-over'; x.globalAlpha = r * 0.7; x.strokeStyle = '#ffffff'; for (let i = 0; i < 3; i++) { x.lineWidth = 7 - i * 2; x.beginPath(); x.arc(this.VW / 2, VH / 2, 130 + i * 60 + Math.sin(this.t * 9 + i) * 8, -this.t * (5 - i), -this.t * (5 - i) + 4.2); x.stroke(); } x.globalAlpha = 1; }
  }
  torch(X, Y) { const x = this.x, t = this.t, a = Math.sin(t * 1.4 + X) * 0.1; x.save(); x.translate(X, Y - 46); x.rotate(a); x.strokeStyle = '#fffaf0'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -26); x.lineTo(0, 30); x.stroke(); x.globalAlpha = 0.75 + Math.sin(t * 3 + X) * 0.15; x.drawImage(glow('#fff0a8'), -46, 0, 92, 92); x.globalAlpha = 1; x.fillStyle = '#ffd468'; x.lineJoin = 'round'; x.beginPath(); for (let i = 0; i < 10; i++) { const q = i / 10 * TAU - Math.PI / 2, r = i % 2 ? 8.5 : 17; x.lineTo(Math.cos(q) * r, 46 + Math.sin(q) * r); } x.closePath(); x.fill(); x.strokeStyle = '#ffd468'; x.lineWidth = 5; x.stroke(); x.strokeStyle = '#8a6a30'; x.lineWidth = 1.5; x.lineCap = 'round'; x.beginPath(); x.arc(-4.5, 46, 2, 0.2, 2.9); x.moveTo(6.5, 46); x.arc(4.5, 46, 2, 0.2, 2.9); x.moveTo(2, 51); x.arc(0, 51, 2, 0, Math.PI); x.stroke(); x.restore(); }
  carpet(X, Y, W, t) { const x = this.x, n = 14, w = (i) => Math.sin(t * 5 - i * 0.65) * 2.6 * (i / n + 0.15), P = []; for (let i = 0; i <= n; i++) P.push([X - 6 + (W + 12) * i / n, Y + 3 + w(i)]); x.lineCap = 'round'; x.lineJoin = 'round'; const ln = (o, c, lw) => { x.strokeStyle = c; x.lineWidth = lw; x.beginPath(); P.forEach(([a, b], i) => (i ? x.lineTo(a, b + o) : x.moveTo(a, b + o))); x.stroke(); }; ln(5, '#8fcfc8', 12); ln(3, '#bfe5dd', 12); ln(0, '#fffaf0', 6); x.fillStyle = '#ff9fb2'; for (let i = 1; i < n; i += 2) { x.beginPath(); x.arc(P[i][0], P[i][1] + 5.5, 2.3, 0, TAU); x.fill(); } x.strokeStyle = '#ff9fb2'; x.lineWidth = 2; for (const i of [0, n]) for (let q = -1; q < 2; q++) { x.beginPath(); x.moveTo(P[i][0], P[i][1] + q * 2); x.lineTo(P[i][0] + (i ? 8 : -8), P[i][1] + q * 4 + 3); x.stroke(); } if (Math.random() < 0.25) this.p({ x: X + Math.random() * W, y: Y + 8, vy: 30, life: 0.7, s: 2.4, c: '#ffffff', k: 'star' }); }

  entBack(e, t, lights, w) {
    const x = this.x;
    if (e.k === 'exit') { lights.push([e.x, e.y - 50, 230, this.th.warm, 1]); const X = e.x, Y = e.y; for (const d of [-1, 1]) { x.fillStyle = '#ff9fb2'; x.beginPath(); x.moveTo(X + d * 14, Y - 100); x.lineTo(X + d * 42, Y - 132); x.lineTo(X + d * 48, Y - 78); x.fill(); } x.fillStyle = '#ff9fb2'; x.beginPath(); x.roundRect(X - 48, Y - 110, 96, 110, [48, 48, 4, 4]); x.fill(); const g = x.createLinearGradient(0, Y - 100, 0, Y); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#fff0a8'); x.fillStyle = g; x.beginPath(); x.roundRect(X - 36, Y - 98, 72, 98, [36, 36, 2, 2]); x.fill(); x.save(); x.translate(X, Y - 54); x.globalAlpha = 0.7; x.rotate(t * 0.4); x.strokeStyle = '#ffd468'; x.lineWidth = 3; x.lineCap = 'round'; for (let i = 0; i < 8; i++) { x.rotate(TAU / 8); x.beginPath(); x.moveTo(8, 0); x.lineTo(22, 0); x.stroke(); } x.restore(); if (Math.random() < 0.2) this.p({ x: X + (Math.random() - 0.5) * 60, y: Y - Math.random() * 60, vy: -30, life: 1, s: 3, c: '#fff3c8', k: 'star' }); }
    if (e.k === 'lamp') this.lamp(e, t, lights);
    if (e.k === 'dbell') v3.dbell(x, e, t, lights);
    if (e.k === 'chomp') { x.fillStyle = 'rgba(255,120,140,.16)'; x.fillRect(e.x - 15, e.y, 30, e.y2 - e.y); }
    if (e.k === 'cp') { lights.push([e.x, e.y - 16, e.on ? 150 : 80, e.on ? '#ffb0d0' : '#8090c0', e.on ? 0.8 : 0.4]); }
    if (e.k === 'gold' && !e.got) lights.push([e.x, e.y, 130, '#ffd24a', 0.8]); if (e.k === 'heart' && !e.got) lights.push([e.x, e.y, 130, '#ff7a9a', 0.8]);
    if (e.k === 'spike') { if (e.o > 0.02) for (let i = 0; i < 4; i++) { const a = e.x - 18 + i * 12, h = (25 + (i % 2) * 6) * e.o, C = ['#ff6f7d', '#4fa8e8', '#ffb83f', '#4fbf86'][i]; x.fillStyle = C; x.fillRect(a - 4.6, e.y - h + 11, 9.2, Math.max(0, h - 9)); x.fillStyle = 'rgba(255,255,255,.4)'; x.fillRect(a - 2, e.y - h + 11, 2.6, Math.max(0, h - 9)); x.fillStyle = '#ffe3bd'; x.beginPath(); x.moveTo(a - 4.6, e.y - h + 11.5); x.lineTo(a, e.y - h); x.lineTo(a + 4.6, e.y - h + 11.5); x.fill(); x.fillStyle = C; x.beginPath(); x.moveTo(a - 2, e.y - h + 5); x.lineTo(a, e.y - h); x.lineTo(a + 2, e.y - h + 5); x.fill(); } }
    if (e.k === 'gate') { const b = e.y2 - (e.y2 - e.y) * e.o; x.save(); x.beginPath(); x.rect(e.x - 18, e.y, 36, e.y2 - e.y + 3); x.clip(); x.strokeStyle = '#c9607e'; x.lineWidth = 8; for (const a of [-10, 0, 10]) { x.beginPath(); x.moveTo(e.x + a, e.y - 10); x.lineTo(e.x + a, b - 8); x.stroke(); } x.strokeStyle = '#ff9fb2'; x.lineWidth = 5; for (const a of [-10, 0, 10]) { x.beginPath(); x.moveTo(e.x + a - 0.5, e.y - 10); x.lineTo(e.x + a - 0.5, b - 8); x.stroke(); } for (let y = b - 16; y > e.y; y -= 26) { x.fillStyle = '#fffaf0'; x.fillRect(e.x - 15, y, 30, 7); } x.fillStyle = '#c9607e'; for (const a of [-10, 0, 10]) { x.beginPath(); x.moveTo(e.x + a - 4, b - 9); x.lineTo(e.x + a, b); x.lineTo(e.x + a + 4, b - 9); x.fill(); } x.restore(); }
  }
  // 방울등: 기둥 위(또는 공중에 매단) 방울 모양 등. 켜지면 반지름 6칸을 밝히고, 꺼지기 1.2초 전부터 깜빡인다
  lamp(e, t, lights) {
    const x = this.x, on = e.t > 0, warn = on && e.t < 1.2, fl = warn ? (Math.sin(t * 30) > 0 ? 1 : 0.35) : 1, k = on ? fl : 0;
    lights.push([e.x, e.y, on ? 330 : 70, '#ffe6a0', on ? 1.0 * fl : 0.45]); if (on) lights.push([e.x, e.y, 200, '#fff6d8', 0.6 * fl]);
    if (HD.tiles[this.name]?.t.lantern_on) { x.globalAlpha = 0.5 + k * 0.5; x.drawImage(glow(on ? '#fff3b0' : '#c9b8e0'), e.x - 34, e.y - 34, 68, 68); x.globalAlpha = on ? fl : 1; hd.tileProp(x, this.name, on ? 'lantern_on' : 'lantern_off', e.x, e.y + 24, 44); x.globalAlpha = 1; if (on) { x.strokeStyle = 'rgba(255,230,160,.9)'; x.lineWidth = 3; x.beginPath(); x.arc(e.x, e.y, 26, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(e.t / 8, 0, 1)); x.stroke(); } return; } // 손그림 방울등
    x.save(); x.translate(e.x, e.y); x.strokeStyle = '#8a7060'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, -24); x.lineTo(0, -12); x.stroke();
    x.globalAlpha = 0.5 + k * 0.5; x.drawImage(glow(on ? '#fff3b0' : '#c9b8e0'), -30, -30, 60, 60); x.globalAlpha = 1;
    x.fillStyle = on ? '#ffd24a' : '#b8a070'; x.beginPath(); x.arc(0, 0, 12, Math.PI, 0); x.lineTo(14, 6); x.lineTo(-14, 6); x.closePath(); x.fill();
    x.fillStyle = on ? '#fff3b0' : '#6a5a50'; x.beginPath(); x.ellipse(0, 2, 6, 4, 0, 0, TAU); x.fill(); x.fillStyle = '#8a6a30'; x.beginPath(); x.arc(0, 9, 3, 0, TAU); x.fill();
    if (on) { x.strokeStyle = 'rgba(255,230,160,.9)'; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 19, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(e.t / 8, 0, 1)); x.stroke(); }
    x.restore();
  }
  // 찍자르가 쓰러지면 펑 사라지는 대신 왕관이 떨어지고 작은 헝겊 쥐가 남는다
  ragMouse(e, t) {
    const x = this.x, u = e.t, cy = Math.min(u * u * 900 - 90 + u * 0, 0), bx = e.x + 34 * (e.dir || 1); x.save(); x.translate(bx, e.y + cy); x.rotate(Math.min(u, 0.6) * 2.4); x.fillStyle = '#ffd75e'; x.strokeStyle = '#b9791c'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(-13, 0); x.lineTo(-13, -10); x.lineTo(-7, -4); x.lineTo(0, -13); x.lineTo(7, -4); x.lineTo(13, -10); x.lineTo(13, 0); x.closePath(); x.fill(); x.stroke(); x.restore();
    const a = clamp((u - 0.4) / 0.5, 0, 1); if (a <= 0) return; x.globalAlpha = a; if (!this.mouse(e.x, e.y, t, e.dir || 1, 40)) { const E = (p, q, rx, ry, c) => { x.fillStyle = c; x.beginPath(); x.ellipse(p, q, rx, ry, 0, 0, TAU); x.fill(); }; E(e.x, e.y - 9, 12, 9, '#c9b8a0'); E(e.x - 8, e.y - 17, 5, 5, '#d8c8b0'); E(e.x + 8, e.y - 17, 5, 5, '#d8c8b0'); E(e.x - 4, e.y - 11, 1.6, 1.8, '#3a2a2a'); E(e.x + 4, e.y - 11, 1.6, 1.8, '#3a2a2a'); x.strokeStyle = '#a89070'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(e.x + 11, e.y - 5); x.quadraticCurveTo(e.x + 22, e.y - 2, e.x + 20, e.y - 12); x.stroke(); } x.globalAlpha = 1;
  }
  mouse(X, Y, t, dir, h) { const a = anim('companion/idle'); if (!a) return false; const f = a.frames[Math.floor(t * a.fps) % a.frames.length], k = h / f.h, x = this.x; x.save(); x.translate(X, Y); x.scale(dir * k, k); x.drawImage(f.img, f.x, f.y, f.w, f.h, -f.px, -f.py, f.w, f.h); x.restore(); return true; } // 헝겊 쥐 그림(있을 때만)
  hidden(w, t, on) { // 숨은 발판: 켜지면 단단한 먼지 선반, 꺼져 있어도 흐린 점선 윤곽
    const x = this.x;
    const ht = HD.tiles[this.name]?.t, H = (a, b) => w.hid.has(b * w.W + a);
    for (const [tx, ty] of w.hidList) { const X = tx * T, Y = ty * T; if (!on(X + 24, Y)) continue; const lit = w.tile(tx, ty) === 2, lit2 = lit && w.hid.get(ty * w.W + tx).some((k) => w.s.ents[k].t > 0 && w.s.ents[k].t < 1.2);
      if (ht?.hidden_solid_m) { const l = !H(tx - 1, ty), r = !H(tx + 1, ty), n = (lit ? 'hidden_solid_' : 'hidden_dim_') + (l && !r ? 'l' : r && !l ? 'r' : 'm'); x.globalAlpha = lit ? (lit2 && Math.sin(t * 30) < 0 ? 0.55 : 1) : 0.6; hd.tileProp(x, this.name, n, X + 24, Y + 30, T + 1); x.globalAlpha = 1; continue; } // 손그림 숨은 발판 (켜짐·흐린 윤곽)
      if (lit) { x.globalAlpha = lit2 && Math.sin(t * 30) < 0 ? 0.55 : 1; x.fillStyle = '#e8dcc0'; x.beginPath(); x.roundRect(X, Y, T + 0.5, 12, 5); x.fill(); x.fillStyle = '#ffe6a0'; x.fillRect(X + 2, Y + 1, T - 4, 3); x.fillStyle = 'rgba(120,90,60,.35)'; x.fillRect(X, Y + 9, T, 3); x.globalAlpha = 1; }
      else { x.strokeStyle = 'rgba(230,220,255,.42)'; x.lineWidth = 2; x.setLineDash([6, 5]); x.beginPath(); x.roundRect(X + 2, Y + 1, T - 4, 10, 4); x.stroke(); x.setLineDash([]); } }
  }
  darkMarks(w, t, on) { // 어둠 속에서도 가시·무너지는 바닥 윤곽은 보이게
    const x = this.x;
    for (const e of w.s.ents) { if (!on(e.x, e.y)) continue;
      if (e.k === 'spike') { x.strokeStyle = 'rgba(255,140,150,.75)'; x.lineWidth = 2; x.beginPath(); for (let i = 0; i < 4; i++) { const a = e.x - 18 + i * 12; x.moveTo(a - 5, e.y); x.lineTo(a, e.y - 12); x.lineTo(a + 5, e.y); } x.stroke(); }
      if (e.k === 'loose' && e.st < 2) { x.strokeStyle = 'rgba(255,210,150,.6)'; x.lineWidth = 2; x.setLineDash([4, 4]); x.strokeRect(e.x - 22, e.y + 2, 44, 16); x.setLineDash([]); } }
  }
  entFront(e, t, w) {
    const x = this.x;
    if (e.k === 'spike') { x.fillStyle = '#8a6478'; for (let i = 0; i < 4; i++) { x.beginPath(); x.ellipse(e.x - 18 + i * 12, e.y + 2, 4.6, 1.7, 0, 0, TAU); x.fill(); } }
    if (e.k === 'plate') { const d = e.on ? 4 : 0; x.fillStyle = '#c9869a'; x.fillRect(e.x - 24, e.y - 2, 48, 4); x.fillStyle = e.on ? '#ffd98a' : '#d9a84a'; x.beginPath(); x.roundRect(e.x - 21, e.y - 6 + d, 42, 6, 2); x.fill(); x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(e.x - 20, e.y - 6 + d, 40, 1.5); }
    if (e.k === 'loose' && e.st < 3) { const j = e.st === 1 ? Math.sin(t * 70) * 1.8 : 0, Y = e.y + e.fy, X = e.x - 24 + j; x.globalAlpha = e.st === 2 ? clamp(1.6 - e.t, 0, 1) : 1; x.fillStyle = this.th.base; x.fillRect(X + 1, Y + 2, 46, 17); x.fillStyle = this.th.light; x.fillRect(X + 1, Y, 46, 5); x.strokeStyle = '#8a5a5a'; x.lineWidth = 2.2; x.beginPath(); x.moveTo(X + 12, Y); x.lineTo(X + 17, Y + 8); x.lineTo(X + 13, Y + 18); x.moveTo(X + 34, Y); x.lineTo(X + 29, Y + 7); x.lineTo(X + 35, Y + 19); x.stroke(); x.globalAlpha = 1; }
    if (e.k === 'chomp') { const H = e.y2 - e.y, mid = e.y + H * 0.52, op = (1 - e.c) * (H * 0.5 - 8) * 0.92; const jaw = (Y, d) => { x.fillStyle = '#6fb7e0'; x.fillRect(e.x - 13, d > 0 ? e.y : Y, 26, d > 0 ? Y - e.y : e.y2 - Y); x.fillStyle = '#a9dcf7'; x.fillRect(e.x - 13, d > 0 ? e.y : Y, 5, d > 0 ? Y - e.y : e.y2 - Y); x.fillStyle = '#ffffff'; x.strokeStyle = '#7d93b5'; x.lineWidth = 1.2; for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(e.x - 13 + i * 8.7, Y); x.lineTo(e.x - 8.6 + i * 8.7, Y + d * 13); x.lineTo(e.x - 4.3 + i * 8.7, Y); x.fill(); x.stroke(); } x.fillStyle = '#ff5f74'; x.fillRect(e.x - 13, Y - (d > 0 ? 5 : -1), 26, 4); }; jaw(mid - op, 1); jaw(mid + op, -1); }
    if (e.k === 'pend') { const a = Math.atan2(e.px - e.x, e.py - e.y); x.save(); x.translate(e.x, e.y); x.rotate(-a); x.strokeStyle = '#e0a868'; x.lineWidth = 5; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, T * 3.3 - 14); x.stroke(); const Y = T * 3.3 - 6; x.strokeStyle = '#8f5f2e'; x.lineWidth = 2.6; x.beginPath(); for (let i = 0; i < 20; i++) { const q = i / 20 * TAU; x.moveTo(Math.cos(q) * 15, Y + Math.sin(q) * 15); x.lineTo(Math.cos(q) * 28, Y + Math.sin(q) * 28); } x.stroke(); x.fillStyle = '#b5803f'; x.beginPath(); x.arc(0, Y, 19, 0, TAU); x.fill(); x.fillStyle = '#d8a661'; x.beginPath(); x.arc(-4, Y - 5, 10, 0, TAU); x.fill(); x.fillStyle = '#ff6f7d'; x.beginPath(); x.arc(0, 0, 8, 0, TAU); x.fill(); x.restore(); }
    if (e.k === 'dart') { // 벽에 붙은 연필깎이: 쏘기 직전 몸을 떨며 손잡이가 빨리 돌고, 연필 끝이 삐죽 나온다
      const warm = clamp((e.t - 1.3) / 0.6, 0, 1), sh = warm > 0 ? Math.sin(this.t * 70) * warm * 1.3 : 0; x.save(); x.translate(e.x + e.dir * 24, e.y); x.scale(e.dir, 1); x.translate(0, sh * 0.6); x.lineJoin = 'round'; x.lineCap = 'round';
      if (warm > 0) { const L = 3 + warm * 11; x.fillStyle = '#ffe3bd'; x.beginPath(); x.moveTo(33, -3.4); x.lineTo(33 + L, 0); x.lineTo(33, 3.4); x.fill(); x.fillStyle = '#ff6f7d'; x.beginPath(); x.moveTo(33 + L * 0.6, -1.4); x.lineTo(33 + L, 0); x.lineTo(33 + L * 0.6, 1.4); x.fill(); }
      x.fillStyle = 'rgba(255,255,255,.9)'; x.beginPath(); x.roundRect(-2, -17, 29, 34, 9); x.moveTo(24, -11); x.lineTo(35, -6.5); x.lineTo(35, 6.5); x.lineTo(24, 11); x.fill();
      x.fillStyle = '#dfe4ef'; x.beginPath(); x.moveTo(22, -9); x.lineTo(33, -4.6); x.lineTo(33, 4.6); x.lineTo(22, 9); x.fill(); x.fillStyle = '#b8bfd0'; x.fillRect(22, -1, 11, 2); x.fillStyle = '#ffffff'; x.fillRect(23, -6.5, 8, 1.6);
      x.fillStyle = '#e57d95'; x.beginPath(); x.roundRect(0, -15, 25, 30, 8); x.fill(); x.fillStyle = '#ff9fb2'; x.beginPath(); x.roundRect(0, -15, 25, 26, 8); x.fill(); x.fillStyle = 'rgba(255,255,255,.6)'; x.beginPath(); x.roundRect(3, -12, 9, 3.5, 2); x.fill();
      const cr = this.t * (2 + warm * 18) + e.x; x.strokeStyle = '#b8bfd0'; x.lineWidth = 2.6; x.beginPath(); x.moveTo(12, -15); x.lineTo(12, -21); x.lineTo(12 + Math.cos(cr) * 8, -21 + Math.sin(cr) * 2.4); x.stroke(); x.fillStyle = '#ffd468'; x.beginPath(); x.arc(12 + Math.cos(cr) * 8, -21 + Math.sin(cr) * 2.4, 3, 0, TAU); x.fill();
      x.strokeStyle = '#5b3f4c'; x.lineWidth = 1.5; x.beginPath(); if (warm > 0.15) { for (const [a, d] of [[8, 1], [17, -1]]) { x.moveTo(a - 2 * d, -2.5); x.lineTo(a + 1.5 * d, 0); x.lineTo(a - 2 * d, 2.5); } } else { x.moveTo(6.2, 0.6); x.arc(8, 0.6, 1.8, Math.PI, 0); x.moveTo(15.2, 0.6); x.arc(17, 0.6, 1.8, Math.PI, 0); } x.stroke();
      x.fillStyle = 'rgba(255,90,120,.35)'; x.beginPath(); x.ellipse(5, 5, 2.6, 1.5, 0, 0, TAU); x.ellipse(20, 5, 2.6, 1.5, 0, 0, TAU); x.fill(); x.restore(); }
    if (e.k === 'cp' && this.name === 'hills' && HD.tiles.hills?.t.cushion) { const pulse = e.on ? 1 + Math.sin(t * 3) * 0.03 : 1; x.save(); x.translate(e.x, e.y); x.scale(pulse, 1); x.globalAlpha = e.on ? 1 : 0.78; hd.tileProp(x, 'hills', 'cushion', 0, 0, 64, 9); x.restore(); x.globalAlpha = 1; return; } // 손그림 방석
    if (e.k === 'cp') { const X = e.x, Y = e.y, pulse = e.on ? 1 + Math.sin(t * 3) * 0.03 : 1; x.save(); x.translate(X, Y); x.scale(pulse, 1); x.fillStyle = e.on ? '#f0648f' : '#9fb4dd'; x.beginPath(); x.roundRect(-32, -13, 64, 13, 7); x.fill(); x.fillStyle = e.on ? '#ff9dbd' : '#c5d5f2'; x.beginPath(); x.roundRect(-29, -17, 58, 11, 6); x.fill(); x.fillStyle = e.on ? '#fff6d0' : '#ffffff'; x.beginPath(); x.ellipse(0, -10, 5, 3, 0, 0, TAU); x.fill(); for (const a of [-7, -2.5, 2.5, 7]) { x.beginPath(); x.arc(a, -14 + Math.abs(a) * 0.12, 1.6, 0, TAU); x.fill(); } x.fillStyle = '#f2c14e'; for (const a of [-32, 32]) { x.beginPath(); x.arc(a, -4, 3, 0, TAU); x.fill(); } x.restore(); }
  }
  item(e, t) {
    const x = this.x; if (e.got) return; if (e.old) x.globalAlpha = 0.4; const b = Math.sin(t * 3 + e.x * 0.02) * 3;
    if (e.k === 'part' && e.id !== 'spring') { // 7장 망치, 8장 종: 납품 아이콘(icons78 또는 타일 시트) → 없으면 도형
      x.save(); x.translate(e.x, e.y + b); x.globalAlpha = 0.9; x.drawImage(glow('#fff3b0'), -44, -44, 88, 88); x.globalAlpha = 1; x.rotate(Math.sin(t * 2) * 0.2); const n = e.id + '_piece', f = frame('icons78/' + n) || frame('icons910/' + n);
      if (f) x.drawImage(f.img, f.x, f.y, f.w, f.h, -24, -24, 48, 48); else if (!hd.tileProp(x, this.name, n, 0, 24, 48)) partIcon(x, e.id, 1);
      x.restore(); if (Math.random() < 0.1) this.p({ x: e.x + (Math.random() - 0.5) * 34, y: e.y + (Math.random() - 0.5) * 34, vy: -14, life: 0.8, s: 3, c: '#fff3b0', k: 'star' }); return;
    }
    if (e.k === 'part' && HD.tiles[this.name]?.t.windup_key) { x.save(); x.translate(e.x, e.y + b); x.globalAlpha = 0.9; x.drawImage(glow('#fff3b0'), -44, -44, 88, 88); x.globalAlpha = 1; x.rotate(Math.sin(t * 2) * 0.2); hd.tileProp(x, this.name, 'windup_key', 0, 22, 46); x.restore(); return; }
    if (e.k === 'part') { x.save(); x.translate(e.x, e.y + b); x.globalAlpha = 0.9; x.drawImage(glow('#fff3b0'), -44, -44, 88, 88); x.globalAlpha = 1; x.rotate(Math.sin(t * 2) * 0.2); x.strokeStyle = '#d08a1a'; x.lineWidth = 4; x.lineCap = 'round'; x.beginPath(); for (let a = 0; a < 14; a += 0.25) x.lineTo(Math.cos(a) * a * 1.1, Math.sin(a) * a * 1.1); x.stroke(); x.strokeStyle = '#ffd24a'; x.lineWidth = 2; x.stroke(); x.fillStyle = '#ffd24a'; x.beginPath(); x.roundRect(-3, 12, 6, 14, 2); x.fill(); x.restore(); if (Math.random() < 0.1) this.p({ x: e.x + (Math.random() - 0.5) * 34, y: e.y + (Math.random() - 0.5) * 34, vy: -14, life: 0.8, s: 3, c: '#fff3b0', k: 'star' }); return; } // 알람 조각: 태엽 (임시 그림)
    if ((e.k === 'bell' || e.k === 'churu') && HD.ui) { const ch = e.k === 'churu', z = ch ? 36 : 28, sx = ch ? 1 : 0.55 + Math.abs(Math.cos(t * 2.6 + e.x * 0.01)) * 0.45; x.save(); x.translate(e.x, e.y + b - (ch ? 20 : 0)); x.globalAlpha = (e.old ? 0.25 : 0.85); x.drawImage(glow('#ffffff'), -z * 0.8, -z * 0.8, z * 1.6, z * 1.6); x.globalAlpha = e.old ? 0.45 : 1; if (ch) x.rotate(Math.sin(t * 1.6) * 0.08); x.scale(sx, 1); hd.icon(x, e.k, 0, 0, z); x.restore(); x.globalAlpha = 1; return; } // 손그림 방울·츄르
    if (e.k === 'bell') { const sx = Math.cos(t * 2.6 + e.x * 0.01); x.save(); x.translate(e.x, e.y + b); x.globalAlpha = 0.8; x.drawImage(glow('#ffffff'), -19, -19, 38, 38); x.globalAlpha = 1; x.scale(0.45 + Math.abs(sx) * 0.55, 1); x.fillStyle = '#b9791c'; x.beginPath(); x.arc(0, 0.8, 8.2, 0, TAU); x.fill(); x.fillStyle = '#f7cf54'; x.beginPath(); x.arc(0, 0, 7.4, 0, TAU); x.fill(); x.fillStyle = '#fff3b8'; x.beginPath(); x.arc(-2.4, -2.8, 2.2, 0, TAU); x.fill(); x.fillStyle = '#6b4410'; x.fillRect(-5, 0.4, 10, 1.4); x.beginPath(); x.arc(0, 3.4, 1.6, 0, TAU); x.fill(); x.fillStyle = '#d99a2a'; x.beginPath(); x.arc(0, -8, 2, 0, TAU); x.fill(); x.restore(); }
    const stick = (c1, c2, c3, s) => { x.save(); x.translate(e.x, e.y - (e.k === 'churu' ? 20 : 0) + b); x.globalAlpha = e.old ? 0.25 : 0.9; x.drawImage(glow('#ffffff'), -40, -40, 80, 80); x.globalAlpha = e.old ? 0.45 : 1; x.rotate(0.35 + Math.sin(t * 1.6) * 0.08); x.scale(s, s); x.fillStyle = c2; x.beginPath(); x.roundRect(-5, -16, 10, 30, 2); x.fill(); x.fillStyle = c1; x.beginPath(); x.roundRect(-5, -16, 7, 30, 2); x.fill(); x.fillStyle = '#fff8e8'; x.fillRect(-5, -6, 10, 11); x.fillStyle = c3; x.beginPath(); x.ellipse(0, -0.2, 3.4, 2, 0, 0, TAU); x.moveTo(3, -0.2); x.lineTo(5, -2.2); x.lineTo(5, 1.8); x.fill(); x.fillStyle = c2; x.beginPath(); x.moveTo(-5, -16); x.lineTo(-2, -20); x.lineTo(2, -20); x.lineTo(5, -16); x.fill(); x.restore(); };
    if (e.k === 'churu') stick('#ff8fb4', '#d64b7c', '#e0413a', 0.95); if (e.k === 'gold') { stick('#ffd24a', '#d08a1a', '#b9791c', 1.2); if (Math.random() < 0.08) this.p({ x: e.x + (Math.random() - 0.5) * 34, y: e.y + (Math.random() - 0.5) * 34, vy: -14, life: 0.7, s: 3, c: '#fff3b8', k: 'star' }); } if (e.k === 'heart') stick('#ff5a7a', '#a31f48', '#ff5a7a', 1.45); x.globalAlpha = 1;
  }
  enemy(e, t, i) {
    const x = this.x;
    if (e.k === 'tin') return v3.tin(x, e, t, this.w); if (e.k === 'owl') return v3.owl(x, e, t, this.w); /* 9장 태엽병정, 10장 뜬눈백작 */
    let A = 1; if (e.st === 'dead') A = e.k === 'boss' ? clamp(1 - e.t * 1.2, 0, 1) : clamp(1.1 - e.t, 0, 1) * 1.5; if (e.st === 'tele') A = e.t < 0.4 ? 1 - e.t / 0.4 : (e.t - 0.4) / 0.35; A = clamp(A, 0, 1); const big = e.k === 'brute' ? 130 : e.k === 'boss' ? 115 : e.k === 'bun' ? 48 : e.k === 'bunny' ? 64 : 84, tint = e.st === 'hurt' && e.t < 0.1 ? '#ffffff' : e.st === 'stun' || e.st === 'open' ? '#ffe28a' : ['wind', 'swind', 'cwind', 'puffw'].includes(e.st) ? '#ff5a4a' : this.th.rim;
    const air = e.k === 'crow' && !['stun', 'stuck', 'dead'].includes(e.st);
    if (e.k !== 'bat' && e.st !== 'dead' && !air) { x.fillStyle = `rgba(90,60,110,${0.2 * A})`; x.beginPath(); x.ellipse(e.x, e.y + 1, big * 0.2, 4, 0, 0, TAU); x.fill(); }
    if (e.k === 'crow' && (e.st === 'wind' || (e.st === 'dive' && e.t < 0.3))) diveMark(x, e.tx, e.ty, e.st === 'wind' ? clamp(e.t / 0.55, 0, 1) : 1, t); // 급강하 낙하 지점 (색 + 모양)
    const hs = hd.enemySprite(e, t); // 손그림 적 시트가 있으면 그것 (경고·기절·피격 때만 색 테두리)
    const ey = e.k === 'crow' && hs ? e.y + (air ? -13 : -hs.f.h * 0.42 * hs.k) : e.y; // 집게까마귀 그림 기준점은 몸 가운데(땅에서는 발)
    if (hs) { if (tint === this.th.rim) { x.save(); x.translate(e.x, ey); x.scale(e.dir || 1, 1); x.globalAlpha = A; if (e.k === 'crow' && e.st === 'stuck') x.rotate(0.8); hd.drawEnemySprite(x, e, hs, t); x.restore(); x.globalAlpha = 1; } else this.rimmed(i, e.x, ey, e.dir || 1, hs.hw, hs.up, hs.dn, (c) => hd.drawEnemySprite(c, e, hs, t), tint, A); }
    else if (e.k === 'crab' || e.k === 'crow') this.rimmed(i, e.x, e.y, e.dir || 1, 56, 70, 16, (c) => (e.k === 'crab' ? drawCrab : drawCrow)(c, e, t), tint, A);
    else this.rimmed(i, e.x, e.y, e.dir || 1, big, e.k === 'brute' ? 130 : e.k === 'boss' ? 130 : 88, 44, (c) => drawEnemy(c, e, t), tint, A);
    if (e.k === 'crab' && e.st !== 'dead') this.crabFx(e, t, !!hs); if (e.k === 'crow' && e.st === 'wind') { for (const d of [0, 1]) { x.globalAlpha = 0.6 + Math.sin(t * 40) * 0.4; x.drawImage(glow('#fff36a'), e.x + (e.dir || 1) * (8 + d * 6) - 12, e.y - 34, 24, 24); } x.globalAlpha = 1; } // 눈 번뜩
    if (e.k === 'boss' && e.st === 'dead') this.ragMouse(e, t);
    if (e.st === 'stun' || (e.k === 'crow' && e.st === 'stuck')) for (let q = 0; q < 3; q++) { const a = t * 5 + q * 2.1; this.star(e.x + Math.cos(a) * 18, e.y - (e.k === 'brute' ? 96 : e.k === 'boss' ? 84 : 62) + Math.sin(a) * 5, 5, '#ffd24a'); }
    if (e.k === 'brute' && e.st !== 'patrol' && e.st !== 'dead') { x.fillStyle = 'rgba(10,5,20,.7)'; x.fillRect(e.x - 32, e.y - 116, 64, 7); x.fillStyle = '#ff5a4a'; x.fillRect(e.x - 31, e.y - 115, 62 * e.hp / 12, 5); }
  }
  // 7장 김 기둥: 분출구(쇠살대)는 늘, 솟기 0.5초 전엔 주황 빛 + 보글보글 거품(색·모양), 솟는 동안 하얀 김 (납품 steam 시트 → 없으면 도형)
  steamFx(w, t, on) {
    const x = this.x;
    for (const v of w.steam) {
      if (!on(v.x, v.y - v.h * T / 2, v.h * T)) continue; const st = w.steamState(v), top = w.steamTop(v), H = v.y - top;
      x.fillStyle = '#5d6a8c'; x.beginPath(); x.roundRect(v.x - 22, v.y - 8, 44, 8, 3); x.fill(); x.fillStyle = st.warn ? '#ffb46a' : '#2f3856'; for (let i = -1; i <= 1; i++) x.fillRect(v.x + i * 12 - 3, v.y - 6, 6, 3);
      if (st.warn) { const sm = anim('steam/simmer')?.frames[0]; if (sm) { x.globalAlpha = 0.9; x.drawImage(sm.img, sm.x, sm.y, sm.w, sm.h, v.x - 50, v.y - 100 * sm.h / sm.w, 100, 100 * sm.h / sm.w); x.globalAlpha = 1; } const k = clamp(1 - (STEAM.P - st.u) / STEAM.WARN, 0, 1); x.globalAlpha = 0.45 + k * 0.45; x.drawImage(glow('#ffb46a'), v.x - 44, v.y - 56, 88, 66); x.globalAlpha = 1; x.strokeStyle = 'rgba(255,236,214,.95)'; x.lineWidth = 2.2; for (let i = 0; i < 5; i++) { const q = (t * 2.6 + i * 0.37) % 1; x.beginPath(); x.arc(v.x - 14 + i * 7, v.y - 9 - q * 30, 3 + q * 3.5, 0, TAU); x.stroke(); } }
      if (!st.on) continue;
      const dur = w.opt.easy ? STEAM.ON_EZ : STEAM.ON, grow = Math.min(1, st.u / 0.16), fade = clamp((dur - st.u) / 0.22, 0, 1), hh = H * grow + 26;
      const a = anim('steam/active'); // 솟는 동안 높이는 잘라서(clip) 키운다
      x.save(); x.beginPath(); x.rect(v.x - 60, v.y - hh - 30, 120, hh + 30); x.clip(); x.globalAlpha = 0.85 * fade;
      if (a) { const f = a.frames[Math.floor(t * a.fps) % a.frames.length], fw = 120, fh = f.h * fw / f.w; for (let y = v.y; y > v.y - hh - fh * 0.2; y -= fh * 0.8) x.drawImage(f.img, f.x, f.y, f.w, f.h, v.x - fw / 2, y - fh, fw, fh); }
      else { const g = x.createLinearGradient(v.x - STEAM.HW, 0, v.x + STEAM.HW, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(v.x - STEAM.HW, v.y - hh, STEAM.HW * 2, hh); x.fillStyle = 'rgba(255,255,255,.7)'; for (let i = 0; i < 9; i++) { const q = ((t * STEAM.V + i * 53) % hh); x.beginPath(); x.arc(v.x + Math.sin(t * 3 + i) * 10, v.y - q, 11 + (i % 3) * 4, 0, TAU); x.fill(); } }
      x.restore(); x.globalAlpha = 1;
    }
  }
  // 8장 바람: 빨랫줄(=)과 지붕 위 빨래가 바람 쪽으로 기울고, 전환 직전엔 다음 방향으로 크게 펄럭인다. 바람 구역 안에서는 화면 흐름선(평소 하양 줄, 예고 땐 노란 화살표)
  windFx(w, t, x0, y0, vw, vh, setW) {
    const x = this.x, s = w.s, d = w.windDir(s.t), warn = w.windWarn(s.t), wl = w.windLeft(s.t), wt = w.opt.easy ? 1.2 : 0.7, k = warn ? clamp(1 - wl / wt, 0, 1) : 0;
    const ang = warn ? lerp(-d * 0.55, d * 0.55, smooth(k)) + Math.sin(t * 26) * 0.32 : -d * 0.55 + Math.sin(t * 7) * 0.08, COL = ['#ffffff', '#ff9fb2', '#9fd6ff', '#ffe28a'];
    const tx0 = Math.max(0, Math.floor(x0 / T) - 1), tx1 = Math.min(w.W - 1, Math.ceil((x0 + vw) / T) + 1), ty0 = Math.max(1, Math.floor(y0 / T) - 1), ty1 = Math.min(w.H - 1, Math.ceil((y0 + vh) / T) + 1);
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const v = w.g[ty * w.W + tx], X = tx * T + 24; if (!w.windIn(X)) continue;
      if (v === 2 && tx % 2 === 0) cloth(x, X, ty * T + 6, 26, 18, ang + Math.sin(t * 5 + tx) * 0.05, COL[(tx >> 1) % 4]);
      else if (v === 1 && w.g[(ty - 1) * w.W + tx] === 0 && hash2(tx, ty) > 0.82) { x.strokeStyle = '#8a6a5a'; x.lineWidth = 3; x.beginPath(); x.moveTo(X, ty * T); x.lineTo(X, ty * T - 46); x.stroke(); cloth(x, X, ty * T - 44, 22, 26, clamp(ang * 2.6, -1.5, 1.5), COL[tx % 4]); } // 지붕 위 깃대 빨래: 바람 쪽으로 눕는다
    }
    if (!w.windIn(s.p.x)) return;
    x.save(); x.setTransform(this.S, 0, 0, this.S, 0, 0); const W = this.VW;
    for (let i = 0; i < 12; i++) { const y = 40 + hash2(i, 5) * (VH - 80), L = 60 + hash2(i, 9) * 70, sp = 380 + hash2(i, 2) * 180, span = W + 260, X = ((((hash2(i, 3) * span + t * sp * d) % span) + span) % span) - 130;
      if (warn) { const nd = -d; x.globalAlpha = 0.35 + 0.35 * (Math.sin(t * 20 + i) > 0 ? 1 : 0.4); x.strokeStyle = '#ffe28a'; x.fillStyle = '#ffe28a'; x.lineWidth = 3; x.beginPath(); x.moveTo(X - nd * 18, y); x.lineTo(X + nd * 18, y); x.stroke(); x.beginPath(); x.moveTo(X + nd * 26, y); x.lineTo(X + nd * 14, y - 7); x.lineTo(X + nd * 14, y + 7); x.fill(); }
      else { x.globalAlpha = 0.22; x.strokeStyle = '#ffffff'; x.lineWidth = 2; x.beginPath(); x.moveTo(X, y); x.lineTo(X - d * L, y + Math.sin(t * 3 + i) * 3); x.stroke(); } }
    x.restore(); x.globalAlpha = 1; setW();
  }
  // 8장 6구역: 먼 하늘에서 백작의 두 눈이 꾸꾸를 따라본다 (표시 전용)
  eyes(w, t) {
    const z = w.level.meta.eyes; if (!z) return; const p = w.s.p, a = clamp(Math.min(p.x - z[0] + 200, z[1] + 200 - p.x) / 400, 0, 1); if (a <= 0) return;
    const x = this.x, cx = this.VW * 0.7, cy = 92, bl = (t % 5.3) < 0.14 ? 0.12 : 1, lx = clamp((this.VW / 2 - cx) / 300, -1, 1), ly = 0.7; x.save(); x.setTransform(this.S, 0, 0, this.S, 0, 0); x.globalAlpha = a * 0.85;
    for (const dd of [-1, 1]) { const X = cx + dd * 46; x.drawImage(glow('#ffe36a'), X - 60, cy - 60, 120, 120); x.fillStyle = '#fff4b0'; x.beginPath(); x.ellipse(X, cy, 26, 26 * bl, 0, 0, TAU); x.fill(); if (bl > 0.5) { x.fillStyle = '#1b1530'; x.beginPath(); x.ellipse(X + lx * 9, cy + ly * 9, 9, 11, 0, 0, TAU); x.fill(); } }
    x.restore(); x.globalAlpha = 1;
  }
  // 주전자 소라게 위 표시: 뚜껑 열림(노랑 빛 + 남은 시간 고리), 양옆 김 예고(주황 화살표 두 개)
  crabFx(e, t, hdOn) {
    const x = this.x;
    if (e.st === 'open') { const k = 1 - clamp(e.t / (this.w?.opt.easy ? CRAB.OPEN_EZ : CRAB.OPEN), 0, 1); x.globalAlpha = 0.7; x.drawImage(glow('#ffe28a'), e.x - 30, e.y - 76, 60, 60); x.globalAlpha = 1; x.strokeStyle = '#ffd24a'; x.lineWidth = 3; x.beginPath(); x.arc(e.x, e.y - 46, 16, -Math.PI / 2, -Math.PI / 2 + TAU * k); x.stroke(); if (hdOn) { x.save(); x.translate(e.x, e.y - 54 - Math.sin(t * 10) * 2); x.rotate(-0.5); x.fillStyle = '#d8e2ff'; x.beginPath(); x.ellipse(0, 0, 13, 6, 0, Math.PI, 0); x.fill(); x.fillStyle = '#ffcf6a'; x.beginPath(); x.arc(0, -7, 3.5, 0, TAU); x.fill(); x.restore(); } }
    if (e.st === 'puffw') for (const d of [-1, 1]) { const X = e.x + d * (30 + Math.sin(t * 30) * 2); x.fillStyle = '#ff8a5a'; x.beginPath(); x.moveTo(X + d * 18, e.y - 18); x.lineTo(X, e.y - 28); x.lineTo(X, e.y - 8); x.fill(); }
    if (e.st === 'steam') { const d = e.dir || 1, u = clamp(e.t / 0.12, 0, 1); x.globalAlpha = 0.55 * (1 - clamp((e.t - 0.38) / 0.12, 0, 1)); const g = x.createLinearGradient(e.x, 0, e.x + d * CRAB.JET, 0); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(e.x + d * 18, e.y - 22); x.lineTo(e.x + d * CRAB.JET * u, e.y - 40); x.lineTo(e.x + d * CRAB.JET * u, e.y - 2); x.closePath(); x.fill(); x.globalAlpha = 1; }
  }
  shadowAt(w) { const z = w.level.meta.shadow.find(([a, b]) => w.s.p.x > a && w.s.p.x < b); if (!z || w.hist.length < 48) return null; const q = JSON.parse(w.hist[w.hist.length - 45]); return q.p.x > z[0] && !q.p.dead ? { p: q.p } : null; }
  shadowCat(w, t) { const q = w.shadow; if (!q) return; this.shRig.update(q, DT); this.rimmed(1, q.x, q.y, q.dir, 86, 92, 46, (c) => this.shRig.draw(c, { shadow: 1 }), '#ff5ab0', 0.88); if (Math.random() < 0.6) this.p({ x: q.x + (Math.random() - 0.5) * 40, y: q.y - Math.random() * 40, vy: -26, life: 0.7, s: 6, c: '#3a1f6a', k: 'puff' }); }
  ghostCat(X, Y, t, a) { const x = this.x; x.save(); x.translate(X + Math.sin(t * 3) * 6, Y); x.globalAlpha = a; x.fillStyle = '#eaf4ff'; x.beginPath(); x.arc(0, 0, 12, Math.PI, 0); x.lineTo(12, 15); for (let i = 0; i < 3; i++) x.quadraticCurveTo(10 - i * 8, 21, 4 - i * 8, 15); x.closePath(); x.moveTo(-11, -4); x.lineTo(-11, -18); x.lineTo(-2, -10); x.moveTo(11, -4); x.lineTo(11, -18); x.lineTo(2, -10); x.fill(); x.fillStyle = '#42506e'; x.beginPath(); x.arc(-4, 0, 1.7, 0, TAU); x.arc(4, 0, 1.7, 0, TAU); x.fill(); x.strokeStyle = '#ffe28a'; x.lineWidth = 2; x.beginPath(); x.ellipse(0, -22, 9, 2.6, 0, 0, TAU); x.stroke(); x.restore(); }
  proj(q, t) {
    if (v3.proj(this.x, q, t, this.w)) return; // 깃털·시곗바늘
    const x = this.x;
    if (q.k === 'dart') { const C = ['#ff6f7d', '#4fa8e8', '#ffb83f', '#4fbf86'][Math.abs(Math.round(q.y / 48)) % 4]; x.save(); if (q.sx !== undefined && !q.own) { x.beginPath(); q.vx > 0 ? x.rect(q.sx, q.y - 40, 4000, 80) : x.rect(q.sx - 4000, q.y - 40, 4000, 80); x.clip(); } x.translate(q.x, q.y); x.rotate(Math.atan2(q.vy, q.vx)); x.lineCap = 'round';
      x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = 2; for (const [a, b] of [[-3.5, 18], [3.5, 12]]) { x.beginPath(); x.moveTo(-26, a); x.lineTo(-26 - b, a); x.stroke(); }
      x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 11; x.beginPath(); x.moveTo(-22, 0); x.lineTo(14, 0); x.stroke();
      x.fillStyle = '#ffa3b5'; x.beginPath(); x.roundRect(-25, -3.8, 6, 7.6, [3, 0, 0, 3]); x.fill(); x.fillStyle = '#d5dbe8'; x.fillRect(-19.5, -3.8, 4, 7.6);
      x.fillStyle = C; x.fillRect(-16, -3.8, 22, 7.6); x.fillStyle = 'rgba(255,255,255,.45)'; x.fillRect(-16, -2.4, 22, 2); x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(-16, 1.8, 22, 2);
      x.fillStyle = '#ffe3bd'; x.beginPath(); x.moveTo(6, -3.8); x.lineTo(17, 0); x.lineTo(6, 3.8); x.fill(); x.fillStyle = C; x.beginPath(); x.moveTo(13, -1.4); x.lineTo(17.5, 0); x.lineTo(13, 1.4); x.fill(); x.restore(); }
    if (q.k === 'venom' || q.k === 'orb') { const c = q.k === 'orb' ? (q.own ? '#9fe8ff' : '#ff6ac0') : '#a6e05a', r = q.k === 'orb' ? 30 : 18; x.drawImage(glow(c), q.x - r * 1.2, q.y - r * 1.2, r * 2.4, r * 2.4); x.fillStyle = c; x.beginPath(); x.arc(q.x, q.y, r * 0.42, 0, TAU); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.arc(q.x, q.y, r * 0.24 + Math.sin(t * 20), 0, TAU); x.fill(); if (Math.random() < 0.6) this.p({ x: q.x, y: q.y, vx: -q.vx * 0.1, vy: -q.vy * 0.1, life: 0.35, s: r * 0.16, c }); }
    if (q.k === 'wave') { const g = Math.sin(q.t * 30) * 4; x.fillStyle = 'rgba(255,200,110,.9)'; x.beginPath(); x.moveTo(q.x - 24, q.y); x.quadraticCurveTo(q.x, q.y - 48 - g, q.x + Math.sign(q.vx) * 22, q.y - 24); x.quadraticCurveTo(q.x + Math.sign(q.vx) * 8, q.y - 16, q.x + 24, q.y); x.fill(); x.fillStyle = '#fff3c8'; x.beginPath(); x.moveTo(q.x - 14, q.y); x.quadraticCurveTo(q.x, q.y - 26 - g, q.x + 14, q.y); x.fill(); if (Math.random() < 0.6) this.p({ x: q.x, y: q.y, vy: -90, vx: (Math.random() - 0.5) * 80, g: 300, life: 0.4, s: 3, c: '#e9b45a' }); }
    if (q.k === 'pillar') { if (q.t < 0) return; if (q.t < 0.75) { const a = q.t / 0.75; x.fillStyle = `rgba(255,120,80,${0.15 + a * 0.3})`; x.fillRect(q.x - 26, q.y - 190, 52, 190); x.fillStyle = '#ffb070'; x.fillRect(q.x - 26 * a, q.y - 3, 52 * a, 3); } else { const u = q.t - 0.75, h = 200 * Math.min(1, u / 0.08) * clamp((0.6 - u) / 0.25, 0, 1), g = x.createLinearGradient(q.x - 28, 0, q.x + 28, 0); g.addColorStop(0, '#b9701c'); g.addColorStop(0.45, '#ffe6a0'); g.addColorStop(1, '#c8842a'); x.fillStyle = g; x.beginPath(); x.moveTo(q.x - 27, q.y); x.lineTo(q.x - 22, q.y - h * 0.7); x.quadraticCurveTo(q.x, q.y - h * 1.1, q.x + 22, q.y - h * 0.7); x.lineTo(q.x + 27, q.y); x.fill(); } }
  }
  star(X, Y, r, c) { const x = this.x; x.fillStyle = c; x.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, q = i % 2 ? r * 0.36 : r; x.lineTo(X + Math.cos(a) * q, Y + Math.sin(a) * q); } x.fill(); }
  particles() {
    const x = this.x;
    for (const q of this.parts) {
      const u = q.t / q.life, f = 1 - u; x.globalAlpha = clamp(f * 1.4, 0, 1); x.fillStyle = q.c;
      switch (q.k) {
        case 'dot': x.beginPath(); x.arc(q.x, q.y, q.s * f, 0, TAU); x.fill(); break;
        case 'mote': x.globalAlpha = Math.sin(u * Math.PI) * 0.7; x.beginPath(); x.arc(q.x, q.y, q.s, 0, TAU); x.fill(); break;
        case 'twink': x.globalAlpha = Math.sin(u * Math.PI); this.star(q.x, q.y, q.s * (0.7 + Math.sin(q.t * 6) * 0.3), q.c); break;
        case 'petal': x.globalAlpha = Math.sin(u * Math.PI) * 0.8; x.beginPath(); x.ellipse(q.x + Math.sin(q.t * 2 + q.s) * 12, q.y, q.s, q.s * Math.abs(Math.sin(q.t * 3)) + 0.5, q.t * 2, 0, TAU); x.fill(); break;
        case 'puff': x.globalAlpha = f * 0.5; x.beginPath(); x.arc(q.x, q.y, q.s * (0.6 + u), 0, TAU); x.fill(); break;
        case 'star': this.star(q.x, q.y, q.s * f + 0.5, q.c); break;
        case 'box': x.save(); x.translate(q.x, q.y); x.rotate(q.t * 9); x.fillRect(-q.s / 2, -q.s / 2, q.s, q.s); x.restore(); break;
        case 'line': x.strokeStyle = q.c; x.lineWidth = q.s * f; x.beginPath(); x.moveTo(q.x, q.y); x.lineTo(q.x - q.vx * 0.05, q.y - q.vy * 0.05); x.stroke(); break;
        case 'heart': { const s = q.s * (0.6 + f * 0.5); x.beginPath(); x.moveTo(q.x, q.y + s); x.bezierCurveTo(q.x - s * 1.6, q.y - s * 0.2, q.x - s * 0.7, q.y - s * 1.2, q.x, q.y - s * 0.3); x.bezierCurveTo(q.x + s * 0.7, q.y - s * 1.2, q.x + s * 1.6, q.y - s * 0.2, q.x, q.y + s); x.fill(); break; }
        case 'ring': x.strokeStyle = q.c; x.lineWidth = 5 * f; x.beginPath(); x.arc(q.x, q.y, q.s * Math.sqrt(u), 0, TAU); x.stroke(); break;
        case 'pow': { x.beginPath(); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + q.x, r = (i % 2 ? 0.4 : 1) * q.s * (0.5 + u * 0.6); x.lineTo(q.x + Math.cos(a) * r, q.y + Math.sin(a) * r); } x.fill(); break; }
        case 'glint': { const r = q.s * Math.sin(u * Math.PI); x.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + u, l = i % 2 ? r * 0.14 : r; x.lineTo(q.x + Math.cos(a) * l, q.y + Math.sin(a) * l); } x.fill(); break; }
        case 'claw': { x.save(); x.translate(q.x, q.y); x.scale(q.d, q.s === 2 ? -1 : 1); x.strokeStyle = '#fff'; x.lineCap = 'round'; const R = q.s === 4 ? 44 : 34, a0 = q.s === 4 ? -2.6 + u * 4 : -1.5 + u * 1.4; for (let i = 0; i < 3; i++) { x.lineWidth = (q.s === 3 ? 4.6 : 3.2) * f * (i === 1 ? 1.2 : 0.8); x.beginPath(); x.arc(-14, 0, R - 11 + i * 9, a0, a0 + 1.5 + u * 0.6); x.stroke(); } x.restore(); break; }
      }
    }
    x.globalAlpha = 1;
  }
  fore(x0, y0, vw, vh) { // 초점 밖 전경 실루엣
    if (this.lowfx) return; const x = this.x, f = 1.35, span = 620, off = x0 * (f - 1); x.fillStyle = this.th.far[2]; x.globalAlpha = 0.42;
    for (let i = Math.floor((x0 + off) / span) - 1; i < (x0 + off + vw) / span + 1; i++) { const n = hash2(i, 77), X = i * span + n * 200 - off, B = y0 + vh + 8; if (n < 0.45) continue; for (const [a, b, r] of [[-60, 8, 44], [-14, -6, 56], [44, 6, 46]]) { x.beginPath(); x.arc(X + a, B + b, r, 0, TAU); x.fill(); } } x.globalAlpha = 1;
  }

  // ───────── 타이틀 / 이야기 장면 ─────────
  title(dt, t) {
    this.setTheme('hills'); this.t += dt; const x = this.x; x.setTransform(this.S, 0, 0, this.S, 0, 0); const hero = hd.titleHero(x, this.VW, VH, t); if (!hero) this.backdrop(t * 26, 480); const W = this.VW, S = this.S; x.setTransform(S, 0, 0, S, 0, 0); const cx = W > 760 ? W * 0.7 : W * 0.5, cy = VH * (W > 760 ? 0.87 : 0.94); // 손그림 타이틀 배경이 있으면 그것(언덕·구름 섬 없이)
    if (hero) { x.fillStyle = 'rgba(60,70,40,.22)'; x.beginPath(); x.ellipse(cx + 14, cy + 4, 96, 13, 0, 0, TAU); x.fill(); } else { cloud(x, cx - 170, cy + 46, 1.5); cloud(x, cx + 180, cy + 50, 1.5); x.fillStyle = '#8fcfc8'; x.beginPath(); x.ellipse(cx, cy + 34, 232, 46, 0, 0, TAU); x.fill(); x.fillStyle = '#bfe5dd'; x.beginPath(); x.ellipse(cx, cy + 20, 232, 44, 0, 0, TAU); x.fill(); x.save(); x.clip(); for (let i = 0; i < 46; i++) { const a = cx - 225 + hash2(i, 1) * 450, b = cy - 18 + hash2(i, 2) * 78, c = ['#ff9fb2', '#8fb8dd', '#6fb59f'][i % 3]; x.fillStyle = c; if (i % 3 < 2) { for (let q = 0; q < 5; q++) { x.beginPath(); x.arc(a + Math.cos(q * 1.257) * 4.4, b + Math.sin(q * 1.257) * 3.2, 2.9, 0, TAU); x.fill(); } x.fillStyle = '#ffe28a'; x.beginPath(); x.arc(a, b, 2, 0, TAU); x.fill(); } else { x.beginPath(); x.ellipse(a, b, 8, 2.8, -0.6, 0, TAU); x.fill(); } } x.restore(); x.strokeStyle = '#fffaf0'; x.lineWidth = 11; x.beginPath(); x.ellipse(cx, cy + 20, 232, 44, 0, 0, TAU); x.stroke(); x.fillStyle = 'rgba(80,110,120,.18)'; x.beginPath(); x.ellipse(cx + 8, cy - 2, 92, 11, 0, 0, TAU); x.fill(); }
    this.titleRig.update({ st: 'n', g: 1, vx: 0, vy: 0, pose: 'sit', dist: 0 }, dt); const s = W > 760 ? 3.7 : 2.4, z = this.cam.z; const pose = { pose: 'sit', g: 1 }, tc = HD.catTitle ? this.titleSit : this.titleCs; tc.update(pose, dt); if (!((HD.catTitle ? ((this.titleSit.fit = this.outfit), true) : this.hdCat()) && tc.draw(x, pose, cx + 14, cy + 2, HD.catTitle ? 1 : W > 760 ? -1 : 1, 1, s * (HD.catTitle ? 0.5 : 0.62)))) { this.cam.z = s; x.save(); x.translate(cx + 14, cy - 3); x.scale(s, s); this.rimmed(0, 0, 0, W > 760 ? -1 : 1, 70, 78, 12, (c) => this.titleRig.draw(c, { outfit: this.outfit }), '#ffffff'); x.restore(); this.cam.z = z; }
    if (Math.random() < dt * 8) this.p({ x: Math.random() * W, y: VH * 0.5 + Math.random() * VH * 0.5, vx: -8, vy: -14, life: 5, s: 1.8, c: '#ffffff', k: 'petal' }); this.tick(dt); x.setTransform(S, 0, 0, S, 0, 0); this.particles(); this.post();
  }
  tick(dt) { for (const q of this.parts) { q.t += dt; q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; } this.parts = this.parts.filter((q) => q.t < q.life); }
  // 1~4장 복선 (v2 1차, docs/STORY.md): 배경 장식만 — 충돌·소리·힌트 없음, 지도 글자(MAPV)와 무관. 적·발판으로 안 보이게 흐리게(FS_A)
  foreshadow(w, t, setW, on) {
    const f = FORESHADOW[w.level.id]; if (!f) return; const x = this.x, p = w.s.p;
    if (f.k === 'fly') { // 1장: 먼 하늘을 가로지르는 작은 부엉이 그림자, 한 번만 (화면 좌표, 지형 뒤)
      const tx = p.x / T; if (!this.owlFly && tx > f.x0 && tx < f.x1) this.owlFly = { t0: t }; const o = this.owlFly; if (!o) return; const u = (t - o.t0) / f.dur; if (u > 1) { o.done = 1; return; }
      x.save(); x.setTransform(this.S, 0, 0, this.S, 0, 0); x.globalAlpha = FS_A * Math.min(1, u * 8, (1 - u) * 8); owlFlying(x, lerp(this.VW + 40, -40, u), 78 + Math.sin(u * 7) * 10, 15, Math.sin(t * 7)); x.restore(); setW(); this.fsSeen.fly = 1; return;
    }
    const X = f.x * T, Y = f.y * T; if (!on(X, Y, 200)) return; x.save(); x.globalAlpha = FS_A;
    if (f.k === 'clock') clockAt5(x, X, Y, 26, '#c79a62', '#f2e2c0');
    else if (f.k === 'owl') { x.globalAlpha = FS_A * 0.55; x.fillStyle = '#fff6d8'; x.beginPath(); x.moveTo(X - 70, Y - 110); x.lineTo(X + 40, Y - 110); x.lineTo(X + 95, Y + 80); x.lineTo(X - 15, Y + 80); x.closePath(); x.fill(); x.globalAlpha = FS_A; owlShadow(x, X + 22, Y, 150, '#3b2d4a'); } // 창빛 위에 비친 커다란 그림자, 움직이지 않음
    else if (f.k === 'mirror') { // 4장: 거울 속 멈춘 시계(5시)와 그 위 부엉이 윤곽 — 거울이라도 뒤집지 않는다
      x.lineWidth = 6; x.strokeStyle = '#e98bb8'; const g = x.createLinearGradient(X - 40, Y - 80, X + 40, Y + 70); g.addColorStop(0, '#e9f4ff'); g.addColorStop(1, '#b9cfee'); x.fillStyle = g;
      x.beginPath(); x.ellipse(X, Y, 48, 78, 0, 0, TAU); x.fill(); x.stroke(); x.save(); x.clip(); clockAt5(x, X, Y + 30, 20, '#b88a5a', '#f6ecd6'); x.globalAlpha = FS_A * 0.8; owlShadow(x, X, Y - 40, 60, '#4a3f63'); x.restore();
    }
    x.restore(); this.fsSeen[f.k] = 1;
  }
  scene(id, dt, st) { // st: 장면 시작 후 시간
    refresh();
    this.t += dt; const x = this.x, S = this.S, W = this.VW, cx = W / 2, t = this.t; this.setTheme(id === 'grab' ? 'castle' : id === 'mirror' ? 'candy' : 'hills'); const E = (a, b, c, d, f, r = 0) => { x.fillStyle = f; x.beginPath(); x.ellipse(a, b, c, d, r, 0, TAU); x.fill(); }; const cat = (X, Y, s, pose, dir, o = {}) => { const z = this.cam.z; this.cam.z = s; x.save(); x.translate(X, Y); x.scale(s, s); this.rimmed(o.i || 0, 0, 0, dir, 90, 96, 46, (c) => (o.rig || this.titleRig).draw(c, { outfit: this.outfit, shadow: o.shadow }), o.rim || '#ffffff', o.a === undefined ? 1 : o.a); x.restore(); this.cam.z = z; };
    { x.setTransform(S, 0, 0, S, 0, 0); const r = hd.cutscene(x, id, W, VH, st, t); if (r) { hd.cutFx(this, id, r, dt, t); this.tick(dt); x.setTransform(S, 0, 0, S, 0, 0); this.particles(); this.post(); return; } } // 손그림 컷신이 준비됐으면 그것을
    const man = (up) => { x.fillStyle = '#7fb2c9'; x.beginPath(); x.roundRect(-21, 4, 42, 48, 14); x.fill(); x.strokeStyle = '#7fb2c9'; x.lineWidth = 11; x.lineCap = 'round'; x.beginPath(); x.moveTo(-17, 14); x.lineTo(-38, up ? -10 + Math.sin(t * 9) * 6 : 22); x.moveTo(17, 14); x.lineTo(38, up ? -10 - Math.sin(t * 9) * 6 : 22); x.stroke(); E(0, -14, 20, 20, '#f0c8a8'); x.fillStyle = '#3a2a2a'; x.beginPath(); x.arc(0, -18, 21, Math.PI, 0); x.fill(); E(-7, -11, 2.4, 3, '#2a1a1a'); E(7, -11, 2.4, 3, '#2a1a1a'); };
    if (id === 'bed') {
      x.setTransform(S, 0, 0, S, 0, 0); const g = x.createLinearGradient(0, 0, 0, VH); g.addColorStop(0, '#fff4dc'); g.addColorStop(1, '#ffe3c4'); x.fillStyle = g; x.fillRect(0, 0, W, VH); x.fillStyle = 'rgba(255,205,150,.22)'; for (let i = 0; i < W; i += 44) x.fillRect(i, 0, 20, VH);
      x.save(); x.beginPath(); x.roundRect(cx - 300, 46, 190, 230, [95, 95, 6, 6]); x.clip(); x.fillStyle = '#93d6fb'; x.fillRect(cx - 300, 46, 190, 230); E(cx - 170, 110, 30, 30, '#ffe98c'); cloud(x, cx - 235, 160, 0.5); cloud(x, cx - 150, 220, 0.6); x.restore(); x.strokeStyle = '#ffffff'; x.lineWidth = 10; x.beginPath(); x.roundRect(cx - 300, 46, 190, 230, [95, 95, 6, 6]); x.moveTo(cx - 205, 46); x.lineTo(cx - 205, 276); x.moveTo(cx - 300, 170); x.lineTo(cx - 110, 170); x.stroke();
      x.globalAlpha = 0.5; x.fillStyle = '#fffbe6'; x.beginPath(); x.moveTo(cx - 290, 80); x.lineTo(cx - 120, 80); x.lineTo(cx + 260, VH); x.lineTo(cx - 40, VH); x.fill(); x.globalAlpha = 1;
      x.fillStyle = '#e2b078'; x.beginPath(); x.roundRect(cx + 230, 210, 34, 240, 10); x.fill(); E(cx + 150, 330, 74, 32, '#ffffff', -0.08); E(cx + 140, 300, 32, 28, '#3a2a2a'); E(cx + 134, 308, 24, 22, '#f0c8a8'); x.strokeStyle = '#6a4a40'; x.lineWidth = 2; x.beginPath(); x.arc(cx + 125, 307, 4, 0.2, 2.9); x.moveTo(cx + 146.9, 307.8); x.arc(cx + 143, 307, 4, 0.2, 2.9); x.moveTo(cx + 137, 317); x.arc(cx + 134, 316, 3, 0.2, 2.9); x.stroke();
      x.fillStyle = '#bcd9d8'; x.beginPath(); x.moveTo(cx - 330, VH); x.lineTo(cx - 320, 410); x.bezierCurveTo(cx - 200, 350, cx - 60, 372 + Math.sin(t * 1.5) * 3, cx + 40, 336 + Math.sin(t * 1.5) * 3); x.bezierCurveTo(cx + 130, 322, cx + 240, 340, cx + 262, 400); x.lineTo(cx + 270, VH); x.fill(); // 꾸꾸네 꽃무늬 이불
      x.save(); x.clip(); for (let i = 0; i < 70; i++) { const a = cx - 320 + hash2(i, 1) * 590, b = 345 + hash2(i, 2) * 200, q = i % 3; if (q) { for (let k = 0; k < 5; k++) E(a + Math.cos(k * 1.26) * 3.6, b + Math.sin(k * 1.26) * 3.6, 2.6, 2.6, q === 1 ? '#e08a98' : '#6f8fa5'); E(a, b, 1.6, 1.6, '#ffe9a8'); } else { x.strokeStyle = '#6f9a92'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(a - 8, b + 5); x.quadraticCurveTo(a, b, a + 8, b - 7); x.stroke(); } } x.restore();
      this.titleRig.update({ st: 'n', g: 1, vx: 0, vy: 0, dist: 0, pose: 'sleep' }, dt); cat(cx - 95, 388, 2.1, 'sleep', 1); x.setTransform(S, 0, 0, S, 0, 0); x.fillStyle = '#9b8fd0'; for (let i = 0; i < 3; i++) { const u = (t * 0.35 + i / 3) % 1; x.globalAlpha = Math.sin(u * Math.PI) * 0.9; x.font = `${16 + u * 18}px Jua, sans-serif`; x.fillText('Z', cx + 150 + u * 44, 270 - u * 90); } x.globalAlpha = 1;
    } else if (id === 'grab') {
      x.setTransform(S, 0, 0, S, 0, 0); { const g = x.createRadialGradient(cx, 300, 40, cx, 300, W * 0.7); g.addColorStop(0, '#fff3fb'); g.addColorStop(0.5, '#e6ccff'); g.addColorStop(1, '#b49cf5'); x.fillStyle = g; x.fillRect(0, 0, W, VH); } const by = 368; for (let i = 0; i < 18; i++) { x.globalAlpha = 0.35; x.fillStyle = i % 2 ? '#fff3c0' : '#ffd0ea'; x.save(); x.translate(cx, by - 20); x.rotate(-Math.PI / 2 + (i - 8.5) * 0.12 + Math.sin(t * 0.6 + i) * 0.05); x.beginPath(); x.moveTo(0, 0); x.lineTo(620, -34); x.lineTo(620, 34); x.fill(); x.restore(); } x.globalAlpha = 1; x.drawImage(glow('#ffffff'), cx - 300, 0, 600, 600);
      const rise = smooth(st / 1.2); x.save(); x.translate(cx - 44, by - 4 + (1 - rise) * 220); x.scale(3, 3); drawEnemy(x, { k: 'boss', st: 'summon', t, hx: 0, x: 0, vx: 0 }, t); x.restore();
      { const a = Math.sin(t * 5) * 0.12, hx = cx + 172, hy = by - 170 + Math.sin(t * 3) * 8; x.save(); x.translate(hx, hy); x.rotate(a); x.strokeStyle = '#d08aff'; x.lineWidth = 3; x.globalAlpha = 0.7; x.beginPath(); x.ellipse(0, 12, 64, 78, 0, 0, TAU); x.stroke(); x.globalAlpha = 0.16; x.fillStyle = '#d08aff'; x.fill(); x.globalAlpha = 1; man(1); E(0, -1, 4, 5, '#7a2430'); x.restore(); }
      cloud(x, cx - 150, by + 34, 1.3); cloud(x, cx + 150, by + 36, 1.3); cloud(x, cx, by + 30, 1.7);
      if (Math.random() < 0.5) this.p({ x: cx + (Math.random() - 0.5) * 300, y: by, vy: -120, vx: (Math.random() - 0.5) * 60, life: 1.6, s: 4, c: ['#ffd98a', '#d08aff'][(Math.random() * 2) | 0], k: 'star' });
    } else if (id === 'leap') {
      this.backdrop(t * 90, 480); x.setTransform(S, 0, 0, S, 0, 0); x.globalAlpha = 0.8; x.drawImage(glow('#ffffff'), cx - 320, -40, 640, 640); x.globalAlpha = 1; const u = Math.sin(t * 0.9); this.titleRig.update({ st: 'n', g: 0, vx: 320, vy: u * 240 - 60, dist: 0 }, dt); cat(cx, 330 + u * 26, 3, 'air', 1); if (Math.random() < 0.8) this.p({ x: cx - 100 + (Math.random() - 0.5) * 60, y: 300 + u * 26 + (Math.random() - 0.5) * 60, vx: -260, life: 0.9, s: 4, c: '#ffe9b0', k: 'star' });
    } else if (id === 'mirror') {
      this.backdrop(t * 8, 480); x.setTransform(S, 0, 0, S, 0, 0); x.fillStyle = '#d6efff'; x.fillRect(0, 430, W, 120); x.strokeStyle = '#ffffff'; x.globalAlpha = 0.6; x.lineWidth = 2; x.beginPath(); x.moveTo(0, 430); x.lineTo(W, 430); x.stroke(); x.globalAlpha = 1; const u = smooth((st - 1.4) / 2.4), d = lerp(190, 4, u); this.titleRig.update({ st: 'n', g: 1, vx: 0, vy: 0, dist: 0, pose: 'sit' }, dt); this.shRig.update({ st: 'n', g: 1, vx: 0, vy: 0, dist: 0, pose: 'sit' }, dt); if (u > 0.5) { x.globalCompositeOperation = 'lighter'; x.globalAlpha = (u - 0.5) * 2; x.drawImage(glow('#ffffff'), cx - 260, 60, 520, 520); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; } cat(cx + d, 432, 3, 'sit', -1, { i: 1, shadow: 1, rig: this.shRig, rim: '#ff5ab0', a: 1 - u * 0.85 }); cat(cx - d, 432, 3, 'sit', 1); if (u > 0.6 && Math.random() < 0.7) this.p({ x: cx + (Math.random() - 0.5) * 200, y: 420, vy: -110, life: 1.4, s: 4, c: '#e6f0ff', k: 'star' });
    } else if (id === 'dawn') {
      this.backdrop(0, 480); x.setTransform(S, 0, 0, S, 0, 0); const g = x.createLinearGradient(0, 0, 0, VH); g.addColorStop(0, 'rgba(255,236,190,.35)'); g.addColorStop(1, 'rgba(255,205,170,.8)'); x.fillStyle = g; x.fillRect(0, 0, W, VH); x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.5; x.drawImage(glow('#ffe0a0'), cx - 420, 0, 840, 840); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; if (st >= 0) { cloud(x, cx - 160, 408, 1.4); cloud(x, cx + 160, 410, 1.4); cloud(x, cx, 412, 1.9); x.save(); x.translate(cx + 78, 262); x.scale(2.1, 2.1); man(0); x.strokeStyle = '#7a2430'; x.lineWidth = 1.8; x.beginPath(); x.arc(0, -5, 5, 0.3, 2.84); x.stroke(); E(-12, -6, 3.5, 2, 'rgba(255,120,130,.4)'); E(12, -6, 3.5, 2, 'rgba(255,120,130,.4)'); x.restore(); this.titleRig.mood = 0.5; this.titleRig.update({ st: 'n', g: 1, vx: 0, vy: 0, dist: 0, pose: 'sit' }, dt); cat(cx - 70, 374, 2.6, 'sit', 1); x.setTransform(S, 0, 0, S, 0, 0); cloud(x, cx + 80, 404, 0.8); } // 엔딩에서는 사진만 보이게
      if (Math.random() < 0.3) this.p({ x: Math.random() * W, y: VH + 10, vy: -50, life: 5, s: 6, c: '#ff9fb8', k: 'heart' });
    } else { // v2 컷신 임시 화면: 그림(cutscenes/manifest.json 같은 id)이 오기 전까지 단색 테마 배경 + 간단한 표지 (자막은 #stText)
      const C = { clue: ['#ffe6b8', '#f0c88e'], throne: ['#b5bbff', '#8ea6fa'], empty: ['#d3cdfd', '#9f95d8'], owl: ['#3a3354', '#241f36'], under: ['#3a3354', '#1e1a2e'], spring: ['#4a3f63', '#2c2742'], tbc: ['#25336a', '#141c3c'], hammer: ['#2c3f74', '#1d2b55'], note: ['#465a94', '#2c3f74'], bell: ['#25336a', '#141c3c'], tower: ['#25336a', '#141c3c'], hand: ['#5a3f4a', '#3a2a3a'], memory: ['#7a5a52', '#3a2a3a'], duel: ['#1c2556', '#0e1430'], ring: ['#ffb0c8', '#5a5f9a'], morning: ['#ffe0a8', '#f0a878'] }[id] || ['#ffe3c4', '#e0b090'];
      x.setTransform(S, 0, 0, S, 0, 0); const g = x.createLinearGradient(0, 0, 0, VH); g.addColorStop(0, C[0]); g.addColorStop(1, C[1]); x.fillStyle = g; x.fillRect(0, 0, W, VH);
      const cy = VH * 0.38;
      if (id === 'clue') { x.save(); x.translate(cx, cy + Math.sin(t * 1.5) * 6); x.rotate(Math.sin(t) * 0.08); x.fillStyle = '#fffaf0'; x.fillRect(-60, -40, 120, 80); x.strokeStyle = '#c9a070'; x.lineWidth = 2; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(-44, -22 + i * 15); x.lineTo(44, -22 + i * 15); x.stroke(); } x.restore(); }
      if (id === 'throne' || id === 'empty') { x.fillStyle = '#ffd468'; x.beginPath(); x.roundRect(cx - 70, cy - 40, 140, 150, 16); x.fill(); x.fillStyle = '#8d5fd3'; x.beginPath(); x.roundRect(cx - 54, cy - 20, 108, 120, 12); x.fill(); if (id === 'throne') { x.save(); x.translate(cx - 30, cy + 90); x.scale(2, 2); drawEnemy(x, { k: 'boss', st: 'idle', t, hx: 0, x: 0, vx: 0 }, t); x.restore(); } else { E(cx, cy + 92, 14, 10, '#c9b8a0'); E(cx - 10, cy + 84, 5, 5, '#c9b8a0'); E(cx + 10, cy + 84, 5, 5, '#c9b8a0'); x.fillStyle = '#ffd75e'; x.beginPath(); x.moveTo(cx + 60, cy + 120); x.lineTo(cx + 66, cy + 104); x.lineTo(cx + 74, cy + 116); x.lineTo(cx + 82, cy + 102); x.lineTo(cx + 88, cy + 120); x.fill(); } }
      if (id === 'owl' || id === 'duel' || id === 'ring') { const bl = Math.sin(t * 0.9) > 0.96 ? 0.2 : 1; E(cx, cy + 20, 70, 80, '#6a5a50'); E(cx, cy + 34, 50, 56, '#8a7a6a'); for (const d of [-1, 1]) { E(cx + d * 26, cy - 6, 22, 22 * bl, '#fff3b0'); E(cx + d * 26, cy - 6, 9, 9 * bl, '#2a2236'); } x.fillStyle = '#ffb04a'; x.beginPath(); x.moveTo(cx - 8, cy + 14); x.lineTo(cx + 8, cy + 14); x.lineTo(cx, cy + 28); x.fill(); x.strokeStyle = '#fff3b0'; x.lineWidth = 3; x.beginPath(); x.arc(cx, cy + 60, 22, -Math.PI / 2, -Math.PI / 2 + (t * 0.5) % TAU); x.stroke(); }
      if (id === 'under' || id === 'spring' || id === 'tbc') { for (let i = 0; i < 7; i++) { const a = (i + 0.5) / 7 * W, b = VH * 0.55 + Math.sin(t * 0.8 + i) * 10, on = id !== 'under' || Math.sin(t * 1.3 + i * 1.7) > 0; x.globalAlpha = on ? 0.9 : 0.3; x.drawImage(glow('#ffe6a0'), a - 40, b - 40, 80, 80); x.globalAlpha = 1; E(a, b, 6, 6, on ? '#ffd24a' : '#8a7060'); } }
      if (id === 'hammer' || id === 'bell') { x.save(); x.translate(cx, cy + Math.sin(t * 1.6) * 6); x.rotate(Math.sin(t * (id === 'bell' ? 3 : 1)) * 0.25); x.scale(3, 3); partIcon(x, id, 1); x.restore(); if (Math.random() < 0.4) this.p({ x: cx + (Math.random() - 0.5) * 160, y: cy + (Math.random() - 0.5) * 120, vy: -40, life: 1.2, s: 4, c: '#fff3b0', k: 'star' }); }
      if (id === 'note') { x.fillStyle = '#dfe6f5'; x.beginPath(); x.roundRect(cx - 120, cy - 150, 240, 360, 18); x.fill(); x.fillStyle = '#c3cde3'; x.fillRect(cx - 120, cy - 10, 240, 6); for (let i = 0; i < 9; i++) { const a = cx - 100 + (i % 3) * 70 + hash2(i, 1) * 10, b = cy - 130 + Math.floor(i / 3) * 90 + hash2(i, 2) * 10; x.save(); x.translate(a + 25, b + 25); x.rotate((hash2(i, 3) - 0.5) * 0.4); x.fillStyle = ['#fff6c8', '#ffd6e0', '#d6f0ff'][i % 3]; x.fillRect(-25, -25, 50, 50); x.strokeStyle = '#6a5a7a'; x.lineWidth = 1.6; x.beginPath(); x.arc(0, 2, 9, 0, TAU); x.moveTo(-7, -5); x.lineTo(-4, -12); x.lineTo(-1, -6); x.moveTo(7, -5); x.lineTo(4, -12); x.lineTo(1, -6); x.stroke(); x.restore(); } }
      if (id === 'tower') { for (let i = 0; i < 40; i++) { x.globalAlpha = 0.4 + hash2(i, 4) * 0.5; this.star(hash2(i, 1) * W, hash2(i, 2) * VH * 0.6, 1.5 + hash2(i, 3) * 2, '#fff6d8'); } x.globalAlpha = 1; x.fillStyle = '#1a2148'; x.beginPath(); x.roundRect(cx + 60, cy - 120, 90, 420, [40, 40, 0, 0]); x.fill(); x.beginPath(); x.moveTo(cx + 50, cy - 110); x.lineTo(cx + 105, cy - 190); x.lineTo(cx + 160, cy - 110); x.fill(); const fl = 0.45 + Math.sin(t * 2) * 0.15; x.globalAlpha = fl; x.drawImage(glow('#ffe6a0'), cx + 75, cy - 95, 60, 60); x.globalAlpha = 1; x.fillStyle = '#ffe6a0'; x.fillRect(cx + 97, cy - 73, 16, 18); x.strokeStyle = '#d8d0e8'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, cy + 150); x.quadraticCurveTo(cx - 100, cy + 190, cx + 60, cy + 120); x.stroke(); for (let i = 0; i < 6; i++) { const a = 40 + i * (cx / 3.3); x.fillStyle = ['#ffffff', '#ff9fb2', '#9fd6ff'][i % 3]; x.fillRect(a, cy + 152 + Math.sin(i) * 8, 22, 30 + Math.sin(t * 3 + i) * 3); } }
      if (id === 'spring') { x.save(); x.translate(cx, cy); x.rotate(t * 0.6); x.strokeStyle = '#ffd24a'; x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); for (let a = 0; a < 16; a += 0.2) x.lineTo(Math.cos(a) * a * 3.4, Math.sin(a) * a * 3.4); x.stroke(); x.restore(); if (Math.random() < 0.4) this.p({ x: cx + (Math.random() - 0.5) * 160, y: cy + (Math.random() - 0.5) * 120, vy: -40, life: 1.2, s: 4, c: '#fff3b0', k: 'star' }); }
    }
    this.tick(dt); x.setTransform(S, 0, 0, S, 0, 0); this.particles(); this.post();
  }
}
const th = (v) => v.th;
const PART_NAME = { spring: ['태엽', 'Spring'], hammer: ['망치', 'Hammer'], bell: ['종', 'Bell'], hand: ['바늘', 'Clock Hand'] };
// 알람 조각 도형 (그림이 없을 때): 망치·종. (0,0) 가운데, 약 40px
function partIcon(x, id, s = 1) {
  x.lineCap = 'round'; x.lineJoin = 'round';
  if (id === 'hand') { x.fillStyle = '#3a2a40'; x.beginPath(); x.moveTo(-4 * s, 16 * s); x.lineTo(4 * s, 16 * s); x.lineTo(2 * s, -10 * s); x.lineTo(-2 * s, -10 * s); x.fill(); x.fillStyle = '#ffd24a'; x.beginPath(); x.moveTo(0, -20 * s); x.lineTo(8 * s, -6 * s); x.lineTo(-8 * s, -6 * s); x.fill(); x.beginPath(); x.arc(0, 14 * s, 5 * s, 0, TAU); x.fill(); return; } // 9장 바늘
  if (id === 'hammer') { x.strokeStyle = '#a0683a'; x.lineWidth = 6 * s; x.beginPath(); x.moveTo(-10 * s, 16 * s); x.lineTo(8 * s, -8 * s); x.stroke(); x.save(); x.translate(8 * s, -8 * s); x.rotate(-0.9); x.fillStyle = '#ffd24a'; x.beginPath(); x.roundRect(-14 * s, -7 * s, 28 * s, 14 * s, 4 * s); x.fill(); x.fillStyle = '#fff3b0'; x.fillRect(-12 * s, -5 * s, 24 * s, 3 * s); x.restore(); }
  else { x.fillStyle = '#ffd24a'; x.beginPath(); x.moveTo(-15 * s, 12 * s); x.quadraticCurveTo(-14 * s, -16 * s, 0, -16 * s); x.quadraticCurveTo(14 * s, -16 * s, 15 * s, 12 * s); x.closePath(); x.fill(); x.fillStyle = '#d08a1a'; x.fillRect(-17 * s, 10 * s, 34 * s, 5 * s); x.beginPath(); x.arc(0, 17 * s, 4 * s, 0, TAU); x.fill(); x.fillStyle = '#fff3b0'; x.beginPath(); x.ellipse(-6 * s, -6 * s, 3 * s, 6 * s, 0.3, 0, TAU); x.fill(); }
}
// 급강하 낙하 지점 예고 (빨강 점선 고리 + 아래 화살표 두 개, k: 예고 진행 0→1). 9·10장 최종 보스 급강하도 이 모양을 쓴다
export function diveMark(x, X, Y, k, t) {
  if (X == null || Y == null) return; x.save(); const r = 30 + (1 - k) * 16; x.strokeStyle = `rgba(255,80,70,${0.45 + 0.45 * k})`; x.lineWidth = 3; x.setLineDash([7, 5]); x.beginPath(); x.ellipse(X, Y - 2, r, r * 0.3, 0, 0, TAU); x.stroke(); x.setLineDash([]);
  x.fillStyle = `rgba(255,80,70,${0.6 + 0.3 * k})`; for (let i = 0; i < 2; i++) { const yy = Y - 62 + i * 15 + Math.sin(t * 12) * 3; x.beginPath(); x.moveTo(X - 11, yy); x.lineTo(X, yy + 10); x.lineTo(X + 11, yy); x.lineTo(X, yy + 4); x.closePath(); x.fill(); } x.restore();
}
// 빨래 한 장: (X,Y) 에 매달려 ang 만큼 기운다 (음수 = 오른쪽으로)
function cloth(x, X, Y, len, wid, ang, col) {
  x.save(); x.translate(X, Y); x.rotate(ang); x.fillStyle = col; x.strokeStyle = 'rgba(60,50,90,.45)'; x.lineWidth = 1.2; x.beginPath(); x.roundRect(-wid / 2, 0, wid, len, [1, 1, 5, 5]); x.fill(); x.stroke(); x.fillStyle = '#c99a6a'; x.fillRect(-wid / 2 + 2, -3, 3, 6); x.fillRect(wid / 2 - 5, -3, 3, 6); x.restore();
}
// 주전자 소라게 도형 (오른쪽을 향함, (0,0) = 발): 도자기 주전자 몸, 앞에 주둥이, 위에 뚜껑(열리면 들림), 아래 주황 다리
function drawCrab(x, e, t) {
  const sh = e.st === 'wind' || e.st === 'puffw' ? Math.sin(t * 60) * 1.4 : 0, open = e.st === 'open', walk = Math.abs(e.vx) > 8 ? Math.sin(t * 16) : 0; x.translate(sh, 0); x.lineCap = 'round';
  x.strokeStyle = '#ff9a5a'; x.lineWidth = 3.4; for (const d of [-1, 1]) for (let i = 0; i < 3; i++) { const a = d * (6 + i * 5); x.beginPath(); x.moveTo(a, -8); x.lineTo(a + d * 6, -2 + (i % 2 ? walk : -walk) * 2); x.lineTo(a + d * 8, 0); x.stroke(); }
  x.strokeStyle = '#8fa0c8'; x.lineWidth = 5; x.beginPath(); x.arc(-20, -20, 8, Math.PI * 0.5, Math.PI * 1.5); x.stroke(); x.beginPath(); x.moveTo(14, -18); x.quadraticCurveTo(26, -20, 30, -32); x.stroke();
  x.fillStyle = '#eef3ff'; x.beginPath(); x.ellipse(0, -18, 20, 15, 0, 0, TAU); x.fill(); x.fillStyle = '#9fb4e8'; for (let i = 0; i < 5; i++) { x.beginPath(); x.arc(-12 + i * 6, -16 + (i % 2) * 4, 2.2, 0, TAU); x.fill(); }
  x.fillStyle = '#2a2236'; x.beginPath(); x.arc(9, -22, 2.2, 0, TAU); x.arc(15, -22, 2.2, 0, TAU); x.fill();
  x.save(); x.translate(0, -32 + (open ? -12 : 0)); if (open) x.rotate(-0.5); x.fillStyle = '#d8e2ff'; x.beginPath(); x.ellipse(0, 0, 12, 6, 0, Math.PI, 0); x.fill(); x.fillStyle = '#ffcf6a'; x.beginPath(); x.arc(0, -7, 3.2, 0, TAU); x.fill(); x.restore();
  if (open) { x.fillStyle = '#ffffff'; x.globalAlpha = 0.6; x.beginPath(); x.arc(0, -36 - (t * 30 % 10), 5, 0, TAU); x.fill(); x.globalAlpha = 1; }
}
// 집게까마귀 도형 (오른쪽을 향함, (0,0) = 몸 아래): 남색 몸, 빨래집게 부리, 날갯짓
function drawCrow(x, e, t) {
  const dive = e.st === 'dive', ground = e.st === 'stun' || e.st === 'stuck' || e.st === 'dead', fl = dive ? 0.2 : ground ? -0.3 : Math.sin(t * 14 + (e.hx || 0));
  if (e.st === 'stuck') { x.translate(0, -4); x.rotate(0.8); }
  x.fillStyle = '#3a3f6a'; for (const d of [0, 1]) { x.save(); x.translate(-2, -16); x.rotate(-0.4 - fl * 0.7 - d * 0.25); x.beginPath(); x.ellipse(-12, 0, 16, 6, 0, 0, TAU); x.fill(); x.restore(); }
  x.fillStyle = '#2e3358'; x.beginPath(); x.ellipse(0, -13, 17, 11, 0, 0, TAU); x.fill(); x.beginPath(); x.arc(12, -18, 8, 0, TAU); x.fill(); x.beginPath(); x.moveTo(-14, -14); x.lineTo(-26, -20); x.lineTo(-24, -10); x.fill();
  x.fillStyle = '#e2b47a'; x.beginPath(); x.moveTo(18, -21); x.lineTo(31, -19); x.lineTo(18, -18); x.fill(); x.beginPath(); x.moveTo(18, -17); x.lineTo(30, -15); x.lineTo(18, -14); x.fill(); x.fillStyle = '#c0c8d8'; x.beginPath(); x.arc(19, -17.5, 2.2, 0, TAU); x.fill();
  x.fillStyle = e.st === 'wind' ? '#fff36a' : '#ffffff'; x.beginPath(); x.arc(13, -20, 3.2, 0, TAU); x.fill(); x.fillStyle = '#1b1530'; x.beginPath(); x.arc(14, -20, 1.5, 0, TAU); x.fill();
  if (dive) { x.strokeStyle = 'rgba(200,210,255,.7)'; x.lineWidth = 2; for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(-20 - i * 6, -22 + i * 6); x.lineTo(-40 - i * 6, -30 + i * 6); x.stroke(); } }
}
// 복선 위치: 장 id → 지도 칸(타일) 좌표. docs/STORY.md 의 구간과 같게
const FS_A = 0.4, FORESHADOW = { 1: { k: 'fly', x0: 140, x1: 175, dur: 9 }, 2: { k: 'clock', x: 281.5, y: 9.2 }, 3: { k: 'owl', x: 256.5, y: 11.6 }, 4: { k: 'mirror', x: 93, y: 13.2 } };
function clockAt5(x, X, Y, r, rim, face) { // 멈춘 시계, 바늘은 5시: 납품 그림(props/stopped_clock, 5시 정각)이 있으면 그것, 없으면 골판지 도형
  const f = frame('props/stopped_clock'); if (f) { const h = r * 4.4; hd.smoothOn(x); x.drawImage(f.img, f.x, f.y, f.w, f.h, X - h / 2, Y - h / 2 - h * 0.05, h, h); return; }
  x.fillStyle = rim; x.beginPath(); x.arc(X, Y, r + 5, 0, TAU); x.fill(); x.fillStyle = face; x.beginPath(); x.arc(X, Y, r, 0, TAU); x.fill();
  x.strokeStyle = '#6b4a35'; x.lineCap = 'round'; x.lineWidth = 2; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, c = Math.sin(a), d = -Math.cos(a); x.beginPath(); x.moveTo(X + c * r * 0.78, Y + d * r * 0.78); x.lineTo(X + c * r * 0.9, Y + d * r * 0.9); x.stroke(); }
  x.lineWidth = 3.5; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + Math.sin(TAU * 5 / 12) * r * 0.5, Y - Math.cos(TAU * 5 / 12) * r * 0.5); x.stroke(); // 시침 5
  x.lineWidth = 2.5; x.beginPath(); x.moveTo(X, Y); x.lineTo(X, Y - r * 0.74); x.stroke(); x.fillStyle = '#6b4a35'; x.beginPath(); x.arc(X, Y, 2.5, 0, TAU); x.fill(); // 분침 12
}
const silC = new Map();
function owlShadow(x, X, Y, h, col) { // 납품 그림(props/owl_shadow)을 한 색 실루엣으로, 없으면 도형
  const f = frame('props/owl_shadow'); if (f) { const k = col; let c = silC.get(k); if (!c || c.src !== f.img) { c = mk(f.w, f.h); const g = c.getContext('2d'); g.drawImage(f.img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, f.w, f.h); c.src = f.img; silC.set(k, c); } const s = h / f.h; x.drawImage(c, X - f.w * s / 2, Y - h / 2, f.w * s, h); return; }
  const s = h / 100; x.fillStyle = col; x.beginPath(); x.ellipse(X, Y + 12 * s, 26 * s, 34 * s, 0, 0, TAU); x.fill(); x.beginPath(); x.ellipse(X, Y - 26 * s, 20 * s, 17 * s, 0, 0, TAU); x.fill();
  for (const d of [-1, 1]) { x.beginPath(); x.moveTo(X + d * 8 * s, Y - 38 * s); x.lineTo(X + d * 18 * s, Y - 52 * s); x.lineTo(X + d * 19 * s, Y - 32 * s); x.fill(); }
}
function owlFlying(x, X, Y, r, flap) { // 날아가는 작은 부엉이 실루엣
  x.fillStyle = '#4a4060'; x.beginPath(); x.ellipse(X, Y, r * 0.55, r * 0.42, 0, 0, TAU); x.fill(); x.beginPath(); x.arc(X - r * 0.5, Y - r * 0.2, r * 0.32, 0, TAU); x.fill();
  for (const d of [-1, 1]) { x.beginPath(); x.moveTo(X - r * 0.2, Y - r * 0.1); x.quadraticCurveTo(X + r * 0.1, Y + d * r * (0.4 + flap * 0.6) - r * 0.6 * (d < 0 ? 1 : 0.2), X + r * 1.3, Y - r * 0.2 + flap * r * 0.5 * d); x.lineTo(X + r * 0.3, Y + r * 0.15); x.fill(); }
}
