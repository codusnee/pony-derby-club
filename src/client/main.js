// 포니더비클럽
import * as THREE from 'three';
import { buildWorld, placeGate, GATE_COLORS } from './world.js';
import { HorseView, loadSprites, preloadLooks, lookThumb, LOOKS, ORIGINAL, NAME_LOOKS, STAND_SRC } from './horses.js';
import { HORSE_NAMES } from '../shared/sim.js';
import { COURSES, coursePoint, OUTER, loopPoint, OUTER_LAP, CHUTE, segPoint } from '../shared/track.js';
import { beat, GREEN, GATES, makeField, estimateOdds, styleName, SURGE_COST } from '../shared/sim.js';
import { LocalHost, RemoteHost } from './hosts.js';
import { api, detect } from './net.js';
import * as sfx from './audio.js';
import logoSrc from '../../assets/logo.webp';

const $ = id => document.getElementById(id);
const game = $('game'), canvas = $('view');
let online = false;

// ── 렌더러 ──
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
const world = buildWorld(renderer), scene = world.scene;
const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 9000);
const tvCam = new THREE.PerspectiveCamera(16, world.screen.aspect, 1, 4000);
function resize() {
  const w = game.clientWidth, h = game.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// ── 화면 전환 ──
const screens = ['title', 'setup', 'card', 'friends', 'hud', 'result'];
let screen = 'title';
function show(name) {
  screen = name;
  for (const s of screens) $(s).classList.toggle('on', s === name);
  $('back').style.display = ['setup', 'card', 'friends'].includes(name) ? 'block' : 'none';
  $('camBtn').hidden = name !== 'hud';
}

// ── 지갑 ──
let coins = 100;
const LKEY = 'pdc_coins';
function loadLocal() { try { const v = +localStorage.getItem(LKEY); if (localStorage.getItem(LKEY) !== null && Number.isSafeInteger(v) && v >= 0) coins = v } catch { } }
function setCoins(n) { coins = n; if (!online) try { localStorage.setItem(LKEY, String(n)) } catch { } $('coins').lastChild.textContent = coins }

// ── 경주 세션 ──
let session = null; // {host, kind, course, views, me, pick, ...}
let camMode = 'chase';
const pt = {}, camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let toastT = 0, lastBeatTick = -1, hoofT = 0;

function toast(text, color = '#fff') { const t = $('toast'); t.textContent = text; t.style.color = color; t.style.opacity = 1; toastT = 0.9 }

function startSession({ host, kind, me = -1, pick = -1, looks, prediction = null, stake = 0 }) {
  endSession();
  const course = COURSES[host.distance];
  placeGate(world.gate, course);
  const views = host.names.map((n, i) => new HorseView(scene, i, looks?.[i] ?? LOOKS[i], n, i === me));
  session = { host, kind, course, views, me, pick, prediction, stake, started: false, finished: false, lastP: new Array(GATES).fill(0), shown: false };
  camMode = me >= 0 ? 'chase' : 'tv';
  $('controls').style.display = me >= 0 ? 'flex' : 'none';
  $('keys').style.display = me >= 0 ? 'block' : 'none';
  $('keys').textContent = me >= 0 ? 'Space 질주 · ←/→ 진로 · C 카메라' : 'C 카메라';
  $('watchPick').hidden = pick < 0;
  if (pick >= 0) $('watchPick').innerHTML = `내 선택: <span class="no" style="background:${GATE_COLORS[pick]};color:${pick === 0 || pick === 4 ? '#222' : '#fff'}">${pick + 1}</span> ${host.names[pick]}`;
  camPos.set(0, 0, 0);
  show('hud'); sfx.fanfare(); sfx.crowd(0.35);
  drawMinimapBase();
}
function endSession() {
  if (!session) return;
  for (const v of session.views) v.dispose(scene);
  session = null; sfx.crowd(0.15);
}

// ── 입력 ──
async function dash() {
  if (!session || session.me < 0 || screen !== 'hud') return;
  sfx.unlock();
  const res = await session.host.tap();
  const h = session.host.horses()[session.me];
  $('dash').classList.remove('hot'); void $('dash').offsetWidth; $('dash').classList.add('hot');
  if (res === 'good') { sfx.tone(880 + Math.min(h?.combo || 0, 5) * 80, 0.12, 'triangle', 0.09); toast(h?.combo > 1 ? `좋아! 콤보 ${h.combo}` : '좋아!', '#ffe27a') }
  else if (res === 'miss') { sfx.tone(180, 0.15, 'sawtooth', 0.05); toast('박자가 안 맞아', '#ffb3a6') }
  else if (res === 'tired') { sfx.tone(140, 0.2, 'sine', 0.06); toast('말이 지쳤어… 숨 고르기', '#c9d8ff') }
}
function steer(d) { if (session && session.me >= 0 && screen === 'hud') session.host.steer(d) }
$('dash').addEventListener('pointerdown', e => { e.preventDefault(); dash() });
$('inBtn').addEventListener('pointerdown', e => { e.preventDefault(); steer(-1) });
$('outBtn').addEventListener('pointerdown', e => { e.preventDefault(); steer(1) });
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (helpOpen) { if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); $('helpClose').onclick() } return }
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) dash() }
  else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); steer(-1) }
  else if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); steer(1) }
  else if (e.code === 'KeyC' && session) cycleCam();
});
function cycleCam() {
  const order = session.me >= 0 ? ['chase', 'tv', 'top'] : ['tv', 'chase', 'top'];
  camMode = order[(order.indexOf(camMode) + 1) % order.length];
  toast({ chase: '추적 시점', tv: '중계 시점', top: '전체 시점' }[camMode]);
}
$('camBtn').onclick = () => session && cycleCam();
$('mute').onclick = () => { sfx.unlock(); sfx.setMuted(!sfx.isMuted()); $('mute').textContent = sfx.isMuted() ? '소리 끔' : '소리 켬' };
$('back').onclick = () => { leaveFriends(); show('title') };
$('home').onclick = () => { leaveFriends(); endSession(); show('title') };

