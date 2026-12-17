// 경마장 장난감 디오라마: 실제 규격 경주로 + 둥글고 부드러운 소품
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  OUTER, INNER, OUTER_LAP, FINISH_U, STRAIGHT, OUTER_R, INNER_R, TRACK_W, CHUTE,
  loopPoint, segPoint, outerWidth, loopLength, COURSES, coursePoint,
} from '../shared/track.js';
import { sandTexture, grassTexture, paveTexture, textTexture, tex } from './textures.js';
import crowdAtlas from '../../assets/crowd_atlas.webp';
import { rnd, mat, pineGeometry, roundTreeGeometry, bushGeometry, rockGeometry, flowerGeometry, scatter, contactShadows, toyFence } from './toy.js';

export const GATE_COLORS = ['#f4f1ea', '#2b2b30', '#d8463b', '#3d6fc4', '#f2c84b', '#3d9a5b', '#e27a2f', '#d86fa6'];
export const TRACK_Y = 0.28; // 흙길이 잔디보다 살짝 볼록
const INNER_LAP = loopLength(INNER);
const vmat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, ...o });

// 띠 메시 (안쪽/바깥쪽 높이를 따로 줄 수 있음)
function strip(sample, u0, u1, step, laneIn, laneOut, yIn = 0, yOut = yIn, uScale = 12) {
  const pos = [], uv = [], idx = [], p = {};
  const n = Math.max(2, Math.ceil((u1 - u0) / step));
  for (let i = 0; i <= n; i++) {
    const u = u0 + (u1 - u0) * i / n;
    const li = typeof laneIn === 'function' ? laneIn(u) : laneIn;
    const lo = typeof laneOut === 'function' ? laneOut(u) : laneOut;
    sample(u, li, p); pos.push(p.x, yIn, p.z);
    sample(u, lo, p); pos.push(p.x, yOut, p.z);
    uv.push(u / uScale, 0, u / uScale, (lo - li) / uScale);
    if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// 볼록한 흙길: 윗면 + 양쪽 둥근 비탈
function raisedTrack(group, sample, u0, u1, laneIn, laneOut, top, edge) {
  const y = TRACK_Y, add = g => { const m = new THREE.Mesh(g, g.userData.m); m.receiveShadow = true; group.add(m) };
  const t = strip(sample, u0, u1, 2, laneIn, laneOut, y, y); t.userData.m = top; add(t);
  const li = typeof laneIn === 'function' ? laneIn : () => laneIn, lo = typeof laneOut === 'function' ? laneOut : () => laneOut;
  const a = strip(sample, u0, u1, 2, u => li(u) - 1.4, li, 0.01, y, 4); a.userData.m = edge; add(a);
  const b = strip(sample, u0, u1, 2, lo, u => lo(u) + 1.4, y, 0.01, 4); b.userData.m = edge; add(b);
}
function fenceAlong(group, sample, u0, u1, lane, closed, y = TRACK_Y) {
  const pts = [], p = {}, L = u1 - u0, n = Math.ceil(L / 5);
  for (let i = 0; i <= n; i++) { const u = u0 + L * i / n; sample(u, typeof lane === 'function' ? lane(u) : lane, p); pts.push(new THREE.Vector3(p.x, y, p.z)) }
  if (closed) pts.pop();
  toyFence(group, pts, closed);
}
const rbox = (w, h, d, r = 0.4) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01));
function box(group, m, w, h, d, x, y, z, r = 0.4) {
  const b = new THREE.Mesh(rbox(w, h, d, r), m); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; group.add(b); return b;
}

// ── 지형: 경마장 부지는 평평하고, 바깥은 둥근 언덕 ──
const PARK = { x0: -470, x1: 650, z0: -360, z1: 430 };
function parkDist(x, z) {
  const dx = Math.max(PARK.x0 - x, 0, x - PARK.x1), dz = Math.max(PARK.z0 - z, 0, z - PARK.z1);
  return Math.hypot(dx, dz);
}
function noise(x, z) {
  return Math.sin(x * 0.006 + 1.3) * Math.cos(z * 0.007 - 0.4) * 0.5 + Math.sin(x * 0.017 + z * 0.011) * 0.3 + Math.cos(x * 0.031 - z * 0.027 + 2) * 0.2;
}
// 숲 덩어리(무리): 나무를 흩뿌리지 않고 모아 심고, 그 아래 잔디를 어둡게
const GROVES = (() => {
  const r = rnd(77), out = [];
  for (let i = 0; i < 900 && out.length < 80; i++) {
    const near = i < 450, x = near ? -700 + r() * 1500 : -1500 + r() * 3300, z = near ? -650 + r() * 1300 : -1300 + r() * 2800, d = parkDist(x, z), rad = 45 + r() * 85;
    if (d < rad * 0.6 + 15 || d > 1300 || (near && d > 320)) continue;
    if (out.some(g => Math.hypot(g.x - x, g.z - z) < (g.r + rad) * 0.8)) continue;
    out.push({ x, z, r: rad, pine: r() < 0.5 });
  }
  return out;
})();
function forestK(x, z) {
  let k = 0;
  for (const g of GROVES) { const d = Math.hypot(x - g.x, z - g.z) / (g.r * 1.15); if (d < 1) k = Math.max(k, 1 - d * d) }
  return k;
}
export function groundHeight(x, z) {
  const d = parkDist(x, z);
  if (d <= 0) return 0;
  const k = Math.min(1, d / 260); const s = k * k * (3 - 2 * k);
  return s * (16 + 22 * (noise(x, z) + 1)) + Math.max(0, d - 600) * 0.05;
}
function terrain(scene) {
  const size = 5600, seg = 220;
  const g = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
  const p = g.attributes.position, col = [], c = new THREE.Color();
  const light = new THREE.Color('#a3d064'), mid = new THREE.Color('#78b24c'), dark = new THREE.Color('#4f8a3c'), forestFloor = new THREE.Color('#3e7333');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + 80, z = p.getZ(i) + 30;
    const h = groundHeight(x, z); p.setXYZ(i, x, h - 0.06, z);
    // 잔디 얼룩: 큰 무늬 + 잔무늬, 언덕 꼭대기는 밝게
    const n = noise(x * 2.3, z * 2.3) * 0.5 + 0.5, n2 = noise(x * 7.1 + 50, z * 6.3 - 20) * 0.5 + 0.5, hk = Math.min(1, h / 50);
    c.copy(mid).lerp(light, Math.min(1, n * 0.55 + hk * 0.35 + n2 * 0.2)).lerp(dark, Math.max(0, 0.55 - n2) * 0.8);
    const fk = forestK(x, z); if (fk) c.lerp(forestFloor, fk * 0.75);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
  const grass = tex(grassTexture('#ffffff', false), 340);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, map: grass, roughness: 0.95 }));
  m.receiveShadow = true; scene.add(m);
}

