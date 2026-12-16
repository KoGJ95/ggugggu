// 안 B(손그림 2D 카툰, HD 2x) 에셋 레지스트리와 불러오기.
// public/assets/art_v2/index.json(scripts/sync-art-v2.py 가 만든다)에 있는 파일만 요청한다 → 없는 그림은 기존 코드 그림으로 그린다.
// 납품이 늘어나면(컷신 ready=true, 꾸꾸 풀시트 등) 다시 읽어서 자동으로 바꿔 끼운다.
const BASE = 'assets/art_v2/';
export const REG = { frames: new Map(), anims: new Map(), ver: 0 };
// cuts: 컷신 id → {img, kb}, bg: 테마 → [{img, f}], tiles: 테마 → {img, t}, ui: {img, f, w, h}, cat: 꾸꾸 시트 종류('full'|'starter'|null)
export const HD = { cuts: {}, bg: {}, tiles: {}, ui: null, cat: null, enemies: new Set(), ver: 0 };

// 시트(STYLE: ART_V2_SPEC 3장 JSON) → 프레임·애니메이션. 같은 시트를 다시 넣으면 통째로 바꾼다.
export function addSheet(prefix, img, json) {
  const F = json.frames || {}, A = json.animations || {}, [ax, ay] = json.anchor || [0.5, 0.92], sc = json.scale || 2, p = prefix + '/';
  for (const M of [REG.frames, REG.anims]) for (const k of [...M.keys()]) if (k.startsWith(p)) M.delete(k);
  for (const n in F) { const f = F[n]; REG.frames.set(p + n, { img, x: f.x, y: f.y, w: f.w, h: f.h, px: f.w * (f.anchor?.[0] ?? ax), py: f.h * (f.anchor?.[1] ?? ay), sc, sheet: prefix, name: n, anchors: {} }); }
  for (const n in A) {
    const a = A[n], fr = (a.frames || []).map((k) => REG.frames.get(p + k)).filter(Boolean);
    if (fr.length) REG.anims.set(p + n, { name: n, frames: fr, fps: a.fps || 8, loop: a.loop !== false, events: a.events || {}, by: a.by, stride: a.stride, next: a.next });
  }
  REG.ver++;
}
// 적 시트(스펙 2장): { frames, anchor, enemies: { rat: { anchor?, patrol: {frames,fps,loop}, strike: {...} }, ... } } → 적 종류별 시트
export function addEnemySheet(img, json) {
  for (const [k, e] of Object.entries(json.enemies || {})) {
    const A = {}; for (const [n, a] of Object.entries(e)) if (a && Array.isArray(a.frames)) A[n] = a;
    addSheet(k, img, { frames: json.frames, animations: A, anchor: e.anchor || json.anchor, scale: json.scale }); HD.enemies.add(k);
  }
}
export const anim = (n) => REG.anims.get(n);
export const frame = (n) => REG.frames.get(n);

let V = {}, has = new Set(), busy = null, last = -1e9;
// v2 3차 납품 스키마({sheet, frameSize, frames: {n: [x,y,w,h]}, animations: {n: [프레임…]}}) → 기존 스키마({image, frames: {n: {x,y,w,h}}, animations: {n: {frames, fps, loop}}})
const FPS3 = { walk: 8, idle: 6, dive: 10, feather: 8, spread: 6, dark_eyes: 4, hurt: 6, tiny: 4, stagger: 6, ring: 10 };
function norm(j) {
  if (!j || !j.sheet || j.image) return j; const F = {}, A = {};
  for (const [n, v] of Object.entries(j.frames || {})) F[n] = Array.isArray(v) ? { x: v[0], y: v[1], w: v[2], h: v[3] } : v;
  for (const [n, v] of Object.entries(j.animations || {})) A[n] = Array.isArray(v) ? { frames: v, fps: FPS3[n] || 8, loop: true } : v;
  return { ...j, image: j.sheet.split('/').pop(), frames: F, animations: A, tiles: j.tiles || (j.tileSize ? F : undefined) };
}
const ENEMY_FILE = { kettlecrab: 'crab', pincrow: 'crow', clockwork: 'tin' };
const BG_TH = { ch9: 'clocktower', ch10: 'observatory' }; // 배경 manifest 의 장 키에 테마가 없을 때 // 일반 스키마 적 시트 파일 → 적 종류(world.js ENEMY)
const memo = new Map();
const vu = (u) => BASE + u + (V[u] ? '?v=' + V[u] : '');
// index.html 의 첫 화면 예약(window.__kkPre: 주소 → Promise)이 있으면 처음 한 번은 그것을 쓴다 → 같은 파일을 두 번 받지 않는다
const pre = (k) => { const P = globalThis.__kkPre, v = P && P[k]; if (v) delete P[k]; return v; };
const getJ = (u) => pre(vu(u)) || fetch(vu(u), { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then(norm).catch(() => null);
const getI = (u) => { const k = vu(u); if (!memo.has(k)) memo.set(k, (pre(k) || new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = k; }))); return memo.get(k); };
// 같은 버전의 JSON 은 다시 받지 않는다
const jmemo = new Map(), getJm = (u) => { const k = vu(u); if (!jmemo.has(k)) jmemo.set(k, getJ(u)); return jmemo.get(k); };
const first = async (...us) => { for (const u of us) if (u && has.has(u)) { const i = await getI(u); if (i) return i; } return null; };

