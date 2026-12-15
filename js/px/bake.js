// 플레이스홀더 굽기: 실제 픽셀 에셋이 오기 전까지 기존 벡터 그림을 정해진 픽셀 밀도(월드 ×2/3)로 그린 뒤
// 알파·팔레트를 굳히고 1px 외곽선을 둘러 아틀라스로 만든다. 결과는 실제 에셋과 같은 JSON 구조로 레지스트리에 들어간다.
import { CatRig, drawEnemy, OUTFITS } from '../rig.js';
import { THEMES } from '../art.js';
import { TAU, clamp, hash2 } from '../util.js';
import { PX } from './config.js';
import { mkc, ctx2, pixelize, pack, rgb } from './pixel.js';
import { addSheet, THEME_KEY, REG } from './atlas.js';

const S = PX.S, OL = PX.OUTLINE;
// 꾸꾸 마스터 팔레트(STYLE_BIBLE 1-3) — 여기에 맞춰 굳혀야 gold·shadow 스왑 표가 그대로 먹는다
export const CAT_PAL = ['#332928', '#4A3F3B', '#6E5E54', '#948274', '#FFF9F0', '#E3D9D4', '#A8C957', '#D9EB82', '#F0A8AD', '#C4746C', '#241926', '#FFFDF7'];
const NONE = { id: 'none' };
// 그리기 함수 fn(ctx)를 피벗 (cx,cy)인 캔버스에 S배로 그려 굳힌다
function bakeOne(w, h, cx, cy, fn, o = {}) {
  const c = mkc(w, h), x = ctx2(c); x.imageSmoothingEnabled = true; x.translate(cx, cy); x.scale(o.scale || S, o.scale || S); x.lineCap = 'round'; x.lineJoin = 'round'; fn(x);
  const b = pixelize(c, { outline: o.outline === false ? null : OL, palette: o.palette, share: o.share });
  return { c, b, px: cx - b.x, py: cy - b.y };
}
// 이미지 그리기를 무시하는 컨텍스트(벡터 코드 속 흐린 빛무리 제거)
const noImg = (c) => new Proxy(c, { get(t, k) { if (k === 'drawImage') return () => {}; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; }, set(t, k, v) { t[k] = v; return true; } });
function sheet(prefix, list, anims) {
  const items = list.filter((q) => q.b), img = pack(items), frames = {};
  for (const q of items) frames[q.name] = { x: q.sx, y: q.sy, w: q.b.w, h: q.b.h, pivot: { x: q.px, y: q.py }, anchors: q.anchors || {} };
  addSheet(prefix, img, { frames, animations: anims }); return img;
}