// ── 출발대 (8칸) ──
export function makeStartGate() {
  // 실제 출발대처럼 뼈대가 드러난 가벼운 구조: 얇은 칸막이, 위쪽 빔, 앞문
  const g = new THREE.Group();
  const frame = mat('#f4f1ea', { roughness: 0.45 }), beam = mat('#5d6b7a', { roughness: 0.5 }), door = mat('#7fb79a', { roughness: 0.5 });
  const W = 1.35, n = 8, total = W * n, H = 3.2;
  box(g, beam, total + 1.2, 0.45, 0.6, 0, H, 1.2, 0.18);
  box(g, beam, total + 1.2, 0.3, 0.4, 0, H, -1.2, 0.12);
  for (const sx of [-1, 1]) {
    box(g, frame, 0.35, H, 0.35, sx * (total / 2 + 0.4), H / 2, 1.2, 0.12);
    box(g, frame, 0.35, H, 0.35, sx * (total / 2 + 0.4), H / 2, -1.2, 0.12);
  }
  g.doors = [];
  for (let i = 0; i < n; i++) {
    const cx = total / 2 - W * (i + 0.5); // 1번이 안쪽 난간 쪽
    if (i) {
      // 칸막이: 위 빔에서 내려온 얇은 패드
      box(g, frame, 0.07, 1.3, 2.3, cx + W / 2, 1.75, 0, 0.03);
      box(g, frame, 0.07, 0.07, 2.4, cx + W / 2, H - 0.2, 0, 0.03);
    }
    const label = textTexture(String(i + 1), { w: 128, h: 128, bg: '#fff8e8', fg: '#2d2a3a', font: '900 92px system-ui' });
    const num = new THREE.Mesh(new THREE.CircleGeometry(0.28, 24), new THREE.MeshBasicMaterial({ map: tex(label, 1) }));
    num.position.set(cx, H, 1.52); g.add(num);
    const num2 = num.clone(); num2.position.z = -1.42; num2.rotation.y = Math.PI; g.add(num2);
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(cx + side * W / 2, 1.25, 1.3);
      const d = new THREE.Mesh(rbox(W / 2 - 0.06, 1.3, 0.08, 0.03), door); d.position.x = -side * (W / 4); d.castShadow = true; pivot.add(d);
      g.add(pivot); g.doors.push({ pivot, side });
    }
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true });
  g.open = k => { for (const d of g.doors) d.pivot.rotation.y = d.side * k * 1.6 };
  return g;
}
export function placeGate(gate, course) {
  const p = coursePoint(course, 0.45, 0.9 + 3.5 * 1.35);
  gate.position.set(p.x, TRACK_Y, p.z);
  gate.rotation.y = Math.atan2(p.hx, p.hz);
  gate.open(0);
}

