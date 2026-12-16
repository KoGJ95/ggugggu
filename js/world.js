// 게임 시뮬레이션. 화면/소리와 완전히 분리된 결정론적 로직이다.
// 변하는 모든 값은 this.s (순수 JSON) 안에 있어서 스냅샷 = 시간 되감기 = QA 탐색이 된다.
import { clamp, approach } from './util.js';

export const T = 48, DT = 1 / 60;
export const PH = {
  RUN: 310, WALK: 92, ACC: 3600, STOP: 3800, TURN: 6200, AIR: 2600, GRAV: 1980, JUMP: 655, MAXFALL: 900,
  DASH: 560, DASHT: 0.22, ADASHT: 0.17, DASHCD: 0.5, LEAP: 575, HW: 15, H: 34, PARRY: 0.2,
};
const ENEMY = {
  rat: { w: 26, h: 46, hp: 4, spd: 100, range: 60, wind: 0.48, strike: 0.14, rec: 0.6, reach: 68, block: 0.38 },
  spear: { w: 26, h: 46, hp: 4, spd: 80, range: 104, wind: 0.6, strike: 0.16, rec: 0.75, reach: 116, block: 0.15 },
  bat: { w: 30, h: 22, hp: 1 },
  cobra: { w: 28, h: 46, hp: 2 },
  brute: { w: 52, h: 76, hp: 12 },
  boss: { w: 34, h: 66, hp: 42 },
  bunny: { w: 30, h: 30, hp: 3 }, // 먼지토끼: 냥펀치에 둘로 갈라진다 (대시·내려찍기·패링 뒤에는 한 번에 흩어짐)
  bun: { w: 20, h: 20, hp: 1 }, // 갈라진 작은 먼지토끼
  crab: { w: 40, h: 40, hp: 4, spd: 55 }, // 7장 주전자 소라게: 옆·뒤는 단단(깡!), 뚜껑 위 내려찍기나 김을 패링해 뚜껑이 열렸을 때만 맞는다
  tin: { w: 30, h: 50, hp: 6, spd: 70, reach: 72 }, // 9장 태엽병정: 박자에 맞춰 두 번 친다. 정면은 늘 막고, 두 번 다 패링하면 2초 휘청(2배), 등 뒤 태엽은 보통 피해
  owl: { w: 52, h: 46, hp: 51 }, // 10장 최종 보스 뜬눈백작: 떠 있을 때는 냥펀치가 닿지 않는다. 체력은 단계마다 OWL.PH (출발값 16 → 초보 승률에 맞춰 17)
  crow: { w: 34, h: 26, hp: 8, hpEz: 4, stunCap: 4 }, // 8장 집게까마귀: 높이 맴돌다 예고 뒤 급강하. 패링하면 땅에 떨어져 휘청(2배 피해). 보통 체력 8·한 번 휘청일 때 최대 4피해, 이야기 모드 체력 4
};
// 7장 김 기둥: 주기 P초 = ON초 솟음 + 쉼, 솟기 WARN초 전 보글보글 예고. 상태는 s.t+위상으로만 계산(되감기·방석 저장과 같게)
export const STEAM = { P: 3.0, ON: 1.6, ON_EZ: 2.2, WARN: 0.5, HW: 34, V: 420 };
// 8장 바람: P초마다 좌우 전환, 전환 WARN초 전 빨래가 다음 방향으로 펄럭. 공중에서만 가로 V px/s (땅·매달림·대시·도약 중엔 무영향)
export const WIND = { P: 3.0, V: 110, V_EZ: 70, WARN: 0.7, WARN_EZ: 1.2 };
// 급강하(집게까마귀, 9·10장 최종 보스도 같은 예고 모양·소리를 쓴다): 예고 WARN초 → V px/s. 두 마리 급강하 시작은 GAP초 이상 벌린다
export const DIVE = { WARN: 0.55, WARN_EZ: 0.8, LOCK: 0.2, V: 620, GAP: 0.8, STUN: 1.6, STUCK: 0.8 };
export const CRAB = { WIND: 0.6, WIND_EZ: 0.9, JET: 130, PUFFW: 0.35, PUFFW_EZ: 0.6, PUFF: 70, OPEN: 1.6, OPEN_EZ: 2.2 };
export const PART_ID = { 6: 'spring', 7: 'hammer', 8: 'bell', 9: 'hand' };
// 9장 째깍 발판: 1박 BEAT초(곡 clock 120BPM), N박마다 A/I 무리가 번갈아 단단(이야기 모드 N_EZ박). 바뀌기 WARN초 전 깜빡임+"째", 바뀌는 박에 큰 "깍", 바뀌는 순간 OVER초는 둘 다 단단. 상태는 s.t 로만
// 박 길이·전환 주기는 이 상수만 바꾸면 된다 (태엽병정 박자도 여기서)
export const TICK = { BEAT: 0.5, N: 3, N_EZ: 5, WARN: 0.5, OVER: 0.15 };
// 태엽병정: 예고 WIND초 이상 뒤 박자에 맞춰 한 번, B2박 뒤 한 번. 둘 다 패링하면 STUN초 휘청, 등 뒤에서 맞으면 TURN초 뒤 돌아선다, 여럿이면 공격 시작 GAP초 이상 간격
export const TIN = { B2: 2, WIND: 0.6, WIN: 0.12, STUN: 2.0, STUN_EZ: 1.5, TURN: 0.5, GAP: 1.5, REC: 0.7 };
// 뜬눈백작: 급강하 WARN초(마무리 FWARN) 예고 → V px/s, 패링 STUN초 휘청(2배, 한 번 최대 CAP), 피하면 STUCK초 부리 박힘(최대 SCAP). 깃털 3발(예고 FEW초, FV px/s, 되받으면 2피해)
// 시곗바늘: 예고 HWARN초 뒤 HV px/s 로 바닥을 쓸고 HGAP초 뒤 반대쪽에서 한 번 더. 단계 전환 TRANS초(서로 피해 없음)
export const OWL = { WARN: 0.6, WARN2: 0.5, GAP2: 0.5, FWARN: 1.0, LOCK: 0.2, V: 620, STUN: 1.8, CAP: 8, STUCK: 0.8, STUCK2: 0.5, SCAP: 4, FEW: 0.5, FV: 300, FGAP: 0.38, HWARN: 0.8, HV: 360, HV_EZ: 270, HGAP: 1.0, TRANS: 1.2, REST: 1.1, FREST: 2.0, UP: 4.5, EZR: 90, EZD: 1.5, PH: 17 }; // 알람 조각(W): 장마다 다른 조각
export const LAMP_T = 5, LAMP_EZ = 8, LAMP_R = 6, LAMP_WARN = 1.2; // 방울등: 켜지는 시간(이야기 모드), 숨은 발판을 켜는 반지름(칸), 깜빡임 시작
export const isEnemy = (e) => e.k in ENEMY;
export const isBoss = (e) => e.k === 'boss' || e.k === 'owl'; // 보스 공통 (승리·보스바·음악·되받은 구슬·안전 판정)
export const bossMax = (e) => (e.k === 'owl' ? OWL.PH * 3 : ENEMY[e.k].hp);
export const owlPhase = (e) => (e.hp > OWL.PH * 2 ? 1 : e.hp > OWL.PH ? 2 : e.hp > 1 ? 3 : 4); // 4 = 마무리 (단계마다 체력 OWL.PH)
const CH2EN = { R: 'rat', Q: 'rat', L: 'spear', V: 'bat', O: 'cobra', M: 'brute', Z: 'boss', D: 'bunny', N: 'crab', Y: 'crow', F: 'tin', o: 'owl' };
const NOIN = {};
const SLAB = 24, SNAP = 8; // 발판 두께(아래에서 머리 박는 면), 발판에 올라설 때 발끝 허용 오차

export class World {
  constructor(level, opt = {}) {
    this.level = level;
    this.opt = opt; // easy, noEnemies, noItems, maxHp
    this.ev = [];
    this.hist = []; this.histOk = []; // histOk[i]: hist[i]이 복귀 자리로 얼마나 안전한지 (safeLevel)
    this.parse();
    this.start = JSON.stringify(this.s);
    this.cpSnap = this.start;
  }