// ───────── 꾸꾸 ─────────
// 클립 이름·프레임 수는 STYLE_BIBLE 2-2 와 같다. by:'u'/'dist' 는 플레이스홀더가 게임 상태에 맞춰 프레임을 고르는 방식(실제 에셋은 fps 재생)
const P0 = { st: 'n', g: 1, vx: 0, vy: 0, dist: 0, idle: 0, land: 0, hurt: 0, dT: 0, atk: 0, at: 0, gT: -1, dead: 0, ct: 0, walk: 0 };
const CLIPS = {
  idle: { n: 4, fps: 6, f: (i) => ({ p: {}, t: i * 0.65, blink: i === 3 }) },
  sit: { n: 4, fps: 5, f: (i) => ({ p: { pose: 'sit' }, t: i * 0.8, blink: i === 2 }) },
  sleep: { n: 4, fps: 3, f: (i) => ({ p: { pose: 'sleep' }, t: i * 1.05 }) },
  walk: { n: 6, by: 'dist', stride: 46, f: (i) => ({ p: { walk: 1, vx: 80, dist: (i / 6) * 46 } }) },
  run: { n: 6, by: 'dist', stride: 112, events: { 1: 'step', 4: 'step' }, f: (i) => ({ p: { vx: 300, dist: (i / 6) * 112 } }) },
  jump_up: { n: 3, by: 'u', f: (i) => ({ p: { g: 0, vy: [-650, -420, -160][i] } }) },
  jump_fall: { n: 2, by: 'u', f: (i) => ({ p: { g: 0, vy: [220, 600][i] } }) },
  land: { n: 3, fps: 16, loop: false, f: (i) => ({ p: { land: 0.1 }, blend: [0, 0.35, 0.7][i] }) },
  dash: { n: 3, fps: 18, loop: false, f: (i) => ({ p: i ? { dT: 0.1 } : { vx: 300, dist: 20 }, t: i * 0.1, pre: !i }) },
  claw_1: { n: 4, by: 'u', f: (i) => ({ p: { atk: 1, at: i * 0.05 } }) },
  claw_2: { n: 4, by: 'u', f: (i) => ({ p: { atk: 2, at: i * 0.05 } }) },
  claw_3: { n: 5, by: 'u', f: (i) => ({ p: { atk: 3, at: i * 0.0375 } }) },
  air_spin: { n: 4, by: 'u', f: (i) => ({ p: { atk: 4, g: 0, at: (i / 4) * 0.28 }, hide: 1 }) },
  guard: { n: 2, fps: 10, loop: false, f: (i) => ({ p: { gT: 0.1 }, t: i * 0.3 }) },
  parry: { n: 3, fps: 18, loop: false, f: (i) => ({ p: i === 1 ? { atk: 2, at: 0.1 } : { gT: 0.1 }, t: i * 0.3 }) },
  cling: { n: 4, by: 'dist', stride: 52, f: (i) => ({ p: { st: 'cling', vy: -100, dist: (i / 4) * 52 } }) },
  hang: { n: 2, fps: 4, f: (i) => ({ p: { st: 'hang' }, t: 0.52 + i * 1.05 }) },
  climb: { n: 4, by: 'u', f: (i) => ({ p: { st: 'climb', ct: i / 3 } }) },
  hurt: { n: 3, fps: 14, loop: false, f: (i) => ({ p: { hurt: 0.2 }, t: i * 0.2 }) },
  die: { n: 4, fps: 10, loop: false, f: (i) => ({ p: i ? { dead: 1 } : { hurt: 0.2 }, blend: [0, 0.3, 0.6, 1][i] }) },
};
// 그림자 꾸꾸 등에서 같은 위치 계산
const xf = (c, x, y) => { const co = Math.cos(c.rot), si = Math.sin(c.rot), yy = y + 20; return [c.ox + x * co - yy * si, c.oy + x * si + yy * co - 20]; };
function bakeCat() {
  const rig = new CatRig(), list = [], anims = {}, CW = 100, CH = 100, CX = 50, CY = 74;
  for (const name in CLIPS) {
    const cl = CLIPS[name], fr = [];
    for (let i = 0; i < cl.n; i++) {
      const s = cl.f(i), p = { ...P0, ...s.p };
      rig.t = 1 + (s.t || 0); rig.blink = s.blink ? 0.05 : 9; rig.mood = 0; rig.snap = true;
      if (s.blend !== undefined) { // 이전 자세에서 목표 자세로 일부만 옮겨 간 중간 프레임
        const from = name === 'die' ? { ...P0, hurt: 0.2 } : { ...P0, land: 0.1 }, to = name === 'die' ? { ...P0, dead: 1 } : { ...P0 };
        rig.update(from, 0); const a = { ...rig.c }; rig.snap = true; rig.update(to, 0); for (const k in rig.c) if (k !== 'eye') rig.c[k] = a[k] + (rig.c[k] - a[k]) * s.blend;
      } else { rig.update(p, 0); rig.snap = true; rig.update(p, 0); }
      if (s.pre) { rig.c.sy += 4; rig.c.dy += 6; rig.c.hy += 2; } // 대시 예비 압축
      const c = rig.c, q = bakeOne(CW, CH, CX, CY, (x) => rig.draw(x, { outfit: NONE, noTail: true }), { palette: CAT_PAL });
      const A = (wx, wy) => { const [X, Y] = xf(c, wx, wy); return { x: Math.round(CX + X * S) - q.b.x, y: Math.round(CY + Y * S) - q.b.y }; };
      const an = Math.atan2(c.dy - c.sy, c.dx - c.sx) + c.rot, bx = c.sx + (c.dx - c.sx) * 0.5, by = c.sy + (c.dy - c.sy) * 0.48;
      const head = A(c.dx, c.dy), neck = A(bx, by), nb = A(bx - 7, by - 2), tail = A(c.hx - 7, c.hy - 3);
      q.name = `${name}_${i}`; q.anchors = { head, neck: { ...neck, front: ((Math.round((an + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8, back: nb }, tail: { ...tail, a: Math.PI + c.tb + c.rot, c: c.tc }, scv: name === 'run' || name === 'dash' ? 1 : 0 };
      if (s.hide || c.sy > -14) q.anchors.hide = 1; if (c.sy > -15) q.anchors.lowScarf = 1;
      list.push(q); fr.push(q.name);
    }
    anims[name] = { frames: fr, fps: cl.fps || 10, loop: cl.loop !== false, by: cl.by, stride: cl.stride, events: cl.events };
  }
  return sheet('kkukku', list, anims);
}
// 의상 레이어: neck_<id>_front_<방향 0~7>, head_<모자>. 피벗 = 붙는 점(앵커)
function bakeOutfits() {
  const rig = new CatRig(), list = [];
  for (const f of OUTFITS) {
    if (!f.scarf) continue;
    for (let b = 0; b < 8; b++) {
      const an = b * (Math.PI / 4) - Math.PI, q = bakeOne(48, 48, 24, 24, (x) => {
        x.save(); x.rotate(an + Math.PI / 2); E(x, 0, 1, 12, 4.8, f.scarf2); E(x, 0.5, 0, 11.6, 4, f.scarf); x.restore();
        E(x, 7.5, 6.5, 3, 3, '#f7cf54'); E(x, 6.7, 5.6, 1, 1, '#fff6c8');
      }, { share: 0.02 });
      q.name = `neck_${f.id}_front_${b}`; list.push(q);
    }
  }
  for (const hat of ['ribbon', 'nightcap', 'crown', 'shades', 'patch']) {
    const q = bakeOne(64, 64, 32, 40, (x) => {
      if (hat === 'patch') { x.strokeStyle = '#3a3550'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(-13, -4); x.quadraticCurveTo(2, -4.6, 14, -3); x.stroke(); E(x, 11.6, 0.8, 3, 3.5, '#3a3550'); }
      else rig.hat(x, { hat });
    }, { share: 0.02 });
    q.name = `head_${hat}`; list.push(q);
  }
  return sheet('outfit', list, {});
}
const E = (x, a, b, rx, ry, c) => { x.fillStyle = c; x.beginPath(); x.ellipse(a, b, rx, ry, 0, 0, TAU); x.fill(); };

// ───────── 적 ─────────
// 상태 → 클립: idle, walk(거리), wind/strike/rec/dead(진행도), hurt, guard, stun, charge, cast
const EN = {
  rat: { box: [140, 120, 70, 92] }, spear: { box: [170, 120, 70, 92] }, brute: { box: [200, 170, 90, 140] }, boss: { box: [200, 190, 90, 150] },
  bat: { box: [80, 70, 40, 35] }, cobra: { box: [90, 100, 45, 80] },
};
function enemyClips(k) {
  if (k === 'bat') { const P = TAU / 17; return { fly: { n: 4, fps: 12, f: (i) => ({ st: 'patrol', t: (i / 4) * P }) }, wind: { n: 2, fps: 20, f: (i) => ({ st: 'wind', t: i * 0.026 }) }, dive: { n: 2, fps: 10, f: (i) => ({ st: 'dive', t: i * 0.35 }) }, dead: { n: 4, by: 'u', f: (i) => ({ st: 'dead', et: i * 0.2 }) } }; }
  if (k === 'cobra') return { idle: { n: 1, f: () => ({ st: 'patrol', u: 0.35 }) }, up: { n: 4, fps: 5, f: (i) => ({ st: 'up', u: 1, t: i * 0.6 }) }, wind: { n: 2, by: 'u', f: (i) => ({ st: 'wind', u: 1, et: 0.1 + i * 0.23 }) }, dead: { n: 3, by: 'u', f: (i) => ({ st: 'dead', u: 1 - i * 0.33, et: i * 0.11 }) } };
  const c = {
    idle: { n: 4, fps: 5, f: (i) => ({ st: 'idle', t: i * 0.6 }) },
    walk: { n: 6, by: 'dist', stride: 15 * TAU, f: (i) => ({ st: 'patrol', vx: 60, x: (i / 6) * 15 * TAU }) },
    wind: { n: 3, by: 'u', f: (i) => ({ st: 'wind', et: [0.06, 0.18, 0.35][i] }) },
    strike: { n: 2, by: 'u', f: (i) => ({ st: 'strike', et: [0.03, 0.09][i] }) },
    rec: { n: 2, by: 'u', f: (i) => ({ st: 'rec', et: [0.1, 0.5][i] }) },
    hurt: { n: 1, f: () => ({ st: 'hurt' }) }, guard: { n: 1, f: () => ({ st: 'guard' }) },
    stun: { n: 2, fps: 6, f: (i) => ({ st: 'stun', t: 0.22 + i * 0.45 }) },
    dead: { n: 4, by: 'u', f: (i) => ({ st: 'dead', et: i * 0.08 }) },
  };
  if (k === 'brute' || k === 'boss') c.charge = { n: 1, f: () => ({ st: 'charge' }) };
  if (k === 'boss') { c.cast = { n: 2, fps: 8, f: (i) => ({ st: 'orbs', t: i * 0.26 }) }; c.dead = { n: 4, fps: 12, f: (i) => ({ st: 'dead', et: i * 0.04 }) }; }
  return c;
}
function bakeEnemies() {
  for (const k in EN) {
    const [w, h, cx, cy] = EN[k].box, list = [], anims = {}, C = enemyClips(k);
    for (const name in C) {
      const cl = C[name], fr = [];
      for (let i = 0; i < cl.n; i++) {
        const s = cl.f(i), e = { k, st: s.st, x: s.x || 0, hx: 0, vx: s.vx || 0, t: s.et || 0, u: s.u, dir: 1 };
        const q = bakeOne(w, h, cx, cy, (x) => { if (k === 'cobra') { e.u = s.u; drawEnemy(x, e, s.t || 0); } else drawEnemy(x, e, s.t || 0); });
        q.name = `${name}_${i}`; list.push(q); fr.push(q.name);
      }
      anims[name] = { frames: fr, fps: cl.fps || 10, loop: name !== 'dead', by: cl.by, stride: cl.stride };
    }
    sheet(k, list, anims);
  }
}

// ───────── 함정·아이템·장치 ─────────
function bakeProps(V) {
  const list = [], anims = {}, th = THEMES.hills;
  const fv = (x, t = 0) => ({ x: noImg(x), t, th, p() {}, star: V.star, parts: [] });
  const add = (name, w, h, cx, cy, fn, o) => { const q = bakeOne(w, h, cx, cy, fn, o); q.name = name; list.push(q); return name; };
  const clip = (name, fps, names, loop = true) => { anims[name] = { frames: names, fps, loop }; };
  const bob = (t, e) => Math.sin(t * 3 + e.x * 0.02) * 3; // item()이 넣는 출렁임을 빼고 굽는다(런타임이 정수로 따로 준다)
  clip('bell', 8, [0, 1, 2, 3].map((i) => { const e = { k: 'bell', x: 0, y: 0 }, t = (i * Math.PI) / 4 / 2.6; return add('bell_' + i, 40, 40, 20, 20, (x) => { x.translate(0, -bob(t, e)); V.item.call(fv(x, t), e, t); }); }));
  for (const k of ['churu', 'gold', 'heart']) { const e = { k, x: 0, y: 0 }; clip(k, 1, [add(k, 70, 80, 35, 50, (x) => { x.translate(0, -bob(0, e)); V.item.call(fv(x), e, 0); })]); }
  for (const on of [0, 1]) clip('cp_' + (on ? 'on' : 'off'), 1, [add('cp_' + on, 100, 40, 50, 30, (x) => V.entFront.call(fv(x), { k: 'cp', x: 0, y: 0, on }, 0))]);
  clip('exit', 6, [0, 1, 2, 3].map((i) => add('exit_' + i, 120, 160, 60, 150, (x) => V.entBack.call(fv(x), { k: 'exit', x: 0, y: 0 }, (i / 4) * (TAU / 8) / 0.4, [], null))));
  clip('torch', 6, [0, 1, 2, 3].map((i) => add('torch_' + i, 80, 140, 40, 120, (x) => V.torch.call(fv(x, (i / 4) * (TAU / 1.4)), 0, 0))));
  clip('dartgun', 4, [0, 1].map((i) => add('dartgun_' + i, 90, 60, 20, 30, (x) => V.entFront.call(fv(x, i * 0.8), { k: 'dart', x: 0, y: 0, dir: 1, t: 0 }, 0))));
  clip('dartgun_warm', 12, [0.5, 1].map((u, i) => add('dartgun_w' + i, 110, 60, 20, 30, (x) => V.entFront.call(fv(x, i * 0.2), { k: 'dart', x: 0, y: 0, dir: 1, t: 1.3 + u * 0.6 }, 0))));
  for (let c = 0; c < 4; c++) clip('pencil_' + c, 1, [add('pencil_' + c, 110, 30, 70, 15, (x) => { x.translate(0, -c * 48); V.proj.call(fv(x), { k: 'dart', x: 0, y: c * 48, vx: 1, vy: 0, t: 0 }, 0); })]);
  clip('orb', 1, [add('orb', 40, 40, 20, 20, (x) => V.proj.call(fv(x), { k: 'orb', x: 0, y: 0, vx: 1, vy: 0, t: 0 }, Math.PI))]);
  clip('orb_own', 1, [add('orb_own', 40, 40, 20, 20, (x) => V.proj.call(fv(x), { k: 'orb', own: 1, x: 0, y: 0, vx: 1, vy: 0, t: 0 }, Math.PI))]);
  clip('venom', 1, [add('venom', 30, 30, 15, 15, (x) => V.proj.call(fv(x), { k: 'venom', x: 0, y: 0, vx: 1, vy: 0, t: 0 }, Math.PI))]);
  clip('burr', 1, [add('burr', 70, 70, 35, 35, (x) => { x.strokeStyle = '#8f5f2e'; x.lineWidth = 2.6; x.beginPath(); for (let i = 0; i < 20; i++) { const q = (i / 20) * TAU; x.moveTo(Math.cos(q) * 15, Math.sin(q) * 15); x.lineTo(Math.cos(q) * 28, Math.sin(q) * 28); } x.stroke(); E(x, 0, 0, 19, 19, '#b5803f'); E(x, -4, -5, 10, 10, '#d8a661'); })]);
  clip('spike', 1, [0, 1, 2, 3, 4].map((i) => add('spike_' + i, 70, 50, 35, 40, (x) => { const e = { k: 'spike', x: 0, y: 0, o: (i + 1) / 5 }; V.entBack.call(fv(x), e, 0, [], null); V.entFront.call(fv(x), e, 0, null); })));
  for (const on of [0, 1]) clip('plate_' + on, 1, [add('plate_' + on, 60, 20, 30, 10, (x) => V.entFront.call(fv(x), { k: 'plate', x: 0, y: 0, on }, 0))]);
  clip('ghost', 4, [0, 1].map((i) => add('ghost_' + i, 50, 70, 25, 40, (x) => V.ghostCat.call(fv(x), -Math.sin(i * 1.05 * 3) * 6, 0, i * 1.05, 1))));
  return sheet('prop', list, anims);
}

// ───────── 타일셋 (STYLE_BIBLE 2-4 배치, 256×256, 32px) ─────────
const TP = {
  hills: { r: ['#285452', '#468A7E', '#63B0A0', '#89CFC0'], lip: ['#CFAF84', '#E8D3B0', '#FFF6E6'], acc: ['#FF8FA8', '#FFE07D', '#A8B8FF'], wood: ['#7D5029', '#B37A42', '#D9A86C', '#F2CFA0'] },
  box: { r: ['#6E4622', '#8A5E30', '#BD8B4E', '#E3B474'], lip: ['#BD8B4E', '#D6C29E', '#F5E5C4'], acc: ['#E6484E', '#4D9BE6', '#FFD954'], wood: ['#6E4622', '#8A5E30', '#BD8B4E', '#E3B474'] },
  toy: { r: ['#6E3F3B', '#9E6354', '#D49B74', '#F2BEB0'], lip: ['#D49B74', '#F7CFC0', '#FFEBD6'], acc: ['#F29999', '#7EC8ED', '#FFD670', '#87D6A3', '#BFA6F2'], wood: ['#6E3F3B', '#9E6354', '#D49B74', '#FFEBD6'] },
  candy: { r: ['#8F5736', '#CC8F5C', '#F2C08D', '#FFF7EB'], lip: ['#B83B6B', '#FF82B2', '#FFB8D4'], acc: ['#FF82B2', '#7EC8ED', '#FFF7EB'], wood: ['#8F5736', '#CC8F5C', '#F2C08D', '#FFF7EB'] },
  castle: { r: ['#54478A', '#6E61A8', '#A89CE0', '#D5CEFA'], lip: ['#C98A24', '#FFD954', '#FFF3B0'], acc: ['#FF8FA8', '#8ED4FF', '#FFE885', '#C4A6FF'], wood: ['#9E5E1A', '#C98A24', '#FFD954', '#FFF3B0'] },
};
export function bakeTiles(theme) {
  const key = THEME_KEY[theme]; if (REG.tiles[key]) return REG.tiles[key];
  const P = TP[theme] || TP.hills, c = mkc(256, 256), x = c.getContext('2d'), tiles = {}, Z = 32;
  const R = (a, b, w, h, col) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
  const at = (i) => [(i % 8) * Z, Math.floor(i / 8) * Z];
  const body = (X, Y, v) => { // 테마별 속 무늬
    R(X, Y, Z, Z, P.r[2]);
    if (theme === 'hills') { for (let i = 0; i < Z; i += 4) { R(X + i, Y + 15, 2, 1, P.r[3]); R(X + 15, Y + i, 1, 2, P.r[3]); } const a = 6 + v * 5, b = 6 + ((v * 7) % 13); R(X + a, Y + b, 2, 2, P.acc[v % 3]); R(X + a + 12, Y + b + 12, 1, 1, P.acc[(v + 1) % 3]); }
    else if (theme === 'box') { for (let i = 1; i < Z; i += 4) R(X + i, Y, 1, Z, P.r[1]); R(X, Y + 30, Z, 1, P.r[1]); if (v % 2) R(X + 10, Y, 10, Z, P.lip[1]); }
    else if (theme === 'toy') { const col = P.acc[v % P.acc.length]; R(X, Y, Z, Z, col); R(X, Y, Z, 2, '#ffffff55'); R(X, Y, 2, Z, '#ffffff55'); R(X, Y + 29, Z, 3, '#00000022'); R(X + 29, Y, 3, Z, '#00000022'); R(X + 11, Y + 11, 10, 10, '#ffffff66'); }
    else if (theme === 'candy') { R(X, Y + 20, Z, 4, P.r[3]); R(X, Y + 24, Z, 2, P.lip[1]); for (let i = 0; i < 3; i++) R(X + 4 + ((v + i) * 9) % 26, Y + 6 + i * 5, 2, 1, P.r[1]); }
    else { const o = v % 2 ? 16 : 0; R(X, Y, Z, 1, P.r[3]); R(X + o, Y, 1, 16, P.r[3]); R(X, Y + 16, Z, 1, P.r[3]); R(X + ((o + 16) % 32), Y + 16, 1, 16, P.r[3]); if (v === 3) { R(X + 14, Y + 6, 3, 3, P.lip[1]); } }
  };
  const edges = (X, Y, m) => { // m: 이웃이 단단하면 비트(상1 우2 하4 좌8)
    if (!(m & 4)) { R(X, Y + Z - 3, Z, 2, P.r[0]); R(X, Y + Z - 1, Z, 1, OL); }
    if (!(m & 8)) { R(X, Y, 1, Z, OL); R(X + 1, Y, 1, Z, P.r[3]); }
    if (!(m & 2)) { R(X + Z - 1, Y, 1, Z, OL); R(X + Z - 2, Y, 1, Z, P.r[1]); }
    if (!(m & 1)) { R(X, Y, Z, 7, P.lip[1]); R(X, Y + 1, Z, 2, P.lip[2]); R(X, Y + 7, Z, 1, P.lip[0]); R(X, Y, Z, 1, OL); for (let i = 3; i < Z; i += 8) R(X + i, Y + 8, 3, 1, P.lip[1]);
      if (!(m & 8)) { R(X, Y, 1, 8, OL); x.clearRect(X, Y, 2, 1); x.clearRect(X, Y, 1, 2); R(X + 1, Y + 1, 1, 1, OL); }
      if (!(m & 2)) { R(X + Z - 1, Y, 1, 8, OL); x.clearRect(X + Z - 2, Y, 2, 1); x.clearRect(X + Z - 1, Y, 1, 2); R(X + Z - 2, Y + 1, 1, 1, OL); } }
  };
  for (let m = 0; m < 16; m++) { const [X, Y] = at(m); body(X, Y, m % 4); edges(X, Y, m); tiles['solid_' + m] = { x: X, y: Y, w: Z, h: Z }; }
  for (let v = 0; v < 4; v++) { const [X, Y] = at(16 + v); body(X, Y, v + 1); if (v === 2) R(X + 8, Y + 20, 3, 2, P.r[1]); tiles['solid_var_' + v] = { x: X, y: Y, w: Z, h: Z }; }
  ['platform_l', 'platform_m', 'platform_r'].forEach((n, i) => { const [X, Y] = at(20 + i); R(X, Y, Z, 8, P.wood[1]); R(X, Y + 1, Z, 2, P.wood[3]); R(X, Y + 6, Z, 2, P.wood[0]); R(X, Y, Z, 1, OL); R(X, Y + 8, Z, 1, OL); for (let k = 2; k < Z; k += 6) R(X + k, Y + 9, 3, 2 + (k % 4 ? 1 : 0), P.acc[0]); if (i === 0) R(X, Y, 1, 9, OL); if (i === 2) R(X + Z - 1, Y, 1, 9, OL); tiles[n] = { x: X, y: Y, w: Z, h: Z }; });
  for (let i = 0; i < 3; i++) { const [X, Y] = at(23 + i); if (i < 2) { R(X, Y, Z, 13, P.r[2]); R(X, Y, Z, 4, P.lip[1]); R(X, Y, Z, 1, OL); R(X, Y + 12, Z, 1, OL); R(X, Y, 1, 13, OL); R(X + Z - 1, Y, 1, 13, OL); R(X + 9, Y + 2, 1, 6, OL); R(X + 10, Y + 7, 1, 5, OL); if (i) { R(X + 21, Y + 1, 1, 7, OL); R(X + 20, Y + 7, 1, 5, OL); } } else for (let k = 0; k < 5; k++) R(X + 3 + k * 6, Y + 4 + (k % 2) * 5, 4, 4, P.r[k % 2 ? 1 : 2]); tiles['loose_' + i] = { x: X, y: Y, w: Z, h: Z }; }
  ['l', 'r'].forEach((s, si) => ['top', 'mid', 'bot'].forEach((p, pi) => { const [X, Y] = at(26 + si * 3 + pi), m = (pi ? 1 : 0) | (pi < 2 ? 4 : 0) | (si ? 8 : 2); body(X, Y, pi); edges(X, Y, m); const sx = si ? X + Z - 12 : X; R(sx, Y, 12, Z, P.wood[2]); for (let k = 0; k < Z; k += 4) R(sx, Y + k + (pi ? 0 : 8), 12, 1, P.wood[1]); R(si ? sx + 11 : sx, Y, 1, Z, OL); if (!pi) { R(sx, Y, 12, 8, P.lip[1]); R(sx, Y, 12, 1, OL); } tiles[`scratch_${s}_${p}`] = { x: X, y: Y, w: Z, h: Z }; }));
  for (let d = 0; d < 4; d++) { // 바닥 장식 (꽃·쿠션·털실 등): 타일 아래쪽이 바닥에 닿는다
    const [X, Y] = at(32 + d), B = Y + Z, a = P.acc;
    if (d === 0) for (const [o, hh, col] of [[8, 9, a[0]], [16, 13, a[1 % a.length]], [24, 8, a[2 % a.length]]]) { R(X + o, B - hh, 1, hh, '#5f9a6a'); R(X + o - 1, B - hh - 2, 3, 3, col); R(X + o - 2, B - hh - 1, 5, 1, col); R(X + o, B - hh - 1, 1, 1, '#FFF6E6'); }
    else if (d === 1) { R(X + 6, B - 8, 20, 8, a[0]); R(X + 7, B - 7, 18, 2, '#ffffff88'); R(X + 6, B - 8, 20, 1, OL); R(X + 5, B - 7, 1, 7, OL); R(X + 26, B - 7, 1, 7, OL); }
    else if (d === 2) { x.drawImage(discC(6, a[2 % a.length]), X + 10, B - 13); R(X + 12, B - 9, 8, 1, '#ffffff88'); }
    else { R(X + 15, B - 12, 2, 12, P.wood[1]); R(X + 11, B - 16, 10, 5, a[1 % a.length]); R(X + 11, B - 16, 10, 1, OL); }
    tiles['decor_' + d] = { x: X, y: Y, w: Z, h: Z };
  }
  const T = { img: c, tiles, size: Z, real: false }; REG.tiles[key] = T; return T;
}
const discC = (r, col) => { const c = mkc(r * 2 + 1, r * 2 + 1), x = c.getContext('2d'); x.fillStyle = OL; for (let y = -r; y <= r; y++) { const w = Math.floor(Math.sqrt((r + 0.5) ** 2 - y * y)); x.fillRect(r - w, y + r, w * 2 + 1, 1); } x.fillStyle = col; for (let y = -r + 1; y <= r - 1; y++) { const w = Math.floor(Math.sqrt((r - 0.5) ** 2 - y * y)); x.fillRect(r - w, y + r, w * 2 + 1, 1); } return c; };

// ───────── 배경 (L0 하늘 + 원경) ─────────
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export function skyPx(th, w, h) { // 하늘 띠 경계에만 4×4 Bayer 디더
  const c = mkc(w, h), x = c.getContext('2d'), st = th.sky.map(rgb), bands = 7, n = st.length - 1;
  const col = (u) => { const f = u * n, i = Math.min(n - 1, Math.floor(f)), t = f - i, A = st[i], B = st[i + 1]; return A.map((v, k) => Math.round(v + (B[k] - v) * t)); };
  const lv = []; for (let i = 0; i <= bands; i++) lv.push(`rgb(${col(i / bands).join(',')})`);
  for (let y = 0; y < h; y++) { const f = (y / h) * bands, i = Math.floor(f), t = f - i; for (let xx = 0; xx < w; xx += 4) for (let k = 0; k < 4; k++) { const b = BAYER[(y % 4) * 4 + k] / 16; x.fillStyle = lv[Math.min(bands, t > b ? i + 1 : i)]; x.fillRect(xx + k, y, 1, 1); } }
  if (th.sun) { const [mx, my, r] = th.sun, X = Math.round(mx * w), Y = Math.round(my * h), R = Math.round(r * S); for (const [f, a] of [[3, 0.12], [2, 0.16], [1.45, 0.24]]) x.drawImage(discA(Math.round(R * f), '#fffbe0', a), X - Math.round(R * f), Y - Math.round(R * f)); x.drawImage(discA(R, '#ffe98c', 1), X - R, Y - R); x.drawImage(discA(R - 2, '#fff3b4', 1), X - R + 2, Y - R + 2); }
  return c;
}
const discA = (r, col, a) => { const c = mkc(r * 2 + 1, r * 2 + 1), x = c.getContext('2d'); x.fillStyle = col; x.globalAlpha = a; for (let y = -r; y <= r; y++) { const w = Math.floor(Math.sqrt((r + 0.5) ** 2 - y * y)); x.fillRect(r - w, y + r, w * 2 + 1, 1); } return c; };

export function bakeAll(View) {
  const t0 = performance.now(), V = View.prototype;
  bakeCat(); bakeOutfits(); bakeEnemies(); bakeProps(V); for (const k in THEMES) bakeTiles(k);
  return Math.round(performance.now() - t0);
}
export { hash2, clamp };