// ── 도움말 ──
const HELP = {
  title: ['포니더비클럽 안내', [
    ['직접 경주', '8마리 중 한 마리에 타서 직접 달려요. <b>1등 하면 10코인</b>을 받아요.'],
    ['우승마 맞히기', '출전표를 보고 1등할 말을 골라 코인을 걸어요. 맞히면 <b>건 코인 × 배당</b>을 받아요.'],
    ['친구전', '친구들(최대 8명)과 같은 코인을 걸고 직접 달려요. <b>사람 중 가장 먼저 들어온 기수가 판돈을 모두</b> 가져가요.'],
    ['코인', '게임 안에서만 쓰는 코인이에요. 처음에 100코인으로 시작해요.'],
  ]],
  race: ['달리는 법', [
    ['질주 (Space)', '박자 막대의 하얀 표시가 <b>초록 칸</b>에 왔을 때 누르면 잠깐 빨라져요. 초록 칸이 아닐 때 누르면 오히려 손해예요.'],
    ['콤보', '연속으로 맞히면 콤보가 쌓여서 조금 더 빨라져요.'],
    ['체력', '질주할 때마다 체력이 줄어요. 모자라면 질주가 안 되고, 바닥나면 말이 지쳐서 느려져요. 그냥 달리면 천천히 차요.'],
    ['막판 스퍼트', '<b>결승 직선(마지막 400m)</b>에서는 질주 효과가 훨씬 커요. 초반에 다 쓰지 말고 아껴 두세요!<div class="ex">팁: 초반엔 가끔만 누르고, 남은 거리 400m부터 박자마다 누르기</div>'],
    ['진로 (← →)', '곡선에서는 <b>안쪽</b>이 달리는 거리가 짧아요. 앞에 말이 막고 있으면 추월이 안 되니 <b>바깥</b>으로 빠져서 지나가요.'],
    ['카메라 (C)', '추적 → 중계 → 전체 시점으로 바뀌어요.'],
  ]],
  card: ['우승마 맞히기 규칙', [
    ['단승', '<b>1등으로 들어올 말 한 마리</b>를 맞히는 방식이에요. 2등은 인정되지 않아요.'],
    ['배당', '맞히면 <b>건 코인 × 배당</b>을 받아요. 틀리면 건 코인을 잃어요.<div class="ex">예) 10코인을 4.3배 말에 걸고 맞히면 43코인을 받아요 (+33)</div>'],
    ['배당 읽기', '배당이 <b>낮을수록 이길 가능성이 높은 인기마</b>, 높을수록 이기기 어렵지만 맞히면 크게 받는 말이에요.'],
    ['주행 습성', '<b>선행</b>: 처음부터 앞에서 달려요.<br><b>선입</b>: 앞쪽 무리 뒤를 따라가다 치고 나와요.<br><b>추입</b>: 뒤에 있다가 막판에 몰아쳐요.'],
    ['무료', '코인 없이 응원만 하고 싶으면 "무료"를 고르세요.'],
  ]],
  friends: ['친구전 규칙', [
    ['방 만들기', '참가 코인과 거리를 고르고 방을 만들면 <b>방 코드 5자리</b>가 나와요. 친구에게 알려 주세요.'],
    ['입장', '친구는 "방 코드로 들어가기"에 코드를 넣어요. 2명부터 8명까지 함께할 수 있어요.'],
    ['출발', '모두 <b>준비</b>를 누르면 게이트를 추첨하고 출발해요. 빈 게이트는 AI 말이 달려요.'],
    ['판돈', '모두 같은 코인을 내고, <b>사람 중 가장 먼저 들어온 기수가 전부</b> 가져가요. 동시에 들어오면 나눠 가져요.<div class="ex">예) 3명이 20코인씩 → 판돈 60코인 → 1등 기수 +40, 나머지 -20</div>'],
    ['공정', '사람이 타는 말은 모두 능력치가 똑같아요. 박자·체력 관리·진로 실력으로 승부해요.'],
    ['연결', '친구전은 서버 주소로 접속해야 해요. 경주 중 연결이 끊겨도 말은 기본 속도로 완주해요.'],
  ]],
};
let helpOpen = false;
function openHelp(key) {
  key ||= ({ title: 'title', setup: 'race', hud: 'race', card: 'card', friends: 'friends', result: 'title' })[screen] || 'title';
  const [t, items] = HELP[key];
  $('helpTitle').textContent = t;
  $('helpBody').innerHTML = items.map(([k, v]) => `<div class="item"><span class="k">${k}</span><span>${v}</span></div>`).join('');
  $('help').classList.add('on'); helpOpen = true;
}
function firstHelp(key) { try { if (!localStorage.getItem('pdc_help_' + key)) { localStorage.setItem('pdc_help_' + key, 1); openHelp(key) } } catch { } }
$('helpBtn').onclick = () => openHelp();
$('helpClose').onclick = () => { $('help').classList.remove('on'); helpOpen = false };
$('help').onclick = e => { if (e.target.id === 'help') $('helpClose').onclick() };
for (const b of document.querySelectorAll('[data-help]')) b.onclick = () => openHelp(b.dataset.help);

