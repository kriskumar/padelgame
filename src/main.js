// Wires the menus, controls, simulation, network and renderer together.
import { newMatch, stepMatch, cleanInput, TICK } from './match.js';
import { aiInput, aiLevel } from './ai.js';
import { teamOf, sideOf, scoreLabels, FORMATS } from './rules.js';
import { hostSession, guestSession, newRoomCode, roomFromUrl } from './net.js';
import { readInput, cueFor, landingSpot, timing, GuestView, stickVector, tiltAngles, tiltVector, startTab, cueSound } from './client.js';
import { newTutorial, stepTutorial, LESSONS } from './tutorial.js';
import { PUZZLES, CATEGORIES, newPuzzle, playShot, standAt, stepPuzzle, solve } from './puzzles.js';
import { createScene } from './scene.js';
import { playEvent, playCue, unlockAudio, setMuted } from './audio.js';

const $ = id => document.getElementById(id);
const APP_ID = 'vidrio-padel-v1';
const SOLO_ROOM = { makeAction: () => ({ send() {} }), leave() {} };
const AI_NAMES = ['Justin', 'Erik', 'Pedro', 'Martin'];

const scene = createScene($('court'));
const keys = new Set(), mouse = { button: null, aim: null, active: false };
const touch = { on: false, right: 0, back: 0, shot: null, stickId: null, start: null };
const tilt = { on: false, rest: null, angle: 0, right: 0, back: 0 };
let lobbySize = 0, readyAt = 0;
let tutorial = null;
let puzzle = null, puzzleAim = null, settled = 0;
let mode = 'menu';         // menu | lobby | play
let session = null, isHost = false, online = false;
let match = newMatch(1);   // the host's match, or the demo behind the menu
let guest = null, latest = null;
let prev = null, cur = match, outbox = [], toastTimer, joinTimer;

const mySlot = () => (tutorial || puzzle ? 0 : isHost ? 0 : session?.slot ?? 0);
const show = id => { for (const p of ['menu', 'lobby', 'over']) $(p).hidden = p !== id; $('hud').hidden = mode !== 'play'; $('score').hidden = !!(tutorial || puzzle); $('coach').hidden = !puzzle; $('help').hidden = !!puzzle; if (!puzzle) $('shots').hidden = false; $('touch').hidden = !touch.on && !puzzle; document.body.classList.toggle('playing', mode === 'play'); document.body.classList.toggle('puzzling', !!puzzle); };
const slotName = i => session?.lobby?.slots[i]?.name ?? `${AI_NAMES[i]} (AI)`;
const freshSeed = () => crypto.getRandomValues(new Int32Array(1))[0];

function toast(text, ms = 1100) {
  $('toast').textContent = text; $('toast').classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), ms);
}

function toMenu(error = '') {
  clearTimeout(joinTimer);
  session?.leave();
  lobbySize = 0; session = null; tutorial = null; puzzle = null; guest = null; latest = null; isHost = online = false;
  match = newMatch(freshSeed()); prev = null; cur = match;
  mode = 'menu'; $('error').textContent = error;
  $('options').hidden = !!roomFromUrl(location.href);
  $('host').textContent = roomFromUrl(location.href) ? 'Join your friend' : 'Play with friends';
  if (error) showTab('playTab');
  show('menu');
}

function startMatch() {
  match = newMatch(freshSeed(), $('length').value); prev = null; cur = match; outbox = [];
  tilt.rest = null; mode = 'play'; session.start(); show(null); playCue('start');
}

function playSolo() {
  session = hostSession(SOLO_ROOM, 'me', $('name').value.trim() || AI_NAMES[0]); isHost = true;
  startMatch();
}

function learn() {
  tutorial = newTutorial(); match = cur = tutorial.match; prev = null;
  mode = 'play'; show(null);
}

function showTab(name) {
  for (const [tab, panel] of [['tabPlay', 'playTab'], ['tabPuzzles', 'puzzleTab']]) {
    $(tab).setAttribute('aria-selected', String(panel === name)); $(panel).hidden = panel !== name;
  }
  if (name === 'puzzleTab') drawPuzzleList();
}

const savedPuzzles = (add = null) => {
  let saved = '[]';
  try { saved = localStorage.getItem('puzzles') ?? '[]'; } catch { /* storage blocked */ }
  const solved = solve(saved, add);
  if (add) try { localStorage.setItem('puzzles', JSON.stringify(solved)); } catch { /* storage blocked */ }
  return solved;
};

