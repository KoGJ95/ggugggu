// v2 3차(9·10장·최종 보스) 그리기: 째깍 발판, 태엽병정, 새벽종, 뜬눈백작, 깃털·시곗바늘, 큰 종, 3단계 어둠.
// 손그림(안 B) 시트가 있으면 그것, 없으면 도형으로 그린다. 시뮬레이션 상태는 읽기만 한다.
import { T, OWL, owlPhase } from './world.js';
import { glow } from './art.js';
import { clamp, TAU } from './util.js';
import { HD, anim, frame } from './hd/sheets.js';
import { diveMark } from './view.js';

const E = (x, a, b, c, d, f, r = 0) => { x.fillStyle = f; x.beginPath(); x.ellipse(a, b, c, d, r, 0, TAU); x.fill(); };
const RR = (x, a, b, w, h, r, f) => { x.fillStyle = f; x.beginPath(); x.roundRect(a, b, w, h, r); x.fill(); };
// 시트 프레임 (없으면 null)
const pick = (sheet, name, t, i) => { const a = anim(sheet + '/' + name); if (!a) return null; return a.frames[i != null ? Math.min(i, a.frames.length - 1) : Math.floor(t * a.fps) % a.frames.length]; };
// 3차 시트는 왼쪽을 본다(facing: left) → 오른쪽(dir=1)을 볼 때 뒤집는다
function spr(x, f, X, Y, k, dir, alpha = 1, rot = 0) { x.save(); x.globalAlpha = alpha; x.translate(X, Y); if (rot) x.rotate(rot); x.scale(-dir * k, k); x.drawImage(f.img, f.x, f.y, f.w, f.h, -f.px, -f.py, f.w, f.h); x.restore(); }

// ───────── 째깍 발판 ─────────
// A(파랑·동그라미)·I(주황·막대) 두 무리. 단단하면 또렷, 꺼지면 점선 윤곽. 곧 꺼질 무리는 깜빡이고, 곧 켜질 무리는 윤곽이 밝아진다
export function tickTiles(x, w, t, on, theme) {
  const set = HD.tiles[theme], ht = set?.t, P = w.tickP(), cur = Math.floor(w.s.t / P) % 2, warn = w.tickWarn();
  for (const [tx, ty, g] of w.tkList) {
    if (g >= 2 && !w.s.btk) continue; const X = tx * T, Y = ty * T; if (!on(X + 24, Y)) continue;
    const gg = g % 2, solid = w.tickOn(g), off = solid && warn && gg === cur, soon = !solid && warn, blink = off && Math.sin(t * 34) < 0, C = gg ? '#ffb347' : '#7fd0ff';
    if (ht?.tick_solid) { const f = ht[solid ? 'tick_solid' : 'tick_dim'] || ht.tick_solid; x.globalAlpha = solid ? (blink ? 0.4 : 1) : soon ? 0.8 : 0.42; x.drawImage(set.img, f.x, f.y, f.w, f.h, X - 0.3, Y - 6, T + 0.6, T * f.h / f.w); x.globalAlpha = 1; }
    else if (solid) { x.globalAlpha = blink ? 0.4 : 1; RR(x, X + 1, Y, T - 2, 13, 5, '#5a4636'); RR(x, X + 2, Y, T - 4, 9, 4, C); x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(X + 5, Y + 1.5, T - 10, 2); x.globalAlpha = 1; }
    else { x.strokeStyle = C; x.globalAlpha = soon ? 0.85 : 0.45; x.lineWidth = 2; x.setLineDash([6, 5]); x.beginPath(); x.roundRect(X + 2, Y + 1, T - 4, 10, 4); x.stroke(); x.setLineDash([]); x.globalAlpha = 1; }
    // 무리 표시 (색 + 모양): A 동그라미, I 막대
    x.globalAlpha = solid ? (blink ? 0.4 : 0.95) : 0.5; x.fillStyle = solid ? '#3a2a20' : C; if (gg) x.fillRect(X + 21, Y + 3, 6, 4); else { x.beginPath(); x.arc(X + 24, Y + 5, 2.6, 0, TAU); x.fill(); } x.globalAlpha = 1;
    if (solid && !blink && !ht?.tick_solid && (tx + ty) % 3 === 0) { x.globalAlpha = 0.35; x.drawImage(glow(C), X - 8, Y - 18, T + 16, 40); x.globalAlpha = 1; }
  }
}