// ── 거리 선택 버튼 ──
let soloDist = 1200, cardDist = 1200, look = 0;
for (const box of document.querySelectorAll('.dists')) {
  for (const c of Object.values(COURSES)) {
    const b = document.createElement('button'); b.dataset.d = c.id;
    b.innerHTML = `${c.name}<small>${c.note}</small>`;
    b.onclick = () => { if (box.dataset.for === 'solo') soloDist = c.id; else { cardDist = c.id; newCard() } markDists() };
    box.append(b);
  }
}
function markDists() {
  for (const box of document.querySelectorAll('.dists')) for (const b of box.children) b.setAttribute('aria-pressed', +b.dataset.d === (box.dataset.for === 'solo' ? soloDist : cardDist));
  for (const j of document.querySelectorAll('.jockey')) j.setAttribute('aria-pressed', +j.dataset.look === look);
}
for (const j of document.querySelectorAll('.jockey')) j.onclick = () => { look = +j.dataset.look; try { localStorage.setItem('pdc_look', look) } catch { } markDists() };
$('imgBlue').src = STAND_SRC[0]; $('imgRed').src = STAND_SRC[1];

// ── 직접 경주 ──
$('goSolo').onclick = () => { sfx.unlock(); markDists(); show('setup'); firstHelp('race') };
// 외모: AI 말은 이름마다 고정된 외모, 사람 기수는 고른 원본 디자인
// humanLooks[g]: 그 게이트 사람 기수가 고른 디자인(0 파랑, 1 빨강)
function looksFor(host, me, humanLooks = []) {
  return host.names.map((name, i) => {
    if (host.humans[i]) {
      const base = ORIGINAL[i === me ? look : (humanLooks[i] ?? 0)];
      if (i === me || base.base !== ORIGINAL[look].base) return base;
      // 나와 같은 디자인을 고른 친구는 헬멧·기수복 색만 다르게
      const hue = [132, 48, 284, 172, 330, 20, 210, 0][i];
      return { ...base, helmet: hue, silk: hue };
    }
    const k = HORSE_NAMES.indexOf(name);
    return NAME_LOOKS[k >= 0 ? k : i];
  });
}
$('startSolo').onclick = async () => {
  sfx.unlock();
  if (online) {
    const r = await api('solo', { distance: soloDist, name: nickname(), look });
    if (r.error) return alert(r.error);
    setCoins(r.coins);
    const host = new RemoteHost(r.room);
    startSession({ host, kind: 'solo', me: r.room.gate, looks: looksFor(host, r.room.gate) });
    pollRace();
  } else {
    const gate = Math.floor(Math.random() * GATES), entrants = Array.from({ length: GATES }, (_, i) => i === gate ? { human: true, name: '나' } : {});
    const host = new LocalHost({ distance: soloDist, seed: (Math.random() * 2 ** 32) >>> 0, entrants, me: gate });
    startSession({ host, kind: 'solo', me: gate, looks: looksFor(host, gate) });
  }
};

// ── 우승마 맞히기 ──
let card = null, pick = -1, stake = 10;
$('goPredict').onclick = () => { sfx.unlock(); markDists(); show('card'); newCard(); firstHelp('card') };
async function newCard() {
  pick = -1; $('field').innerHTML = '<tr><td colspan=4>출전표를 만드는 중…</td></tr>';
  if (online) { const r = await api('card', { distance: cardDist }); if (r.error) return alert(r.error); card = r.card; setCoins(r.coins) }
  else { const seed = (Math.random() * 2 ** 32) >>> 0; card = { seed, distance: cardDist, odds: estimateOdds(seed, cardDist), field: makeField(seed).map(f => ({ name: f.name, style: f.style })) } }
  renderCard();
}
function renderCard() {
  const tb = $('field'); tb.innerHTML = '';
  card.field.forEach((f, i) => {
    const tr = document.createElement('tr'); if (i === pick) tr.className = 'pick';
    const lk = NAME_LOOKS[HORSE_NAMES.indexOf(f.name)] || NAME_LOOKS[i];
    tr.innerHTML = `<td><span class="no" style="background:${GATE_COLORS[i]};color:${i === 0 || i === 4 ? '#222' : '#fff'}">${i + 1}</span></td><td class="nm"><img src="${lookThumb(lk)}" alt="">${f.name}</td><td>${styleName(f.style)}</td><td><b>${card.odds[i].toFixed(1)}</b>배</td>`;
    tr.onclick = () => { pick = i; renderCard() };
    tb.append(tr);
  });
  const st = $('stakes'); st.innerHTML = '';
  for (const v of [0, 10, 20, 50]) { const b = document.createElement('button'); b.textContent = v ? v + '코인' : '무료'; b.disabled = v > coins; b.setAttribute('aria-pressed', v === stake); b.onclick = () => { stake = v; renderCard() }; st.append(b) }
  if (stake > coins) stake = 0;
  $('startPredict').disabled = pick < 0;
  $('startPredict').textContent = pick < 0 ? '말을 골라줘' : `${pick + 1}번 ${card.field[pick].name}에 ${stake ? stake + '코인' : '무료'} ▶`;
}
$('startPredict').onclick = async () => {
  sfx.unlock();
  let prediction;
  if (online) {
    const r = await api('predict', { seed: card.seed, pick, stake });
    if (r.error) { alert(r.error); return newCard() }
    // 서버는 이미 정산함. 결과 공개 전까지는 건 코인만 빠진 잔액을 보여 줌
    prediction = r.prediction; prediction.coinsAfter = r.coins; setCoins(r.coins - prediction.gain - prediction.stake);
  } else {
    prediction = { seed: card.seed, distance: card.distance, pick, stake, odds: card.odds[pick] };
  }
  const host = new LocalHost({ distance: card.distance, seed: card.seed });
  startSession({ host, kind: 'predict', pick, prediction, stake, looks: looksFor(host, -1) });
};