function drawPuzzleList() {
  const solved = savedPuzzles();
  const firstOpen = CATEGORIES.find(c => PUZZLES.some(p => p.category === c && !solved.includes(p.id)));
  const item = (p, i) => {
    const b = document.createElement('button'), mark = document.createElement('span');
    mark.textContent = solved.includes(p.id) ? 'Solved' : '';
    b.append(p.title, mark);
    b.onclick = () => openPuzzle(i);
    return b;
  };
  $('puzzleList').replaceChildren(...CATEGORIES.map(category => {
    const box = document.createElement('details'), head = document.createElement('summary'), count = document.createElement('span'), list = document.createElement('div');
    const mine = PUZZLES.filter(p => p.category === category);
    count.textContent = `${mine.filter(p => solved.includes(p.id)).length} of ${mine.length}`;
    head.append(category, count);
    list.append(...mine.map(p => item(p, PUZZLES.indexOf(p))));
    box.name = 'puzzles'; box.open = category === firstOpen;
    box.append(head, list);
    return box;
  }));
}

function coachSays(title, text, { hint = false, retry = false, next = false, stand = false, failed = false }) {
  $('coach').classList.toggle('failed', failed); $('retry').classList.toggle('primary', failed);
  $('stand').hidden = !stand;
  $('coachTitle').textContent = title; $('coachText').textContent = text;
  $('hint').hidden = !hint; $('retry').hidden = !retry; $('next').hidden = !next;
}

function openPuzzle(index) {
  puzzle = newPuzzle(index); settled = 0;
  const [x, z] = puzzle.spec.players[0], choose = puzzle.spec.goal === 'stand', verb = touch.on ? 'Tap' : 'Click';
  puzzleAim = choose ? { x, z } : { x: 0, z: -5 };
  cur = puzzle.match; prev = null; mode = 'play';
  coachSays(puzzle.spec.title, `${puzzle.spec.brief} ${choose ? `${verb} your half to choose a spot.` : `${verb} their half to aim, then pick a shot.`}`, { hint: true, stand: choose });
  $('shots').hidden = choose;
  show(null);
}

function aimPuzzle(x, z) {
  if (puzzle.played) return;
  const [near, far] = puzzle.spec.goal === 'stand' ? [0.5, 9.5] : [-9, -1.5];
  puzzleAim = { x: Math.max(-4.5, Math.min(4.5, x)), z: Math.max(near, Math.min(far, z)) };
}

function standPuzzle() {
  if (!puzzle || puzzle.played || puzzle.spec.goal !== 'stand') return;
  standAt(puzzle, puzzleAim);
  coachSays(puzzle.spec.title, 'Let us see...', {});
}

function shootPuzzle(shot) {
  if (puzzle.played || !shot || puzzle.spec.goal === 'stand') return;
  playShot(puzzle, shot, puzzleAim);
  coachSays(puzzle.spec.title, 'Let us see...', {});
}

function tickPuzzle() {
  prev = structuredClone(puzzle.match);
  cur = puzzle.match;
  if (settled > 80) return;
  stepPuzzle(puzzle).forEach(handleEvent);
  if (!puzzle.result || settled++) return;
  const { solved, text } = puzzle.result, last = puzzle.index === PUZZLES.length - 1;
  if (solved) savedPuzzles(puzzle.spec.id);
  $('next').textContent = last ? 'All puzzles' : 'Next puzzle';
  playCue(solved ? 'solved' : 'mistake');
  coachSays(solved ? 'Solved' : 'Not quite. Try again!', text, { hint: !solved, retry: true, next: solved, failed: !solved });
}

const shotHow = () => (touch.on ? 'hold Drive' : 'hold J');
function tutorialCue() {
  if (tutorial.passed) return tutorial.lesson === LESSONS.length - 1 ? 'That is padel. You are ready to play.' : 'Nice. Next one.';
  if (tutorial.note) return tutorial.note;
  return {
    move: tilt.on ? 'Tilt your phone to run to the marker' : touch.on ? 'Drag your left thumb to run to the marker' : 'Run to the marker with WASD or the arrow keys',
    serve: `To serve, ${shotHow()} and let go in the green`,
    timing: `To hit, ${shotHow()} and let go when your ring turns green`,
    glass: `Let it bounce and come back off the glass, then hit it`,
  }[LESSONS[tutorial.lesson]];
}