export function buildWorld(renderer) {
  const scene = new THREE.Scene();
  const world = { scene };
  scene.fog = new THREE.Fog('#c9def0', 1100, 4200);

  // 하늘
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#5fa4e6') }, mid: { value: new THREE.Color('#a9d1f0') }, bot: { value: new THREE.Color('#e4f0f6') } },
    vertexShader: 'varying vec3 vp; void main(){ vp=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top,mid,bot; varying vec3 vp; void main(){ float h=vp.y; vec3 c=h>0.05?mix(mid,top,smoothstep(0.05,0.55,h)):mix(bot,mid,smoothstep(-0.05,0.05,h)); gl_FragColor=vec4(c,1.); }',
  }));
  scene.add(sky);

  // 빛: 따뜻한 해 + 하늘빛
  scene.add(new THREE.HemisphereLight('#d6ebff', '#7f9a5c', 1.2));
  const sun = new THREE.DirectionalLight('#ffe8c4', 3.1);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.5; sun.shadow.radius = 3;
  const sc = sun.shadow.camera; sc.near = 10; sc.far = 1500;
  scene.add(sun, sun.target);
  world.focusShadow = (x, z, size = 120) => {
    sc.left = sc.bottom = -size; sc.right = sc.top = size; sc.updateProjectionMatrix();
    sun.position.set(x - 230, 380, z + 260); sun.target.position.set(x, 0, z); sun.target.updateMatrixWorld();
  };
  world.focusShadow(0, 0, 200);

  terrain(scene);
  const track = new THREE.Group(); scene.add(track);
  const sandMap = tex(sandTexture(), 1);
  const dirt = mat('#e8b98c', { map: sandMap, roughness: 1 });
  const dirt2 = mat('#e2b083', { map: sandMap, roughness: 1 });
  const edge = mat('#b9875a', { roughness: 1 });
  const loopS = segs => (u, l, o) => loopPoint(segs, u, l, o);
  const chuteS = (u, l, o) => segPoint(CHUTE, u, l, o);

  // 외주로 (결승 직선 30m), 내주로, 1,000m 연장주로
  raisedTrack(track, loopS(OUTER), 0, OUTER_LAP, -1.2, u => outerWidth(u) - 1.2, dirt, edge);
  raisedTrack(track, loopS(INNER), 0, INNER_LAP, -1.2, TRACK_W - 1.2, dirt2, edge);
  raisedTrack(track, chuteS, 0, CHUTE.len + 8, -1.2, TRACK_W - 1.2, dirt, edge);

  // 울타리
  const joinU = COURSES[1000].u0;
  const outerRail = u => outerWidth(u) - 0.6;
  fenceAlong(track, loopS(OUTER), 0, OUTER_LAP, -1.4, true);
  fenceAlong(track, loopS(OUTER), 0, joinU - 40, outerRail, false);
  fenceAlong(track, loopS(OUTER), joinU + 2, OUTER_LAP, outerRail, false);
  fenceAlong(track, loopS(INNER), 0, INNER_LAP, -1.4, true);
  fenceAlong(track, loopS(INNER), 0, INNER_LAP, TRACK_W - 0.6, true);
  fenceAlong(track, chuteS, 0, CHUTE.len - 30, -1.4, false);
  fenceAlong(track, chuteS, 0, CHUTE.len + 4, TRACK_W - 0.6, false);

  // 펄롱 포스트: 결승선까지 남은 200m 단위. 외주로 흰색, 내주로 주황색
  const p = {};
  const poleG = new THREE.CylinderGeometry(0.14, 0.16, 3.4, 10).translate(0, 1.7, 0);
  for (let k = 1; k <= 8; k++) {
    loopPoint(OUTER, FINISH_U - k * 200, -2.6, p);
    const pole = new THREE.Mesh(poleG, mat('#ffffff', { roughness: 0.5 })); pole.position.set(p.x, 0, p.z); pole.castShadow = true; track.add(pole);
    const signM = new THREE.MeshBasicMaterial({ map: tex(textTexture(String(k), { w: 128, h: 128, bg: '#ffffff', fg: '#2d2a3a', font: '900 96px system-ui' }), 1) });
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.12, 24).rotateX(Math.PI / 2), [mat('#ffffff'), signM, signM]);
    disc.position.set(p.x, 3.75, p.z); disc.rotation.y = Math.atan2(p.hx, p.hz); disc.castShadow = true; track.add(disc);
    loopPoint(INNER, FINISH_U - k * 200, -2.6, p);
    const pole2 = new THREE.Mesh(poleG, mat('#ef8a2f', { roughness: 0.5 })); pole2.position.set(p.x, 0, p.z); track.add(pole2);
  }

  // 결승선
  loopPoint(OUTER, FINISH_U, -2.8, p);
  const fx = p.x, fz = p.z;
  const fpole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.28, 7.5, 14).translate(0, 3.75, 0), mat('#ffffff', { roughness: 0.4 }));
  fpole.position.set(fx, 0, fz); fpole.castShadow = true; track.add(fpole);
  const finM = new THREE.MeshBasicMaterial({ map: tex(textTexture('결승선', { w: 512, h: 128, bg: '#e2485c', fg: '#fff', font: '900 92px system-ui' }), 1) });
  const finBox = new THREE.Mesh(rbox(0.5, 1.8, 6.2, 0.2), [mat('#e2485c'), mat('#e2485c'), mat('#e2485c'), mat('#e2485c'), finM, finM]);
  finBox.position.set(fx, 8.3, fz); finBox.rotation.y = Math.PI / 2; finBox.castShadow = true; track.add(finBox);
  const finSide = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.6), finM); finSide.position.set(fx - 0.3, 8.3, fz); finSide.rotation.y = -Math.PI / 2; track.add(finSide);
  const finSide2 = finSide.clone(); finSide2.position.x = fx + 0.3; finSide2.rotation.y = Math.PI / 2; track.add(finSide2);
  // 결승선: 흰 줄
  const fline = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 31).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }));
  fline.position.set(fx, TRACK_Y + 0.02, fz + 15.4); track.add(fline);
  world.finish = { x: fx, z: fz };

  const shadows = [];
  buildStands(world, scene, shadows);
  buildScreen(world, scene);
  buildInfield(world, scene, shadows);
  buildSurroundings(world, scene, shadows);
  contactShadows(scene, shadows);

  world.gate = makeStartGate(); scene.add(world.gate);
  placeGate(world.gate, COURSES[1200]);
  return world;
}