// ── 친구전 ──
let roomPoll = null, lastRoom = null;
function nickname() { const v = $('nick').value.trim(); try { localStorage.setItem('pdc_nick', v) } catch { } return v || '기수' }
$('goFriends').onclick = async () => {
  sfx.unlock(); show('friends'); $('fMsg').textContent = ''; firstHelp('friends');
  if (!online) {
    $('fEntry').hidden = true; $('fRoom').hidden = true;
    $('fMsg').innerHTML = '친구전은 서버로 접속해야 해요.<br><span class="small">폴더에서 <b>node server/server.mjs</b>를 실행하고 http://localhost:8080 으로 열어 주세요. 다른 동네 친구와는 무료 서버에 올리면 돼요(README 참고).</span>';
    return;
  }
  const r = await api('state'); handleRoom(r);
  if (!roomPoll) roomPoll = setInterval(async () => { if (screen === 'friends') handleRoom(await api('state')) }, 700);
};
function handleRoom(r) {
  if (r.error) { $('fMsg').textContent = r.error; return }
  setCoins(r.coins);
  const room = r.room && !r.room.solo ? r.room : null; lastRoom = room;
  $('fEntry').hidden = !!room; $('fRoom').hidden = !room;
  if (!room) return;
  if (room.phase === 'run' && (!session || session.kind !== 'friend')) {
    const host = new RemoteHost(room);
    startSession({ host, kind: 'friend', me: room.gate, looks: looksFor(host, room.gate, room.looks) });
    pollRace();
    return;
  }
  $('roomCode').textContent = room.code;
  $('roomInfo').textContent = `참가 ${room.stake}코인 · ${room.distance.toLocaleString()}m · ${room.players.length}/8명`;
  const box = $('players'); box.innerHTML = '';
  for (let i = 0; i < 8; i++) {
    const p = room.players[i], d = document.createElement('div');
    if (p) { d.textContent = (p.me ? '★ ' : '') + p.name + (p.ready ? ' ✔' : ''); if (p.ready) d.className = 'ready' } else { d.textContent = 'AI 말'; d.className = 'empty' }
    box.append(d);
  }
  const me = room.players.find(p => p.me);
  $('fReady').textContent = me?.ready ? '준비 취소' : '준비';
  $('fMsg').textContent = room.players.length < 2 ? '친구에게 방 코드를 알려 줘. 2명 이상이면 시작할 수 있어.' : '';
}
$('fCreate').onclick = async () => handleRoom(await api('create', { stake: +$('fStake').value, distance: +$('fDist').value, name: nickname(), look }));
$('fJoin').onclick = async () => handleRoom(await api('join', { code: $('fCode').value, name: nickname(), look }));
$('fReady').onclick = async () => { const me = lastRoom?.players.find(p => p.me); handleRoom(await api('ready', { on: !me?.ready })) };
$('fLeave').onclick = async () => handleRoom(await api('leave'));
async function leaveFriends() { if (online && lastRoom && lastRoom.phase !== 'run') { await api('leave'); lastRoom = null } }

// 경주 중 서버 상태 받기
let polling = false;
async function pollRace() {
  if (polling) return; polling = true;
  while (session && session.host instanceof RemoteHost && !session.host.result) {
    try { const r = await api('state'); if (r.room) session.host.ingest(r.room); if (r.coins !== undefined) session.coinsAfter = r.coins }
    catch { await new Promise(ok => setTimeout(ok, 400)) }
    await new Promise(ok => setTimeout(ok, 90));
  }
  polling = false;
}

