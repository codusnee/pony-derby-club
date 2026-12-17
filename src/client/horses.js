// 말·기수: 승인된 이미지 스프라이트를 3D 공간에 세운 빌보드
import * as THREE from 'three';
import { GATE_COLORS, TRACK_Y } from './world.js';
import rearBlueA from '../../assets/clean/rear_blue_a.webp';
import rearBlueB from '../../assets/clean/rear_blue_b.webp';
import rearRedA from '../../assets/clean/rear_red_a.webp';
import rearRedB from '../../assets/clean/rear_red_b.webp';
import sideBlueA from '../../assets/clean/side_blue_a.webp';
import sideBlueB from '../../assets/clean/side_blue_b.webp';
import sideRedA from '../../assets/clean/side_red_a.webp';
import sideRedB from '../../assets/clean/side_red_b.webp';
import standBlue from '../../assets/clean/stand_blue.webp';
import standRed from '../../assets/clean/stand_red.webp';

export const STAND_SRC = [standBlue, standRed];
const SRC = {
  blue: { rear: [rearBlueA, rearBlueB], side: [sideBlueA, sideBlueB], stand: standBlue },
  red: { rear: [rearRedA, rearRedB], side: [sideRedA, sideRedB], stand: standRed },
};
// 외모: base(파란 여자 기수/빨간 남자 기수 원본), coat(말 털색), helmet·silk(헬멧·기수복 색상), size
// 원본 두 기수는 그대로 두고, 나머지 말은 이름마다 고정된 외모를 가짐
export const ORIGINAL = [{ base: 'blue' }, { base: 'red' }];
export const NAME_LOOKS = [
  { base: 'blue', coat: 'bay', helmet: 132, silk: 48, size: 1.02 },
  { base: 'red', coat: 'grey', helmet: 210, silk: 210, size: 0.97 },
  { base: 'blue', coat: 'black', helmet: 52, silk: 0, size: 1.04 },
  { base: 'red', coat: 'buckskin', helmet: 284, silk: 284, size: 0.98 },
  { base: 'red', coat: 'liver', helmet: 132, silk: 132, size: 1.03 },
  { base: 'blue', coat: 'grey', helmet: 330, silk: 172, size: 0.96 },
  { base: 'blue', coat: 'buckskin', helmet: 20, silk: 20, size: 1.0 },
  { base: 'red', coat: 'black', helmet: 52, silk: 52, size: 1.01 },
  { base: 'blue', coat: 'liver', helmet: 0, silk: 300, size: 0.99 },
  { base: 'red', coat: 'bay', helmet: 172, silk: 172, size: 1.02 },
  { base: 'blue', coat: 'chestnut', helmet: 284, silk: 132, size: 0.97 },
  { base: 'red', coat: 'chestnut', helmet: 330, silk: 330, size: 1.0 },
];
export const LOOKS = [ORIGINAL[0], ORIGINAL[1], ...NAME_LOOKS.slice(0, 6)];
// 털색: [색상, 채도 배율, 밝기 배율]
const COATS = { bay: [14, 1.0, 0.62], black: [20, 0.35, 0.28], grey: null, buckskin: [38, 0.75, 1.12], liver: [10, 0.9, 0.48] };

function rgb2hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn;
  let h = 0;
  if (dl > 1e-4) { h = mx === r ? ((g - b) / dl) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4; h *= 60; if (h < 0) h += 360 }
  return [h, mx ? dl / mx : 0, mx];
}
function hsv2rgb(h, s, v) {
  const C = v * s, H = (((h % 360) + 360) % 360) / 60, X = C * (1 - Math.abs(H % 2 - 1)), m = v - C;
  const t = [[C, X, 0], [X, C, 0], [0, C, X], [0, X, C], [X, 0, C], [C, 0, X]][Math.floor(H) % 6];
  return [t[0] + m, t[1] + m, t[2] + m];
}
// kind: side/rear/stand – 기수 몸 영역은 털색 변경에서 제외
function recolor(img, look, kind) {
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  if (look.helmet == null && !look.coat) return c;
  const W = c.width, Hh = c.height, d = g.getImageData(0, 0, W, Hh), a = d.data;
  const coat = look.coat && look.coat !== 'chestnut' ? look.coat : null, cf = coat && COATS[coat];
  const helmetY = kind === 'rear' ? 0.22 : 0.2;
  for (let y = 0; y < Hh; y++) {
    const fy = y / Hh;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4; if (!a[i + 3]) continue;
      const fx = x / W;
      const r = a[i] / 255, gg = a[i + 1] / 255, b = a[i + 2] / 255;
      const [h, s, v] = rgb2hsv(r, gg, b);
      let out = null;
      // 헬멧·기수복
      if (look.helmet != null) {
        const hit = look.base === 'blue' ? h > 190 && h < 255 && s > 0.18 : (h > 345 || h < 9) && s > 0.42 && v > 0.3;
        if (hit) { const hue = fy < helmetY ? look.helmet : look.silk; const vv = Math.min(1, v * (hue > 30 && hue < 70 ? 1.2 : 1)); out = hsv2rgb(hue, Math.min(1, s * 1.05), vv) }
      }
      // 말 털
      if (!out && coat && h > 6 && h < 34 && s > 0.48 && v > 0.38) {
        const rider = kind === 'rear' ? fy < 0.42 : fx > 0.38 && fx < 0.76 && fy < 0.42;
        if (!rider) {
          const w = Math.min(1, (s - 0.48) / 0.12) * Math.min(1, (v - 0.38) / 0.1);
          let n;
          if (!cf) n = hsv2rgb(30, s * 0.08, Math.min(1, 0.55 + v * 0.45));
          else n = hsv2rgb(cf[0], Math.min(1, s * cf[1]), Math.min(1, v * cf[2]));
          out = [r + (n[0] - r) * w, gg + (n[1] - gg) * w, b + (n[2] - b) * w];
        }
      }
      if (out) { a[i] = out[0] * 255; a[i + 1] = out[1] * 255; a[i + 2] = out[2] * 255 }
    }
  }
  g.putImageData(d, 0, 0);
  return c;
}