// ── 관람대 두 동 (총 길이 약 210m, 6층) ──
function buildStands(world, scene, shadows) {
  const g = new THREE.Group(); scene.add(g);
  const front = OUTER_R + 30 + 14;
  const pave = new THREE.Mesh(new THREE.PlaneGeometry(250, 24).rotateX(-Math.PI / 2), mat('#ffffff', { map: tex(paveTexture(), 1) }));
  pave.material.map.repeat.set(30, 3); pave.position.set(97, 0.03, OUTER_R + 30 + 12); pave.receiveShadow = true; g.add(pave);
  const buildings = [
    { name: ['CLUB', '2관'], x0: -10, x1: 110 },
    { name: ['PONY DERBY', '1관'], x0: 114, x1: 204 },
  ];
  const wall = mat('#f6efe1', { roughness: 0.7 }), trim = mat('#4a4656', { roughness: 0.6 }), seatM = mat('#8fa6bd'), stepM = mat('#e9e1d2');
  const glass = mat('#9cc3dc', { roughness: 0.25, metalness: 0.1, emissive: '#2b4a63', emissiveIntensity: 0.25 });
  const lamp = mat('#ffe7a6', { emissive: '#ffd36b', emissiveIntensity: 0.9 });
  const crowd = [];
  for (const b of buildings) {
    const L = b.x1 - b.x0, cx = (b.x0 + b.x1) / 2, steps = 14;
    // 계단식 관람석: 단마다 둥근 턱
    for (let i = 0; i < steps; i++) {
      box(g, i % 2 ? stepM : seatM, L, 1.2 + i * 0.9, 1.7, cx, (1.2 + i * 0.9) / 2, front + i * 1.6 + 0.8, 0.25);
    }
    const H = 30, D = 26, bz = front + steps * 1.6 + D / 2;
    box(g, wall, L, H, D, cx, H / 2, bz, 1.6);
    // 층마다 유리창 띠와 진한 처마
    for (let f = 0; f < 6; f++) {
      const y = 14 + f * 2.6; if (y > H - 2) break;
      box(g, glass, L - 4, 1.6, 0.6, cx, y, bz - D / 2 - 0.1, 0.25);
      box(g, glass, L - 4, 1.6, 0.6, cx, y, bz + D / 2 + 0.1, 0.25);
    }
    // 지붕: 관람석 위로 뻗은 둥근 캔틸레버 + 진한 테두리
    const roofTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const q = c.getContext('2d'); q.fillStyle = '#eef0f2'; q.fillRect(0, 0, 256, 64); for (let x = 0; x < 256; x += 16) { q.fillStyle = '#c9ced6'; q.fillRect(x, 0, 3, 64); q.fillStyle = '#ffffff'; q.fillRect(x + 4, 0, 2, 64) } return tex(c, 1) })();
    roofTex.repeat.set(L / 24, 1);
    const roof = box(g, mat('#ffffff', { roughness: 0.5, map: roofTex }), L + 4, 1.4, 38, cx, H - 0.5, bz - 12, 0.6);
    roof.rotation.x = -0.06;
    box(g, trim, L + 4.4, 1.0, 1.2, cx, H - 1.6, bz - 30.6, 0.45);
    for (let x = b.x0 + 8; x < b.x1; x += 22) box(g, wall, 1.4, H - 3, 1.4, x, (H - 3) / 2, front + 11, 0.5);
    // 처마 밑 조명
    for (let x = b.x0 + 4; x < b.x1 - 2; x += 6) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), lamp); l.position.set(x, H - 2.4, bz - 30); g.add(l) }
    // 간판 (경주로 쪽과 뒤쪽)
    const signT = tex(textTexture(b.name[0], { w: 1024, h: 170, bg: '#2f3a5c', fg: '#ffffff', font: '900 120px system-ui' }), 1);
    for (const [z, ry] of [[bz - D / 2 - 0.9, Math.PI], [bz + D / 2 + 0.9, 0]]) {
      const sign = new THREE.Mesh(rbox(36, 6, 0.8, 0.35), [trim, trim, trim, trim, new THREE.MeshBasicMaterial({ map: signT }), new THREE.MeshBasicMaterial({ map: signT })]);
      sign.position.set(cx, H + 3.6, z); sign.rotation.y = ry; g.add(sign);
    }
    const ksign = new THREE.Mesh(new THREE.PlaneGeometry(16, 4), new THREE.MeshBasicMaterial({ map: tex(textTexture(b.name[1], { w: 512, h: 128, bg: '#ffffff', fg: '#2f3a5c', font: '900 96px system-ui' }), 1) }));
    ksign.position.set(cx, H - 4.5, bz - D / 2 - 0.5); ksign.rotation.y = Math.PI; g.add(ksign);
    const r = rnd(b.x0 * 13 + 7);
    for (let i = 0; i < steps; i++) for (let x = b.x0 + 1.2; x < b.x1 - 1; x += 1.55) if (r() < 0.72) crowd.push([x + r() * 0.4, 1.2 + i * 0.9, front + i * 1.6 + 0.9]);
  }
  const r = rnd(99);
  for (let i = 0; i < 420; i++) crowd.push([-8 + r() * 210, 0, OUTER_R + 30 + 3 + r() * 18]);
  world.crowd = makeCrowd(g, crowd);
  // 야간경마 조명탑
  const towerM = mat('#e8e6ee', { roughness: 0.5 });
  for (const [x, z] of [[-60, OUTER_R + 26], [250, OUTER_R + 26], [-60, -OUTER_R - 32], [250, -OUTER_R - 32], [-400, 0], [400, 0]]) {
    const t = new THREE.Group(); t.position.set(x, 0, z); g.add(t);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 32, 12).translate(0, 16, 0), towerM); pole.castShadow = true; t.add(pole);
    const head = new THREE.Mesh(rbox(9, 5, 1.6, 0.6), mat('#3b3a45')); head.position.y = 33.5; t.add(head);
    for (let i = 0; i < 6; i++) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.9, 16), lamp); l.position.set(-3 + (i % 3) * 3, 32.3 + Math.floor(i / 3) * 2.4, 0.82); t.add(l) }
    t.rotation.y = Math.atan2(97 - x, 0 - z); // 경주로 쪽으로 돌리기만 (기울이지 않음)
    shadows.push([x, 0, z, 3]);
  }
}