// 첫 화면에 꼭 필요한 타이틀 그림(배경 title_hero, 정면 앉은 꾸꾸)을 처음 불러오기가 끝내면(성공·실패 모두) 풀린다
let coreDone; export const coreReady = new Promise((ok) => { coreDone = ok; });
// 처음 한 번, 그리고 이야기·챕터를 시작할 때 (최대 30초에 한 번) 새 납품을 확인한다
export function refresh(force) {
  const now = performance.now(); if (busy || (!force && now - last < 30000)) return busy; last = now;
  return (busy = load().catch(() => {}).finally(() => { busy = null; coreDone(); }));
}
async function load() {
  const idx = await getJ('index.json'); if (!idx) return; has = new Set(idx.files || []); V = idx.v || {}; const jobs = [];
  // 첫 화면 그림부터 받고 나머지(장 배경·적·보스 시트 등)는 그다음에 받는다 → 느린 망에서도 타이틀이 먼저 준비된다
  if (has.has('backgrounds/manifest.json')) jobs.push(getJm('backgrounds/manifest.json').then(async (m) => { const h = m?.titleHero; if (h?.ready) { const img = await first(h.webp, h.jpg); if (img) HD.hero = img; } else delete HD.hero; })); // 타이틀 배경
  // 타이틀 정면 앉기 (sprites/kkukku_title.json) → 'kkukku_title' 시트
  if (has.has('sprites/kkukku_title.json') && HD.titleV !== vu('sprites/kkukku_title.json')) jobs.push(getJm('sprites/kkukku_title.json').then(async (j) => { const img = j && (await first('sprites/' + j.image)); if (img) { addSheet('kkukku_title', img, j); HD.catTitle = true; HD.titleV = vu('sprites/kkukku_title.json'); } }));
  await Promise.allSettled(jobs); jobs.length = 0; coreDone();
  if (has.has('cutscenes/manifest.json')) jobs.push(getJm('cutscenes/manifest.json').then((m) => Promise.all(Object.entries(m?.scenes || {}).map(async ([id, s]) => {
    if (!s.ready) { delete HD.cuts[id]; return; } const img = await first(s.webp, s.jpg); if (img) HD.cuts[id] = { img, kb: s.kenBurns || { scaleFrom: 1, scaleTo: 1.04, dx: 0, dy: -8 } };
  }))));
  if (has.has('backgrounds/manifest.json')) jobs.push(getJm('backgrounds/manifest.json').then((m) => Promise.all(Object.entries(m?.chapters || {}).map(async ([k, c]) => {
    const th = k.split('_')[1] || BG_TH[k]; if (!c.ready || !th) return;
    if (c.dawnStages) { const D = await Promise.all(c.dawnStages.map((f) => first(f))); if (D.every(Boolean)) HD.dawn = D; } /* 10장 새벽 4단계 (켠 새벽종 수) */
    const L = await Promise.all((c.layers || []).map(async (l) => ({ img: await first(l.file, l.file?.replace(/\.webp$/, '.png')), f: l.parallax ?? 0.2 })));
    if (L.length && L.every((l) => l.img)) { L.seamless = c.seamlessX !== false; HD.bg[th] = L; }
  }))));
  for (const f of has) { const m = f.match(/^tiles\/ch\d+_([a-z]+)\.json$/); if (m) jobs.push(getJm(f).then(async (j) => { const img = j && (await first('tiles/' + j.image, f.replace(/\.json$/, '.png'))); if (img) { const t = { ...(j.tiles || {}) }; if (t.solid_m && !t.solid_tm) for (const [a, b] of [['tl', 'l'], ['tm', 'm'], ['tr', 'r'], ['ml', 'l'], ['mm', 'm'], ['mr', 'r']]) t['solid_' + a] = t['solid_' + b]; HD.tiles[m[1]] = { img, t }; } })); } // 3차 시트(solid_l·m·r)는 윗면·몸통에 같이 쓴다
  if (has.has('ui/ui_hud.json')) jobs.push(getJm('ui/ui_hud.json').then(async (j) => { const img = j && (await first('ui/' + j.image)); if (img) HD.ui = { img, f: j.frames || {}, w: img.naturalWidth, h: img.naturalHeight, url: vu('ui/' + j.image) }; }));
  // 꾸꾸: 풀시트가 오면 스타터를 대신한다
  const kind = has.has('sprites/kkukku.json') ? 'full' : has.has('sprites/kkukku_starter.json') ? 'starter' : null, cj = kind && (kind === 'full' ? 'sprites/kkukku.json' : 'sprites/kkukku_starter.json');
  if (kind && (HD.cat !== kind || HD.catV !== vu(cj))) jobs.push(getJm(cj).then(async (j) => { const img = j && (await first('sprites/' + j.image)); if (!img) return; tuneCat(j); addSheet('kkukku', img, j); HD.cat = kind; HD.catV = vu(cj); }));
  // 적 시트: enemies 키가 있으면 종류별(스펙 2장), 없으면 일반 애니메이션 스키마 한 종류 → 파일 이름으로 적 종류를 정한다 (7장 kettlecrab = 소라게, 8장 pincrow = 집게까마귀)
  for (const f of has) if (/^sprites\/enem(ies|y)_[a-z0-9]+\.json$/.test(f)) { const k = vu(f); if (HD.enemyV?.[f] === k) continue; jobs.push(getJm(f).then(async (j) => { const img = j && (await first('sprites/' + j.image)); if (!img) return; const one = ENEMY_FILE[f.match(/enemy_([a-z0-9]+)\.json$/)?.[1]]; if (j.enemies) addEnemySheet(img, j); else if (one) { addSheet(one, img, j); HD.enemies.add(one); } (HD.enemyV ||= {})[f] = k; })); }
  // 보스: sprites/boss_*.json (일반 애니메이션 스키마) → 'boss' 시트
  for (const f of has) if (/^sprites\/boss_[a-z0-9]+\.json$/.test(f)) { const k = vu(f), nm = /wideawake/.test(f) ? 'owl' : 'boss'; if (HD.enemyV?.[f] === k) continue; jobs.push(getJm(f).then(async (j) => { const img = j && (await first('sprites/' + j.image)); if (img) { addSheet(nm, img, j); HD.enemies.add(nm); (HD.enemyV ||= {})[f] = k; } })); } // boss_wideawake = 뜬눈백작('owl'), 그 밖 = 찍자르('boss')
  // 9·10장 소품: 새벽종(props/ch10_dawn_bell → 'dbell'), 뜬눈백작 효과(props/boss_wideawake_fx → 'owlfx': 깃털·시곗바늘), 아이콘(ui/ch9_10_icons → 'icons910')
  for (const [f, nm, dir, an] of [['props/ch10_dawn_bell.json', 'dbell', 'props/'], ['props/boss_wideawake_fx.json', 'owlfx', 'props/', [0.5, 0.5]], ['ui/ch9_10_icons.json', 'icons910', 'ui/', [0.5, 0.5]]]) if (has.has(f) && (HD.v3V ||= {})[f] !== vu(f)) jobs.push(getJm(f).then(async (j) => { const img = j && (await first(dir + j.image)); if (img) { addSheet(nm, img, an ? { ...j, anchor: an } : j); HD.v3V[f] = vu(f); } }));
  // 스크래처 벽 오르기 6프레임 (sprites/kkukku_climb.json) → 'kkukku_climb' 시트: hang·climb 루프·mantle (없으면 기존 cling 클립). 프레임에 벽 기준선(wallAnchorX) 표시
  if (has.has('sprites/kkukku_climb.json') && HD.climbV !== vu('sprites/kkukku_climb.json')) jobs.push(getJm('sprites/kkukku_climb.json').then(async (j) => { const img = j && (await first('sprites/' + j.image)); if (img) { addSheet('kkukku_climb', img, j); for (const n in j.frames || {}) frame('kkukku_climb/' + n).wall = j.wallAnchorX ?? 0.77; HD.catClimb = true; HD.climbV = vu('sprites/kkukku_climb.json'); } }));
  // 고양이 점프 전용 8프레임 (sprites/kkukku_jump.json) → 'kkukku_jump' 시트: 웅크림→도약→공중→착지 (없으면 기존 jump 클립)
  if (has.has('sprites/kkukku_jump.json') && HD.jumpV !== vu('sprites/kkukku_jump.json')) jobs.push(getJm('sprites/kkukku_jump.json').then(async (j) => { const img = j && (await first('sprites/' + j.image)); if (img) { addSheet('kkukku_jump', img, j); HD.catJump = true; HD.jumpV = vu('sprites/kkukku_jump.json'); } }));
  // 대기 엎드리기·잠 (sprites/kkukku_sleep.json: lie_down 2 + sleep 4) → 'kkukku_sleep', 걷기 6프레임 (sprites/kkukku_walk.json) → 'kkukku_walk'. 없으면 기존 sit·run 그림
  for (const [f, nm, flag, vk] of [['sprites/kkukku_sleep.json', 'kkukku_sleep', 'catSleep', 'sleepV'], ['sprites/kkukku_walk.json', 'kkukku_walk', 'catWalk', 'walkV']]) if (has.has(f) && HD[vk] !== vu(f)) jobs.push(getJm(f).then(async (j) => { const img = j && (await first('sprites/' + j.image)); if (img) { addSheet(nm, img, j); HD[flag] = true; HD[vk] = vu(f); } }));
  // 2막 길동무 헝겊 쥐 찍자르 (sprites/companion_squeakzar.json, idle 4프레임) → 'companion' 시트
  if (has.has('sprites/companion_squeakzar.json') && HD.compV !== vu('sprites/companion_squeakzar.json')) jobs.push(getJm('sprites/companion_squeakzar.json').then(async (j) => { const img = j && (await first('sprites/' + j.image)); if (img) { addSheet('companion', img, j); HD.compV = vu('sprites/companion_squeakzar.json'); } }));
  // 7장 김 기둥 (props/ch7_steam_column.json: simmer·rise·active, 아래 가운데 기준) → 'steam' 시트. 없으면 view 가 도형으로
  if (has.has('props/ch7_steam_column.json') && HD.steamV !== vu('props/ch7_steam_column.json')) jobs.push(getJm('props/ch7_steam_column.json').then(async (j) => { const img = j && (await first('props/' + j.image)); if (img) { addSheet('steam', img, j); HD.steamV = vu('props/ch7_steam_column.json'); } }));
  // 7·8장 알람 조각 아이콘 (ui/ch7_8_icons.json: hammer_piece·bell_piece) → 'icons78' 시트
  if (has.has('ui/ch7_8_icons.json') && HD.i78V !== vu('ui/ch7_8_icons.json')) jobs.push(getJm('ui/ch7_8_icons.json').then(async (j) => { const img = j && (await first('ui/' + j.image)); if (img) { addSheet('icons78', img, { ...j, anchor: [0.5, 0.5] }); HD.i78V = vu('ui/ch7_8_icons.json'); } }));
  // 1~4장 복선 소품 (props/foreshadow_v2.json: owl_shadow·stopped_clock) → 'props' 시트. 없으면 view.foreshadow 가 도형으로 그린다
  if (has.has('props/foreshadow_v2.json') && HD.propsV !== vu('props/foreshadow_v2.json')) jobs.push(getJm('props/foreshadow_v2.json').then(async (j) => { const img = j && (await first('props/' + j.image)); if (img) { addSheet('props', img, { ...j, anchor: [0.5, 0.5] }); HD.propsV = vu('props/foreshadow_v2.json'); } }));
  await Promise.allSettled(jobs); HD.ver++;
}
// 달리기는 이동 거리로 프레임을 넘겨 발이 미끄러지지 않게 한다
function tuneCat(j) { const r = j.animations?.run; if (r && !r.by) { r.by = 'dist'; r.stride = Math.max(60, (r.frames?.length || 2) * 28); } }
