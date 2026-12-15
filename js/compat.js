// 오래된 폰 브라우저 보완 (iOS 15 Safari, 구형 안드로이드 웹뷰 등). 다른 모듈보다 먼저 불러온다.
function roundRect(x, y, w, h, r) {
  if (w < 0) { x += w; w = -w; } if (h < 0) { y += h; h = -h; }
  let a = Array.isArray(r) ? r : [r === undefined ? 0 : r]; a = a.map((v) => Math.max(0, typeof v === 'object' && v ? +v.x || 0 : +v || 0));
  let tl, tr, br, bl;
  if (a.length === 1) tl = tr = br = bl = a[0]; else if (a.length === 2) { tl = br = a[0]; tr = bl = a[1]; } else if (a.length === 3) { tl = a[0]; tr = bl = a[1]; br = a[2]; } else [tl, tr, br, bl] = a;
  const k = Math.min(1, w / (tl + tr || 1), w / (bl + br || 1), h / (tl + bl || 1), h / (tr + br || 1)); tl *= k; tr *= k; br *= k; bl *= k;
  this.moveTo(x + tl, y); this.lineTo(x + w - tr, y); this.arcTo(x + w, y, x + w, y + tr, tr); this.lineTo(x + w, y + h - br); this.arcTo(x + w, y + h, x + w - br, y + h, br);
  this.lineTo(x + bl, y + h); this.arcTo(x, y + h, x, y + h - bl, bl); this.lineTo(x, y + tl); this.arcTo(x, y, x + tl, y, tl); this.closePath(); this.moveTo(x, y);
}
for (const C of [window.CanvasRenderingContext2D, window.Path2D]) if (C && !C.prototype.roundRect) C.prototype.roundRect = roundRect;
