// (bryden/pixel-art-overhaul 7c67ba1 public/js/px/motion.js 그대로)
// 파이프라인 차원의 움직임 보조: 스쿼시·스트레치, 예비동작, 2차 스프링(꼬리·목도리)
const STEP = 1 / 60;
// 스쿼시·스트레치: 키프레임을 잠깐 붙잡은 뒤(예비동작) 스프링으로 1,1 복귀
export class Squash {
  constructor() { this.sx = 1; this.sy = 1; this.vx = 0; this.vy = 0; this.q = []; this.ox = 0; this.vox = 0; }
  // seq: [{sx, sy, t, ox}] 순서대로 t초씩 붙잡고, 마지막 값에서 스프링 복귀
  play(seq) { this.q = seq.map((s) => ({ ...s })); this.vx = this.vy = this.vox = 0; }
  kick(sx, sy) { this.play([{ sx, sy, t: 0 }]); }
  update(dt) {
    if (this.q.length) { const k = this.q[0]; this.sx = k.sx; this.sy = k.sy; this.ox = k.ox || 0; k.t -= dt; if (k.t <= 0) this.q.shift(); return; }
    for (let a = dt; a > 1e-4; a -= STEP) { const h = Math.min(STEP, a); this.vx += ((1 - this.sx) * 520 - this.vx * 20) * h; this.vy += ((1 - this.sy) * 520 - this.vy * 20) * h; this.vox += (-this.ox * 400 - this.vox * 24) * h; this.sx += this.vx * h; this.sy += this.vy * h; this.ox += this.vox * h; }
  }
}
// 2차 스프링 사슬(Verlet + 쉼 자세로 당기기). 좌표는 픽셀.
export class Chain {
  constructor(n, len, stiff = [0.5, 0.12], grav = 60) { this.n = n; this.len = len; this.st = stiff; this.g = grav; this.p = []; this.o = []; this.acc = 0; this.init = false; }
  rest(ax, ay, a0, curl, dir, wig = 0, t = 0) {
    const R = [[ax, ay]]; let a = a0; for (let i = 1; i <= this.n; i++) { a += curl + Math.sin(t * 2.6 - i * 0.55) * wig; R.push([R[i - 1][0] + Math.cos(a) * this.len * dir, R[i - 1][1] + Math.sin(a) * this.len]); } return R;
  }
  update(dt, ax, ay, a0, curl, dir, wig, t) {
    const R = this.rest(ax, ay, a0, curl, dir, wig, t);
    if (!this.init || Math.hypot(ax - this.p[0][0], ay - this.p[0][1]) > 40) { this.p = R.map((q) => [...q]); this.o = R.map((q) => [...q]); this.init = true; return; }
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= STEP) {
      this.acc -= STEP; this.p[0] = [ax, ay]; this.o[0] = [ax, ay];
      for (let i = 1; i <= this.n; i++) { const P = this.p[i], O = this.o[i], vx = (P[0] - O[0]) * 0.9, vy = (P[1] - O[1]) * 0.9; O[0] = P[0]; O[1] = P[1]; P[0] += vx; P[1] += vy + this.g * STEP * STEP; const s = this.st[0] + (this.st[1] - this.st[0]) * (i / this.n); P[0] += (R[i][0] - P[0]) * s; P[1] += (R[i][1] - P[1]) * s; }
      for (let k = 0; k < 2; k++) for (let i = 1; i <= this.n; i++) { const A = this.p[i - 1], B = this.p[i], dx = B[0] - A[0], dy = B[1] - A[1], d = Math.hypot(dx, dy) || 1, f = this.len / d; B[0] = A[0] + dx * f; B[1] = A[1] + dy * f; }
    }
  }
}