// ── 결과 ──
function showResult() {
  const s = session, host = s.host, order = host.order();
  const rows = $('resultRows'); rows.innerHTML = '';
  order.forEach((o, n) => {
    const d = document.createElement('div'); if (o.gate === s.me || o.gate === s.pick) d.className = 'me';
    d.innerHTML = `<span class="pl">${n + 1}위</span><span class="no" style="background:${GATE_COLORS[o.gate]};color:${o.gate === 0 || o.gate === 4 ? '#222' : '#fff'}">${o.gate + 1}</span><span>${o.name}${o.human ? ' 🏇' : ''}</span><span class="tm">${fmt(o.fin)}</span>`;
    rows.append(d);
  });
  let head = '', coinsLine = '';
  if (s.kind === 'solo') {
    const place = order.findIndex(o => o.gate === s.me) + 1;
    head = place === 1 ? '🏆 우승! 오늘의 주인공' : `${place}위로 들어왔어`;
    if (online) { setCoins(s.coinsAfter ?? coins); coinsLine = place === 1 ? '+10코인' : '' }
    else if (place === 1) { setCoins(coins + 10); coinsLine = '+10코인' }
  } else if (s.kind === 'predict') {
    const p = s.prediction, win = order[0].gate === p.pick;
    if (online && p.winner !== undefined && p.winner !== order[0].gate) console.error('경주 재생 불일치', p.winner, order[0].gate);
    head = win ? `🎯 적중! ${p.odds.toFixed(1)}배` : `아쉬워! 우승은 ${order[0].gate + 1}번 ${order[0].name}`;
    if (online) { setCoins(p.coinsAfter); coinsLine = p.stake ? (p.gain >= 0 ? `+${p.gain}코인` : `${p.gain}코인`) : '' }
    else { const gain = win ? Math.floor(p.stake * p.odds) - p.stake : -p.stake; setCoins(coins + gain); coinsLine = p.stake ? (gain >= 0 ? `+${gain}코인` : `${gain}코인`) : '' }
  } else {
    const res = host.result, mine = res.payout.find(x => x.gate === s.me);
    const winners = res.winners.map(g => host.names[g]).join(', ');
    head = res.winners.includes(s.me) ? `🏆 판돈 ${res.pot}코인 획득!` : `이번 판 승자: ${winners}`;
    coinsLine = res.payout.map(x => `${x.name} ${x.change >= 0 ? '+' : ''}${x.change}`).join(' · ');
    if (s.coinsAfter !== undefined) setCoins(s.coinsAfter);
    if (mine && !res.pot) coinsLine = '연습 경주 (코인 변동 없음)';
  }
  $('resultHead').textContent = head; $('resultCoins').textContent = coinsLine;
  $('again').textContent = s.kind === 'friend' ? '같은 방에서 한 판 더' : '한 판 더';
  show('result');
  if (head.startsWith('🏆') || head.startsWith('🎯')) sfx.cheer();
}
const fmt = t => t == null ? '-' : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
$('again').onclick = async () => {
  const kind = session?.kind; endSession();
  if (kind === 'solo') $('startSolo').onclick();
  else if (kind === 'predict') { show('card'); newCard() }
  else { const r = await api('again'); show('friends'); handleRoom(r.error ? await api('state') : r) }
};

// ── 미니맵 ──
const mm = $('minimap'), mg = mm.getContext('2d');
let mmBase = null;
const MM = { sx: 400 / 780, ox: 200, oz: 120 };
const toMM = (x, z) => [MM.ox + x * MM.sx, MM.oz + z * MM.sx];
function drawMinimapBase() {
  mmBase = document.createElement('canvas'); mmBase.width = 400; mmBase.height = 240;
  const g = mmBase.getContext('2d'), p = {};
  g.lineCap = g.lineJoin = 'round';
  const path = (lane, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); for (let u = 0; u <= OUTER_LAP; u += 10) { loopPoint(OUTER, u, lane, p); const [x, y] = toMM(p.x, p.z); u ? g.lineTo(x, y) : g.moveTo(x, y) } g.closePath(); g.stroke() };
  path(12, 13, '#d9c4a0'); path(-1.5, 1.5, '#fff');
  g.strokeStyle = '#d9c4a0'; g.lineWidth = 13; g.beginPath(); segPoint(CHUTE, 0, 12, p); g.moveTo(...toMM(p.x, p.z)); segPoint(CHUTE, CHUTE.len, 12, p); g.lineTo(...toMM(p.x, p.z)); g.stroke();
  loopPoint(OUTER, 400, -1, p); const [fx, fy] = toMM(p.x, p.z); g.fillStyle = '#d8463b'; g.fillRect(fx - 1.5, fy - 2, 3, 20);
  g.fillStyle = '#e9e3d6'; const [sx, sy] = toMM(-10, 190); g.fillRect(sx, sy, 214 * MM.sx, 16);
}
function drawMinimap(hs) {
  mg.clearRect(0, 0, 400, 240); if (mmBase) mg.drawImage(mmBase, 0, 0);
  const order = hs.map((h, i) => i).sort((a, b) => (a === session.me || a === session.pick) - (b === session.me || b === session.pick));
  for (const i of order) {
    const h = hs[i]; coursePoint(session.course, Math.min(h.p, session.course.id + 60), h.lane, pt);
    const [x, y] = toMM(pt.x, pt.z), big = i === session.me || i === session.pick;
    mg.fillStyle = GATE_COLORS[i]; mg.strokeStyle = big ? '#ffd75e' : '#222'; mg.lineWidth = big ? 3 : 1.5;
    mg.beginPath(); mg.arc(x, y, big ? 7 : 5, 0, Math.PI * 2); mg.fill(); mg.stroke();
  }
}

