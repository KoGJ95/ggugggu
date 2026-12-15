// 스프라이트 레지스트리. 실제 에셋(PNG+JSON, STYLE_BIBLE 2-5 스키마)이 있으면 그것을, 없으면 코드로 구운 플레이스홀더를 쓴다.
// 이름 규칙: '<시트>/<프레임>' (예: kkukku/run_0), 애니메이션 '<시트>/<클립>' (예: kkukku/run)
import { variant, swapTable } from './pixel.js';

export const REG = { frames: new Map(), anims: new Map(), tiles: {}, bgs: {}, palette: null, real: new Set(), ver: 0 };

// frames: { name: {x,y,w,h, pivot:{x,y}, anchors} }, animations: { clip: {frames:[..], fps, loop, events?, by?, stride?, next?} }
export function addSheet(prefix, img, json, real = false) {
  const F = json.frames || {}, A = json.animations || json.anims || {};
  for (const n in F) {
    const f = F[n], pv = f.pivot || { x: f.px ?? Math.floor(f.w / 2), y: f.py ?? f.h };
    REG.frames.set(prefix + '/' + n, { img, x: f.x, y: f.y, w: f.w, h: f.h, px: pv.x, py: pv.y, anchors: f.anchors || {}, real });
  }
  for (const n in A) {
    const a = A[n], fr = (a.frames || []).map((k) => REG.frames.get(prefix + '/' + k)).filter(Boolean);
    if (fr.length) REG.anims.set(prefix + '/' + n, { name: n, frames: fr, fps: a.fps || 10, loop: a.loop !== false, events: a.events || {}, by: a.by, stride: a.stride, next: a.next, real });
  }
  if (real) REG.real.add(prefix); REG.ver++;
}
export const frame = (n) => REG.frames.get(n);
export const anim = (n) => REG.anims.get(n);

// 실제 에셋 불러오기: public/assets/px/manifest.json (scripts/sync-art.py 가 만든다)
const BASE = 'assets/px/';
const img = (u) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(u)); i.src = BASE + u; });
const js = (u) => fetch(BASE + u).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });
export const THEME_KEY = { hills: 'ch1_hills', box: 'ch2_box', toy: 'ch3_toy', candy: 'ch4_candy', castle: 'ch5_castle' };
const SHEET = (b) => (b === 'kkukku_base' ? 'kkukku' : b === 'outfits' ? 'outfit' : b.startsWith('enemy_') ? b.slice(6) : b.startsWith('boss_') ? 'boss' : b === 'traps_items' ? 'prop' : b);
export async function loadAssets(on = true) {
  if (!on) return 0; let man; try { man = await js('manifest.json'); } catch { return 0; }
  const files = man.files || [], has = new Set(files), jobs = [];
  if (has.has('palettes/master_palette.json')) jobs.push(js('palettes/master_palette.json').then((p) => { REG.palette = p; }));
  for (const f of files) {
    const m = f.match(/^(sprites\/[^/]+|traps|effects|ui)\/([a-z0-9_]+)\.json$/);
    if (m) { const png = f.replace(/\.json$/, '.png'); if (has.has(png)) jobs.push(Promise.all([js(f), img(png)]).then(([j, i]) => addSheet(SHEET(m[2]), i, j, true))); continue; }
    const t = f.match(/^tilesets\/(ch\d_[a-z]+)_tiles\.json$/);
    if (t) { const png = f.replace(/\.json$/, '.png'); if (has.has(png)) jobs.push(Promise.all([js(f), img(png)]).then(([j, i]) => { REG.tiles[t[1]] = { img: i, tiles: j.tiles, size: j.meta?.tileSize || 32, real: true }; REG.ver++; })); continue; }
    const b = f.match(/^backgrounds\/(ch\d_[a-z]+)_L(\d)\.png$/);
    if (b) jobs.push(img(f).then((i) => { (REG.bgs[b[1]] ||= [])[+b[2]] = i; REG.ver++; }));
  }
  await Promise.allSettled(jobs); return files.length;
}

// 팔레트 스왑 묶음 (master_palette.json 의 표가 있으면 그것, 없으면 기본값)
const DEF_SWAP = {
  gold: { '#332928': '#7D4912', '#4A3F3B': '#B8741D', '#6E5E54': '#E8B038', '#948274': '#FFE885' },
  shadow: { '#332928': '#341F5E', '#4A3F3B': '#53308C', '#6E5E54': '#7D56BA', '#948274': '#A884E0', '#FFF9F0': '#D4B3FF', '#E3D9D4': '#B08EE6', '#A8C957': '#FFFDF7', '#D9EB82': '#FFFDF7', '#241926': '#FF5AB0' },
};
export function swapOf(name) { const c = REG.palette?.common || {}, t = c['kkukku_' + name + '_swap'] || DEF_SWAP[name]; if (name === 'shadow') return { ...t, '#241926': '#FF5AB0' }; return t; }
export const swapped = (f, name) => (name ? variant(f.img, name, swapTable(swapOf(name))) : f.img);
