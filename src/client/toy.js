// 장난감 디오라마 소품: 둥근 나무·덤불·바위·꽃·울타리, 접지 그림자
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function rnd(seed) { let s = seed >>> 0; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296 }
export const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, ...o });

// 높이에 따라 아래쪽을 어둡게 (가짜 앰비언트 오클루전)
function shadeByY(g, y0, y1, dark = 0.55, color = null) {
  const p = g.attributes.position, c = [], base = new THREE.Color(color || '#ffffff');
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, (p.getY(i) - y0) / (y1 - y0)));
    const k = dark + (1 - dark) * Math.pow(t, 0.7);
    c.push(base.r * k, base.g * k, base.b * k);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}
function tint(g, color) {
  const n = g.attributes.position.count, c = new THREE.Color(color), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const strip = g => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g };

// 층층이 볼록한 소나무 (높이 1 기준)
export function pineGeometry() {
  const tiers = [], prof = [[0, 1], [0.22, 0.86], [0.52, 0.42], [0.66, 0.18], [0.62, 0.06], [0.45, 0], [0, 0.02]];
  const spec = [[0.95, 0.42, 0.42], [0.8, 0.36, 0.64], [0.6, 0.3, 0.84]];
  for (const [w, h, y] of spec) {
    const pts = prof.map(([x, yy]) => new THREE.Vector2(x * w, yy * h));
    const g = new THREE.LatheGeometry(pts, 10).translate(0, y - h * 0.15, 0);
    shadeByY(g, y - h * 0.15, y + h * 0.7, 0.62);
    tiers.push(strip(g));
  }
  const trunk = tint(strip(new THREE.CylinderGeometry(0.06, 0.09, 0.32, 8).translate(0, 0.16, 0)), '#9a6a48');
  return mergeGeometries([...tiers.map(g => g), trunk]);
}
// 둥근 활엽수
export function roundTreeGeometry(detail = 2) {
  const parts = [[0, 0.62, 0, 0.36], [0.2, 0.52, 0.08, 0.26], [-0.18, 0.54, -0.06, 0.27], [0.02, 0.8, -0.05, 0.25], [-0.05, 0.5, 0.2, 0.22]];
  const gs = parts.map(([x, y, z, r]) => shadeByY(strip(new THREE.IcosahedronGeometry(r, detail).translate(x, y, z)), 0.28, 1.0, 0.6));
  gs.push(tint(strip(new THREE.CylinderGeometry(0.05, 0.08, 0.45, 8).translate(0, 0.22, 0)), '#9a6a48'));
  return mergeGeometries(gs);
}
export function bushGeometry() {
  const parts = [[0, 0.32, 0, 0.42], [0.36, 0.24, 0.05, 0.32], [-0.34, 0.25, -0.04, 0.33], [0.05, 0.22, 0.3, 0.3]];
  return mergeGeometries(parts.map(([x, y, z, r]) => shadeByY(strip(new THREE.IcosahedronGeometry(r, 2).translate(x, y, z)), 0, 0.7, 0.55)));
}
export function rockGeometry(seed) {
  const g = strip(new THREE.IcosahedronGeometry(1, 2)), p = g.attributes.position, r = rnd(seed);
  const k = [r() * 3, r() * 3, r() * 3];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.12 * Math.sin(x * 3 + k[0]) * Math.cos(z * 2.6 + k[1]) + 0.08 * Math.sin(y * 4 + k[2]);
    p.setXYZ(i, x * n * 1.15, Math.max(-0.2, y) * n * 0.75, z * n);
  }
  g.computeVertexNormals();
  return shadeByY(g, -0.2, 0.8, 0.6);
}
export function flowerGeometry(petal = '#ffffff', heart = '#ffd23f') {
  // 위에서 보는 꽃: 다섯 잎 원판 + 가운데 (가벼운 도형)
  const ps = [];
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; ps.push(tint(strip(new THREE.CircleGeometry(0.075, 5).rotateX(-Math.PI / 2).translate(Math.cos(a) * 0.08, 0.3, Math.sin(a) * 0.08)), petal)) }
  ps.push(tint(strip(new THREE.CircleGeometry(0.055, 6).rotateX(-Math.PI / 2).translate(0, 0.31, 0)), heart));
  ps.push(tint(strip(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 3, 1, true).translate(0, 0.15, 0)), '#5a9a45'));
  return mergeGeometries(ps);
}
// 인스턴스 배치: list = [[x, y, z, scale, rotY, color?], ...]
export function scatter(group, geo, material, list, { shadow = true, colors = null, receive = true } = {}) {
  if (!list.length) return null;
  const m = new THREE.InstancedMesh(geo, material, list.length);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), e = new THREE.Euler(), c = new THREE.Color();
  list.forEach((it, i) => {
    const [x, y, z, sc, ry = 0, sy = 1] = it;
    M.compose(v.set(x, y, z), q.setFromEuler(e.set(0, ry, 0)), s.set(sc, sc * sy, sc)); m.setMatrixAt(i, M);
    if (colors) m.setColorAt(i, c.set(colors(i, it)));
  });
  m.castShadow = shadow; m.receiveShadow = receive; group.add(m); return m;
}

// 접지 그림자 (물체 밑의 부드러운 어둠)
let blobTex;
export function blobTexture() {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(30,45,20,0.42)'); grd.addColorStop(0.55, 'rgba(30,45,20,0.2)'); grd.addColorStop(1, 'rgba(30,45,20,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return (blobTex = new THREE.CanvasTexture(c));
}
export function contactShadows(group, list) {
  if (!list.length) return;
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), list.length);
  const M = new THREE.Matrix4();
  list.forEach(([x, y, z, r], i) => { M.makeScale(r * 2, 1, r * 2); M.setPosition(x, y + 0.04, z); m.setMatrixAt(i, M) });
  m.renderOrder = 1; group.add(m);
}

// 굵고 둥근 장난감 울타리: 둥근 머리 기둥 + 두 줄 가로대
export function toyFence(group, points, closed, { color = '#fffaf1', h = 1.15, gap = 2.6 } = {}) {
  const m = mat(color, { roughness: 0.55, emissive: '#fff6e8', emissiveIntensity: 0.32 });
  if (points.length < 2) return;
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  const len = curve.getLength(), segs = Math.max(4, Math.round(len / 2));
  for (const [hy, r] of [[h * 0.48, 0.085], [h * 0.86, 0.095]]) {
    const pts = curve.getSpacedPoints(segs).map(p => new THREE.Vector3(p.x, p.y + hy, p.z));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed), segs, r, 7, closed), m);
    tube.castShadow = true; tube.receiveShadow = true; group.add(tube);
  }
  const n = Math.max(2, Math.round(len / gap));
  const post = mergeGeometries([
    strip(new THREE.CylinderGeometry(0.13, 0.15, h, 8, 1, true).translate(0, h / 2, 0)),
    strip(new THREE.SphereGeometry(0.16, 8, 5).translate(0, h + 0.02, 0)),
  ]);
  const list = curve.getSpacedPoints(n).slice(0, closed ? n : n + 1).map(p => [p.x, p.y, p.z, 1]);
  scatter(group, post, m, list);
}
