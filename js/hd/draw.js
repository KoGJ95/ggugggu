// 안 B(손그림 HD 2x) 그리기: 컷신, 패럴랙스 배경, 지형 타일, 아이콘, 꾸꾸 스프라이트.
// 모두 에셋이 있을 때만 그리고 true 를 돌려준다 → false 면 부르는 쪽이 기존 코드 그림으로 그린다.
import { HD, frame, anim } from './sheets.js';
import { Animator } from './anim.js';
import { Squash } from './motion.js';
import { clamp, lerp, smooth } from '../util.js';

const T = 48; // world.js 의 타일 크기(1셀 = 96px 그림)
const INK = '#3D2A28';

// 그리기 품질: 손그림은 부드럽게 늘이고 줄인다 (캔버스 크기가 바뀌면 상태가 초기화되므로 그때마다 다시 켠다)
export function smoothOn(x) { x.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in x) x.imageSmoothingQuality = 'high'; }

// ───────── 컷신 (1280×720, 캔버스를 덮고 느린 켄 번스) ─────────
// W×H: 화면(월드 단위), st: 장면 시작 후 시간(엔딩은 -1 → 계속 흐르는 시간 t 사용)
export function cutscene(x, id, W, H, st, t) {
  const c = HD.cuts[id]; if (!c) return false; const im = c.img, kb = c.kb, u = smooth(clamp((st >= 0 ? st : t) / 9, 0, 1));
  const s = Math.max(W / im.naturalWidth, H / im.naturalHeight) * lerp(kb.scaleFrom ?? 1, kb.scaleTo ?? 1.04, u), w = im.naturalWidth * s, h = im.naturalHeight * s;
  // 넘치는 부분은 위쪽을 더 자른다(아래 24%는 자막 자리라 그림의 핵심이 위에 있다) — 세로로 긴 화면은 가운데
  const ox = (W - w) / 2 + (kb.dx || 0) * u * (s / 1.4), oy = (H - h) * 0.42 + (kb.dy || 0) * u * (s / 1.4);
  x.fillStyle = '#fff4e4'; x.fillRect(0, 0, W, H); x.globalAlpha = st >= 0 ? clamp(st / 0.35, 0, 1) : 1; x.drawImage(im, ox, oy, w, h); x.globalAlpha = 1;
  return { ox, oy, w, h };
}
// 컷신 위에 얹는 기존 파티클(별·하트·Z): 그림 속 위치(0~1)를 화면 좌표로 바꿔 뿌린다
const FX = { bed: { z: [0.73, 0.43], k: 'mote', at: [0.38, 0.35], c: '#fff6d8' }, grab: { k: 'star', at: [0.5, 0.6], c: ['#ffd98a', '#d08aff'] }, leap: { k: 'star', at: [0.3, 0.55], c: '#ffe9b0', vx: -260 }, mirror: { k: 'twink', at: [0.5, 0.6], c: '#e6f0ff' }, dawn: { k: 'heart', at: [0.5, 1.02], c: '#ff9fb8' } };
export function cutFx(v, id, r, dt, t) {
  const o = FX[id]; if (!o || !r) return; const x = v.x, P = (a, b) => [r.ox + a * r.w, r.oy + b * r.h];
  if (Math.random() < dt * (id === 'leap' ? 40 : 10)) { const [a, b] = P(o.at[0] + (Math.random() - 0.5) * 0.5, o.at[1] + (Math.random() - 0.5) * 0.3); v.p({ x: a, y: b, vx: o.vx || (Math.random() - 0.5) * 20, vy: o.k === 'heart' ? -50 : o.k === 'mote' ? 8 : -30, life: o.k === 'heart' ? 5 : 2.4, s: o.k === 'mote' ? 2 : 4, c: Array.isArray(o.c) ? o.c[(Math.random() * o.c.length) | 0] : o.c, k: o.k }); }
  if (o.z) { const [zx, zy] = P(...o.z); x.fillStyle = '#9b8fd0'; for (let i = 0; i < 3; i++) { const u = (t * 0.35 + i / 3) % 1; x.globalAlpha = Math.sin(u * Math.PI) * 0.9; x.font = `${14 + u * 16}px Jua, sans-serif`; x.fillText('Z', zx + u * 40, zy - u * 80); } x.globalAlpha = 1; }
}

