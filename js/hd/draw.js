// 안 B(손그림 HD 2x) 그리기: 컷신, 패럴랙스 배경, 지형 타일, 아이콘, 꾸꾸 스프라이트.
// 모두 에셋이 있을 때만 그리고 true 를 돌려준다 → false 면 부르는 쪽이 기존 코드 그림으로 그린다.
import { HD, frame, anim, dress, look, CATX } from './sheets.js';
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
    if (i === 0 && theme === 'observatory' && HD.dawn) { const k = clamp(HD.dawnK || 0, 0, 3), a = Math.floor(k), b = Math.min(3, a + 1), u = k - a; for (const [n, al] of [[a, 1], [b, u]]) { if (al <= 0.01) continue; const im = HD.dawn[n], h = VH * 1.08, w = im.naturalWidth * h / im.naturalHeight; x.globalAlpha = al; for (let ox = -((camX * l.f) % w + w) % w; ox < VW; ox += w) x.drawImage(im, ox, -(h - VH) / 2, w + 0.6, h); x.globalAlpha = 1; } return; } /* 10장 새벽 4단계를 켠 새벽종 수만큼 섞는다 */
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
  if (v === 2) { const k = t.pillow_m ? 'pillow' : t.plat_m ? 'plat' : t.line_m ? 'line' : 'pillow'; row(k + '_l', k + '_m', k + '_r', W.tile(tx - 1, ty) !== 2, W.tile(tx + 1, ty) !== 2, -5); return true; } // 통과 발판: 1장 베개, 7장 선반(plat), 8장 빨랫줄(line)
  if (v !== 1 && v !== 3) return true;
  const up = !s(tx, ty - 1), dn = !s(tx, ty + 1), lf = !s(tx - 1, ty), rt = !s(tx + 1, ty);
  if (v === 3 && t.scratcher_mid) put(up && t.scratcher_top ? 'scratcher_top' : 'scratcher_mid');
  else if (up) row('solid_tl', 'solid_tm', 'solid_tr', lf, rt); else row('solid_ml', 'solid_mm', 'solid_mr', lf, rt, 0, 11); // 몸통 칸 위쪽의 짙은 접힘 띠(11px)는 잘라 내야 세로로 이어 붙였을 때 줄무늬가 안 생긴다
  // 깊은 곳은 접힘 음영색으로 살짝 가라앉힌다
  let d = 4; outer: for (let r = 1; r < 4; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (Math.max(Math.abs(a), Math.abs(b)) === r && !s(tx + a, ty + b)) { d = r; break outer; }
  if (d > 1 && v !== 3) { x.fillStyle = `rgba(${theme === 'dust' ? '30,22,46' : '47,100,94'},${DEEP[d]})`; x.fillRect(X, Y, T + 0.5, T + 0.5); }
  if (v === 3 && !t.scratcher_mid) for (const sd of [lf ? -1 : 0, rt ? 1 : 0]) if (sd) { const x0 = sd < 0 ? X : X + T - 18, g = x.createLinearGradient(x0, 0, x0 + 18, 0); g.addColorStop(0, '#c9955a'); g.addColorStop(0.5, '#f3d9a8'); g.addColorStop(1, '#b98548'); x.fillStyle = g; x.fillRect(x0, Y, 18, T + 0.5); x.strokeStyle = 'rgba(110,70,40,.55)'; x.lineWidth = 2; for (let k = 0; k < 4; k++) { x.beginPath(); x.moveTo(x0, Y + k * 12 + 2); x.lineTo(x0 + 18, Y + k * 12 + 8); x.stroke(); } } // 스크래처 그림이 없는 시트(6장)는 삼줄 띠를 덧그린다
  if (dn) { x.strokeStyle = INK; x.globalAlpha = 0.6; x.lineWidth = 1.6; x.lineCap = 'round'; x.beginPath(); x.moveTo(X + (lf ? 3 : 0), Y + T - 0.8); x.lineTo(X + T - (rt ? 3 : 0), Y + T - 0.8); x.stroke(); x.globalAlpha = 1; }
  return true;
}
// 타일 시트의 한 칸을 (cx, bottom) 기준으로 w 폭에 맞춰 그린다
export function tileProp(x, theme, n, cx, bottom, w = T, dy = 0) { const set = HD.tiles[theme], f = set?.t[n]; if (!f) return false; const k = w / f.w; x.drawImage(set.img, f.x, f.y, f.w, f.h, cx - w / 2, bottom - f.h * k + dy, w, f.h * k); return true; }
// 움직이는 발판(양탄자): 왼쪽 끝·가운데·오른쪽 끝을 칸마다 잇는다
export function mover(x, theme, X, Y, n) { const t = HD.tiles[theme]?.t, b = t?.mover_m ? 'mover' : t?.sheet_m ? 'sheet' : null; if (!b) return false; for (let i = 0; i < n; i++) { const k = b + (n === 1 ? '_m' : i === 0 ? '_l' : i === n - 1 ? '_r' : '_m'), f = t[k], set = HD.tiles[theme]; x.drawImage(set.img, f.x, f.y, f.w, f.h, X + i * T - 0.3, Y - 9, T + 0.6, T); } return true; } // 8장은 날아다니는 이불 대신 빨래 이불(sheet)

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
  return p.idle > REST.LIE ? 'sleep' : p.idle > REST.SIT ? 'sit' : 'idle';
}
// 대기(입력 없이 땅에 서 있는 시간 p.idle, 입력·공중·피격 넉백이면 world 가 0 으로 되돌린다): 앉기 → 엎드리기(lie_down 한 번) → 잠(sleep 루프). zzz 는 잠 루프부터
export const REST = { SIT: 4, LIE: 12 };
// 걷기·달리기 판단 (kkukku_walk 시트가 있을 때만, 표시 전용 — 이동 속도·물리는 그대로):
// 살금살금(p.walk: 터치 스틱 살짝·Shift·패드 반쯤) = 걷기. 그 밖에는 |vx| 로 — RUN_ON 이상 달리기, RUN_OFF 이하 걷기, 사이는 직전 판단 유지.
// 판단이 바뀌어도 HOLD 초 이어져야 그림을 바꾼다(떨림 방지) → 키보드는 출발 첫 걸음(가속 구간)이 걷기로 보이고 곧 달리기, 멈출 때는 달리기 그대로 선다.
// 걷기 프레임은 걸은 거리로 넘긴다(STRIDE px 에 한 주기 = 살금살금 92px/s × 10fps 6프레임) → 발이 미끄러져 보이지 않는다
const GAIT = { RUN_ON: 200, RUN_OFF: 120, HOLD: 0.12, STRIDE: 55 };
// 시트에 없는 클립은 가까운 동작으로 (안 B 시트 이름: idle·run·jump·cling·attack·hurt, 스타터는 sit·idle·run·jump)
const FB = { die: 'hurt', hurt: 'idle', hang: 'cling', climb: 'cling', cling: 'jump', dash: 'run', claw_1: 'attack', claw_2: 'attack', claw_3: 'attack', air_spin: 'attack', attack: 'run', guard: 'idle', jump_up: 'jump', jump_fall: 'jump', jump: 'run', walk: 'run', land: 'idle', sleep: 'sit', sit: 'idle' };
const has = (n) => !!frame('kkukku/' + n);
// 시트별 그리기 보정 배율 (표시 전용, 히트박스·물리 무관): 머리 크기가 기본 시트(kkukku.png)와 다르게 납품되면 여기서 맞춘다.
// 2026-12-16 실측(192px 칸, 머리 = 뒤통수~코끝): kkukku 45, 보정판 kkukku_jump 47~53, kkukku_climb 48~51 / 실루엣 면적 √비 0.97·0.98 → 이미 맞아서 1.
// (보정 전 점프 시트는 머리 ≈0.91·몸통 두께 ≈0.73 이라 1.1 이 필요했다)
const SHEET_K = { kkukku_jump: 1, kkukku_climb: 1, kkukku_walk: 1, kkukku_sleep: 1 };
// 스크래처 벽 오르기 그림은 세로로 긴 고양이(머리~꼬리 90px)라 발바닥 기준이면 몸통이 히트박스(34px)보다 한참 위에 뜬다 → 이만큼 내려 몸통 가운데를 히트박스에 맞춘다(꼬리는 아래로 늘어짐)
const WALL_DY = 24;
// 스크래처 꼭대기 끌어올리기(mantle) 프레임에서 꼭대기 윗면(p.cy)에 닿는 발의 그림 속 y(192px 칸): mantle_0 = 윗면을 짚은 앞발 밑, mantle_1 = 윗면을 딛는 뒷발 밑.
// 발바닥 앵커(0.92 = 177px)보다 한참 위라 그대로 그리면 공중에 뜬다 → 이 발이 윗면에 오도록 세로 위치를 맞춘다
const MANTLE_FOOT = { mantle_0: 87, mantle_1: 163 };
// 옷 소품(리본·잠옷 모자·안대·선글라스·왕관): 납품 소품 시트(wardrobe/<hat>_<side|front>, slot = hat|eye, scale)를
// 프레임별 기준점(kkukku_anchors.json: [x, y, rotDeg, scale], 프레임 왼쪽 위 기준 px)에 붙인다. 시트 그리기와 같은 변환 안에서 부른다
export function wear(x, f, fit) {
  if (!CATX.wardrobe) return; const hat = look(fit).hat, a = hat && CATX.anchors[f.sheet + '/' + f.name]; if (!a) return;
  const nm = hat + '_' + (a.facing === 'front' ? 'front' : 'side'), pf = frame('wardrobe/' + nm), pt = pf && a[CATX.props[nm]?.slot === 'eye' ? 'eye' : 'hat']; if (!pt) return;
  const k = (pt[3] ?? 1) * (CATX.props[nm]?.scale ?? 1);
  x.save(); x.translate(pt[0] - f.px, pt[1] - f.py); x.rotate(((pt[2] || 0) * Math.PI) / 180); x.scale(k, k); x.drawImage(pf.img, pf.x, pf.y, pf.w, pf.h, -pf.px, -pf.py, pf.w, pf.h); x.restore();
}
export class CatSprite {
  // sheet: 'kkukku'(게임) 또는 'kkukku_title'(타이틀 정면 앉기)
  constructor(sheet = 'kkukku') { this.sheet = sheet; this.fit = null; /* 입은 옷 (rig.js OUTFITS 항목) */ this.an = new Animator(sheet, FB); this.sq = new Squash(); this.clip = 'idle'; this.tilt = 0; this.jt = 9; this.lt = 9; this.dj = 0; this.jp = null; this.pst = 'n'; }
  get ready() { return this.sheet === 'kkukku' ? !!HD.cat : !!HD.catTitle; }
  // 플레이어(또는 연출용 {pose}) 상태로 클립을 고른다
  update(p, dt) {
    if (!this.ready) return; let c = catClip(p); if (HD.catWalk && this.sheet === 'kkukku' && !p.pose && (c === 'walk' || c === 'run')) c = this.gait(p, dt); else this.gm = null; this.clip = c; this.an.play(c, c.startsWith('claw') && c !== this.an.name);
    this.an.update(dt, { dist: p.dist || 0 }); this.sq.update(dt);
    this.jt += dt; this.lt += dt; if (this.pst === 'climb' && p.st !== 'climb') this.lt = 0; this.pst = p.st; this.asleep = !HD.catSleep && p.idle > REST.LIE; this.jp = this.jumpPose(p, c) || this.restPose(p, c);
    const want = !p.g && !p.st?.match?.(/hang|climb|cling/) && !p.pose ? clamp((p.vy || 0) / 1400, -0.22, 0.22) * (p.dir || 1) * (this.jp ? 0.4 : 1) : 0; this.tilt = lerp(this.tilt, want, 1 - Math.exp(-dt * 12));
  }
  // 고양이 점프 (kkukku_jump 시트가 있을 때만, 표시 전용 — 물리·판정은 그대로):
  // 웅크림 55ms(crouch_0→1) → 상승 전반(vy<-280, 약 190ms) 도약(launch) 유지 → 상승 → 정점(-100≤vy≤120, 둥글게) → 하강(앞발 먼저) → 착지 2프레임(70ms씩).
  // 난간 오르기도 같은 순서, 끝나면 착지. 착지 직후에는 걷기·달리기보다 착지 포즈가 먼저라 사람처럼 걷는 프레임이 나오지 않는다.
  // 스크래처 벽 오르기(cling)는 kkukku_climb 시트가 있으면 그것으로(climbPose).
  jumpPose(p, c) {
    if (this.sheet !== 'kkukku' || p.pose) return null;
    const w = this.climbPose(p); if (w) return w; if (!HD.catJump) return null; const J = (n) => frame('kkukku_jump/' + n);
    if (p.st === 'climb') { const k = p.ct || 0; return J(k < 0.25 ? 'crouch_1' : k < 0.45 ? 'launch_0' : k < 0.75 ? 'air_up_0' : 'air_peak_0'); }
    if (c === 'jump_up' || c === 'jump_fall') {
      const vy = p.vy || 0; if (!this.dj && this.jt < 0.055) return J(this.jt < 0.025 ? 'crouch_0' : 'crouch_1');
      return J(vy < -280 ? 'launch_0' : vy < -100 ? 'air_up_0' : vy <= 120 ? 'air_peak_0' : 'air_fall_0');
    }
    if (p.g && this.lt < 0.14 && /^(walk|run|land|idle|sit|sleep)$/.test(c)) return J(this.lt < 0.07 ? 'land_0' : 'land_1');
    return null;
  }
  gait(p, dt) {
    const sp = Math.abs(p.vx), want = p.walk ? 'walk' : sp >= GAIT.RUN_ON ? 'run' : sp <= GAIT.RUN_OFF ? 'walk' : this.gm || 'walk';
    if (!this.gm) { this.gm = want; this.gw = 0; } else if (want === this.gm) this.gw = 0; else if ((this.gw += dt) >= GAIT.HOLD) { this.gm = want; this.gw = 0; }
    return this.gm;
  }
  // 걷기(kkukku_walk)·엎드리기·잠(kkukku_sleep) 그림. 시트가 없으면 null → 기존 run·sit 클립
  restPose(p, c) {
    if (this.sheet !== 'kkukku' || p.pose) return null;
    if (c === 'walk' && HD.catWalk) { const a = anim('kkukku_walk/walk'); if (a) return a.frames[Math.floor((p.dist || 0) / (GAIT.STRIDE / a.frames.length)) % a.frames.length]; }
    if (c === 'sleep' && HD.catSleep) {
      const L = anim('kkukku_sleep/lie_down'), S = anim('kkukku_sleep/sleep'), t = p.idle - REST.LIE, lt = L ? (L.frames.length + 1) / L.fps : 0; // 엎드린 마지막 그림을 한 박자 더 붙잡는다
      if (L && t < lt) return L.frames[Math.min(L.frames.length - 1, Math.floor(t * L.fps))];
      if (S) { this.asleep = true; return S.frames[Math.floor((t - lt) * S.fps) % S.frames.length]; }
    }
    return null;
  }
  // 스크래처 벽 오르기 (kkukku_climb 시트, 표시 전용): 움직이면 오른 거리(p.dist)에 맞춰 climb_0/1/2/1, 멈추면 hang,
  // 벽에서 꼭대기로 넘어가는(cling → hang → climb) 동안은 mantle 2프레임. 시트가 없으면 null → 기존 cling 클립.
  climbPose(p) {
    if (!HD.catClimb) { this.wc = 0; return null; } const C = (n) => frame('kkukku_climb/' + n);
    if (p.st === 'cling') { this.wc = 1; if (!p.vy) return C('hang_0'); return C(['climb_0', 'climb_1', 'climb_2', 'climb_1'][Math.floor((p.dist || 0) / 27) % 4]); }
    if (this.wc && (p.st === 'hang' || p.st === 'climb')) return C(p.st === 'climb' && (p.ct || 0) > 0.4 ? 'mantle_1' : 'mantle_0');
    this.wc = 0; return null;
  }
  // 움직임에 맞춘 스쿼시·스트레치 (스펙 3장 권장값)
  react(e) {
    switch (e.t) {
      case 'jump': this.jt = 0; this.dj = 0; this.lt = 9; if (HD.catJump) { this.sq.play([{ sx: 0.98, sy: 1.03, t: 0 }]); break; } this.sq.play([{ sx: 1.16, sy: 0.84, t: 0.035 }, { sx: 0.88, sy: 1.14, t: 0 }]); break; // 웅크림 그림이 있으면 눌림은 그림이 맡는다
      case 'djump': case 'leap': this.jt = 0; this.dj = e.t === 'djump' ? 1 : 0; this.lt = 9; this.sq.play([HD.catJump ? { sx: 0.95, sy: 1.06, t: 0 } : { sx: 0.86, sy: 1.18, t: 0 }]); break; // 점프 시트는 이미 길게 뻗은 그림이라 가로 축소를 약하게(얇아 보이지 않게)
      case 'land': this.lt = 0; this.jt = 9; if (e.v > 200) { const a = Math.min(HD.catJump ? 0.1 : 0.2, e.v / 3600); this.sq.play([{ sx: 1 + a, sy: 1 - a, t: 0.03 }]); } break;
      case 'dash': this.sq.play([{ sx: 0.9, sy: 1.08, t: 0.03, ox: -2 }, { sx: 1.22, sy: 0.86, t: 0 }]); break;
      case 'swipe': this.sq.play([{ sx: 0.95, sy: 1.04, t: 0.02, ox: -2 }, { sx: 1.08, sy: 0.95, t: 0, ox: 3 }]); break;
      case 'hurt': this.sq.play([{ sx: 0.86, sy: 1.12, t: 0.05 }]); this.jp = null; this.asleep = false; this.gm = null; this.clip = 'hurt'; this.an.play('hurt'); break; // 맞으면 경직(히트스톱, update 멈춤) 동안에도 잠·zzz 를 바로 걷는다
    }
  }
  // 점프는 상승·하강 프레임이 따로 있으면 속도로 고른다
  frame(p) {
    if (this.jp) return this.jp;
    if (this.sheet === 'kkukku' && (this.clip === 'jump_up' || this.clip === 'jump_fall') && has('jump_up') && has('jump_fall')) return frame('kkukku/' + this.clip);
    return this.an.frame;
  }
  // (X, Y) = 발바닥, 월드 단위. k: 추가 배율(타이틀 등)
  draw(x, p, X, Y, dir, alpha = 1, k = 1) {
    const f = this.frame(p); if (!f) return false; const sq = this.sq, sc = (k * (SHEET_K[f.sheet] ?? 1)) / (f.sc || 2), real = this.an.def?.name, wall = !this.jp && /hang|climb|cling/.test(this.clip) && real !== 'cling';
    // 오르기 시트: 발바닥이 그림 폭의 wallAnchorX 에 있어 벽(p.x + side·HW)에 바짝 붙도록 옮기고, 벽이 왼쪽이면 좌우 반전. 꼭대기를 넘으며 서서히 원래 자리로
    if (f.wall != null && p.side) { const ov = p.st === 'climb' ? clamp(((p.ct || 0) - 0.45) / 0.55, 0, 1) : 0; dir = p.side; X += p.side * (15 /* PH.HW */ - (f.wall - 0.5) * f.w * sc) * (1 - ov); if (p.st === 'cling') Y += WALL_DY * k; else if (MANTLE_FOOT[f.name] != null && p.cy != null) Y = p.cy - (MANTLE_FOOT[f.name] - f.py) * sc; } // 꼭대기 넘기: 짚은 발이 윗면에 닿게
    x.save(); x.globalAlpha = alpha; x.translate(X + (sq.ox || 0) * dir * k, Y);
    if (wall) { x.translate(0, -26 * k); x.rotate(-Math.PI / 2 * dir); x.scale(dir * sc, sc); x.drawImage(dress(f.img, this.fit), f.x, f.y, f.w, f.h, -f.w / 2, -f.h * 0.55, f.w, f.h); } // 매달리기 그림이 아직 없으면 점프 자세를 벽 쪽으로 세운다
    else {
      let r = this.tilt; if (this.clip === 'hurt' && real !== 'hurt') r -= 0.22 * dir; if (this.clip === 'die') r -= Math.min(1.2, (p.dead || 0) * 3) * dir;
      x.rotate(r); x.scale(dir * sq.sx * sc, sq.sy * sc); x.drawImage(dress(f.img, this.fit), f.x, f.y, f.w, f.h, -f.px, -f.py, f.w, f.h); wear(x, f, this.fit);
    }
    x.restore(); return true;
  }
}

