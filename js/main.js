import './compat.js';
import { World, DT, T, isEnemy, isBoss, bossMax, owlPhase } from './world.js';
import { LEVELS } from './levels.js';
import { View } from './view.js';
import { OUTFITS, CatRig } from './rig.js';
import { THEMES, paintSky, paintLayers, LAYER } from './art.js';
import { initAudio, setVolume, sfx, music, setIntense, duck, suspend, purr, audioState } from './audio.js';
import { clamp, fmtTime, fmtTimeMs, lerp } from './util.js';
import { HD, coreReady, dressReady } from './hd/sheets.js';
import { iconCss, CatSprite } from './hd/draw.js';

const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const LIMIT = 1800, LIMIT2 = 2400, LIVES = 9, KEY = 'kkukku-save-1', LAST = LEVELS.length, ACT2 = 5; // ACT2: 2막 첫 장(6장)의 인덱스
// GitHub Pages 같은 정적 호스팅에는 순위표 서버가 없다 → 이 기기에 기록을 저장한다 (배포 스크립트가 meta를 넣는다)
const STATIC = document.querySelector('meta[name=kk-host]')?.content === 'static' || location.protocol === 'file:', SKEY = 'kkukku-scores-1';
function localScores() { try { return JSON.parse(localStorage.getItem(SKEY)) || {}; } catch { return {}; } }
async function getScores() { if (STATIC) return localScores(); return (await fetch('api/scores')).json(); }
async function postScore(row) {
  if (!STATIC) { const q = await fetch('api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row) }); if (!q.ok) throw new Error(q.status); return q.json(); }
  const d = localScores(), k = String(row.chapter), name = String(row.name).slice(0, 12), old = (d[k] || []).find((r) => r.name === name); let e = { name, time: row.time, rank: row.rank, gold: row.gold };
  if (old && old.time <= e.time) e = old; d[k] = [...(d[k] || []).filter((r) => r.name !== name), e].sort((a, b) => a.time - b.time).slice(0, 20);
  try { localStorage.setItem(SKEY, JSON.stringify(d)); } catch { /* 저장 불가 */ } const i = d[k].indexOf(e); return { place: i < 0 ? null : i + 1 };
}
if (STATIC) { const h = document.querySelector('#ranking h2'), s = document.querySelector('#ranking .sub'); h.dataset.ko = '내 기록'; h.dataset.en = 'My Records'; s.dataset.ko = '이 기기에서 세운 장별 최고 기록이에요'; s.dataset.en = 'Best times on this device'; document.querySelector('#title [data-go=ranking]').dataset.ko = '내 기록'; document.querySelector('#title [data-go=ranking]').dataset.en = 'Records'; const nb = document.querySelector('#nameForm button'); nb.dataset.ko = '기록 남기기'; nb.dataset.en = 'Save'; }
const DEF = { open: 1, run: null, best: {}, gold: {}, goldIds: {}, hearts: [], stamps: {}, bells: 0, owned: ['red', 'none'], outfit: 'red', name: '', done: false, dawn: false, set: { music: 0.7, sfx: 0.9, easy: false, shake: true, lang: (navigator.language || 'ko').startsWith('ko') ? 'ko' : 'en' } };
let save = load(); migrate();
function load() { try { const s = JSON.parse(localStorage.getItem(KEY)); return s ? { ...DEF, ...s, set: { ...DEF.set, ...s.set } } : JSON.parse(JSON.stringify(DEF)); } catch { return JSON.parse(JSON.stringify(DEF)); } }
// v1 저장 이어받기: 1막을 끝냈으면(엔딩·5장 기록) 6장까지 열고, 엔딩 직전에 멈춘 모험은 6장으로 잇는다.
// 일반 규칙(A6): n장 기록이 있으면 n+1장까지 연다 (최대 마지막 장). 진짜 엔딩은 save.done(v1 완료자에게 이미 켜짐)이 아니라 save.dawn
function migrate() { if ((save.done || save.best[5]) && save.open < ACT2 + 1) save.open = Math.min(LAST, ACT2 + 1); for (const n in save.best) if (save.best[n]) save.open = Math.max(save.open, Math.min(LAST, +n + 1)); if (save.dawn) save.open = LAST; if (save.run && save.run.finished != null) { delete save.run.finished; save.run.ch = ACT2 + 1; save.run.cp = null; } if (!save.parts) save.parts = []; }
function store() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* 사생활 보호 모드 등 */ } }
// 황금 츄르 간식장: 모은 개수에 따라 능력이 영구히 열린다
const PERKS = [
  { n: 2, id: 'paw', ko: '말랑 젤리 발바닥', en: 'Squishy Toe Beans', dko: '최대 체력 +1 · 꾸꾸 사진 한 장', den: 'Max health +1 · a photo of GGUGGGU', ph: { src: 'assets/kkukku1.jpg', ko: '이불의 주인', en: 'Ruler of the blanket' } },
  { n: 4, id: 'zoom', ko: '우다다 본능', en: 'The Zoomies', dko: '대시를 두 배 빨리 다시 쓴다 · 꾸꾸 사진 한 장', den: 'Dash recharges twice as fast · a photo', ph: { src: 'assets/kkukku2.jpg', ko: '츄르는?', en: "Where's my churu?" } },
  { n: 6, id: 'claw', ko: '매서운 냥펀치', en: 'Mighty Claw', dko: '3연타 마지막 공격 피해 +1 · 꾸꾸 사진 한 장', den: 'Combo finisher damage +1 · a photo', ph: { src: 'assets/kkukku3.jpg', ko: '모험을 마친 꾸꾸', en: 'After the adventure' } },
  { n: 8, id: 'ten', ko: '비밀의 열 번째 목숨', en: 'The Secret Tenth Life', dko: '목숨이 10개가 된다 · 비밀 사진', den: 'You have 10 lives · a secret photo', ph: { src: 'assets/kkukku4.jpg', ko: '비밀: 배부른 꾸꾸', en: 'Secret: full tummy' } },
  { n: 10, id: 'photo', ko: '황금 꾸꾸', en: 'Golden GGUGGGU', dko: '황금 의상', den: 'Golden outfit' },
];
// 옷값: 합 350방울 (전 챕터 방울 91개 + 도장 보너스). 1회차에 2~3벌, 3~4회차면 전부 산다. 그림 데이터(rig.js)는 건드리지 않고 여기서 값만 정한다
const PRICE = { sky: 20, ribbon: 35, turban: 50, pirate: 65, shades: 80, king: 100 }, price = (f) => PRICE[f.id] ?? f.price;
// 장마다 도장 3개. 처음 받을 때마다 방울 보너스
const STAMPS = [{ id: 'safe', ko: '무피해', en: 'No damage' }, { id: 'bells', ko: '방울 전부', en: 'All bells' }, { id: 'time', ko: '목표 시간', en: 'Par time' }], STAMP_BELLS = 10;
const GOLD_MAX = LEVELS.reduce((a, l) => a + [...l.map.join('')].filter((c) => c === 'G').length, 0);
for (const c in save.gold) if (!save.goldIds[c]) save.goldIds[c] = Array.from({ length: save.gold[c] }, (_, i) => i); // 예전 저장 이어받기
const golds = () => Object.values(save.goldIds).reduce((a, v) => a + v.length, 0), perk = (id) => golds() >= PERKS.find((p) => p.id === id).n;
const maxLives = () => (perk('ten') ? LIVES + 1 : LIVES);
const L = (ko, en) => (save.set.lang === 'ko' ? ko : en);

const view = new View($('#game'));
let mode = 'title', clean = true, stale = new Set(), w = null, ci = 0, lives = LIVES, used = 0, isRun = false, acc = 0, freeze = 0, slow = 0, last = 0, screen = null, backTo = 'title', device = window.matchMedia?.('(pointer:coarse)').matches ? 'touch' : 'key', rw = null, hintOn = null, chTime = 0, prev = { x: 0, y: 0, t: 0 };

