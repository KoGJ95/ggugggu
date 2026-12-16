// 꾸꾸와 적 캐릭터를 관절+벡터로 그린다. 모든 좌표는 오른쪽을 보는 기준, 발바닥이 y=0.
import { clamp, lerp, TAU, smooth } from './util.js';

export const OUTFITS = [
  { id: 'red', price: 0, ko: '모험가의 빨간 목도리', en: "Adventurer's Scarf", scarf: '#ff6b5e', scarf2: '#dd4550' },
  { id: 'none', price: 0, ko: '자연 그대로', en: 'Au Naturel' },
  { id: 'sky', price: 60, ko: '하늘빛 목도리', en: 'Sky Scarf', scarf: '#4fb6e8', scarf2: '#2a6fb0' },
  { id: 'ribbon', price: 120, ko: '분홍 리본', en: 'Pink Ribbon', scarf: '#ff8fb4', scarf2: '#d65488', hat: 'ribbon' },
  { id: 'turban', price: 200, ko: '꿈나라 잠옷 모자', en: 'Dreamland Nightcap', scarf: '#8fc1f5', scarf2: '#5f94d6', hat: 'nightcap' },
  { id: 'pirate', price: 280, ko: '해적 선장', en: 'Pirate Captain', scarf: '#2b2b38', scarf2: '#15151d', hat: 'patch' },
  { id: 'shades', price: 360, ko: '멋쟁이 선글라스', en: 'Cool Shades', scarf: '#7d5bd6', scarf2: '#4a3296', hat: 'shades' },
  { id: 'king', price: 500, ko: '이불 나라 임금님', en: 'Blanket King', scarf: '#b58cf0', scarf2: '#8c5fd0', hat: 'crown' },
  { id: 'gold', price: 0, secret: true, ko: '황금 꾸꾸', en: 'Golden GGUGGGU', scarf: '#ffd75e', scarf2: '#e0a030', hat: 'crown', gold: true },
];

const C = { fur: '#83705f', fur2: '#6b5a4c', dark: '#40342d', light: '#a8927c', white: '#fffaf3', shade: '#e2d8d2', ear: '#f0b7b4', nose: '#c9796f', iris: '#b5b552', iris2: '#8a8a35' };

// 굵기가 변하는 부드러운 튜브
export function chain(ctx, P, sub = 4) {
  const q = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)];
    for (let k = 0; k < sub; k++) {
      const t = k / sub, t2 = t * t, t3 = t2 * t, f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3);
      q.push([f(0), f(1), Math.max(0.4, f(2))]);
    }
  }
  q.push(P[P.length - 1]);
  const n = q.length, L = [], R = []; let a0 = 0, a1 = 0;
  for (let i = 0; i < n; i++) {
    const a = q[Math.max(0, i - 1)], b = q[Math.min(n - 1, i + 1)], an = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (!i) a0 = an; a1 = an;
    const nx = -Math.sin(an) * q[i][2], ny = Math.cos(an) * q[i][2];
    L.push([q[i][0] + nx, q[i][1] + ny]); R.push([q[i][0] - nx, q[i][1] - ny]);
  }
  ctx.beginPath();
  ctx.moveTo(L[0][0], L[0][1]);
  for (let i = 1; i < n; i++) ctx.lineTo(L[i][0], L[i][1]);
  ctx.arc(q[n - 1][0], q[n - 1][1], q[n - 1][2], a1 + Math.PI / 2, a1 - Math.PI / 2, true);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(R[i][0], R[i][1]);
  ctx.arc(q[0][0], q[0][1], q[0][2], a0 - Math.PI / 2, a0 + Math.PI / 2, true);
  ctx.closePath();
}
const fillChain = (ctx, P, c, s) => { chain(ctx, P, s); ctx.fillStyle = c; ctx.fill(); };
const ell = (ctx, x, y, rx, ry, c, r = 0) => { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), r, 0, TAU); if (c) { ctx.fillStyle = c; ctx.fill(); } };
function ik(ax, ay, bx, by, l1, l2, bend) {
  const dx = bx - ax, dy = by - ay, D = Math.hypot(dx, dy) || 0.01, d = clamp(D, Math.abs(l1 - l2) + 0.5, l1 + l2 - 0.05);
  const an = Math.atan2(dy, dx), a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [ax + Math.cos(an + bend * a) * l1, ay + Math.sin(an + bend * a) * l1, ax + Math.cos(an) * d, ay + Math.sin(an) * d];
}

const STAND = { hx: -16, hy: -22, sx: 13, sy: -23, dx: 23, dy: -37, ha: 0, fnx: 14, fny: 0, ffx: 19, ffy: 0, hnx: -18, hny: 0, hfx: -12, hfy: 0, tb: 0.75, tc: 0.12, rot: 0, ox: 0, oy: 0, arch: 0, eye: 1, pup: 0.72, ear: 0, mouth: 0, sit: 0 };

