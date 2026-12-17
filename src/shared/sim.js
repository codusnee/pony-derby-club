// 경주 시뮬레이션: 브라우저(싱글·예측)와 서버(친구전)가 같은 코드를 사용
// 결정론적: 고정 틱, 정수 난수, 삼각함수 없음
import { COURSES, courseCurveR } from './track.js';

export const DT = 1 / 30;
export const GATES = 8;
export const COUNTDOWN = 3;
export const BEAT = 1.2;
export const GREEN = 0.72;
export const LANE_STEP = 1.35;
export const SURGE_COST = 10;
export let HUMAN_SPEED = 0.6;
export const setHumanSpeed = v => HUMAN_SPEED = v;
export const LANE_MIN = 0.6, LANE_MAX = 15;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function beat(t) { const m = ((t % BEAT) + BEAT) % BEAT; return 1 - Math.abs(m / (BEAT / 2) - 1) }

export const HORSE_NAMES = ['숲속바람', '하늘번개', '모래요정', '럭키스타', '해피질주', '바위천둥', '은빛갈기', '새벽질풍', '벚꽃레이디', '한강포니', '구름발굽', '노을스퍼트'];
const STYLES = ['선행', '선입', '추입'];

// 출전마 능력치 생성
export function makeField(seed, count = GATES) {
  const r = rng(seed ^ 0x9e3779b9);
  const names = HORSE_NAMES.slice();
  for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [names[i], names[j]] = [names[j], names[i]] }
  return Array.from({ length: count }, (_, i) => ({
    name: names[i],
    speed: -0.2 + r() * 0.4,
    stamina: 86 + Math.floor(r() * 26),
    style: Math.floor(r() * 3),
    skill: 0.42 + r() * 0.4,
    kick: 0.55 + r() * 0.25,
  }));
}
export const styleName = s => STYLES[s];

