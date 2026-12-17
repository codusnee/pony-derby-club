// 포니더비클럽 게임 서버 로직 (HTTP와 분리해서 테스트 가능)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Race, DT, GATES, COUNTDOWN, estimateOdds, makeField } from '../src/shared/sim.js';

export const STAKES = [0, 10, 20, 50, 100];
export const DISTANCES = [1000, 1200, 1800];
const START_COINS = 100, SOLO_PRIZE = 10, MAX_PLAYERS = GATES;

export class Fail extends Error {}
const need = (ok, msg) => { if (!ok) throw new Fail(msg) };
const cleanName = n => String(n || '').replace(/[\u0000-\u001f<>&"']/g, '').trim().slice(0, 8);

export function createClub({ dataDir, now = () => Date.now(), secret }) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'wallets.json');
  const state = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { wallets: {}, escrow: {} };
  state.wallets ||= {}; state.escrow ||= {};
  // 비밀키: 환경변수 → 저장된 키 → 새로 생성
  if (!secret) {
    const kf = path.join(dataDir, 'secret.key');
    if (fs.existsSync(kf)) secret = fs.readFileSync(kf, 'utf8').trim();
    else { secret = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(kf, secret, { mode: 0o600 }) }
  }
  // 서버가 중간에 꺼졌던 경주의 예치금은 돌려줌
  for (const [id, v] of Object.entries(state.escrow)) if (state.wallets[id]) state.wallets[id].coins += v;
  state.escrow = {};
  let dirty = true;
  function save() { dirty = true }
  function flush() {
    if (!dirty) return; dirty = false;
    fs.writeFileSync(file + '.tmp', JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
  }
  flush();

  const sign = (id, coins, ver) => crypto.createHmac('sha256', secret).update(`${id}|${coins}|${ver}`).digest('hex').slice(0, 32);
  function receipt(id) { const w = state.wallets[id]; return `${id}.${w.coins}.${w.ver}.${sign(id, w.coins, w.ver)}` }

  // 지갑 식별: 쿠키 id. 서버 저장소가 초기화된 무료 호스팅을 위해 서명된 영수증으로 복구 허용
  function account(id, rec) {
    if (id && state.wallets[id]) return id;
    if (rec) {
      const [rid, c, v, sig] = String(rec).split('.');
      if (/^[a-f0-9]{48}$/.test(rid) && !state.wallets[rid] && sig === sign(rid, +c, +v) && Number.isSafeInteger(+c) && +c >= 0) {
        state.wallets[rid] = { coins: +c, ver: +v, name: '' }; save(); return rid;
      }
    }
    id = crypto.randomBytes(24).toString('hex');
    state.wallets[id] = { coins: START_COINS, ver: 0, name: '' }; save();
    return id;
  }
  function pay(id, n) { const w = state.wallets[id]; w.coins += n; w.ver++; save() }

  const rooms = new Map(), member = new Map(), cards = new Map();

  function newCode() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let c; do { c = Array.from(crypto.randomBytes(5), b => abc[b % abc.length]).join('') } while (rooms.has(c));
    return c;
  }
  function removeRoom(r) { for (const p of r.players) if (member.get(p.id) === r) member.delete(p.id); rooms.delete(r.code) }

  function startRace(r) {
    const humans = r.players;
    if (r.stake) {
      for (const p of humans) need(state.wallets[p.id].coins >= r.stake, `${p.name || '친구'}의 코인이 부족해.`);
      for (const p of humans) { pay(p.id, -r.stake); state.escrow[p.id] = (state.escrow[p.id] || 0) + r.stake }
    }
    // 게이트는 무작위 배정 (실제 경마의 추첨처럼)
    const seed = crypto.randomBytes(4).readUInt32LE();
    const gates = [...Array(GATES).keys()];
    for (let i = gates.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [gates[i], gates[j]] = [gates[j], gates[i]] }
    humans.forEach((p, k) => p.gate = gates[k]);
    const entrants = Array.from({ length: GATES }, () => ({}));
    for (const p of humans) entrants[p.gate] = { human: true, name: p.name };
    r.race = new Race({ distance: r.distance, seed, entrants });
    r.seed = seed; r.startAt = now() + 1200; r.phase = 'run'; save(); flush(); // 화면 준비 시간 1.2초
  }
  function advance(r) {
    if (r.phase !== 'run') return;
    const target = Math.max(0, Math.floor((now() - r.startAt) / 1000 / DT));
    while (r.race.tick < target && !r.race.done) r.race.step();
    if (r.race.done) settle(r);
  }
  function settle(r) {
    if (r.phase !== 'run') return;
    const race = r.race, humans = r.players.map(p => ({ p, h: race.horses[p.gate] }));
    humans.sort((a, b) => (a.h.fin ?? 1e9) - (b.h.fin ?? 1e9));
    const best = humans[0].h.fin;
    const winners = humans.filter(x => Math.abs((x.h.fin ?? 1e9) - best) < 1e-6);
    const pot = r.stake * r.players.length;
    const payout = {};
    for (const p of r.players) { delete state.escrow[p.id]; payout[p.id] = 0 }
    if (r.solo) { if (humans[0].h.place === 1) payout[humans[0].p.id] = SOLO_PRIZE }
    else if (pot) {
      const share = Math.floor(pot / winners.length);
      for (const w of winners) payout[w.p.id] = share;
      // 나누어 떨어지지 않는 1코인은 앞 게이트부터
      let rest = pot - share * winners.length;
      for (const w of winners.sort((a, b) => a.p.gate - b.p.gate)) if (rest-- > 0) payout[w.p.id]++;
    }
    for (const [id, n] of Object.entries(payout)) if (n) pay(id, n);
    r.result = {
      order: race.order.map(h => ({ gate: h.i, name: h.name, human: h.human, fin: +h.fin.toFixed(3) })),
      payout: r.players.map(p => ({ gate: p.gate, name: p.name, change: payout[p.id] - (r.solo ? 0 : r.stake) })),
      pot, winners: winners.map(w => w.p.gate),
    };
    r.phase = 'done'; r.doneAt = now(); save(); flush();
  }
  function clean() {
    const t = now();
    for (const r of rooms.values()) {
      advance(r);
      if (r.phase === 'done' && t - r.doneAt > 5 * 60e3) removeRoom(r);
      if (r.phase === 'lobby' && t - r.touched > 15 * 60e3) removeRoom(r);
      if (r.phase === 'lobby') for (const p of r.players.slice()) if (t - p.seen > 20e3) leave(p.id, r);
    }
    for (const [id, c] of cards) if (t - c.at > 10 * 60e3) cards.delete(id);
    flush();
  }
  function leave(id, r) {
    r.players = r.players.filter(p => p.id !== id); member.delete(id);
    if (!r.players.length) removeRoom(r); else { r.host = r.players[0].id; r.players.forEach(p => p.ready = false) }
  }

  function view(id) {
    const r = member.get(id), w = state.wallets[id];
    const out = { coins: w.coins, name: w.name, receipt: receipt(id) };
    if (!r) return out;
    const me = r.players.find(p => p.id === id);
    out.room = {
      code: r.code, solo: !!r.solo, stake: r.stake, distance: r.distance, phase: r.phase, host: r.host === id,
      players: r.players.map(p => ({ name: p.name, ready: p.ready, gate: r.phase === 'lobby' ? null : p.gate, me: p.id === id })),
      gate: r.phase === 'lobby' ? null : me.gate,
    };
    if (r.race) {
      out.room.seed = r.seed;
      out.room.names = r.race.horses.map(h => h.name);
      out.room.humans = r.race.horses.map(h => h.human);
      out.room.looks = r.race.horses.map(h => { const p = r.players.find(q => q.gate === h.i); return p ? p.look : null });
      out.room.snap = r.race.snapshot();
      out.room.raceTime = (now() - r.startAt) / 1000 - COUNTDOWN; // 지금 경주 시각 (출발 전은 음수)
    }
    if (r.result) out.room.result = r.result;
    return out;
  }

  function act(id, op, a = {}) {
    clean();
    const w = state.wallets[id];
    let r = member.get(id);
    if (r) { const me = r.players.find(p => p.id === id); if (me) me.seen = now(); r.touched = now() }
    switch (op) {
      case 'state': break;
      case 'name': w.name = cleanName(a.name); save(); break;
      case 'create': case 'join': case 'solo': {
        need(!r || r.phase === 'done', '이미 참가 중인 방이 있어.');
        if (r) leave(id, r);
        const name = cleanName(a.name) || w.name || '기수';
        w.name = name;
        if (op === 'join') {
          r = rooms.get(String(a.code || '').trim().toUpperCase());
          need(r && !r.solo && r.phase === 'lobby', '입장할 수 없는 방 코드야.');
          need(r.players.length < MAX_PLAYERS, '방이 가득 찼어. (최대 8명)');
          need(w.coins >= r.stake, '참가 코인이 부족해.');
        } else {
          const stake = op === 'solo' ? 0 : Number(a.stake), distance = Number(a.distance);
          need(STAKES.includes(stake), '참가 코인을 다시 골라줘.');
          need(DISTANCES.includes(distance), '경주 거리를 다시 골라줘.');
          need(w.coins >= stake, '참가 코인이 부족해.');
          r = { code: newCode(), stake, distance, players: [], phase: 'lobby', host: id, created: now(), touched: now(), solo: op === 'solo' };
          rooms.set(r.code, r);
        }
        r.players.push({ id, name, look: a.look === 1 ? 1 : 0, ready: false, gate: null, seen: now() });
        r.players.forEach(p => p.ready = false);
        member.set(id, r);
        if (op === 'solo') startRace(r);
        break;
      }
      case 'ready': {
        need(r && r.phase === 'lobby', '대기 중인 방이 없어.');
        const me = r.players.find(p => p.id === id);
        me.ready = a.on !== false;
        if (r.players.length >= 2 && r.players.every(p => p.ready)) startRace(r);
        break;
      }
      case 'tap': {
        if (r?.phase === 'run') { advance(r); const me = r.players.find(p => p.id === id); const res = r.race.tap(me.gate, Number(a.at)); return { ...view(id), tap: res } }
        break;
      }
      case 'steer': {
        if (r?.phase === 'run') { advance(r); const me = r.players.find(p => p.id === id); r.race.steer(me.gate, Number(a.dir) || 0) }
        break;
      }
      case 'again': {
        // 같은 방에서 한 판 더 (남아 있는 친구들 그대로)
        need(r && r.phase === 'done' && !r.solo, '다시 할 수 있는 방이 없어.');
        Object.assign(r, { phase: 'lobby', race: null, result: null, seed: null, touched: now() });
        r.players.forEach(p => { p.ready = false; p.gate = null; p.seen = now() });
        break;
      }
      case 'leave': {
        if (r) { need(r.phase !== 'run', '경주 중에는 나갈 수 없어. 기본 속도로 완주해.'); leave(id, r) }
        break;
      }
      // 우승마 맞히기: 출전표(배당) → 예측
      case 'card': {
        const distance = Number(a.distance);
        need(DISTANCES.includes(distance), '경주 거리를 다시 골라줘.');
        const seed = crypto.randomBytes(4).readUInt32LE();
        const odds = estimateOdds(seed, distance);
        cards.set(id, { seed, distance, odds, at: now() });
        return { ...view(id), card: { seed, distance, odds, field: makeField(seed).map(f => ({ name: f.name, style: f.style })) } };
      }
      case 'predict': {
        const c = cards.get(id);
        need(c && c.seed === Number(a.seed), '출전표가 바뀌었어. 다시 골라줘.');
        const pick = Number(a.pick), stake = Number(a.stake);
        need(Number.isInteger(pick) && pick >= 0 && pick < GATES, '말을 골라줘.');
        need([0, 10, 20, 50].includes(stake) && w.coins >= stake, '코인이 부족해.');
        cards.delete(id);
        const race = new Race({ distance: c.distance, seed: c.seed });
        while (!race.done) race.step();
        const win = race.order[0].i === pick;
        const gain = win ? Math.floor(stake * c.odds[pick]) - stake : -stake;
        if (gain) pay(id, gain);
        flush();
        return { ...view(id), prediction: { seed: c.seed, distance: c.distance, pick, stake, odds: c.odds[pick], winner: race.order[0].i, gain } };
      }
      case 'refill': {
        need(w.coins < 10, '코인이 아직 남아 있어.');
        need(!w.refillAt || now() - w.refillAt > 10 * 60e3, '지원금은 10분에 한 번 받을 수 있어.');
        w.refillAt = now(); pay(id, 50 - w.coins); break;
      }
      default: throw new Fail('알 수 없는 요청');
    }
    return view(id);
  }
  return { account, act, clean, flush, rooms, state };
}