export class CatRig {
  constructor() { this.c = { ...STAND }; this.t = Math.random() * 9; this.blink = 2; this.snap = true; this.scv = 0; this.mood = 0; }
  // p: 플레이어 상태(또는 {st:'sit'} 같은 연출용 상태)
  update(p, dt) {
    const t = (this.t += dt), T = { ...STAND };
    const sp = Math.abs(p.vx || 0);
    let k = 18, st = p.pose || (p.dead ? 'dead' : p.st !== 'n' ? p.st : p.hurt > 0 ? 'hurt' : p.dT > 0 ? 'dash' : p.atk ? 'atk' : p.gT >= 0 ? 'guard' : !p.g ? 'air' : sp > 130 ? 'run' : sp > 8 ? 'walk' : p.land > 0.06 ? 'land' : p.idle > 12 ? 'sleep' : p.idle > 4 ? 'sit' : 'idle');
    this.state = st;
    T.ha = Math.sin(t * 1.1) * 0.03; T.tc = 0.13 + Math.sin(t * 1.7) * 0.09; T.tb = 0.7 + Math.sin(t * 0.9) * 0.1;
    const foot = (ph, str, lift, duty) => { ph = ((ph % 1) + 1) % 1; if (ph < duty) return [lerp(str, -str, ph / duty), 0]; const u = (ph - duty) / (1 - duty); return [lerp(-str, str, smooth(u)), -lift * Math.sin(Math.PI * u)]; };
    const setF = (n, b, f) => { T[n + 'x'] = b + f[0]; T[n + 'y'] = f[1]; };
    switch (st) {
      case 'idle': { const b = Math.sin(t * 2.4) * 0.6; T.sy += b; T.hy += b * 0.7; T.dy += b * 1.3; break; }
      case 'sit': Object.assign(T, { hx: -10, hy: -13, sx: 7, sy: -28 + Math.sin(t * 2) * 0.5, dx: 15, dy: -45 + Math.sin(t * 2) * 0.8, fnx: 12, ffx: 16, hnx: 1, hfx: 5, tb: 0.02 + Math.sin(t * 1.2) * 0.05, tc: 0.1 + Math.sin(t * 1.2) * 0.1, sit: 1 }); T.ha = Math.sin(t * 0.6) * 0.09; k = 9; break;
      case 'sleep': Object.assign(T, { hx: -13, hy: -12.5, sx: 10, sy: -12.5 + Math.sin(t * 1.5) * 0.8, dx: 20, dy: -14, ha: 0.12, fnx: 17, ffx: 21, hnx: -2, hfx: 2, tb: -0.05, tc: -0.02, eye: 0, sit: 1, arch: -4 + Math.sin(t * 1.5) }); k = 5; break;
      case 'walk': {
        const ph = p.dist / 46, low = p.walk ? 5 : 0;
        setF('fn', 13, foot(ph + 0.25, 8, 5, 0.6)); setF('ff', 16, foot(ph + 0.75, 8, 5, 0.6)); setF('hn', -17, foot(ph, 8, 4, 0.6)); setF('hf', -14, foot(ph + 0.5, 8, 4, 0.6));
        T.sy += low + Math.sin(ph * TAU * 2) * 0.8; T.hy += low * 0.7 - Math.sin(ph * TAU * 2) * 0.8; T.dy += low * 2; T.dx += low; if (low) { T.ear = 0.35; T.pup = 0.9; T.tb = 0.1; T.tc = 0.05; } k = 30; break;
      }
      case 'run': {
        const ph = p.dist / 112, fl = Math.cos(ph * TAU), b = Math.sin(ph * TAU);
        setF('fn', 13, foot(ph + 0.08, 19, 11, 0.36)); setF('ff', 17, foot(ph - 0.06, 19, 11, 0.36)); setF('hn', -13, foot(ph + 0.52, 19, 10, 0.36)); setF('hf', -9, foot(ph + 0.42, 19, 10, 0.36));
        T.hx += 2.5 * -fl; T.sx += 3 * -fl + 2; T.hy += 2 + b * 2.2; T.sy += 2 - b * 2.2; T.arch = -fl * 3.2 - 1; T.dx += 4 - fl * 2; T.dy += 5 - b * 1.4; T.ha = 0.04 + b * 0.04; T.rot = b * 0.06;
        T.tb = 0.25 + b * 0.16; T.tc = 0.05 + Math.sin(ph * TAU - 1) * 0.07; T.ear = 0.25; T.oy = -Math.max(0, -b) * 2; k = 40; break;
      }
      case 'air': {
        const u = clamp((p.vy + 420) / 840, 0, 1);
        Object.assign(T, { rot: lerp(-0.34, 0.16, u), fnx: lerp(27, 20, u), fny: lerp(-17, -3, u), ffx: lerp(31, 24, u), ffy: lerp(-21, -7, u), hnx: lerp(-31, -17, u), hny: lerp(0, -7, u), hfx: lerp(-27, -11, u), hfy: lerp(2, -8, u), tb: lerp(-0.05, 1.1, u), tc: lerp(-0.04, 0.1, u), dx: 27, dy: lerp(-36, -38, u), arch: lerp(2, -4, u), ear: lerp(0.3, -0.1, u), pup: 0.8 }); k = 16; break;
      }
      case 'land': Object.assign(T, { hy: -15, sy: -15, dy: -25, dx: 27, fnx: 18, ffx: 22, hnx: -20, hfx: -15, tb: 0.9 }); k = 30; break;
      case 'hang': { const sw = Math.sin(t * 3) * 2; Object.assign(T, { hx: -5, hy: -2, sx: 2, sy: -24, dx: 4, dy: -39, ha: -0.35, fnx: 17, fny: -34, ffx: 20, ffy: -34, hnx: 1 + sw, hny: 19, hfx: -5 - sw, hfy: 21, tb: -1.1, tc: 0.14 + sw * 0.03, pup: 0.8 }); k = 24; break; }
      case 'climb': { const u = clamp(p.ct, 0, 1); Object.assign(T, { hx: lerp(-5, -15, u), hy: lerp(-4, -20, u), sx: lerp(4, 13, u), sy: lerp(-26, -21, u), dx: lerp(8, 26, u), dy: lerp(-42, -34, u), fnx: 17, fny: lerp(-30, 0, u), ffx: 21, ffy: lerp(-30, 0, u), hnx: lerp(12, -16, u), hny: lerp(-4, 0, u), hfx: lerp(6, -11, u), hfy: lerp(8, 0, u), tb: -0.4, tc: 0.15 }); k = 26; break; }
      case 'cling': { const a = Math.sin((p.dist / 26) * Math.PI), m = Math.abs(p.vy) > 5 ? 1 : 0.3; Object.assign(T, { hx: -2, hy: -3, sx: 1, sy: -27, dx: 2, dy: -42, ha: -0.5, fnx: 15, fny: -38 - a * 7 * m, ffx: 15, ffy: -36 + a * 7 * m, hnx: 13, hny: 3 + a * 6 * m, hfx: 13, hfy: 5 - a * 6 * m, tb: -0.9, tc: 0.2, pup: 0.7 }); k = 26; break; }
      case 'dash': Object.assign(T, { hx: -19, hy: -15, sx: 16, sy: -15, dx: 31, dy: -22, fnx: 37, fny: -6, ffx: 33, ffy: -3, hnx: -37, hny: -5, hfx: -33, hfy: -2, tb: 0.05, tc: 0, ear: 0.6, pup: 0.2 }); k = 45; break;
      case 'guard': Object.assign(T, { hx: -12, hy: -17, sx: 3, sy: -35, dx: 10, dy: -50, ha: 0.1, fnx: 23, fny: -42, ffx: 20, ffy: -32, hnx: -14, hfx: -5, tb: 0.1, tc: -0.06, ear: 0.5, pup: 0.15 }); k = 45; break;
      case 'atk': {
        const n = p.atk, u = clamp(p.at / 0.15, 0, 1), e = smooth(u);
        T.pup = 0.15; T.ear = 0.4; k = 60; T.sx += 4; T.dx += 5; T.dy += 3;
        if (n === 4) { T.rot = (p.at / 0.28) * TAU; Object.assign(T, { hx: -12, sx: 11, dx: 21, dy: -32, fnx: 30, fny: -26, ffx: 27, ffy: -12, hnx: -26, hny: -10, hfx: -23, hfy: -20, arch: -4 }); this.c.rot = T.rot; }
        else if (n === 3) { const r = Math.sin(u * Math.PI); Object.assign(T, { hx: -13, hy: -19, sx: 7 + e * 7, sy: -31 - r * 7 + e * 5, dx: 18 + e * 8, dy: -47 - r * 6 + e * 8, fnx: lerp(12, 42, e), fny: lerp(-56, -12, e), ffx: lerp(9, 38, e), ffy: lerp(-50, -8, e), mouth: 1 }); }
        else { const A = n === 1 ? ['fn', 'ff'] : ['ff', 'fn']; T[A[0] + 'x'] = lerp(8, 43, Math.sin(e * 1.9)); T[A[0] + 'y'] = lerp(n === 1 ? -44 : -8, n === 1 ? -12 : -38, e); T[A[1] + 'x'] = 17; }
        break;
      }
      case 'hurt': Object.assign(T, { rot: -0.3, hy: -18, dx: 19, dy: -33, fnx: 22, fny: -14, ffx: 25, ffy: -20, hnx: -24, hny: -8, eye: 0.1, ear: 0.8, tb: 0.9, arch: -5, mouth: 1 }); k = 40; break;
      case 'dead': Object.assign(T, { hx: -15, hy: -12, sx: 12, sy: -12, dx: 25, dy: -13, ha: 0.15, fnx: 26, ffx: 22, fny: -1, hnx: -27, hny: -1, hfx: -22, eye: 0, tb: -0.1, tc: 0.02, arch: 1 }); k = 10; break;
    }
    if (this.mood > 0) this.mood -= dt; this.blink -= dt; if (this.blink < 0) this.blink = 1.8 + Math.random() * 3.5; if (this.blink < 0.1) T.eye = 0;
    const a = this.snap ? 1 : 1 - Math.exp(-dt * k); this.snap = false;
    for (const q in T) this.c[q] = lerp(this.c[q], T[q], q === 'eye' ? 0.6 : a);
    if (st !== 'atk' || p.atk !== 4) { if (this.c.rot > Math.PI) this.c.rot -= TAU; }
    this.scv = lerp(this.scv, clamp(sp / 300 + (p.vy > 100 ? 0.5 : 0), 0, 1.3), 1 - Math.exp(-dt * 8));
  }