// ───────── 입력 ─────────
const KEYS = { ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'jump', KeyZ: 'jump', KeyX: 'atk', KeyJ: 'atk', KeyC: 'parry', KeyK: 'parry', KeyV: 'dash', KeyL: 'dash', ShiftLeft: 'walk', ShiftRight: 'walk', KeyR: 'rewind' };
const down = new Set(), hold = {}, edge = {}, pad = {}, tch = {}; let padPrev = {};
const press = (b) => { edge[b] = true; };
const isDown = (b) => !!(hold[b] || pad[b] || tch[b]);
addEventListener('keydown', (e) => {
  if (e.target.matches && e.target.matches('input:not([type=range])')) return;
  initAudio();
  if (screen) { menuKey(e); return; }
  if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) pause(); return; }
  const b = KEYS[e.code]; if (!b || e.metaKey || e.ctrlKey) return; e.preventDefault(); if (e.repeat) { if (!hold[b]) { down.add(e.code); hold[b] = true; } return; } // 화면이 바뀌며 지운 키를 계속 누르고 있으면 다시 잡는다 (새로 누른 것으로는 치지 않음)
  setDevice('key'); down.add(e.code); hold[b] = true; press(b); // R(되감기)은 쓰러졌을 때만: play()와 죽음 화면이 처리한다
});
addEventListener('keyup', (e) => { const b = KEYS[e.code]; down.delete(e.code); stale.delete(e.code); if (b) hold[b] = [...down].some((c) => KEYS[c] === b); });
let padReset = () => {}; // 아래 터치 블록이 채운다
const clearInput = () => { down.clear(); for (const o of [hold, edge, tch]) for (const k in o) o[k] = false; padReset(); }; // 화면이 바뀌거나 앱이 가려지면 잡고 있던 스틱·버튼도 놓는다
addEventListener('blur', () => { clearInput(); stale.clear(); pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { padReset(); pause(); suspend(true); } else suspend(false); }); // 복귀 때 소리가 안 켜져도(iOS 거부) 다음 터치의 initAudio()가 다시 시도한다
addEventListener('pagehide', () => padReset()); addEventListener('pageshow', (e) => { if (e.persisted) suspend(false); }); // iOS 앱: 홈 화면으로 나가면 touchcancel 없이 손가락이 사라질 수 있다
addEventListener('pointerdown', (e) => { initAudio(); if (e.pointerType === 'touch') setDevice('touch'); }, true);
addEventListener('pointerup', initAudio, true); addEventListener('click', initAudio, true); // iOS는 손을 뗄 때 소리가 풀린다
addEventListener('contextmenu', (e) => e.preventDefault());
// 화면 확대 막기: iOS는 viewport의 확대 금지를 무시하므로 두 손가락·두 번 탭 제스처를 직접 막는다
for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
const onPad = (e) => e.target.closest?.('#touch') || e.target.id === 'game';
document.addEventListener('touchstart', (e) => { if (e.cancelable && (onPad(e) || e.touches.length > 1)) e.preventDefault(); }, { passive: false });
document.addEventListener('touchmove', (e) => { if (e.cancelable && (onPad(e) || e.touches.length > 1)) e.preventDefault(); }, { passive: false });
// 그래도 확대되었다면 원래 크기로 되돌린다
const vv = window.visualViewport, vpMeta = $('meta[name=viewport]'), VP = vpMeta.content; let vvT = 0;
const unzoom = () => { if (!vv || vv.scale < 1.02 || document.activeElement?.tagName === 'INPUT') return; vpMeta.content = VP + ',minimum-scale=1'; setTimeout(() => { vpMeta.content = VP; scrollTo(0, 0); }, 60); };
vv?.addEventListener('resize', () => { clearTimeout(vvT); vvT = setTimeout(unzoom, 250); }); addEventListener('focusout', () => setTimeout(unzoom, 300));
function setDevice(d) { if (device === d) return; device = d; hintOn = null; $('#touch').hidden = !(d === 'touch' && mode === 'play' && !screen); keysPanel(); }
{ // 터치: 왼쪽은 조이스틱(살짝 밀면 살금살금), 오른쪽은 버튼
  const st = $('#stick'), k = st.firstElementChild; let id = null;
  const center = () => { k.style.setProperty('--x', '50%'); k.style.setProperty('--y', '50%'); };
  padReset = () => { if (id !== null && st.hasPointerCapture?.(id)) st.releasePointerCapture(id); id = null; tch.l = tch.r = tch.u = tch.d = tch.walk = false; center(); for (const b of $$('.tb.on')) b.classList.remove('on'); };
  const mv = (e) => { const r = k.getBoundingClientRect(), R = r.width / 2; if (!(R > 0)) return; /* 컨트롤이 가려진 동안(일시정지·백그라운드)엔 크기가 0 → NaN%가 되면 그라디언트가 통째로 무효라 손잡이가 사라진다 */ const dx = (e.clientX - r.left - R) / R, dy = (e.clientY - r.top - R) / R, m = Math.hypot(dx, dy), c = Math.min(1, 1 / (m || 1)), x = dx * c, y = dy * c; k.style.setProperty('--x', 50 + x * 32 + '%'); k.style.setProperty('--y', 50 + y * 32 + '%'); const was = tch.d; tch.l = x < -0.18; tch.r = x > 0.18; tch.u = y < -0.55; tch.d = y > 0.6 && Math.abs(x) < 0.5; /* 터치 스틱만: 좌우로 크게 기울인 대각선(달리기)은 ↓가 아니다 → 발판에서 잘못 빠지지 않게 */ tch.walk = m < 0.62; /* 대각선이어도 끝까지 밀면 달리기, 중심 가까이 살짝 밀면 살금살금 */ if (tch.d && !was) press('d'); };
  const up = (e) => { if (e.pointerId !== id) return; id = null; tch.l = tch.r = tch.u = tch.d = tch.walk = false; center(); };
  st.addEventListener('pointerdown', (e) => { if (id !== null && st.hasPointerCapture(id)) return; /* 놓친 손가락(끝·취소 이벤트 없이 사라짐)에 묶여 스틱이 먹통이 되지 않게 새 손가락이 이어받는다 */ id = e.pointerId; st.setPointerCapture(id); mv(e); }); st.addEventListener('lostpointercapture', up); st.addEventListener('pointermove', (e) => { if (e.pointerId === id) mv(e); }); st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
  for (const b of $$('.tb')) { const n = b.dataset.b, off = () => { tch[n] = false; b.classList.remove('on'); }; b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('on'); if (n === 'pause') { off(); return pause(); } tch[n] = true; press(n); }); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); }
}
function pollPad() {
  const g = navigator.getGamepads && [...navigator.getGamepads()].find((q) => q && q.connected); if (!g) { for (const k in pad) pad[k] = false; return; }
  const b = (i) => !!(g.buttons[i] && g.buttons[i].pressed), ax = g.axes[0] || 0, ay = g.axes[1] || 0;
  const n = { l: b(14) || ax < -0.3, r: b(15) || ax > 0.3, u: b(12) || ay < -0.6, d: b(13) || ay > 0.6, jump: b(0), atk: b(2), parry: b(1) || b(4), dash: b(3) || b(5), walk: b(6) || (Math.abs(ax) > 0.3 && Math.abs(ax) < 0.65 && !b(14) && !b(15)), rewind: b(7), start: b(9) };
  for (const k in n) if (n[k] && !padPrev[k]) { initAudio(); setDevice('pad'); if (screen) { if (screen === 'dead' && (k === 'jump' || k === 'rewind') && !$('#dRw').hidden) deadRewind(k); else if (k === 'jump') document.activeElement?.click?.(); else if (k === 'parry' || k === 'start') goBack(); else if ('lrud'.includes(k)) moveFocus({ l: 'ArrowLeft', r: 'ArrowRight', u: 'ArrowUp', d: 'ArrowDown' }[k]); } else if (k === 'start') pause(); else press(k); }
  Object.assign(pad, n); padPrev = n;
}
function readInput() {
  const i = { l: isDown('l'), r: isDown('r'), u: isDown('u'), d: isDown('d'), jump: isDown('jump'), parry: isDown('parry'), walk: isDown('walk'), jumpP: edge.jump, upP: edge.u && device === 'key', atkP: edge.atk, parryP: edge.parry, dashP: edge.dash, dP: edge.d };
  if (device !== 'key') i.u = isDown('u'); for (const k in edge) edge[k] = false; return i;
}

