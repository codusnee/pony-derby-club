// 경주 진행 주체: 로컬(브라우저 시뮬레이션) 또는 원격(서버 스냅샷)
import { Race, DT } from '../shared/sim.js';
import { api } from './net.js';

const unpack = a => ({ p: a[0], lane: a[1], v: a[2], st: a[3], surge: a[4], combo: a[5], fin: a[6], place: a[7] });

export class LocalHost {
  constructor({ distance, seed, entrants = [], me = -1 }) {
    this.race = new Race({ distance, seed, entrants }); this.me = me; this.acc = 0;
    this.prev = this.race.horses.map(h => [h.p, h.lane]);
    this.names = this.race.horses.map(h => h.name); this.humans = this.race.horses.map(h => h.human);
    this.distance = this.race.D;
  }
  update(dt) {
    this.acc += Math.min(dt, 0.25);
    while (this.acc >= DT && !this.race.done) { this.prev = this.race.horses.map(h => [h.p, h.lane]); this.race.step(); this.acc -= DT }
  }
  get t() { return this.race.t + (this.race.done ? 0 : this.acc) }
  get beatT() { return this.t }
  get done() { return this.race.done }
  horses() {
    const k = this.acc / DT;
    return this.race.horses.map((h, i) => ({ p: this.prev[i][0] + (h.p - this.prev[i][0]) * k, lane: this.prev[i][1] + (h.lane - this.prev[i][1]) * k, v: h.v, st: h.st, stMax: h.stMax, surge: h.surge > 0, combo: h.combo, fin: h.fin, place: h.place }));
  }
  async tap() { return this.race.tap(this.me) }
  steer(d) { this.race.steer(this.me, d) }
  order() { return this.race.order.map(h => ({ gate: h.i, name: h.name, human: h.human, fin: h.fin })) }
}

export class RemoteHost {
  constructor(room) {
    this.me = room.gate; this.distance = room.distance; this.names = room.names; this.humans = room.humans;
    this.snaps = []; this.offset = null; this.renderT = null; this.result = null; this.room = room;
    this.ingest(room);
  }
  ingest(room) {
    this.room = room;
    if (room.snap) {
      const s = room.snap, now = performance.now() / 1000;
      if (!this.snaps.length || s.tick > this.snaps[this.snaps.length - 1].tick) this.snaps.push({ ...s, h: s.h.map(unpack) });
      if (this.snaps.length > 40) this.snaps.shift();
      // 서버 경주 시각 추정 = 서버가 알려 준 현재 경주 시각 + 받은 뒤 지난 시간
      const off = (room.raceTime ?? s.t) - now;
      this.offset = this.offset === null ? off : Math.max(off, this.offset + (off - this.offset) * 0.1);
      if (this.offset - off > 0.5) this.offset = off; // 크게 어긋나면 맞춤
    }
    if (room.result) this.result = room.result;
  }
  get serverT() { return performance.now() / 1000 + (this.offset ?? 0) }
  update(dt) {
    const target = this.serverT - 0.14;
    this.renderT = this.renderT === null ? target : this.renderT + dt + (target - this.renderT - dt) * 0.1;
  }
  get t() { return this.renderT ?? -3 }
  get beatT() { return this.serverT }
  get done() { return !!this.result && this.t > (this.lastFinish() ?? 0) + 1.5 }
  lastFinish() { const s = this.snaps[this.snaps.length - 1]; return s ? Math.max(...s.h.map(h => h.fin ?? -1)) : null }
  horses() {
    const S = this.snaps; if (!S.length) return [];
    let a = S[0], b = S[0];
    for (let i = 0; i < S.length; i++) { if (S[i].t <= this.t) a = S[i]; if (S[i].t >= this.t) { b = S[i]; break } b = S[i] }
    const k = b.t > a.t ? Math.min(1, Math.max(0, (this.t - a.t) / (b.t - a.t))) : 0;
    const ext = this.t > b.t ? Math.min(0.3, this.t - b.t) : 0; // 스냅샷이 늦으면 잠깐 외삽
    // 결승 기록은 화면 시각이 그 시각을 지난 뒤에만 보여 줌
    return a.h.map((h, i) => { const g = b.h[i], fin = g.fin != null && this.t >= g.fin ? g.fin : null; return { ...g, fin, place: fin != null ? g.place : 0, p: h.p + (g.p - h.p) * k + g.v * ext, lane: h.lane + (g.lane - h.lane) * k, stMax: 100 } });
  }
  async tap() { const r = await api('tap', { at: this.serverT }); if (r.room) this.ingest(r.room); return r.tap }
  steer(d) { api('steer', { dir: d }).then(r => r.room && this.ingest(r.room)) }
  order() { return this.result ? this.result.order : [] }
}