  draw(ctx, o = {}) {
    const c = this.c, t = this.t, fit = o.outfit || OUTFITS[0], sh = o.shadow;
    const F = fit.gold && !sh ? { ...C, fur: '#e8b548', fur2: '#cc9634', dark: '#a8701f', light: '#f7d47c', white: '#fffbe8' } : sh ? { fur: '#8a74cf', fur2: '#7460b8', dark: '#5f4aa6', light: '#a593e0', white: '#c9bcf5', shade: '#b0a0e6', ear: '#e0b8f0', nose: '#5f4aa6', iris: '#ffffff', iris2: '#ffffff' } : C;
    ctx.save(); ctx.translate(c.ox, c.oy);
    ctx.translate(0, -20); ctx.rotate(c.rot); ctx.translate(0, 20);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const leg = (ax, ay, fx, fy, front, far) => {
      const k = clamp(Math.hypot(fx - ax, fy - 2.4 - ay) / 25, 1, 1.4), flat = front && ay > -11; // 멀리 뻗으면 살짝 늘어나고, 엎드리면 팔을 편다
      let [jx, jy, ex, ey] = ik(ax, ay, fx, fy - 2.4, (front ? 12 : 13) * k, (front ? 13.5 : 14) * k, front ? 1 : -1);
      if (flat) { jx = lerp(ax, fx, 0.5); jy = -4; ex = fx; ey = fy - 2.4; }
      const col = far ? F.fur2 : F.fur;
      if (!front) fillChain(ctx, [[ax, ay, 8.6], [lerp(ax, jx, 0.6), lerp(ay, jy, 0.6), 7], [jx, jy, 4.6]], col);
      fillChain(ctx, front ? [[ax, ay, 5.4], [jx, jy, 4.2], [ex, ey, 3.2]] : [[jx, jy, 4.5], [lerp(jx, ex, 0.55), lerp(jy, ey, 0.55), 3.4], [ex, ey, 3.1]], col);
      // 줄무늬와 흰 양말
      ctx.strokeStyle = F.dark; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.75;
      for (const q of [0.15, 0.42]) { const x = lerp(jx, ex, q), y = lerp(jy, ey, q), an = Math.atan2(ey - jy, ex - jx) + Math.PI / 2; ctx.beginPath(); ctx.moveTo(x - Math.cos(an) * 3, y - Math.sin(an) * 3); ctx.lineTo(x + Math.cos(an) * 3, y + Math.sin(an) * 3); ctx.stroke(); }
      ctx.globalAlpha = 1;
      const w = far ? F.shade : F.white, q = 0.66;
      fillChain(ctx, [[lerp(jx, ex, q), lerp(jy, ey, q), 3.5], [ex, ey, 3.5]], w);
      ell(ctx, ex + 1.9, ey + 0.3, 4.5, 2.9, w); // 앞발
      ctx.strokeStyle = 'rgba(90,70,70,.45)'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(ex + 3.9, ey + 0.3); ctx.lineTo(ex + 4.2, ey + 2.3); ctx.moveTo(ex + 2.1, ey + 0.8); ctx.lineTo(ex + 2.3, ey + 2.6); ctx.stroke();
    };
    const fa = [c.sx + 1, c.sy + 5], ha = [c.hx - 1, c.hy + 3];
    // 먼 쪽 다리
    leg(fa[0] + 3, fa[1], c.ffx, c.ffy, true, true);
    leg(ha[0] + 4, ha[1], c.hfx, c.hfy, false, true);
    // 꼬리
    { let a = Math.PI + c.tb, x = c.hx - 7, y = c.hy - 3; const P = [[x, y, 4.8]], n = 7; for (let i = 0; i < n; i++) { a += c.tc + Math.sin(t * 2.6 - i * 0.55) * 0.05; x += Math.cos(a) * 5.7; y += Math.sin(a) * 5.7; P.push([x, y, 4.7 - i * 0.1]); }
      fillChain(ctx, P, F.fur);
      ctx.strokeStyle = F.dark; ctx.lineCap = 'butt'; ctx.lineWidth = 2.6; ctx.globalAlpha = 0.8; for (let i = 1; i < n - 1; i++) { const dx = P[i + 1][0] - P[i - 1][0], dy = P[i + 1][1] - P[i - 1][1], l = Math.hypot(dx, dy) || 1, r = P[i][2] - 0.1, ux = dx / l, uy = dy / l; ctx.beginPath(); ctx.moveTo(P[i][0] - uy * r, P[i][1] + ux * r); ctx.quadraticCurveTo(P[i][0] + ux * 2, P[i][1] + uy * 2, P[i][0] + uy * r, P[i][1] - ux * r); ctx.stroke(); } ctx.globalAlpha = 1; ctx.lineCap = 'round';
      fillChain(ctx, [P[n - 1], P[n]], F.dark, 1); }
    // 몸통
    const mx = (c.hx + c.sx) / 2, my = (c.hy + c.sy) / 2 + 0.5 + c.arch;
    const nk = [lerp(c.sx, c.dx, 0.62), lerp(c.sy, c.dy, 0.62), 10.2];
    const body = [[c.hx, c.hy + 0.5, 11.6], [c.hx + 6, c.hy + 1 + c.arch * 0.4, 12.8], [mx, my + 1, 12.8], [c.sx - 2, c.sy + 1, 12.6], [nk[0], nk[1], nk[2]]];
    if (c.sit > 0.3) ell(ctx, c.hx + 3, c.hy + 1, 12.5, 12, F.fur);
    chain(ctx, body, 5);
    ctx.fillStyle = F.fur; ctx.fill();
    ctx.save(); ctx.clip();
    const ux = c.sx - c.hx, uy = c.sy - c.hy, ul = Math.hypot(ux, uy) || 1, nx = uy / ul, ny = -ux / ul; // 등쪽 법선
    // 배와 가슴의 흰 털
    fillChain(ctx, [c.sit > 0.3 ? [mx, my, 3] : [c.hx + 5, c.hy - ny * 13, 4], [mx, my - ny * 13 - nx * 13, 5], [c.sx, c.sy - ny * 8 - nx * 8, 7]], F.white);
    ell(ctx, c.sx + 6, c.sy + 3, 11, 14, F.white, -0.35);
    ell(ctx, nk[0] + 5, nk[1] + 4, 9, 10, F.white, -0.4);
    // 등 하이라이트 + 고등어 줄무늬
    ctx.globalAlpha = 0.35; fillChain(ctx, [[c.hx - 4, c.hy + ny * 5, 4], [mx, my + ny * 5, 4], [c.sx - 4, c.sy + ny * 5, 4]], F.light); ctx.globalAlpha = 1;
    ctx.strokeStyle = F.dark; ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) { const u = -0.16 + i * 0.165, bx = c.hx + ux * u, by = c.hy + uy * u + Math.sin(clamp(u, 0, 1) * Math.PI) * c.arch; ctx.lineWidth = i % 2 ? 1.9 : 2.7; ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.moveTo(bx + nx * 14, by + ny * 14); ctx.quadraticCurveTo(bx + nx * 4 + 2.5, by + ny * 4, bx - 1.5 - nx * 4, by - ny * (i % 2 ? 1 : 5)); ctx.stroke(); }
    ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(c.hx - 8 + nx * 12, c.hy + ny * 12); ctx.quadraticCurveTo(mx + nx * 13, my + ny * 13.5, c.sx + nx * 14, c.sy + ny * 14); ctx.stroke();
    ctx.globalAlpha = 1; ctx.restore();
    // 가까운 쪽 다리
    if (c.sit > 0.3) { ctx.save(); ctx.globalAlpha = 1; ell(ctx, c.hx + 3, Math.min(-9, c.hy + 2), 11.5 * c.sit, 9.5, F.fur); ctx.strokeStyle = F.dark; ctx.lineWidth = 1.8; for (let i = 0; i < 3; i++) { ctx.globalAlpha = 0.55; ctx.beginPath(); ctx.arc(c.hx + 5, c.hy + 5, 4 + i * 3.1, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke(); } ctx.globalAlpha = 1; ell(ctx, c.hnx + 5, -2.6, 6.5, 2.8, F.white); ctx.restore(); }
    else leg(ha[0], ha[1], c.hnx, c.hny, false, false);
    leg(fa[0], fa[1], c.fnx, c.fny, true, false);
    // 삼각 반다나 (손그림 꾸꾸와 같은 차림: 목에 두른 띠 + 가슴 쪽으로 늘어진 삼각 천, 뒤로 짧은 매듭)
    if (fit.scarf && !sh) {
      const bx = lerp(c.sx, c.dx, 0.5), by = lerp(c.sy, c.dy, 0.48), an = Math.atan2(c.dy - c.sy, c.dx - c.sx), fl = Math.sin(t * (4 + this.scv * 8)) * (0.6 + this.scv * 1.4);
      ctx.save(); ctx.translate(bx, by); ctx.rotate(an + Math.PI / 2);
      ctx.fillStyle = fit.scarf2; ctx.beginPath(); ctx.moveTo(-10.5, -1); ctx.lineTo(-15 - this.scv * 3, -4 + fl); ctx.lineTo(-14 - this.scv * 3, 1.5 + fl); ctx.closePath(); ctx.fill(); // 뒤 매듭 끝
      ell(ctx, 0, 1, 11.4, 3.6, fit.scarf2); ell(ctx, 0.5, 0, 11, 2.9, fit.scarf);
      ctx.fillStyle = fit.scarf2; ctx.beginPath(); ctx.moveTo(-1, 2); ctx.lineTo(11.5, 1.6); ctx.quadraticCurveTo(9, 7, 5.2 + fl * 0.4, 12.5); ctx.quadraticCurveTo(1, 7, -1, 2); ctx.fill();
      ctx.fillStyle = fit.scarf; ctx.beginPath(); ctx.moveTo(0, 1.6); ctx.lineTo(10.5, 1.3); ctx.quadraticCurveTo(8.2, 6.2, 5 + fl * 0.4, 11); ctx.quadraticCurveTo(1.6, 6.2, 0, 1.6); ctx.fill();
      ctx.restore();
    }
    this.head(ctx, F, fit, sh);
    ctx.restore();
  }