async function connect() {
  const invited = roomFromUrl(location.href), code = invited ?? newRoomCode(), name = $('name').value;
  $('host').disabled = true; $('error').textContent = '';
  let net;
  try { net = await import('trystero'); } catch { return toMenu('Could not load multiplayer. Check your connection and try again.'); } finally { $('host').disabled = false; }
  const failed = () => { if (!isHost && !session?.lobby) toMenu("Could not connect to your friend's browser. Some networks block direct connections, so try another network or a phone hotspot."); };
  const room = net.joinRoom({ appId: APP_ID }, code, { onJoinError: failed });
  online = true; isHost = !invited; mode = 'lobby';
  session = isHost ? hostSession(room, net.selfId, name) : guestSession(room, net.selfId, name);
  session.onLobby = drawLobby;
  if (isHost) {
    const url = new URL(location.href); url.search = `?room=${code}`; url.hash = '';
    $('link').value = url.href;
  } else {
    guest = new GuestView();
    session.onState = (state, events) => { latest = state; events.forEach(handleEvent); };
    session.onHostLeft = () => toMenu('The host left, so the match ended.');
    joinTimer = setTimeout(failed, 25000);
  }
  drawLobby();
}

function drawLobby() {
  if (!session) return;
  const lobby = session.lobby;
  if (lobby) clearTimeout(joinTimer);
  if (!isHost && lobby?.started && mode === 'lobby') {
    if (session.slot < 0) return toMenu('That court is full.');
    mode = 'play'; show(null); playCue('start');
  }
  const people = lobby?.slots.filter(Boolean).length ?? 0;
  if (mode === 'lobby' && lobbySize && people > lobbySize) playCue('join');
  lobbySize = people;
  if (mode !== 'lobby') return;
  $('lobbyTitle').textContent = isHost ? 'Your court' : lobby ? `${lobby.slots[0]?.name}'s court` : 'Joining…';
  $('invite').hidden = $('start').hidden = !isHost;
  $('lobbyNote').textContent = isHost ? 'Send this link to friends. The AI plays any empty spot. Keep this tab open.'
    : lobby ? 'Pick a spot. The match begins when the host starts it.' : "Connecting to your friend's browser.";
  $('slots').replaceChildren(...(lobby?.slots ?? []).map((s, i) => {
    const b = document.createElement('button'), role = document.createElement('span');
    b.className = `t${teamOf(i)}`;
    b.append(s ? s.name + (i === mySlot() ? ' (you)' : '') : isHost ? 'AI' : 'Play here');
    role.textContent = `Team ${teamOf(i) + 1}`; b.append(role);
    b.disabled = isHost || !!s;
    b.onclick = () => session.chooseSlot(i);
    return b;
  }));
  show('lobby');
}

function handleEvent(e) {
  if (!e || typeof e.type !== 'string') return;
  if (mode === 'play') playEvent(e);
  if (mode === 'play' && !tutorial && !puzzle) playCue(cueSound(e, mySlot(), cur.server));
  if (e.type === 'hit' && [0, 1, 2, 3].includes(e.player)) {
    scene.onHit(e);
    if (mode === 'play' && e.player === mySlot()) toast(`${{ perfect: 'Perfect', good: 'Good', scuffed: 'Mistimed' }[e.quality] ?? ''} ${Math.round(e.speed)} km/h`, 700);
  }
  if (mode !== 'play') return;
  if (e.type === 'fault' && !tutorial) toast('Fault, second serve');
  if (e.type === 'point') { scene.cheer(); if (tutorial || puzzle) return; toast(`${e.winner === teamOf(mySlot()) ? 'Your' : 'Their'} ${{ game: 'game', set: 'set', match: 'match' }[e.won] ?? 'point'}: ${String(e.reason).toLowerCase()}`, 2000); }
}

function currentInput() {
  const side = sideOf(teamOf(mySlot()));
  const thumb = tilt.on && touch.stickId === null ? { ...touch, right: tilt.right, back: tilt.back } : touch;
  return cleanInput(readInput(keys, mouse.active ? mouse : { button: mouse.button, aim: null }, side, thumb));
}