// ───────── 화면 전환 ─────────
function show(id) {
  for (const s of $$('.scr')) s.hidden = s.id !== id; screen = id; $('#touch').hidden = !(device === 'touch' && mode === 'play' && !id); $('#hint').hidden = !!id || !hintOn; $('#hint').classList.toggle('tch', device === 'touch');
  if (id && id !== 'story') { const el = $(`#${id} .big:not([hidden]):not(:disabled)`) || $(`#${id} button:not([hidden]):not(:disabled)`); if (el && device !== 'touch') el.focus({ focusVisible: device !== 'mouse' }); } else document.activeElement?.blur?.();
  for (const c of down) stale.add(c); clearInput(); // 화면이 열리기 전부터 누르던 키(자동 반복 포함)는 메뉴에서 무시한다
}
function moveFocus(code) {
  const els = $$(`#${screen} button, #${screen} input`).filter((e) => !e.disabled && e.offsetParent), cur = document.activeElement; if (!els.length) return; if (!els.includes(cur)) return els[0].focus({ focusVisible: true });
  const c = cur.getBoundingClientRect(), [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[code]; let best = null, bs = 1e9;
  for (const e of els) { if (e === cur) continue; const r = e.getBoundingClientRect(), ex = r.left + r.width / 2 - c.left - c.width / 2, ey = r.top + r.height / 2 - c.top - c.height / 2, f = ex * dx + ey * dy, s = Math.abs(ex * dy) + Math.abs(ey * dx); if (f > 6 && f + s * 2 < bs) { bs = f + s * 2; best = e; } } if (best) { best.focus({ focusVisible: true }); sfx('ui'); }
}
function menuKey(e) {
  const cur = document.activeElement;
  if (e.code === 'Escape') { e.preventDefault(); return goBack(); }
  if (stale.has(e.code) || (screen === 'dead' && e.repeat)) { e.preventDefault(); return; }
  if (screen === 'story' && ['Space', 'Enter', 'ArrowRight', 'KeyZ', 'KeyX'].includes(e.code)) { e.preventDefault(); if (!e.repeat) nextStory(); return; }
  if (screen === 'credits' && ['Space', 'Enter', 'ArrowRight', 'KeyZ', 'KeyX'].includes(e.code)) { e.preventDefault(); if (cr) cr.fast = 0.6; return; }
  if (screen === 'dead' && ['KeyR', 'Space', 'KeyZ'].includes(e.code) && !$('#dRw').hidden) { e.preventDefault(); return deadRewind(KEYS[e.code], e.code); } // 죽음 화면: R이나 점프(Space·Z) = 바로 되감기. ↑는 메뉴 이동으로 남긴다
  if (e.code.startsWith('Arrow')) { if (cur && cur.type === 'range' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) return; e.preventDefault(); moveFocus(e.code); }
  else if (e.code === 'Space' || e.code === 'KeyZ') { e.preventDefault(); if (!e.repeat && cur && cur.tagName === 'BUTTON') cur.click(); }
}
function goBack() { if (!$('#photo').hidden) { $('#photo').hidden = true; return; } if (['chapters', 'wardrobe', 'ranking', 'howto', 'snacks', 'settings'].includes(screen)) { sfx('ui'); show(backTo); if (backTo === 'title') refreshTitle(); } else if (screen === 'pause') resume(); else if (screen === 'story') skipStory(); else if (screen === 'credits') ending(); }
function pause() { if (mode === 'play' && !screen && w && !w.s.win && !w.s.owlWin) { /* 마지막 패링 뒤 연출 중에는 일시정지하지 않는다 */ mode = 'pause'; duck(true); $('#pCp').disabled = !save.set.easy && lives <= 1; show('pause'); } }
function resume() { mode = 'play'; duck(false); show(null); last = performance.now(); }

// ───────── 글자 ─────────
let lanUrl = ''; function lanText() { const f = $('#lan'); f.textContent = ''; if (!lanUrl) return; const b = document.createElement('b'); b.textContent = lanUrl; f.append(L('폰이나 태블릿으로도 즐기세요: ', 'Play on your phone too: '), b); }
function applyLang() {
  document.documentElement.lang = save.set.lang; document.title = L('꾸꾸의 모험', "GGUGGGU's Adventure");
  for (const e of $$('[data-ko]')) e.textContent = (e.dataset[save.set.lang] || '').replace('|', '\n'); keysPanel(); refreshTitle(); refreshSettings(); lanText(); hintOn = null;
}
const LABEL = { key: { move: '← →', jump: 'Space', up: '↑', down: '↓', atk: 'X', parry: 'C', dash: 'V', walk: 'Shift', rewind: 'R' }, pad: { move: 'L스틱', jump: 'A', up: '↑', down: '↓', atk: 'X', parry: 'B', dash: 'Y', walk: 'LT', rewind: 'RT' } };
const label = (k) => (device === 'touch' ? { move: L('스틱', 'Stick'), jump: L('점프', 'Jump'), up: L('스틱 ↑', 'Stick ↑'), down: L('스틱 ↓', 'Stick ↓'), atk: L('냥펀치', 'Claw'), parry: L('막기', 'Guard'), dash: L('대시', 'Dash'), walk: L('스틱 살짝', 'Nudge stick'), rewind: L('점프', 'Jump') }[k] : LABEL[device][k]);
function setHint(txt) { const h = $('#hint'); h.hidden = !txt; h.textContent = ''; if (!txt) return; for (const s of txt.split(/(\{\w+\})/)) { const m = s.match(/^\{(\w+)\}$/); if (m) { const k = document.createElement('kbd'); k.textContent = label(m[1]); h.append(k); } else h.append(s); } h.style.animation = 'none'; void h.offsetWidth; h.style.animation = ''; }
function keysPanel() {
  const box = $('#keys'); box.textContent = ''; const alt = { key: { move: '← → / A D', jump: 'Space / Z', atk: 'X / J', parry: 'C / K', dash: 'V / L', down: '↓ / S', walk: 'Shift', rewind: 'R / Space' }, pad: { rewind: 'RT / A' } }[device] || {};
  for (const [k, ko, en] of [['move', '이동', 'Move'], ['jump', '점프 (길게 = 높이)', 'Jump (hold = higher)'], ['atk', '냥펀치 3연타', 'Claw combo'], ['parry', '막기 · 직전에 누르면 패링', 'Guard · just in time = parry'], ['dash', '대시 (잠깐 무적) · 공중에서도 한 번', 'Dash (invulnerable) · once in air'], ['leap', '쭈욱 멀리 도약', 'Super long leap'], ['down', '난간 매달리기 · 발판 내려가기', 'Hang from edge · drop down'], ['walk', '살금살금 (가시 위 안전)', 'Tiptoe (safe on spikes)'], ['rewind', '쓰러지면 시간 되감기 (목숨 −1)', 'When downed: rewind time (−1 life)']]) { const a = document.createElement('kbd'), b = document.createElement('span'); a.textContent = k === 'leap' ? `${label('dash')} + ${label('jump')}` : alt[k] || label(k); b.textContent = L(ko, en); box.append(a, b); }
}

// ───────── 타이틀과 메뉴 ─────────
const bAct2 = (() => { const b = document.createElement('button'); b.id = 'bAct2'; b.className = 'big'; b.hidden = true; b.dataset.ko = '2막 시작 · 6장'; b.dataset.en = 'Start Act 2 · Ch.6'; $('#bCont').after(b); return b; })(); // 진행 중인 모험이 없는 1막 완료자용
// 진행 중인 모험이 없는 사람의 2막 버튼: 2막에서 아직 안 깬 첫 장(열린 장 안에서)부터, 다 깼으면 6장부터
// 2막(6~마지막 장)을 다 깼으면 0 → 버튼을 숨긴다 (다시 하기는 장 선택·새로운 모험)
function act2From() { for (let n = ACT2 + 1; n <= Math.min(LAST, save.open); n++) if (!save.best[n]) return n; for (let n = ACT2 + 1; n <= LAST; n++) if (!save.best[n]) return ACT2 + 1; return 0; }
function refreshTitle() { const b = $('#bCont'), r = save.run; b.hidden = !r; if (r) b.textContent = L(`이어하기 · ${r.ch}장`, `Continue · Ch.${r.ch}`); bAct2.hidden = !!r || save.open < ACT2 + 1 || LAST <= ACT2 || !act2From();
  { const n = act2From(), first = n === ACT2 + 1; bAct2.dataset.ko = first ? `2막 시작 · ${n}장` : `2막 이어서 · ${n}장`; bAct2.dataset.en = first ? `Start Act 2 · Ch.${n}` : `Continue Act 2 · Ch.${n}`; bAct2.textContent = L(bAct2.dataset.ko, bAct2.dataset.en); } $('#bNew').classList.toggle('big', !r && bAct2.hidden); }
function toTitle() { mode = 'title'; w = null; setIntense(0); duck(false); $('#hud').hidden = true; setHint(null); $('#card').hidden = true; refreshTitle(); show('title'); music('title'); view.parts = []; }
function openPanel(id) { if (['title', 'pause'].includes(screen)) backTo = screen; ({ chapters: chapterPanel, wardrobe: wardrobePanel, ranking: () => rankPanel(1), howto: keysPanel, snacks: snackPanel, settings: refreshSettings })[id](); show(id); sfx('page'); }
const thumbs = {};
function thumb(th) { if (thumbs[th]) return thumbs[th]; const t = THEMES[th], c = paintSky(t, 260, 150), x = c.getContext('2d'); for (const l of paintLayers(th, t, 0.3)) x.drawImage(l.c, -40, 150 - 30 - LAYER.base * 0.3, LAYER.w * 0.3, LAYER.h * 0.3); return (thumbs[th] = c.toDataURL('image/jpeg', 0.8)); }
function chapterPanel() {
  const box = $('#chList'); box.textContent = '';
  LEVELS.forEach((l, i) => { const n = i + 1, b = document.createElement('button'), open = n <= save.open, im = document.createElement('i'), sp = document.createElement('span'), sm = document.createElement('small'), best = save.best[n]; b.className = 'ch'; b.disabled = !open; im.style.backgroundImage = `url(${thumb(l.theme)})`; sp.textContent = open ? `${n}. ${L(l.ko, l.en)}` : `${n}. ???`; const em = document.createElement('em'); em.textContent = best ? `${best.rank} ` : ''; sm.append(em, best ? fmtTimeMs(best.time) : open ? L('기록 없음', 'No record') : L('잠김', 'Locked')); const tot = [...l.map.join('')].filter((c) => c === 'G').length; if (open && tot) { const s2 = document.createElement('small'); s2.textContent = L(`황금 츄르 ${(save.goldIds[n] || []).length}/${tot}`, `Golden churu ${(save.goldIds[n] || []).length}/${tot}`); sp.append(sm, s2); } else sp.append(sm); if (open) { const s3 = document.createElement('small'), k = (save.stamps[n] || []).length; s3.textContent = L(`도장 ${k}/3`, `Stamps ${k}/3`); sp.append(s3); } b.append(im, sp); b.onclick = () => { sfx('ok'); isRun = false; enterChapter(i); }; box.append(b); });
}
function fitPreview(x, f) {
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, x.canvas.width, x.canvas.height); const pose = { pose: 'sit', g: 1 };
  if (HD.catTitle) { const cs = new CatSprite('kkukku_title'); cs.fit = f; cs.update(pose, 0.016); x.imageSmoothingEnabled = true; if (cs.draw(x, pose, 135, 177, 1, 1, 1.18)) return; }
  x.translate(128, 172); x.scale(2.45, 2.45); const r = new CatRig(); r.t = 2; r.blink = 9; r.update({ st: 'n', g: 1, vx: 0, vy: 0, pose: 'sit' }, 0.016); r.draw(x, { outfit: f });
}
function wardrobePanel() {
  $('#wallet').textContent = L(`모은 방울 ${save.bells}개`, `${save.bells} bells`); const box = $('#fits'); box.textContent = '';
  const draws = []; // 미리보기: 손그림 정면 앉기(옷 입힘), 없으면 코드 그림. 옷 마스크를 다 받으면 한 번 더 그린다
  for (const f of OUTFITS) { if (f.secret && !save.owned.includes(f.id)) continue; const b = document.createElement('button'), c = document.createElement('canvas'), own = save.owned.includes(f.id), on = save.outfit === f.id, sm = document.createElement('small'); b.className = 'fit' + (on ? ' on' : ''); b.dataset.id = f.id; c.width = 270; c.height = 180; const x = c.getContext('2d'); draws.push(() => fitPreview(x, f)); sm.textContent = on ? L('입는 중', 'Wearing') : own ? L('입기', 'Wear') : L(`방울 ${price(f)}개`, `${price(f)} bells`); b.append(c, L(f.ko, f.en), document.createElement('br'), sm);
    b.onclick = () => { if (!own) { if (save.bells < price(f)) { sfx('no'); sm.textContent = L(`${price(f) - save.bells}개 부족`, `${price(f) - save.bells} short`); return; } save.bells -= price(f); save.owned.push(f.id); sfx('gold'); } else sfx('ok'); save.outfit = f.id; view.outfit = f; store(); wardrobePanel(); $(`#fits [data-id=${f.id}]`).focus(); }; box.append(b); }
  draws.forEach((d) => d()); if (HD.catTitle) dressReady(OUTFITS, 'kkukku_title').then(() => { if (!$('#wardrobe').hidden) draws.forEach((d) => d()); });
}
async function rankPanel(n) {
  const t = $('#rkTabs'), l = $('#rkList'); t.textContent = ''; LEVELS.forEach((q, i) => { const b = document.createElement('button'); b.textContent = L(`${i + 1}장`, `Ch.${i + 1}`); b.className = i + 1 === n ? 'on' : ''; b.onclick = () => { sfx('ui'); rankPanel(i + 1); }; t.append(b); }); l.textContent = '';
  let rows = null; try { rows = (await getScores())[n] || []; } catch { /* 서버 없음 */ }
  if (!t.children[n - 1]?.classList.contains('on')) return; l.textContent = ''; const add = (...c) => { const li = document.createElement('li'); c.forEach((v, i) => { const e = document.createElement(i === 0 || i === 3 ? 'b' : 'span'); e.textContent = v; li.append(e); }); l.append(li); };
  if (!rows) add('', L('서버에 연결할 수 없어요', 'Cannot reach the server'), '', ''); else if (!rows.length) add('', L('아직 기록이 없어요. 첫 주인공이 되어 보세요!', 'No records yet. Be the first!'), '', ''); else rows.slice(0, 8).forEach((r, i) => add(i + 1, r.name, fmtTimeMs(r.time), r.rank));
}
function refreshSettings() { $('#sMusic').value = save.set.music; $('#sSfx').value = save.set.sfx; const o = (b) => (b ? L('켜짐', 'On') : L('꺼짐', 'Off')); $('#sEasy').textContent = o(save.set.easy); $('#sShake').textContent = o(save.set.shake); $('#sLang').textContent = L('한국어', 'English'); view.shakeOn = save.set.shake; if (w) w.opt.easy = save.set.easy; }
$('#sMusic').oninput = (e) => { save.set.music = +e.target.value; setVolume({ music: save.set.music }); store(); }; $('#sSfx').oninput = (e) => { save.set.sfx = +e.target.value; setVolume({ sfx: save.set.sfx }); store(); }; $('#sSfx').onchange = () => sfx('meow');
for (const [id, k] of [['#sEasy', 'easy'], ['#sShake', 'shake']]) $(id).onclick = () => { save.set[k] = !save.set[k]; store(); refreshSettings(); sfx('ui'); if (w) hud(true); };
$('#sLang').onclick = () => { save.set.lang = save.set.lang === 'ko' ? 'en' : 'ko'; store(); applyLang(); sfx('ui'); };
for (const b of $$('[data-go]')) b.onclick = () => openPanel(b.dataset.go); for (const b of $$('.back')) b.onclick = goBack;
$('#bNew').onclick = () => { sfx('ok'); const go = () => { isRun = true; save.run = { ch: 1, time: 0, limit: LIMIT, from: 1 }; save.parts = []; store(); story(INTRO, () => startChapter(0)); }; if (save.run && !$('#bNew').dataset.sure) { $('#bNew').dataset.sure = 1; $('#bNew').textContent = L('처음부터 시작할까요? 한 번 더 누르기', 'Start over? Press again'); setTimeout(() => { delete $('#bNew').dataset.sure; $('#bNew').textContent = L('새로운 모험', 'New Adventure'); }, 3000); return; } go(); };
$('#bCont').onclick = () => { sfx('ok'); isRun = true; const c = save.run.cp, cp = c && c.ch === save.run.ch && c.v === MAPV[c.ch - 1] ? c : null; if (!cp && save.run.ch === ACT2 + 1 && !save.run.act2) return story([...EMPTY, ...OWL], () => enterChapter(ACT2)); enterChapter(save.run.ch - 1, cp); };
bAct2.onclick = () => { sfx('ok'); isRun = true; const n = act2From() || ACT2 + 1; save.run = { ch: n, time: 0, limit: LIMIT2, act2: 1, from: n }; if (n === ACT2 + 1) save.parts = []; store(); if (n === ACT2 + 1) story([...EMPTY, ...OWL], () => enterChapter(ACT2)); else enterChapter(n - 1); }; // 집사의 빛 40분은 여기서 한 번 (2막 안에서 장마다 다시 채우지 않음)
$('#pGo').onclick = resume; $('#pOut').onclick = toTitle; $('#pCp').onclick = () => { resume(); spend(); respawn(); };