  // 얼굴: 크고 둥근 머리, 아래쪽에 자리한 작은 눈, 짧은 주둥이 (실제 꾸꾸 사진 비율 참고)
  head(ctx, F, fit, sh) {
    const c = this.c, t = this.t;
    ctx.save(); ctx.translate(c.dx, c.dy); ctx.rotate(c.ha);
    const ear = (x, lean, far) => {
      ctx.save(); ctx.translate(x, -8.5); ctx.rotate(lean - c.ear * 0.7 + Math.sin(t * 0.7 + x) * 0.02);
      const w = far ? 5 : 5.8, h = far ? 11 : 12.5;
      ctx.beginPath(); ctx.moveTo(-w, 3); ctx.quadraticCurveTo(-w * 0.75, -h * 0.55, -1.5, -h + 0.8); ctx.quadraticCurveTo(0, -h - 0.8, 1.5, -h + 0.8); ctx.quadraticCurveTo(w * 0.8, -h * 0.5, w, 3); ctx.closePath(); ctx.fillStyle = far ? F.fur2 : F.fur; ctx.fill();
      ctx.beginPath(); ctx.moveTo(-w * 0.55, 2); ctx.quadraticCurveTo(-w * 0.4, -h * 0.4, 0, -h * 0.72); ctx.quadraticCurveTo(w * 0.45, -h * 0.4, w * 0.6, 2); ctx.closePath(); ctx.fillStyle = F.ear; ctx.globalAlpha = far ? 0.75 : 1; ctx.fill(); ctx.restore();
    };
    ear(8.6, 0.3, true); ear(-7.6, -0.28, false);
    const face = () => { ctx.beginPath(); ctx.moveTo(0.5, -12.6); ctx.bezierCurveTo(9.5, -12.8, 14.6, -6.5, 15.2, 0); ctx.bezierCurveTo(15.9, 7.2, 10, 12, 1.5, 12.2); ctx.bezierCurveTo(-8.5, 12.4, -15.2, 8, -14.8, 0.4); ctx.bezierCurveTo(-14.4, -7.4, -8.5, -12.5, 0.5, -12.6); ctx.closePath(); };
    face(); ctx.fillStyle = F.fur; ctx.fill();
    ctx.save(); face(); ctx.clip();
    // 흰 볼과 턱, 콧등 옆으로 올라가는 흰 줄
    ctx.fillStyle = F.white; ctx.beginPath(); ctx.moveTo(-13, 14); ctx.bezierCurveTo(-12, 7.5, -7, 5.2, -1, 5.6); ctx.bezierCurveTo(3, 5.8, 5, 3.6, 6.4, 2.6); ctx.bezierCurveTo(7.6, 0.4, 8.3, -1.5, 8.7, -4.6); ctx.bezierCurveTo(9.4, -1.2, 9.6, 1.4, 11.4, 3.6); ctx.lineTo(17, 6); ctx.lineTo(17, 15); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.5; ell(ctx, 5.4, 3.6, 2.5, 1.8, F.light, -0.3); ctx.globalAlpha = 1; // 코 옆 갈색 무늬
    ctx.strokeStyle = F.dark; ctx.globalAlpha = 0.72; ctx.lineWidth = 1.9; ctx.lineCap = 'round';
    for (const [x, y, x2, y2] of [[-1.4, -12.5, -0.2, -7.6], [3.4, -12.8, 4, -7], [8, -12, 7.6, -7.8]]) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke(); }
    ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-15, -2.8); ctx.quadraticCurveTo(-11, -2.2, -8, -1.2); ctx.moveTo(-15, 2.4); ctx.quadraticCurveTo(-11, 2.6, -7.6, 2.2); ctx.stroke();
    ctx.globalAlpha = 1;
    if (!sh) { ell(ctx, -3.8, 6.4, 3, 1.8, 'rgba(255,140,150,.42)'); ell(ctx, 13.6, 5.6, 2, 1.6, 'rgba(255,140,150,.42)'); }
    ctx.restore();
    // 눈: 작고 동그랗게, 동공을 크게
    const mood = this.mood > 0 ? 'joy' : this.state === 'hurt' ? 'ouch' : null;
    const eye = (x, y, rx, ry, d) => {
      const o = c.eye, ln = sh ? F.iris : '#2b211d'; ctx.strokeStyle = ln; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
      if (mood === 'joy') { ctx.beginPath(); ctx.arc(x, y + 1.2, rx * 1.1, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke(); return; }
      if (mood === 'ouch') { ctx.beginPath(); ctx.moveTo(x - d * 2, y - 2); ctx.lineTo(x + d * 1.4, y); ctx.lineTo(x - d * 2, y + 2); ctx.stroke(); return; }
      if (o < 0.35) { ctx.beginPath(); ctx.arc(x, y - 1, rx * 1.1, Math.PI * 0.14, Math.PI * 0.86); ctx.stroke(); return; }
      if (sh) { ell(ctx, x, y, rx, ry * o, F.iris); return; }
      ell(ctx, x, y, rx + 0.4, (ry + 0.4) * o, '#4a3a30'); ell(ctx, x, y, rx, ry * o, F.iris); ell(ctx, x, y + ry * 0.45, rx * 0.8, ry * 0.5 * o, '#d3d27c');
      ell(ctx, x + 0.15, y, rx * lerp(0.56, 0.9, c.pup), ry * o * lerp(0.78, 0.9, c.pup), '#1b1513'); ell(ctx, x + 0.9, y - 1.15, 0.95, 0.95 * o, '#fff'); ell(ctx, x - 0.8, y + 1.1, 0.42, 0.42 * o, 'rgba(255,255,255,.85)');
    };
    eye(1.6, 0.9, 2.4, 2.65, 1); if (fit.hat === 'patch') { ctx.strokeStyle = '#3a3550'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-13, -4); ctx.quadraticCurveTo(2, -4.6, 14, -3); ctx.stroke(); ell(ctx, 11.6, 0.8, 3, 3.5, '#3a3550'); } else eye(11.8, 0.9, 1.85, 2.55, -1);
    // 코와 ω 입
    ctx.fillStyle = F.nose; ctx.beginPath(); ctx.moveTo(6.9, 4); ctx.quadraticCurveTo(8.6, 3.2, 10.2, 4); ctx.quadraticCurveTo(9.8, 5.8, 8.6, 6); ctx.quadraticCurveTo(7.3, 5.8, 6.9, 4); ctx.fill();
    if (c.mouth > 0.4) { ell(ctx, 8.6, 8.4, 1.9, 2.1 * c.mouth, '#9a3b45'); ell(ctx, 8.6, 9.2, 1.2, 1 * c.mouth, '#ff9aa2'); }
    ctx.strokeStyle = sh ? F.iris : '#6a4a44'; ctx.lineWidth = 0.85; ctx.beginPath(); ctx.moveTo(8.6, 6); ctx.lineTo(8.6, 6.6); ctx.moveTo(5.9, 6.8); ctx.quadraticCurveTo(7.2, 8.5, 8.6, 6.6); ctx.quadraticCurveTo(10, 8.5, 11.1, 6.8); ctx.stroke();
    if (!sh) { ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 0.5; ctx.beginPath(); for (const i of [-1, 1]) { ctx.moveTo(-4.5, 7 + i * 1.1); ctx.quadraticCurveTo(-11, 6.6 + i * 1.8, -17.5, 7 + i * 3); ctx.moveTo(13.4, 6.6 + i); ctx.quadraticCurveTo(17, 6 + i * 1.6, 20.5, 6 + i * 2.8); } ctx.stroke(); }
    if (!sh) this.hat(ctx, fit);
    ctx.restore();
  }
  hat(ctx, fit) {
    if (fit.hat === 'ribbon') { ctx.save(); ctx.translate(-7, -14); ell(ctx, -4.6, -1, 4.8, 3.6, '#ff8fb4', 0.5); ell(ctx, 4.6, -2, 4.8, 3.6, '#ff8fb4', -0.5); ell(ctx, 0, -1, 2.2, 2.4, '#e0608f'); ctx.restore(); }
    if (fit.hat === 'nightcap') { ctx.fillStyle = '#7fb4f0'; ctx.beginPath(); ctx.moveTo(-9.5, -9.5); ctx.bezierCurveTo(-8, -22, 4, -25, -9, -29); ctx.bezierCurveTo(-1, -31, 10, -24, 9.5, -10); ctx.closePath(); ctx.fill(); ell(ctx, 0, -10, 11, 3, '#fffaf0', 0.02); ell(ctx, -10.5, -28.5, 3.4, 3.4, '#fff3b8'); for (const [a, b] of [[-2, -15], [4, -18], [1, -23]]) ell(ctx, a, b, 1.1, 1.1, '#fff3b8'); }
    if (fit.hat === 'crown') { ctx.fillStyle = '#ffd75e'; ctx.strokeStyle = '#d99a2a'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(-7, -11); ctx.lineTo(-8.5, -20); ctx.lineTo(-3.5, -15.5); ctx.lineTo(0.5, -22); ctx.lineTo(4.5, -15.5); ctx.lineTo(9.500, -19.5); ctx.lineTo(8, -11); ctx.closePath(); ctx.fill(); ctx.stroke(); ell(ctx, 0.6, -14, 1.7, 1.9, '#ff7a9a'); }
    if (fit.hat === 'shades') { ctx.fillStyle = '#2b2740'; ctx.beginPath(); ctx.roundRect(-3.2, -2.6, 9, 6.6, 3); ctx.roundRect(8.4, -2.6, 6.4, 6.4, 2.8); ctx.fill(); ctx.strokeStyle = '#2b2740'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(-13, -1); ctx.lineTo(10, -0.8); ctx.stroke(); ctx.strokeStyle = 'rgba(190,220,255,.9)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-1, 2); ctx.lineTo(1.6, -1.2); ctx.moveTo(10, 2); ctx.lineTo(11.6, -1.2); ctx.stroke(); }
  }
}