// ── 전광판 ──
let screenTick = 0;
function drawScreenPanels(hs) {
  const S = world.screen, L = S.leftC.getContext('2d'), R = S.rightC.getContext('2d');
  for (const g of [L, R]) { g.fillStyle = '#0d1420'; g.fillRect(0, 0, 768, 260) }
  L.font = '900 34px system-ui'; L.textBaseline = 'middle';
  if (session) {
    const ranks = hs.map((h, i) => ({ i, h })).sort((a, b) => (a.h.fin ?? 1e9) - (b.h.fin ?? 1e9) || b.h.p - a.h.p).slice(0, 5);
    ranks.forEach(({ i }, n) => {
      const y = 28 + n * 50;
      L.fillStyle = '#ffd75e'; L.fillText(`${n + 1}`, 24, y);
      L.fillStyle = GATE_COLORS[i]; L.fillRect(70, y - 19, 44, 38);
      L.fillStyle = i === 0 || i === 4 ? '#222' : '#fff'; L.fillText(String(i + 1), 82, y + 1);
      L.fillStyle = '#fff'; L.fillText(session.host.names[i], 132, y);
    });
    const t = Math.max(0, session.host.t), lead = Math.max(...hs.map(h => Math.min(h.p, session.course.id)));
    R.textAlign = 'center'; R.fillStyle = '#fff'; R.font = '900 44px system-ui';
    R.fillText(`${session.course.name}  ${session.course.note}`, 384, 60);
    R.fillStyle = '#ffd75e'; R.font = '900 90px system-ui'; R.fillText(fmt(t), 384, 150);
    R.fillStyle = '#9fd0ff'; R.font = '900 40px system-ui'; R.fillText(`선두 남은 거리 ${Math.max(0, Math.round(session.course.id - lead))}m`, 384, 225);
  } else {
    L.fillStyle = '#fff'; L.textAlign = 'center'; L.font = '900 60px system-ui'; L.fillText('포니더비클럽', 384, 95);
    L.font = '800 38px system-ui'; L.fillStyle = '#ffd75e'; L.fillText('PONY DERBY CLUB', 384, 175); L.textAlign = 'left';
    R.textAlign = 'center'; R.fillStyle = '#fff'; R.font = '900 50px system-ui'; R.fillText('오늘의 경주', 384, 80);
    R.font = '800 38px system-ui'; R.fillStyle = '#9fd0ff'; R.fillText('1,000m · 1,200m · 1,800m', 384, 160);
  }
  S.leftT.needsUpdate = S.rightT.needsUpdate = true;
}

// ── 카메라 ──
let orbitA = 0.6;
const lerpK = (dt, r) => 1 - Math.exp(-dt * r);
function setCam(pos, look, dt, rate = 5, lookRate = 7) {
  if (camPos.lengthSq() === 0 || camPos.distanceTo(pos) > 400) { camPos.copy(pos); camLook.copy(look) }
  camPos.lerp(pos, lerpK(dt, rate)); camLook.lerp(look, lerpK(dt, lookRate));
  camera.position.copy(camPos); camera.lookAt(camLook);
}
function updateCamera(dt, hs) {
  const s = session;
  if (!s) {
    orbitA += dt * 0.035;
    const pos = new THREE.Vector3(60 + Math.cos(orbitA) * 300, 95, 110 + Math.sin(orbitA) * 230);
    setCam(pos, new THREE.Vector3(40, 0, 90), dt, 3, 3);
    camera.fov = 42; camera.updateProjectionMatrix();
    world.focusShadow(60, 90, 260);
    return;
  }
  const followI = s.me >= 0 ? s.me : leaderIndex(hs);
  const f = hs[followI]; if (!f) return;
  const c = s.course;
  let fov = 50, roll = 0;
  if (camMode === 'chase') {
    // 말 바로 뒤를 따라감: 진행 방향은 바로 붙고, 옆·높이만 부드럽게
    const p = Math.min(f.p, c.id + 80);
    s.camLane = s.camLane == null ? f.lane : s.camLane + (f.lane - s.camLane) * lerpK(dt, 3);
    // 출발 전후: 출발대 뒤 높은 곳에서 내려다보다가, 출발대를 넘어간 뒤에 말 뒤로 내려옴
    const tt = s.host.t, pre = tt < 0.3 ? 1 : Math.max(0, 1 - (tt - 0.3) / 1.6);
    const ease = pre * pre * (3 - 2 * pre);
    const camP = p - 7.2 - ease * 4.5;
    const over = Math.min(1, Math.max(0, (5 - camP) / 5)); // 출발대(0 근처) 위를 지나는 동안 높게
    const lift = Math.max(ease, over);
    coursePoint(c, camP, (s.camLane * 0.85 + 0.4) * (1 - ease) + 5.6 * ease, pt); const pos = new THREE.Vector3(pt.x, 3.2 + lift * 3.4, pt.z);
    coursePoint(c, p + 13 + ease * 4, s.camLane * 0.9 * (1 - ease) + 5.6 * ease, pt); const look = new THREE.Vector3(pt.x, 1.4, pt.z);
    const curv = curveSign(c, p);
    setCam(pos, look, dt, 14, 10);
    fov = 58 + Math.max(0, Math.min(10, (f.v - 21) * 1.6)) + (f.surge ? 5 : 0);
    roll = curv * 0.05;
    world.focusShadow(pt.x, pt.z, 90);
  } else if (camMode === 'tv') {
    const lead = Math.min(f.p, c.id + 60);
    coursePoint(c, lead + 1, -24, pt); const pos = new THREE.Vector3(pt.x, 9, pt.z);
    coursePoint(c, lead - 5, 4, pt); const look = new THREE.Vector3(pt.x, 1.2, pt.z);
    setCam(pos, look, dt, 8, 10); fov = 38;
    world.focusShadow(pt.x, pt.z, 90);
  } else {
    coursePoint(c, Math.min(f.p, c.id + 60), f.lane, pt);
    const pos = new THREE.Vector3(pt.x * 0.25 + 20, 430, pt.z * 0.25 + 520);
    setCam(pos, new THREE.Vector3(pt.x * 0.3 + 10, 0, pt.z * 0.3 + 20), dt, 2.5, 4); fov = 46;
    world.focusShadow(40, 0, 420);
  }
  if (camera.fov !== fov) { camera.fov += (fov - camera.fov) * lerpK(dt, 4); camera.updateProjectionMatrix() }
  camera.rotateZ(roll);
}
function curveSign(c, p) { const a = {}, b = {}; coursePoint(c, p, 0, a); coursePoint(c, p + 20, 0, b); return a.hx * b.hz - a.hz * b.hx }
function leaderIndex(hs) { let b = 0; hs.forEach((h, i) => { if ((h.fin ?? 1e9) < (hs[b].fin ?? 1e9) || (h.fin == null && hs[b].fin == null && h.p > hs[b].p)) b = i }); return b }
function updateTv(hs) {
  if (!session) {
    tvCam.position.set(95 + Math.cos(orbitA * 3) * 200, 60, 40); tvCam.lookAt(95, 0, 160);
  } else {
    const f = hs[leaderIndex(hs)], c = session.course, lead = Math.min(f.p, c.id + 60);
    coursePoint(c, lead + 4, -30, pt); tvCam.position.set(pt.x, 6, pt.z);
    coursePoint(c, lead - 4, 5, pt); tvCam.lookAt(pt.x, 1.4, pt.z);
  }
  tvCam.updateMatrixWorld();
}

