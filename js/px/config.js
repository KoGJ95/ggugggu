// 픽셀아트 파이프라인 설정. 규격: 꾸꾸_기획아트_봇 STYLE_BIBLE (640×360, 32px 타일, 월드 48 → 픽셀 32)
const q = new URLSearchParams(location.search);
export const PX = {
  on: !q.has('vec'),            // ?vec 로 예전 벡터 그래픽과 비교
  H: +q.get('pxh') || 360,      // 내부 버퍼 기준 세로 (기본 360)
  W: 640, MAXW: 852,            // 기준 가로, 초와이드 최대 가로
  S: 2 / 3,                     // 월드 단위 → 픽셀 (48 → 32)
  TILE: 32,
  OUTLINE: '#241926',
  SHADOW: 'rgba(36,25,38,0.32)',
  debug: q.has('pxdebug'),
  assets: !q.has('pxph'),        // ?pxph: 실제 에셋 없이 플레이스홀더만으로 (파이프라인 점검용)
};
PX.S = PX.H / 540; // 기본 2/3. ?pxh=270 처럼 바꿔도 화면에 보이는 월드 높이(540)는 같다 (실제 에셋은 360 기준)
export const px = (v) => Math.round(v * PX.S);