export class Race {
  // entrants: 길이 8 배열. human:true면 사람이 조종, 아니면 AI
  constructor({ distance = 1200, seed = 1, entrants = [] }) {
    this.course = COURSES[distance] || COURSES[1200];
    this.D = this.course.id;
    this.seed = seed;
    this.rand = rng(seed);
    this.field = makeField(seed);
    this.t = -COUNTDOWN;
    this.tick = 0;
    this.done = false;
    this.order = [];
    this.horses = this.field.map((f0, i) => {
      let f = f0;
      const e = entrants[i] || {};
      // 사람 기수의 말은 모두 같은 능력치 (친구전 공정성)
      if (e.human) f = { ...f, speed: HUMAN_SPEED, stamina: 100, style: 1, skill: 0, kick: 0.7 };
      return {
        i, human: !!e.human, name: e.name || f.name, f,
        p: 0, lane: 0.9 + i * LANE_STEP, target: 0.9 + i * LANE_STEP, v: 0,
        st: f.stamina, stMax: f.stamina, surge: 0, slow: 0, combo: 0, lastTap: -9,
        fin: null, place: 0, taps: 0, good: 0, aiNext: 0,
      };
    });
  }
  // 사람 입력
  // at: 입력한 순간의 경주 시각 (온라인 지연 보정용, 최대 0.35초 이전까지 인정)
  tap(i, at = this.t) {
    const h = this.horses[i];
    at = Math.min(this.t, Math.max(this.t - 0.35, Number.isFinite(at) ? at : this.t));
    if (!h || at < 0 || h.fin !== null || at - h.lastTap < 0.4) return null;
    h.lastTap = at; h.taps++;
    if (beat(at) >= GREEN) {
      if (h.st < SURGE_COST) { h.combo = 0; return 'tired' }
      h.combo = Math.min(h.combo + 1, 9); h.good++;
      h.surge = 0.92; h.st = Math.max(0, h.st - SURGE_COST);
      return 'good';
    }
    h.combo = 0; h.slow = 0.2; h.st = Math.max(0, h.st - 1);
    return 'miss';
  }
  steer(i, dir) {
    const h = this.horses[i];
    if (!h || h.fin !== null) return;
    h.target = Math.min(LANE_MAX, Math.max(LANE_MIN, h.target + Math.sign(dir) * LANE_STEP));
  }
  ai(h) {
    const prog = h.p / this.D, f = h.f, b = beat(this.t);
    // 주행 습성: 선행은 초반, 추입은 막판에 힘을 씀
    let want = 0;
    if (f.style === 0) want = prog < 0.45 ? 0.55 : prog > f.kick ? 0.8 : 0.25;
    else if (f.style === 1) want = prog < 0.3 ? 0.3 : prog > f.kick ? 0.9 : 0.35;
    else want = prog < f.kick ? 0.18 : 1;
    if (h.st < 30 && prog < 0.8) want *= 0.25;
    if (this.t >= h.aiNext && b > 0.55) {
      h.aiNext = this.t + BEAT * 0.6;
      if (this.rand() < want) {
        // 정확도에 따라 초록 구간에서 누름
        if (this.rand() < f.skill) h.wantTap = true; else this.tap(h.i);
      }
    }
    if (h.wantTap && b >= GREEN + 0.04) { h.wantTap = false; this.tap(h.i) }
    // 진로: 안쪽 선호, 막히면 바깥으로
    const ahead = this.blocker(h, 3.2);
    if (ahead) h.target = Math.min(LANE_MAX, ahead.lane + LANE_STEP * 1.05);
    else if (!this.sideBusy(h, -LANE_STEP)) h.target = Math.max(LANE_MIN + 0.2 + f.style * 0.6, h.lane - LANE_STEP);
  }
  blocker(h, gap) {
    let best = null;
    for (const o of this.horses) {
      if (o === h || o.fin !== null && h.fin === null && o.p > this.D) continue;
      const d = o.p - h.p;
      if (d > 0 && d < gap && Math.abs(o.lane - h.lane) < 1.05 && (!best || d < best.p - h.p)) best = o;
    }
    return best;
  }
  sideBusy(h, dl) {
    const lane = h.lane + dl;
    for (const o of this.horses) if (o !== h && Math.abs(o.p - h.p) < 2.6 && Math.abs(o.lane - lane) < 1.05) return true;
    return false;
  }
  step() {
    if (this.done) return;
    this.tick++;
    this.t = -COUNTDOWN + this.tick * DT;
    if (this.t < 0) return;
    for (const h of this.horses) {
      if (h.fin !== null) continue;
      if (!h.human) this.ai(h);
      else {
        // 사람 말 보조: 바로 앞이 막히면 바깥으로 비켜 감
        const b = this.blocker(h, 2.4);
        if (b && Math.abs(h.target - h.lane) < 0.2) h.target = Math.min(LANE_MAX, b.lane + LANE_STEP * 1.05);
      }
    }
    const pace = Math.min(1, this.t / 2.4);
    const vel = this.horses.map(h => {
      const f = h.f;
      let v = 23.6 + f.speed;
      if (h.fin !== null) return Math.max(9, h.v - 4 * DT);
      if (h.st < 20) v -= (20 - h.st) / 20 * 1.5;
      if (h.surge > 0) v += (this.D - h.p < 400 ? 5.2 : 3.0) + Math.min(h.combo, 5) * 0.12;
      if (h.slow > 0) v -= 0.8;
      const prog = h.p / this.D;
      if (f.style === 0 && prog < 0.5) v += 0.2;
      if (f.style === 2) v += prog < 0.5 ? -0.35 : prog > f.kick ? 0.75 : 0;
      // 뒤따르면 바람막이 효과
      const front = this.blocker(h, 5);
      if (front && front.p - h.p > 1.6) v += 0.6;
      v *= 0.35 + 0.65 * pace;
      return v;
    });
    // 앞말에 막히면 추월 불가
    this.horses.forEach((h, k) => {
      if (h.fin !== null) return;
      const b = this.blocker(h, 1.7);
      if (b) vel[k] = Math.min(vel[k], vel[b.i] * 0.98);
    });
    for (const h of this.horses) {
      const v = vel[h.i];
      h.v = h.v + (v - h.v) * Math.min(1, DT * 3);
      const R = courseCurveR(this.course, h.p);
      const k = R ? R / (R + h.lane) : 1;
      const prev = h.p;
      h.p += h.v * k * DT;
      // 차로 변경 (옆에 말이 있으면 대기)
      const dl = h.target - h.lane;
      if (Math.abs(dl) > 0.01) {
        const move = Math.sign(dl) * Math.min(Math.abs(dl), 3 * DT);
        if (!this.sideBusy(h, Math.sign(dl) * 0.9)) h.lane += move;
        else if (h.human) h.target = h.lane;
      }
      if (h.surge > 0) h.surge -= DT;
      if (h.slow > 0) h.slow -= DT;
      if (h.surge <= 0 && h.fin === null) h.st = Math.min(h.stMax, h.st + 0.8 * DT);
      if (h.fin === null && h.p >= this.D) {
        h.fin = this.t - DT * (h.p - this.D) / Math.max(1e-6, h.p - prev);
        this.order.push(h);
      }
    }
    if (this.order.length) {
      this.order.sort((a, b) => a.fin - b.fin);
      this.order.forEach((h, n) => h.place = n + 1);
    }
    const first = this.order[0];
    if (this.order.length === this.horses.length || first && this.t - first.fin > 14) this.done = true;
  }
  // 진행 중 순위(결승 통과 순 + 거리 순)
  standings() {
    const rest = this.horses.filter(h => h.fin === null).sort((a, b) => b.p - a.p);
    return [...this.order, ...rest];
  }
  snapshot() {
    return {
      t: +this.t.toFixed(3), tick: this.tick, D: this.D, done: this.done,
      h: this.horses.map(h => [+h.p.toFixed(2), +h.lane.toFixed(2), +h.v.toFixed(2), Math.round(h.st), h.surge > 0 ? 1 : 0, h.combo, h.fin === null ? null : +h.fin.toFixed(3), h.place]),
    };
  }
}

// 승률 추정 → 단승 배당 (환급률 80%)
export function estimateOdds(seed, distance, runs = 80) {
  const wins = new Array(GATES).fill(0);
  const field = makeField(seed);
  for (let n = 0; n < runs; n++) {
    const r = new Race({ distance, seed: (seed * 7919 + n * 104729 + 1) >>> 0 });
    r.field.forEach((f, i) => Object.assign(f, field[i]));
    r.horses.forEach((h, i) => { h.f = r.field[i]; h.st = h.stMax = field[i].stamina; h.name = field[i].name });
    while (!r.done && !r.order.length) r.step();
    wins[r.order[0].i]++;
  }
  return wins.map(w => Math.max(1.2, Math.min(60, Math.round(0.8 / ((w + 0.5) / (runs + 4)) * 10) / 10)));
}