// 출전표 등에 쓰는 작은 초상 (서 있는 모습)
const thumbs = new Map();
export function lookThumb(look) {
  const key = [look.base, look.coat, look.helmet, look.silk].join(':');
  if (!thumbs.has(key)) { const c = recolor(images[look.base].stand, look, 'stand'), t = document.createElement('canvas'); t.width = 120; t.height = Math.round(120 * c.height / c.width); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height); thumbs.set(key, t.toDataURL()) }
  return thumbs.get(key);
}
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src });
const cache = new Map();
let images;
export async function loadSprites() {
  images = {};
  for (const [k, v] of Object.entries(SRC)) images[k] = { rear: await Promise.all(v.rear.map(load)), side: await Promise.all(v.side.map(load)), stand: await load(v.stand) };
}
// 시작할 때 모든 외모를 미리 만들어 둠 (경주 시작이 늦어지지 않게)
export async function preloadLooks(list) { for (const l of list) { lookTextures(l); await new Promise(ok => setTimeout(ok, 0)) } }
function lookTextures(look) {
  const key = [look.base, look.coat, look.helmet, look.silk].join(':');
  if (cache.has(key)) return cache.get(key);
  const im = images[look.base];
  const T = c => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t };
  const out = {
    rear: im.rear.map(i => T(recolor(i, look, 'rear'))),
    side: im.side.map(i => T(recolor(i, look, 'side'))),
    stand: T(recolor(im.stand, look, 'stand')),
    aspect: { rear: im.rear[0].width / im.rear[0].height, side: im.side[0].width / im.side[0].height, stand: im.stand.width / im.stand.height },
  };
  cache.set(key, out);
  return out;
}

function shadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), grd = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  grd.addColorStop(0, 'rgba(60,40,20,0.55)'); grd.addColorStop(1, 'rgba(60,40,20,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
let shadowTex;

function tagTexture(gate, name, me) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = me ? 'rgba(255,214,90,0.95)' : 'rgba(30,34,44,0.78)';
  g.beginPath(); g.roundRect(2, 6, 252, 52, 26); g.fill();
  g.fillStyle = GATE_COLORS[gate]; g.beginPath(); g.arc(32, 32, 22, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
  g.fillStyle = gate === 0 || gate === 4 ? '#222' : '#fff'; g.font = '900 28px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(gate + 1, 32, 33);
  g.fillStyle = me ? '#2a2230' : '#fff'; g.font = '800 26px system-ui'; g.textAlign = 'left'; g.fillText(name.slice(0, 8), 62, 33);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const H = 2.7; // 스프라이트 높이 (m)
export class HorseView {
  constructor(scene, gate, look, name, me = false) {
    shadowTex ||= shadowTexture();
    this.gate = gate; this.tex = lookTextures(look); this.phase = gate * 0.37; this.size = look.size || 1;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex.stand, transparent: true, alphaTest: 0.03, depthWrite: true, side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), this.mat);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    this.shadow.position.y = 0.07; this.shadow.renderOrder = 1;
    this.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTexture(gate, name, me), depthTest: false, transparent: true }));
    this.tag.scale.set(2.8, 0.7, 1); this.tag.renderOrder = 10;
    this.group = new THREE.Group(); this.group.add(this.mesh, this.shadow, this.tag);
    scene.add(this.group);
  }
  // pt: 경로 위 위치/진행방향, running: 달리는 중, dp: 이번 프레임 이동 거리
  update(pt, cam, running, dp, opacity = 1) {
    const { x, z, hx, hz } = pt;
    this.phase += dp / 3.4;
    const bob = running ? Math.abs(Math.sin(this.phase * Math.PI)) * 0.12 : 0;
    this.group.position.set(x, TRACK_Y, z);
    let dx = x - cam.position.x, dz = z - cam.position.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const dot = hx * dx + hz * dz;
    let map, asp;
    if (!running) { map = this.tex.stand; asp = this.tex.aspect.stand }
    else if (dot > 0.72) { map = this.tex.rear[Math.floor(this.phase) % 2]; asp = this.tex.aspect.rear }
    else { map = this.tex.side[Math.floor(this.phase) % 2]; asp = this.tex.aspect.side }
    const view = map === this.tex.rear[0] || map === this.tex.rear[1];
    if (this.mat.map !== map) { this.mat.map = map; this.mat.needsUpdate = true }
    // 화면 오른쪽으로 달리면 좌우 반전 (원본은 왼쪽을 봄)
    const right = -dz * hx + dx * hz;
    const flip = !view && right > 0 ? -1 : 1;
    const h = (view ? H * 0.98 : H) * this.size;
    this.mesh.scale.set(h * asp * flip, h, 1);
    this.mesh.position.y = bob;
    this.mesh.rotation.y = Math.atan2(-dx, -dz);
    this.shadow.scale.set(1.3, 1, 3.4);
    this.shadow.rotation.y = Math.atan2(hx, hz);
    this.tag.position.set(0, h + 0.7 + bob, 0);
    this.mat.opacity = opacity; this.mat.transparent = true;
  }
  dispose(scene) { scene.remove(this.group) }
}
