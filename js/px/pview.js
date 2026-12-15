// 픽셀아트 화면: 640×360(세로 고정, 가로는 기기 비율대로 확장) 내부 버퍼에 정수 픽셀로 그린 뒤 정수 배율·nearest 로 확대한다.
// 게임 규칙(world.js)과 이벤트 → 연출(view.js의 event/파티클 물리)은 그대로 쓰고, 그리기만 바꾼다.
import { View } from '../view.js';
import { T, isEnemy } from '../world.js';
import { THEMES, VH, LAYER, paintLayers } from '../art.js';
import { OUTFITS } from '../rig.js';
import { clamp, lerp, TAU, hash2 } from '../util.js';
import { PX } from './config.js';
import { mkc, pixelize, variant, solid, disc, glowPx, rgb } from './pixel.js';
import { REG, frame, anim, loadAssets, THEME_KEY, swapped } from './atlas.js';
import { Animator } from './anim.js';
import { Squash, Chain } from './motion.js';
import { bakeAll, bakeTiles, skyPx } from './bake.js';

const S = PX.S, CH = 8, NOW = () => performance.now();
const ALIAS = { gold: ['gold_churu', 'gold'], heart: ['heart_churu', 'heart'], cp_on: ['checkpoint_on', 'cp_on'], cp_off: ['checkpoint_off', 'cp_off'], plate_0: ['plate_off', 'plate_0'], plate_1: ['plate_on', 'plate_1'], burr: ['pend_burr', 'burr'], ghost: ['fx/fx_ghost', 'ghost'], orb: ['fx/fx_orb_enemy', 'orb'], orb_own: ['fx/fx_orb_reflected', 'orb_own'], venom: ['fx/fx_venom', 'venom'] };
// 적 상태 → 클립 후보 (시트마다 이름이 조금씩 달라 앞에서부터 있는 것을 쓴다)
function enemyClip(e) {
  const st = e.st, mv = Math.abs(e.vx) > 12;
  if (e.k === 'bat') return st === 'dead' ? ['dead'] : st === 'wind' ? ['wind', 'fly'] : st === 'dive' ? ['dive', 'fly'] : ['fly'];
  if (e.k === 'cobra') return st === 'dead' ? ['dead'] : st === 'patrol' ? ['hide', 'idle'] : st === 'wind' ? ['wind', 'up'] : ['up', 'rise'];
  switch (st) {
    case 'dead': return ['dead']; case 'wind': case 'swind': case 'cwind': return [st, 'wind', 'swind', 'cwind'];
    case 'strike': return ['strike', 'slam']; case 'rec': return ['rec', 'idle', 'float'];
    case 'hurt': return ['hurt', 'stun', 'idle', 'float']; case 'guard': return ['guard', 'idle'];
    case 'stun': return ['stun']; case 'charge': return ['charge', 'walk'];
    case 'orbs': case 'pillars': case 'summon': return ['cast', 'idle']; case 'intro': return ['intro', 'cast'];
    case 'tele': return ['tele', 'float', 'idle']; case 'sleep': return ['sleep', 'idle'];
    case 'alert': return ['alert', 'idle'];
  }
  return mv ? ['walk', 'idle', 'float'] : ['idle', 'float'];
}
// 꾸꾸 상태 → 클립 (STYLE_BIBLE 2-2 이름)
function catClip(p, force) {
  if (force) return force;
  if (p.dead) return 'die'; if (p.st === 'hang' || p.st === 'climb' || p.st === 'cling') return p.st;
  if (p.hurt > 0) return 'hurt'; if (p.dT > 0) return 'dash'; if (p.atk) return p.atk === 4 ? 'air_spin' : 'claw_' + p.atk;
  if (p.gT >= 0) return 'guard'; if (!p.g) return p.vy < 0 ? 'jump_up' : 'jump_fall';
  const sp = Math.abs(p.vx); if (sp > 130) return 'run'; if (sp > 8) return 'walk'; if (p.land > 0.06) return 'land';
  return p.idle > 12 ? 'sleep' : p.idle > 4 ? 'sit' : 'idle';
}
const CAT_FB = { parry: 'guard', jump_fall: 'jump_up', land: 'idle', sit: 'idle', sleep: 'sit', air_spin: 'jump_up', claw_2: 'claw_1', claw_3: 'claw_1', cling: 'hang', climb: 'hang', die: 'hurt' };

// 꾸꾸 한 마리(본체 + 의상 레이어 + 꼬리·목도리 2차 스프링 + 스쿼시)
class CatSprite {
  constructor() { this.an = new Animator('kkukku', CAT_FB); this.sq = new Squash(); this.tail = new Chain(7, 5.7 * S, [0.42, 0.1], 30); this.scarf = new Chain(5, 4 * S, [0.3, 0.06], 160); this.force = null; this.ft = 0; this.t = 0; this.onEvent = null; this.an.onEvent = (ev) => this.onEvent && this.onEvent(ev); }
  update(dt, p, X, Y) {
    this.t += dt; if (this.ft > 0) { this.ft -= dt; if (this.ft <= 0) this.force = null; }
    const name = catClip(p, this.force); this.an.play(name, name !== this.an.name && name.startsWith('claw'));
    this.an.update(dt, { dist: name === 'cling' ? p.dist : p.dist || 0, u: name === 'jump_up' ? clamp((p.vy + 655) / 560, 0, 0.99) : name === 'jump_fall' ? clamp((p.vy - 100) / 500, 0, 0.99) : name === 'air_spin' ? (p.at / 0.28) % 1 : name === 'climb' ? p.ct : name.startsWith('claw') ? clamp(p.at / 0.15, 0, 0.99) : 0 });
    this.sq.update(dt); this.springs(dt, p, X, Y);
  }
  springs(dt, p, X, Y) {
    const f = this.an.frame; if (!f) return; const d = p.dir || 1, a = f.anchors, sp = clamp(Math.abs(p.vx || 0) / 300 + ((p.vy || 0) > 100 ? 0.5 : 0), 0, 1.3);
    if (a.tail) { const q = this.at(f, a.tail, X, Y, d); this.tail.update(dt, q[0], q[1], a.tail.a, a.tail.c, d, 0.05, this.t); }
    const nb = a.neck && (a.neck.back || a.neck); if (nb) { const q = this.at(f, nb, X, Y, d); this.scv = sp; this.scarf.update(dt, q[0], q[1], Math.PI * 0.62 + sp * 0.85, 0, d, 0.17, this.t * (5 + sp * 8)); }
  }
  at(f, a, X, Y, d) { return [X + d * Math.round((a.x - f.px) * this.sq.sx), Y + Math.round((a.y - f.py) * this.sq.sy)]; }
}

