// Small synthesised sounds, so there are no audio files to load.
let ctx, noise;
export function unlockAudio() {
  ctx ??= new AudioContext();
  ctx.resume();
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
}
function burst(freq, q, gain, length, type = 'bandpass') {
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
  src.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + length);
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(t, Math.random()); src.stop(t + length);
}
function tone(from, to, gain, length, delay = 0) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
  o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + length);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + length);
}
export function playCue(name) {
  if (!ctx) return;
  if (name === 'mistake') { tone(520, 440, 0.35, 0.16); tone(370, 290, 0.4, 0.3, 0.17); }
  else if (name === 'retry') tone(420, 760, 0.3, 0.14);
}
export function playEvent(e) {
  if (!ctx) return;
  if (e.type === 'hit') {
    const power = Math.min(1, e.speed / 110);
    tone(320 + 160 * power, 130, 0.25 + 0.35 * power, 0.09); burst(1500, 1, 0.3 + 0.5 * power, 0.05);
  } else if (e.type === 'floor') burst(420, 1.2, 0.4, 0.06);
  else if (e.type === 'glass') { tone(190, 90, 0.45, 0.16); burst(700, 2, 0.3, 0.08); }
  else if (e.type === 'mesh') { burst(3200, 3, 0.35, 0.3); burst(5200, 6, 0.2, 0.4); }
  else if (e.type === 'net') burst(260, 0.8, 0.5, 0.15);
  else if (e.type === 'point') burst(1300, 0.5, 0.2, 1.6);
}
