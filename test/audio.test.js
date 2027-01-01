import test from 'node:test';
import assert from 'node:assert/strict';

const notes = [];
const param = () => ({ setValueAtTime(v) { this.first ??= v; }, exponentialRampToValueAtTime(v) { this.last = v; } });
const node = extra => ({ connect: n => n, ...extra });
globalThis.AudioContext = class {
  currentTime = 5; sampleRate = 10;
  resume() {}
  createBuffer() { return { getChannelData: () => [] }; }
  createGain() { return node({ gain: param() }); }
  createOscillator() { const o = node({ frequency: param(), start(t) { notes.push({ t, from: o.frequency.first, to: o.frequency.last }); }, stop() {} }); return o; }
};
const { unlockAudio, playCue, playEvent, setMuted } = await import('../src/audio.js');

test('cues are silent, not broken, before sound is allowed', () => { playCue('mistake'); assert.equal(notes.length, 0); });
test('a mistake is two falling notes, one after the other', () => {
  unlockAudio(); playCue('mistake');
  assert.equal(notes.length, 2);
  assert.ok(notes[1].t > notes[0].t && notes[1].from < notes[0].from);
  assert.ok(notes.every(n => n.from >= 250), 'high enough for a phone speaker');
});
test('trying again is a rising note', () => {
  notes.length = 0; playCue('retry');
  assert.equal(notes.length, 1); assert.ok(notes[0].to > notes[0].from);
});
test('every cue plays, suits a phone speaker, and good news ends higher than it starts', () => {
  for (const name of ['perfect', 'point', 'game', 'won', 'solved', 'ready', 'join', 'start', 'lost']) {
    notes.length = 0; playCue(name);
    assert.ok(notes.length, name); assert.ok(notes.every(n => n.from >= 250), name);
    if (!['lost', 'ready'].includes(name)) assert.ok(notes.at(-1).to > notes[0].from, name);
  }
});
test('muting silences every sound until it is turned back on', () => {
  notes.length = 0; setMuted(true);
  playCue('won'); playEvent({ type: 'hit', speed: 50 });
  assert.equal(notes.length, 0);
  setMuted(false); playCue('won');
  assert.ok(notes.length);
});
