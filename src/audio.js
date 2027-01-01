// Small synthesised sounds, so there are no audio files to load.
let ctx, noise, muted = false;
export const setMuted = value => { muted = value; };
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
// Each note: from Hz, to Hz, loudness, length, delay. Good news rises, bad news falls.
const CUES = {
  mistake: [[520, 440, 0.35, 0.16], [370, 290, 0.4, 0.3, 0.17]],
  lost: [[523, 515, 0.3, 0.25], [440, 433, 0.3, 0.25, 0.2], [349, 300, 0.35, 0.6, 0.4]],
  retry: [[420, 760, 0.3, 0.14]],
  perfect: [[1319, 1330, 0.16, 0.12], [1760, 1770, 0.16, 0.22, 0.07]],
  point: [[659, 665, 0.25, 0.16], [880, 888, 0.28, 0.32, 0.12]],
  game: [[523, 528, 0.25, 0.16], [659, 665, 0.25, 0.16, 0.11], [784, 790, 0.3, 0.45, 0.22]],
  won: [[523, 528, 0.28, 0.18], [659, 665, 0.28, 0.18, 0.14], [784, 790, 0.28, 0.18, 0.28], [1047, 1055, 0.34, 0.9, 0.42]],
  solved: [[587, 592, 0.25, 0.14], [740, 746, 0.25, 0.14, 0.1], [1175, 1182, 0.28, 0.5, 0.2]],
  ready: [[700, 690, 0.12, 0.07]],
  join: [[587, 592, 0.3, 0.18], [784, 790, 0.3, 0.3, 0.16]],
  start: [[440, 444, 0.28, 0.14], [880, 888, 0.3, 0.4, 0.18]],
};
export function playCue(name) {
  if (ctx && !muted) for (const note of CUES[name] ?? []) tone(...note);
}
export function playEvent(e) {
  if (!ctx || muted) return;
  if (e.type === 'hit') {
    const power = Math.min(1, e.speed / 110);
    tone(320 + 160 * power, 130, 0.25 + 0.35 * power, 0.09); burst(1500, 1, 0.3 + 0.5 * power, 0.05);
  } else if (e.type === 'floor') burst(420, 1.2, 0.4, 0.06);
  else if (e.type === 'glass') { tone(190, 90, 0.45, 0.16); burst(700, 2, 0.3, 0.08); }
  else if (e.type === 'mesh') { burst(3200, 3, 0.35, 0.3); burst(5200, 6, 0.2, 0.4); }
  else if (e.type === 'net') burst(260, 0.8, 0.5, 0.15);
  else if (e.type === 'point') burst(1300, 0.5, 0.2, 1.6);
}