// ───────── 패럴랙스 배경 (L0 하늘·L1 언덕·L2 구름, 가로 이음새 없음) ─────────
export function backdrop(x, theme, VW, VH, camX, camY) {
  const L = HD.bg[theme]; if (!L) return false;
  L.forEach((l, i) => {
    const im = l.img, h = VH * 1.08, w = im.naturalWidth * h / im.naturalHeight, m = (h - VH) / 2, oy = -m + clamp((480 - camY) * 0.02 * (i + 1), -m, m);
    // 이음새 없는 그림은 그대로 잇고, 아니면 한 장 걸러 좌우로 뒤집어 이음새를 감춘다
    const sx = camX * l.f; let n = Math.floor(sx / w), ox = n * w - sx;
    for (; ox < VW; ox += w, n++) { if (L.seamless === false && n % 2) { x.save(); x.translate(ox + w, oy); x.scale(-1, 1); x.drawImage(im, -0.3, 0, w + 0.6, h); x.restore(); } else x.drawImage(im, ox, oy, w + 0.6, h); }
  });
  return true;
}

// ───────── 지형 타일 (96px 그림 → 48 월드) ─────────
const DEEP = [0, 0, 0.07, 0.14, 0.2];
export function tile(x, W, theme, tx, ty) {
  const set = HD.tiles[theme]; if (!set) return false; const t = set.t, im = set.img;
  const s = (a, b) => { const v = W.tile(a, Math.min(b, W.H - 1)); return v === 1 || v === 3; }, X = tx * T, Y = ty * T, v = ty >= W.H ? (s(tx, ty) ? 1 : 0) : W.tile(tx, ty);
  const put = (n, dy = 0, half = 0, ct = 0) => { const f = t[n]; if (!f) return false; const hw = half ? f.w / 2 : f.w, sx = half > 0 ? f.x + f.w / 2 : f.x; x.drawImage(im, sx, f.y + ct, hw, f.h - ct, X + (half > 0 ? T / 2 : 0) - 0.3, Y + dy - 0.3, (half ? T / 2 : T) + 0.6, T + 0.6); return true; };
  // 한 칸짜리는 왼쪽 끝 절반 + 오른쪽 끝 절반을 이어 붙인다
  const row = (l, m, r, lo, ro, dy = 0, ct = 0) => { if (lo && ro) { put(l, dy, -1, ct); put(r, dy, 1, ct); } else put(lo ? l : ro ? r : m, dy, 0, ct); };
  if (v === 2) { row('pillow_l', 'pillow_m', 'pillow_r', W.tile(tx - 1, ty) !== 2, W.tile(tx + 1, ty) !== 2, -5); return true; }
  if (v !== 1 && v !== 3) return true;
  const up = !s(tx, ty - 1), dn = !s(tx, ty + 1), lf = !s(tx - 1, ty), rt = !s(tx + 1, ty);
  if (v === 3 && t.scratcher_mid) put(up && t.scratcher_top ? 'scratcher_top' : 'scratcher_mid');
  else if (up) row('solid_tl', 'solid_tm', 'solid_tr', lf, rt); else row('solid_ml', 'solid_mm', 'solid_mr', lf, rt, 0, 11); // 몸통 칸 위쪽의 짙은 접힘 띠(11px)는 잘라 내야 세로로 이어 붙였을 때 줄무늬가 안 생긴다
  // 깊은 곳은 접힘 음영색으로 살짝 가라앉힌다
  let d = 4; outer: for (let r = 1; r < 4; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.max(Math.abs(a), Math.abs(b)) === r && !s(tx + a, ty + b)) { d = r; break outer; }
  if (d > 1 && v !== 3) { x.fillStyle = `rgba(47,100,94,${DEEP[d]})`; x.fillRect(X, Y, T + 0.5, T + 0.5); }
  if (dn) { x.strokeStyle = INK; x.globalAlpha = 0.6; x.lineWidth = 1.6; x.lineCap = 'round'; x.beginPath(); x.moveTo(X + (lf ? 3 : 0), Y + T - 0.8); x.lineTo(X + T - (rt ? 3 : 0), Y + T - 0.8); x.stroke(); x.globalAlpha = 1; }
  return true;
}
// 타일 시트의 한 칸을 (cx, bottom) 기준으로 w 폭에 맞춰 그린다
export function tileProp(x, theme, n, cx, bottom, w = T, dy = 0) { const set = HD.tiles[theme], f = set?.t[n]; if (!f) return false; const k = w / f.w; x.drawImage(set.img, f.x, f.y, f.w, f.h, cx - w / 2, bottom - f.h * k + dy, w, f.h * k); return true; }
// 움직이는 발판(양탄자): 왼쪽 끝·가운데·오른쪽 끝을 칸마다 잇는다
export function mover(x, theme, X, Y, n) { const t = HD.tiles[theme]?.t; if (!t?.mover_m) return false; for (let i = 0; i < n; i++) { const k = n === 1 ? 'mover_m' : i === 0 ? 'mover_l' : i === n - 1 ? 'mover_r' : 'mover_m', f = t[k], set = HD.tiles[theme]; x.drawImage(set.img, f.x, f.y, f.w, f.h, X + i * T - 0.3, Y - 9, T + 0.6, T); } return true; }

