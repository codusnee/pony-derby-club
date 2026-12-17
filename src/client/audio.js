// 간단한 효과음 (WebAudio 합성, 외부 음원 없음)
let ctx, master, crowdGain, muted = false;
export function unlock() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
      // 관중 소리: 걸러낸 잡음
      const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.6;
      crowdGain = ctx.createGain(); crowdGain.gain.value = 0;
      src.connect(bp); bp.connect(crowdGain); crowdGain.connect(master); src.start();
    }
    ctx.resume?.();
  } catch { }
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.6 }
export const isMuted = () => muted;
export function tone(hz, dur = 0.1, type = 'triangle', vol = 0.08, when = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(hz, t); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
export function hoof(vol = 0.05) {
  if (!ctx || muted) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.06);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.08);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.1);
}
export function crowd(level) { if (crowdGain) crowdGain.gain.setTargetAtTime(muted ? 0 : level * 0.12, ctx.currentTime, 0.4) }
// 출발 전 짧은 팡파르 (자체 작곡)
export function fanfare() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.22, 'square', 0.045, i * 0.14)) }
export function cheer() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.3, 'triangle', 0.07, i * 0.1)) }