// ───────── 태엽병정 ─────────
export function tin(x, e, t, w) {
  const d = e.dir || 1, wind = e.st === 'wind' || e.st === 'w2', hit = e.st === 's1' || e.st === 's2', stun = e.st === 'stun', A = e.st === 'dead' ? clamp(1.1 - e.t, 0, 1) : 1;
  const p = w.s.p, back = Math.sign(e.x - p.x) === d && Math.abs(e.x - p.x) < 220 && !stun && e.st !== 'dead';
  const f = pick('tin', stun ? 'stagger' : wind || hit ? (e.st === 'wind' || e.st === 's1' ? 'atk1' : 'atk2') : 'walk', t, wind ? 0 : hit ? 2 : null);
  if (wind) { x.globalAlpha = 0.55 + Math.sin(t * 30) * 0.3; x.drawImage(glow('#ff5a4a'), e.x - 40, e.y - 86, 80, 80); x.globalAlpha = 1; }
  if (f) spr(x, f, e.x, e.y + 2, 0.42, d, A, stun ? Math.sin(t * 9) * 0.08 : 0);
  else {
    x.save(); x.globalAlpha = A; x.translate(e.x, e.y); x.scale(d, 1); if (stun) x.rotate(Math.sin(t * 9) * 0.1);
    const bob = Math.abs(e.vx) > 10 ? Math.abs(Math.sin(e.x / 9)) * 2 : 0; x.translate(0, -bob);
    RR(x, -9, -16, 7, 16, 3, '#3a4a7a'); RR(x, 2, -16, 7, 16, 3, '#3a4a7a'); // 다리
    RR(x, -13, -40, 26, 26, 6, '#c8463c'); x.fillStyle = '#ffd24a'; for (const yy of [-34, -27, -20]) x.fillRect(-2, yy, 4, 3); // 몸통·단추
    E(x, 0, -48, 11, 10, '#f3d8b8'); RR(x, -11, -66, 22, 12, 3, '#2a2a4a'); RR(x, -13, -56, 26, 4, 2, '#2a2a4a'); E(x, 5, -49, 2, 2.4, '#2a1a1a'); // 머리·모자
    const arm = wind ? -1.9 : hit ? 0.3 : -0.2; x.save(); x.translate(10, -36); x.rotate(arm); RR(x, -3, 0, 6, 18, 3, '#c8463c'); RR(x, -2, 16, 4, 16, 2, '#d9d9e6'); x.restore(); // 팔·칼
    x.save(); x.translate(-15, -30); x.rotate(t * (stun ? 1 : 4)); x.strokeStyle = back ? '#ffd24a' : '#a08060'; x.lineWidth = 4; x.lineCap = 'round'; x.beginPath(); x.moveTo(-8, 0); x.lineTo(8, 0); x.stroke(); E(x, -9, 0, 4, 5, back ? '#ffd24a' : '#a08060'); E(x, 9, 0, 4, 5, back ? '#ffd24a' : '#a08060'); x.restore(); // 등 태엽
    x.restore();
  }
  if (back) { x.globalAlpha = 0.5 + Math.sin(t * 8) * 0.25; x.drawImage(glow('#ffd24a'), e.x - d * 16 - 18, e.y - 48, 36, 36); x.globalAlpha = 1; } // 약점: 등 태엽이 반짝
  if (wind || hit) { const n = e.st === 'wind' || e.st === 's1' ? 1 : 2; x.font = '15px Jua, sans-serif'; x.textAlign = 'center'; x.lineWidth = 4; x.strokeStyle = '#3a1020'; x.fillStyle = '#ffec8a'; for (let i = 0; i < 2; i++) { const on = i < n; x.globalAlpha = on ? 1 : 0.35; x.strokeText('!', e.x - 7 + i * 14, e.y - 74); x.fillText('!', e.x - 7 + i * 14, e.y - 74); } x.globalAlpha = 1; } // 두 번 친다: ! ! (지금 몇 번째)
  if (stun) for (let q = 0; q < 3; q++) { const a = t * 5 + q * 2.1; E(x, e.x + Math.cos(a) * 18, e.y - 72 + Math.sin(a) * 5, 4, 4, '#ffd24a'); }
}