  parse() {
    const { map, meta } = this.level;
    const H = (this.H = map.length), W = (this.W = map[0].length);
    this.g = new Uint8Array(W * H);
    this.dyn = new Map();
    this.movers = meta.movers || [];
    this.hints = meta.hints || [];
    this.gatesMeta = meta.gates || {};
    this.steam = meta.steam || []; // 김 기둥 { x: 분출구 가운데, y: 바닥 윗면, h: 높이(칸), ph: 위상(초) }
    this.windZ = meta.wind || []; // 바람 부는 구역 [x0, x1] (px)
    this.torches = [];
    this.tk = new Map(); this.tkList = []; // 째깍 발판: 타일 번호 → 무리(0 A, 1 I, 보스방 안이면 +2: 2단계에만)
    const ents = [];
    const at = (x, y) => (y < 0 || y >= H || x < 0 || x >= W ? '.' : map[y][x]);
    let sx = 100, sy = 100;
    const gateIds = {}, hidT = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = at(x, y), cx = (x + 0.5) * T, by = (y + 1) * T;
      const code = c.codePointAt(0);
      if (c === '#') this.g[y * W + x] = 1;
      else if (c === '=') this.g[y * W + x] = 2;
      else if (c === 'S') this.g[y * W + x] = 3;
      else if (c === '<' || c === '>') {
        this.g[y * W + x] = 1;
        ents.push({ k: 'dart', x: cx, y: by - T / 2, dir: c === '>' ? 1 : -1, t: (x * 0.37) % 1 });
      } else if (c === '~') { this.dyn.set(y * W + x, ents.length); ents.push({ k: 'loose', x: cx, y: y * T, st: 0, t: 0, fy: 0, vy: 0 }); }
      else if (c === '^') ents.push({ k: 'spike', x: cx, y: by, o: 0 });
      else if (c === 'C') {
        if (at(x, y - 1) !== 'C') { let n = 1; while (at(x, y + n) === 'C') n++; ents.push({ k: 'chomp', x: cx, y: y * T, y2: (y + n) * T, ph: ((x * 7) % 10) / 10, c: 0 }); }
      } else if (c === 'P') ents.push({ k: 'pend', x: cx, y: y * T, ph: ((x * 3) % 8) / 8, px: cx, py: by });
      else if (c === '*') { if (!this.opt.noItems) ents.push({ k: 'bell', x: cx, y: by - T / 2, got: 0 }); }
      else if (c === 'h') ents.push({ k: 'churu', x: cx, y: by, got: 0 });
      else if (c === 'G') { const id = ents.filter((e) => e.k === 'gold').length; ents.push({ k: 'gold', x: cx, y: by - 20, got: 0, id, old: (this.opt.gold || []).includes(id) ? 1 : 0 }); }
      else if (c === 'X') ents.push({ k: 'heart', x: cx, y: by - 20, got: 0 });
      else if (c === 'K') ents.push({ k: 'cp', x: cx, y: by, on: 0 });
      else if (c === 'E') { ents.push({ k: 'exit', x: cx, y: by }); this.exit = { x: cx, y: by }; }
      else if (c === 'T') this.torches.push({ x: cx, y: by - T / 2 });
      else if (c === 'B') ents.push({ k: 'lamp', x: cx, y: by - T / 2, t: 0, hit: -1 }); // 방울등 (남은 시간 t 는 되감기·방석 저장에 들어가도록 s.ents 에)
      else if (c === 'A' || c === 'I') { const ar = meta.arena && cx > meta.arena[0] && cx < meta.arena[1] ? 2 : 0; this.tk.set(y * W + x, (c === 'I' ? 1 : 0) + ar); this.tkList.push([x, y, (c === 'I' ? 1 : 0) + ar]); }
      else if (c === 'J') ents.push({ k: 'dbell', x: cx, y: by - T / 2 - 6, on: 0, hit: -1 }); // 새벽종: 치면 영구 점등 + 그 구역 문 열림
      else if (c === 'H') hidT.push([x, y]); // 숨은 발판: 근처 방울등이 켜진 동안만 통과발판처럼 단단
      else if (c === 'W') ents.push({ k: 'part', id: PART_ID[this.level.id] || 'spring', x: cx, y: by - 22, got: 0 }); // 알람 조각 (6 태엽, 7 망치, 8 종)
      else if (c === '@') { sx = cx; sy = by; }
      else if (code >= 0xe000 && code < 0xe100) ents.push({ k: 'plate', x: cx, y: by, id: code - 0xe000, on: 0 });
      else if (code >= 0xe100 && code < 0xe200) {
        if (at(x, y - 1) !== c) {
          let n = 1; while (at(x, y + n) === c) n++;
          const id = code - 0xe100, m = this.gatesMeta[id] || {};
          gateIds[id] = 1;
          ents.push({ k: 'gate', x: cx, y: y * T, y2: (y + n) * T, id, o: 0, t: -1, hold: m.hold || 0, arena: m.arena || null });
        }
      } else if (c in CH2EN && !this.opt.noEnemies) {
        const k = CH2EN[c], d = ENEMY[k];
        const fly = k === 'crow' || k === 'owl' ? by - T * (k === 'owl' ? OWL.UP : 4.5) : k === 'bat' ? by - 20 : by; // 집게까마귀·뜬눈백작은 땅에서 4.5칸 위에서 맴돈다
        ents.push({ k, x: cx, y: fly, hx: cx, hy: k === 'crow' || k === 'owl' ? fly : by - 20, vx: 0, vy: 0, dir: -1, hp: k === 'owl' ? OWL.PH * 3 : this.opt.easy && d.hpEz ? d.hpEz : d.hp, st: isBoss({ k }) ? 'sleep' : 'patrol', t: 0, cd: 0.6, n: 0, gone: 0, hit: 0, ...(c === 'Q' ? { gk: 1 } : {}), ...(k === 'owl' ? { gy: by } : {}) }); // Q: 문지기형 칼쥐, 뜬눈백작 gy: 바닥
      }
    }
    for (const b of ents) if (b.k === 'dbell') b.gates = ents.filter((g) => g.k === 'gate' && (this.gatesMeta[g.id] || {}).bell && (meta.segs || []).some(([a, z]) => b.x >= a && b.x < z && g.x >= a && g.x < z)).map((g) => g.id); // 같은 구역의 새벽종 문
    for (const g of ents) if (g.k === 'gate' && g.arena && (this.gatesMeta[g.id] || {}).keeper) for (const e of ents) if (e.k === 'rat' && e.x >= g.arena[0] && e.x <= g.arena[1]) e.gk = 1;
    this.hid = new Map(); this.hidList = hidT; // 타일 번호 → 그 발판을 켜는 방울등(ents 번호) 목록
    for (const [x, y] of hidT) { const ls = []; ents.forEach((e, i) => { if (e.k === 'lamp' && Math.hypot(e.x - (x + 0.5) * T, e.y - (y + 0.5) * T) <= LAMP_R * T + 1) ls.push(i); }); this.hid.set(y * W + x, ls); }
    this.total = { bell: ents.filter((e) => e.k === 'bell').length, gold: ents.filter((e) => e.k === 'gold').length };
    const maxHp = this.opt.maxHp || 3;
    this.s = {
      t: 0, seed: 1234567, ents, pr: [], kills: 0, bells: 0, gold: 0, win: 0, winT: 0, bossOn: 0, dive: -9,
      p: {
        x: sx, y: sy, vx: 0, vy: 0, dir: 1, st: 'n', g: 1, t: 0, coy: 0, buf: 0, atk: 0, at: 0, abuf: 0, hitOn: 0,
        gT: -1, dT: 0, dCd: 0, inv: 0, hurt: 0, hp: maxHp, max: maxHp, dead: 0, dk: '', ct: 0, cx: 0, cy: 0, side: 0,
        land: 0, fy: sy, dist: 0, idle: 0, gcd: 0, drop: 0, dj: 0, plat: -1, jumped: 0, walk: 0, skid: 0, lock: 0, airAtk: 0, adash: 0, leap: 0,
      },
    };
  }

  rand() {
    const s = this.s; s.seed = (s.seed + 0x6d2b79f5) >>> 0;
    let t = s.seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  emit(t, x, y, d) { this.ev.push({ t, x, y, ...d }); }

  get ez() { return this.opt.easy ? 1.3 : 1; } // 이야기 모드: 적 공격 예고는 길게, 빠르기는 느리게
  // ───────── 타일 조회 ─────────
  tile(tx, ty) {
    if (tx < 0 || tx >= this.W) return 1;
    if (ty < 0) return this.level.indoor ? 1 : 0;
    if (ty >= this.H) return 0;
    const i = ty * this.W + tx, v = this.g[i];
    if (v === 0 && this.hid.size && this.hidOn(i)) return 2;
    if (v === 0 && this.tk.size) { const g = this.tk.get(i); if (g !== undefined && this.tickOn(g)) return 2; }
    return v;
  }
  tickP() { return TICK.BEAT * (this.opt.easy ? TICK.N_EZ : TICK.N); }
  // 째깍 발판 무리 g 가 지금 단단한가 (보스방 무리 2·3 은 뜬눈백작 2단계에만)
  tickOn(g, t = this.s.t) {
    if (g >= 2) { if (!this.s.btk) return false; g -= 2; }
    const P = this.tickP(), k = Math.floor(t / P), u = t - k * P, cur = k % 2;
    return g === cur || (u < TICK.OVER && g === 1 - cur);
  }
  tickWarn(t = this.s.t) { const P = this.tickP(); return P - (t - Math.floor(t / P) * P) < TICK.WARN; } // 곧 바뀜 (깜빡임)
  hidOn(i) { const ls = this.hid.get(i); if (!ls) return false; for (const k of ls) if (this.s.ents[k].t > 0) return true; return false; }
  solid(tx, ty) {
    const v = this.tile(tx, ty);
    if (v === 1 || v === 3) return true;
    if (v === 0 && this.dyn.size) {
      const i = this.dyn.get(ty * this.W + tx);
      if (i !== undefined && tx >= 0 && tx < this.W) return this.s.ents[i].st < 2;
    }
    return false;
  }
  solidPx(x, y) { return this.solid(Math.floor(x / T), Math.floor(y / T)); }
  gateRect(e) { return [e.x - 9, e.y, e.x + 9, e.y2 - (e.y2 - e.y) * e.o]; }
  moverPos(m, t) {
    const k = (1 - Math.cos((t / m.period) * Math.PI * 2 + (m.ph || 0))) / 2;
    return [m.x + m.dx * k, m.y + m.dy * k];
  }
  // 김 기둥 상태: on 솟는 중, warn 솟기 직전(보글보글), u 주기 안의 시간
  steamState(v, t = this.s.t) {
    const u = (((t + v.ph) % STEAM.P) + STEAM.P) % STEAM.P, on = this.opt.easy ? STEAM.ON_EZ : STEAM.ON;
    return { on: u < on, warn: u >= STEAM.P - STEAM.WARN, u, k: u < on ? u / on : 0 };
  }
  steamTop(v) { return v.y - v.h * T; }
  // (x, y=발) 가 솟는 김 기둥 안인가 → 그 기둥. 꼭대기 위 40px 까지는 둥둥 떠 있는 띠
  steamAt(x, y) {
    for (const v of this.steam) if (Math.abs(x - v.x) < STEAM.HW && y <= v.y + 2 && y > this.steamTop(v) - 40 && this.steamState(v).on) return v;
    return null;
  }
  windDir(t = this.s.t) { return Math.floor(t / WIND.P) % 2 ? -1 : 1; } // 1 오른쪽, -1 왼쪽
  windLeft(t = this.s.t) { return WIND.P - (((t % WIND.P) + WIND.P) % WIND.P); } // 다음 전환까지 남은 초
  windWarn(t = this.s.t) { return this.windLeft(t) < (this.opt.easy ? WIND.WARN_EZ : WIND.WARN); }
  windIn(x) { for (const [a, b] of this.windZ) if (x >= a && x < b) return true; return false; }
  windAt(x) { return this.windZ.length && this.windIn(x) ? this.windDir() : 0; }
  groundBelow(x, y, n = 12) { // x 열에서 y 아래로 처음 디딜 수 있는 면의 높이 (없으면 null)
    const tx = Math.floor(x / T);
    for (let ty = Math.max(0, Math.floor(y / T)); ty < Math.min(this.H, Math.floor(y / T) + n); ty++) if (this.solid(tx, ty) || this.tile(tx, ty) === 2) return ty * T;
    return null;
  }

  moveX(e, hw, h, dx) {
    e.x += dx;
    let hit = 0;
    const y0 = Math.floor((e.y - h) / T), y1 = Math.floor((e.y - 0.01) / T);
    if (dx > 0) {
      const c = Math.floor((e.x + hw) / T);
      for (let y = y0; y <= y1; y++) if (this.solid(c, y)) { e.x = c * T - hw - 0.01; hit = 1; break; }
    } else if (dx < 0) {
      const c = Math.floor((e.x - hw) / T);
      for (let y = y0; y <= y1; y++) if (this.solid(c, y)) { e.x = (c + 1) * T + hw + 0.01; hit = -1; break; }
    }
    if (this.hasGates === undefined) this.hasGates = this.s.ents.some((q) => q.k === 'gate');
    if (this.hasGates) for (const g of this.s.ents) {
      if (g.k !== 'gate' || g.o >= 1) continue;
      const [x0, yy0, x1, yy1] = this.gateRect(g);
      if (e.x + hw > x0 && e.x - hw < x1 && e.y > yy0 && e.y - h < yy1) {
        if (e.x < g.x) { e.x = x0 - hw - 0.01; hit = 1; } else { e.x = x1 + hw + 0.01; hit = -1; }
      }
    }
    return hit;
  }
  // 반환: 0 공중, 1 착지, -1 천장
  moveY(e, hw, h, dy, oneway = true) {
    const py = e.y;
    e.y += dy;
    let x0 = Math.floor((e.x - hw) / T), x1 = Math.floor((e.x + hw) / T);
    if (dy >= 0) {
      const r = Math.floor(e.y / T);
      for (let y = Math.floor(py / T); y <= r; y++) {
        const top = y * T;
        if (py > top + SNAP) continue;
        for (let x = x0; x <= x1; x++) {
          if (py <= top + 0.5 && this.solid(x, y)) { e.y = top; return 1; }
          if (oneway && this.tile(x, y) === 2) { e.y = top; return 1; } // 발판은 발끝이 살짝(SNAP) 모자라도 올라선다
        }
      }
      if (oneway) for (let i = 0; i < this.movers.length; i++) {
        const m = this.movers[i], [mx, my] = this.moverPos(m, this.s.t), [, my0] = this.moverPos(m, this.s.t - DT);
        if (e.x + hw * 0.6 > mx && e.x - hw * 0.6 < mx + m.w * T && py <= Math.max(my, my0) + SNAP && e.y >= my) { e.y = my; e.plat = i; return 1; }
      }
    } else {
      if (oneway && this.bumpSlab(e, hw, h, py - h)) return -1;
      x0 = Math.floor((e.x - hw) / T); x1 = Math.floor((e.x + hw) / T); // 발판 모서리 보정으로 x 가 옮겨졌을 수 있다
      const r = Math.floor((e.y - h) / T);
      let l = false, c = false, rr = false;
      for (let x = x0; x <= x1; x++) if (this.solid(x, r)) {
        const a = x * T, b = a + T;
        if (b < e.x - hw + 11) l = b; else if (a > e.x + hw - 11) rr = a; else c = true;
      }
      if (c || (l && rr)) { e.y = (r + 1) * T + h + 0.01; return -1; }
      if (l) e.x = l + hw + 0.01; else if (rr) e.x = rr - hw - 0.01; // 모서리 보정
    }
    return 0;
  }

  boxSolid(x, y, hw, h) { // 몸통 상자가 단단한 타일(#·S 등)과 겹치나
    for (let ty = Math.floor((y - h) / T); ty <= Math.floor((y - 0.01) / T); ty++) for (let tx = Math.floor((x - hw) / T); tx <= Math.floor((x + hw) / T); tx++) if (this.solid(tx, ty)) return true;
    return false;
  }
  // 발판(= 타일·이동 이불)은 두께 SLAB 의 판이라 아래에서 머리를 부딪힌다 (위에서는 올라서고 ↓로 내려간다). ph: 이동 전 머리 높이
  bumpSlab(e, hw, h, ph) {
    const nh = e.y - h, rs = Math.floor((ph + 0.5 - SLAB) / T), u = rs * T + SLAB;
    if (u > nh) {
      const x0 = Math.floor((e.x - hw) / T), x1 = Math.floor((e.x + hw) / T);
      let l = false, c = false, rr = false;
      for (let x = x0; x <= x1; x++) if (this.tile(x, rs) === 2) {
        const a = x * T, b = a + T;
        if (b < e.x - hw + 11) l = b; else if (a > e.x + hw - 11) rr = a; else c = true;
      }
      const nx = l ? l + hw + 0.01 : rr ? rr - hw - 0.01 : e.x;
      if (c || (l && rr) || (nx !== e.x && this.boxSolid(nx, e.y, hw, h))) { e.y = u + h + 0.01; return true; } // 옆에 벽이 있어 밀 수 없으면 머리를 박는다
      e.x = nx; // 모서리 보정
    }
    for (const m of this.movers) {
      const [mx, my] = this.moverPos(m, this.s.t), [, my0] = this.moverPos(m, this.s.t - DT), b = my + SLAB;
      if (e.x + hw * 0.6 > mx && e.x - hw * 0.6 < mx + m.w * T && ph >= Math.min(b, my0 + SLAB) - 0.5 && nh < b) { e.y = b + h + 0.01; return true; }
    }
    return false;
  }

  // ───────── 한 프레임 ─────────
  step(inp = NOIN) {
    const s = this.s;
    s.t += DT;
    this.stepPlayer(inp);
    if (s.p.dT > 0 && !s.p.dead) for (const e of s.ents) if ((e.k === 'bunny' || e.k === 'bun') && !e.gone && e.st !== 'dead' && Math.abs(e.x - s.p.x) < ENEMY[e.k].w / 2 + PH.HW + 4 && s.p.y > e.y - ENEMY[e.k].h - 6 && s.p.y - PH.H < e.y + 4) this.hitEnemy(e, 1, false, 'dash'); // 대시로 먼지토끼를 뚫고 지나가면 흩어진다 (대시 공격 판정은 먼지토끼에만)
    for (const e of s.ents) this.stepEnt(e);
    this.stepProj();
    const p = s.p;
    if (!p.dead && p.y - 60 > this.H * T) this.kill('fall');
    if (this.exit && !s.win && !p.dead && Math.abs(p.x - this.exit.x) < 22 && Math.abs(p.y - this.exit.y) < 8) { s.win = 1; this.emit('win', p.x, p.y); }
    if (s.win) s.winT += DT;
    if (this.steam.length) for (const v of this.steam) if (Math.abs(v.x - p.x) < 640 && Math.abs(v.y - p.y) < 520) { const a = this.steamState(v), b = this.steamState(v, s.t - DT); if (a.warn && !b.warn) this.emit('bubble', v.x, v.y); if (a.on && !b.on) this.emit('steam', v.x, v.y); } // 김 예고(보글보글)·솟음 소리
    if (this.tkList.length && this.tkNear(p)) { const P = this.tickP(), a = Math.floor(s.t / P), b = Math.floor((s.t - DT) / P); if (a !== b) this.emit('tock', p.x, p.y); else if (this.tickWarn() && !this.tickWarn(s.t - DT)) this.emit('tick', p.x, p.y, { warn: 1 }); } // 바뀌기 WARN초 전 "째", 바뀌는 박에 큰 "깍" (곡 박과 위상을 맞추지 않으므로 매 박 째는 내지 않는다)
    if (this.windZ.length && this.windIn(p.x) && this.windWarn() && !this.windWarn(s.t - DT)) this.emit('gust', p.x, p.y, { dir: -this.windDir() }); // 바람 전환 예고 (빨래 펄럭 소리)
  }
  tkNear(p) { for (const [x, y, g] of this.tkList) if ((g < 2 || this.s.btk) && Math.abs((x + 0.5) * T - p.x) < 640 && Math.abs((y + 0.5) * T - p.y) < 480) return true; return false; }
  record() { // 2프레임마다 호출 → 최대 8초
    if (Math.round(this.s.t * 60) % 2) return;
    this.hist.push(JSON.stringify(this.s)); this.histOk.push(this.safeLevel());
    if (this.hist.length > 240) { this.hist.shift(); this.histOk.shift(); }
  }
  // 되감기·부활 뒤 곧바로 죽지 않을 자리인가. 2 = 안전 (땅 위, 낭떠러지·함정과 거리, 적·투사체 공격 범위 밖)
  // 1 = 지형만 안전 (적은 가깝지만 무적 시간으로 버틸 수 있음), 0 = 위험 (공중, 낭떠러지 끝, 가시·톱니문·진자·무너지는 바닥 근처)
  safeLevel() {
    const s = this.s, p = s.p;
    if (p.dead || s.win || !p.g || p.plat >= 0 || p.hurt > 0 || p.hp <= 0) return 0;
    const floor = (x) => { const tx = Math.floor(x / T), ty = Math.floor((p.y + 2) / T); if (this.hid.has(ty * this.W + tx) || this.tk.has(ty * this.W + tx)) return false; return this.solid(tx, ty) || this.tile(tx, ty) === 2; }; // 숨은 발판 위는 복귀 자리로 보지 않는다 (등이 꺼지면 떨어짐)
    if (!floor(p.x - 40) || !floor(p.x) || !floor(p.x + 40)) return 0; // 발밑과 양옆 한 칸 가까이 땅이 있어야 (낭떠러지 끝 제외)
    for (const v of this.steam) if (Math.abs(p.x - v.x) < STEAM.HW + 20 && Math.abs(p.y - v.y) < 8) return 0; // 김 분출구 위는 곧 떠오르므로 복귀 자리로 보지 않는다
    let lv = 2;
    for (const e of s.ents) {
      const dx = Math.abs(e.x - p.x);
      switch (e.k) {
        case 'spike': if (dx < 110 && Math.abs(e.y - p.y) < 70) return 0; break;
        case 'loose': if (dx < 90 && Math.abs(e.y - p.y) < 70) return 0; break;
        case 'chomp': if (dx < 100 && p.y > e.y - 30 && p.y - 34 < e.y2 + 30) return 0; break;
        case 'pend': if (dx < T * 3.3 + 50 && p.y > e.y && p.y - 60 < e.y + T * 3.3 + 30) return 0; break;
        case 'dart': if (Math.abs(e.y - (p.y - 20)) < 44 && (p.x - e.x) * e.dir > 0 && dx < 520) lv = 1; break;
        case 'owl': if (!e.gone && e.st !== 'sleep' && e.st !== 'clock' && ['dwarn', 'dive', 'dw2', 'fwarn'].includes(e.st)) return 0; // 급강하 예고·급강하 중이면 위험
          if (!e.gone && e.st !== 'sleep' && e.st !== 'clock') lv = 1; break;
        case 'crow': if (!e.gone && e.st !== 'dead' && dx < 420 && (e.st === 'wind' || e.st === 'dive')) return 0; // 급강하 예고·급강하 중이면 위험
          if (!e.gone && e.st !== 'dead' && dx < 320 && Math.abs(e.y - p.y) < 320) lv = 1; break;
        default:
          if (isEnemy(e) && !e.gone && e.st !== 'dead' && e.st !== 'sleep') { const r = isBoss(e) ? 300 : e.k === 'brute' ? 260 : 210; if (dx < r && Math.abs(e.y - p.y) < (e.k === 'bat' ? 220 : 150)) lv = 1; }
      }
    }
    for (const q of s.pr) if (q.k === 'hand') return 0; else if (Math.abs(q.x - p.x) < 280 && Math.abs(q.y - p.y) < 160) lv = 1; // 시곗바늘이 도는 중이면 위험
    return lv;
  }
  load(json) { this.s = JSON.parse(json); }
  snap() { return JSON.stringify(this.s); }
  saveCp() { // 어떤 자세로 지나갔든 방석 위에 서 있는 상태로 저장
    const c = this.cpPending, q = JSON.parse(this.snap()); this.cpPending = null;
    Object.assign(q.p, { x: c.x, y: c.y, fy: c.y, vx: 0, vy: 0, st: 'n', g: 1, atk: 0, gT: -1, dT: 0, hurt: 0, inv: 1, hp: q.p.max, dead: 0, plat: -1, lock: 0, buf: 0 }); q.pr = [];
    this.cpSnap = JSON.stringify(q);
  }

  kill(why) {
    const p = this.s.p;
    if (p.dead || this.s.win) return;
    if (this.opt.god && why !== 'fall') return;
    p.dead = DT; p.dk = why; p.hp = 0; p.st = 'n'; p.g = 0;
    if (why !== 'fall') { p.vy = -260; p.vx *= 0.2; }
    this.emit('die', p.x, p.y, { why });
  }

  hitPlayer(src, dmg, parryable = true) {
    const p = this.s.p;
    if (p.dead || p.inv > 0 || p.dT > 0 || this.s.win || this.opt.god) return 'miss';
    const d = src.x >= p.x ? 1 : -1;
    if (parryable && p.gT >= 0 && p.dir === d) {
      if (p.gT < PH.PARRY + (this.opt.easy ? 0.12 : 0)) {
        p.inv = 0.35; p.vx = -d * 60; p.gT = 0;
        this.emit('parry', p.x + d * 24, p.y - 26);
        return 'parry';
      }
      p.vx = -d * 260; p.inv = 0.18;
      this.emit('block', p.x + d * 24, p.y - 26);
      return 'block';
    }
    p.hp -= dmg; p.inv = 1.1; p.hurt = 0.28; p.lp = 0; p.vx = -d * 240; p.vy = -240; p.g = 0; p.st = 'n'; p.gT = -1; p.atk = 0;
    this.emit('hurt', p.x, p.y - 20);
    if (p.hp <= 0) this.kill('hit');
    return 'hit';
  }

  // ───────── 꾸꾸 ─────────
  stepPlayer(i) {
    const s = this.s, p = s.p, HW = PH.HW, H = PH.H;
    p.t += DT;
    for (const k of ['coy', 'buf', 'abuf', 'dCd', 'inv', 'hurt', 'land', 'gcd', 'drop', 'skid', 'lock', 'leap', 'lj']) if (p[k] > 0) p[k] = Math.max(0, p[k] - DT);
    if (p.dead || s.win) {
      if (p.dead) p.dead += DT;
      p.vx = approach(p.vx, s.win ? 60 * p.dir : 0, 900 * DT); p.gT = -1; p.atk = 0; p.dT = 0;
      p.vy = Math.min(PH.MAXFALL, p.vy + PH.GRAV * DT);
      if (p.dk !== 'fall') { this.moveX(p, HW, H, p.vx * DT); const r = this.moveY(p, HW, H, p.vy * DT); if (r) p.vy = 0; p.g = r === 1 ? 1 : 0; }
      else p.y += p.vy * DT;
      if (p.g) p.dist += Math.abs(p.vx) * DT;
      return;
    }
    const mx = (i.r ? 1 : 0) - (i.l ? 1 : 0);
    if (s.bossOn && this.level.meta.arena) { const lim = this.level.meta.arena[0] + 12; if (p.x < lim) { p.x = lim; p.vx = Math.max(0, p.vx); } }
    const held = i.jump || i.u;
    if (i.jumpP || i.upP) p.buf = 0.12;
    if (i.atkP) p.abuf = 0.16;
    const any = mx || held || i.d || i.atkP || i.parry || i.dashP;
    p.idle = any || !p.g ? 0 : p.idle + DT;

    if (p.st === 'climb') { // 난간 오르기
      p.ct += DT / 0.21;
      const k = Math.min(1, p.ct), up = clamp(k / 0.62, 0, 1), ov = clamp((k - 0.45) / 0.55, 0, 1);
      p.y = p.cy + H - 2 + (p.cy - (p.cy + H - 2)) * up;
      p.x = p.side > 0 ? p.cx - HW + (HW + 20) * ov : p.cx + HW - (HW + 20) * ov;
      if (k >= 1) { p.st = 'n'; p.g = 1; p.y = p.cy; p.vx = mx * 260; p.vy = 0; p.fy = p.y; }
      return;
    }
    if (p.st === 'hang') {
      p.ct += DT; p.vx = p.vy = 0; p.dj = 0; p.adash = 0; p.lp = 0; p.fy = p.y;
      const tx = Math.floor((p.cx + p.side * 4) / T), ty = Math.round(p.cy / T);
      if (!this.solid(tx, ty)) { p.st = 'n'; p.g = 0; return; }
      if (i.d && p.ct > 0.15) { p.st = 'n'; p.gcd = 0.28; p.vy = 40; return; }
      if (p.buf > 0 && mx === -p.side) { p.buf = 0; p.st = 'n'; p.dir = -p.side; p.vx = -p.side * 290; p.vy = -540; p.gcd = 0.2; p.jumped = 1; this.emit('jump', p.x, p.y); return; }
      if ((p.buf > 0 || i.u || (mx === p.side && p.ct > 0.05)) && p.ct > 0.03 && !this.blockedAt(p.cx + p.side * 20, p.cy)) { p.buf = 0; p.st = 'climb'; p.ct = 0; this.emit('climb', p.x, p.y - H); }
      return;
    }
    if (p.st === 'cling') {
      p.dj = 0; p.adash = 0; p.lp = 0; p.fy = p.y; p.vx = 0;
      const up = i.u || mx === p.side, dn = i.d;
      if (i.jumpP) { p.buf = 0; p.st = 'n'; p.dir = -p.side; p.vx = -p.side * 310; p.vy = -570; p.lock = 0.14; p.gcd = 0.1; p.jumped = 1; this.emit('jump', p.x, p.y); return; }
      if (mx === -p.side) { p.ct += DT; if (p.ct > 0.18) { p.st = 'n'; p.gcd = 0.2; return; } } else p.ct = 0;
      p.vy = dn ? 280 : up ? -215 : 0;
      if (p.vy) p.dist += Math.abs(p.vy) * DT;
      const wx = Math.floor((p.x + p.side * (HW + 5)) / T);
      if (p.vy < 0) {
        const top = Math.floor((p.y - H) / T);
        if (!this.solid(wx, top)) { if (!this.grab(p.side)) p.vy = 0; else return; }
        else if (this.tile(wx, top) !== 3) p.vy = 0;
      }
      const r = this.moveY(p, HW, H, p.vy * DT);
      if (r === 1) { p.st = 'n'; p.g = 1; p.vy = 0; return; }
      if (this.tile(wx, Math.floor((p.y - H * 0.5) / T)) !== 3 && this.tile(wx, Math.floor((p.y - H) / T)) !== 3) { p.st = 'n'; p.gcd = 0.15; }
      return;
    }

    // 이동 발판에 실려가기
    if (p.g && p.plat >= 0) {
      const m = this.movers[p.plat], a = this.moverPos(m, s.t - DT), b = this.moverPos(m, s.t);
      this.moveX(p, HW, H, b[0] - a[0]); p.y = b[1];
    }

    // 방어/패링
    if (i.parry && p.dT <= 0 && p.hurt <= 0 && p.atk === 0) { if (p.gT < 0 && i.parryP) { p.gT = 0; this.emit('guard', p.x, p.y); } else if (p.gT >= 0) p.gT += DT; }
    else p.gT = p.gT >= 0 && p.gT < 0.16 && p.atk === 0 && p.dT <= 0 ? p.gT + DT : -1; // 짧게 눌러도 최소 창 유지

    // 대시
    // 도약(lp) 중 공중 대시는 도약을 깎지 않는다: 속도는 도약 속도 유지, 오르는 중엔 포물선 그대로(내려올 때만 멈춰 뜬다)
    if (p.dT > 0) { p.dT -= DT; p.vx = p.dir * (p.lp ? PH.LEAP : PH.DASH); if (p.dT <= 0) { p.dT = 0; p.leap = p.g ? 0.2 : 0; p.vx = p.dir * (p.g ? 400 : p.lp ? PH.LEAP : 430); } }
    else if (i.dashP && p.lj > 0 && !p.g && !p.lp && p.hurt <= 0 && (!mx || mx === p.dir)) { // 점프를 대시보다 살짝 먼저 눌러도(터치 동시 누르기) 도약으로 쳐 준다. 공중 대시는 남는다
      p.lj = 0; p.lp = 1; p.vx = p.dir * PH.LEAP; this.emit('leap', p.x, p.y);
    }
    else if (i.dashP && p.hurt <= 0 && (p.g ? p.dCd <= 0 : !p.adash)) { // 공중에서도 한 번
      if (mx) p.dir = mx;
      if (!p.g) { p.adash = 1; if (!p.lp || p.vy >= 0) p.vy = 0; p.jumped = 0; } p.dT = p.g ? PH.DASHT : PH.ADASHT; p.dCd = PH.DASHCD * (this.opt.quick ? 0.5 : 1); p.atk = 0; p.gT = -1; p.vx = p.dir * (p.lp && !p.g ? PH.LEAP : PH.DASH); this.emit('dash', p.x, p.y, { dir: p.dir });
    }

    // 공격
    if (p.atk) {
      p.at += DT;
      const dur = p.atk === 3 ? 0.34 : p.atk === 4 ? 0.3 : 0.23;
      if (p.at > 0.05 && p.at < (p.atk === 4 ? 0.26 : 0.16)) this.playerHit();
      if (p.at >= dur) { if (p.abuf > 0 && p.atk < 3 && p.g) this.startAtk(p.atk + 1, mx); else p.atk = 0; }
      if (p.atk === 4 && p.g) p.atk = 0;
    } else if (p.abuf > 0 && p.hurt <= 0 && p.dT <= 0) {
      if (p.g) this.startAtk(1, mx); else if (!p.airAtk) { p.airAtk = 1; this.startAtk(4, mx); }
    }

    // 수평 이동
    p.walk = i.walk && p.g ? 1 : 0;
    if (p.dT <= 0 && p.hurt <= 0 && p.lock <= 0) {
      let target = mx * (p.walk ? PH.WALK : PH.RUN);
      if (p.gT >= 0 && p.g) target = 0;
      if (p.atk && p.g) target *= 0.6;
      const back = mx && Math.sign(p.vx) === -mx;
      let acc = p.g ? (back ? PH.TURN : mx ? PH.ACC : PH.STOP) : back ? PH.AIR * 1.4 : mx ? PH.AIR : 1100;
      if (!p.g && Math.abs(p.vx) > PH.RUN && !back) acc = 90; // 도약의 속도는 반대로 꺾지 않는 한 유지된다
      if (p.g && mx && Math.sign(p.vx) === -mx && Math.abs(p.vx) > 180 && p.skid <= 0) { p.skid = 0.2; this.emit('skid', p.x, p.y, { dir: p.dir }); }
      p.vx = approach(p.vx, target, acc * DT);
      if (mx && !(p.atk && p.g)) p.dir = mx;
      if (p.walk && mx) { // 살금살금: 낭떠러지 앞에서 멈춘다
        const nx = p.x + mx * 8;
        if (!this.groundAt(nx, p.y)) p.vx = 0;
      }
    }
    const hitx = this.moveX(p, HW, H, p.vx * DT);
    if (hitx) {
      const row = Math.floor((p.y - 1) / T), top = row * T, tx = Math.floor((p.x + hitx * (HW + 5)) / T);
      if (!p.g && p.vy > -300 && p.y - top < 18 && mx === hitx && this.solid(tx, row) && !this.solid(tx, row - 1) && !this.blockedBox(p.x + hitx * 8, top)) { p.y = top; p.x += hitx * 6; p.vy = Math.min(p.vy, 0); } // 발끝이 살짝 모자라면 올려준다
      else { if (p.dT > 0) p.dT = 0; p.vx = 0; }
    }
    if (this.windZ.length && !p.g && p.dT <= 0 && !p.lp) { const wd = this.windAt(p.x); if (wd) this.moveX(p, HW, H, wd * (this.opt.easy ? WIND.V_EZ : WIND.V) * DT); } // 8장 바람: 공중에서만 밀린다 (대시·도약 중 제외)
    if (p.g) p.dist += Math.abs(p.vx) * DT;

    // 아래: 발판 통과 / 난간 매달려 내려가기
    if (i.dP && p.g) {
      const row = Math.round(p.y / T), c0 = Math.floor((p.x - HW) / T), c1 = Math.floor((p.x + HW) / T);
      let ow = p.plat >= 0;
      if (!ow) { ow = false; let any2 = false; for (let c = c0; c <= c1; c++) { if (this.solid(c, row)) any2 = true; if (this.tile(c, row) === 2) ow = true; } if (any2) ow = false; }
      if (ow) { p.y += 2; p.g = 0; p.plat = -1; p.drop = 0.2; p.vy = 60; p.coy = 0; }
      else for (const sd of [p.dir, -p.dir]) {
        const c = Math.floor((p.x - sd * HW * 0.9) / T), ex = sd > 0 ? (c + 1) * T : c * T;
        if (Math.abs(ex - p.x) < 34 && this.solid(c, row) && !this.solid(c + sd, row) && !this.solid(c + sd, row - 1) && this.tile(c + sd, row) !== 2) {
          p.st = 'hang'; p.side = -sd; p.dir = -sd; p.cx = ex; p.cy = row * T; p.ct = 0; p.x = ex + sd * (HW + 0.01); p.y = p.cy + H - 2; p.g = 0; p.plat = -1; p.vx = p.vy = 0;
          if (this.blockedBox(p.x, p.y)) { p.st = 'n'; p.g = 1; p.y = p.cy; p.x = ex - sd * 6; } else { this.emit('grab', p.x, p.y - H); return; }
        }
      }
    }

    // 점프
    if (p.buf > 0 && p.hurt <= 0) {
      const ground = p.g || p.coy > 0;
      if (ground || (this.level.double && !p.dj)) {
        p.buf = 0;
        if (ground) { if (p.dT > 0 || p.leap > 0) { if (mx) p.dir = mx; p.vx = p.dir * PH.LEAP; p.leap = 0; p.dT = 0; p.lp = 1; this.emit('leap', p.x, p.y); } else p.lj = 0.12; p.vy = -PH.JUMP; this.emit('jump', p.x, p.y); }
        else { p.dj = 1; p.vy = -590; this.emit('djump', p.x, p.y); }
        p.g = 0; p.coy = 0; p.plat = -1; p.jumped = 1; p.gT = -1; if (p.atk && p.atk !== 4) p.atk = 0;
      }
    }
    // 김 기둥: 닿으면 위로 떠오르고(꼭대기에선 둥둥), 구름 도약·공중 대시가 다시 찬다. 피해 없음
    const sv = this.steam.length && p.dT <= 0 && p.hurt <= 0 ? this.steamAt(p.x, p.y) : null;
    if (sv) { if (p.g) this.emit('lift', p.x, p.y); p.g = 0; p.coy = 0; p.plat = -1; p.dj = 0; p.adash = 0; p.airAtk = 0; p.lp = 0; }
    // 중력
    const wasG = p.g;
    if (!p.g && p.dT > 0 && !(p.lp && p.vy < 0)) p.vy = 0;
    else if (!p.g) {
      let gr = PH.GRAV; if (Math.abs(p.vy) < 110 && held) gr *= 0.6; else if (p.vy > 0) gr *= 1.22; if (p.jumped && p.vy < -200 && !held) gr *= 2.4;
      p.vy = Math.min(PH.MAXFALL, p.vy + gr * DT);
      if (sv) { const tv = clamp((this.steamTop(sv) - p.y) * 6, -STEAM.V, 180); if (p.vy > tv) p.vy = approach(p.vy, tv, 4200 * DT); } // 점프로 더 빨리 오르는 중이면 그대로 둔다
    } else p.vy = 60;
    if (p.vy < 0) p.fy = p.y; else if (!p.g && p.y < p.fy) p.fy = p.y;
    if (sv) p.fy = p.y; // 김을 타는 동안은 떨어진 높이를 새로 잰다 (꼭대기 최대 8칸 < 낙하 피해 9.2칸)
    const fallV = p.vy; p.plat = -1;
    const r = this.moveY(p, HW, H, p.vy * DT, p.drop <= 0);
    if (r === 1) {
      if (!wasG) {
        const fell = (p.y - p.fy) / T;
        p.land = 0.16; p.skid = 0; this.emit('land', p.x, p.y, { v: fallV });
        if (fell > 9.2) { p.hp -= 1; p.land = 0.5; p.lock = 0.4; p.vx = 0; p.inv = 0.8; this.emit('hurt', p.x, p.y); if (p.hp <= 0) this.kill('hit'); }
      }
      p.g = p.dead ? 0 : 1; p.vy = 0; p.coy = 0; p.dj = 0; p.adash = 0; p.jumped = 0; p.airAtk = 0; p.fy = p.y; p.lp = 0; p.lj = 0;
    } else {
      if (wasG && p.g) { p.coy = 0.1; p.fy = p.y; }
      if (wasG) p.g = 0;
      if (r === -1) p.vy = 0;
      if (!p.g && p.gcd <= 0 && p.hurt <= 0 && p.dT <= 0 && p.atk !== 4) {
        if (mx && !i.d && p.vy > -160 && this.grab(mx)) return; // 벽 쪽으로 밀 때만 잡는다
        if (mx) {
          const wx = Math.floor((p.x + mx * (HW + 4)) / T);
          if (this.tile(wx, Math.floor((p.y - H * 0.5) / T)) === 3 && p.vy > -420) { p.st = 'cling'; p.side = p.dir = mx; p.ct = 0; p.vx = p.vy = 0; p.atk = 0; this.emit('grab', p.x, p.y - 20); }
        }
      }
    }
  }
  blockedAt(x, y) { // 올라설 자리에 철문이 있나
    for (const g of this.s.ents) if (g.k === 'gate' && g.o < 0.8) { const [a, b, c, d] = this.gateRect(g); if (x + 15 > a && x - 15 < c && y > b && y - 34 < d) return true; }
    return false;
  }
  blockedBox(x, y) {
    const HW = PH.HW - 1, H = PH.H - 4;
    for (let ty = Math.floor((y - H) / T); ty <= Math.floor((y - 1) / T); ty++) for (let tx = Math.floor((x - HW) / T); tx <= Math.floor((x + HW) / T); tx++) if (this.solid(tx, ty)) return true;
    return false;
  }
  groundAt(x, y) {
    const r = Math.floor((y + 4) / T), c = Math.floor(x / T);
    if (this.solid(c, r) || this.tile(c, r) === 2) return true;
    for (const m of this.movers) { const [mx, my] = this.moverPos(m, this.s.t); if (x > mx && x < mx + m.w * T && Math.abs(my - y) < 8) return true; }
    return false;
  }
  grab(sd) {
    const p = this.s.p, HW = PH.HW, H = PH.H, top = p.y - H;
    const tx = Math.floor((p.x + sd * (HW + 6)) / T), ty = Math.floor((top + 8) / T), ly = ty * T;
    if (top < ly - 8 || top > ly + 14) return false;
    if (!this.solid(tx, ty) || this.solid(tx, ty - 1)) return false;
    const cx = Math.floor(p.x / T);
    if (this.solid(cx, ty - 1) || tx === cx) return false;
    const nx = sd > 0 ? tx * T - HW - 0.01 : (tx + 1) * T + HW + 0.01;
    if (this.blockedBox(nx, ly + H - 2)) return false;
    p.st = 'hang'; p.side = p.dir = sd; p.cx = sd > 0 ? tx * T : (tx + 1) * T; p.cy = ly; p.ct = 0; p.x = nx; p.y = ly + H - 2; p.vx = p.vy = 0; p.atk = 0; p.g = 0; p.plat = -1;
    this.emit('grab', p.x, ly);
    return true;
  }
  startAtk(n, mx) {
    const p = this.s.p;
    p.atk = n; p.at = 0; p.abuf = 0; p.hitOn = (p.hitOn + 1) % 1000; p.gT = -1;
    if (mx) p.dir = mx;
    if (p.g) { // 가까운 적에게 살짝 달려든다
      let near = null;
      for (const e of this.s.ents) if (isEnemy(e) && !e.gone && e.st !== 'dead' && Math.abs(e.y - p.y) < 70) { const d = (e.x - p.x) * p.dir; if (d > 0 && d < 130 && (!near || d < near)) near = d; }
      p.vx = near ? p.dir * clamp((near - 34) * 6, 0, 330) : p.dir * 120;
    }
    this.emit('swipe', p.x + p.dir * 26, p.y - 22, { n, dir: p.dir });
  }
  playerHit() {
    const s = this.s, p = s.p;
    let x0 = p.dir > 0 ? p.x - 6 : p.x - 58, x1 = x0 + 64, y0 = p.y - 58, y1 = p.y + 4;
    if (p.atk === 4) { x0 = p.x - 48; x1 = p.x + 48; y0 = p.y - 58; y1 = p.y + 26; }
    for (const e of s.ents) {
      if (!isEnemy(e) || e.gone || e.st === 'dead' || e.hit === p.hitOn) continue;
      const d = ENEMY[e.k];
      if (e.x + d.w / 2 > x0 && e.x - d.w / 2 < x1 && e.y > y0 && e.y - d.h < y1) {
        e.hit = p.hitOn;
        this.hitEnemy(e, p.atk === 3 ? 2 + (this.opt.claw || 0) : 1);
        if (p.atk === 4) { p.vy = -380; p.jumped = 0; p.airAtk = 0; p.dj = 0; }
      }
    }
    for (const e of s.ents) if (e.k === 'lamp' && e.hit !== p.hitOn && e.x + 16 > x0 && e.x - 16 < x1 && e.y + 18 > y0 && e.y - 18 < y1) { e.hit = p.hitOn; const was = e.t; e.t = this.opt.easy ? LAMP_EZ : LAMP_T; this.emit('lamp', e.x, e.y, { re: was > 0 }); } // 방울등: 치면 켜지고, 다시 치면 처음부터
    for (const e of s.ents) if (e.k === 'dbell' && !e.on && e.x + 20 > x0 && e.x - 20 < x1 && e.y + 22 > y0 && e.y - 22 < y1) { // 새벽종: 영구 점등 + 그 구역 문
      e.on = 1; s.dawn = (s.dawn || 0) + 1; this.emit('dbell', e.x, e.y, { n: s.dawn });
      for (const g of s.ents) if (g.k === 'gate' && (e.gates || []).includes(g.id) && g.t < 1e5) { g.t = 1e6; this.emit('gate', g.x, g.y2); }
    }
    for (const q of s.pr) if (!q.own && (q.k === 'dart' || q.k === 'venom' || q.k === 'orb' || q.k === 'feather') && q.x > x0 - 8 && q.x < x1 + 8 && q.y > y0 && q.y < y1) this.reflect(q);
  }
  reflect(q) {
    q.own = 1; q.t = 0;
    const b = this.s.ents.find((e) => isBoss(e) && !e.gone && e.st !== 'dead');
    if (b && (q.k === 'orb' || q.k === 'feather')) { const a = Math.atan2(b.y - (b.k === 'owl' ? 23 : 36) - q.y, b.x - q.x); q.vx = Math.cos(a) * 520; q.vy = Math.sin(a) * 520; }
    else { q.vx = -q.vx * 1.4; q.vy = -q.vy * 0.5; }
    this.emit('parry', q.x, q.y);
  }
  hitEnemy(e, dmg, proj, how) {
    const s = this.s, p = s.p, d = ENEMY[e.k], dir = e.x >= p.x ? 1 : -1;
    if (e.st === 'dead' || e.gone || e.st === 'tele' || e.st === 'sleep') return;
    if (e.k === 'bunny' || e.k === 'bun') return this.hitBunny(e, dir, proj, how);
    if (e.k === 'owl') return this.hitOwl(e, dmg, proj, dir);
    if (e.k === 'tin') { dmg = this.tinGuard(e, dmg, proj, dir); if (dmg === null) return; }
    if (e.k === 'crab') { dmg = this.crabGuard(e, dmg, proj, dir); if (dmg === null) return; }
    else if (e.k === 'crow') { dmg = this.crowGuard(e, dmg, proj); if (dmg === null) return; }
    if (e.k === 'boss' && !proj && ['swind', 'orbs', 'pillars', 'intro', 'summon'].includes(e.st)) { this.emit('block', e.x - dir * 20, e.y - 40); p.vx = -dir * 260; p.atk = 0; return; } // 찍자르: 베기 예고·마법 중에는 냥펀치를 막는다 → 연타 대신 패링(휘청)·되받아치기로 (v2 중간 보스 조정)
    const facing = e.dir === -dir;
    if (e.gk && !proj && facing && e.st !== 'stun') { // 문지기: 정면 공격은 막고 곧바로 반격 자세 → 반격을 패링하거나 등 뒤로 돌아가야 한다 (이야기 모드: 예고가 길고 반격은 밀쳐내기만)
      this.emit('block', e.x - dir * 18, e.y - 28); p.vx = -dir * 230; p.atk = 0;
      if (e.st !== 'wind' && e.st !== 'strike') { e.st = 'wind'; e.t = 0; e.vx = 0; e.ctr = 1; this.emit('wind', e.x - dir * 16, e.y - 50); }
      return;
    }
    if (e.k === 'brute' && !proj && e.st !== 'stun' && (e.dw || 0) >= (this.opt.easy ? 5 : 4)) { // 대장 쥐: 한 틈에 맞는 양에 한도. 충격파·돌진을 한 번 보내야 다시 틈이 생긴다 (벽에 박혀 기절하면 무제한)
      this.emit('block', e.x - dir * 26, e.y - 44); p.vx = -dir * 320; p.atk = 0; e.dir = -dir; if (e.st === 'chase') e.cd = Math.min(e.cd, 0.1); return;
    }
    if (d.block && !proj && facing && e.st === 'hurt' && (e.ch || 0) >= 2 && !this.opt.easy) { // 연타를 버티고 밀쳐낸다 → 패링/대시로 다시 틈을 만들어야 한다
      e.ch = 0; e.st = 'guard'; e.t = 0; e.cd = 0.05; p.vx = -dir * 230; p.atk = 0; this.emit('block', e.x - dir * 18, e.y - 28); return;
    }
    if (d.block && !proj && facing && e.st === 'chase' && p.atk !== 4 && this.rand() < d.block * (this.opt.easy ? 0.5 : 1)) {
      this.emit('block', e.x - dir * 18, e.y - 28); p.vx = -dir * 180; p.atk = 0; e.cd = Math.min(e.cd, 0.1); e.st = 'guard'; e.t = 0; return;
    }
    const crit = e.st === 'stun';
    let dealt = crit ? dmg * 2 : dmg;
    if (e.k === 'crow' && crit && !this.opt.easy) { // 보통 모드 집게까마귀: 한 번 휘청일 때 받는 피해는 stunCap까지. 다 차면 0.6초 쉬고 다시 날아오른다
      dealt = Math.min(dealt, Math.max(0, d.stunCap - (e.sd || 0)));
      if (dealt <= 0) { this.emit('clang', e.x - dir * 14, e.y - 13); p.vx = -dir * 180; p.atk = 0; return; }
      e.sd = (e.sd || 0) + dealt; if (e.sd >= d.stunCap) e.t = Math.max(e.t, DIVE.STUN - 0.6);
    }
    e.hp -= dealt;
    this.emit('hit', e.x - dir * 8, e.y - d.h * 0.55, { crit, dir, big: dmg > 1 });
    if (e.hp <= 0) {
      e.st = 'dead'; e.t = 0; e.vx = dir * 190; e.vy = -260; s.kills++; this.emit('kill', e.x, e.y - d.h / 2, { k: e.k });
      if (isBoss(e)) { s.pr = []; for (const o of s.ents) if (isEnemy(o) && o !== e && !o.gone) { o.st = 'dead'; o.t = 0; } }
      return;
    }
    if (e.k === 'brute' && !crit) e.dw = (e.dw || 0) + dmg;
    if (e.gk && !proj && !crit) { e.st = 'stun'; e.t = 0; e.vx = dir * 170; e.ctr = 0; } // 등 뒤에서 맞으면 크게 휘청
    else if (e.k === 'rat' || e.k === 'spear') { if (!crit) { e.ch = e.st === 'hurt' ? (e.ch || 0) + 1 : 1; e.st = 'hurt'; e.t = 0; } e.vx = dir * 150; }
    else if (e.k === 'boss' && e.st !== 'stun') { e.n2 = (e.n2 || 0) + 1; if (e.n2 >= 3) { e.n2 = 0; this.bossTele(e); } }
    else if (e.k === 'crab') { if (e.st !== 'open') { e.st = 'hurt'; e.t = 0; e.vx = dir * 60; } }
    else if (e.k === 'crow') { if (e.st !== 'stun' && e.st !== 'stuck') { e.st = 'hurt'; e.t = 0; e.vx = dir * 280; e.cd = Math.max(e.cd, 1.2); } } // 맴돌 때 맞으면 1피해 + 물러남
    else if (e.k === 'tin' && !crit) { e.vx = dir * 60; if (e.st === 'chase' || e.st === 'patrol') e.bt = Math.max(e.bt || 0, 0.01); } // 등 태엽을 맞으면 TURN초 뒤 돌아선다
  }

  // 주전자 소라게: 뚜껑 위 내려찍기(발이 뚜껑보다 위일 때만, atk 4 판정은 좌우로 넓다) = 2피해, 뚜껑이 열렸을 때는 어느 쪽이든 맞는다.
  // 그 밖의 냥펀치·되받은 탄은 "깡!" 막히고, 연속 3번 막히면 잠깐 예고 뒤 양옆으로 김을 뿜는다. 반환: 줄 피해, null 이면 막힘
  crabGuard(e, dmg, proj, dir) { // 내려찍기는 내려오는 중(vy>0)이고 발이 뚜껑보다 위일 때만
    const s = this.s, p = s.p, d = ENEMY.crab;
    if (!proj && p.atk === 4 && p.vy > 0 && p.y <= e.y - d.h + 8 && Math.abs(p.x - e.x) < d.w / 2 + PH.HW + 4) { e.bl = 0; this.emit('bonk', e.x, e.y - d.h); return 2; }
    if (e.st === 'open') return dmg;
    this.emit('clang', e.x - dir * 20, e.y - 24);
    if (!proj) {
      p.vx = -dir * 220; p.atk = 0;
      if (s.t - (e.blT || -9) > 2) e.bl = 0; e.blT = s.t; e.bl = (e.bl || 0) + 1;
      if (e.bl >= 3 && this.opt.easy && !['puffw', 'puff', 'wind', 'steam'].includes(e.st)) { e.bl = 0; e.st = 'open'; e.t = 0; e.vx = 0; this.emit('lid', e.x, e.y - d.h); } // 이야기 모드: 3번 막히면 김 대신 뚜껑이 열린다 (OPEN_EZ초)
      else if (e.bl >= 3 && !['puffw', 'puff', 'wind', 'steam'].includes(e.st)) { e.bl = 0; e.st = 'puffw'; e.t = 0; e.vx = 0; this.emit('puffwarn', e.x, e.y - 30); }
    }
    return null;
  }
  // 집게까마귀: 급강하 중에는 냥펀치가 통하지 않는다. 땅에 떨어져 휘청(stun, 2배)·부리가 박힘(stuck)은 보통, 맴돌 때는 1피해
  crowGuard(e, dmg, proj) {
    if (e.st === 'dive') { if (!proj && this.opt.easy) { this.crowDrop(e); this.emit('parry', e.x, e.y - 13); return null; } if (!proj) this.emit('whiff', e.x, e.y - 13); return null; } // 이야기 모드: 급강하 중 냥펀치가 닿으면 패링처럼 떨어뜨린다
    if (e.st === 'stun' || e.st === 'stuck') return dmg;
    return 1;
  }
  stepCrab(e, dx, dy, ad, sg) {
    const s = this.s, p = s.p, d = ENEMY.crab, ez = this.opt.easy, see = ad < 380 && Math.abs(dy) < 110 && !p.dead && this.los(e);
    let tv = 0;
    switch (e.st) {
      case 'patrol':
        tv = e.n ? 0 : e.dir * 30;
        if (e.t > 1.8 + this.rand() * 2) { e.t = 0; e.n = e.n ? 0 : 1; if (!e.n && Math.abs(e.x - e.hx) > 60) e.dir = e.x > e.hx ? -1 : 1; }
        if (see && Math.abs(dy) < 70) { e.st = 'chase'; e.t = 0; e.cd = 0.5; e.dir = sg; this.emit('alert', e.x, e.y - 56); }
        break;
      case 'chase': {
        e.dir = sg;
        if (!see) { if (e.t > 2.5) { e.st = 'patrol'; e.t = 0; } } else e.t = 0;
        if (ad > 64) tv = sg * d.spd / this.ez;
        const busy = s.ents.some((o) => o !== e && o.k === 'crab' && !o.gone && ['wind', 'steam', 'puffw'].includes(o.st) && Math.abs(o.x - e.x) < 300);
        if (ad < 90 && Math.abs(dy) < 50 && e.cd <= 0 && see && !busy) { e.st = 'wind'; e.t = 0; e.vx = 0; this.emit('rattle', e.x, e.y - d.h); } // 0.6초 들썩이며 예고
        break;
      }
      case 'wind': if (e.t > (ez ? CRAB.WIND_EZ : CRAB.WIND)) { e.st = 'steam'; e.t = 0; e.n = 0; this.emit('jet', e.x + e.dir * 22, e.y - 18, { dir: e.dir }); } break;
      case 'steam': // 앞으로 김 (CRAB.JET px, 0.5초): 패링하면 뚜껑이 열린다
        if (!e.n && dx * e.dir > -12 && dx * e.dir < CRAB.JET && Math.abs(dy) < 50) {
          const r = this.hitPlayer(e, 1);
          if (r === 'parry') { e.st = 'open'; e.t = 0; e.bl = 0; e.vx = 0; this.emit('lid', e.x, e.y - d.h); break; }
          if (r !== 'miss') e.n = 1;
        }
        if (e.t > 0.5) { e.st = 'rec'; e.t = 0; }
        break;
      case 'rec': if (e.t > 0.6) { e.st = 'chase'; e.t = 0; e.cd = 0.8 + this.rand() * 0.8; } break;
      case 'puffw': if (e.t > (ez ? CRAB.PUFFW_EZ : CRAB.PUFFW)) { e.st = 'puff'; e.t = 0; this.emit('puff', e.x, e.y - 18); if (Math.abs(dx) < CRAB.PUFF + PH.HW && Math.abs(dy) < 50) this.hitPlayer(e, 1, false); } break; // 양옆 김: 막을 수 없다
      case 'puff': if (e.t > 0.35) { e.st = 'chase'; e.t = 0; e.cd = Math.max(e.cd, 0.5); } break;
      case 'open': if (e.t > (ez ? CRAB.OPEN_EZ : CRAB.OPEN)) { e.st = 'chase'; e.t = 0; e.cd = 0.7; this.emit('lidshut', e.x, e.y - d.h); } break;
      case 'hurt': if (e.t > 0.35) { e.st = 'chase'; e.t = 0; e.cd = Math.max(e.cd, 0.4); } break;
    }
    this.walkEnemy(e, d, tv);
  }
  stepCrow(e, dx, dy, ad, sg) {
    const s = this.s, p = s.p, d = ENEMY.crow;
    switch (e.st) {
      case 'patrol': case 'rise': {
        const rise = e.st === 'rise', hx = rise ? clamp(p.x, e.hx - 200, e.hx + 200) : clamp(p.x, e.hx - 200, e.hx + 200) + Math.sin(s.t * 1.1 + e.hx) * 50, hy = e.hy + Math.sin(s.t * 2.3 + e.hx) * 8, sp = rise ? 320 : 150;
        e.x = approach(e.x, hx, sp * DT); e.y = approach(e.y, hy, sp * DT); e.dir = sg;
        if (rise && Math.abs(e.y - hy) < 10) { e.st = 'patrol'; e.t = 0; }
        if (!rise && e.cd <= 0 && ad < 300 && dy > 40 && dy < 460 && !p.dead && p.inv <= 0.3 && s.t - (s.dive ?? -9) >= DIVE.GAP) { // 다른 까마귀와 급강하 시작을 GAP초 이상 벌린다, 꾸꾸가 무적(깜빡임)일 때는 기다린다
          const gy = this.groundBelow(p.x, p.y - 4);
          e.st = 'wind'; e.t = 0; s.dive = s.t; e.tx = p.x; e.ty = gy ?? p.y + T * 2; e.gnd = gy == null ? 0 : 1; e.dir = Math.sign(e.tx - e.x) || e.dir;
          this.emit('divewarn', e.x, e.y - d.h / 2, { tx: e.tx, ty: e.ty }); // 눈 번뜩 + 울음 + 낙하 지점 표시
        }
        break;
      }
      case 'wind': { // 낙하 지점은 예고 마지막 LOCK초 전까지 꾸꾸를 따라간다 (그 뒤로 고정 → 비키면 빗나간다)
        const W = this.opt.easy ? DIVE.WARN_EZ : DIVE.WARN; e.y -= 24 * DT;
        if (e.t < W - DIVE.LOCK && !p.dead) { const gy = this.groundBelow(p.x, p.y - 4); e.tx = p.x; e.ty = gy ?? p.y + T * 2; e.gnd = gy == null ? 0 : 1; e.dir = Math.sign(e.tx - e.x) || e.dir; }
        if (e.t > W) { const a = Math.atan2(e.ty - e.y, e.tx - e.x); e.vx = Math.cos(a) * DIVE.V; e.vy = Math.sin(a) * DIVE.V; e.st = 'dive'; e.t = 0; e.n = 0; this.emit('dive', e.x, e.y - d.h / 2); } break; }
      case 'dive': {
        e.x += e.vx * DT; e.y += e.vy * DT;
        if (!e.n && Math.abs(p.x - e.x) < d.w / 2 + PH.HW + 4 && p.y > e.y - d.h - 12 && p.y - PH.H < e.y + 12) { // 몸통보다 조금 넓게 (날개)
          const r = this.hitPlayer(e, 1);
          if (r === 'parry') { this.crowDrop(e); break; }
          if (r !== 'miss') { e.n = 1; e.st = 'rise'; e.t = 0; e.cd = 1.2 + this.rand() * 0.6; break; } // 맞혔거나 막혔으면 다시 날아오른다
        }
        const tx = Math.floor(e.x / T), ty = Math.floor(e.y / T);
        if (e.y >= e.ty || this.solid(tx, ty)) {
          if (e.gnd || this.solid(tx, ty)) { e.y = Math.min(e.y, e.ty, this.solid(tx, ty) ? ty * T : 1e9); e.st = 'stuck'; e.t = 0; this.emit('peck', e.x, e.y); } // 피하면 부리가 바닥에 박힌다
          else { e.st = 'rise'; e.t = 0; e.cd = 1.2; }
        } else if (e.t > 1.4) { e.st = 'rise'; e.t = 0; e.cd = 1.2; }
        break;
      }
      case 'stuck': if (e.t > DIVE.STUCK) { e.st = 'rise'; e.t = 0; e.cd = 1.0 + this.rand() * 0.8; } break;
      case 'stun': { // 패링으로 떨어져 휘청 (2배 피해)
        e.vy = Math.min(800, e.vy + 1700 * DT); const r = this.moveY(e, d.w / 2, d.h, e.vy * DT); if (r) e.vy = 0;
        if (e.y > this.H * T + 60) { e.st = 'dead'; e.gone = 1; s.kills++; break; }
        if (e.t > DIVE.STUN) { e.st = 'rise'; e.t = 0; e.cd = 1.0 + this.rand() * 0.8; }
        break;
      }
      case 'hurt': e.x += e.vx * DT; e.vx = approach(e.vx, 0, 700 * DT); if (e.t > 0.45) { e.st = 'patrol'; e.t = 0; } break;
    }
  }
  crowDrop(e) { // 패링: 땅으로 떨어진다. 낭떠러지 위면 가장 가까운 발판 위로
    e.st = 'stun'; e.t = 0; e.vx = 0; e.vy = -120; e.n = 0; e.sd = 0;
    if (this.groundBelow(e.x, e.y, 10) == null) {
      let best = null;
      for (let k = 1; k <= 8 && best === null; k++) for (const sd of [-1, 1]) { const x = e.x + sd * k * T; if (this.groundBelow(x, e.y, 10) != null && !this.solidPx(x, e.y - 13)) { best = x; break; } }
      if (best !== null) e.x = Math.floor(best / T) * T + T / 2;
    }
    this.emit('drop', e.x, e.y - 13);
  }

  // 태엽병정: 정면 냥펀치·되받은 탄은 늘 막힌다(깡!). 3번 막히면 곧바로 공격 예고(이야기 모드: 태엽이 풀려 STUN_EZ초 휘청). 등 뒤·휘청 중에는 맞는다
  tinGuard(e, dmg, proj, dir) {
    const p = this.s.p;
    if (e.st === 'stun' || e.dir !== -dir) return dmg;
    this.emit('clang', e.x - dir * 18, e.y - 30);
    if (proj) return null;
    p.vx = -dir * 220; p.atk = 0; e.bl = (e.bl || 0) + 1;
    if (e.bl >= 3 && ['chase', 'patrol', 'rec'].includes(e.st)) {
      e.bl = 0;
      if (this.opt.easy) { e.st = 'stun'; e.t = 0; e.sl = TIN.STUN_EZ; e.vx = 0; this.emit('unwind', e.x, e.y - ENEMY.tin.h); }
      else if (this.s.t - (this.s.tinT ?? -9) >= TIN.GAP) this.tinWind(e); else e.cd = 0;
    }
    return null;
  }
  tinWind(e) { // 공격 예고: WIND초 이상 뒤 첫 박자에 첫 번째, 다음 박자에 두 번째
    const s = this.s; e.st = 'wind'; e.t = 0; e.vx = 0; e.pa = 0; e.bl = 0; e.n = 0; e.bt = 0;
    e.at = Math.ceil((s.t + TIN.WIND * this.ez) / TICK.BEAT - 1e-6) * TICK.BEAT; s.tinT = s.t;
    this.emit('wind', e.x + e.dir * 14, e.y - 56); this.emit('windup', e.x, e.y - ENEMY.tin.h);
  }
  stepTin(e, dx, dy, ad, sg) {
    const s = this.s, p = s.p, d = ENEMY.tin, see = ad < 380 && Math.abs(dy) < 110 && !p.dead && this.los(e);
    let tv = 0;
    switch (e.st) {
      case 'patrol':
        tv = e.n ? 0 : e.dir * 30;
        if (e.t > 1.8 + this.rand() * 2) { e.t = 0; e.n = e.n ? 0 : 1; if (!e.n && Math.abs(e.x - e.hx) > 60) e.dir = e.x > e.hx ? -1 : 1; }
        if (see && Math.abs(dy) < 70) { e.st = 'chase'; e.t = 0; e.cd = 0.5; e.dir = sg; e.bt = 0; this.emit('alert', e.x, e.y - 62); }
        break;
      case 'chase':
        if (!see) { if (e.t > 2.5) { e.st = 'patrol'; e.t = 0; } } else e.t = 0;
        if (sg !== e.dir) { e.bt = (e.bt || 0) + DT; if (e.bt >= TIN.TURN) { e.dir = sg; e.bt = 0; this.emit('turn', e.x, e.y - d.h); } } else e.bt = 0; // 등 뒤로 돌아가면 TURN초 뒤에 돌아선다
        if (sg === e.dir && ad > 62) tv = sg * d.spd / this.ez;
        if (sg === e.dir && ad < 100 && Math.abs(dy) < 50 && e.cd <= 0 && see && s.t - (s.tinT ?? -9) >= TIN.GAP) this.tinWind(e);
        break;
      case 'wind': case 'w2':
        if (s.t >= e.at - 1e-6) { e.st = e.st === 'wind' ? 's1' : 's2'; e.t = 0; e.n = 0; this.emit('slash', e.x + e.dir * 20, e.y - 30); }
        break;
      case 's1': case 's2':
        if (!e.n && dx * e.dir > -14 && dx * e.dir < d.reach && Math.abs(dy) < 40) { const r = this.hitPlayer(e, 1); if (r !== 'miss') { e.n = 1; if (r === 'parry') e.pa++; } }
        if (e.t > TIN.WIN) {
          if (e.st === 's1') { e.st = 'w2'; e.t = 0; e.at += TICK.BEAT * TIN.B2; this.emit('wind', e.x + e.dir * 14, e.y - 56); }
          else if (e.pa >= 2) { e.st = 'stun'; e.t = 0; e.sl = TIN.STUN; e.vx = -e.dir * 120; this.emit('unwind', e.x, e.y - d.h); } // 두 번 다 패링: 크게 휘청 (2배)
          else { e.st = 'rec'; e.t = 0; }
        }
        break;
      case 'rec': if (e.t > TIN.REC) { e.st = 'chase'; e.t = 0; e.cd = 0.6 + this.rand() * 0.6; } break;
      case 'stun': if (e.t > (e.sl || TIN.STUN)) { e.st = 'chase'; e.t = 0; e.cd = 0.5; e.bl = 0; e.bt = 0; } break;
    }
    this.walkEnemy(e, d, tv);
  }

  // ───────── 뜬눈백작 (최종 보스) ─────────
  owlArena(e) { const A = this.level.meta.arena; return A || [e.hx - 600, e.hx + 600]; }
  owlBell(e) { const [a, b] = this.owlArena(e); return [(a + b) / 2, e.gy - T * 6.6]; } // 보스방 가운데 위 큰 종
  hitOwl(e, dmg, proj, dir) {
    const p = this.s.p;
    if (['sleep', 'intro', 'trans', 'clock', 'bell', 'fwarn'].includes(e.st)) { if (!proj) this.emit('whiff', e.x, e.y - 23); return; }
    if (!proj && this.opt.easy && e.st === 'dive') { this.emit('parry', e.x, e.y - 23); return this.owlParry(e); } // 이야기 모드: 급강하 중 냥펀치가 닿으면 패링
    const open = e.st === 'stun' || e.st === 'stuck';
    if (!open && !proj) { this.emit('whiff', e.x, e.y - 23); return; } // 떠 있을 때는 닿지 않는다
    if (e.kind === 'final') return;
    const ezd = this.opt.easy ? OWL.EZD : 1; let dealt = Math.ceil((proj ? 2 : e.st === 'stun' ? dmg * 2 : dmg) * ezd); // 이야기 모드: 백작이 더 많이 다친다 (한 번 휘청일 때 한도도 같이)
    if (!proj) {
      const cap = Math.ceil((e.st === 'stun' ? OWL.CAP : OWL.SCAP) * ezd); dealt = Math.min(dealt, cap - (e.sd || 0));
      if (dealt <= 0) { this.emit('clang', e.x - dir * 14, e.y - 20); p.vx = -dir * 180; p.atk = 0; return; }
      e.sd = (e.sd || 0) + dealt; if (e.sd >= cap) e.t = Math.max(e.t, (e.st === 'stun' ? OWL.STUN : e.sl) - 0.4); // 다 차면 곧 날아오른다
    }
    const ph = owlPhase(e), floor = ph === 1 ? OWL.PH * 2 : ph === 2 ? OWL.PH : 1;
    e.hp = Math.max(floor, e.hp - dealt);
    this.emit('hit', e.x - dir * 8, e.y - 26, { crit: e.st === 'stun', dir, big: dealt > 1 });
    if (e.hp <= floor) this.owlTrans(e);
  }
  owlTrans(e) { // 단계 전환: TRANS초 쉬며 힌트, 그동안 서로 피해 없음
    const s = this.s, ph = owlPhase(e); e.st = 'trans'; e.t = 0; e.vx = e.vy = 0; e.sd = 0; e.pa = 0; e.q = 0; e.ph = ph; e.kind = '';
    s.pr = []; s.btk = ph === 2 ? 1 : 0; s.dark = ph >= 3 ? 1 : 0;
    this.emit('phase', e.x, e.y - 23, { n: ph });
  }
  owlParry(e) {
    const s = this.s, ez = this.opt.easy; e.n = 1;
    if (e.kind === 'final') { e.st = 'bell'; e.t = 0; s.owlWin = 1; this.emit('owlwin', e.x, e.y - 23); return; } // 마지막 패링: 큰 종으로
    if (e.kind === 'd1' && !ez) { e.pa = 1; this.emit('drop', e.x, e.y - 13); return this.owlSecond(e); }
    if (e.kind === 'd2' && !e.pa && !ez) { this.owlLand(e, OWL.STUCK2); return; } // 하나만 패링: 0.5초 박힘
    e.st = 'stun'; e.t = 0; e.vx = 0; e.vy = -120; e.sd = 0; e.kind = ''; this.emit('drop', e.x, e.y - 13); // 휘청 (2배, 최대 CAP)
  }
  owlLand(e, sl) { e.st = 'stuck'; e.t = 0; e.sl = sl; e.sd = 0; e.vx = 0; e.vy = 0; e.kind = ''; e.y = Math.min(e.y, e.gy); this.emit('peck', e.x, e.y); }
  owlRise(e, cd) { e.st = 'rise'; e.t = 0; e.cd = cd; e.kind = ''; e.pa = 0; }
  owlSecond(e) { // 2연속 급강하의 둘째: 반대쪽에서 WARN2초 예고
    const p = this.s.p, sd = Math.sign(e.x - p.x) || 1; e.kind = 'd2'; this.owlWarn(e, OWL.WARN2, -sd);
  }
  owlWarn(e, w, side) { // side: 꾸꾸 기준 어느 쪽에서 내려올지 (0 이면 지금 자리)
    const p = this.s.p; e.st = e.kind === 'final' ? 'fwarn' : e.kind === 'd2' ? 'dw2' : 'dwarn'; e.t = 0; e.w = w * this.ez; e.n = 0; e.side = side || e.side || 1;
    if (side) { const [a, b] = this.owlArena(e); e.gx = clamp(p.x + side * 150, a + 40, b - 40); } else e.gx = null;
    e.tx = p.x; e.ty = e.gy; this.emit('divewarn', e.x, e.y - 23, { tx: e.tx, ty: e.ty, owl: 1 });
  }
  stepOwl(e, dx, dy, ad, sg) {
    const s = this.s, p = s.p, d = ENEMY.owl, ez = this.opt.easy, [ax0, ax1] = this.owlArena(e);
    const hover = (sp) => { const hx = e.gx ?? clamp(p.x + (e.side || 1) * 130, ax0 + 50, ax1 - 50); e.x = approach(e.x, hx, sp * DT); e.y = approach(e.y, e.hy + Math.sin(s.t * 2.3) * 8, sp * DT); };
    if (!['dive', 'stun', 'stuck', 'bell', 'clock'].includes(e.st)) e.dir = sg;
    switch (e.st) {
      case 'sleep': if (!p.dead && p.x > ax0 + T * 2 && ad < 700) { e.st = 'intro'; e.t = 0; s.bossOn = 1; this.emit('boss', e.x, e.y); } break;
      case 'intro': hover(120); if (e.t > 1.6) this.owlTrans(e); break;
      case 'trans': e.gx = null; hover(320); if (e.t > OWL.TRANS) { e.st = 'hover'; e.t = 0; e.cd = 0.3; } break;
      case 'rise': e.gx = null; hover(360); if (Math.abs(e.y - e.hy) < 12) { e.st = 'hover'; e.t = 0; } break;
      case 'hover': {
        hover(170);
        if (e.cd > 0 || p.dead || p.inv > 0.3) break;
        const ph = owlPhase(e), pat = ph === 1 ? ['dive', 'feather'] : ph === 2 ? (ez ? ['hands', 'dive', 'dive'] : ['hands', 'dive']) : ph === 3 ? ['dive2', 'feather'] : ['final'], a = pat[(e.q || 0) % pat.length]; e.q = (e.q || 0) + 1;
        e.pa = 0; e.sd = 0;
        if (a === 'dive') { e.kind = 'one'; this.owlWarn(e, OWL.WARN, 0); }
        else if (a === 'dive2') { e.kind = 'd1'; this.owlWarn(e, OWL.WARN, 0); }
        else if (a === 'final') { e.kind = 'final'; this.owlWarn(e, OWL.FWARN, 0); }
        else if (a === 'feather') { e.st = 'few'; e.t = 0; e.c = 0; this.emit('featherwarn', e.x, e.y - 30); }
        else { // 시곗바늘: 한쪽 끝에서 HWARN초 예고선 뒤 바닥을 쓸고, HGAP초 뒤 반대쪽에서 한 번 더 (이야기 모드 한 번, 느리게)
          e.st = 'hands'; e.t = 0; const L = (e.q >> 1) % 2 === 0, v = ez ? OWL.HV_EZ : OWL.HV, w = OWL.HWARN * this.ez;
          s.pr.push({ k: 'hand', x: L ? ax0 + 4 : ax1 - 4, x1: L ? ax1 : ax0, y: e.gy, vx: L ? v : -v, vy: 0, own: 1, t: -w, n: 0 });
          if (!ez) s.pr.push({ k: 'hand', x: L ? ax1 - 4 : ax0 + 4, x1: L ? ax0 : ax1, y: e.gy, vx: L ? -v : v, vy: 0, own: 1, t: -w - OWL.HGAP, n: 0 });
          this.emit('handwarn', e.x, e.gy);
        }
        break;
      }
      case 'few': hover(120); // 깃털 3발: FEW초 예고 뒤 FGAP초 간격
        if (e.t > OWL.FEW * this.ez + e.c * OWL.FGAP && e.c < 3) { e.c++; const a = Math.atan2(p.y - 20 - (e.y - 26), p.x - e.x); s.pr.push({ k: 'feather', x: e.x + Math.cos(a) * 20, y: e.y - 26 + Math.sin(a) * 20, vx: Math.cos(a) * OWL.FV / this.ez, vy: Math.sin(a) * OWL.FV / this.ez, own: 0, t: 0 }); this.emit('feather', e.x, e.y - 26); }
        if (e.c >= 3 && e.t > OWL.FEW * this.ez + 3 * OWL.FGAP + 0.3) { e.st = 'hover'; e.t = 0; e.cd = OWL.REST * 0.6 * this.ez; }
        break;
      case 'hands': hover(120); if (e.t > 0.5 && !s.pr.some((q) => q.k === 'hand')) { e.st = 'hover'; e.t = 0; e.cd = 0.5; } break;
      case 'dwarn': case 'dw2': case 'fwarn': { // 낙하 지점은 예고 마지막 LOCK초 전까지 꾸꾸를 따라간다
        if (e.gx != null) { e.x = approach(e.x, e.gx, 1100 * DT); e.y = approach(e.y, e.hy - 20, 700 * DT); } else e.y -= 24 * DT;
        if (e.t < e.w - OWL.LOCK && !p.dead) { e.tx = p.x; e.ty = e.gy; }
        if (e.t > e.w) { const a = Math.atan2(e.ty - e.y, e.tx - e.x); e.vx = Math.cos(a) * OWL.V; e.vy = Math.sin(a) * OWL.V; e.dir = Math.sign(e.vx) || e.dir; e.st = 'dive'; e.t = 0; e.n = 0; e.gx = null; this.emit('dive', e.x, e.y - 23); }
        break;
      }
      case 'dive': {
        e.x += e.vx * DT; e.y += e.vy * DT;
        if (ez && !e.n && p.atk && p.at < 0.2 && !p.dead && Math.hypot(p.x - e.x, p.y - 20 - (e.y - 23)) < OWL.EZR) { this.emit('parry', e.x, e.y - 23); this.owlParry(e); break; } // 이야기 모드: 가까이 온 백작에게 냥펀치가 나가 있으면 패링
        if (!e.n && Math.abs(p.x - e.x) < d.w / 2 + PH.HW + 2 && p.y > e.y - d.h - 10 && p.y - PH.H < e.y + 10) {
          const r = this.hitPlayer(e, 1);
          if (r === 'parry' || (ez && r === 'block')) { if (r === 'block') this.emit('parry', e.x, e.y - 23); this.owlParry(e); break; } // 이야기 모드: 막기만 해도 패링
          if (r !== 'miss') { e.n = 1; if (e.kind === 'd1') { this.owlSecond(e); break; } this.owlRise(e, e.kind === 'final' ? OWL.FREST : OWL.REST * this.ez); break; } // 맞혔거나 막혔으면 다시 날아오른다 (마무리는 2초 쉬고 다시)
        }
        if (e.y >= e.ty || e.t > 1.4) {
          e.y = Math.min(e.y, e.ty);
          if (e.kind === 'd1') this.owlSecond(e);
          else if (e.kind === 'final') this.owlRise(e, OWL.FREST);
          else this.owlLand(e, e.kind === 'd2' ? OWL.STUCK2 : OWL.STUCK); // 피하면 부리가 바닥에 박힌다
        }
        break;
      }
      case 'stuck': if (e.t > e.sl) this.owlRise(e, OWL.REST * this.ez); break;
      case 'stun': { e.vy = Math.min(800, e.vy + 1700 * DT); e.y = Math.min(e.gy, e.y + e.vy * DT); if (e.t > OWL.STUN) this.owlRise(e, OWL.REST * this.ez); break; }
      case 'bell': { // 패링된 백작이 큰 종에 부딪힌다
        const [bx, by] = this.owlBell(e); e.x = approach(e.x, bx, 760 * DT); e.y = approach(e.y, by + 30, 760 * DT);
        if (Math.abs(e.x - bx) < 4 && Math.abs(e.y - by - 30) < 4) { e.st = 'clock'; e.t = 0; e.vy = -80; e.hp = 0; s.pr = []; s.dark = 0; s.btk = 0; s.kills++; this.emit('alarm', bx, by); }
        break;
      }
      case 'clock': e.vy = Math.min(600, e.vy + 1200 * DT); e.y = Math.min(e.gy, e.y + e.vy * DT); if (e.t > 2.6 && !s.win) { s.win = 1; this.emit('win', e.x, e.y); } break; // 작은 부엉이 시계가 되어 내려앉는다
    }
    if (!['bell', 'clock'].includes(e.st)) e.x = clamp(e.x, ax0 + 20, ax1 - 20);
  }

  // 먼지토끼: 작은 토끼·휘청(패링 뒤)·내려찍기·대시·되받아친 투사체는 한 번에 흩어지고, 큰 토끼를 보통 냥펀치로 치면 작은 토끼 둘로 갈라진다(한 번만)
  hitBunny(e, dir, proj, how) {
    const s = this.s, p = s.p, d = ENEMY[e.k];
    if (e.k === 'bun' || e.st === 'stun' || proj || how === 'dash' || p.atk === 4) {
      const crit = e.st === 'stun'; e.hp = 0; e.st = 'dead'; e.t = 0; e.vx = dir * 120; e.vy = -200; s.kills++;
      this.emit('hit', e.x - dir * 6, e.y - d.h * 0.5, { crit, dir, big: true }); this.emit('kill', e.x, e.y - d.h / 2, { k: e.k }); this.emit('poof', e.x, e.y - d.h / 2, { k: e.k });
      if (p.atk === 4 && !proj && how !== 'dash') { p.vy = -380; p.jumped = 0; p.airAtk = 0; p.dj = 0; }
      return;
    }
    e.gone = 1; e.st = 'dead'; this.emit('hit', e.x - dir * 6, e.y - d.h * 0.5, { dir }); this.emit('split', e.x, e.y - d.h / 2);
    for (const q of [-1, 1]) s.ents.push({ k: 'bun', x: e.x + q * 8, y: e.y - 2, hx: e.hx, hy: e.hy, vx: q * 210, vy: -330, dir: -q, hp: 1, st: 'split', t: 0, cd: 0, n: 0, gone: 0, hit: p.hitOn, g: 0 });
  }
  stepBunny(e, dx, dy, ad, sg) {
    const s = this.s, p = s.p, d = ENEMY[e.k], sm = e.k === 'bun', ez = this.ez, see = ad < 380 && Math.abs(dy) < 130 && !p.dead && this.los(e);
    const ahead = (q) => this.groundAt(e.x + q * 40, e.y) && this.groundAt(e.x + q * 80, e.y);
    switch (e.st) {
      case 'patrol':
        if (e.g && e.t > 1.1 + this.rand()) { e.t = 0; const q = Math.abs(e.x - e.hx) > 60 ? Math.sign(e.hx - e.x) : this.rand() < 0.5 ? -1 : 1; e.dir = q; e.vy = -210; e.vx = ahead(q) ? q * 70 : 0; }
        if (see && Math.abs(dy) < 70) { e.st = 'chase'; e.t = 0; e.cd = 0.2; e.dir = sg; this.emit('alert', e.x, e.y - d.h - 14); }
        break;
      case 'chase':
        e.dir = sg;
        if (!see) { if (e.t > 3) { e.st = 'patrol'; e.t = 0; } } else e.t = 0;
        if (e.g && e.cd <= 0) {
          if (ad < (sm ? 120 : 112) && Math.abs(dy) < 44) { e.st = 'wind'; e.t = 0; e.vx = 0; this.emit('wind', e.x, e.y - d.h - 10); }
          else { e.vy = sm ? -260 : -300; e.vx = ahead(sg) ? sg * (sm ? 200 : 170) / ez : 0; e.cd = sm ? 0.32 : 0.42; } // 깡충 접근
        }
        break;
      case 'split': if (e.g && e.t > 0.12) { e.st = 'wind'; e.t = 0; e.vx = 0; e.dir = sg; this.emit('wind', e.x, e.y - d.h - 8); } break; // 갈라진 뒤 양옆으로 튀었다가 함께 덤빈다
      case 'wind': e.dir = sg; if (e.t > (sm ? 0.35 : 0.45) * ez) { e.st = 'ram'; e.t = 0; e.n = 0; e.vx = e.dir * (sm ? 330 : 380) / ez; e.vy = -150; this.emit('slash', e.x, e.y - d.h / 2); } break;
      case 'ram':
        if (!e.n && Math.abs(dx) < d.w / 2 + PH.HW && p.y > e.y - d.h - 4 && p.y - PH.H < e.y + 2) {
          const r = this.hitPlayer(e, 1);
          if (r === 'parry') { e.st = 'stun'; e.t = 0; e.vx = -e.dir * 170; e.vy = -120; return this.bunnyMove(e, d); } // 패링: 1.2초 휘청 → 어떤 공격이든 한 번에 흩어짐
          if (r !== 'miss') { e.n = 1; e.vx = -e.dir * 120; }
        }
        if (e.t > 0.3 && e.g) { e.st = 'rec'; e.t = 0; }
        break;
      case 'rec': if (e.t > (sm ? 0.55 : 0.7)) { e.st = 'chase'; e.t = 0; e.cd = 0.2 + this.rand() * 0.4; } break;
      case 'stun': if (e.t > 1.2) { e.st = 'chase'; e.t = 0; e.cd = 0.3; } break;
    }
    this.bunnyMove(e, d);
  }
  bunnyMove(e, d) {
    if (e.g && e.vy >= 0 && e.st !== 'ram') e.vx = approach(e.vx, 0, 1300 * DT);
    if (e.g && e.vx && !this.groundAt(e.x + Math.sign(e.vx) * (d.w / 2 + 4), e.y)) e.vx = 0; // 낭떠러지 앞에서는 멈춘다
    if (this.moveX(e, d.w / 2, d.h, e.vx * DT)) e.vx = 0;
    e.vy = Math.min(800, e.vy + 1700 * DT);
    const r = this.moveY(e, d.w / 2, d.h, e.vy * DT); e.g = r === 1 ? 1 : 0; if (r) e.vy = 0;
    if (e.y > this.H * T + 60) { e.st = 'dead'; e.gone = 1; this.s.kills++; }
  }

  // ───────── 함정 / 장치 / 적 ─────────
  stepEnt(e) {
    const s = this.s, p = s.p, dx = p.x - e.x, dy = p.y - e.y;
    if (e.k === 'bell' || e.k === 'gold' || e.k === 'churu' || e.k === 'heart' || e.k === 'part') {
      if (!e.got && !p.dead && Math.abs(dx) < 30 && p.y > e.y - 24 && p.y - 46 < e.y + 14) {
        if (e.k === 'churu') { if (p.hp >= p.max) return; p.hp = Math.min(p.max, p.hp + 1); }
        if (e.k === 'heart') { p.max++; p.hp = p.max; }
        if (e.k === 'bell') s.bells++; if (e.k === 'gold') s.gold++;
        e.got = 1; this.emit(e.k, e.x, e.y, { id: e.id, old: e.old });
      }
      return;
    }
    switch (e.k) {
      case 'cp':
        if (!e.on && !e.done && !p.dead && Math.abs(dx) < 46 && dy < 12 && dy > -250) { // 위로 뛰어넘어도 저장된다. 지나온(뒤쪽) 방석으로 돌아가도 저장 위치는 뒤로 가지 않는다
          const cur = s.ents.find((o) => o.k === 'cp' && o.on); if (cur && cur.x > e.x) { e.done = 1; return; }
          for (const o of s.ents) if (o.k === 'cp') { if (o.on) o.done = 1; o.on = 0; }
          e.on = 1; p.hp = p.max; this.emit('cp', e.x, e.y); this.cpPending = e;
        }
        return;
      case 'spike': {
        const near = Math.abs(dx) < 92 && dy < 12 && dy > -190 && !p.dead;
        const was = e.o; e.o = clamp(e.o + (near ? DT / 0.1 : -DT / 0.5), 0, 1);
        if (near && was === 0) this.emit('spike', e.x, e.y);
        if (e.o > 0.4 && Math.abs(dx) < 24 + 8 && dy > -20 && dy <= 1 && p.st === 'n' && (Math.abs(p.vx) > 125 || (!p.g && p.vy > 40) || p.land > 0.1)) this.kill('spike');
        return;
      }
      case 'loose':
        if (e.st === 0) { if (p.g && !p.dead && Math.abs(p.y - e.y) < 2 && Math.abs(dx) < T / 2 + 8) { e.st = 1; e.t = 0; this.emit('crack', e.x, e.y); } }
        else if (e.st === 1) { e.t += DT; if (e.t > 0.42) { e.st = 2; e.t = 0; e.fy = 0; e.vy = 0; this.emit('tilefall', e.x, e.y); } }
        else if (e.st === 2) {
          e.t += DT; e.vy = Math.min(800, e.vy + 1500 * DT); e.fy += e.vy * DT;
          if (e.vy > 100 && this.solidPx(e.x, e.y + e.fy + 20)) { e.st = 3; e.t = 0; this.emit('break', e.x, e.y + e.fy); }
          else if (e.t > 1.6) { e.st = 3; e.t = 0; }
        } else { e.t += DT; if (e.t > 2.6 && !(Math.abs(dx) < 44 && Math.abs(p.y - 17 - (e.y + 20)) < 46)) { e.st = 0; e.t = 0; } }
        return;
      case 'plate': {
        const on = (p.g && !p.dead && Math.abs(dx) < 34 && Math.abs(dy) < 3) || s.ents.some((o) => (o.k === 'rat' || o.k === 'spear') && !o.gone && o.st !== 'dead' && Math.abs(o.x - e.x) < 30 && Math.abs(o.y - e.y) < 3);
        if (on && !e.on) this.emit('plate', e.x, e.y);
        e.on = on ? 1 : 0;
        if (on) for (const g of s.ents) if (g.k === 'gate' && g.id === e.id) { if (g.t < 0) this.emit('gate', g.x, g.y2); g.t = g.hold || 1e6; }
        return;
      }
      case 'gate': {
        if (e.arena && e.t < 0) {
          const [a, b] = e.arena;
          if (!s.ents.some((o) => isEnemy(o) && o.st !== 'dead' && !o.gone && o.hx >= a && o.hx <= b)) { e.t = 1e6; this.emit('gate', e.x, e.y2); }
        }
        if (e.t > 0) { if (e.t < 1e5) { e.t -= DT; if (e.t <= 0) { e.t = -1; this.emit('gateclose', e.x, e.y2); } } e.o = Math.min(1, e.o + DT / 0.45); }
        else if (e.o > 0) {
          const o = Math.max(0, e.o - DT / 0.5), yy = e.y2 - (e.y2 - e.y) * o;
          if (!(Math.abs(dx) < 9 + 16 && p.y > e.y && p.y - 36 < yy)) e.o = o;
        }
        return;
      }
      case 'chomp': {
        const ph = (s.t / 1.75 + e.ph) % 1, was = e.c;
        e.c = ph < 0.07 ? ph / 0.07 : ph < 0.17 ? 1 : ph < 0.36 ? 1 - (ph - 0.17) / 0.19 : ph > 0.9 ? 0.12 : 0;
        if (e.c === 1 && was < 1 && Math.abs(dx) < 520) this.emit('chomp', e.x, (e.y + e.y2) / 2);
        if (e.c > 0.75 && Math.abs(dx) < 22 && p.y > e.y && p.y - 34 < e.y2) this.kill('chomp');
        return;
      }
      case 'pend': {
        const L = T * 3.3, a = 1.02 * Math.sin((s.t / 2.3 + e.ph) * Math.PI * 2);
        const ox = e.px; e.px = e.x + Math.sin(a) * L; e.py = e.y + Math.cos(a) * L;
        if (Math.sign(ox - e.x) !== Math.sign(e.px - e.x) && Math.abs(dx) < 460) this.emit('swing', e.px, e.py);
        if (Math.abs(p.x - e.px) < 30 && e.py > p.y - 52 && e.py < p.y + 14) this.hitPlayer({ x: e.px }, 1, false);
        return;
      }
      case 'dart':
        e.t += DT;
        if (e.t > 1.9) { e.t = 0; s.pr.push({ k: 'dart', x: e.x + e.dir * 40, y: e.y, vx: e.dir * 330, vy: 0, own: 0, t: 0, sx: e.x + e.dir * 57 /* 연필깎이 구멍 */ }); if (Math.abs(dx) < 560) this.emit('dart', e.x + e.dir * 40, e.y, { dir: e.dir }); }
        return;
      case 'exit': case 'dbell': return;
      case 'lamp': if (e.t > 0) { const was = e.t; e.t = Math.max(0, e.t - DT); if (was > LAMP_WARN && e.t <= LAMP_WARN) this.emit('lampwarn', e.x, e.y); if (e.t === 0) this.emit('lampoff', e.x, e.y); } return;
      default: this.stepEnemy(e);
    }
  }

  los(e) {
    const p = this.s.p, y = Math.floor((e.y - 24) / T), y2 = Math.floor((p.y - 20) / T);
    const a = Math.floor(Math.min(e.x, p.x) / T), b = Math.floor(Math.max(e.x, p.x) / T);
    for (let x = a; x <= b; x++) if (this.solid(x, y) && this.solid(x, y2)) return false;
    for (const g of this.s.ents) if (g.k === 'gate' && g.o < 0.5 && g.x > Math.min(e.x, p.x) && g.x < Math.max(e.x, p.x) && p.y > g.y && p.y - 40 < g.y2) return false;
    return true;
  }

  stepEnemy(e) {
    const s = this.s, p = s.p, d = ENEMY[e.k];
    if (e.gone) return;
    e.t += DT; if (e.cd > 0) e.cd -= DT;
    if (e.st === 'dead') {
      if (isBoss(e)) { if (e.t > 3 && !s.win) { s.win = 1; this.emit('win', e.x, e.y); } e.vx = 0; return; }
      e.vy += 1500 * DT; this.moveX(e, 10, 20, e.vx * DT); if (this.moveY(e, 10, 20, e.vy * DT) === 1) { e.vy = 0; e.vx = approach(e.vx, 0, 900 * DT); }
      if (e.t > 1.1 || e.y > this.H * T + 80) e.gone = 1; return;
    }
    const dx = p.x - e.x, dy = p.y - e.y, ad = Math.abs(dx), sg = dx >= 0 ? 1 : -1;
    if (ad > 1100 && !isBoss(e)) return;
    if (e.k === 'bat') return this.stepBat(e, dx, dy, ad, sg);
    if (e.k === 'bunny' || e.k === 'bun') return this.stepBunny(e, dx, dy, ad, sg);
    if (e.k === 'cobra') {
      e.dir = sg;
      if (ad < 430 && Math.abs(dy) < 150 && !p.dead && this.los(e)) {
        if (e.st === 'patrol') { e.st = 'up'; e.t = 0; }
        if (e.st === 'up' && e.t > (1.3 + e.n) * this.ez) { e.st = 'wind'; e.t = 0; this.emit('hiss', e.x, e.y - 40); }
      } else if (e.st === 'up') { e.st = 'patrol'; e.t = 0; }
      if (e.st === 'wind' && e.t > 0.5 * this.ez) {
        const a = Math.atan2(p.y - 18 - (e.y - 36), dx), v = 290 / this.ez; s.pr.push({ k: 'venom', x: e.x + sg * 16, y: e.y - 36, vx: Math.cos(a) * v, vy: Math.sin(a) * v, own: 0, t: 0 });
        e.st = 'up'; e.t = 0; e.n = this.rand() * 0.6; this.emit('spit', e.x, e.y - 36);
      }
      return;
    }
    if (e.k === 'boss') return this.stepBoss(e, dx, dy, ad, sg);
    if (e.k === 'crab') return this.stepCrab(e, dx, dy, ad, sg);
    if (e.k === 'crow') return this.stepCrow(e, dx, dy, ad, sg);
    if (e.k === 'tin') return this.stepTin(e, dx, dy, ad, sg);
    if (e.k === 'owl') return this.stepOwl(e, dx, dy, ad, sg);
    let tv = 0;
    const see = ad < 340 && Math.abs(dy) < 120 && !p.dead && this.los(e);
    if (e.k === 'brute') tv = this.stepBrute(e, dx, dy, ad, sg, see);
    else switch (e.st) {
      case 'patrol':
        tv = e.n ? 0 : e.dir * 45;
        if (e.t > 1.6 + this.rand() * 2) { e.t = 0; e.n = e.n ? 0 : 1; if (!e.n && Math.abs(e.x - e.hx) > 70) e.dir = e.x > e.hx ? -1 : 1; }
        if (see && Math.abs(dy) < 60 && (e.dir === sg || ad < 110)) { e.st = 'alert'; e.t = 0; e.dir = sg; this.emit('alert', e.x, e.y - 60); }
        break;
      case 'alert': if (e.t > 0.4) { e.st = 'chase'; e.t = 0; e.cd = 0.25; } break;
      case 'guard': if (e.t > 0.2) { e.st = 'chase'; e.t = 0; } break;
      case 'chase': {
        e.dir = sg;
        if (!see) { if (e.t > 2.5) { e.st = 'patrol'; e.t = 0; } } else e.t = 0;
        const busy = s.ents.some((o) => o !== e && (o.k === 'rat' || o.k === 'spear') && (o.st === 'wind' || o.st === 'strike') && Math.abs(o.x - e.x) < 260);
        const hold = busy ? d.range + 70 : d.range;
        if (ad > hold + 6) tv = sg * d.spd; else if (ad < hold - 26) tv = -sg * 55;
        if (ad < d.range + 16 && Math.abs(dy) < 46 && e.cd <= 0 && !busy && see) { e.st = 'wind'; e.t = 0; tv = 0; this.emit('wind', e.x + sg * 16, e.y - 50); }
        break;
      }
      case 'wind': e.vx = approach(e.vx, 0, 900 * DT); if (e.t > d.wind * this.ez * (e.ctr && this.opt.easy ? 1.6 : 1)) { e.st = 'strike'; e.t = 0; e.n = 0; e.vx = e.dir * 200; this.emit('slash', e.x, e.y - 30); } break;
      case 'strike':
        tv = e.dir * 120;
        if (e.gk && !this.opt.easy && dx * e.dir < 24) { tv = 0; e.vx = 0; } // 문지기는 헛친 베기로 꾸꾸를 지나쳐 등을 내주지 않는다 (등 뒤는 대시로 직접 돌아가야)
        if (!e.n && dx * e.dir > -14 && dx * e.dir < d.reach && Math.abs(dy) < 40) {
          const r = this.hitPlayer(e, e.ctr && this.opt.easy ? 0 : 1);
          if (r === 'parry') { e.st = 'stun'; e.t = 0; e.vx = -e.dir * 160; e.n = 0; e.ctr = 0; return; }
          if (r !== 'miss') e.n = 1;
        }
        if (e.t > d.strike) { e.st = 'rec'; e.t = 0; e.n = 0; e.ctr = 0; }
        break;
      case 'rec': if (e.t > d.rec) { e.st = 'chase'; e.t = 0; e.cd = 0.25 + this.rand() * 0.8; } break;
      case 'hurt': if (e.t > 0.3) { e.st = 'chase'; e.t = 0; e.cd = 0.15 + this.rand() * 0.5; } break;
      case 'stun': if (e.t > (e.gk ? 1.7 : 1.2)) { e.st = 'chase'; e.t = 0; e.cd = 0.4; } break;
    }
    this.walkEnemy(e, d, tv);
  }
  walkEnemy(e, d, tv) {
    if (!['hurt', 'stun'].includes(e.st)) e.vx = approach(e.vx, tv, 900 * DT); else e.vx = approach(e.vx, 0, 500 * DT);
    const nx = e.x + Math.sign(e.vx) * (d.w / 2 + 4);
    if (e.g && e.vx && !this.groundAt(nx, e.y)) { e.vx = 0; if (e.st === 'patrol') { e.dir *= -1; e.n = 0; } if (e.st === 'charge') { e.st = 'chase'; e.t = 0; } }
    const h = this.moveX(e, d.w / 2, d.h, e.vx * DT);
    if (h) { if (e.st === 'patrol') e.dir = -h; if (e.st === 'charge') { e.st = 'stun'; e.t = 0; e.vx = -h * 120; this.emit('slam', e.x + h * 26, e.y); } else e.vx = 0; }
    e.vy = Math.min(800, e.vy + 1700 * DT);
    const r = this.moveY(e, d.w / 2, d.h, e.vy * DT); e.g = r === 1 ? 1 : 0; if (r) e.vy = 0;
    if (e.y > this.H * T + 60) { e.st = 'dead'; e.gone = 1; this.s.kills++; }
  }
  stepBat(e, dx, dy, ad, sg) {
    const p = this.s.p;
    if (e.st === 'patrol') {
      e.x = approach(e.x, e.hx + Math.sin(this.s.t * 1.3 + e.hx) * 46, 130 * DT); e.y = approach(e.y, e.hy + Math.sin(this.s.t * 2.9 + e.hx) * 10, 130 * DT); e.dir = sg;
      if (e.cd <= 0 && ad < 270 && dy > -40 && dy < 300 && !p.dead) { e.st = 'wind'; e.t = 0; this.emit('screech', e.x, e.y); }
    } else if (e.st === 'wind') { e.y -= 22 * DT; e.dir = sg; if (e.t > 0.5 * this.ez) { e.st = 'dive'; e.t = 0; const a = Math.atan2(p.y - 22 - e.y, dx), v = 310 / this.ez; e.vx = Math.cos(a) * v; e.vy = Math.sin(a) * v; } }
    else if (e.st === 'dive') {
      e.x += e.vx * DT; e.y += e.vy * DT; if (e.t > 0.35 * this.ez) e.vy -= 620 / this.ez * DT;
      if (ad < 28 && Math.abs(p.y - 18 - e.y) < 30) { const r = this.hitPlayer(e, 1); if (r === 'parry') { this.hitEnemy(e, 1, true); return; } }
      if (e.t > 1.1 * this.ez || this.solidPx(e.x, e.y)) { e.st = 'patrol'; e.cd = 1.3 * this.ez; e.t = 0; }
    }
  }
  stepBrute(e, dx, dy, ad, sg, see) {
    const s = this.s, rage = e.hp <= 6;
    switch (e.st) {
      case 'patrol': if (see || (ad < 460 && Math.abs(dy) < 60)) { e.st = 'alert'; e.t = 0; e.dir = sg; this.emit('roar', e.x, e.y - 70); } return 0;
      case 'alert': if (e.t > 0.9 * this.ez) { e.st = 'chase'; e.t = 0; e.cd = 0.3; } return 0;
      case 'chase':
        e.dir = sg;
        if (e.cd <= 0) { e.n++; e.t = 0; if (ad > 170 ? e.n % 3 !== 0 : e.n % 3 === 2) { e.st = 'cwind'; this.emit('roar', e.x, e.y - 70); } else { e.st = 'wind'; this.emit('wind', e.x, e.y - 80); } return 0; }
        return ad > 90 ? sg * (rage ? 110 : 80) / this.ez : 0;
      case 'wind': if (e.t > (rage ? 0.6 : 0.78) * this.ez) {
        e.st = 'rec'; e.t = 0; e.dw = 0; this.emit('slam', e.x + e.dir * 50, e.y);
        for (const q of [-1, 1]) s.pr.push({ k: 'wave', x: e.x + e.dir * 40 + q * 20, y: e.y, vx: q * 290 / this.ez, vy: 0, own: 0, t: 0 });
        if (dx * e.dir > -20 && dx * e.dir < 96 && Math.abs(dy) < 50) this.hitPlayer(e, 1, false);
      } return 0;
      case 'cwind': e.dir = e.t < 0.45 * this.ez ? sg : e.dir; if (e.t > 0.7 * this.ez) { e.st = 'charge'; e.t = 0; e.dw = 0; } return 0;
      case 'charge': if (ad < 42 && Math.abs(dy) < 50) this.hitPlayer(e, 1, false); if (e.t > 2) { e.st = 'rec'; e.t = 0; } e.vx = e.dir * (rage ? 470 : 400) / this.ez; return e.vx;
      case 'rec': if (e.t > 0.8 * this.ez) { e.st = 'chase'; e.cd = (rage ? 0.4 : 0.8) * this.ez; } return 0;
      case 'stun': if (e.t > 1.9) { e.st = 'chase'; e.cd = 0.5; e.t = 0; e.dw = 0; } return 0;
    }
    return 0;
  }
  bossTele(e) { e.st = 'tele'; e.t = 0; e.vx = e.vy = 0; this.emit('tele', e.x, e.y - 36); }
  stepBoss(e, dx, dy, ad, sg) {
    const s = this.s, p = s.p, phase = e.hp > 28 ? 1 : e.hp > 14 ? 2 : 3, A = this.level.meta.arena;
    const ax0 = A ? A[0] : e.hx - 500, ax1 = A ? A[1] : e.hx + 300;
    switch (e.st) {
      case 'sleep': if (ad < 420 && !p.dead) { e.st = 'intro'; e.t = 0; s.bossOn = 1; this.emit('boss', e.x, e.y); } break;
      case 'intro': e.dir = sg; if (e.t > 1.6) this.bossTele(e); break;
      case 'tele':
        if (e.t > 0.4 && !e.mv) {
          e.mv = 1; e.n++;
          const pat = phase === 1 ? ['orbs', 'slash'] : phase === 2 ? ['orbs', 'pillars', 'slash', 'slash', 'summon'] : ['slash', 'pillars', 'slash', 'orbs', 'slash'];
          e.nx = pat[e.n % pat.length];
          if (e.nx === 'summon' && s.ents.some((o) => o.k === 'bat' && !o.gone)) e.nx = 'orbs';
          if (e.nx === 'slash') { const side = p.x - ax0 < 120 ? 1 : ax1 - p.x < 120 ? -1 : this.rand() < 0.5 ? 1 : -1; e.x = clamp(p.x + side * 78, ax0 + 30, ax1 - 30); }
          else { const sd = p.x < (ax0 + ax1) / 2 ? 1 : -1; e.x = clamp(p.x + sd * 400, ax0 + 60, ax1 - 60); }
          e.y = e.hy + 20; e.dir = p.x >= e.x ? 1 : -1; e.combo = phase === 3 ? 3 : phase === 2 ? 2 : 1;
          this.emit('tele', e.x, e.y - 36);
        }
        if (e.t > 0.75 * this.ez) { e.mv = 0; e.t = 0; e.st = e.nx === 'slash' ? 'swind' : e.nx; e.c = 0; if (e.nx === 'slash') this.emit('wind', e.x, e.y - 70); }
        break;
      case 'orbs': e.dir = sg; if (e.t > (0.45 + e.c * (phase === 3 ? 0.4 : 0.55)) * this.ez) {
        if (e.c < 2 + phase) { e.c++; const a = Math.atan2(p.y - 20 - (e.y - 50), dx); s.pr.push({ k: 'orb', x: e.x + sg * 24, y: e.y - 50, vx: Math.cos(a) * 270 / this.ez, vy: Math.sin(a) * 270 / this.ez, own: 0, t: 0 }); this.emit('orb', e.x, e.y - 50); }
        else if (e.t > (0.9 + e.c * 0.55) * this.ez) { e.st = 'idle'; e.t = 0; }
      } break;
      case 'pillars': if (!e.c) { e.c = 1; const n = phase === 3 ? 6 : 5; for (let i = 0; i < n; i++) s.pr.push({ k: 'pillar', x: i === 0 ? p.x : ax0 + 40 + this.rand() * (ax1 - ax0 - 80), y: e.y, vx: 0, vy: 0, own: 0, t: -i * 0.14 }); this.emit('rumble', e.x, e.y); } if (e.t > 1.9 * this.ez) { e.st = 'idle'; e.t = 0; } break;
      case 'summon': if (!e.c) { e.c = 1; for (const q of [-90, 90]) s.ents.push({ k: 'bat', x: clamp(e.x + q, ax0, ax1), y: e.y - 150, hx: clamp(e.x + q, ax0 + 60, ax1 - 60), hy: e.y - 170, vx: 0, vy: 0, dir: 1, hp: 1, st: 'patrol', t: 0, cd: 0.8, n: 0, gone: 0, hit: 0 }); this.emit('tele', e.x, e.y - 150); } if (e.t > 1) { e.st = 'idle'; e.t = 0; } break;
      case 'swind': if (e.t > (e.combo < (phase === 3 ? 3 : phase === 2 ? 2 : 1) ? 0.44 : phase === 3 ? 0.46 : phase === 2 ? 0.56 : 0.68) * this.ez) { e.st = 'strike'; e.t = 0; e.c = 0; this.emit('slash', e.x, e.y - 36); } break;
      case 'strike':
        this.moveX(e, 17, 60, e.dir * 330 * DT);
        if (!e.c && dx * e.dir > -20 && dx * e.dir < 84 && Math.abs(dy) < 56) { const r = this.hitPlayer(e, 1); if (r !== 'miss') e.c = 1; if (r === 'parry') { e.combo--; e.pc = (e.pc || 0) + 1; if (e.combo <= 0 || phase < 3) { e.st = 'stun'; e.t = 0; e.n2 = -99; return; } } }
        if (e.t > 0.15) { if (--e.combo > 0) { e.st = 'swind'; e.t = 0; e.dir = sg; this.emit('wind', e.x, e.y - 70); } else { e.st = 'idle'; e.t = 0; } }
        break;
      case 'stun': if (e.t > (phase === 3 && this.opt.easy ? 1.3 : 1.7)) { e.n2 = 0; this.bossTele(e); } break;
      case 'idle': e.dir = sg; if (e.t > (phase === 3 ? 0.7 : 1.1) * this.ez) this.bossTele(e); break;
    }
    e.x = clamp(e.x, ax0 + 20, ax1 - 20);
  }

  stepProj() {
    const s = this.s, p = s.p;
    if (!s.pr.length) return;
    for (const q of s.pr) {
      const was = q.t;
      q.t += q.k === 'pillar' ? DT / this.ez : DT;
      if (q.k === 'hand') { // 시곗바늘: 예고(t<0) 뒤 바닥을 쓴다. 막을 수 없다 (점프로 넘거나 대시로 통과)
        if (q.t < 0) continue; q.x += q.vx * DT;
        if (!q.n && Math.abs(p.x - q.x) < 10 + PH.HW && p.y > q.y - T + 4 && p.y - PH.H < q.y) { if (this.hitPlayer(q, 1, false) === 'hit') q.n = 1; }
        if ((q.vx > 0 && q.x > q.x1) || (q.vx < 0 && q.x < q.x1)) q.dead = 1; continue;
      }
      if (q.k === 'pillar') {
        if (was < 0.75 && q.t >= 0.75) this.emit('pillar', q.x, q.y);
        if (q.t > 0.75 && q.t < 1.1 && Math.abs(p.x - q.x) < 34 && p.y > q.y - 190) this.hitPlayer(q, 1, false);
        if (q.t > 1.35) q.dead = 1; continue;
      }
      q.x += q.vx * DT; q.y += q.vy * DT;
      if (q.k === 'wave') {
        if (!this.solidPx(q.x, q.y + 4) || this.solidPx(q.x, q.y - 10) || q.t > 2.2) q.dead = 1;
        if (Math.abs(p.x - q.x) < 24 && p.y > q.y - 26 && p.y < q.y + 8) { if (this.hitPlayer(q, 1, false) === 'hit') q.dead = 1; }
        continue;
      }
      if (this.solidPx(q.x, q.y) || q.t > 4) { q.dead = 1; this.emit('pop', q.x, q.y, { k: q.k }); continue; }
      if (!q.own) {
        if (Math.abs(p.x - q.x) < 20 && q.y > p.y - 42 && q.y < p.y) {
          const r = this.hitPlayer({ x: q.x - q.vx }, 1);
          if (r === 'parry') this.reflect(q); else if (r !== 'miss') { q.dead = 1; this.emit('pop', q.x, q.y, { k: q.k }); }
        }
      } else for (const e of s.ents) if (isEnemy(e) && !e.gone && e.st !== 'dead' && Math.abs(e.x - q.x) < 28 && q.y > e.y - ENEMY[e.k].h - 8 && q.y < e.y + 6) {
        if (e.k === 'owl') { if (q.k !== 'feather' || ['trans', 'intro', 'clock', 'bell', 'fwarn', 'sleep'].includes(e.st)) continue; this.hitEnemy(e, 2, true); }
        else if (e.k === 'boss') { if (e.st === 'tele') continue; this.hitEnemy(e, 2, true); if (e.st !== 'dead' && e.st !== 'tele' && e.hp > 0) { e.st = 'stun'; e.t = 0.5; e.n2 = -99; } }
        else this.hitEnemy(e, 2, true);
        q.dead = 1; break;
      }
    }
    s.pr = s.pr.filter((q) => !q.dead);
  }
}