function tick() {
  prev = cur;
  if (puzzle) tickPuzzle();
  else if (tutorial) {
    prev = structuredClone(tutorial.match);
    const waiting = tutorial.wait;
    stepTutorial(tutorial, currentInput()).forEach(handleEvent);
    if (!waiting && tutorial.wait) playCue(tutorial.passed ? 'solved' : 'mistake');
    if (tutorial.done) return toMenu();
    cur = tutorial.match;
  } else if (isHost || mode === 'menu') {
    const ai = i => aiInput(match, i, session ? aiLevel(session.lobby.slots, i, $('level').value) : 'normal');
    const inputs = session ? session.inputs(ai).map(i => i ?? currentInput()) : [0, 1, 2, 3].map(ai);
    prev = structuredClone(match);
    const events = mode === 'lobby' ? [] : stepMatch(match, inputs);
    events.forEach(handleEvent);
    cur = match;
    if (mode === 'menu' && match.phase === 'over') match = cur = newMatch(freshSeed());
    if (online && mode === 'play') {
      outbox.push(...events);
      if (match.tick % 2 === 0) { session.broadcast(match, outbox); outbox = []; }
    }
  } else if (mode === 'play' && latest && mySlot() >= 0) {
    session.sendInput(currentInput());
    guest.update(latest, mySlot(), session.pending.map(p => p.input));
    cur = guest.view;
  }
}

const mix = (a, b, t) => a + (b - a) * t;
function blended(t) {
  if (!prev || prev.phase !== cur.phase) return cur;
  const at = (a, b, ks) => { const o = { ...b }; for (const k of ks) o[k] = mix(a[k], b[k], t); return o; };
  return { ...cur, ball: at(prev.ball, cur.ball, ['x', 'y', 'z']), players: cur.players.map((p, i) => at(prev.players[i], p, ['x', 'z'])) };
}

function drawHud() {
  const slot = mySlot(), labels = scoreLabels(cur.score), cueBefore = $('cue').textContent;
  $('format').textContent = FORMATS[cur.score.format];
  for (const t of [0, 1]) {
    $(`name${t}`).textContent = `${slotName(t * 2)} / ${slotName(t * 2 + 1)}`.replaceAll(' (AI)', '');
    $(`pts${t}`).textContent = labels[t].points;
    $(`games${t}`).textContent = cur.score.format === 'five' ? '' : [...labels[t].sets, ...(cur.score.winner === null ? [labels[t].games] : [])].join('  ');
    document.querySelector(`#score .t${t}`).classList.toggle('serving', teamOf(cur.server) === t);
  }
  $('cue').textContent = puzzle ? '' : tutorial ? tutorialCue() : cueFor(cur, slot).replace('J or click', touch.on ? 'Drive' : 'J or click');
  // One soft tick when the ball becomes yours, even if the plan changes its mind for a moment.
  if ($('cue').textContent === 'Your ball' && cueBefore !== 'Your ball' && performance.now() - readyAt > 1000) { readyAt = performance.now(); playCue('ready'); }
  const me = cur.players[slot], serving = cur.phase === 'serve' && cur.server === slot && !!me.shot;
  $('meter').hidden = !serving;
  if (serving) $('meter').querySelector('b').style.left = `${Math.min(98, me.charge * 100)}%`;
  const over = cur.phase === 'over' && !tutorial && !puzzle;
  if (over && $('over').hidden) {
    const mine = teamOf(slot), won = cur.score.winner === mine;
    $('result').textContent = won ? 'You won' : 'You lost';
    const sets = cur.score.sets.length ? cur.score.sets : [cur.score.points];
    $('final').textContent = `${sets.map(s => `${s[mine]}–${s[1 - mine]}`).join(', ')}${isHost ? '' : '. Waiting for the host to start another.'}`;
    $('again').hidden = !isHost;
    $('over').hidden = false;
  } else if (!over && !$('over').hidden) { $('over').hidden = true; playCue('start'); }
}

let last = performance.now(), lag = 0;
function advance() {
  const now = performance.now();
  lag = Math.min(0.25, lag + (now - last) / 1000); last = now;
  while (lag >= TICK) { lag -= TICK; tick(); }
}
// A worker timer keeps the host's match running for guests when its tab is in the background.
const timer = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),8)'], { type: 'text/javascript' })));
timer.onmessage = advance;