// ── 초대형 전광판 (127m) ──
function buildScreen(world, scene) {
  const g = new THREE.Group(); scene.add(g);
  const W = 127, H = 13, cx = 95, z = INNER_R - 24, y = 9;
  const frame = mat('#2d2c38', { roughness: 0.5 });
  box(g, frame, W + 2.4, H + 2.4, 2.4, cx, y + H / 2, z, 0.8);
  for (const dx of [-45, -15, 15, 45]) box(g, frame, 1.8, y, 1.8, cx + dx, y / 2, z, 0.6);
  const side = 38, live = W - side * 2;
  const cv = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t };
  const leftC = document.createElement('canvas'); leftC.width = 768; leftC.height = 260;
  const rightC = document.createElement('canvas'); rightC.width = 768; rightC.height = 260;
  const leftT = cv(leftC), rightT = cv(rightC);
  const rt = new THREE.WebGLRenderTarget(768, 256, { colorSpace: THREE.SRGBColorSpace });
  const mk = (w, map, x) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), new THREE.MeshBasicMaterial({ map, toneMapped: false })); m.position.set(x, y + H / 2, z + 1.25); g.add(m); return m };
  mk(side - 0.6, leftT, cx - W / 2 + side / 2);
  const liveMesh = mk(live - 0.6, rt.texture, cx);
  mk(side - 0.6, rightT, cx + W / 2 - side / 2);
  world.screen = { rt, leftC, rightC, leftT, rightT, aspect: live / H, liveMesh };
}