// ───────── 적 ─────────
export function drawEnemy(ctx, e, t) {
  if (e.k === 'bunny' || e.k === 'bun') return bunny(ctx, e, t);
  if (e.k === 'bat') return bat(ctx, e, t);
  if (e.k === 'cobra') return cobra(ctx, e, t);
  return rat(ctx, e, t);
}
const KIND = {
  rat: { s: 1, fur: '#a9a3b5', fur2: '#8a8399', robe: '#ef7f86', robe2: '#d0616c', sash: '#ffd98a', hat: '#fdf6e6', eye: '#3a2a3a' },
  spear: { s: 1.02, fur: '#c2a583', fur2: '#a08463', robe: '#58b5b0', robe2: '#3f9793', sash: '#fff0c0', hat: '#a9743f', eye: '#3a2a3a' },
  brute: { s: 1.62, fur: '#9088a0', fur2: '#726a84', robe: '#7c9be0', robe2: '#5f7cc4', sash: '#ff8a7a', hat: '#b9c0d0', eye: '#3a2a3a' },
  boss: { s: 1.36, fur: '#d5cfe2', fur2: '#aea6c2', robe: '#8d5fd3', robe2: '#6f45b5', sash: '#ffd75e', hat: '#ffd75e', eye: '#d03a7a' },
};
function rat(ctx, e, t) {
  const K = KIND[e.k], st = e.st, mv = Math.abs(e.vx) > 12 && !['stun', 'hurt', 'dead'].includes(st), ph = (e.x / 15) , bob = mv ? Math.abs(Math.sin(ph)) * 2 : Math.sin(t * 2.6 + e.hx) * 0.7;
  ctx.save(); ctx.scale(K.s, K.s); ctx.lineCap = 'round';
  if (st === 'dead' && e.k !== 'boss') { ctx.translate(0, -8); ctx.rotate(-Math.min(1.5, e.t * 6)); ctx.translate(0, 8); }
  let lean = 0, arm = 0.5, armL = 12;
  const W = { wind: 1, swind: 1, cwind: 1 }[st];
  if (W) { const u = clamp(e.t / 0.35, 0, 1); lean = -0.2 * u; arm = lerp(0.5, -2.2, smooth(u)); }
  if (st === 'strike') { lean = 0.3; arm = lerp(-2.2, 1.1, clamp(e.t / 0.09, 0, 1)); }
  if (st === 'rec') { lean = 0.24; arm = e.k === 'brute' ? 1.25 : lerp(1.1, 0.5, clamp(e.t * 2, 0, 1)); }
  if (st === 'hurt') lean = -0.4; if (st === 'guard') { arm = -1.1; lean = -0.1; }
  if (st === 'stun') { lean = Math.sin(t * 7) * 0.14; arm = 1.5; } if (st === 'charge') { lean = 0.5; arm = 0.2; }
  if (['orbs', 'pillars', 'summon', 'intro'].includes(st)) arm = -0.35 + Math.sin(t * 6) * 0.1;
  if (e.k === 'boss' && st !== 'stun' && st !== 'dead') ctx.translate(0, -5 + Math.sin(t * 2.4) * 2.5);
  if (e.k === 'boss' && st === 'dead') ctx.rotate(Math.sin(e.t * 20) * 0.04);
  // 꼬리
  { const P = [[-7, -9, 2.2]]; let a = Math.PI * 0.94, x = -7, y = -9; for (let i = 0; i < 6; i++) { a += 0.13 + Math.sin(t * 3 - i * 0.7) * 0.12; x += Math.cos(a) * 5; y += Math.sin(a) * 5; P.push([x, Math.min(y, -1), 2 - i * 0.25]); } fillChain(ctx, P, '#c48a90', 3); }
  // 망토
  if (e.k === 'boss') { const w = Math.sin(t * 3) * 2; ctx.fillStyle = '#ff8aa8'; ctx.beginPath(); ctx.moveTo(4, -40); ctx.quadraticCurveTo(-16, -30, -18 + w, 2); ctx.quadraticCurveTo(-8, -3, 6, 1); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#e0688c'; ctx.beginPath(); ctx.moveTo(0, -36); ctx.quadraticCurveTo(-10, -20, -9 + w, 0); ctx.lineTo(3, 0); ctx.fill(); }
  // 다리
  const L = (o) => { const s = mv ? Math.sin(ph + o) * 7 : o ? -4 : 5, l = mv ? Math.max(0, Math.cos(ph + o)) * 4 : 0; fillChain(ctx, [[o ? -2 : 2, -14, 4.2], [s * 0.6 + 1, -7 - l, 3.2], [s, -2 - l, 2.6]], o ? K.fur2 : K.fur, 3); ell(ctx, s + 2.5, -1.6 - l, 4.6, 2, '#c48a90'); };
  L(Math.PI); L(0);
  ctx.translate(0, -14 - bob); ctx.rotate(lean); ctx.translate(0, 14);
  // 몸
  fillChain(ctx, [[0, -15, 9.2], [0.5, -23, 9], [2, -31, 6.6]], K.robe); ctx.save(); ctx.clip(); ctx.fillStyle = K.robe2; ctx.fillRect(-14, -40, 10, 40); ell(ctx, 8, -27, 5, 8, K.fur); ctx.fillStyle = K.sash; ctx.fillRect(-12, -19, 26, 3.6); if (e.k === 'brute') { ctx.fillStyle = '#8d8f99'; ctx.fillRect(-12, -34, 26, 9); ctx.fillStyle = '#b5b7c0'; ctx.fillRect(-12, -34, 26, 2); } ctx.restore();
  // 머리
  ctx.save(); ctx.translate(4, -39); if (st === 'stun') ctx.rotate(0.25);
  ell(ctx, -5.5, -6.5, 5.6, 6, K.fur2); ell(ctx, -5, -6.3, 3.6, 4.1, '#d49aa0');
  ctx.beginPath(); ctx.moveTo(-8, 1); ctx.bezierCurveTo(-9, -8, 0, -10.5, 6, -6.5); ctx.quadraticCurveTo(12, -2.4, 17.5, 0.6); ctx.quadraticCurveTo(18, 3, 15, 3.4); ctx.quadraticCurveTo(5, 8, -3, 7); ctx.quadraticCurveTo(-7.5, 6, -8, 1); ctx.fillStyle = K.fur; ctx.fill();
  ell(ctx, 17.3, 1, 1.9, 1.7, '#e0788a'); ctx.fillStyle = '#fff8e0'; ctx.fillRect(12.8, 3.2, 1.7, 3); ctx.fillRect(14.8, 3, 1.4, 2.6);
  ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 0.5; ctx.beginPath(); for (let i = -1; i < 2; i++) { ctx.moveTo(13, 1.5); ctx.lineTo(5, 3 + i * 3.5); } ctx.stroke();
  if (st === 'stun' || st === 'dead') { ctx.strokeStyle = '#1c1420'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(4, -4); ctx.lineTo(8, -0.5); ctx.moveTo(8, -4); ctx.lineTo(4, -0.5); ctx.stroke(); }
  else { ell(ctx, 6, -2, 1.8, 2.1, K.eye); ell(ctx, 6.6, -2.8, 0.7, 0.7, '#fff'); ctx.strokeStyle = '#5a4a60'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(3, -6); ctx.lineTo(8.2, -4.4); ctx.stroke(); }
  if (e.k === 'brute') { ctx.fillStyle = K.hat; ctx.beginPath(); ctx.arc(0, -5, 8.6, Math.PI * 1.02, Math.PI * 1.96); ctx.fill(); ctx.fillStyle = '#b5b7c0'; ctx.fillRect(-9, -6.6, 18, 2.2); fillChain(ctx, [[0, -13, 1.6], [0, -18, 0.4]], '#b5b7c0', 1); }
  else if (e.k === 'boss') { ctx.fillStyle = K.hat; ctx.strokeStyle = '#d99a2a'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(-7, -7); ctx.lineTo(-9, -18); ctx.lineTo(-3.6, -12.5); ctx.lineTo(0.5, -21); ctx.lineTo(4.5, -12.5); ctx.lineTo(10, -17.5); ctx.lineTo(8, -6.5); ctx.closePath(); ctx.fill(); ctx.stroke(); ell(ctx, 0.5, -10, 1.9, 2.1, '#ff6fa6'); ctx.strokeStyle = '#8f7fae'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(12.5, 3.6); ctx.quadraticCurveTo(14, 7, 18, 6); ctx.moveTo(12, 3.6); ctx.quadraticCurveTo(9, 7.5, 6, 6); ctx.stroke(); }
  else if (e.k === 'spear') { ell(ctx, 0.2, -8, 8.6, 5.4, K.hat, -0.06); ctx.strokeStyle = '#8a5a2c'; ctx.lineWidth = 0.8; for (let i = -2; i < 3; i++) { ctx.beginPath(); ctx.moveTo(i * 3, -13); ctx.lineTo(i * 3.6, -5); ctx.stroke(); } fillChain(ctx, [[0, -13, 1.3], [1.5, -17, 0.9]], '#7a4f28', 1); }
  else { ctx.fillStyle = K.hat; ctx.strokeStyle = '#c9bda0'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(-11, -5.5); ctx.lineTo(-0.5, -18); ctx.lineTo(10.5, -5.5); ctx.quadraticCurveTo(0, -9, -11, -5.5); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-5, -11); ctx.lineTo(2, -10.5); ctx.moveTo(-6.5, -9); ctx.lineTo(5, -8.6); ctx.stroke(); } // 종이 모자
  ctx.restore();
  // 무기 팔
  ctx.save(); ctx.translate(3, -27); ctx.rotate(arm);
  if (e.k === 'spear') {
    const ex = st === 'strike' ? 24 : st === 'wind' ? -12 : 2; ctx.rotate(-arm - lean + (st === 'wind' || st === 'strike' || st === 'rec' ? 0.04 : -0.6)); ctx.translate(ex, 0);
    ctx.strokeStyle = '#b6c0d2'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-26, 2); ctx.lineTo(42, 2); ctx.stroke(); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(42, -4); ctx.lineTo(42, 8); for (const q of [-4, 0, 4, 8]) { ctx.moveTo(42, q); ctx.lineTo(57, q); } ctx.stroke(); // 커다란 포크
    fillChain(ctx, [[-ex - 1, 0, 3.6], [9, 2, 3]], K.robe, 2); ell(ctx, 10, 2, 3.2, 3.2, K.fur);
  } else {
    fillChain(ctx, [[0, 0, 4], [armL, 0, 3]], K.robe, 2); ell(ctx, armL + 1, 0, 3.4, 3.4, K.fur);
    ctx.translate(armL + 1, 0); ctx.rotate(-0.9);
    if (e.k === 'brute') { ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(26, 0); ctx.stroke(); ctx.fillStyle = '#f0b83c'; ctx.beginPath(); ctx.moveTo(20, -11); ctx.lineTo(35, -8); ctx.lineTo(35, 8); ctx.lineTo(20, 11); ctx.closePath(); ctx.fill(); ell(ctx, 25, -4, 2, 2.4, '#b97f1c'); ell(ctx, 30, 3, 2.4, 2, '#b97f1c'); ell(ctx, 24, 5, 1.4, 1.4, '#b97f1c'); }
    else if (e.k === 'boss') { ctx.strokeStyle = '#d9a93c'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(26, 0); ctx.stroke(); ctx.fillStyle = '#ffe27a'; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, r = i % 2 ? 4.6 : 10; ctx.lineTo(32 + Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); ctx.lineWidth = 1; ctx.stroke(); ell(ctx, 32, 0, 2.6, 2.6, '#ff8ac0'); }
    else { ctx.fillStyle = '#e2b06c'; ctx.beginPath(); ctx.moveTo(1, -3); ctx.lineTo(27, -3); ctx.lineTo(33, 0); ctx.lineTo(27, 3); ctx.lineTo(1, 3); ctx.closePath(); ctx.fill(); ctx.strokeStyle = '#b57f3c'; ctx.lineWidth = 0.9; ctx.stroke(); ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(25, 0); ctx.stroke(); ctx.strokeStyle = '#ff7a6a'; // 나무 장난감 칼
      ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(1.5, -4.5); ctx.lineTo(1.5, 4.5); ctx.stroke(); }
  }
  ctx.restore(); ctx.restore();
}
function bat(ctx, e, t) {
  const f = Math.sin(t * (e.st === 'dive' ? 9 : 17) + e.hx) * (e.st === 'dive' ? 0.3 : 0.8); ctx.save(); if (e.st === 'dead') ctx.rotate(e.t * 8); if (e.st === 'wind') ctx.translate(Math.sin(t * 60), 0);
  for (const s of [-1, 1]) { ctx.save(); ctx.scale(s, 1); ctx.rotate(-f * 0.6); ctx.fillStyle = s < 0 ? '#8d78c9' : '#a893e0'; ctx.beginPath(); ctx.moveTo(4, -3); ctx.quadraticCurveTo(14, -17, 29, -8); ctx.quadraticCurveTo(25, -3, 24, 4); ctx.quadraticCurveTo(19, -1, 15, 5); ctx.quadraticCurveTo(11, 0, 4, 5); ctx.fill(); ctx.restore(); }
  ell(ctx, 0, 1, 8.5, 8.8, '#7a64b8'); ctx.fillStyle = '#7a64b8'; ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(-6, -13); ctx.lineTo(-0.5, -6); ctx.moveTo(6, -4); ctx.lineTo(6, -13); ctx.lineTo(0.5, -6); ctx.fill();
  const r = e.st === 'wind' || e.st === 'dive'; ell(ctx, -2.4, -1, 2, 2, r ? '#ff4b3c' : '#ffd24a'); ell(ctx, 3.2, -1, 2, 2, r ? '#ff4b3c' : '#ffd24a'); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-2, 4); ctx.lineTo(-1, 7); ctx.lineTo(0, 4); ctx.moveTo(1, 4); ctx.lineTo(2, 7); ctx.lineTo(3, 4); ctx.fill(); ctx.restore();
}
function cobra(ctx, e, t) {
  ctx.save(); const up = e.st === 'patrol' ? 0.35 : e.st === 'dead' ? Math.max(0, 1 - e.t * 3) : 1; e.u = lerp(e.u === undefined ? up : e.u, up, 0.15); const u = e.u, sw = Math.sin(t * 2.6) * 3 * u, bk = e.st === 'wind' ? -7 * clamp(e.t * 3, 0, 1) : 0;
  if (u > 0.4) { const hy = -24 - 24 * u; fillChain(ctx, [[0, -18, 5], [sw * 0.5 - 3, -28, 5], [sw + bk, hy + 8, 5.4]], '#7fcf8a', 4); ell(ctx, sw + bk, hy + 5, 10.5 * u, 10, '#5fb574'); ell(ctx, sw + bk + 1, hy + 6, 6.5 * u, 7.4, '#fff0a8'); ctx.strokeStyle = '#5fb574'; ctx.lineWidth = 1; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(sw + bk - 4, hy + 3 + i * 3.4); ctx.lineTo(sw + bk + 6, hy + 3 + i * 3.4); ctx.stroke(); } ell(ctx, sw + bk + 4, hy - 2, 8, 5.4, '#8fdc98'); ell(ctx, sw + bk + 7, hy - 3.4, 1.9, 2, e.st === 'wind' ? '#ff4b3c' : '#3a2a3a'); if (Math.sin(t * 5) > 0.5) { ctx.strokeStyle = '#e0413a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(sw + bk + 12, hy); ctx.lineTo(sw + bk + 18, hy + 1); ctx.stroke(); } }
  // 도깨비 상자
  ctx.fillStyle = '#ffb45e'; ctx.beginPath(); ctx.roundRect(-17, -25, 34, 25, 4); ctx.fill(); ctx.fillStyle = '#ff8a7a'; ctx.fillRect(-17, -16, 34, 6); ctx.fillStyle = '#fff3c8'; ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU - Math.PI / 2, r = i % 2 ? 2.8 : 6; ctx.lineTo(Math.cos(a) * r, -13 + Math.sin(a) * r); } ctx.fill(); ell(ctx, 0, -25, 15, 3.2, '#e08f3c'); ell(ctx, 0, -25, 12, 2, '#8a5424'); ctx.restore();
}

