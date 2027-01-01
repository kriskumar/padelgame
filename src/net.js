// Multiplayer over WebRTC. The host's browser runs the match; guests send inputs and get snapshots.
// `room` is a Trystero 0.25 room, passed in so this can be tested without a network.
import { IDLE, TICK, cleanInput, movePlayer } from './match.js';
import { stepBall } from './physics.js';
import { FORMATS } from './rules.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_BACKLOG = 4;
const MAX_PENDING = 60;
const JOIN_ORDER = [2, 1, 3]; // a friend starts as an opponent, and can switch to partner
const PHASES = ['serve', 'rally', 'fault', 'point', 'over'];

export const newRoomCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(6)), b => CODE_CHARS[b % 32]).join('');

export function roomFromUrl(url) {
  const code = new URL(url).searchParams.get('room')?.toUpperCase();
  return code && /^[A-HJ-NP-Z2-9]{6}$/.test(code) ? code : null;
}

const cleanName = name => (typeof name === 'string' && name.trim().slice(0, 16).trim()) || 'Player';

export const newLobby = (id, name) => ({ slots: [{ id, name: cleanName(name) }, null, null, null], started: false });
export function joinLobby(lobby, id, name) {
  if (lobby.slots.some(s => s?.id === id)) return;
  const slot = JOIN_ORDER.find(i => !lobby.slots[i]);
  if (slot !== undefined) lobby.slots[slot] = { id, name: cleanName(name) };
}
export function moveSlot(lobby, id, slot) {
  const from = lobby.slots.findIndex(s => s?.id === id);
  if (from < 0 || lobby.slots[slot] !== null) return false;
  lobby.slots[slot] = lobby.slots[from];
  lobby.slots[from] = null;
  return true;
}
export function leaveLobby(lobby, id) {
  lobby.slots = lobby.slots.map(s => (s?.id === id ? null : s));
}

/** Feeds a guest's inputs to the simulation one tick at a time, smoothing out jitter. */
export class InputQueue {
  items = [];
  last = IDLE;
  ack = 0;
  get length() { return this.items.length; }
  push(seq, input) { if (this.items.length < 240) this.items.push({ seq, input }); }
  next() {
    // Catch up when behind, but never drop a press or release.
    while (this.items.length > MAX_BACKLOG && this.items[0].input.shot === this.items[1].input.shot) this.items.shift();
    const item = this.items.shift();
    if (item) { this.last = item.input; this.ack = item.seq; }
    return this.last;
  }
}

const BALL_KEYS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'wx', 'wy', 'wz'];
const round = (k, v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);

export function packState(m) {
  const { seed, ...state } = m;
  return JSON.parse(JSON.stringify(state, round));
}

const pair = p => Array.isArray(p) && p.length === 2 && p.every(Number.isInteger);
const validScore = s => s && typeof s.format === 'string' && Object.hasOwn(FORMATS, s.format)
  && pair(s.points) && pair(s.games) && Number.isInteger(s.played)
  && Array.isArray(s.sets) && s.sets.length <= 3 && s.sets.every(pair);

export function unpackState(s) {
  const ok = s && PHASES.includes(s.phase) && s.ball && BALL_KEYS.every(k => Number.isFinite(s.ball[k]))
    && Array.isArray(s.players) && s.players.length === 4
    && s.players.every(p => p && ['x', 'z', 'vx', 'vz', 'charge'].every(k => Number.isFinite(p[k])))
    && validScore(s.score)
    && [0, 1, 2, 3].includes(s.server) && [0, 1, 2, 3].includes(s.receiver) && s.rally;
  return ok ? s : null;
}

/** Runs a snapshot forward by the inputs the host has not seen yet, hiding the round trip. */
export function predict(state, id, pending) {
  const view = structuredClone(state), me = view.players[id];
  for (const input of pending) {
    movePlayer(view, id, input);
    if (input.shot && !me.blocked) {
      me.charge = (me.shot ? me.charge : 0) + TICK;
      me.shot = input.shot;
    } else me.shot = null;
    if (view.phase !== 'serve') { stepBall(view.ball, TICK / 2); stepBall(view.ball, TICK / 2); }
  }
  return view;
}

const channels = room => Object.fromEntries(['hello', 'slot', 'input', 'lobby', 'state'].map(n => [n, room.makeAction(n)]));

export function hostSession(room, selfId, name) {
  const ch = channels(room), queues = new Map();
  const session = {
    lobby: newLobby(selfId, name),
    onLobby: null,
    start() { session.lobby.started = true; share(); },
    /** Inputs for this tick: null for the host's own slot, `ai(slot)` where nobody is playing. */
    inputs(ai) {
      return session.lobby.slots.map((s, i) => (!s ? ai(i) : s.id === selfId ? null : queues.get(s.id).next()));
    },
    broadcast(match, events) {
      const acks = session.lobby.slots.map(s => queues.get(s?.id)?.ack ?? 0);
      ch.state.send({ state: packState(match), events, acks });
    },
    leave: () => room.leave(),
  };
  const share = () => { ch.lobby.send(session.lobby); session.onLobby?.(); };
  ch.hello.onMessage = (data, { peerId }) => {
    joinLobby(session.lobby, peerId, data?.name);
    if (!queues.has(peerId)) queues.set(peerId, new InputQueue());
    share();
  };
  ch.slot.onMessage = (slot, { peerId }) => { if (moveSlot(session.lobby, peerId, slot)) share(); };
  ch.input.onMessage = (data, { peerId }) => {
    if (Number.isInteger(data?.seq)) queues.get(peerId)?.push(data.seq, cleanInput(data.input));
  };
  room.onPeerLeave = peerId => { leaveLobby(session.lobby, peerId); queues.delete(peerId); share(); };
  return session;
}

export function guestSession(room, selfId, name) {
  const ch = channels(room);
  let host = null, seq = 0;
  const session = {
    lobby: null, pending: [],
    onLobby: null, onState: null, onHostLeft: null,
    get slot() { return session.lobby ? session.lobby.slots.findIndex(s => s?.id === selfId) : -1; },
    chooseSlot(slot) { if (host) ch.slot.send(slot, { target: host }); },
    sendInput(input) {
      if (!host) return;
      session.pending.push({ seq: ++seq, input });
      if (session.pending.length > MAX_PENDING) session.pending.shift();
      ch.input.send({ seq, input }, { target: host });
    },
    leave: () => room.leave(),
  };
  ch.lobby.onMessage = (lobby, { peerId }) => {
    if (host && peerId !== host) return;
    if (!Array.isArray(lobby?.slots) || lobby.slots.length !== 4) return;
    host = peerId;
    session.lobby = { started: !!lobby.started, slots: lobby.slots.map(s => s && { id: String(s.id), name: cleanName(s.name) }) };
    session.onLobby?.();
  };
  ch.state.onMessage = (data, { peerId }) => {
    const state = peerId === host && unpackState(data?.state);
    if (!state) return;
    const ack = data.acks?.[session.slot] ?? 0;
    session.pending = session.pending.filter(p => p.seq > ack);
    session.onState?.(state, Array.isArray(data.events) ? data.events : []);
  };
  room.onPeerJoin = peerId => ch.hello.send({ name: cleanName(name) }, { target: peerId });
  room.onPeerLeave = peerId => { if (peerId === host) session.onHostLeft?.(); };
  return session;
}