// ── 경주 프레임 ──
function raceFrame(dt) {
  const s = session, host = s.host;
  host.update(helpOpen && host instanceof LocalHost && s.kind === 'solo' ? 0 : dt);
  const hs = host.horses(); if (!hs.length) return hs;
  const t = host.t, running = t >= 0;
  // 출발대 문
  world.gate.open(Math.min(1, Math.max(0, t / 0.35)));
  // 카운트다운
  const cnt = $('count');
  if (t < 0) { const n = Math.ceil(-t); cnt.textContent = n; if (n !== s.lastCount) { s.lastCount = n; sfx.tone(523, 0.12, 'square', 0.05) } }
  else if (t < 0.8) { cnt.textContent = '출발!'; if (!s.started) { s.started = true; sfx.tone(1047, 0.35, 'square', 0.06) } }
  else cnt.textContent = '';
  // 내 말을 가리는 말은 반투명하게 (카메라와 내 말 사이, 시선 근처)
  const focus = s.me >= 0 ? s.me : s.pick;
  let fx = 0, fz = 0, fd = 0;
  if (focus >= 0 && camMode === 'chase') { coursePoint(s.course, hs[focus].p, hs[focus].lane, pt); fx = pt.x - camera.position.x; fz = pt.z - camera.position.z; fd = Math.hypot(fx, fz) }
  hs.forEach((h, i) => {
    coursePoint(s.course, h.p, h.lane, pt);
    const dp = Math.max(0, h.p - s.lastP[i]); s.lastP[i] = h.p;
    const ox = pt.x - camera.position.x, oz = pt.z - camera.position.z, d = Math.hypot(ox, oz);
    let op = i !== focus && d < 4.5 ? Math.max(0.15, (d - 1.5) / 3) : 1;
    if (fd && i !== focus && d < fd + 0.5) {
      const ang = Math.acos(Math.max(-1, Math.min(1, (ox * fx + oz * fz) / (d * fd || 1))));
      if (ang < 0.2) op = Math.min(op, 0.28 + ang * 2.5);
    }
    s.views[i].update(pt, camera, running && h.v > 2, dp, op);
    // 이름표: 사람 기수와 내가 고른 말만 (전체 시점에서는 모두)
    s.views[i].tag.visible = camMode === 'top' || ((host.humans[i] || i === s.pick) && !(camMode === 'chase' && i === s.me));
  });
  // HUD
  const me = s.me >= 0 ? hs[s.me] : s.pick >= 0 ? hs[s.pick] : hs[leaderIndex(hs)];
  const left = Math.max(0, s.course.id - me.p);
  $('left').innerHTML = `${Math.round(left)}m<small>${me.fin != null ? '골인!' : '남음'}</small>`;
  const ranks = hs.map((h, i) => ({ i, h })).sort((a, b) => (a.h.fin ?? 1e9) - (b.h.fin ?? 1e9) || b.h.p - a.h.p);
  const myRank = ranks.findIndex(r => r.i === (s.me >= 0 ? s.me : s.pick)) + 1;
  $('place').textContent = myRank ? `${myRank}위 / ${hs.length}` : '';
  $('board').innerHTML = ranks.slice(0, 8).map(({ i }, n) => `<div class="${i === s.me || i === s.pick ? 'me' : ''}">${n + 1}. <span class="no" style="width:1.9cqw;height:1.9cqw;font-size:1.1cqw;background:${GATE_COLORS[i]};color:${i === 0 || i === 4 ? '#222' : '#fff'}">${i + 1}</span> ${s.host.names[i]}</div>`).join('');
  if (s.me >= 0) {
    const bt = host.beatT, b = beat(bt);
    document.querySelector('#beatBar .mark').style.left = (b * 100) + '%';
    document.querySelector('#stBar i').style.transform = `scaleX(${Math.max(0, me.st / (me.stMax || 100))})`;
    document.querySelector('#stBar i').style.filter = me.st < SURGE_COST ? 'grayscale(1)' : '';
    const tick = Math.floor(bt / 1.2);
    if (bt > 0 && tick !== lastBeatTick && me.fin == null) { lastBeatTick = tick; }
    if (b >= GREEN && !s.inGreen && bt > 0 && me.fin == null) { s.inGreen = true; sfx.tone(660, 0.05, 'sine', 0.03) } else if (b < GREEN) s.inGreen = false;
  }
  // 발굽 소리
  hoofT -= dt; if (running && hoofT <= 0 && me.fin == null) { hoofT = 0.16; sfx.hoof(0.035) }
  if (left < 400 && running) sfx.crowd(0.5 + (1 - left / 400) * 0.5);
  drawMinimap(hs);
  // 끝
  if (host.done && !s.shown) { s.shown = true; setTimeout(() => session === s && showResult(), 600) }
  if (me.fin != null && !s.finished) { s.finished = true; toast(s.me >= 0 ? `골인! ${myRank}위` : '결승선 통과!', '#ffe27a') }
  return hs;
}