// 먼지토끼 (임시 코드 그림): 동글동글 먼지 덩어리에 긴 귀, 어둠 속에서도 보이는 노란 눈. 예고(wind) 때 몸을 웅크리고, 휘청(stun) 때 기울어진다
function bunny(ctx, e, t) {
  const sm = e.k === 'bun', s = sm ? 0.68 : 1, st = e.st, sq = st === 'wind' ? 0.8 + Math.sin(t * 40) * 0.04 : st === 'ram' ? 1.12 : 1, tilt = st === 'stun' ? Math.sin(t * 9) * 0.35 : 0;
  ctx.save(); ctx.scale(s, s); ctx.rotate(tilt);
  const E = (a, b, rx, ry, c, r = 0) => { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(a, b, rx, ry, r, 0, TAU); ctx.fill(); };
  for (const d of [-1, 1]) E(d * 7, -38 * sq - 8, 5, 13, '#bdb2cc', d * 0.25); for (const d of [-1, 1]) E(d * 7, -38 * sq - 8, 2.4, 9, '#e8b8c8', d * 0.25);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + t * 0.6; E(Math.cos(a) * 14, -16 * sq + Math.sin(a) * 12 * sq, 8, 7, i % 2 ? '#a99cb8' : '#c4b8d2'); }
  E(0, -16 * sq, 15, 14 * sq, '#d0c6dc');
  const ey = -19 * sq; E(-5, ey, 3.4, 3.8, '#2a2236'); E(5, ey, 3.4, 3.8, '#2a2236'); E(-5, ey, 2.2, 2.6, st === 'wind' ? '#ff6a5a' : '#ffe14a'); E(5, ey, 2.2, 2.6, st === 'wind' ? '#ff6a5a' : '#ffe14a');
  E(0, -12 * sq, 2.2, 1.6, '#e88aa4');
  ctx.restore();
}
