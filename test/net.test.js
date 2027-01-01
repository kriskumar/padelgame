import test from 'node:test';
import assert from 'node:assert/strict';
import { newLobby, joinLobby, moveSlot, leaveLobby, InputQueue, packState, unpackState, predict, hostSession, guestSession, newRoomCode, roomFromUrl } from '../src/net.js';
import { newMatch, stepMatch, IDLE } from '../src/match.js';
import { createBall } from '../src/physics.js';

// In-memory stand-in for a Trystero 0.25 room.
function fakeNetwork() {
  const peers = new Map();
  return id => {
    const actions = {};
    const room = {
      makeAction: name => (actions[name] = {
        onMessage: null,
        send(data, { target } = {}) {
          const wire = JSON.parse(JSON.stringify(data));
          for (const [pid, p] of peers) if (pid !== id && (!target || pid === target)) p.actions[name]?.onMessage?.(wire, { peerId: id });
          return Promise.resolve();
        },
      }),
      onPeerJoin: null, onPeerLeave: null,
      leave() { peers.delete(id); for (const p of peers.values()) p.room.onPeerLeave?.(id); },
      connect() { for (const [pid, p] of peers) { p.room.onPeerJoin?.(id); room.onPeerJoin?.(pid); } peers.set(id, { room, actions }); for (const [pid] of peers) if (pid !== id) room.onPeerJoin?.(pid); },
    };
    return room;
  };
}

test('first friend joins as an opponent and can switch to partner', () => {
  const l = newLobby('h', 'Host');
  joinLobby(l, 'a', 'Ana');
  assert.equal(l.slots[2].id, 'a');
  assert.equal(moveSlot(l, 'a', 1), true);
  assert.deepEqual(l.slots.map(s => s?.name ?? null), ['Host', 'Ana', null, null]);
  assert.equal(moveSlot(l, 'a', 0), false);
  assert.equal(moveSlot(l, 'a', 'x'), false);
  leaveLobby(l, 'a');
  assert.equal(l.slots[1], null);
});

test('lobby is capped at four and cleans names', () => {
  const l = newLobby('h', 'H');
  for (const id of ['a', 'b', 'c', 'd']) joinLobby(l, id, '  a very long name that keeps going ');
  assert.equal(l.slots.filter(Boolean).length, 4);
  assert.ok(l.slots[2].name.length <= 16);
  const l2 = newLobby('h', 42);
  assert.equal(l2.slots[0].name, 'Player');
});

test('input queue plays one per tick, repeats when starved, and never skips a release', () => {
  const q = new InputQueue();
  const press = { ...IDLE, shot: 'drive' };
  q.push(1, press); q.push(2, IDLE);
  assert.equal(q.next().shot, 'drive'); assert.equal(q.next().shot, null); assert.equal(q.next().shot, null);
  assert.equal(q.ack, 2);
  for (let i = 3; i < 60; i++) q.push(i, i === 30 ? press : IDLE);
  let shots = 0, n = 0;
  while (q.length) { if (q.next().shot) shots++; n++; }
  assert.equal(shots, 1); assert.ok(n < 20); assert.equal(q.ack, 59);
});

test('state survives the wire; junk is rejected', () => {
  const m = newMatch(3);
  const s = unpackState(JSON.parse(JSON.stringify(packState(m))));
  assert.ok(Math.abs(s.ball.x - m.ball.x) < 0.01);
  assert.equal(s.seed, undefined);
  for (const junk of [null, {}, { players: [] }, { ...packState(m), ball: { x: 'a' } }]) assert.equal(unpackState(junk), null);
});

test('prediction matches what the host will compute for my unacknowledged inputs', () => {
  const m = newMatch(3);
  m.phase = 'rally'; m.ball = createBall({ x: 0, y: 2, z: -5 }, { x: 1, y: 3, z: 10 });
  const pending = Array.from({ length: 12 }, () => ({ ...IDLE, mx: 1, shot: 'lob' }));
  const view = predict(unpackState(packState(m)), 2, pending);
  for (const input of pending) stepMatch(m, [IDLE, IDLE, input, IDLE]);
  assert.ok(Math.abs(view.players[2].x - m.players[2].x) < 0.02);
  assert.ok(Math.abs(view.players[2].charge - m.players[2].charge) < 0.01);
  assert.ok(Math.hypot(view.ball.x - m.ball.x, view.ball.y - m.ball.y, view.ball.z - m.ball.z) < 0.05);
});

test('host and guest play over the network', () => {
  const net = fakeNetwork();
  const hr = net('h'), gr = net('g');
  const host = hostSession(hr, 'h', 'Kris'); hr.connect();
  const guest = guestSession(gr, 'g', 'Ana'); gr.connect();
  assert.equal(guest.slot, 2);
  assert.equal(host.lobby.slots[2].name, 'Ana');
  guest.chooseSlot(1);
  assert.equal(guest.slot, 1);

  const m = newMatch(1);
  let got = null;
  guest.onState = (state, events) => { got = { state, events }; };
  host.start();
  assert.equal(guest.lobby.started, true);
  guest.sendInput({ ...IDLE, mx: -1 });
  const inputs = host.inputs(slot => ({ ...IDLE, mz: slot }));
  assert.equal(inputs[1].mx, -1); assert.equal(inputs[0], null); assert.equal(inputs[3].mz, 3);
  host.broadcast(m, [{ type: 'fault' }]);
  assert.equal(got.events[0].type, 'fault');
  assert.equal(guest.pending.length, 0);

  let left = false; guest.onHostLeft = () => { left = true; };
  hr.leave();
  assert.equal(left, true);
});

test('when a guest leaves, the AI takes over the slot', () => {
  const net = fakeNetwork();
  const hr = net('h'), gr = net('g');
  const host = hostSession(hr, 'h', 'K'); hr.connect();
  guestSession(gr, 'g', 'A'); gr.connect();
  gr.leave();
  assert.equal(host.lobby.slots[2], null);
  assert.equal(host.inputs(() => 'ai')[2], 'ai');
});

test('guests ignore state from anyone but the host', () => {
  const net = fakeNetwork();
  const hr = net('h'), gr = net('g'), er = net('e');
  hostSession(hr, 'h', 'K'); hr.connect();
  const guest = guestSession(gr, 'g', 'A'); gr.connect();
  let states = 0; guest.onState = () => states++;
  const evil = er.makeAction('state'); er.connect();
  evil.send({ state: packState(newMatch(1)), events: [], acks: [0, 0, 0, 0] });
  assert.equal(states, 0);
});

test('room codes round-trip through the invite link', () => {
  const code = newRoomCode();
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(roomFromUrl(`https://a.github.io/padel/?room=${code.toLowerCase()}`), code);
  assert.equal(roomFromUrl('https://a.github.io/padel/?room=<script>'), null);
});

test('full scoring survives the wire and broken scores are rejected', () => {
  const m = newMatch(3, 'match');
  assert.equal(unpackState(packState(m)).score.format, 'match');
  for (const bad of [{ format: 'x' }, { games: null }, { sets: [['<b>', 1]] }]) {
    const s = packState(m); Object.assign(s.score, bad);
    assert.equal(unpackState(s), null, JSON.stringify(bad));
  }
});