// ── 경주로 안쪽 가족공원 ──
function buildInfield(world, scene, shadows) {
  const g = new THREE.Group(); scene.add(g);
  const r = rnd(42);
  {
    const c = document.createElement('canvas'); c.width = c.height = 256; const q = c.getContext('2d');
    for (let i = 0; i < 8; i++) { q.fillStyle = i % 2 ? '#86c15a' : '#97cc66'; q.fillRect(0, i * 32, 256, 32) }
    for (let i = 0; i < 9000; i++) { q.fillStyle = Math.random() < 0.5 ? 'rgba(40,90,30,0.1)' : 'rgba(230,255,190,0.1)'; q.fillRect(Math.random() * 256, Math.random() * 256, 1, 2) }
    const sh = new THREE.Shape(), R = INNER_R - 2.8, h = STRAIGHT / 2;
    sh.absarc(h, 0, R, -Math.PI / 2, Math.PI / 2, false); sh.absarc(-h, 0, R, Math.PI / 2, Math.PI * 1.5, false);
    const t = tex(c, 1); t.repeat.set(1 / 64, 1 / 64);
    const lawn = new THREE.Mesh(new THREE.ShapeGeometry(sh, 48).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, side: THREE.DoubleSide }));
    lawn.position.y = 0.015; lawn.receiveShadow = true; g.add(lawn);
  }
  // 연못: 가장자리는 얕은 물빛, 가운데는 진한 물빛 + 둥근 돌
  const pondPts = [];
  for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, k = 1 + 0.12 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5); pondPts.push([-110 + Math.cos(a) * 62 * k, 18 + Math.sin(a) * 34 * k]) }
  const shape = new THREE.Shape(pondPts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const wg = new THREE.ShapeGeometry(shape, 24).rotateX(-Math.PI / 2);
  const wp = wg.attributes.position, wc = [], deep = new THREE.Color('#4fa6cf'), shallow = new THREE.Color('#9fe0e6'), tc = new THREE.Color();
  for (let i = 0; i < wp.count; i++) { const dx = (wp.getX(i) + 110) / 62, dz = (wp.getZ(i) - 18) / 34; tc.copy(deep).lerp(shallow, Math.min(1, Math.hypot(dx, dz) ** 3)); wc.push(tc.r, tc.g, tc.b) }
  wg.setAttribute('color', new THREE.Float32BufferAttribute(wc, 3));
  const water = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.05 }));
  water.position.y = 0.06; g.add(water);
  const rocks = [], lily = [];
  pondPts.forEach(([x, z], i) => { if (i % 2 === 0 || r() < 0.4) { const s = 1.4 + r() * 2.4; rocks.push([x + (r() - 0.5) * 3, 0, z + (r() - 0.5) * 3, s, r() * 6]) } });
  for (let i = 0; i < 26; i++) lily.push([-110 + (r() - 0.5) * 80, 0.1, 18 + (r() - 0.5) * 40, 1 + r(), r() * 6]);
  scatter(g, rockGeometry(3), vmat({ color: '#c9c6c0' }), rocks, { colors: () => '#ffffff' });
  scatter(g, new THREE.CircleGeometry(1, 12, 0.3, Math.PI * 1.8).rotateX(-Math.PI / 2), mat('#6fbf5a'), lily, { shadow: false });
  // 산책로 (안쪽 둘레)
  const path = new THREE.Mesh(strip((u, l, o) => loopPoint(INNER, u, l, o), 0, INNER_LAP, 3, -22, -18, 0.05, 0.05), mat('#ead9b8'));
  path.receiveShadow = true; g.add(path);
  const cross = new THREE.Mesh(new THREE.PlaneGeometry(330, 4).rotateX(-Math.PI / 2), mat('#ead9b8')); cross.position.set(0, 0.05, -40); g.add(cross);
  // 벚꽃길, 수국길, 꽃밭
  const cherry = [], green = [], bushes = [], flowersW = [], flowersY = [], flowersP = [];
  const pp = {};
  for (let u = 0; u < INNER_LAP; u += 14) {
    loopPoint(INNER, u, -15.5, pp); cherry.push([pp.x, 0, pp.z, 12 + r() * 3, r() * 6]);
    loopPoint(INNER, u + 7, -25, pp); bushes.push([pp.x, 0, pp.z, 2.2 + r() * 0.8, r() * 6]);
  }
  for (let x = -150; x <= 150; x += 16) { cherry.push([x, 0, -34, 11 + r() * 3, r() * 6]); cherry.push([x + 8, 0, -46, 11 + r() * 3, r() * 6]) }
  for (let i = 0; i < 46; i++) { const a = r() * Math.PI * 2; green.push([-110 + Math.cos(a) * (76 + r() * 14), 0, 18 + Math.sin(a) * (45 + r() * 10), 12 + r() * 6, r() * 6]) }
  for (let i = 0; i < 1600; i++) {
    const a = r() * Math.PI * 2, rr = 70 + r() * 30, x = -110 + Math.cos(a) * rr * 1.1, z = 18 + Math.sin(a) * rr * 0.62;
    const k = r(); (k < 0.55 ? flowersW : k < 0.8 ? flowersY : flowersP).push([x, 0, z, 1.6 + r() * 0.8, r() * 6]);
  }
  // 울타리 안쪽을 따라 꽃
  for (let u = 0; u < OUTER_LAP; u += 3) { loopPoint(OUTER, u, -3.6 - r() * 1.5, pp); (r() < 0.6 ? flowersW : flowersY).push([pp.x, 0, pp.z, 1.2 + r() * 0.6, r() * 6]) }
  const leafM = vmat();
  scatter(g, roundTreeGeometry(), leafM, cherry, { colors: () => ['#ffc6d6', '#ffb3c8', '#ffd3df'][(r() * 3) | 0] });
  scatter(g, roundTreeGeometry(), leafM, green, { colors: () => ['#7cc35a', '#6db552', '#8acb63'][(r() * 3) | 0] });
  scatter(g, bushGeometry(), leafM, bushes, { colors: (i) => ['#9bb5f0', '#b99be6', '#a8c8f5', '#e4a3d4'][i % 4] });
  scatter(g, flowerGeometry('#ffffff', '#ffd23f'), vmat(), flowersW, { shadow: false });
  scatter(g, flowerGeometry('#ffe066', '#f29e2e'), vmat(), flowersY, { shadow: false });
  scatter(g, flowerGeometry('#ffa8c5', '#ffd23f'), vmat(), flowersP, { shadow: false });
  for (const t of [...cherry, ...green]) shadows.push([t[0], 0, t[2], t[3] * 0.42]);
  for (const t of rocks) shadows.push([t[0], 0, t[2], t[3] * 1.2]);
}