let lastFrame = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  advance();
  const dt = Math.min(0.05, Math.max(0, now - lastFrame) / 1000); lastFrame = now;
  const slot = Math.max(0, mySlot()), menu = mode !== 'play', view = blended(lag / TICK);
  if (!menu) drawHud();
  const live = cur.phase === 'rally' && cur.rally.bounces === 0;
  scene.render(view, {
    slot, side: sideOf(teamOf(slot)), menu,
    spot: puzzle ? (!puzzle.played ? puzzleAim : puzzle.result && puzzle.spec.goal === 'stand' ? puzzle.spec.solution.spot : live && puzzle.spec.goal !== 'stand' ? landingSpot(cur.ball) : null) : tutorial?.target ? (tutorial.passed ? null : tutorial.target) : live && !menu ? landingSpot(cur.ball) : null,
    quality: menu ? null : timing(cur, slot), target: !!tutorial?.target || !!(puzzle && (!puzzle.played || puzzle.spec.goal === 'stand')),
    aim: !puzzle && mouse.active && mouse.aim && mouse.aim.z * sideOf(teamOf(slot)) < 0 && Math.abs(mouse.aim.z) < 10 && Math.abs(mouse.aim.x) < 5 ? mouse.aim : null,
  }, dt, now);
}

addEventListener('keydown', e => {
  if (mode !== 'play') return;
  if (!e.target.closest?.('button') && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
  if (/^(Key[JKLIUO]|Space)$/.test(e.code)) mouse.active = false;
  if (e.metaKey || e.ctrlKey) return;
  if (puzzle) {
    const i = readInput(new Set([e.code]), null, 1);
    aimPuzzle(puzzleAim.x + i.mx * 0.5, puzzleAim.z + i.mz * 0.5);
    if (e.target.closest?.('button') && /Space|Enter/.test(e.code)) return;
    if (/Space|Enter/.test(e.code)) standPuzzle();
    shootPuzzle(i.shot);
    return;
  }
  keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouse.button = null; touch.shot = null; dropStick(); });
// Touch: the left part of the screen is a thumb stick; shots are buttons you hold and release.
function useTouch() { touch.on = true; if (mode === 'play') $('touch').hidden = false; document.body.classList.add('touch'); }
function dropStick() { touch.stickId = null; touch.right = touch.back = 0; $('stick').className = 'rest'; $('stick').style.left = $('stick').style.top = $('stick').firstElementChild.style.transform = ''; }
$('court').addEventListener('pointerdown', e => {
  if (e.pointerType !== 'touch') return;
  useTouch();
  if (mode !== 'play' || puzzle || touch.stickId !== null) return;
  tilt.rest = null; // touching the court also recentres the tilt
  touch.stickId = e.pointerId; touch.start = { x: e.clientX, y: e.clientY };
  $('stick').style.left = `${e.clientX}px`; $('stick').style.top = `${e.clientY}px`; $('stick').className = '';
  $('stick').firstElementChild.style.transform = '';
});
addEventListener('pointermove', e => {
  if (e.pointerId !== touch.stickId) return;
  const v = stickVector(touch.start, { x: e.clientX, y: e.clientY });
  touch.right = v.right; touch.back = v.back;
  $('stick').firstElementChild.style.transform = `translate(${v.right * 40}px,${v.back * 40}px)`;
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, e => { if (e.pointerId === touch.stickId) dropStick(); });
for (const b of document.querySelectorAll('#shots button')) {
  b.onclick = () => { if (puzzle) shootPuzzle(b.dataset.shot); };
  b.onpointerdown = e => { if (puzzle) return; e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } mouse.active = false; touch.shot = b.dataset.shot; b.classList.add('down'); };
  b.onpointerup = b.onpointercancel = () => { if (touch.shot === b.dataset.shot) touch.shot = null; b.classList.remove('down'); };
}
// Tilt: lean the phone to run. However it is held when play starts counts as standing still.
function onTilt(e) {
  if (e.beta === null || e.gamma === null) return;
  const angle = window.orientation ?? screen.orientation?.angle ?? 0, now = tiltAngles(e, angle);
  if (mode !== 'play' || touch.stickId !== null || angle !== tilt.angle) tilt.rest = null;
  tilt.angle = angle; tilt.rest ??= now;
  Object.assign(tilt, tiltVector(tilt.rest, now));
}
function setTilt(on) {
  tilt.on = on; tilt.rest = null; tilt.right = tilt.back = 0;
  (on ? addEventListener : removeEventListener)('deviceorientation', onTilt);
  $('tilt').setAttribute('aria-pressed', String(on)); $('tilt').textContent = `Tilt to move: ${on ? 'on' : 'off'}`;
  document.body.classList.toggle('tilting', on);
}
$('tilt').onclick = async () => {
  $('error').textContent = '';
  if (tilt.on) return setTilt(false);
  let allowed = 'denied';
  try { allowed = await (window.DeviceOrientationEvent?.requestPermission?.() ?? (window.DeviceOrientationEvent ? 'granted' : 'denied')); } catch { /* refused */ }
  if (allowed === 'granted') setTilt(true);
  else $('error').textContent = 'Tilt needs motion access. Close and reopen your browser to be asked again, or use the thumb stick.';
};
if (matchMedia('(pointer: coarse)').matches) useTouch();

addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; mouse.aim = scene.groundAt(e.clientX, e.clientY); });
$('court').addEventListener('pointerdown', e => { if (e.pointerType === 'touch') return; mouse.button = e.button; mouse.active = true; mouse.aim = scene.groundAt(e.clientX, e.clientY); e.preventDefault(); });
addEventListener('pointerup', () => { mouse.button = null; });
addEventListener('contextmenu', e => { if (mode === 'play') e.preventDefault(); });
for (const type of ['pointerdown', 'pointerup', 'keydown']) addEventListener(type, unlockAudio);