// ───────── 새벽종 ─────────
export function dbell(x, e, t, lights) {
  const on = !!e.on, bottom = e.y + 30;
  lights.push([e.x, e.y, on ? 300 : 90, on ? '#ffd9a0' : '#a0b0ff', on ? 1 : 0.5]);
  const f = pick('dbell', on ? 'ring' : 'off', t);
  if (f) { spr(x, f, e.x, bottom, 0.62, -1); return; }
  RR(x, e.x - 14, bottom - 12, 28, 12, 3, '#6a6a9a'); // 받침
  x.save(); x.translate(e.x, bottom - 44); if (on) x.rotate(Math.sin(t * 6) * 0.12);
  x.fillStyle = on ? '#ffd24a' : '#9a8f7a'; x.beginPath(); x.moveTo(-16, 22); x.quadraticCurveTo(-15, -6, 0, -10); x.quadraticCurveTo(15, -6, 16, 22); x.closePath(); x.fill(); E(x, 0, 23, 4, 4, on ? '#ffefa0' : '#6a604a'); x.restore();
  if (on) { x.globalAlpha = 0.5 + Math.sin(t * 3) * 0.2; x.drawImage(glow('#ffe6a0'), e.x - 50, e.y - 60, 100, 100); x.globalAlpha = 1; }
}

// ───────── 뜬눈백작 ─────────
function eyes(x, X, Y, t, flash, a = 1) { for (const d of [-1, 1]) { x.globalAlpha = a * (flash ? 0.6 + Math.sin(t * 40) * 0.4 : 0.85); x.drawImage(glow(flash ? '#fff36a' : '#ffe9a8'), X + d * 13 - 16, Y - 16, 32, 32); x.globalAlpha = a; E(x, X + d * 13, Y, 8, 8, '#fff6c0'); E(x, X + d * 13, Y, 3.5, 3.5, '#241a30'); } x.globalAlpha = 1; }
export function owl(x, e, t, w) {
  const dark = !!w.s.dark, st = e.st; if (st === 'sleep') return;
  const cy = e.y - 23, warn = st === 'dwarn' || st === 'dw2' || st === 'fwarn', diving = st === 'dive', ground = st === 'stun' || st === 'stuck', tiny = st === 'clock', d = e.dir || 1;
  if (warn || (diving && e.t < 0.3)) diveMark(x, e.tx, e.ty, warn ? clamp(e.t / e.w, 0, 1) : 1, t); // 까마귀와 같은 낙하 지점 예고
  const name = tiny ? 'tiny' : diving || warn ? 'dive' : st === 'few' ? 'feather' : ground ? 'hurt' : st === 'trans' || st === 'intro' || st === 'hands' ? 'spread' : dark ? 'dark_eyes' : 'idle';
  const f = pick('owl', name, t), alpha = dark && !ground && !tiny ? 0.22 : 1;
  if (f) spr(x, f, e.x, e.y + (tiny ? 0 : 6), tiny ? 0.3 : 0.58, d, alpha, ground && st === 'stuck' ? 0.5 * d : diving ? Math.atan2(e.vy, Math.abs(e.vx)) * 0.3 * d : 0);
  else {
    x.save(); x.globalAlpha = alpha; x.translate(e.x, cy); x.scale(d, 1); if (st === 'stuck') x.rotate(0.55);
    const s = tiny ? 0.42 : 1; x.scale(s, s); const fl = Math.sin(t * (diving ? 0 : 7)) * 0.3, wing = st === 'trans' || st === 'hands' || st === 'intro' ? 1.2 : diving || warn ? -0.4 : 0.3 + fl;
    for (const q of [-1, 1]) { x.save(); x.translate(q * 26, -4); x.rotate(q * wing); x.fillStyle = '#5a4636'; x.beginPath(); x.ellipse(q * 14, 6, 22, 11, q * 0.4, 0, TAU); x.fill(); x.restore(); }
    E(x, 0, 0, 30, 28, '#7a5f4a'); E(x, 0, 8, 21, 17, '#c9a986'); for (const q of [-1, 1]) { x.fillStyle = '#5a4636'; x.beginPath(); x.moveTo(q * 10, -22); x.lineTo(q * 24, -36); x.lineTo(q * 22, -18); x.fill(); }
    x.strokeStyle = '#3a2a20'; x.lineWidth = 1.5; x.beginPath(); x.arc(0, 9, 10, 0, TAU); x.stroke(); x.beginPath(); x.moveTo(0, 9); x.lineTo(0, 2); x.moveTo(0, 9); x.lineTo(6, 9); x.stroke(); // 가슴 시계
    if (tiny) { x.fillStyle = '#e0413a'; x.beginPath(); x.moveTo(-12, -24); x.lineTo(0, -18); x.lineTo(12, -24); x.lineTo(12, -14); x.lineTo(0, -18); x.lineTo(-12, -14); x.fill(); } // 빨간 리본
    x.fillStyle = '#ffb04a'; x.beginPath(); x.moveTo(-5, -4); x.lineTo(5, -4); x.lineTo(0, 5); x.fill(); x.restore();
    if (!dark || ground || tiny) eyes(x, e.x + d * 2 * (tiny ? 0.4 : 1), cy - 10 * (tiny ? 0.42 : 1), t, warn, tiny ? 0.6 : 1);
  }
  if (dark && !ground && !tiny) eyes(x, e.x + d * 2, cy - 10, t, warn); // 3단계: 어둠 속 두 눈만 또렷
  else if (f && warn) eyes(x, e.x + d * 2, cy - 14, t, true, 0.7);
  if (st === 'stun' || st === 'stuck') for (let q = 0; q < 3; q++) { const a = t * 5 + q * 2.1; E(x, e.x + Math.cos(a) * 22, e.y - 60 + Math.sin(a) * 5, 4.5, 4.5, '#ffd24a'); }
}
// 9장 톱니 이동 발판: 놋쇠 판 + 양 끝 돌아가는 톱니
export function gearPlat(x, X, Y, W, t) {
  RR(x, X - 4, Y - 2, W + 8, 14, 6, '#6a4a32'); RR(x, X - 2, Y - 2, W + 4, 9, 5, '#d9a63a'); x.fillStyle = 'rgba(255,255,255,.45)'; x.fillRect(X + 4, Y - 1, W - 8, 2);
  for (const gx of [X + 6, X + W - 6]) { x.save(); x.translate(gx, Y + 12); x.rotate(t * 2.4 * (gx > X + W / 2 ? 1 : -1)); x.fillStyle = '#8a6a40'; for (let i = 0; i < 8; i++) { x.rotate(TAU / 8); x.fillRect(-2.5, -13, 5, 6); } E(x, 0, 0, 9, 9, '#8a6a40'); E(x, 0, 0, 3, 3, '#3a2a20'); x.restore(); }
}