// ───────── 적 스프라이트 (시트에 있는 종류만: 1장 rat·bat …) ─────────
const ESC = { rat: 1, rat_guard: 0.9, bat: 0.8, spear: 0.95, cobra: 0.8, brute: 1.45, boss: 1.15, dustbunny: 0.62, dustbunny_mini: 0.62, crab: 0.8, crow: 0.66 }; // 그림 크기 → 기존 적 크기에 맞춘 배율
// 상태 → 클립 후보 (없으면 다음 후보, 마지막은 patrol)
const ECLIP = { wind: ['wind', 'strike'], swind: ['wind', 'strike'], cwind: ['wind', 'strike'], strike: ['strike'], rec: ['rec', 'strike'], dive: ['dive', 'patrol'], hurt: ['hurt', 'patrol'], stun: ['stun', 'hurt', 'patrol'], dead: ['dead', 'hurt', 'patrol'], orbs: ['cast'], pillars: ['cast'], summon: ['cast'], intro: ['cast'], tele: ['cast'] };
// 공격 한 번(예비동작 wind → 베기 strike → 회복 rec)을 attack 클립 4프레임에 나눠 싣는다: 0 = 예비, 1~2 = 베기, 3 = 회복
const ATK = { wind: 0, swind: 0, cwind: 0, strike: 1, slam: 1, ram: 2, rec: 3 };
// 문지기형 칼쥐(gk)는 철모·방패 시트가 있으면 그것으로
export const enemySheet = (e) => (e.k === 'rat' && e.gk && HD.enemies.has('rat_guard') ? 'rat_guard' : e.k === 'bunny' ? 'dustbunny' : e.k === 'bun' ? 'dustbunny_mini' : e.k); // 먼지토끼(큰·작은)는 enemy_dustbunny 시트
export function enemySprite(e, t) {
  const key = enemySheet(e); if (!HD.enemies.has(key)) return null; const A = (n) => anim(key + '/' + n); let a = null, i = 0;
  if (e.k === 'crab' || e.k === 'crow') { // 7·8장 적: 상태 → 클립을 직접 고른다 (소라게 attack 4프레임 = 들썩·김·김·회복, 까마귀 fly/dive/stun)
    const C = e.k === 'crab' ? { wind: ['attack', 0], puffw: ['attack', 0], steam: ['attack', 1 + (Math.floor((e.t || 0) * 10) % 2)], puff: ['attack', 2], rec: ['attack', 3] } : { dive: ['dive'], stun: ['stun'], stuck: ['stun'], dead: ['stun'] };
    const c = C[e.st]; a = (c && A(c[0])) || A(e.k === 'crab' ? (Math.abs(e.vx) > 8 ? 'walk' : 'patrol') : 'fly') || A('patrol'); if (!a) return null;
    i = c && c[1] !== undefined ? Math.min(c[1], a.frames.length - 1) : e.k === 'crab' && Math.abs(e.vx) <= 8 && !c ? 0 : Math.floor(t * a.fps * (e.st === 'wind' && e.k === 'crow' ? 2 : 1) + (e.hx || 0)) % a.frames.length;
    const f = a.frames[i], k = (ESC[key] || 1) / (f.sc || 2); return { f, k, up: f.py * k + 4, dn: (f.h - f.py) * k + 4, hw: (f.w / 2) * k + 4 };
  }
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
