// 캔버스로 만드는 절차적 텍스처 (외부 이미지 없음)
import * as THREE from 'three';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')] }
function rand(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647 }

export function tex(c, repeat = 1, aniso = 8) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  return t;
}

// 바다모래 주로: 연한 베이지에 고운 입자 + 정지기(그레이더) 결
export function sandTexture() {
  const [c, g] = canvas(512, 512), r = rand(7);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26000; i++) {
    const v = r();
    g.fillStyle = v < 0.5 ? `rgba(120,95,65,${0.05 + r() * 0.1})` : `rgba(255,246,225,${0.06 + r() * 0.12})`;
    g.fillRect(r() * 512, r() * 512, 1 + r() * 1.6, 1 + r() * 1.6);
  }
  // 결: 진행 방향(u)으로 이어지는 줄
  for (let y = 0; y < 512; y += 6 + r() * 5) {
    g.fillStyle = `rgba(110,85,55,${0.04 + r() * 0.05})`; g.fillRect(0, y, 512, 1.4);
    g.fillStyle = `rgba(255,248,230,${0.05 + r() * 0.05})`; g.fillRect(0, y + 1.6, 512, 1);
  }
  // 발굽 자국
  for (let i = 0; i < 260; i++) {
    const x = r() * 512, y = r() * 512;
    g.fillStyle = 'rgba(95,72,48,0.16)'; g.beginPath(); g.ellipse(x, y, 3.2, 2.2, 0, 0, Math.PI * 2); g.fill();
  }
  return c;
}

export function grassTexture(base = '#7fae5a', stripe = true) {
  const [c, g] = canvas(512, 512), r = rand(11);
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  if (stripe) for (let x = 0; x < 512; x += 64) { g.fillStyle = 'rgba(255,255,220,0.06)'; g.fillRect(x, 0, 32, 512) }
  for (let i = 0; i < 30000; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(40,80,30,${0.06 + r() * 0.08})` : `rgba(220,240,170,${0.05 + r() * 0.08})`;
    g.fillRect(r() * 512, r() * 512, 1, 1 + r() * 3);
  }
  return c;
}

export function paveTexture() {
  const [c, g] = canvas(256, 256), r = rand(3);
  g.fillStyle = '#d9d3c7'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(120,110,95,0.35)'; g.lineWidth = 1.5;
  for (let i = 0; i <= 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke() }
  for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(90,80,70,${r() * 0.08})`; g.fillRect(r() * 256, r() * 256, 1, 1) }
  return c;
}

// 관람대 외벽: 층별 유리창 띠
export function facadeTexture(floors = 6, glass = '#8fb3c9') {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#f1ebdf'; g.fillRect(0, 0, 512, 512);
  const fh = 512 / floors;
  for (let f = 0; f < floors; f++) {
    const y = f * fh + fh * 0.22;
    const grd = g.createLinearGradient(0, y, 0, y + fh * 0.55);
    grd.addColorStop(0, glass); grd.addColorStop(1, '#5f8197');
    g.fillStyle = grd; g.fillRect(0, y, 512, fh * 0.55);
    g.fillStyle = 'rgba(255,255,255,0.55)';
    for (let x = 0; x < 512; x += 32) g.fillRect(x, y, 3, fh * 0.55);
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, y + 2, 512, 3);
  }
  return c;
}

export function textTexture(lines, { w = 1024, h = 256, bg = '#26303f', fg = '#fff6df', font = '900 120px system-ui, sans-serif', stroke = null } = {}) {
  const [c, g] = canvas(w, h);
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h) }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font;
  const L = Array.isArray(lines) ? lines : [lines];
  L.forEach((t, i) => {
    const y = h * (i + 0.5) / L.length;
    if (stroke) { g.lineWidth = 14; g.strokeStyle = stroke; g.strokeText(t, w / 2, y) }
    g.fillStyle = fg; g.fillText(t, w / 2, y);
  });
  return c;
}

export function waterTexture() {
  const [c, g] = canvas(256, 256), r = rand(5);
  g.fillStyle = '#7fc3cf'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 400; i++) { g.strokeStyle = `rgba(255,255,255,${0.1 + r() * 0.2})`; g.lineWidth = 1.2; const x = r() * 256, y = r() * 256; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 6, y - 2, x + 12, y); g.stroke() }
  return c;
}