// 큰 종: 보스방 가운데 위. 마지막 패링 뒤에는 흔들리며 울린다
export function bigBell(x, w, t) {
  const o = w.s.ents.find((e) => e.k === 'owl'); if (!o) return; const [bx, by] = w.owlBell(o), ring = o.st === 'clock';
  x.strokeStyle = '#8a7a5a'; x.lineWidth = 4; x.beginPath(); x.moveTo(bx, by - 120); x.lineTo(bx, by - 46); x.stroke();
  x.save(); x.translate(bx, by - 46); if (ring) x.rotate(Math.sin(o.t * 9) * 0.25 * Math.max(0, 1 - o.t / 3));
  x.fillStyle = '#d9a63a'; x.beginPath(); x.moveTo(-46, 70); x.quadraticCurveTo(-44, 6, 0, 0); x.quadraticCurveTo(44, 6, 46, 70); x.closePath(); x.fill(); RR(x, -52, 66, 104, 10, 5, '#b8862a'); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(-28, 14, 6, 46);
  const parts = w.level.id === 10; if (parts) for (let i = 0; i < 4; i++) E(x, -24 + i * 16, 40, 5, 5, '#fff3b0'); // 알람 조각 네 개
  E(x, 0, 78, 8, 8, '#8a5a20'); x.restore();
  if (ring) { x.globalAlpha = clamp(1 - o.t / 2.6, 0, 1); for (let i = 0; i < 3; i++) { x.strokeStyle = '#fff3b0'; x.lineWidth = 3; x.beginPath(); x.arc(bx, by, 60 + ((o.t * 120 + i * 40) % 120), 0, TAU); x.stroke(); } x.globalAlpha = 1; }
}