// ───────── UI 아이콘 (96px) ─────────
export function icon(x, n, cx, cy, size) { const u = HD.ui, f = u?.f[n]; if (!f) return false; x.drawImage(u.img, f.x, f.y, f.w, f.h, cx - size / 2, cy - size / 2, size, size); return true; }
// DOM(HUD)용: CSS 배경 위치 (스프라이트 시트 한 줄)
export function iconCss(n) { const u = HD.ui, f = u?.f[n]; if (!f) return null; const cols = u.w / f.w, rows = u.h / f.h; return `background-image:url(${u.url});background-size:${cols * 100}% ${rows * 100}%;background-position:${cols > 1 ? (f.x / (u.w - f.w)) * 100 : 0}% ${rows > 1 ? (f.y / (u.h - f.h)) * 100 : 0}%`; }

// ───────── 꾸꾸 스프라이트 ─────────
// 꾸꾸 상태 → 클립 (bryden/pixel-art-overhaul pview.js catClip 그대로)
function catClip(p) {
  if (p.pose) return p.pose === 'air' ? 'jump_fall' : p.pose;
  if (p.dead) return 'die'; if (p.st === 'hang' || p.st === 'climb' || p.st === 'cling') return p.st;
  if (p.hurt > 0) return 'hurt'; if (p.dT > 0) return 'dash'; if (p.atk) return p.atk === 4 ? 'air_spin' : 'claw_' + p.atk;
  if (p.gT >= 0) return 'guard'; if (!p.g) return p.vy < 0 ? 'jump_up' : 'jump_fall';
  const sp = Math.abs(p.vx); if (sp > 130) return 'run'; if (sp > 8) return 'walk'; if (p.land > 0.06) return 'land';
  return p.idle > 12 ? 'sleep' : p.idle > 4 ? 'sit' : 'idle';
}
// 시트에 없는 클립은 가까운 동작으로 (안 B 시트 이름: idle·run·jump·cling·attack·hurt, 스타터는 sit·idle·run·jump)
const FB = { die: 'hurt', hurt: 'idle', hang: 'cling', climb: 'cling', cling: 'jump', dash: 'run', claw_1: 'attack', claw_2: 'attack', claw_3: 'attack', air_spin: 'attack', attack: 'run', guard: 'idle', jump_up: 'jump', jump_fall: 'jump', jump: 'run', walk: 'run', land: 'idle', sleep: 'sit', sit: 'idle' };
const has = (n) => !!frame('kkukku/' + n);
export class CatSprite {
  // sheet: 'kkukku'(게임) 또는 'kkukku_title'(타이틀 정면 앉기)
  constructor(sheet = 'kkukku') { this.sheet = sheet; this.an = new Animator(sheet, FB); this.sq = new Squash(); this.clip = 'idle'; this.tilt = 0; }
  get ready() { return this.sheet === 'kkukku' ? !!HD.cat : !!HD.catTitle; }
  // 플레이어(또는 연출용 {pose}) 상태로 클립을 고른다
  update(p, dt) {
    if (!this.ready) return; const c = (this.clip = catClip(p)); this.an.play(c, c.startsWith('claw') && c !== this.an.name);
    this.an.update(dt, { dist: p.dist || 0 }); this.sq.update(dt);
    const want = !p.g && !p.st?.match?.(/hang|climb|cling/) && !p.pose ? clamp((p.vy || 0) / 1400, -0.22, 0.22) * (p.dir || 1) : 0; this.tilt = lerp(this.tilt, want, 1 - Math.exp(-dt * 12));
  }
  // 움직임에 맞춘 스쿼시·스트레치 (스펙 3장 권장값)
  react(e) {
    switch (e.t) {
      case 'jump': this.sq.play([{ sx: 1.16, sy: 0.84, t: 0.035 }, { sx: 0.88, sy: 1.14, t: 0 }]); break;
      case 'djump': case 'leap': this.sq.play([{ sx: 0.86, sy: 1.18, t: 0 }]); break;
      case 'land': if (e.v > 200) { const a = Math.min(0.2, e.v / 3600); this.sq.play([{ sx: 1 + a, sy: 1 - a, t: 0.03 }]); } break;
      case 'dash': this.sq.play([{ sx: 0.9, sy: 1.08, t: 0.03, ox: -2 }, { sx: 1.22, sy: 0.86, t: 0 }]); break;
      case 'swipe': this.sq.play([{ sx: 0.95, sy: 1.04, t: 0.02, ox: -2 }, { sx: 1.08, sy: 0.95, t: 0, ox: 3 }]); break;
      case 'hurt': this.sq.play([{ sx: 0.86, sy: 1.12, t: 0.05 }]); break;
    }
  }
  // 점프는 상승·하강 프레임이 따로 있으면 속도로 고른다
  frame(p) {
    if (this.sheet === 'kkukku' && (this.clip === 'jump_up' || this.clip === 'jump_fall') && has('jump_up') && has('jump_fall')) return frame('kkukku/' + this.clip);
    return this.an.frame;
  }
  // (X, Y) = 발바닥, 월드 단위. k: 추가 배율(타이틀 등)
  draw(x, p, X, Y, dir, alpha = 1, k = 1) {
    const f = this.frame(p); if (!f) return false; const sq = this.sq, sc = k / (f.sc || 2), real = this.an.def?.name, wall = /hang|climb|cling/.test(this.clip) && real !== 'cling';
    x.save(); x.globalAlpha = alpha; x.translate(X + (sq.ox || 0) * dir * k, Y);
    if (wall) { x.translate(0, -26 * k); x.rotate(-Math.PI / 2 * dir); x.scale(dir * sc, sc); x.drawImage(f.img, f.x, f.y, f.w, f.h, -f.w / 2, -f.h * 0.55, f.w, f.h); } // 매달리기 그림이 아직 없으면 점프 자세를 벽 쪽으로 세운다
    else {
      let r = this.tilt; if (this.clip === 'hurt' && real !== 'hurt') r -= 0.22 * dir; if (this.clip === 'die') r -= Math.min(1.2, (p.dead || 0) * 3) * dir;
      x.rotate(r); x.scale(dir * sq.sx * sc, sq.sy * sc); x.drawImage(f.img, f.x, f.y, f.w, f.h, -f.px, -f.py, f.w, f.h);
    }
    x.restore(); return true;
  }
}

