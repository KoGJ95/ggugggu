// 픽셀 유틸: 벡터 그림을 또렷한 픽셀로 굳히기, 팔레트 스왑, 아틀라스 포장
export const mkc = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
export const ctx2 = (c) => { const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = false; return x; };
export const rgb = (h) => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map((c) => c + c).join(''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; };
const key = (r, g, b) => (r << 16) | (g << 8) | b;
const near = (pal, r, g, b) => { let best = 0, bd = 1e9; for (let i = 0; i < pal.length; i++) { const p = pal[i], dr = r - p[0], dg = g - p[1], db = b - p[2], d = dr * dr * 3 + dg * dg * 4 + db * db * 2; if (d < bd) { bd = d; best = i; } } return pal[best]; };

// 안티앨리어싱된 그림 → 알파 0/255 + 제한된 팔레트 + (선택) 1px 외곽선. 그림의 경계 상자를 돌려준다.
// o.palette: 고정 팔레트(hex 배열). 없으면 그림에서 많이 쓰인 색만 남긴다(o.share 비율 이상).
export function pixelize(c, o = {}) {
  const w = c.width, h = c.height, x = ctx2(c), d = x.getImageData(0, 0, w, h), a = d.data, AT = o.alpha ?? 120;
  let pal;
  if (o.palette) pal = o.palette.map(rgb);
  else {
    const hist = new Map(); let n = 0;
    for (let i = 0; i < a.length; i += 4) if (a[i + 3] >= 250) { const k = key(a[i], a[i + 1], a[i + 2]); hist.set(k, (hist.get(k) || 0) + 1); n++; }
    const min = Math.max(2, n * (o.share ?? 0.004)); pal = [];
    for (const [k, v] of hist) if (v >= min) pal.push([(k >> 16) & 255, (k >> 8) & 255, k & 255]);
    if (!pal.length) for (const [k] of hist) pal.push([(k >> 16) & 255, (k >> 8) & 255, k & 255]);
    if (!pal.length) pal.push([255, 255, 255]);
  }
  const cache = new Map(); let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0, j = 0; i < a.length; i += 4, j++) {
    if (a[i + 3] < AT) { a[i] = a[i + 1] = a[i + 2] = a[i + 3] = 0; continue; }
    // 반투명 가장자리는 배경(투명)과 섞이지 않도록 알파를 되돌린 색으로 고른다
    const al = a[i + 3] / 255, r = a[i] / al, g = a[i + 1] / al, b = a[i + 2] / al, k = key(r & 255, g & 255, b & 255);
    let p = cache.get(k); if (!p) { p = near(pal, Math.min(255, r), Math.min(255, g), Math.min(255, b)); cache.set(k, p); }
    a[i] = p[0]; a[i + 1] = p[1]; a[i + 2] = p[2]; a[i + 3] = 255;
  }
  if (o.outline) {
    const O = rgb(o.outline), m = new Uint8Array(w * h);
    for (let j = 0; j < w * h; j++) m[j] = a[j * 4 + 3] ? 1 : 0;
    for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) { const j = y * w + X; if (m[j]) continue; if ((X > 0 && m[j - 1]) || (X < w - 1 && m[j + 1]) || (y > 0 && m[j - w]) || (y < h - 1 && m[j + w])) { const i = j * 4; a[i] = O[0]; a[i + 1] = O[1]; a[i + 2] = O[2]; a[i + 3] = 255; } }
  }
  for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) if (a[(y * w + X) * 4 + 3]) { if (X < x0) x0 = X; if (X > x1) x1 = X; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  x.putImageData(d, 0, 0);
  return x1 < 0 ? { x: 0, y: 0, w: 1, h: 1 } : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// 팔레트 스왑: 같은 위치 같은 크기의 새 캔버스. f(r,g,b,a) → [r,g,b,a] 또는 null(그대로)
const VAR = new WeakMap();
export function variant(img, name, f) {
  let m = VAR.get(img); if (!m) VAR.set(img, (m = new Map()));
  if (m.has(name)) return m.get(name);
  const c = mkc(img.width, img.height), x = ctx2(c); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height), a = d.data, memo = new Map();
  for (let i = 0; i < a.length; i += 4) {
    if (!a[i + 3]) continue; const k = key(a[i], a[i + 1], a[i + 2]) * 256 + a[i + 3]; let r = memo.get(k);
    if (r === undefined) { r = f(a[i], a[i + 1], a[i + 2], a[i + 3]) || null; memo.set(k, r); }
    if (r) { a[i] = r[0]; a[i + 1] = r[1]; a[i + 2] = r[2]; if (r[3] !== undefined) a[i + 3] = r[3]; }
  }
  x.putImageData(d, 0, 0); m.set(name, c); return c;
}
// hex → hex 표 (master_palette.json 의 *_swap 형식)
export const swapTable = (t) => { const m = new Map(); for (const k in t) m.set(key(...rgb(k)), rgb(t[k])); return (r, g, b) => m.get(key(r, g, b)); };
export const solid = (hex) => { const c = rgb(hex); return () => c; };

// 선반식 포장: items [{c: canvas, b: bbox, ...}] → 한 장의 시트, 각 item에 sx,sy 기록
export function pack(items, W = 1024) {
  items.sort((a, b) => b.b.h - a.b.h); let x = 1, y = 1, rh = 0;
  for (const it of items) { if (x + it.b.w + 1 > W) { x = 1; y += rh + 1; rh = 0; } it.sx = x; it.sy = y; x += it.b.w + 1; rh = Math.max(rh, it.b.h); }
  const sheet = mkc(W, y + rh + 1), sx = sheet.getContext('2d');
  for (const it of items) sx.drawImage(it.c, it.b.x, it.b.y, it.b.w, it.b.h, it.sx, it.sy, it.b.w, it.b.h);
  return sheet;
}
// 픽셀 원판(계단식) 캐시
const DISC = new Map();
export function disc(r, col, alpha = 1) {
  const k = r + col + alpha; if (DISC.has(k)) return DISC.get(k);
  const n = r * 2 + 1, c = mkc(n, n), x = c.getContext('2d'); x.fillStyle = col; x.globalAlpha = alpha;
  for (let y = -r; y <= r; y++) { const hw = Math.floor(Math.sqrt(Math.max(0, (r + 0.5) * (r + 0.5) - y * y))); x.fillRect(r - hw, y + r, hw * 2 + 1, 1); }
  DISC.set(k, c); return c;
}
// 2~3단 동심원 알파로 만든 픽셀 계단식 빛무리
export function glowPx(r, col) {
  const k = 'g' + r + col; if (DISC.has(k)) return DISC.get(k);
  r = Math.max(2, Math.round(r)); const c = mkc(r * 2 + 1, r * 2 + 1), x = c.getContext('2d');
  for (const [f, a] of [[1, 0.16], [0.7, 0.16], [0.42, 0.22]]) x.drawImage(disc(Math.max(1, Math.round(r * f)), col, a), Math.round(r - r * f), Math.round(r - r * f));
  DISC.set(k, c); return c;
}
