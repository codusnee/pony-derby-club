// 경주로 기하 (단위: m) – 실제 대형 경마장 규격을 참고한 타원 주로
//  - 외주로 1주 1,800m: 직선 450m ×2, 곡선 450m ×2, 곡률반경 143.24m
//  - 내주로 1주 1,600m: 직선 450m ×2, 곡선 350m ×2, 곡률반경 111.44m
//  - 주로 폭 25m, 외주로 결승 직선만 30m
//  - 결승 직선(4코너 출구 → 결승선) 400m, 좌회전(반시계)
//  - 1,000m 연장주로는 3코너(10시) 방면에서 외주로와 연결
//  - 외주로 1,200m 출발점: 2코너 지나 맞은편 직선, 1,800m: 결승선
// 좌표: x 동(오른쪽), z 관람대 쪽(지도 아래), y 위. 관람대는 6시(z+) 방향.

export const STRAIGHT = 450;
export const OUTER_R = 143.24;
export const INNER_R = 111.44;
export const TRACK_W = 25;
export const HOME_W = 30;
export const OUTER_LAP = 2 * STRAIGHT + 2 * Math.PI * OUTER_R; // ≈1800
export const FINISH_U = 400; // 외주로 결승 직선 시작점에서 결승선까지
export const RAIL_IN = -1.0; // 측정선은 안쪽 난간에서 1m 바깥

// 루프: 결승 직선 시작(4코너 출구)부터 반시계 방향
export function makeLoop(R, S = STRAIGHT) {
  const h = S / 2, arc = Math.PI * R;
  return [
    { t: 'L', x0: -h, z0: R, dx: 1, dz: 0, nx: 0, nz: 1, len: S },
    { t: 'A', cx: h, cz: 0, R, a0: Math.PI / 2, len: arc },
    { t: 'L', x0: h, z0: -R, dx: -1, dz: 0, nx: 0, nz: -1, len: S },
    { t: 'A', cx: -h, cz: 0, R, a0: -Math.PI / 2, len: arc },
  ];
}
export const OUTER = makeLoop(OUTER_R);
export const INNER = makeLoop(INNER_R);
export const loopLength = segs => segs.reduce((a, s) => a + s.len, 0);

// 세그먼트 위 지점. 곡선은 각도가 줄어드는 방향(반시계 주행)
export function segPoint(seg, s, lane = 0, out = {}) {
  if (seg.t === 'L') {
    out.x = seg.x0 + seg.dx * s + seg.nx * lane;
    out.z = seg.z0 + seg.dz * s + seg.nz * lane;
    out.hx = seg.dx; out.hz = seg.dz; out.nx = seg.nx; out.nz = seg.nz; out.k = 1;
  } else {
    const a = seg.a0 - s / seg.R, c = Math.cos(a), si = Math.sin(a), r = seg.R + lane;
    out.x = seg.cx + c * r; out.z = seg.cz + si * r;
    out.hx = si; out.hz = -c; out.nx = c; out.nz = si; out.k = seg.R / r;
  }
  return out;
}
export function loopPoint(segs, u, lane = 0, out = {}) {
  const L = loopLength(segs);
  u = ((u % L) + L) % L;
  for (const seg of segs) { if (u <= seg.len) return segPoint(seg, u, lane, out); u -= seg.len }
  return segPoint(segs[segs.length - 1], segs[segs.length - 1].len, lane, out);
}
// 곡선 여부만 (시뮬레이션용, 삼각함수 미사용 → 브라우저·서버 결과 동일)
function loopCurveR(segs, u) {
  const L = loopLength(segs);
  u = ((u % L) + L) % L;
  for (const seg of segs) { if (u <= seg.len) return seg.t === 'A' ? seg.R : 0; u -= seg.len }
  return 0;
}

// 1,000m 연장주로: 3코너 진입 후 20° 지점에 접선으로 합류하는 직선
const JOIN_A = -Math.PI / 2 - 50 / OUTER_R; // 곡선 50m 지점
const jc = Math.cos(JOIN_A), js = Math.sin(JOIN_A);
const joinX = -STRAIGHT / 2 + OUTER_R * jc, joinZ = OUTER_R * js;
const CHUTE_LEN = 1000 - FINISH_U - (Math.PI * OUTER_R - 50);
export const CHUTE = {
  t: 'L', dx: js, dz: -jc, nx: jc, nz: js, len: CHUTE_LEN,
  x0: joinX - js * CHUTE_LEN, z0: joinZ + jc * CHUTE_LEN,
};
const JOIN_U = 2 * STRAIGHT + Math.PI * OUTER_R + 50; // 합류점의 루프 위치

export const COURSES = {
  1000: { id: 1000, name: '1,000m', note: '3코너 연장주로 출발', prefix: CHUTE, u0: JOIN_U },
  1200: { id: 1200, name: '1,200m', note: '맞은편 직선 출발', prefix: null, u0: FINISH_U - 1200 + OUTER_LAP },
  1800: { id: 1800, name: '1,800m', note: '결승선 앞 출발 · 1바퀴', prefix: null, u0: FINISH_U },
};

export function coursePoint(course, s, lane = 0, out = {}) {
  if (course.prefix && s < course.prefix.len) return segPoint(course.prefix, s, lane, out);
  const u = course.u0 + s - (course.prefix ? course.prefix.len : 0);
  return loopPoint(OUTER, u, lane, out);
}
export function courseCurveR(course, s) {
  if (course.prefix && s < course.prefix.len) return 0;
  return loopCurveR(OUTER, course.u0 + s - (course.prefix ? course.prefix.len : 0));
}
// 외주로 루프 위치 u의 트랙 폭(결승 직선 30m)
export function outerWidth(u) {
  u = ((u % OUTER_LAP) + OUTER_LAP) % OUTER_LAP;
  if (u <= STRAIGHT) return HOME_W;
  const back = 50; // 4코너 끝·1코너 시작 부근 폭 변화 구간
  if (u > OUTER_LAP - back) return TRACK_W + (HOME_W - TRACK_W) * (u - (OUTER_LAP - back)) / back;
  if (u < STRAIGHT + back) return HOME_W - (HOME_W - TRACK_W) * (u - STRAIGHT) / back;
  return TRACK_W;
}