export class PixelView extends View {
  constructor(cv) {
    super(cv); this.out = cv.getContext('2d', { alpha: false });
    this.bakeMs = bakeAll(View); this.cat = new CatSprite(); this.cat.onEvent = (ev) => { if (ev === 'step' && this.w) { const p = this.w.s.p; this.burst(p.x - p.dir * 10, p.y, 1, { c: '#e8dccb', k: 'puff', v: 20, life: 0.35, s: 4, g: -20 }); } };
    this.fxs = []; this.ens = new WeakMap(); this.bgs = {}; this.loading = loadAssets(PX.assets).then((n) => { this.assets = n; this.fxOn = !!anim('fx/fx_hit'); this.uiCss(); setTimeout(() => this.prewarm(), 30); this.chunks = new Map(); this.bgs = {}; this.catAt = 0; });
  }
  resize() {
    if (!this.buf) { this.buf = mkc(PX.W, PX.H); }
    const cv = this.cv, cw = cv.clientWidth || innerWidth, ch = cv.clientHeight || innerHeight, cheap = this.quality < 1, dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.cw = cw; this.ch = ch; const dw = Math.round(cw * dpr), dh = Math.round(ch * dpr);
    // 정수 배율 k: 버퍼 세로가 기준(360)의 0.8~1.25배가 되는 것 중 가장 가까운 값. 없으면 소수 배율(선명한 이중선형)로.
    let k = 0, best = 9; for (let i = 1; i <= 12; i++) { const r = dh / i / PX.H; if (r >= 0.8 && r <= 1.25 && Math.abs(Math.log(r)) < best) { best = Math.abs(Math.log(r)); k = i; } }
    this.exact = !!k; if (!k) k = dh / PX.H; let bh = this.exact ? Math.ceil(dh / k) : PX.H, bw = Math.ceil(dw / k); const maxW = Math.round((PX.MAXW * bh) / PX.H); if (bw > maxW) bw = maxW; // 초와이드는 852 비율까지만 넓히고 나머지는 여백
    this.k = k; this.bw = bw; this.bh = bh; this.buf.width = bw; this.buf.height = bh; this.x = this.buf.getContext('2d'); this.x.imageSmoothingEnabled = false;
    if (cheap) { cv.width = bw; cv.height = bh; cv.style.imageRendering = 'pixelated'; this.k = 1; this.ox = this.oy = 0; } // 느린 기기: 확대는 브라우저 합성기에 맡긴다
    else { cv.width = dw; cv.height = dh; cv.style.imageRendering = ''; this.ox = Math.round((dw - bw * k) / 2); this.oy = Math.round((dh - bh * k) / 2); }
    if (!this.exact && !cheap) { const K = Math.ceil(k); this.mid = mkc(bw * K, bh * K); this.midK = K; } else this.mid = null;
    document.documentElement.style.setProperty('--pk', String(cheap ? cw / bw : k / dpr)); this.S = S; this.VW = bw / S; this.VHw = bh / S; this.cheap = cheap; this.chunks = new Map(); this.bgs = {}; this.vig = null;
  }
  // 팔레트 스왑 시트를 미리 구워 첫 피격·대시 때 끊김이 없게
  prewarm() {
    const imgs = new Set(); for (const [k, f] of REG.frames) if (/^(kkukku|rat|spear|bat|cobra|brute|boss)\//.test(k)) imgs.add(f.img);
    for (const im of imgs) variant(im, 'sil_white', solid('#FFFDF7')); const kk = frame('kkukku/idle_0'); if (kk) { variant(kk.img, 'sil_pink', solid('#FF6B8B')); variant(kk.img, 'sil_cyan', solid('#7EE8FA')); }
  }
  // HUD 픽셀 아이콘: ui_hud.json → CSS 스프라이트 (.pxui-<프레임>), 터치 버튼 아이콘
  uiCss() {
    const has = [...REG.frames.keys()].filter((k) => k.startsWith('ui_hud/')); if (!has.length) return; const img = REG.frames.get(has[0]).img, W = img.width, H = img.height, src = 'assets/px/ui/ui_hud.png'; let css = `.pxui{display:inline-block;vertical-align:middle;background:url(${src}) no-repeat;image-rendering:pixelated;background-size:calc(var(--pk)*${W}px) calc(var(--pk)*${H}px)}`;
    const TB = { touch_jump: 'jp', touch_claw: 'at', touch_guard: 'gd', touch_dash: 'ds', touch_rewind: 'rw', touch_pause: 'ps' };
    for (const k of has) { const f = REG.frames.get(k), n = k.slice(7), sz = `width:calc(var(--pk)*${f.w}px);height:calc(var(--pk)*${f.h}px);background-position:calc(var(--pk)*${-f.x}px) calc(var(--pk)*${-f.y}px)`; css += `.pxui-${n}{${sz}}`;
      if (TB[n]) css += `.px .tb.${TB[n]}::before{content:'';display:block;margin:0 auto .1em;background:url(${src}) no-repeat;image-rendering:pixelated;background-size:calc(var(--pk)*${W * 2}px) calc(var(--pk)*${H * 2}px);width:calc(var(--pk)*${f.w * 2}px);height:calc(var(--pk)*${f.h * 2}px);background-position:calc(var(--pk)*${-f.x * 2}px) calc(var(--pk)*${-f.y * 2}px)}`; }
    const st = document.createElement('style'); st.textContent = css; document.head.append(st); document.body.classList.add('px'); this.ui = true; this.onUi?.();
  }
  setTheme(name) { if (this.name === name) return; this.name = name; this.th = THEMES[name]; this.chunks = new Map(); }
  setWorld(w) { super.setWorld(w); this.fxs = []; this.cat = Object.assign(new CatSprite(), { onEvent: this.cat.onEvent }); this.cat.an.onEvent = (ev) => this.cat.onEvent(ev); this.ens = new WeakMap(); }

  // ───────── 이벤트: 기존 연출 + 스쿼시·스트레치·예비동작·히트스톱 ─────────
  event(e, lang) {
    super.event(e, lang); const p = this.w?.s.p, me = p && Math.abs(e.x - p.x) < 60 && Math.abs(e.y - p.y) < 80, sq = this.cat.sq;
    switch (e.t) {
      case 'jump': if (me) sq.play([{ sx: 1.22, sy: 0.8, t: 0.035 }, { sx: 0.82, sy: 1.22, t: 0 }]); break; // 1프레임 웅크렸다가 늘어난다
      case 'djump': case 'leap': if (me) sq.play([{ sx: 0.8, sy: 1.25, t: 0 }]); break;
      case 'land': if (me && e.v > 200) { const a = Math.min(0.32, e.v / 2600); sq.play([{ sx: 1 + a, sy: 1 - a, t: 0.03 }]); } break;
      case 'dash': if (me) sq.play([{ sx: 0.86, sy: 1.1, t: 0.03, ox: -2 }, { sx: 1.3, sy: 0.82, t: 0 }]); break;
      case 'swipe': if (me) sq.play([{ sx: 0.94, sy: 1.04, t: 0.02, ox: -2 }, { sx: 1.08, sy: 0.95, t: 0, ox: 2 }]); break;
      case 'hurt': if (me) sq.play([{ sx: 0.82, sy: 1.16, t: 0.05 }]); break;
      case 'parry': if (me) { this.cat.force = 'parry'; this.cat.ft = 0.2; } break;
    }
    // 스프라이트 이펙트 (fx.json): 냥펀치 슬래시·타격·패링 링·구름 도약·먼지
    const fx = (n, X, Y, d = 1, life) => { const a = anim('fx/' + n); if (a) this.fxs.push({ a, x: X, y: Y, d, t: 0, life: life || a.frames.length / a.fps }); };
    switch (e.t) {
      case 'swipe': e.n === 4 ? fx('fx_spin', p ? p.x : e.x, p ? p.y - 24 : e.y, e.dir, 0.28) : fx('fx_claw' + e.n, e.x, e.y, e.dir); break;
      case 'hit': fx('fx_hit', e.x, e.y, e.dir || 1); break; case 'parry': fx('fx_parry', e.x, e.y); break; case 'djump': fx('fx_cloud_jump', e.x, e.y); break;
      case 'jump': case 'skid': fx('fx_dust', e.x, e.y, e.dir || 1); break; case 'dash': case 'leap': fx('fx_dust', e.x - (e.dir || 0) * 10, e.y, e.dir || 1); break;
      case 'land': if (e.v > 250) fx('fx_dust', e.x, e.y); break;
    }
    // 히트스톱: main.js 가 시뮬레이션을 잠깐 멈추는 동안(freeze) 맞은 쪽을 1px 떨게 한다
    if (e.t === 'hit' || e.t === 'parry' || e.t === 'kill') this.hs = { x: e.x, y: e.y, until: NOW() + (e.t === 'parry' ? 120 : e.big || e.crit || e.t === 'kill' ? 90 : 55) };
    if (e.t === 'hurt') this.hsMe = NOW() + 70;
  }

  // ───────── 업데이트 ─────────
  update(dt, w, rew) {
    this.t += dt; const s = w.s, p = s.p;
    for (const q of this.parts) { q.t += dt; q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; const d = Math.exp(-dt * (q.k === 'puff' ? 4 : 1.5)); q.vx *= d; if (!q.g) q.vy *= d; } this.parts = this.parts.filter((q) => q.t < q.life);
    for (const q of this.texts) q.t += dt; this.texts = this.texts.filter((q) => q.t < 0.95);
    this.shake = Math.max(0, this.shake - dt * 28); this.flash = this.flash > 0 ? Math.max(0, this.flash - dt * 2) : Math.min(0, this.flash + dt * 2); this.rewindFx = lerp(this.rewindFx, rew ? 1 : 0, 1 - Math.exp(-dt * 14));
    const f = this.cat.an.frame;
    if (p.dT > 0 || (Math.abs(p.vx) > 340 && !p.g) || rew) { this.gT = (this.gT || 0) - dt; if (this.gT <= 0 && f) { this.gT = 0.04; this.ghosts.push({ x: p.x, y: p.y, d: p.dir, t: 0, f, rew }); if (this.ghosts.length > 10) this.ghosts.shift(); } }
    for (const g of this.ghosts) g.t += dt; this.ghosts = this.ghosts.filter((g) => g.t < (g.rew ? 0.5 : 0.24));
    // 카메라 (기존과 같은 규칙, 확대 없음, 보이는 세로는 버퍼 기준)
    const boss = s.bossOn && w.level.meta.arena, fight = s.ents.some((e) => isEnemy(e) && !e.gone && ['chase', 'wind', 'strike', 'rec', 'guard', 'stun'].includes(e.st) && Math.abs(e.x - p.x) < 300);
    this.look = lerp(this.look, clamp(p.vx / 300, -1, 1) * (fight ? 20 : 95), 1 - Math.exp(-dt * 2.2)); this.cam.z = 1;
    const vw = this.VW, vh = this.VHw; let tx = p.x + this.look, ty = p.y - 62 + (p.vy > 500 ? 50 : 0); if (boss) { tx = ((boss[0] + boss[1]) / 2) * 0.55 + p.x * 0.45; ty = p.y - 110; }
    tx = w.W * T > vw ? clamp(tx, vw / 2, w.W * T - vw / 2) : (w.W * T) / 2; ty = Math.min(ty, w.H * T - vh / 2); if (w.level.indoor) ty = Math.max(ty, vh / 2 - 60);
    this.cam.x = lerp(this.cam.x, tx, 1 - Math.exp(-dt * 7)); this.cam.y = lerp(this.cam.y, ty, 1 - Math.exp(-dt * (p.g || p.vy > 400 ? 7 : 2.6)));
    if (p.g && Math.abs(p.vx) > 230 && !p.dT && Math.random() < dt * 5) this.burst(p.x - p.dir * 14, p.y, 1, { c: '#e8dccb', k: 'puff', v: 25, life: 0.4, s: 4, g: -30 });
    if (Math.random() < dt * (this.lowfx ? 3 : 6)) { const m = this.th.mk; this.p({ x: this.cam.x + (Math.random() - 0.5) * vw, y: this.cam.y + (Math.random() - 0.5) * vh, vx: -14 + Math.random() * 10, vy: m === 'petal' ? 18 : -8, life: 4, s: 2, c: this.th.mote, k: m === 'star' ? 'twink' : m }); }
    for (const f of this.fxs) f.t += dt; this.fxs = this.fxs.filter((f) => f.t < f.life);
    this.cat.update(dt, p, this.wx(p.x), this.wy(p.y));
    for (const e of s.ents) if (isEnemy(e) && !e.gone) { let a = this.ens.get(e); if (!a) this.ens.set(e, (a = new Animator(e.k))); a.play(enemyClip(e)); const st = e.st, u = st === 'wind' || st === 'swind' || st === 'cwind' ? e.t / 0.35 : st === 'strike' ? e.t / 0.09 : st === 'rec' ? e.t / 0.5 : st === 'dead' ? e.t / (e.k === 'bat' ? 0.8 : e.k === 'cobra' ? 0.33 : 0.32) : 0; a.update(dt, { dist: e.x, u: clamp(u, 0, 0.99) }); }
  }

  // ───────── 좌표 ─────────
  wx(v) { return Math.round(v * S) - this.camX; }
  wy(v) { return Math.round(v * S) - this.camY; }
  setCam() {
    const sh = this.shake, t = this.t; const cx = this.cam.x + (sh ? Math.sin(t * 71) * sh * 0.6 : 0), cy = this.cam.y + (sh ? Math.cos(t * 83) * sh * 0.6 : 0);
    this.camX = Math.round(cx * S - this.bw / 2); this.camY = Math.round(cy * S - this.bh / 2); // 정수 픽셀 스냅: 서브픽셀 떨림 없음
    this.x0 = this.camX / S; this.y0 = this.camY / S;
  }
  // 프레임 f를 피벗이 (X,Y)에 오도록. o: dir, sx, sy, alpha, img
  spr(f, X, Y, o = {}) {
    if (!f) return; const x = this.x, d = o.dir || 1, sx = o.sx || 1, sy = o.sy || 1, img = o.img || f.img, w = Math.max(1, Math.round(f.w * sx)), h = Math.max(1, Math.round(f.h * sy)), px = Math.round(f.px * sx), py = Math.round(f.py * sy);
    if (o.alpha !== undefined) x.globalAlpha = o.alpha;
    if (d > 0) x.drawImage(img, f.x, f.y, f.w, f.h, X - px, Y - py, w, h);
    else { x.setTransform(-1, 0, 0, 1, X + px, 0); x.drawImage(img, f.x, f.y, f.w, f.h, 0, Y - py, w, h); x.setTransform(1, 0, 0, 1, 0, 0); }
    if (o.alpha !== undefined) x.globalAlpha = 1;
  }
  rect(X, Y, w, h, c) { this.x.fillStyle = c; this.x.fillRect(X, Y, w, h); }

  // ───────── 배경 ─────────
  bgFor(name) {
    const k = THEME_KEY[name], got = this.bgs[name]; if (got && got.ver === REG.ver) return got;
    const th = THEMES[name], real = REG.bgs[k] || [], o = { ver: REG.ver, L: [] };
    if (real[0]) { o.L = real.map((img, i) => img && { img, f: [0, 0.08, 0.22, 0.42][i] ?? 0.5, vy: [0, 0.04, 0.1, 0.18][i] ?? 0.2, spec: 1, bottom: this.bottomColor(img) }).filter(Boolean); }
    else { o.sky = skyPx(th, this.bw, Math.max(this.bh, PX.H)); o.L = got?.old || []; if (!o.L.length) this.bakeLayers(name, o); }
    return (this.bgs[name] = o);
  }
  bottomColor(img) { const c = mkc(1, 1), x = c.getContext('2d'); x.drawImage(img, 0, img.height - 1, 1, 1, 0, 0, 1, 1); const d = x.getImageData(0, 0, 1, 1).data; return d[3] > 200 ? `rgb(${d[0]},${d[1]},${d[2]})` : null; }
  // 플레이스홀더 원경: 기존 벡터 원경을 픽셀 밀도로 그려 굳힌다(한 장씩 나눠서 — 장 시작 때 멈춤 방지)
  bakeLayers(name, o) {
    o.L = []; o.old = o.L; const th = THEMES[name], todo = paintLayers(name, th, S); let i = 0;
    const step = () => { if (i >= todo.length || this.bgs[name] !== o) return; const L = todo[i++]; if (L.c.width > 1) pixelize(L.c, { share: 0.01, alpha: 140 }); o.L.push({ img: L.c, f: L.f, vy: L.vy, legacy: 1 }); setTimeout(step, 0); };
    setTimeout(step, 0);
  }
  backdrop(camX, camY) {
    const x = this.x, B = this.bgFor(this.name), W = this.bw, H = this.bh; x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    if (B.sky) x.drawImage(B.sky, 0, 0, W, H, 0, 0, W, H);
    for (const L of B.L) {
      const img = L.img, iw = img.width;
      if (L.spec) { // STYLE_BIBLE 1-5: 640×360, 가로 심리스. 바닥이 화면 바닥에 닿는 것이 기준(카메라가 위로 가면 천천히 내려간다)
        const ref = this.w ? this.w.H * T - VH / 2 : 480, y = H - img.height + Math.round(Math.max(0, ref - camY) * S * L.vy), ox = -((Math.round(camX * S * L.f) % iw) + iw) % iw;
        if (L.f === 0) { const X0 = Math.round((W - iw) / 2), Y0 = H - img.height; if (Y0 > 0) x.drawImage(img, 0, 0, iw, 1, X0, 0, iw, Y0); x.drawImage(img, X0, Y0); if (X0 > 0) { x.setTransform(-1, 0, 0, 1, X0 * 2, 0); x.drawImage(img, X0, Y0); x.drawImage(img, 0, 0, iw, 1, X0, 0, iw, Math.max(0, Y0)); x.setTransform(-1, 0, 0, 1, (X0 + iw) * 2, 0); x.drawImage(img, X0 + iw, Y0); x.drawImage(img, 0, 0, iw, 1, X0 + iw, 0, iw, Math.max(0, Y0)); x.setTransform(1, 0, 0, 1, 0, 0); } continue; } // L0: 가운데 두고 넓은 화면은 좌우 거울 반복(이음매 없음)
        for (let X = ox; X < W; X += iw) x.drawImage(img, X, y); if (L.bottom && y + img.height < H) this.rect(0, y + img.height, W, H - y - img.height, L.bottom);
      } else { // 옛 원경(1500×900 월드 단위)을 같은 규칙으로
        const lw = Math.round(LAYER.w * S), oy = Math.round((VH - 90 - LAYER.base + (520 - camY) * L.vy) * S) + (H - PX.H), ox = -((Math.round(camX * S * L.f) % lw) + lw) % lw;
        for (let X = ox; X < W; X += lw) x.drawImage(img, X, oy);
      }
    }
  }

  // ───────── 타일 (STYLE_BIBLE 2-4 타일셋, 4비트 오토타일) ─────────
  tileset() { return REG.tiles[THEME_KEY[this.name]] || bakeTiles(this.name); }
  chunk(cx, cy) {
    const key = cx + ',' + cy; let c = this.chunks.get(key); if (c) { this.chunks.delete(key); this.chunks.set(key, c); return c; }
    const Z = PX.TILE, w = this.w, TS = this.tileset(), N = CH * Z; c = mkc(N, N); const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    const t = (n, X, Y) => { const r = TS.tiles[n]; if (r) x.drawImage(TS.img, r.x, r.y, r.w, r.h, X, Y, Z, Z); return !!r; };
    const sol = (a, b) => { if (b < 0) return w.level.indoor ? 1 : 0; const v = w.tile(a, Math.min(b, w.H - 1)); return v === 1 || v === 3; };
    const deep = this.deepPat(TS);
    for (let j = 0; j < CH; j++) for (let i = 0; i < CH; i++) {
      const tx = cx * CH + i, ty = cy * CH + j, X = i * Z, Y = j * Z; if (tx < 0 || tx >= w.W) continue;
      const v = ty < 0 ? (w.level.indoor ? 1 : 0) : ty >= w.H ? (sol(tx, ty) ? 1 : 0) : w.tile(tx, ty);
      if (v === 2) { const l = w.tile(tx - 1, ty) !== 2, r = w.tile(tx + 1, ty) !== 2; t(l && !r ? 'platform_l' : r && !l ? 'platform_r' : 'platform_m', X, Y); continue; }
      if (v !== 1 && v !== 3) { // 빈 칸: 아래가 땅이면 가끔 바닥 장식
        if (ty >= 0 && ty < w.H - 1 && sol(tx, ty + 1) && !sol(tx, ty) && hash2(tx * 7 + 3, ty * 11 + 13) > 0.8 && '.*'.includes(w.level.map[ty]?.[tx] ?? '.')) t('decor_' + Math.floor(hash2(tx, ty + 6) * 4), X, Y);
        continue;
      }
      const m = (sol(tx, ty - 1) ? 1 : 0) | (sol(tx + 1, ty) ? 2 : 0) | (sol(tx, ty + 1) ? 4 : 0) | (sol(tx - 1, ty) ? 8 : 0);
      if (v === 3 && (!(m & 8) || !(m & 2))) { const pos = w.tile(tx, ty - 1) !== 3 ? 'top' : w.tile(tx, ty + 1) !== 3 ? 'bot' : 'mid'; if (t(`scratch_${!(m & 8) ? 'l' : 'r'}_${pos}`, X, Y)) continue; }
      if (m === 15 && hash2(tx, ty) > 0.78) t('solid_var_' + Math.floor(hash2(ty, tx) * 4), X, Y); else t('solid_' + m, X, Y);
      if (m === 15 && !TS.real) { let d = 3; out: for (let r = 1; r < 3; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.max(Math.abs(a), Math.abs(b)) === r && !sol(tx + a, ty + b)) { d = r; break out; } if (d >= 2) x.drawImage(deep[d === 2 ? 0 : 1], X, Y); }
    }
    this.chunks.set(key, c); if (this.chunks.size > 40) this.chunks.delete(this.chunks.keys().next().value); return c;
  }
  // 땅속 깊은 곳: 2×2 체커 / Bayer 디더 그림자 (STYLE_BIBLE 1-4)
  deepPat(TS) {
    if (TS.deep) return TS.deep; const Z = PX.TILE, col = TS.real ? '#285452' : '#241926';
    TS.deep = [0.25, 0.5].map((a) => { const c = mkc(Z, Z), x = c.getContext('2d'); x.fillStyle = col; x.globalAlpha = 0.35; for (let y = 0; y < Z; y++) for (let X = 0; X < Z; X++) { const b = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5][(y % 4) * 4 + (X % 4)] / 16; if (b < a) x.fillRect(X, y, 1, 1); } return c; });
    return TS.deep;
  }