// ───────── 이야기 ─────────
const INTRO = [['bed', '햇살 좋은 오후, 꾸꾸와 집사는\n폭신한 꽃무늬 이불 위에서 스르르 낮잠에 들었다.', 'On a sunny afternoon, GGUGGGU and the butler\ndrifted into a nap on their fluffy flower blanket.'], ['grab', '그런데 꿈나라에서 쥐마왕 찍자르가 집사를 낚아챘다!\n“찍찍찍! 이 집사는 오늘부터 내 치즈 시종이다!”', 'But in dreamland, the Rat King snatched the butler!\n"Squeak squeak! This butler shall serve MY cheese!"'], ['leap', '알람이 울리면 꿈이 끝나 버린다. 남은 시간은 삼십 분.\n하지만 꿈속에서도 고양이 목숨은 아홉 개!', 'The dream ends when the alarm rings, in thirty minutes.\nBut a cat has nine lives, even in dreams!']];
const MIRROR = [['mirror', '거울 연못 끝에서 그림자가 멈춰 섰다.\n그림자는 적이 아니었다. 겁이 나서 꾸꾸가 두고 온 용기였다.', 'At the edge of the mirror pond, the shadow stopped.\nIt was never an enemy. It was the courage GGUGGGU had left behind.'], ['mirror', '둘이 하나가 되자 발끝에 몽실몽실 구름이 피어났다.\n새 능력: 구름 도약 (공중에서 한 번 더 점프)', 'As they became one, little clouds puffed up under their paws.\nNew power: Cloud Leap (jump again in mid-air)']];
// v2 컷신 대사: docs/STORY.md 2절 그대로 (TBC 는 v2 1차 확정 문구). 그림이 없으면 view.scene 이 단색 테마 배경을 그린다
const CLUE = [["clue", "시계가 멈춰 있다. 그 아래 깃털 하나.\n킁킁. 쥐 냄새가 아니다.", "The clock had stopped. Beneath it lay a feather.\nSniff, sniff. That is no rat."]];
const THRONE = [["throne", "“찍! 돌아가, 고양이!\n집사는 아무한테도 못 줘. 아무한테도!”", "\"Squeak! Go home, cat!\nNobody gets the butler. NOBODY!\""]];
const EMPTY = [["empty", "“바보야, 난 훔친 게 아니라 숨긴 거야!\n그 녀석이 벌써 데려갔잖아…”", "\"Silly cat, I was HIDING the butler!\nAnd now he's taken them...\""]];
const OWL = [["owl", "“이제 알람은 울리지 않는다.\n이 빛이 꺼지면 집사는 영영 깨지 못하리.” 째깍, 시계가 멈췄다.", "\"No alarm shall ever ring again.\nWhen this light fades, the butler sleeps forever.\" Tick. The clock stopped."]];
const UNDER = [["under", "“여긴 네가 잃어버린 것들의 숲이야. 나도 그중 하나고.\n빛이 꺼지기 전에 알람을 다시 울리자. 나 태워 줄 거지?”", "\"These woods are full of things you lost. Like me.\nLet's ring that alarm before the light goes out. Give me a ride?\""]];
// 장 끝 알람 조각 문구 (docs/STORY.md 2차 확정 문구). 6장 → 태엽 → 7장 → 망치 → note → 8장 → 종 → tower → 카드 → 타이틀
const SPRING = [['spring', '먼지 속에서 알람의 태엽을 찾았다! (알람 조각 1/4)\n“찍! 이제 셋 남았어. 다음은 맛있는 냄새가 나는 쪽이야!”', 'You found the alarm\'s spring in the dust! (Alarm piece 1/4)\n"Squeak! Three to go. Follow that yummy smell!"']];
const HAMMER = [['hammer', '냉장고 위에서 알람의 망치를 찾았다! (알람 조각 2/4)\n“찍! 이제 둘 남았어. 창밖 빨랫줄을 타면 시계탑이 보일 거야!”', 'You found the alarm\'s hammer on top of the fridge! (Alarm piece 2/4)\n"Squeak! Two to go. The clothesline outside leads to the clocktower!"']];
const NOTE = [['note', '쪽지마다 꾸꾸가 그려져 있다. ‘다섯 시, 잊지 말기!’\n“다섯 시에 뭐가 있는데?”', 'Every note had a drawing of GGUGGGU. "5 o\'clock, don\'t forget!"\n"What happens at five?"']];
const BELLP = [['bell', '빨랫줄 끝에 걸린 알람의 종을 찾았다! (알람 조각 3/4)\n“찍… 방금 누가 우릴 본 것 같지 않아?”', 'You found the alarm\'s bell at the end of the clothesline! (Alarm piece 3/4)\n"Squeak... Did you feel someone watching us?"']];
const TOWER = [['tower', '집사의 빛이 점점 작아진다.\n꾸꾸는 이제 무섭지 않았다. 조금밖에.', 'The butler\'s light was growing faint.\nGGUGGGU wasn\'t scared anymore. Well, only a little.']];
// v2 3차 (docs/STORY.md 확정 문구): 8장 → 종 → tower → 9장 → 바늘 → memory → 10장 → (보스방 duel) → 보스 승리 → ring → dawn → morning → 크레딧 → 엔딩 화면
const HANDP = [['hand', '시계탑 꼭대기에서 알람의 바늘을 찾았다! (알람 조각 4/4)\n“찍! 다 모았어! …그런데 꾸꾸, 저 벽의 그림 좀 봐.”', 'You found the alarm\'s hand at the top of the clocktower! (Alarm piece 4/4)\n"Squeak! That\'s all of them! ...But GGUGGGU, look at that wall."']];
const MEMORY = [['memory', '알람의 이름은 ‘꾸꾸 저녁밥’.\n매일 꾸꾸를 위해 울었고, 매일 꾸꾸에게 맞았다.', 'The alarm was named "GGUGGGU\'s dinner."\nEvery day it rang for GGUGGGU. Every day it got smacked.']];
const DUEL = [['duel', '“한 번이라도 고맙다고 한 적 있느냐?”\n꾸꾸는 귀를 접었다가, 앞으로 나섰다.', '"Did you ever once say thank you?"\nGGUGGGU\'s ears drooped. Then, one brave step forward.']];
const RING = [['ring', '따르르릉! 꾸꾸는 이번엔 때리지 않았다.\n이마를 콩. “울려 줘서 고마워.”', 'Riiing! This time, GGUGGGU didn\'t smack it.\nA gentle headbutt. "Thank you for ringing."']];
const DAWN = [['dawn', '“꾸꾸야, 네가 나를 구하러 와 준 거야?”', '"GGUGGGU... you came all this way for me?"']];
const MORNING = [['morning', '오후 다섯 시, 저녁밥 시간.\n꾸꾸는 세상에서 가장 큰 골골송을 불렀다.', 'Five o\'clock. Dinner time.\nGGUGGGU purred the world\'s loudest purr.']];
const FINALE = [...RING, ...DAWN, ...MORNING];
const SCENE_SFX = { grab: 'boss', throne: 'boss', duel: 'boss', spring: 'gold', hammer: 'gold', bell: 'gold', hand: 'gold', ring: 'alarm' };
let st = null;
// keep: 월드를 지우지 않고 잠깐 멈춘 채 컷신을 틀었다가 그대로 이어 간다 (보스방 입장 등)
function story(list, done, keep) { mode = 'story'; if (!keep) w = null; $('#hud').hidden = true; setHint(null); st = { list, i: 0, t: 0, done }; if (!keep) view.parts = []; show('story'); storyText(); if (list === INTRO) music('title'); if (list === UNDER) music(song(LEVELS[ACT2])); }
function resumeStory() { if (w) view.setTheme(w.level.theme); mode = 'play'; $('#hud').hidden = false; show(null); hintOn = null; last = performance.now(); hud(true); }
function storyText() { if (st.list[st.i][0] === 'ring') music('credits'); const p = $('#stText'); p.textContent = L(st.list[st.i][1], st.list[st.i][2]); p.style.animation = 'none'; void p.offsetWidth; p.style.animation = 'up .6s'; sfx(SCENE_SFX[st.list[st.i][0]] || 'page'); if (st.list[st.i][0] === 'bed') purr(2); }
function nextStory() { if (!st || st.t < 0.35) return; if (++st.i >= st.list.length) return skipStory(); if (st.list[st.i][0] !== st.list[st.i - 1][0]) { st.t = 0; view.parts = []; } storyText(); }
function skipStory() { if (!st) return; const d = st.done; st = null; d(); }
$('#story').onclick = (e) => { if (e.target.id !== 'stSkip') nextStory(); }; $('#photo').onclick = () => { $('#photo').hidden = true; sfx('ui'); };
$('#stSkip').onclick = (e) => { e.stopPropagation(); skipStory(); };