// ── 주변: 예시장, 마사, 숲, 바위, 언덕, 원경 산, 구름 ──
function buildSurroundings(world, scene, shadows) {
  const g = new THREE.Group(); scene.add(g);
  const r = rnd(2024);
  // 예시장 (관람대 뒤)
  const pz = OUTER_R + 30 + 14 + 22 + 26 + 46;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 64).scale(34, 20, 1).rotateX(-Math.PI / 2), mat('#f0c79a', { map: tex(sandTexture(), 1) })); ring.material.map.repeat.set(4, 4);
  ring.position.set(95, 0.06, pz); ring.receiveShadow = true; g.add(ring);
  const pts = []; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; pts.push(new THREE.Vector3(95 + Math.cos(a) * 34.8, 0, pz + Math.sin(a) * 20.8)) }
  toyFence(g, pts, true);
  box(g, mat('#e9e1d2'), 70, 4, 10, 95, 2, pz + 28, 0.8);
  box(g, mat('#fbf8f2'), 72, 1, 13, 95, 7.5, pz + 28, 0.5);
  // 마사 (1·2코너 바깥): 크림 벽 + 박공지붕, 사이사이 모래 길
  const roofM = mat('#b65d4c', { roughness: 0.7 }), wallM = mat('#f6efe1'), doorM = mat('#9a6a48');
  const gable = (() => { const sh = new THREE.Shape(); sh.moveTo(-8, 0); sh.lineTo(0, 4.2); sh.lineTo(8, 0); sh.lineTo(-8, 0); return new THREE.ExtrudeGeometry(sh, { depth: 48, bevelEnabled: true, bevelSize: 0.4, bevelThickness: 0.4, bevelSegments: 2 }).translate(0, 0, -24) })();
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(140, 360).rotateX(-Math.PI / 2), mat('#e7cfa8', { roughness: 1 })); lane.position.set(497, 0.025, -26); lane.receiveShadow = true; g.add(lane);
  for (let i = 0; i < 7; i++) {
    const x = 470 + (i % 2) * 55, z = -170 + i * 48;
    box(g, wallM, 46, 5, 12, x, 2.5, z, 0.5);
    const roof = new THREE.Mesh(gable, roofM); roof.rotation.y = Math.PI / 2; roof.position.set(x, 5, z); roof.castShadow = roof.receiveShadow = true; g.add(roof);
    for (let k = 0; k < 7; k++) { const w = new THREE.Mesh(rbox(2.4, 3, 0.35, 0.3), doorM); w.position.set(x - 18 + k * 6, 1.6, z - 6.05); g.add(w) }
    shadows.push([x, 0, z, 20]);
  }
  // 말박물관 (관람대 서쪽)
  box(g, mat('#f3ead8'), 34, 9, 22, -120, 4.5, 260, 1.2);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(9, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), mat('#6fa7b8', { roughness: 0.4 })); dome.position.set(-120, 9, 260); dome.castShadow = true; g.add(dome);
  const ms = new THREE.Mesh(new THREE.PlaneGeometry(14, 3), new THREE.MeshBasicMaterial({ map: tex(textTexture('말박물관', { w: 512, h: 110, bg: '#2f3a5c', fg: '#fff', font: '900 80px system-ui' }), 1) }));
  ms.position.set(-120, 6.5, 248.9); ms.rotation.y = Math.PI; g.add(ms);
  shadows.push([-120, 0, 260, 22]);
  // 포니 놀이터: 울타리 친 풀밭에서 노는 조랑말 (기수 없는 말은 없어서 서 있는 말 그림을 씀)
  const pl = []; for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2; pl.push(new THREE.Vector3(-340 + Math.cos(a) * 24, 0, 215 + Math.sin(a) * 17)) }
  toyFence(g, pl, true);
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 48).scale(19, 13, 1).rotateX(-Math.PI / 2), mat('#f0c79a')); ring2.position.set(-340, 0.04, 215); g.add(ring2);
  world.ponyLand = { x: -340, z: 215 };
  const sign = new THREE.Mesh(rbox(12, 3, 0.6, 0.3), [mat('#ffffff'), mat('#ffffff'), mat('#ffffff'), mat('#ffffff'), new THREE.MeshBasicMaterial({ map: tex(textTexture('포니 놀이터', { w: 512, h: 128, bg: '#ff8e9a', fg: '#fff', font: '900 90px system-ui' }), 1) }), mat('#ffffff')]);
  sign.position.set(-340, 4.2, 233); g.add(sign);
  for (const sx of [-5.5, 5.5]) { const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 4, 8).translate(0, 2, 0), mat('#ffffff')); p2.position.set(-340 + sx, 0, 233); g.add(p2) }
  // 주차장
  {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const q = c.getContext('2d');
    q.fillStyle = '#a7a9a6'; q.fillRect(0, 0, 256, 128); q.fillStyle = '#f4f4ee';
    for (let x = 4; x < 256; x += 16) { q.fillRect(x, 6, 2, 46); q.fillRect(x, 76, 2, 46) }
    const t = tex(c, 1); t.repeat.set(5, 2);
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(170, 80).rotateX(-Math.PI / 2), mat('#ffffff', { map: t }));
    lot.position.set(-260, 0.03, 330); lot.receiveShadow = true; g.add(lot);
  }
  // 숲: 공원 둘레는 촘촘히, 언덕에는 무리지어
  const pines = [], rounds = [], bushes = [], rocks = [];
  const put = (list, x, z, s) => { const y = groundHeight(x, z); list.push([x, y, z, s, r() * 6]); return y };
  for (let i = 0; i < 70; i++) put(pines, -170 + r() * 90, 200 + r() * 60, 15 + r() * 6); // 솔밭
  for (let x = -340; x <= -180; x += 20) { put(rounds, x, 287, 11 + r() * 3); put(rounds, x, 373, 11 + r() * 3) }
  for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; put(rounds, -340 + Math.cos(a) * 36, 215 + Math.sin(a) * 28, 11 + r() * 4) }
  for (const gv of GROVES) {
    const n = Math.round(gv.r * gv.r / 190);
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * gv.r, x = gv.x + Math.cos(a) * d, z = gv.z + Math.sin(a) * d;
      const edge = d / gv.r;
      put((gv.pine ? r() < 0.85 : r() < 0.2) ? pines : rounds, x, z, (22 - edge * 8) + r() * 8);
    }
    // 가장자리: 덤불과 바위 몇 개
    for (let i = 0; i < gv.r / 6; i++) { const a = r() * Math.PI * 2, d = gv.r * (0.95 + r() * 0.25); put(bushes, gv.x + Math.cos(a) * d, gv.z + Math.sin(a) * d, 5 + r() * 4) }
    for (let i = 0; i < 3; i++) if (r() < 0.6) { const a = r() * Math.PI * 2, d = gv.r * (0.9 + r() * 0.2); put(rocks, gv.x + Math.cos(a) * d, gv.z + Math.sin(a) * d, 3 + r() * 5) }
  }
  // 공원 둘레 나무 띠
  for (let i = 0; i < 260; i++) {
    const side = r(), t = r();
    let x, z;
    if (side < 0.5) { x = PARK.x0 + t * (PARK.x1 - PARK.x0); z = side < 0.25 ? PARK.z0 - 10 - r() * 30 : PARK.z1 + 10 + r() * 30 }
    else { z = PARK.z0 + t * (PARK.z1 - PARK.z0); x = side < 0.75 ? PARK.x0 - 10 - r() * 30 : PARK.x1 + 10 + r() * 30 }
    put(r() < 0.5 ? pines : rounds, x, z, 15 + r() * 9);
  }
  const leafM = vmat();
  // 가까운 나무만 그림자를 드리움 (먼 숲은 접지 그림자만)
  const near = t => parkDist(t[0], t[2]) < 60;
  const pineCol = () => ['#5c9e4c', '#4f9045', '#6aa955'][(r() * 3) | 0], roundCol = () => ['#7cc35a', '#6db552', '#94cf68'][(r() * 3) | 0];
  scatter(g, pineGeometry(), leafM, pines.filter(near), { colors: pineCol });
  scatter(g, pineGeometry(), leafM, pines.filter(t => !near(t)), { colors: pineCol, shadow: false });
  scatter(g, roundTreeGeometry(2), leafM, rounds.filter(near), { colors: roundCol });
  scatter(g, roundTreeGeometry(1), leafM, rounds.filter(t => !near(t)), { colors: roundCol, shadow: false });
  scatter(g, bushGeometry(), leafM, bushes, { colors: () => ['#6db552', '#7cc35a'][(r() * 2) | 0] });
  scatter(g, rockGeometry(7), vmat({ color: '#c4c1bb' }), rocks, { colors: () => '#ffffff' });
  for (const t of pines) shadows.push([t[0], t[1], t[2], t[3] * 0.45]);
  for (const t of rounds) shadows.push([t[0], t[1], t[2], t[3] * 0.4]);
  // 원경 산: 둥근 봉우리가 겹친 푸른 산맥 
  const hump = new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2);
  const range = (cx, cz, ang, len, h, seed, color) => {
    const rr = rnd(seed), m = mat(color, { roughness: 1 }), n = Math.round(len / 260) + 3;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1) - 0.5, hh = h * (0.55 + 0.45 * Math.sin((t + 0.5) * Math.PI)) * (0.75 + rr() * 0.4);
      const w = 260 + rr() * 180;
      const mm = new THREE.Mesh(hump, m); mm.scale.set(w, hh, w * 0.7);
      mm.position.set(cx + Math.cos(ang) * t * len, -5, cz + Math.sin(ang) * t * len); mm.rotation.y = -ang; g.add(mm);
    }
  };
  range(-150, -2350, 0, 1900, 520, 3, '#7fa7c9');
  range(-300, -1900, 0.1, 1300, 300, 4, '#86b28a');
  range(1900, 1300, -0.8, 1700, 560, 5, '#7ea6c8');
  range(1500, 1050, -0.8, 1100, 280, 6, '#8ab48c');
  range(-2100, -300, 1.4, 1700, 380, 11, '#84aacb');
  range(-1500, 1800, 0.6, 1500, 300, 13, '#86adcd');
  range(600, 2500, 0, 1800, 340, 17, '#88afcf');
  // 구름: 둥실한 흰 덩어리
  const cloudM = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#e8f0f8', emissiveIntensity: 0.7, fog: false });
  const blob = new THREE.IcosahedronGeometry(1, 2);
  for (let i = 0; i < 18; i++) {
    const cg = new THREE.Group(), a = r() * Math.PI * 2, R = 1300 + r() * 1300;
    const n = 5 + (r() * 3 | 0);
    for (let k = 0; k < n; k++) { const m = new THREE.Mesh(blob, cloudM); const s = 45 + r() * 45 - Math.abs(k - n / 2) * 8; m.scale.set(s, s * 0.8, s * 0.75); m.position.set((k - n / 2) * 55, r() * 25 + (k % 2) * 18, r() * 30); cg.add(m) }
    cg.position.set(Math.cos(a) * R, 420 + r() * 280, Math.sin(a) * R); cg.lookAt(0, cg.position.y, 0); g.add(cg);
  }
}