  // ───────── 장면 그리기 ─────────
  render(w, rew) {
    const x = this.x, s = w.s, p = s.p, t = this.t; this.setCam(); this.backdrop(this.cam.x, this.cam.y);
    const W = this.bw, H = this.bh, x0 = this.x0, y0 = this.y0, vw = W / S, vh = H / S, on = (a, b, m = 80) => a > x0 - m && a < x0 + vw + m && b > y0 - m - 100 && b < y0 + vh + m + 100;
    for (const q of w.torches) if (on(q.x, q.y, 220)) { this.glow(q.x, q.y - 50, 60, this.th.warm); { const f = this.pf('torch', t); this.spr(f, this.wx(q.x), this.wy(f?.real ? q.y - 72 : q.y)); } }
    for (const e of s.ents) if (on(e.x, e.y)) this.entBack(e, t);
    const Z = PX.TILE, N = CH * Z; for (let cy = Math.floor(this.camY / N); cy <= Math.floor((this.camY + H) / N); cy++) for (let cx = Math.floor(this.camX / N); cx <= Math.floor((this.camX + W) / N); cx++) if (cx >= 0 && cx * CH < w.W && cy * CH < w.H + 8 && (cy >= 0 || w.level.indoor)) x.drawImage(this.chunk(cx, cy), cx * N - this.camX, cy * N - this.camY);
    for (const e of s.ents) if (on(e.x, e.y, 120)) this.entFront(e, t);
    for (const m of w.movers) { const [mx, my] = w.moverPos(m, s.t); this.carpet(mx, my, m.w * T, t); }
    for (const e of s.ents) if (on(e.x, e.y)) this.item(e, t);
    if (s.bossOn && w.level.meta.arena) { const bx = this.wx(w.level.meta.arena[0]); for (let i = 0; i < 9; i++) { x.globalAlpha = 0.35 + Math.sin(t * 4 + i) * 0.2; x.drawImage(glowPx(22, '#c060ff'), bx - 22 + Math.round(Math.sin(t * 2 + i * 2) * 5), this.wy(w.level.up * T - 40 - i * 46) - 22); } x.globalAlpha = 1; }
    for (const e of s.ents) if (isEnemy(e) && !e.gone && on(e.x, e.y)) this.enemy(e, t);
    this.shadowCat(w, t);
    for (const g of this.ghosts) { const u = g.t / (g.rew ? 0.5 : 0.24); this.spr(g.f, this.wx(g.x), this.wy(g.y), { dir: g.d, img: variant(g.f.img, g.rew ? 'sil_cyan' : 'sil_pink', solid(g.rew ? '#7EE8FA' : '#FF6B8B')), alpha: (1 - u) * 0.45 }); }
    if (!(p.dead && p.dk === 'fall')) this.drawCat(p, t);
    if (p.gT >= 0) { const c = p.gT < 0.2 ? '#7EE8FA' : '#3FA9D6', X = this.wx(p.x + p.dir * 8), Y = this.wy(p.y - 28); x.fillStyle = c; for (let i = -6; i <= 6; i++) { const a = (i / 6) * 0.9 + (p.dir > 0 ? 0 : Math.PI); x.fillRect(X + Math.round(Math.cos(a) * 23), Y + Math.round(Math.sin(a) * 23), 2, 2); } }
    if (p.dead && p.dk !== 'fall') { const a = clamp(p.dead * 2, 0, 0.9) * clamp(2.6 - p.dead, 0, 1); this.spr(this.pf('ghost', t), this.wx(p.x + Math.sin(t * 3) * 6), this.wy(p.y - 30 - p.dead * 46), { alpha: a }); }
    for (const q of s.pr) this.proj(q, t); this.particles(); for (const f of this.fxs) { const a = f.a.frames; this.spr(a[Math.floor(f.t * f.a.fps) % a.length], this.wx(f.x), this.wy(f.y), { dir: f.d }); } this.post(rew); this.present();
    if (p.idle > 12) for (let i = 0; i < 3; i++) { const u = (t * 0.5 + i / 3) % 1; this.ztext.push([p.x + p.dir * 24 + u * 16, p.y - 30 - u * 34, Math.sin(u * Math.PI), 8 + u * 8]); }
    this.overlay();
  }
  // 장치·아이템 프레임: 실제 시트(traps_items·fx) 이름을 먼저, 없으면 플레이스홀더 이름
  pa(name) { for (const n of ALIAS[name] || [name]) { const k = n.includes('/') ? n : 'prop/' + n, a = anim(k); if (a) return a; const f = frame(k); if (f) return { frames: [f], fps: 1, real: f.real }; } return null; }
  pf(name, t, fps) { const a = this.pa(name); if (!a) return null; return a.frames[Math.floor(t * (fps || a.fps)) % a.frames.length]; }
  glow(X, Y, r, c) { const g = glowPx(Math.round(r * S), c); this.x.drawImage(g, this.wx(X) - (g.width >> 1), this.wy(Y) - (g.height >> 1)); }
  shadowEl(X, Y, r) { const x = this.x, rx = Math.max(3, Math.round(r * S)); x.fillStyle = PX.SHADOW; x.fillRect(X - rx + 2, Y - 1, rx * 2 - 3, 3); x.fillRect(X - rx, Y, rx * 2 + 1, 1); }