// ───────── 적 스프라이트 (시트에 있는 종류만: 1장 rat·bat …) ─────────
const ESC = { rat: 1, rat_guard: 0.9, bat: 0.8, spear: 0.95, cobra: 0.8, brute: 1.45, boss: 1.15 }; // 그림 크기 → 기존 적 크기에 맞춘 배율
// 상태 → 클립 후보 (없으면 다음 후보, 마지막은 patrol)
const ECLIP = { wind: ['wind', 'strike'], swind: ['wind', 'strike'], cwind: ['wind', 'strike'], strike: ['strike'], rec: ['rec', 'strike'], dive: ['dive', 'patrol'], hurt: ['hurt', 'patrol'], stun: ['stun', 'hurt', 'patrol'], dead: ['dead', 'hurt', 'patrol'], orbs: ['cast'], pillars: ['cast'], summon: ['cast'], intro: ['cast'], tele: ['cast'] };
// 공격 한 번(예비동작 wind → 베기 strike → 회복 rec)을 attack 클립 4프레임에 나눠 싣는다: 0 = 예비, 1~2 = 베기, 3 = 회복
const ATK = { wind: 0, swind: 0, cwind: 0, strike: 1, slam: 1, rec: 3 };
// 문지기형 칼쥐(gk)는 철모·방패 시트가 있으면 그것으로
export const enemySheet = (e) => (e.k === 'rat' && e.gk && HD.enemies.has('rat_guard') ? 'rat_guard' : e.k);
export function enemySprite(e, t) {
  const key = enemySheet(e); if (!HD.enemies.has(key)) return null; const A = (n) => anim(key + '/' + n); let a = null, i = 0;
  const atk = A('attack') || A('strike'), cast = A('cast');
  if (cast && ['orbs', 'pillars', 'summon', 'intro', 'tele'].includes(e.st)) { a = cast; i = Math.min(a.frames.length - 1, Math.floor((e.t || 0) * a.fps)); }
  else if (atk && atk.frames.length >= 4 && e.st in ATK) { a = atk; i = e.st === 'strike' || e.st === 'slam' ? 1 + Math.min(1, Math.floor((e.t || 0) / 0.05)) : ATK[e.st]; }
  else if (atk && (e.st === 'dive' || e.st === 'charge')) { a = atk; i = Math.floor(t * a.fps * 1.4 + (e.hx || 0)) % a.frames.length; } // 박쥐 급강하·대장쥐 돌진은 공격 프레임을 빠르게 돌린다
  else if (atk && e.st in ATK) { a = atk; i = Math.min(a.frames.length - 1, Math.floor((e.t || 0) * a.fps)); }
  else {
    for (const n of [...(ECLIP[e.st] || []), 'walk', 'patrol', 'idle']) { a = A(n); if (a && (n !== 'walk' || Math.abs(e.vx) > 12)) break; a = null; }
    a ||= A('patrol') || A('idle'); if (!a) return null; const n = a.frames.length;
    i = e.st === 'guard' || e.st === 'stun' || e.st === 'hurt' || e.st === 'dead' ? 0 : a.loop ? Math.floor(t * a.fps + (e.hx || 0)) % n : Math.min(n - 1, Math.floor((e.t || 0) * a.fps));
  }
  const f = a.frames[i], k = (ESC[key] || 1) / (f.sc || 2); return { f, k, up: f.py * k + 4, dn: (f.h - f.py) * k + 4, hw: (f.w / 2) * k + 4 };
}
// (0,0) = 적의 기준점(발 또는 몸 중심), 오른쪽을 향한 상태로 그린다 (방향 뒤집기는 부르는 쪽)
export function drawEnemySprite(x, e, s, t) {
  const f = s.f, mv = Math.abs(e.vx) > 12 && !['stun', 'hurt', 'dead'].includes(e.st); x.save();
  if (e.k === 'cobra') { // 숨어 있을 때(patrol)는 땅속에 반쯤 잠겼다가 솟아오른다 — 땅 위만 보이게 자른다
    const up = e.st === 'patrol' ? 0.35 : e.st === 'dead' ? Math.max(0, 1 - e.t * 3) : 1; e.hu = lerp(e.hu ?? up, up, 0.15); x.beginPath(); x.rect(-200, -400, 400, 400 + 2); x.clip(); x.translate(0, (1 - e.hu) * f.py * s.k);
    if (e.st === 'wind') x.translate(-7 * clamp(e.t * 3, 0, 1), 0);
  } else if (e.k === 'boss' && e.st === 'dead') x.rotate(Math.sin(e.t * 20) * 0.04);
  else if (e.st === 'dead') { if (e.k === 'bat') x.rotate(e.t * 8); else { x.translate(0, -8); x.rotate(-Math.min(1.5, e.t * 6)); x.translate(0, 8); } }
  else if (e.k === 'bat') x.translate(0, Math.sin(t * 6 + (e.hx || 0)) * 2);
  else x.translate(0, -(mv ? Math.abs(Math.sin(e.x / 15)) * 2 : Math.sin(t * 2.6 + (e.hx || 0)) * 0.7));
  if (e.st === 'wind' || e.st === 'swind' || e.st === 'cwind') x.translate(Math.sin(t * 60) * 0.8, 0); if (e.st === 'hurt') x.rotate(-0.25);
  x.scale(s.k, s.k); x.drawImage(f.img, f.x, f.y, f.w, f.h, -f.px, -f.py, f.w, f.h); x.restore();
}

// ───────── 타이틀 배경 (1280×720 한 장, 화면을 덮고 아주 느리게 숨쉬듯 확대) ─────────
// 세로로 넘치면 아래(풀밭·꾸꾸 자리)를 남기고 위 하늘을 자른다 — 로고는 하늘 위에, 꾸꾸는 오른쪽 아래 풀밭에
export function titleHero(x, W, H, t) {
  const im = HD.hero; if (!im) return false; const z = 1.02 + Math.sin(t * 0.25) * 0.015, s = Math.max(W / im.naturalWidth, H / im.naturalHeight) * z, w = im.naturalWidth * s, h = im.naturalHeight * s;
  x.drawImage(im, (W - w) / 2 + Math.sin(t * 0.17) * 4, (H - h) * 0.8, w, h); return true;
}