// ───────── 게임 진행 ─────────
const song = (l) => l.music || l.theme; // 전용 곡이 없는 장은 level.music 으로 대신
// 장 들어가기: 2막 첫 장은 처음 들어갈 때(방석 이어하기가 아니면) 컷신 under 를 먼저
function enterChapter(i, cp) { if (i === ACT2 && !cp) return story(UNDER, () => startChapter(i)); startChapter(i, cp); }
let thrSeen = false; // 같은 도전(장 시작부터 다시 시작 전까지) 안에서는 왕좌 컷신을 한 번만
function startChapter(i, cp) {
  ci = i; thrSeen = false;
  if (isRun && save.run && i === ACT2 && !save.run.act2) { save.run.act2 = 1; save.run.limit = save.run.time + LIMIT2; store(); } // 2막 첫 진입 때만 집사의 빛 40분 (이어하기·재도전은 다시 채우지 않음)
  w = new World(LEVELS[i], { easy: save.set.easy, maxHp: 3 + save.hearts.filter((h) => h !== i + 1).length + (perk('paw') ? 1 : 0), gold: save.goldIds[i + 1] || [], quick: perk('zoom'), claw: perk('claw') ? 1 : 0 }); w.banked = 0; lives = maxLives(); used = 0; chTime = 0; clean = true;
  if (cp) { w.cpSnap = cp.snap; w.load(cp.snap); w.banked = cp.banked || 0; lives = cp.lives; used = cp.used; chTime = cp.time; clean = !!cp.clean; } else if (isRun && save.run) { save.run.ch = i + 1; save.run.cp = null; store(); } acc = freeze = slow = 0; rw = null; hintOn = null; setHint(null); view.setWorld(w); view.outfit = OUTFITS.find((o) => o.id === save.outfit) || OUTFITS[0]; mode = 'play'; $('#hud').hidden = false; show(null); duck(false); setIntense(0); music(curSong()); prev = { x: w.s.p.x, y: w.s.p.y, t: 0 };
  const c = $('#card'); c.querySelector('small').textContent = L(`제 ${i + 1} 장`, `Chapter ${i + 1}`); c.querySelector('h2').textContent = L(LEVELS[i].ko, LEVELS[i].en); c.hidden = true; void c.offsetWidth; c.hidden = false; clearTimeout(c.tm); c.tm = setTimeout(() => (c.hidden = true), 2700); hud(true); last = performance.now();
}
const MAPV = LEVELS.map((l) => { let h = 7; for (const r of l.map) for (let i = 0; i < r.length; i++) h = (Math.imul(h, 31) + r.charCodeAt(i)) | 0; return h; }); // 지도가 바뀌면 옛 중간 저장은 버린다
function bank() { // 방울은 줍는 즉시 저금된다. 되감기·부활·포기해도 사라지지 않는다
  const d = w.s.bells - w.banked; if (d > 0) { save.bells += d; w.banked = w.s.bells; store(); }
}
function saveRunCp() { if (isRun && save.run) { save.run.cp = { ch: ci + 1, v: MAPV[ci], snap: w.cpSnap, banked: w.banked, lives, used, time: chTime, clean }; store(); } }
function spend() { used++; if (!save.set.easy) lives = Math.max(0, lives - 1); }
function respawn() { w.load(w.cpSnap); w.hist = []; w.histOk = []; w.shadow = null; w.s.p.inv = 1.5; clearCp(); mode = 'play'; view.rig.snap = true; view.cam.x = w.s.p.x; view.cam.y = w.s.p.y - 80; prev = { x: w.s.p.x, y: w.s.p.y, t: w.s.t }; setIntense(0); saveRunCp(); show(null); music(curSong()); hud(true); }
// 지금 틀 곡: 보스전(찍자르 boss, 뜬눈백작 단계별 count1~3), 10장은 켠 새벽종 수(obs0~4), 그 밖엔 장 곡
function curSong() { if (!w) return null; const b = w.s.bossOn && w.s.ents.find((e) => isBoss(e) && !e.gone); if (b) return b.k === 'owl' ? (b.st === 'bell' || b.st === 'clock' ? null : 'count' + Math.min(3, owlPhase(b))) : 'boss'; return w.level.id === 10 ? 'obs' + Math.min(4, w.s.dawn || 0) : song(w.level); }
// 방석 부활도 같은 검사: 저장 당시 가까이 있던 적은 제자리로 돌려보내고 날아오던 공격은 지운다 (무적 1.5초 동안 깜빡임)
function clearCp() {
  const p = w.s.p; w.s.pr = [];
  for (const e of w.s.ents) if (isEnemy(e) && !e.gone && e.st !== 'dead' && !isBoss(e) && Math.abs(e.x - p.x) < 260 && Math.abs(e.y - p.y) < 220) {
    if (Math.abs(e.hx - p.x) >= 260) { e.x = e.hx; e.y = e.k === 'bat' || e.k === 'crow' ? e.hy : e.hy + 20; } e.vx = 0; e.st = 'patrol'; e.t = 0; e.cd = Math.max(e.cd || 0, 1.5);
  }
}
function onDead() {
  mode = 'dead'; const ez = save.set.easy, left = ez ? 9 : lives - 1, can = left > 0, d = $('#dead');
  d.querySelector('h2').textContent = can ? { fall: L('앗, 발을 헛디뎠다!', 'Whoops, missed a step!'), spike: L('따끔!', 'Ouch!'), chomp: L('덥석!', 'Chomp!'), hit: L('냐옹…', 'Meow…') }[w.s.p.dk] : L('아홉 목숨을 다 썼다', 'All nine lives spent');
  d.querySelector('p').textContent = can ? (ez ? L('이야기 모드: 목숨이 줄지 않아요', 'Story mode: lives are infinite') : L(`고양이는 포기하지 않는다. 남은 목숨 ${left}개`, `Cats never give up. ${left} lives left`)) : L(`괜찮아, 꿈이니까! 마지막 방석에서 목숨을 모두 채우고 다시 시작해요. 모은 방울은 그대로예요.`, "It's okay, it's only a dream! Start again from your last cushion with full lives. Your bells are safe.");
  const a = $('#dRw'), b = $('#dCp'); a.hidden = !can || w.hist.length < 10; a.textContent = L('시간 되감기', 'Rewind time') + ({ key: ' (R · Space)', pad: ' (RT · A)' }[device] || ''); b.textContent = can ? L('방석에서 다시', 'Back to cushion') : L(`방석에서 다시 (목숨 ${maxLives()}개)`, `Back to cushion (${maxLives()} lives)`); b.classList.toggle('big', a.hidden); b.onclick = () => { if (can) { spend(); respawn(); } else { lives = maxLives(); respawn(); saveRunCp(); } }; const c = $('#dTop'); c.hidden = can; c.textContent = L('이 장 처음부터', 'Restart chapter'); c.onclick = () => startChapter(ci); show('dead');
}
// b: 되감기를 시작한 버튼('rewind' 또는 'jump'). 누르고 있는 동안 계속 되감는다
function deadRewind(b = 'rewind', code) { if (mode !== 'dead' || $('#dRw').hidden) return; const keep = { rewind: tch.rewind }; mode = 'play'; show(null); stale.delete(code); if (code) { down.add(code); hold[b] = true; } tch.rewind = keep.rewind; startRewind(true, b); } // mode 를 먼저 바꿔야 show(null) 이 터치 컨트롤을 다시 보인다
$('#dRw').onclick = () => deadRewind();
{ // 버튼은 누르자마자 숨겨지므로 손을 떼는 이벤트는 창 전체에서 받는다 (같은 손가락·마우스만). 마우스도 누르는 순간 시작해 누르는 동안 계속 되감는다
  const b = $('#dRw'); let id = null; const off = (e) => { if (id === null || (e && e.pointerId !== id)) return; id = null; tch.rewind = false; };
  b.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); id = e.pointerId; tch.rewind = true; deadRewind(); });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, off, true); b.addEventListener('lostpointercapture', off); addEventListener('blur', () => off());
}
const canRewind = () => w.hist.length >= 10 && (save.set.easy || lives > 1);
// 시간 되감기는 쓰러졌을 때만 쓴다 (살아 있을 때 R·RT는 무반응). 쓰러지는 중에도(메뉴를 기다리지 않고) R이나 점프로 바로 되감는다. 쓰러진 직후 0.2초는 죽기 직전에 누르던 키로 잘못 되감지 않게 기다린다
function startRewind(dead, b = 'rewind') { if (mode !== 'play' || rw || !w || w.s.win || (screen && !dead)) return; const pd = w.s.p.dead; if (!pd || (!dead && pd < 0.2)) return; if (!canRewind()) { if (b === 'rewind') sfx('no'); return; } rw = { n: 0, snd: 0, b }; spend(); saveRunCp(); sfx('rewind'); duck(true); hud(true); }
// 손을 떼도 지금 자리가 위험하면(공중·낭떠러지·함정·적 공격 범위) 가장 가까운 안전한 기록까지 빠르게 더 되감는다
function stepRewind(dt) {
  rw.n += dt * 60 * (rw.to > 0 ? 3 : 1); rw.snd -= dt; if (rw.snd <= 0) { sfx('rewind'); rw.snd = 0.45; } let k = Math.floor(rw.n); rw.n -= k; rw.total = (rw.total || 0) + k; if (rw.to > 0) k = Math.min(k, rw.to);
  let s = null; while (k-- > 0 && w.hist.length > 1) { s = w.hist.pop(); rw.ok = w.histOk.pop() ?? 0; if (rw.to > 0) rw.to--; } if (s) w.load(s);
  prev = { x: w.s.p.x, y: w.s.p.y, t: w.s.t };
  if (rw.to == null && ((rw.total > 55 && !isDown('rewind') && !isDown(rw.b)) || w.hist.length <= 1)) rw.to = safeBack();
  if (rw.to === 0 || (rw.to > 0 && w.hist.length <= 1)) {
    const lv = rw.ok || 0; rw = null; slow = 0.5; duck(false); clearEdges();
    if (!lv) { w.load(w.cpSnap); w.hist = []; w.histOk = []; w.shadow = null; clearCp(); view.rig.snap = true; view.cam.x = w.s.p.x; view.cam.y = w.s.p.y - 80; prev = { x: w.s.p.x, y: w.s.p.y, t: w.s.t }; setIntense(0); music(curSong()); hud(true); toast(L('안전한 자리가 없어 방석으로 돌아왔어요', 'No safe spot nearby, so back to the cushion')); }
    w.s.p.inv = Math.max(w.s.p.inv, lv === 2 ? 1.5 : 2.2); /* 부활 직후 무적 (깜빡임) */ if (lv) music(curSong()); // 되감은 자리의 곡 (보스 단계·새벽종 수)
  }
}
function safeBack() { // 더 되감을 칸 수. 완전히 안전한 곳 → 지형만 안전한 곳 순으로 찾는다
  const ok = w.histOk, cur = rw.ok || 0;
  for (const need of [2, 1]) { if (cur >= need) return 0; for (let i = ok.length - 1; i >= 1; i--) if (ok[i] >= need) return ok.length - i; }
  return 0;
}
const clearEdges = () => { for (const k in edge) edge[k] = false; };
// 장 클리어 기록: 기록·도장·방울·열린 장·모험 진행. 10장은 보스를 이긴 순간(컷신 전에) 부른다 → 컷신 중 앱을 꺼도 남는다 (A2)
let won = null;
function recordWin() {
  if (won && won.w === w) return won; const l = LEVELS[ci], n = ci + 1, s = w.s, par = l.par, bad = used, rank = chTime <= par && bad <= 1 ? 'S' : chTime <= par * 1.8 && bad <= 4 ? 'A' : chTime <= par * 3 ? 'B' : 'C'; bank();
  const got = STAMPS.filter((q) => ({ safe: clean, bells: s.bells >= w.total.bell, time: chTime <= par })[q.id]), had = save.stamps[n] || [], fresh = got.filter((q) => !had.includes(q.id)), bonus = fresh.length * STAMP_BELLS; save.stamps[n] = [...had, ...fresh.map((q) => q.id)]; save.bells += bonus; const nb = !save.best[n] || chTime < save.best[n].time; if (nb) save.best[n] = { time: chTime, rank }; save.open = Math.max(save.open, Math.min(LAST, n + 1)); runEnd = null; const from = save.run?.from; if (isRun && save.run) { save.run.cp = null; if (n < LAST) save.run.ch = n + 1; else { runEnd = save.run.time; save.run = null; } }
  if (n === LAST && LEVELS[ci].id === 10) { save.dawn = true; save.open = LAST; } store(); // 진짜 엔딩: save.dawn (save.done 은 v1 완료 표시라 쓰지 않는다)
  return (won = { w, n, rank, fresh, bonus, nb, par, bad, time: chTime, run: isRun ? runEnd : null, from });
}
function onWin() {
  mode = 'clear'; setIntense(0); const { n, rank, fresh, bonus, nb, par, bad } = recordWin(), l = LEVELS[ci], s = w.s;
  if (LEVELS[ci].id === 10) { mode = 'story'; $('#hud').hidden = true; return story(FINALE, credits); } // 10장: 클리어 화면 없이 ring → dawn → morning → 크레딧 → 엔딩 화면 (A3)
  const c = $('#clear'); c.querySelector('small').textContent = L(`제 ${n} 장 · ${l.ko}`, `Chapter ${n} · ${l.en}`); c.querySelector('h2').textContent = nb ? L('새 기록!', 'New record!') : L('통과!', 'Clear!'); const r = $('#rank'); r.textContent = rank; r.style.animation = 'none'; void r.offsetWidth; r.style.animation = '';
  const dl = c.querySelector('dl'); dl.textContent = ''; for (const [a, b] of [[L('시간', 'Time'), fmtTimeMs(chTime)], [L('방울', 'Bells'), `${s.bells}/${w.total.bell}`], [L('황금 츄르', 'Golden churu'), `${(save.goldIds[n] || []).length}/${w.total.gold}`], [L('쓴 목숨', 'Lives used'), bad], [L('도장', 'Stamps'), stampRow(save.stamps[n], fresh, par, bonus)], [L('저금통', 'Total bells'), save.bells]]) { const x = document.createElement('dt'), y = document.createElement('dd'); x.textContent = a; if (typeof b === 'object') y.append(b); else y.textContent = b; dl.append(x, y); }
  $('#name').value = save.name; $('#name').placeholder = L('이름', 'Name'); $('#nameForm').hidden = false; $('#place').textContent = ''; const score = { chapter: n, time: Math.round(chTime * 100) / 100, rank, gold: (save.goldIds[n] || []).length };
  $('#nameForm').onsubmit = async (e) => { e.preventDefault(); const name = $('#name').value.trim(); if (!name) return $('#name').focus(); save.name = name; store(); $('#nameForm').hidden = true; try { const j = await postScore({ ...score, name }); $('#place').textContent = j.place ? (STATIC ? L(`내 기록 ${j.place}위!`, `#${j.place} on this device!`) : L(`우리집 ${j.place}위!`, `#${j.place} at home!`)) : L('20위 안에 들지 못했어요', 'Not in the top 20'); sfx('gold'); } catch { $('#place').textContent = L('서버에 연결할 수 없어요', 'Cannot reach the server'); $('#nameForm').hidden = false; } $('#cNext').focus(); };
  $('#hud').hidden = true; show('clear'); music('title');
}
function stampRow(have = [], fresh, par, bonus) { // 받은 도장은 진하게, 이번에 새로 받은 도장은 반짝
  const f = document.createElement('span'); f.className = 'stamps'; for (const q of STAMPS) { const e = document.createElement('b'); e.className = (have.includes(q.id) ? 'on' : '') + (fresh.some((x) => x.id === q.id) ? ' new' : ''); e.textContent = q.id === 'time' ? `${L(q.ko, q.en)} ${fmtTime(par)}` : L(q.ko, q.en); f.append(e); }
  if (bonus) { const e = document.createElement('i'); e.textContent = L(`+${bonus}방울`, `+${bonus} bells`); f.append(e); } return f;
}
$('#cRe').onclick = () => { sfx('ok'); if (isRun && save.run) { save.run.ch = ci + 1; store(); } else if (runEnd != null) isRun = false; startChapter(ci); };
let runEnd = null;
// 다음 이야기: 2장 뒤 clue, 4장 뒤 거울, 5장 뒤 empty·owl, 6장 뒤 태엽, 7장 뒤 망치·note, 8장 뒤 종·tower, 9장 뒤 바늘·memory (10장 뒤는 onWin 이 FINALE)
const AFTER = { 1: CLUE, 3: MIRROR, 4: [...EMPTY, ...OWL], 5: SPRING, 6: [...HAMMER, ...NOTE], 7: [...BELLP, ...TOWER], 8: [...HANDP, ...MEMORY] };
$('#cNext').onclick = () => { sfx('ok'); if (ci + 1 >= LAST) return AFTER[ci] ? story(AFTER[ci], toTitle) : toTitle(); const go = () => { if (isRun || ci + 1 < save.open) enterChapter(ci + 1); else toTitle(); }; AFTER[ci] ? story(AFTER[ci], go) : go(); };
// 크레딧: morning 그림 위로 ~20초 흐른다. 누르면 빨라지고 건너뛰기 가능, 곡 credits (끝나면 종 다섯 번으로 종결)
const CREDITS = [['h', '꾸꾸의 모험', "GGUGGGU's Adventure"], ['r', '주연', 'Starring', '꾸꾸', 'GGUGGGU'], ['r', '잠꾸러기', 'Sleepyhead', '집사', 'The Butler'], ['r', '길동무', 'Travel buddy', '찍자르', 'Squeakzar'], ['r', '매일 울려 준', 'Rang every single day', '뜬눈백작', 'Count Wideawake'], ['r', '만든이', 'Made by', '꾸꾸네 집사 · BrydenStudio', "GGUGGGU's butler · BrydenStudio"], ['t', '오늘도 나를 위해 울려 준 모든 알람에게, 고마워.', 'To every alarm that ever rang for us: thank you.'], ['s', '글꼴 Jua · SIL Open Font License 1.1', 'Font: Jua · SIL Open Font License 1.1']];
let cr = null;
function credits() {
  mode = 'credits'; st = null; music('credits', { finish: true }); const box = $('#crRoll'); box.textContent = '';
  for (const [k, a, b, c, d] of CREDITS) { const e = document.createElement(k === 'h' ? 'h2' : 'p'); e.className = k; if (k === 'r') { const i = document.createElement('small'); i.textContent = L(a, b); e.append(i, document.createElement('br'), L(c, d)); } else e.textContent = L(a, b); box.append(e); }
  cr = { y: 0, fast: 0 }; show('credits'); purr(2);
}
function stepCredits(dt) { if (!cr) return; const box = $('#crRoll'), H = box.parentElement.clientHeight, total = box.scrollHeight + H; cr.y += dt * (total / 20) * (cr.fast > 0 ? 4 : 1); cr.fast -= dt; box.style.transform = `translateY(${H - cr.y}px)`; if (cr.y >= total) ending(); }
$('#credits').onclick = (e) => { if (e.target.id !== 'crSkip' && cr) cr.fast = 0.6; }; $('#crSkip').onclick = (e) => { e.stopPropagation(); ending(); };
// 엔딩 화면(사진): 10장 시간·도장과 모험 시간 (1장부터면 '꿈나라 모험을 모두', 중간부터·옛 모험이면 '이번 모험은', 장 선택이면 모험 시간 없음)
function ending() {
  mode = 'ending'; st = null; cr = null; music('credits', { finish: true }); $('#secret').hidden = !perk('ten'); const f = won || {}; store();
  const lines = []; if (f.n) lines.push(L(`제 ${f.n} 장 ${fmtTimeMs(f.time)} · 도장 ${(save.stamps[f.n] || []).length}/3`, `Chapter ${f.n} ${fmtTimeMs(f.time)} · Stamps ${(save.stamps[f.n] || []).length}/3`));
  if (f.run) lines.push(f.from === 1 ? L(`꿈나라 모험을 모두 마치는 데 ${fmtTime(f.run)} 걸렸습니다.`, `Your whole dreamland adventure took ${fmtTime(f.run)}.`) : L(`이번 모험은 ${fmtTime(f.run)} 걸렸습니다.`, `This adventure took ${fmtTime(f.run)}.`));
  $('#endStat').textContent = lines.join('\n'); show('ending'); purr(3);
}
$('#eOut').onclick = () => { won = null; toTitle(); }; $('#tOut').onclick = toTitle; $('#tMore').onclick = () => { if (save.run.act2) purr(1.6); save.run.limit += 900; store(); resume(); };
// 시간 종료 화면: 2막은 '집사의 빛' 문구 (1막 문구는 index.html 그대로)
const TU = { h: ['따르릉! 알람이 울린다…', 'Riiing! The alarm…', '집사의 빛이 깜빡인다…', "The butler's light is fading…"], p: ['꿈에서 깰 시간이지만, 아직 집사를 못 구했다!', 'Time to wake up, but the butler still needs you!', '아직 알람을 울리지 못했다. 하지만 꾸꾸에게는 세상에서 가장 따뜻한 골골송이 있다.', 'The alarm is still silent. But GGUGGGU has the warmest purr in the world.'], b: ['앞발로 알람 끄기 (+15분)', 'Paw the snooze button (+15 min)', '골골송으로 빛 살리기 (+15분)', 'Purr to keep it glowing (+15 min)'] };
function timeUp() { const a = save.run && save.run.act2 ? 2 : 0; for (const [k, sel] of [['h', '#timeup h2'], ['p', '#timeup p'], ['b', '#tMore']]) { const e = $(sel); e.dataset.ko = TU[k][a]; e.dataset.en = TU[k][a + 1]; e.textContent = L(TU[k][a], TU[k][a + 1]); } show('timeup'); }