function setSound(on) { setMuted(!on); $('sound').setAttribute('aria-pressed', String(on)); }
try { setSound(localStorage.getItem('sound') !== 'off'); } catch { /* storage blocked */ }
$('sound').onclick = e => {
  const on = $('sound').getAttribute('aria-pressed') !== 'true';
  e.currentTarget.blur(); setSound(on);
  try { localStorage.setItem('sound', on ? 'on' : 'off'); } catch { /* storage blocked */ }
};

for (const id of ['name', 'level', 'length']) {
  try { const v = localStorage.getItem(id); if (v !== null) $(id).value = v; } catch { /* storage blocked */ }
  if (!$(id).value && id !== 'name') $(id).selectedIndex = 0;
  $(id).addEventListener('change', () => { try { localStorage.setItem(id, $(id).value); } catch { /* storage blocked */ } });
}
$('court').addEventListener('pointerdown', e => {
  const at = puzzle && scene.groundAt(e.clientX, e.clientY);
  if (at && (at.z < 0) === (puzzle.spec.goal !== 'stand')) aimPuzzle(at.x, at.z);
});
$('tabPlay').onclick = () => showTab('playTab');
$('tabPuzzles').onclick = () => showTab('puzzleTab');
$('hint').onclick = () => { if (puzzle) coachSays('Hint', puzzle.spec.hint, { retry: puzzle.played, failed: puzzle.played, stand: !puzzle.played && puzzle.spec.goal === 'stand' }); };
$('stand').onclick = standPuzzle;
$('retry').onclick = () => { playCue('retry'); openPuzzle(puzzle.index); };
$('next').onclick = () => { if (puzzle.index < PUZZLES.length - 1) openPuzzle(puzzle.index + 1); else { toMenu(); showTab('puzzleTab'); } };
$('learn').onclick = e => { e.target.blur(); learn(); };
$('solo').onclick = e => { e.target.blur(); playSolo(); };
$('host').onclick = connect;
$('start').onclick = e => { e.target.blur(); startMatch(); };
$('again').onclick = e => { e.target.blur(); startMatch(); };
$('leave').onclick = e => { const wasPuzzle = !!puzzle; e.target.blur(); toMenu(); showTab(wasPuzzle ? 'puzzleTab' : 'playTab'); };
$('back').onclick = $('exit').onclick = e => { e.target.blur(); toMenu(); };
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('link').value); $('copy').textContent = 'Copied'; } catch { $('link').select(); }
  setTimeout(() => { $('copy').textContent = 'Copy link'; }, 1500);
};
toMenu();
showTab(startTab(location.href));
requestAnimationFrame(frame);