// ───────── 투사체 ─────────
export function proj(x, q, t, w) {
  if (q.k === 'feather') {
    const a = Math.atan2(q.vy, q.vx);
    x.save(); x.translate(q.x, q.y); x.rotate(a); if (q.own) { x.globalAlpha = 0.8; x.drawImage(glow('#ffe28a'), -20, -20, 40, 40); x.globalAlpha = 1; }
    const F = frame('owlfx/feather_' + (Math.floor(t * 10) % 2));
    if (F) { const k = 30 / F.w; x.scale(k, k); x.drawImage(F.img, F.x, F.y, F.w, F.h, -F.w / 2, -F.h / 2, F.w, F.h); }
    else { E(x, 0, 0, 13, 4, q.own ? '#ffd24a' : '#f3e6d0'); x.strokeStyle = '#7a5f4a'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(-13, 0); x.lineTo(13, 0); x.stroke(); }
    x.restore(); return true;
  }
  if (q.k === 'hand') {
    const w0 = OWL.HWARN * (w.opt.easy ? 1.3 : 1);
    if (q.t < 0) { if (q.t < -w0) return true; const k = 1 + q.t / w0; x.save(); x.globalAlpha = 0.35 + k * 0.5; x.strokeStyle = '#ff5a6a'; x.lineWidth = 4; x.setLineDash([12, 8]); x.beginPath(); x.moveTo(q.x, q.y - 6); x.lineTo(q.x1, q.y - 6); x.stroke(); x.setLineDash([]); const dx = Math.sign(q.vx); x.fillStyle = '#ff5a6a'; x.beginPath(); x.moveTo(q.x + dx * 30, q.y - 26); x.lineTo(q.x + dx * 52, q.y - 14); x.lineTo(q.x + dx * 30, q.y - 2); x.fill(); x.restore(); return true; } // 예고선 + 방향 화살표
    const F = frame('owlfx/clock_hand_sweep'), dx = Math.sign(q.vx);
    if (F) { const k = T / F.h; x.save(); x.translate(q.x, q.y - T / 2); x.scale(-dx * k, k); x.drawImage(F.img, F.x, F.y, F.w, F.h, -F.w * 0.85, -F.h / 2, F.w, F.h); x.restore(); }
    else { x.save(); x.translate(q.x, q.y); x.globalAlpha = 0.3; x.fillStyle = '#ffe6a0'; x.fillRect(dx > 0 ? -90 : 0, -T + 6, 90, T - 8); x.globalAlpha = 1; x.fillStyle = '#3a2a40'; x.beginPath(); x.moveTo(-8, 0); x.lineTo(8, 0); x.lineTo(3, -T); x.lineTo(-3, -T); x.fill(); x.fillStyle = '#ffd24a'; x.beginPath(); x.moveTo(0, -T - 8); x.lineTo(8, -T + 8); x.lineTo(-8, -T + 8); x.fill(); E(x, 0, -4, 6, 6, '#ffd24a'); x.restore(); }
    return true;
  }
  return false;
}

// 3단계 어둠: 꾸꾸 둘레 4칸만 보이고, 두 눈·낙하 지점·깃털·시곗바늘은 어둠 위에 다시 그린다
let dc = null;
export function darkness(v, w, t, setW) {
  if (!w.s.dark) return; const x = v.x, cv = v.cv, p = w.s.p; if (!dc || dc.width !== cv.width || dc.height !== cv.height) { dc = document.createElement('canvas'); dc.width = cv.width; dc.height = cv.height; }
  const c = dc.getContext('2d'), m = x.getTransform(), px = m.a * p.x + m.e, py = m.d * (p.y - 24) + m.f, r = T * 4 * m.a;
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, dc.width, dc.height); c.fillStyle = 'rgba(10,8,24,.86)'; c.fillRect(0, 0, dc.width, dc.height);
  c.globalCompositeOperation = 'destination-out'; const g = c.createRadialGradient(px, py, r * 0.55, px, py, r); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.beginPath(); c.arc(px, py, r, 0, TAU); c.fill();
  x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(dc, 0, 0); x.restore(); setW();
  for (const e of w.s.ents) if (e.k === 'owl') owl(x, e, t, w);
  for (const q of w.s.pr) proj(x, q, t, w);
}
export const owlPh = owlPhase;