// ───────── HUD ─────────
const HEART = '<svg viewBox="0 0 24 22"><path d="M12 21C5 15 1 11 1 6.5 1 3 3.6 1 6.4 1 8.800 1 11 2.500 12 4.600 13 2.500 15.200 1 17.600 1 20.400 1 23 3 23 6.500 23 11 19 15 12 21Z" fill="F" stroke="#2a1230" stroke-width="1.6"/><path d="M5 7q0-3 2.600-3.300" stroke="#fff" stroke-width="1.800" fill="none" stroke-linecap="round" opacity=".8"/></svg>', PAW = '<svg viewBox="0 0 24 24" fill="#f0809c"><ellipse cx="12" cy="16" rx="6" ry="5"/><ellipse cx="4.500" cy="10.500" rx="2.500" ry="3.200"/><ellipse cx="9" cy="5.800" rx="2.500" ry="3.400"/><ellipse cx="15" cy="5.800" rx="2.500" ry="3.400"/><ellipse cx="19.500" cy="10.500" rx="2.500" ry="3.200"/></svg>';
const H = {}, PARTS = ['spring', 'hammer', 'bell', 'hand'];
const PART_TOAST = { spring: ['알람 조각 ‘태엽’을 찾았다!', 'Found an alarm piece: the Spring!'], hammer: ['알람 조각 ‘망치’를 찾았다!', 'Found an alarm piece: the Hammer!'], bell: ['알람 조각 ‘종’을 찾았다!', 'Found an alarm piece: the Bell!'], hand: ['알람 조각 ‘바늘’을 찾았다!', 'Found an alarm piece: the Clock Hand!'] };
const BOSS_NAME = { boss: ['쥐마왕 찍자르', 'Squeakzar, the Rat King'], owl: ['뜬눈백작', 'Count Wideawake'] };
// 뜬눈백작 단계별 힌트 (1 사냥, 2 시계, 3 뜬눈, 4 마무리)
const OWL_HINT = [null, ['눈이 번뜩이면 {parry}! 깃털은 {atk} 로 되받아치자', '{parry} when the eyes flash! Swat feathers back with {atk}'], ['시곗바늘이 바닥을 쓴다! 뛰어넘거나 {dash} 로 통과', 'Clock hands sweep the floor! Jump over or {dash} through'], ['어둠 속의 두 눈을 봐. 두 번 온다!', 'Watch the two eyes in the dark. He dives twice!'], ['지금이야! 종을 향해 {parry}!', 'Now! {parry} him into the bell!']];
{ const f = document.createElement('div'); f.id = 'frags'; f.hidden = true; $('#clock').after(f); }
const setHtml = (id, k, f) => { if (H[id] !== k) { H[id] = k; $(id).innerHTML = f(); } }; // 고정된 SVG 문자열만 넣는다
function hud(force) {
  if (!w) return; if (force) for (const k in H) delete H[k]; const s = w.s, p = s.p, ez = save.set.easy;
  const hi = HD.ui && [iconCss('heart_full'), iconCss('heart_empty')]; document.body.classList.toggle('hdui', !!HD.ui); // 손그림 HUD 아이콘이 있으면 하트를 그것으로
  if (hi && hi[0] && hi[1]) { const k = `hd${p.hp}/${p.max}`; if (H['#hp'] !== k) { H['#hp'] = k; const e = $('#hp'); e.textContent = ''; for (let i = 0; i < p.max; i++) { const h = document.createElement('i'); h.className = 'hdi' + (i < p.hp ? '' : ' off'); h.style.cssText = hi[i < p.hp ? 0 : 1]; e.append(h); } } }
  else setHtml('#hp', `${p.hp}/${p.max}`, () => Array.from({ length: p.max }, (_, i) => (i < p.hp ? HEART.replace('"F"', '"#ff5a6e"') : HEART.replace('"F"', '"#3a2a4a"').replace('<svg', '<svg class="off"'))).join(''));
  setHtml('#lives', ez ? 'ez' : lives, () => (ez ? PAW + ' ∞' : Array.from({ length: maxLives() }, (_, i) => (i < lives ? PAW : PAW.replace('<svg', '<svg class="off"'))).join('')));
  const left = isRun && !ez && save.run ? save.run.limit - save.run.time : null, a2 = !!(isRun && save.run && save.run.act2), c = $('#clock'), tx = left !== null ? (a2 ? L('집사의 빛 ', "Butler's light ") : L('알람까지 ', 'Alarm in ')) + fmtTime(left) : fmtTime(chTime); if (c.textContent !== tx) { c.textContent = tx; c.classList.toggle('low', left !== null && left < 300); }
  const fr = $('#frags'), fk = a2 ? 'a2' + save.parts.join() : ''; if (H['#frags'] !== fk) { H['#frags'] = fk; fr.hidden = !a2; fr.textContent = ''; for (const id of PARTS) { const i = document.createElement('i'); i.className = save.parts.includes(id) ? 'on' : ''; i.title = id; fr.append(i); } } // 알람 조각 4칸 (태엽·망치·종·바늘)
  const q = L('방울', 'Bells') + ` ${s.bells}` + (w.total.gold ? ` · ` + L('황금 츄르', 'Golden') + ` ${(save.goldIds[ci + 1] || []).length}/${w.total.gold}` : ''); if ($('#coins').textContent !== q) $('#coins').textContent = q;
  const b = s.bossOn && s.ents.find(isBoss); $('#boss').hidden = !b || b.gone || b.hp <= 0; $('#hint').classList.toggle('boss', !$('#boss').hidden); if (b) { $('#boss i').style.width = clamp(b.hp / bossMax(b) * 100, 0, 100) + '%'; const nm = $('#boss b'), q = BOSS_NAME[b.k]; if (nm.dataset.ko !== q[0]) { nm.dataset.ko = q[0]; nm.dataset.en = q[1]; nm.textContent = L(q[0], q[1]); } }
}
function events() {
  for (const e of w.ev) {
    view.event(e, save.set.lang); sfx(e.t, e);
    if (e.t === 'hit') freeze = Math.max(freeze, e.big || e.crit ? 0.085 : 0.05); if (e.t === 'parry') { freeze = 0.12; slow = Math.max(slow, 0.18); } if (e.t === 'hurt') freeze = 0.07; if (e.t === 'kill') { freeze = 0.1; if (e.k === 'boss') { slow = 1.6; music(null); } else if (e.k === 'brute') slow = 0.8; }
    if (e.t === 'owlwin') { slow = 1.6; freeze = 0.2; recordWin(); } if (e.t === 'alarm') music(null); if (e.t === 'phase') music(curSong()); // 뜬눈백작: 마지막 패링 순간 저장 (A2), 집사의 빛 시계도 멈춘다 (A11)
    if (e.t === 'dbell') { music(curSong()); toast(e.n >= 4 ? L('새벽빛 네 개가 모두 켜졌다! 천문대의 문이 열린다.', 'All four lights of dawn are shining! The observatory opens.') : L(`새벽빛이 켜졌다! (${e.n}/4)`, `A light of dawn awakens! (${e.n}/4)`)); }
    if (e.t === 'bell') bank(); if (e.t === 'hurt' || e.t === 'die') clean = false;
    if (e.t === 'gold') { const a = save.goldIds[ci + 1] || (save.goldIds[ci + 1] = []); if (!a.includes(e.id)) { a.push(e.id); store(); const g = golds(), got = PERKS.find((p) => p.n === g), nx = PERKS.find((p) => p.n > g); if (got) applyPerk(got); toast(got ? L(`간식장 열림! ${got.ko}: ${got.dko}`, `Unlocked! ${got.en}: ${got.den}`) + (got.ph ? L(' (간식장에서 보기)', ' (see Snacks)') : '') : L(`황금 츄르 ${g}개째! ${nx.n - g}개 더 모으면 ‘${nx.ko}’`, `Golden churu x${g}! ${nx.n - g} more for "${nx.en}"`)); } }
    if (e.t === 'boss') { music(curSong()); if ((ci === 4 || LEVELS[ci].id === 10) && !thrSeen) { thrSeen = true; throneNow = LEVELS[ci].id === 10 ? DUEL : THRONE; } } /* 보스방 첫 진입: 5장 throne, 10장 duel (같은 도전에서 한 번) */ if (e.t === 'part' && !save.parts.includes(e.id)) { save.parts.push(e.id); store(); const m = PART_TOAST[e.id] || PART_TOAST.spring; toast(L(m[0], m[1])); } // 장별 조각 id, 이미 가진 조각은 다시 넣지 않는다
    if (e.t === 'heart' && !save.hearts.includes(ci + 1)) { save.hearts.push(ci + 1); store(); }
  }
  w.ev.length = 0;
}
function applyPerk(p) { if (p.id === 'paw') { w.s.p.max++; w.s.p.hp = w.s.p.max; } if (p.id === 'zoom') w.opt.quick = true; if (p.id === 'claw') w.opt.claw = 1; if (p.id === 'ten') lives++; if (p.id === 'photo' && !save.owned.includes('gold')) { save.owned.push('gold'); store(); } hud(true); }
function toast(t) { const e = $('#toast'); e.textContent = t; e.hidden = true; void e.offsetWidth; e.hidden = false; clearTimeout(e.tm); e.tm = setTimeout(() => (e.hidden = true), 4200); }
function snackPanel() {
  const g = golds(), box = $('#perks'); $('#snackN').textContent = L(`모은 황금 츄르 ${g}/${GOLD_MAX}`, `Golden churu ${g}/${GOLD_MAX}`); box.textContent = '';
  for (const p of PERKS) { const li = document.createElement('li'), n = document.createElement('b'), s = document.createElement('span'), d = document.createElement('small'); li.className = g >= p.n ? 'on' : ''; n.textContent = p.n; s.textContent = L(p.ko, p.en); d.textContent = L(p.dko, p.den); s.append(d); const m = document.createElement('i'); m.textContent = g >= p.n ? L('열림', 'Open') : L(`${p.n - g}개 더`, `${p.n - g} more`); li.append(n, s, m);
    if (p.ph) { const t = document.createElement('button'); t.className = 'ph'; t.disabled = g < p.n; t.setAttribute('aria-label', g >= p.n ? L(p.ph.ko, p.ph.en) : L('잠긴 사진', 'Locked photo')); if (g >= p.n) { t.style.backgroundImage = `url(${p.ph.src})`; t.onclick = () => { sfx('page'); const v = $('#photo'); v.querySelector('img').src = p.ph.src; v.querySelector('figcaption').textContent = L(p.ph.ko, p.ph.en); v.hidden = false; }; } else t.textContent = '?'; li.append(t); } else li.append(document.createElement('span'));
    box.append(li); }
}
let stepAcc = 0, armRw = null, throneNow = false;
function play(dt) {
  // 쓰러진 직후 0.2초 안에 누른 키는 그때까지 계속 누르고 있을 때만 되감는다 (길게 누르기). 0.2초 뒤에 누르면 바로
  if (!rw && w.s.p.dead) { const pd = w.s.p.dead; if (edge.jump || edge.rewind) { const b = edge.rewind ? 'rewind' : 'jump'; clearEdges(); if (pd >= 0.2) { armRw = null; if (canRewind()) startRewind(false, b); } else armRw = b; } else if (armRw && pd >= 0.2) { const b = armRw; armRw = null; if (isDown(b) && canRewind()) startRewind(false, b); } } else armRw = null;
  if (rw) { stepRewind(dt); w.ev.length = 0; return; }
  if (freeze > 0) { freeze -= dt; return; }
  let sp = 1; if (slow > 0) { slow -= dt; sp = 0.4; } acc += dt * sp;
  while (acc >= DT) {
    acc -= DT; const p0 = w.s.p; prev = { x: p0.x, y: p0.y, t: w.s.t }; w.step(readInput()); const p = w.s.p; if (Math.hypot(p.x - prev.x, p.y - prev.y) > 60) prev = { x: p.x, y: p.y, t: w.s.t };
    if (w.cpPending) { w.saveCp(); saveRunCp(); }
    if (!p.dead && !w.s.win && !w.s.owlWin) { w.record(); chTime += DT; if (isRun && save.run && !save.set.easy) { save.run.time += DT; if (Math.floor(save.run.time / 5) !== Math.floor((save.run.time - DT) / 5)) store(); /* 5초마다 저장: 새로고침으로 시간이 되돌아가지 않게 */ if (save.run.time >= save.run.limit) { mode = 'pause'; timeUp(); return; } } }
    const sh = view.shadowAt(w); w.shadow = sh ? sh.p : null; const moving = (q) => Math.abs(q.vx) > 60 || !q.g; if (sh && moving(sh.p) && moving(p) && Math.abs(sh.p.x - p.x) < 24 && Math.abs(sh.p.y - p.y) < 30) w.hitPlayer({ x: sh.p.x }, 1, false);
    if (p.g && Math.abs(p.vx) > 40) { const k = Math.floor(p.dist / (p.walk ? 26 : 44)); if (k !== stepAcc) { stepAcc = k; if (!p.walk) sfx('step'); } }
    events(); if (throneNow) { const q = throneNow; throneNow = false; acc = 0; return story(q, () => { resumeStory(); music(curSong()); }, true); } if (freeze > 0) break; if (p.dead > 1 && mode === 'play') return onDead(); if (w.s.win && w.s.winT > 1 && mode === 'play') return onWin();
  }
  const p = w.s.p, ob = w.s.bossOn && w.s.ents.find((e) => e.k === 'owl' && !['intro', 'bell', 'clock'].includes(e.st)), oh = ob && OWL_HINT[owlPhase(ob)], h = oh ? { ko: oh[0], en: oh[1] } : w.hints.find((q) => p.x > q.x0 && p.x < q.x1); if (h !== hintOn && !(h && hintOn && h.ko === hintOn.ko)) { hintOn = h; setHint(h ? L(h.ko, h.en) : null); }
  if (w.level.meta.arena && LEVELS[ci].id === 10 && !w.bellMsg && p.x > w.level.meta.arena[0] - T * 6) { w.bellMsg = 1; toast(L('알람 조각 네 개가 커다란 종에 딱 맞았다.', 'The four alarm pieces click into the great bell.')); }
  if (!w.s.bossOn) setIntense(w.s.ents.some((e) => isEnemy(e) && !e.gone && e.st !== 'dead' && (!['patrol', 'up', 'sleep'].includes(e.st) || (e.k === 'crow' && Math.abs(e.y - p.y) < 300)) && Math.abs(e.x - p.x) < 420) ? 1 : 0); // 맴도는 집게까마귀도 급강하 거리면 전투 중
  else { const b = w.s.ents.find(isBoss); setIntense(b && !b.gone && b.hp > 0 && b.hp <= (b.k === 'owl' ? 17 : 28) ? 1 : 0); } // 보스 페이즈2(hp 28 이하)부터 음악 강화층
}
let slowN = 0;
function frame(now) {
  requestAnimationFrame(frame); view.fit(); const raw = (now - last) / 1000, dt = clamp(raw, 0, 0.05); last = now; pollPad();
  if (mode === 'play' || mode === 'dead' || (mode === 'pause' && w) || (mode === 'clear' && w)) {
    if (mode === 'play') play(dt); if (!w) return; const s = w.s, p = s.p, a = clamp(acc / DT, 0, 1), live = mode === 'play' && !rw, sx = p.x, sy = p.y, stt = s.t; if (live) { p.x = lerp(prev.x, p.x, a); p.y = lerp(prev.y, p.y, a); s.t = lerp(prev.t, s.t, a); } if (mode !== 'pause' && !(freeze > 0)) view.update(dt * (slow > 0 ? 0.5 : 1), w, !!rw); view.render(w, !!rw); p.x = sx; p.y = sy; s.t = stt; if (mode === 'play') hud();
    if (mode === 'play' && raw < 0.5) { slowN = raw > 0.026 ? slowN + 1 : Math.max(0, slowN - 0.5); if (slowN > 80 && view.quality > 0.5) { slowN = 0; view.quality -= 0.25; view.lowfx = true; view.resize(); } } // 느린 기기는 화질을 자동으로 낮춘다
  } else if (mode === 'story' && st) { st.t += dt; view.scene(st.list[st.i][0], dt, st.t); } else if (mode === 'credits') { stepCredits(Math.min(dt, 0.05)); view.scene('morning', dt, 9); } else if (mode === 'ending') view.scene('dawn', dt, -1); else view.title(dt, now / 1000);
}
let rt = 0; addEventListener('resize', () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(() => view.resize()); });