// ── 메인 루프 ──
let prev = performance.now(), freeCam = null;
const ponies = [];
function frame(now) {
  const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
  let hs = [];
  if (session) hs = raceFrame(dt) || [];
  if (freeCam) { camera.position.set(...freeCam[0]); camera.lookAt(...freeCam[1]); camera.fov = 55; camera.updateProjectionMatrix(); world.focusShadow(freeCam[1][0], freeCam[1][2], 160) } else updateCamera(dt, hs);
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').style.opacity = 0 }
  for (const p of ponies) { p.v.update(p.pt, camera, false, 0); p.v.group.position.y = 0 }
  // 전광판 실시간 화면 (2프레임마다)
  if (++screenTick % 2 === 0) {
    updateTv(hs);
    const tagsVis = session?.views.map(v => v.tag.visible);
    session?.views.forEach(v => v.tag.visible = false);
    world.screen.liveMesh.visible = false; renderer.setRenderTarget(world.screen.rt); renderer.render(scene, tvCam); renderer.setRenderTarget(null); world.screen.liveMesh.visible = true;
    session?.views.forEach((v, i) => v.tag.visible = tagsVis[i]);
  }
  if (screenTick % 15 === 0) drawScreenPanels(hs);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// 테스트용 훅 (헤드리스 브라우저 검증)
window.__pdc = { info: () => renderer.info.render, tris: () => { const out = {}; scene.traverse(o => { if (!o.isMesh) return; const g = o.geometry, t = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.count || 1); const k = (o.isInstancedMesh ? 'I:' : '') + g.type + ':' + (o.count || 1); out[k] = (out[k] || 0) + t }); return Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 12) }, get session() { return session }, camera, world, setCam: m => camMode = m, get screen() { return screen }, freeCam: (p, l) => freeCam = p ? [p, l] : null };

(async () => {
  $('logo').src = logoSrc;
  loadLocal();
  try { look = +(localStorage.getItem('pdc_look') || 0) || 0; $('nick').value = localStorage.getItem('pdc_nick') || '' } catch { }
  await loadSprites();
  online = await detect();
  if (online) { const r = await api('state'); setCoins(r.coins); if (r.name && !$('nick').value) $('nick').value = r.name } else setCoins(coins);
  resize(); drawScreenPanels([]);
  $('loading').remove();
  // 포니 놀이터에서 노는 말들 (서 있는 모습, 여러 털색)
  if (world.ponyLand) {
    const pr = (k => () => (k = (k * 16807) % 2147483647) / 2147483647)(9);
    NAME_LOOKS.slice(0, 7).forEach((lk, i) => {
      const v = new HorseView(scene, i % 8, lk, '', false); v.tag.visible = false;
      const a = pr() * Math.PI * 2, d = 3 + pr() * 11, x = world.ponyLand.x + Math.cos(a) * d * 1.3, z = world.ponyLand.z + Math.sin(a) * d * 0.8;
      ponies.push({ v, pt: { x, z, hx: Math.cos(pr() * 6), hz: Math.sin(pr() * 6) } });
    });
  }
  preloadLooks([...ORIGINAL, ...NAME_LOOKS, ...[132, 48, 284, 172, 330, 20, 210, 0].flatMap(h => ORIGINAL.map(o => ({ ...o, helmet: h, silk: h })))]);
  show('title'); markDists();
  requestAnimationFrame(frame);
})();
