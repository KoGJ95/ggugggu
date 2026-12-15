// 애니메이션 상태머신: 동작별 프레임·fps·루프/원샷·이벤트 프레임·거리 구동(발 미끄러짐 방지)
import { anim, REG } from './atlas.js';
const REGA = () => REG.anims.entries();
export class Animator {
  constructor(sheet, fallback = {}) { this.sheet = sheet; this.fb = fallback; this.name = null; this.def = null; this.t = 0; this.i = 0; this.done = false; this.onEvent = null; }
  resolve(n, strict) { for (let k = 0, q = n; q && k < 6; k++, q = this.fb[q]) { const d = anim(this.sheet + '/' + q); if (d) return d; } return strict ? null : anim(this.sheet + '/idle') || [...REGA()].find(([k]) => k.startsWith(this.sheet + '/'))?.[1]; }
  // n: 클립 이름 또는 후보 배열(시트마다 클립 이름이 달라도 있는 것을 고른다)
  play(n, restart = false) {
    const k = Array.isArray(n) ? n.join('|') : n; if (k === this.name && !restart) return this;
    this.name = k; this.def = Array.isArray(n) ? n.map((q) => this.resolve(q, true)).find(Boolean) || this.resolve('idle') : this.resolve(n); this.t = 0; this.i = -1; this.done = false; return this;
  }
  // o.dist: 이동 거리(by:'dist' 클립), o.u: 0~1 진행도(by:'u' 클립)
  update(dt, o = {}) {
    const d = this.def; if (!d) return; const n = d.frames.length; let i;
    if (d.by === 'dist' && o.dist !== undefined) i = Math.floor((((o.dist / (d.stride || 60)) % 1) + 1) % 1 * n);
    else if (d.by === 'u' && o.u !== undefined) i = Math.min(n - 1, Math.max(0, Math.floor(o.u * n)));
    else { this.t += dt; i = Math.floor(this.t * d.fps); if (d.loop) i %= n; else if (i >= n) { i = n - 1; if (!this.done) { this.done = true; if (d.next) { this.play(d.next); return this.update(0, o); } } } }
    if (i !== this.i) { this.i = i; const ev = d.events[i]; if (ev && this.onEvent) this.onEvent(ev, this); }
  }
  get frame() { const d = this.def; return d ? d.frames[Math.max(0, this.i)] : null; }
}