// ───────── 시작 ─────────
setVolume({ music: save.set.music, sfx: save.set.sfx }); view.outfit = OUTFITS.find((o) => o.id === save.outfit) || OUTFITS[0]; view.setTheme('hills'); applyLang(); toTitle();
if (!STATIC) fetch('api/info').then((r) => r.json()).then((j) => { lanUrl = j.url; lanText(); }).catch(() => {});
if (new URLSearchParams(location.search).has('qa')) window.__kk = { get audio() { return audioState(); }, get w() { return w; }, get mode() { return mode; }, get save() { return save; }, get lives() { return lives; }, get rw() { return rw; }, view, start: (i, run) => { isRun = !!run; if (run) save.run = { ch: i + 1, time: 0, limit: LIMIT }; startChapter(i); }, enter: (i) => { isRun = false; enterChapter(i); }, story: (k) => story({ INTRO, MIRROR, CLUE, THRONE, EMPTY, OWL, UNDER, SPRING, HAMMER, NOTE, BELLP, TOWER, HANDP, MEMORY, DUEL, RING, DAWN, MORNING, FINALE, A7: AFTER[6], A8: AFTER[7], A9: AFTER[8] }[k], toTitle), credits, get won() { return won; }, recordWin, get st() { return st; }, nextStory, skipStory, refreshTitle, get thrSeen() { return thrSeen; }, ending, toTitle, set chTime(v) { chTime = v; }, setRunTime: (v) => { save.run.time = v; }, setLives: (n) => { lives = n; } };
requestAnimationFrame((t) => { last = t; frame(t); });
// 첫 화면: 타이틀 그림(title_hero·정면 꾸꾸)과 글꼴이 준비될 때까지 index.html 의 로딩 화면(#kkBoot)을 덮어 둔다 → 예전 폴백 타이틀이 잠깐 보였다 바뀌지 않게.
// 실패해도 coreReady 는 풀리고, 접속 후 4초가 넘으면 그냥 연다(폴백 그림으로라도 멈추지 않게)
{ const b = $('#kkBoot'), open = () => { if (!b || b.classList.contains('out')) return; b.classList.add('out'); setTimeout(() => b.remove(), 300); };
  Promise.all([coreReady, document.fonts?.load('1em Jua').catch(() => {})]).then(open); setTimeout(open, Math.max(0, 4000 - performance.now())); }
window.__kkOk = true; // 진단 화면(index.html)에 '게임이 떴다'고 알린다