  drawCat(p, t) {
    const C = this.cat, f = C.an.frame; if (!f) return; const x = this.x, d = p.dir || 1, sq = C.sq, X = this.wx(p.x) + Math.round(sq.ox * d), Y = this.wy(p.y), fit = this.outfit || OUTFITS[0], a = f.anchors;
    const blink = p.inv > 0.3 && p.hurt <= 0 && !p.dead && p.dT <= 0 && Math.sin(t * 44) > 0.2, A = p.dead ? clamp(1.3 - p.dead, 0.25, 1) : blink ? 0.4 : 1;
    const shake = this.hsMe > NOW() ? ((NOW() / 30) | 0) % 2 ? 1 : -1 : 0, Xs = X + shake;
    if (p.g) this.shadowEl(X, Y + 1, 22);
    const sw = fit.gold ? 'gold' : null, flash = p.hurt > 0.12, img = flash ? variant(f.img, 'sil_white', solid('#FFFDF7')) : swapped(f, sw), o = { dir: d, sx: sq.sx, sy: sq.sy, alpha: A };
    const lay = fit.id !== 'none' && !a.hide && !flash, id = fit.id;
    // 1) 목도리 뒤 꼬리: 실제 에셋 프레임(스프링 각도로 0~2 선택) 또는 픽셀 사슬
    if (lay && fit.scarf && !a.lowScarf) {
      const back = frame(`outfit/neck_${id}_back_0`);
      if (back && a.neck) { const ch = C.scarf.p, tip = ch.length ? Math.atan2(ch[ch.length - 1][1] - ch[0][1], Math.abs(ch[ch.length - 1][0] - ch[0][0])) : 1.5, k = tip > 1.05 ? 0 : tip > 0.5 ? 1 : 2, q = C.at(f, a.neck, Xs, Y, d); this.spr(frame(`outfit/neck_${id}_back_${k}`) || back, q[0], q[1], { dir: d, alpha: A }); }
      else if (a.neck) this.chain(C.scarf.p, [3, 3, 3, 3, 4, 4], [fit.scarf2], A, Xs - X);
    }
    // 2) 꼬리(플레이스홀더만: 실제 에셋은 본체에 꼬리가 그려져 있다)
    if (a.tail) this.chain(C.tail.p, [3, 3, 3, 3, 3, 3, 2, 2], ['#6E5E54', '#4A3F3B'], A, Xs - X, '#332928');
    // 3) 본체
    this.spr(f, Xs, Y, { ...o, img });
    // 4) 목 앞 + 머리 레이어
    if (lay && fit.scarf && a.neck) { const nf = frame(`outfit/neck_${id}_front_${a.neck.front}`) || frame(`outfit/neck_${id}_front`); if (nf) { const q = C.at(f, a.neck, Xs, Y, d); this.spr(nf, q[0], q[1], { dir: d, alpha: A }); } }
    if (lay && fit.hat && a.head) { const hf = frame('outfit/head_' + fit.hat); if (hf) { const q = C.at(f, a.head, Xs, Y, d); this.spr(hf, q[0], q[1], { dir: d, alpha: A }); } }
  }
  // 픽셀 원판을 이어 찍는 사슬(꼬리·목도리). r: 마디별 반지름, cols: 번갈이 색
  chain(P, r, cols, A, dx = 0, tip) {
    if (!P || P.length < 2) return; const x = this.x; x.globalAlpha = A; const pts = [];
    for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < 3; k++) { const u = k / 3; pts.push([Math.round(P[i][0] + (P[i + 1][0] - P[i][0]) * u) + dx, Math.round(P[i][1] + (P[i + 1][1] - P[i][1]) * u), r[Math.min(r.length - 1, i)], i]); }
    pts.push([Math.round(P[P.length - 1][0]) + dx, Math.round(P[P.length - 1][1]), r[r.length - 1] - 1, P.length - 1]);
    for (const [X, Y, R] of pts) { const c = disc(R, PX.OUTLINE); x.drawImage(c, X - R, Y - R); }
    for (const [X, Y, R, i] of pts) { const col = tip && i >= P.length - 2 ? tip : cols[i % cols.length], c = disc(R - 1, col); x.drawImage(c, X - R + 1, Y - R + 1); }
    x.globalAlpha = 1;
  }
  enemy(e, t) {
    const a = this.ens.get(e), f = a?.frame; if (!f) return; let A = 1; if (e.st === 'dead') A = e.k === 'boss' ? clamp(3 - e.t, 0, 1) : clamp((1.1 - e.t) * 1.5, 0, 1); if (e.st === 'tele') A = e.t < 0.4 ? 1 - e.t / 0.4 : (e.t - 0.4) / 0.35; A = clamp(A, 0, 1);
    let X = this.wx(e.x), Y = this.wy(e.y); const hs = this.hs; if (hs && hs.until > NOW() && Math.abs(hs.x - e.x) < 70 && Math.abs(hs.y - e.y) < 110) X += ((NOW() / 30) | 0) % 2 ? 1 : -1;
    if (e.k !== 'bat' && e.st !== 'dead') this.shadowEl(X, Y + 1, e.k === 'brute' ? 26 : e.k === 'boss' ? 23 : 16);
    // 팔레트 스왑: 맞은 순간 흰색, 공격 예비동작은 외곽선만 빨갛게
    const white = e.st === 'hurt' && e.t < 0.1, warn = ['wind', 'swind', 'cwind'].includes(e.st) && ((t * 10) | 0) % 2;
    const img = white ? variant(f.img, 'sil_white', solid('#FFFDF7')) : warn ? variant(f.img, 'warn', (r, g, b) => (r === 0x24 && g === 0x19 && b === 0x26 ? [0xff, 0x4b, 0x3c] : null)) : f.img;
    this.spr(f, X, Y, { dir: e.dir || 1, img, alpha: A });
    if (e.st === 'stun') for (let q = 0; q < 3; q++) { const an = t * 5 + q * 2.1; this.pstar(X + Math.round(Math.cos(an) * 12), Y - Math.round((e.k === 'brute' ? 96 : e.k === 'boss' ? 84 : 62) * S) + Math.round(Math.sin(an) * 3), '#FFD954'); }
    if (e.k === 'brute' && e.st !== 'patrol' && e.st !== 'dead') { const bx = X - 21, by = Y - 78; this.rect(bx, by, 42, 5, PX.OUTLINE); this.rect(bx + 1, by + 1, Math.round((40 * e.hp) / 12), 3, '#E6484E'); }
  }
  shadowCat(w, t) {
    const q = w.shadow; if (!q) return; const C = this.shCat || (this.shCat = new CatSprite()); C.update(1 / 60, q, this.wx(q.x), this.wy(q.y)); const f = C.an.frame; if (!f) return;
    this.spr(f, this.wx(q.x), this.wy(q.y), { dir: q.dir, img: swapped(f, 'shadow'), alpha: 0.88 }); if (f.anchors.tail) this.chain(C.tail.p, [3, 3, 3, 3, 3, 3, 2, 2], ['#7D56BA', '#53308C'], 0.88, 0, '#341F5E');
    if (Math.random() < 0.6) this.p({ x: q.x + (Math.random() - 0.5) * 40, y: q.y - Math.random() * 40, vy: -26, life: 0.7, s: 6, c: '#53308C', k: 'puff' });
  }

  // ───────── 장치·아이템 (플레이스홀더 프레임 또는 정수 사각형) ─────────
  entBack(e, t) {
    const X = this.wx(e.x), Y = this.wy(e.y), x = this.x;
    if (e.k === 'exit') { this.glow(e.x, e.y - 50, 110, this.th.warm); this.spr(this.pf('exit', t), X, Y); if (Math.random() < 0.2) this.p({ x: e.x + (Math.random() - 0.5) * 60, y: e.y - Math.random() * 60, vy: -30, life: 1, s: 3, c: '#fff3c8', k: 'star' }); }
    if (e.k === 'chomp') { x.fillStyle = 'rgba(255,120,140,.16)'; x.fillRect(X - 10, Y, 20, this.wy(e.y2) - Y); }
    if (e.k === 'cp') this.glow(e.x, e.y - 16, e.on ? 70 : 40, e.on ? '#FFB3C6' : '#A8B8FF');
    if ((e.k === 'gold' || e.k === 'heart') && !e.got) this.glow(e.x, e.y, 60, e.k === 'gold' ? '#FFD954' : '#FF6B8B');
    if (e.k === 'spike' && e.o > 0.02) { const a = this.pa('spike'); if (a) { const n = a.frames.length; this.spr(a.frames[clamp(Math.ceil(e.o * n) - 1, 0, n - 1)], X, Y); } }
    if (e.k === 'gate' && frame('prop/gate_mid')) { // 철문: 가운데 타일을 세로로 잇고 끝에 마개
      const b = this.wy(e.y2 - (e.y2 - e.y) * e.o), m = frame('prop/gate_mid'), c = frame('prop/gate_cap'), x = this.x; x.save(); x.beginPath(); x.rect(X - 16, Y, 32, this.wy(e.y2) - Y + 2); x.clip();
      for (let y = b - 32 - (c ? 32 : 0); y > Y - 32; y -= 32) x.drawImage(m.img, m.x, m.y, 32, 32, X - 16, y, 32, 32); if (c) x.drawImage(c.img, c.x, c.y, 32, 32, X - 16, b - 32, 32, 32); x.restore();
    } else if (e.k === 'gate') { // 분홍 철문: 정수 사각형
      const b = this.wy(e.y2 - (e.y2 - e.y) * e.o), top = Y - 7; for (const a of [-7, 0, 7]) { this.rect(X + a - 3, top, 6, b - top - 5, PX.OUTLINE); this.rect(X + a - 2, top, 4, b - top - 6, '#FF8FA8'); this.rect(X + a - 2, top, 1, b - top - 6, '#FFB3C6'); this.rect(X + a - 1, b - 6, 2, 4, '#C9365E'); }
      for (let y = b - 11; y > Y; y -= 17) { this.rect(X - 11, y, 22, 5, PX.OUTLINE); this.rect(X - 10, y + 1, 20, 3, '#FFF6E6'); }
    }
  }
  entFront(e, t) {
    const X = this.wx(e.x), Y = this.wy(e.y);
    if (e.k === 'plate') this.spr(this.pf('plate_' + (e.on ? 1 : 0), 0), X, Y);
    if (e.k === 'loose' && e.st < 3) { const TS = this.tileset(), r = TS.tiles['loose_' + (e.st === 1 ? 1 : 0)]; if (r) { const j = e.st === 1 ? Math.round(Math.sin(t * 70)) : 0; this.x.globalAlpha = e.st === 2 ? clamp(1.6 - e.t, 0, 1) : 1; this.x.drawImage(TS.img, r.x, r.y, r.w, r.h, X - 16 + j, this.wy(e.y + e.fy), 32, 32); this.x.globalAlpha = 1; } }
    if (e.k === 'chomp' && frame('prop/chomp_top')) { // 덥석 집게: 턱 스프라이트 + 맨 윗줄/아랫줄을 늘려 채움
      const Y2 = this.wy(e.y2), H = Y2 - Y, mid = Y + Math.round(H * 0.52), op = Math.round((1 - e.c) * (H * 0.5 - 5) * 0.92), a = frame('prop/chomp_top'), b = frame('prop/chomp_bot'), x = this.x, t1 = mid - op, b1 = mid + op;
      if (t1 - 32 > Y) x.drawImage(a.img, a.x, a.y, 32, 1, X - 16, Y, 32, t1 - 32 - Y); x.drawImage(a.img, a.x, a.y, 32, 32, X - 16, t1 - 32, 32, 32);
      if (b1 + 32 < Y2) x.drawImage(b.img, b.x, b.y + 31, 32, 1, X - 16, b1 + 32, 32, Y2 - b1 - 32); x.drawImage(b.img, b.x, b.y, 32, 32, X - 16, b1, 32, 32);
    } else if (e.k === 'chomp') { // 덥석 집게
      const Y2 = this.wy(e.y2), H = Y2 - Y, mid = Y + Math.round(H * 0.52), op = Math.round((1 - e.c) * (H * 0.5 - 5) * 0.92);
      const jaw = (yy, d) => { const a = d > 0 ? Y : yy, b = d > 0 ? yy : Y2; this.rect(X - 10, a, 20, b - a, PX.OUTLINE); this.rect(X - 9, a, 18, b - a, '#6fb7e0'); this.rect(X - 9, a, 4, b - a, '#a9dcf7'); for (let i = 0; i < 3; i++) for (let k = 0; k < 7; k++) { const w2 = Math.max(0, 3 - Math.floor(k / 2)); this.rect(X - 9 + i * 6 + 3 - w2, yy + d * k, w2 * 2, 1, k === 6 ? PX.OUTLINE : '#FFFDF7'); } this.rect(X - 9, yy - (d > 0 ? 3 : 0), 18, 3, '#FF6B8B'); };
      jaw(mid - op, 1); jaw(mid + op, -1);
    }
    if (e.k === 'pend') { // 줄은 정수 점으로, 밤송이는 프레임
      const L = T * 3.3 - 6, bx = e.x + (e.px - e.x) / Math.hypot(e.px - e.x, e.py - e.y || 1) * L, by = e.y + (e.py - e.y) / Math.hypot(e.px - e.x, e.py - e.y || 1) * L, X2 = this.wx(bx), Y2 = this.wy(by), n = Math.max(Math.abs(X2 - X), Math.abs(Y2 - Y));
      for (let i = 0; i <= n; i++) { const a = Math.round(X + ((X2 - X) * i) / n), b = Math.round(Y + ((Y2 - Y) * i) / n); this.rect(a - 1, b, 3, 1, PX.OUTLINE); this.rect(a, b, 1, 1, '#e0a868'); }
      this.spr(this.pf('burr', 0), X2, Y2); const pa = frame('prop/pend_anchor'); if (pa) this.spr(pa, X, Y); else { this.x.drawImage(disc(4, PX.OUTLINE), X - 4, Y - 4); this.x.drawImage(disc(3, '#FF6B8B'), X - 3, Y - 3); }
    }
    if (e.k === 'dart' && anim('prop/sharpener')) { const warm = clamp((e.t - 1.3) / 0.6, 0, 1), a = anim('prop/sharpener').frames, n = a.length, i = warm > 0 ? Math.min(n - 1, (n >> 1) + ((this.t * 20) | 0) % Math.max(1, n - (n >> 1))) : ((this.t * 4) | 0) % Math.max(1, n >> 1), sh = warm > 0 && ((this.t * 30) | 0) % 2 ? 1 : 0; this.spr(a[i], X + e.dir * 24, Y + sh, { dir: e.dir }); }
    else if (e.k === 'dart') { const warm = clamp((e.t - 1.3) / 0.6, 0, 1), f = warm > 0 ? this.pf('dartgun_warm', warm > 0.5 ? 1 : 0, 1) : this.pf('dartgun', t); const a = warm > 0 ? anim('prop/dartgun_warm')?.frames[warm > 0.5 ? 1 : 0] : f; const sh = warm > 0 && ((this.t * 30) | 0) % 2 ? 1 : 0; this.spr(a, X, Y + sh, { dir: e.dir }); }
    if (e.k === 'cp') this.spr(this.pf('cp_' + (e.on ? 'on' : 'off'), t), X, Y);
  }
  item(e, t) {
    if (e.got || !['bell', 'churu', 'gold', 'heart'].includes(e.k)) return; const b = Math.round(Math.sin(t * 3 + e.x * 0.02) * 2), X = this.wx(e.x), Y = this.wy(e.y) + b, A = e.old ? 0.45 : 1;
    if (e.k === 'bell') { this.x.globalAlpha = 0.8 * A; this.x.drawImage(glowPx(9, '#ffffff'), X - 9, Y - 9); this.x.globalAlpha = 1; this.spr(this.pf('bell', t + e.x * 0.01), X, Y, { alpha: A }); return; }
    const f = this.pf(e.k, t); if (f?.real) { const cy = Y - (e.k === 'churu' ? Math.round(20 * S) : 0); this.x.globalAlpha = A; this.x.drawImage(f.img, f.x, f.y, f.w, f.h, X - (f.w >> 1), cy - (f.h >> 1), f.w, f.h); this.x.globalAlpha = 1; } else this.spr(f, X, Y, { alpha: A }); if (e.k === 'gold' && !e.old && Math.random() < 0.08) this.p({ x: e.x + (Math.random() - 0.5) * 34, y: e.y + (Math.random() - 0.5) * 34, vy: -14, life: 0.7, s: 3, c: '#FFF3B0', k: 'star' });
  }
  carpet(MX, MY, Wd, t) { // 날아다니는 이불: 출렁이는 정수 기둥
    if (anim('prop/blanket_m')) { const n = Math.max(2, Math.round((Wd * S) / 32)), X0 = this.wx(MX + Wd / 2) - n * 16, Y0 = this.wy(MY); for (let i = 0; i < n; i++) { const k = i === 0 ? 'l' : i === n - 1 ? 'r' : 'm', a = anim('prop/blanket_' + k).frames, f = a[((t * 6) | 0) % a.length], dy = Math.round(Math.sin(t * 5 - i * 1.2) * 1.5 * ((i + 1) / n)); this.x.drawImage(f.img, f.x, f.y, f.w, f.h, X0 + i * 32, Y0 - f.py + dy + 3, f.w, f.h); } if (Math.random() < 0.25) this.p({ x: MX + Math.random() * Wd, y: MY + 8, vy: 30, life: 0.7, s: 2.4, c: '#ffffff', k: 'star' }); return; }
    const X0 = this.wx(MX - 6), Y0 = this.wy(MY), w = Math.round((Wd + 12) * S); for (let i = 0; i < w; i += 2) { const u = i / w, dy = Math.round(Math.sin(t * 5 - u * 9) * 2 * (u + 0.15)); this.rect(X0 + i, Y0 + dy - 1, 2, 9, PX.OUTLINE); this.rect(X0 + i, Y0 + dy, 2, 3, '#FFF6E6'); this.rect(X0 + i, Y0 + dy + 3, 2, 4, '#89CFC0'); if ((i >> 1) % 4 === 1) this.rect(X0 + i, Y0 + dy + 4, 2, 2, '#FF8FA8'); }
    if (Math.random() < 0.25) this.p({ x: MX + Math.random() * Wd, y: MY + 8, vy: 30, life: 0.7, s: 2.4, c: '#ffffff', k: 'star' });
  }
  proj(q, t) {
    const X = this.wx(q.x), Y = this.wy(q.y), x = this.x;
    if (q.k === 'dart') { const c = Math.abs(Math.round(q.y / 48)) % 4; if (q.sx !== undefined && !q.own) { x.save(); x.beginPath(); const sx = this.wx(q.sx); q.vx > 0 ? x.rect(sx, Y - 30, 4000, 60) : x.rect(sx - 4000, Y - 30, 4000, 60); x.clip(); } this.spr(this.pf('pencil_' + c, 0), X, Y, { dir: q.vx < 0 ? -1 : 1 }); if (q.sx !== undefined && !q.own) x.restore(); }
    if (q.k === 'venom' || q.k === 'orb') { const c = q.k === 'orb' ? (q.own ? '#7EE8FA' : '#FF6B8B') : '#a6e05a'; this.glow(q.x, q.y, q.k === 'orb' ? 34 : 20, c); this.spr(this.pf(q.k === 'orb' ? (q.own ? 'orb_own' : 'orb') : 'venom', t), X, Y, { dir: q.vx < 0 ? -1 : 1 }); if (Math.random() < 0.6) this.p({ x: q.x, y: q.y, vx: -q.vx * 0.1, vy: -q.vy * 0.1, life: 0.35, s: 3, c }); }
    if (q.k === 'wave' && anim('fx/fx_wave')) { this.spr(this.pf('fx/fx_wave', q.t), X, Y, { dir: q.vx < 0 ? -1 : 1 }); }
    else if (q.k === 'wave') { const g = Math.round(Math.sin(q.t * 30) * 2), d = Math.sign(q.vx) || 1; for (let i = -16; i <= 16; i++) { const h = Math.round((1 - (i / 16) ** 2) * (24 + g)) + (i * d > 0 ? 4 : 0); this.rect(X + i, Y - h - 1, 1, h + 1, PX.OUTLINE); this.rect(X + i, Y - h, 1, h, i * d > 8 ? '#FFF3B0' : '#E09B2D'); } if (Math.random() < 0.6) this.p({ x: q.x, y: q.y, vy: -90, vx: (Math.random() - 0.5) * 80, g: 300, life: 0.4, s: 3, c: '#E09B2D' }); }
    if (q.k === 'pillar' && anim('fx/fx_pillar')) { if (q.t < 0) return; if (q.t < 0.75) this.spr(this.pf('fx/fx_pillar_warn', q.t), X, Y, { alpha: 0.4 + (q.t / 0.75) * 0.5 }); else { const a = anim('fx/fx_pillar').frames; this.spr(a[Math.min(a.length - 1, Math.floor(((q.t - 0.75) / 0.6) * a.length))], X, Y); } }
    else if (q.k === 'pillar') { if (q.t < 0) return; if (q.t < 0.75) { const a = q.t / 0.75; x.fillStyle = `rgba(255,120,80,${0.15 + a * 0.3})`; x.fillRect(X - 17, Y - 127, 34, 127); this.rect(X - Math.round(17 * a), Y - 2, Math.round(34 * a), 2, '#FFB87D'); } else { const u = q.t - 0.75, h = Math.round(133 * Math.min(1, u / 0.08) * clamp((0.6 - u) / 0.25, 0, 1)); this.rect(X - 18, Y - h, 36, h, PX.OUTLINE); this.rect(X - 17, Y - h + 1, 34, h - 1, '#E09B2D'); this.rect(X - 9, Y - h + 1, 10, h - 1, '#FFF3B0'); this.rect(X + 9, Y - h + 1, 6, h - 1, '#9E5E1A'); } }
  }
  pstar(X, Y, c) { this.rect(X - 1, Y, 3, 1, c); this.rect(X, Y - 1, 1, 3, c); }
  star(X, Y, r, c) { this.pstar(this.wx(X), this.wy(Y), c); }
  particles() {
    const x = this.x;
    for (const q of this.parts) {
      if ((q.k === 'claw' || q.k === 'pow') && this.fxOn) continue; const u = q.t / q.life, f = 1 - u, X = this.wx(q.x), Y = this.wy(q.y), r = Math.max(1, Math.round(q.s * S * f)); x.globalAlpha = clamp(f * 1.4, 0, 1);
      switch (q.k) {
        case 'dot': case 'box': this.rect(X - (r >> 1), Y - (r >> 1), r, r, q.c); break;
        case 'mote': x.globalAlpha = Math.sin(u * Math.PI) * 0.7; this.rect(X, Y, 1, 1, q.c); break;
        case 'petal': x.globalAlpha = Math.sin(u * Math.PI) * 0.8; this.rect(this.wx(q.x + Math.sin(q.t * 2 + q.s) * 12), Y, Math.sin(q.t * 3) > 0 ? 2 : 1, 1, q.c); break;
        case 'puff': x.globalAlpha = f * 0.6; { const R = Math.max(1, Math.round(q.s * S * (0.6 + u))); x.drawImage(disc(R, q.c), X - R, Y - R); } break;
        case 'twink': x.globalAlpha = Math.sin(u * Math.PI); this.pstar(X, Y, q.c); break;
        case 'star': if (q.s * f > 2.5) this.pstar(X, Y, q.c); else this.rect(X, Y, 1, 1, q.c); break;
        case 'line': { const n = Math.max(1, Math.round(Math.hypot(q.vx, q.vy) * 0.05 * S)); for (let i = 0; i < n; i++) this.rect(X - Math.round((q.vx / Math.hypot(q.vx, q.vy || 1)) * i), Y - Math.round((q.vy / Math.hypot(q.vx || 1, q.vy)) * i), 1, 1, q.c); break; }
        case 'heart': this.rect(X - 2, Y - 1, 2, 2, q.c); this.rect(X + 1, Y - 1, 2, 2, q.c); this.rect(X - 1, Y + 1, 3, 1, q.c); this.rect(X, Y + 2, 1, 1, q.c); break;
        case 'ring': { const R = Math.round(q.s * S * Math.sqrt(u)), n = Math.max(8, R * 2); x.fillStyle = q.c; for (let i = 0; i < n; i++) { const a = (i / n) * TAU; x.fillRect(X + Math.round(Math.cos(a) * R), Y + Math.round(Math.sin(a) * R), f > 0.5 ? 2 : 1, f > 0.5 ? 2 : 1); } break; }
        case 'pow': { const R = Math.round(q.s * S * (0.5 + u * 0.6)); x.fillStyle = q.c; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + q.x, L = i % 2 ? R * 0.5 : R; for (let k = 2; k < L; k++) x.fillRect(X + Math.round(Math.cos(a) * k), Y + Math.round(Math.sin(a) * k), 1, 1); } break; }
        case 'glint': { const R = Math.round(q.s * S * Math.sin(u * Math.PI)); this.rect(X - R, Y, R * 2 + 1, 1, q.c); this.rect(X, Y - R, 1, R * 2 + 1, q.c); break; }
        case 'claw': { const R = q.s === 4 ? 29 : 23, a0 = q.s === 4 ? -2.6 + u * 4 : -1.5 + u * 1.4, sy = q.s === 2 ? -1 : 1; x.fillStyle = '#FFFDF7'; for (let i = 0; i < 3; i++) { const rr = R - 7 + i * 6, w2 = q.s === 3 ? 2 : 1; for (let k = 0; k <= 12; k++) { const a = a0 + ((1.5 + u * 0.6) * k) / 12; x.fillRect(X + q.d * Math.round(-9 + Math.cos(a) * rr), Y + sy * Math.round(Math.sin(a) * rr), w2, w2); } } break; }
      }
    }
    x.globalAlpha = 1;
  }
  fore() {}
  post(rew) {
    const x = this.x, W = this.bw, H = this.bh; x.setTransform(1, 0, 0, 1, 0, 0);
    if (this.flash > 0) { x.fillStyle = `rgba(255,250,220,${this.flash * 0.5})`; x.fillRect(0, 0, W, H); } if (this.flash < 0) { x.fillStyle = `rgba(200,20,30,${-this.flash * 0.35})`; x.fillRect(0, 0, W, H); }
    if (this.rewindFx > 0.02) { // 시간 되감기: 보라 25% + 픽셀 스캔라인
      const r = this.rewindFx; x.globalAlpha = r * 0.25; x.fillStyle = '#53308C'; x.fillRect(0, 0, W, H); x.globalAlpha = r * 0.18; x.fillStyle = '#D4B3FF'; for (let y = ((this.t * 60) | 0) % 3; y < H; y += 3) x.fillRect(0, y, W, 1);
      x.globalAlpha = r * 0.5; for (let i = 0; i < 6; i++) { const y = Math.round((((i / 6 - this.t * 0.9) % 1) + 1) % 1 * H); x.fillStyle = i % 2 ? '#7EE8FA' : '#FFB3C6'; x.fillRect(0, y, W, 1 + (i % 3)); } x.globalAlpha = 1;
    }
  }
  // 버퍼 → 화면 (정수 배율 nearest, 아니면 정수 확대 후 부드럽게 축소)
  present() {
    const o = this.out, b = this.buf; o.setTransform(1, 0, 0, 1, 0, 0);
    if (this.cheap) { o.drawImage(b, 0, 0); return; }
    if (this.ox > 0 || this.oy > 0) { o.fillStyle = '#241926'; o.fillRect(0, 0, this.cv.width, this.cv.height); }
    if (this.mid) { const K = this.midK, m = this.mid.getContext('2d'); m.imageSmoothingEnabled = false; m.drawImage(b, 0, 0, b.width * K, b.height * K); o.imageSmoothingEnabled = true; o.imageSmoothingQuality = 'high'; o.drawImage(this.mid, this.ox, this.oy, b.width * this.k, b.height * this.k); }
    else { o.imageSmoothingEnabled = false; o.drawImage(b, this.ox, this.oy, b.width * this.k, b.height * this.k); }
  }
  // 떠오르는 글자는 화면 해상도로 또렷하게 (한글 픽셀 폰트가 들어오면 버퍼로 옮긴다)
  overlay() {
    const o = this.out, k = this.k, sc = (S * k), ox = this.ox, oy = this.oy;
    o.textAlign = 'center'; o.lineJoin = 'round';
    for (const q of this.texts) { const u = q.t / 0.95, s = q.z * (u < 0.15 ? lerp(0.4, 1.2, u / 0.15) : lerp(1.2, 1, clamp((u - 0.15) * 5, 0, 1))); o.setTransform(sc * s, 0, 0, sc * s, ox + (Math.round(q.x * S) - this.camX) * k, oy + (Math.round((q.y - u * 20) * S) - this.camY) * k); o.globalAlpha = u > 0.7 ? (1 - u) / 0.3 : 1; o.font = '20px Jua, sans-serif'; o.lineWidth = 5; o.strokeStyle = '#241926'; o.strokeText(q.s, 0, 0); o.fillStyle = q.c; o.fillText(q.s, 0, 0); }
    for (const [X, Y, a, sz] of this.ztext) { o.setTransform(sc, 0, 0, sc, ox + (Math.round(X * S) - this.camX) * k, oy + (Math.round(Y * S) - this.camY) * k); o.globalAlpha = a; o.font = `${sz}px Jua, sans-serif`; o.fillStyle = '#7d6bb0'; o.fillText('z', 0, 0); }
    this.ztext.length = 0; o.globalAlpha = 1; o.setTransform(1, 0, 0, 1, 0, 0);
  }
  get ztext() { return this._z || (this._z = []); }

  // ───────── 타이틀 / 이야기 장면 ─────────
  title(dt, t) {
    this.setTheme('hills'); this.t += dt; this.w = null; const x = this.x, W = this.bw, H = this.bh; this.camX = 0; this.camY = 0; this.backdrop(t * 26, 480);
    const cx = Math.round(W > 760 * S ? W * 0.7 : W * 0.5), cy = Math.round(H * (W > 760 * S ? 0.87 : 0.92));
    // 방석
    for (const [r, c] of [[0, '#241926'], [1, '#468A7E'], [2, '#89CFC0']]) { const rx = 100 - r, ry = 20 - r; for (let y = -ry; y <= ry; y++) { const w2 = Math.round(rx * Math.sqrt(1 - (y / ry) ** 2)); this.rect(cx - w2, cy + 10 + y - r * 3, w2 * 2, 1, c); } }
    for (let i = 0; i < 24; i++) { const a = cx - 80 + Math.round(hash2(i, 1) * 160), b = cy + 2 + Math.round(hash2(i, 2) * 14); this.rect(a, b, 2, 2, ['#FF8FA8', '#A8B8FF', '#FFE07D'][i % 3]); }
    this.rect(cx - 101, cy - 2, 202, 3, '#FFF6E6');
    this.catStill(x, 'sit', cx, cy, 2, W > 760 * S ? -1 : 1, this.outfit || OUTFITS[0]);
    if (Math.random() < dt * 8) this.p({ x: Math.random() * this.VW, y: VH * 0.5 + Math.random() * VH * 0.5, vx: -8, vy: -14, life: 5, s: 1.8, c: '#ffffff', k: 'petal' }); this.tick(dt); this.particles(); this.post(); this.present();
  }
  // 정지 꾸꾸(타이틀·옷장·이야기 장면): 본체 + 의상 레이어를 정수 배율 z로. ctx는 버퍼 또는 다른 캔버스
  catStill(x, clip, X, Y, z, dir, fit, sw) {
    const a = anim('kkukku/' + clip) || anim('kkukku/idle'), f = a?.frames[0]; if (!f) return false; const A = f.anchors, lay = fit && fit.id !== 'none' && !A.hide && !sw;
    const put = (g, q) => { if (!g || !q) return; const ax = X + dir * (q.x - f.px) * z, ay = Y + (q.y - f.py) * z; if (dir > 0) x.drawImage(g.img, g.x, g.y, g.w, g.h, ax - g.px * z, ay - g.py * z, g.w * z, g.h * z); else { x.save(); x.setTransform(-1, 0, 0, 1, ax * 2, 0); x.drawImage(g.img, g.x, g.y, g.w, g.h, ax - g.px * z, ay - g.py * z, g.w * z, g.h * z); x.restore(); } };
    if (lay && fit.scarf && A.neck) put(frame(`outfit/neck_${fit.id}_back_0`), A.neck);
    put({ ...f, img: swapped(f, sw || (fit?.gold ? 'gold' : null)) }, { x: f.px, y: f.py });
    if (lay && fit.scarf && A.neck) put(frame(`outfit/neck_${fit.id}_front_${A.neck.front}`) || frame(`outfit/neck_${fit.id}_front`), A.neck);
    if (lay && fit.hat) put(frame('outfit/head_' + fit.hat), A.head); return true;
  }
  drawFit(c, fit) { const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.clearRect(0, 0, c.width, c.height); return this.catStill(x, 'sit', c.width >> 1, c.height - 8, 3, 1, fit); }
  // 이야기 장면은 아직 벡터 연출을 버퍼(픽셀 해상도)에 그린다 — 장면 일러스트 에셋이 오면 교체
  scene(id, dt, st) { this.camX = 0; this.camY = 0; this.x.setTransform(1, 0, 0, 1, 0, 0); this.x.fillStyle = '#fff0d4'; this.x.fillRect(0, 0, this.bw, this.bh); this.x.imageSmoothingEnabled = true; this.inScene = true; super.scene(id, dt, st); this.inScene = false; this.x.imageSmoothingEnabled = false; this.x.setTransform(1, 0, 0, 1, 0, 0); this.present(); }
  rimmed(i, X, Y, dir, hw, up, dn, fn, rim, alpha = 1) {
    if (this.inScene) { // 이야기 장면의 꾸꾸도 픽셀 스프라이트로 (정수 배율)
      const x = this.x, m = x.getTransform(), sh = rim === '#ff5ab0', st = (sh ? this.shRig : this.titleRig).state, clip = st === 'sleep' ? 'sleep' : st === 'sit' ? 'sit' : st === 'air' ? 'jump_fall' : 'idle';
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.imageSmoothingEnabled = false; x.globalAlpha = alpha; const ok = this.catStill(x, clip, Math.round(m.e), Math.round(m.f), Math.max(1, Math.round(m.a / S)), dir, sh ? null : this.outfit, sh ? 'shadow' : null); x.restore(); x.imageSmoothingEnabled = true; if (ok) return;
    } const x = this.x; x.save(); x.translate(X, Y); x.scale(dir, 1); x.globalAlpha = alpha; fn(x); x.restore(); x.globalAlpha = 1; } // 흰 스티커 테두리 제거
}
export { PX };