// 관객: 사용자가 준 캐릭터 12종 (아틀라스 4×3) – 경주로 쪽을 보고 서거나 앉음
function makeCrowd(group, spots) {
  const t = new THREE.TextureLoader().load(crowdAtlas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshBasicMaterial({ map: t, alphaTest: 0.45, side: THREE.DoubleSide, toneMapped: false });
  m.alphaToCoverage = true;
  const cell = new Float32Array(spots.length), flip = new Float32Array(spots.length);
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aCell; attribute float aFlip;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (vec2(mix(uv.x, 1.0 - uv.x, aFlip), uv.y) + vec2(mod(aCell, 4.0), 2.0 - floor(aCell / 4.0))) / vec2(4.0, 3.0);');
  };
  const geo = new THREE.PlaneGeometry(1.55, 2.07).translate(0, 1.0, 0);
  const inst = new THREE.InstancedMesh(geo, m, spots.length);
  const r = rnd(777), M = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  spots.forEach(([x, y, z], i) => {
    const s = 0.92 + r() * 0.18;
    M.compose(v.set(x, y, z), q.setFromAxisAngle(up, Math.PI + (r() - 0.5) * 0.35), sc.set(s, s, s));
    inst.setMatrixAt(i, M);
    cell[i] = Math.floor(r() * 12); flip[i] = r() < 0.5 ? 1 : 0;
    const k = 0.88 + r() * 0.12; inst.setColorAt(i, c.setRGB(k, k, k));
  });
  geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 1));
  geo.setAttribute('aFlip', new THREE.InstancedBufferAttribute(flip, 1));
  group.add(inst);
  return inst;
}
