// Everything that is drawn in 3D.
import * as THREE from 'three';
import { COURT, netHeightAt } from './physics.js';
import { racketArm } from './pose.js';

const TEAM = [[0x17877f, 0x2aa79d], [0xc8532d, 0xe0733f]];
const SKIN = [0xc68a62, 0x8a5538, 0xe0ad86, 0x6b4029];
const RING = { perfect: 0x35d15a, good: 0xffcf3f, scuffed: 0xffffff };
const mat = (color, roughness = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
const speckle = (base, spread, n) => canvasTexture(256, 256, g => {
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < n; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * spread})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 2.5);
  }
});
const gridTexture = (size, line, color) => canvasTexture(size, size, g => {
  g.strokeStyle = color; g.lineWidth = line; g.strokeRect(0, 0, size, size);
});

function buildCourt(scene) {
  const add = (geo, material, x, y, z, shadow = true) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  const turf = speckle('#1f6690', 0.13, 9000); turf.repeat.set(5, 10);
  add(new THREE.PlaneGeometry(10, 20), mat(0xffffff, 0.95, { map: turf }), 0, 0, 0, false).rotation.x = -Math.PI / 2;
  const tiles = canvasTexture(256, 256, g => {
    g.fillStyle = '#d6a27a'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      g.fillStyle = `hsl(${20 + Math.random() * 6},${40 + Math.random() * 8}%,${62 + Math.random() * 7}%)`;
      g.fillRect(i * 64 + 1, j * 64 + 1, 62, 62);
    }
  });
  tiles.repeat.set(22, 22);
  add(new THREE.PlaneGeometry(90, 90), mat(0xffffff, 0.9, { map: tiles }), 0, -0.03, 0, false).rotation.x = -Math.PI / 2;

  const white = mat(0xf4f4ee, 0.9);
  const line = (w, l, x, z) => { add(new THREE.PlaneGeometry(w, l), white, x, 0.006, z, false).rotation.x = -Math.PI / 2; };
  for (const s of [1, -1]) line(10, 0.05, 0, s * COURT.serviceLine);
  line(0.05, COURT.serviceLine * 2 + 0.4, 0, 0);

  const steel = mat(0x20302f, 0.5, { metalness: 0.5 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xcfeeee, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
  const meshTex = gridTexture(32, 3, '#20302f');
  const wall = (kind, along, width, y0, y1, fixed, centre) => {
    const h = y1 - y0;
    let material = glass;
    if (kind === 'mesh') {
      const t = meshTex.clone(); t.repeat.set(width / 0.1, h / 0.1);
      material = new THREE.MeshStandardMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.75 });
    }
    const m = add(new THREE.PlaneGeometry(width, h), material, along === 'x' ? centre : fixed, (y0 + y1) / 2, along === 'x' ? fixed : centre, false);
    if (along === 'z') m.rotation.y = Math.PI / 2;
  };
  const post = (x, z, h) => add(new THREE.BoxGeometry(0.07, h, 0.07), steel, x, h / 2, z);
  const rail = (along, width, y, fixed, centre) =>
    add(along === 'x' ? new THREE.BoxGeometry(width, 0.05, 0.05) : new THREE.BoxGeometry(0.05, 0.05, width), steel, along === 'x' ? centre : fixed, y, along === 'x' ? fixed : centre);
  const ends = {};
  for (const s of [1, -1]) {
    const before = scene.children.length;
    wall('glass', 'x', 10, 0, 3, s * 10, 0); wall('mesh', 'x', 10, 3, 4, s * 10, 0);
    for (let x = -5; x <= 5; x += 2) post(x, s * 10, 4);
    rail('x', 10, 3, s * 10, 0); rail('x', 10, 4, s * 10, 0);
    ends[s] = scene.children.slice(before);
    for (const side of [1, -1]) {
      wall('glass', 'z', 2, 0, 3, side * 5, s * 9); wall('mesh', 'z', 2, 3, 4, side * 5, s * 9);
      wall('glass', 'z', 2, 0, 2, side * 5, s * 7); wall('mesh', 'z', 2, 2, 3, side * 5, s * 7);
      wall('mesh', 'z', 6, 0, 3, side * 5, s * 3);
      for (const z of [8, 6, 4, 2]) post(side * 5, s * z, z === 8 ? 4 : 3);
      rail('z', 8, 3, side * 5, s * 4); rail('z', 2, 4, side * 5, s * 9);
    }
  }

  const netTex = gridTexture(32, 4, '#10201f'); netTex.repeat.set(170, 15);
  const netGeo = new THREE.PlaneGeometry(10, 1, 20, 1), pos = netGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) > 0 ? netHeightAt(pos.getX(i)) : 0);
  add(netGeo, new THREE.MeshStandardMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0, false);
  for (const s of [1, -1]) {
    const tape = add(new THREE.BoxGeometry(5, 0.06, 0.03), white, s * 2.5, 0.88, 0);
    tape.rotation.z = s * 0.008;
    post(s * 5, 0, 1.05);
  }
  return ends;
}

function buildSurroundings(scene) {
  const wallMat = mat(0xf0dcc0, 0.95), roof = mat(0xb5502e, 0.9), dark = mat(0x33504c, 0.8), leaf = mat(0x4b7a3f, 0.95), trunk = mat(0x6d4a33, 0.95);
  const box = (w, h, d, m, x, y, z) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; scene.add(b);
    return b;
  };
  for (const s of [1, -1]) {
    // Clubhouse behind each end, stands along each side.
    box(26, 5, 5, wallMat, 0, 2.5, s * 21); box(27.5, 0.4, 6.6, roof, 0, 5.2, s * 20.7);
    for (let i = -5; i <= 5; i++) box(1.3, 2.2, 0.1, dark, i * 2.3, 1.5, s * 18.48);
    for (let row = 0; row < 3; row++) box(1, 0.5 * (row + 1), 16, wallMat, s * (8.5 + row), 0.25 * (row + 1), 0);
    for (const z of [-15, 15]) for (const x of [9, 15, 21]) {
      const h = 2.2 + ((x * 7 + z + s * 3) % 5) * 0.25;
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, h, 7), trunk);
      t.position.set(s * x, h / 2, z); t.castShadow = true; scene.add(t);
      for (let k = 0; k < 3; k++) {
        const c = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25 - k * 0.2, 1), leaf);
        c.position.set(s * x + Math.cos(k * 2.3) * 0.6, h + 0.5 + k * 0.55, z + Math.sin(k * 2.3) * 0.6);
        c.castShadow = true; scene.add(c);
      }
    }
    for (const z of [-6.5, 6.5]) {
      box(0.14, 7, 0.14, dark, s * 12.5, 3.5, z); box(0.3, 0.25, 1.2, mat(0xfff2cf, 0.4, { emissive: 0xffe2a0, emissiveIntensity: 0.8 }), s * 12.4, 7, z);
    }
  }
  const seats = [];
  for (const s of [1, -1]) for (let row = 0; row < 3; row++) for (let z = -7.5; z <= 7.5; z += 0.75) if (Math.random() < 0.72) seats.push([s * (8.5 + row), 0.5 * (row + 1), z]);
  const bodies = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.2, 0.42, 3, 8), mat(0xffffff), seats.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), mat(0xffffff), seats.length);
  const m4 = new THREE.Matrix4(), c = new THREE.Color();
  const shirts = [0xf3ead8, 0x2f6f8f, 0xd8763f, 0x86a35a, 0x39434f, 0xe0b64a];
  seats.forEach(([x, y, z], i) => {
    bodies.setMatrixAt(i, m4.makeTranslation(x, y + 0.38, z)); bodies.setColorAt(i, c.setHex(shirts[i * 7 % 6]));
    heads.setMatrixAt(i, m4.makeTranslation(x, y + 0.92, z)); heads.setColorAt(i, c.setHex(SKIN[i * 5 % 4]));
  });
  bodies.castShadow = true;
  scene.add(bodies, heads);
  return { bodies, heads, seats };
}

class PlayerModel {
  constructor(scene, id) {
    this.id = id; this.dir = id < 2 ? 1 : -1;
    this.root = new THREE.Group(); this.phase = 0; this.swing = 1; this.lean = 0; this.back = 0; this.high = false;
    const shirt = mat(TEAM[id < 2 ? 0 : 1][id % 2]), shorts = mat(id < 2 ? 0x16302f : 0x43241b), skin = mat(SKIN[id], 0.7), shoe = mat(0xf7f5ef), hair = mat([0x2b1a12, 0x14100e, 0x6e4326, 0x1a1412][id]);
    const part = (parent, geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
    const pivot = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
    const limb = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);
    this.body = pivot(this.root, 0, 0.92, 0);
    part(this.body, limb(0.165, 0.34), shirt, 0, 0.33, 0).scale.set(1.15, 1, 0.78);
    part(this.body, limb(0.155, 0.1), shorts, 0, 0.03, 0).scale.set(1.1, 1, 0.85);
    part(this.body, limb(0.05, 0.06), skin, 0, 0.63, 0);
    part(this.body, new THREE.SphereGeometry(0.115, 16, 12), skin, 0, 0.78, 0).scale.set(0.9, 1.12, 1);
    part(this.body, new THREE.SphereGeometry(0.122, 16, 10, 0, Math.PI * 2, 0, 1.7), hair, 0, 0.81, 0.018).rotation.x = 0.35;
    this.legs = [-1, 1].map(s => {
      const hip = pivot(this.body, s * 0.1, 0, 0);
      part(hip, limb(0.088, 0.2), shorts, 0, -0.14, 0); part(hip, limb(0.068, 0.3), skin, 0, -0.24, 0);
      const knee = pivot(hip, 0, -0.44, 0);
      part(knee, limb(0.056, 0.3), skin, 0, -0.19, 0);
      part(knee, new THREE.BoxGeometry(0.1, 0.08, 0.27), shoe, 0, -0.43, -0.05);
      return { hip, knee };
    });
    this.arms = [-1, 1].map(s => {
      const shoulder = pivot(this.body, s * 0.23, 0.52, 0);
      part(shoulder, limb(0.058, 0.12), shirt, 0, -0.07, 0); part(shoulder, limb(0.044, 0.2), skin, 0, -0.14, 0);
      const elbow = pivot(shoulder, 0, -0.28, 0);
      part(elbow, limb(0.038, 0.2), skin, 0, -0.12, 0);
      return { shoulder, elbow };
    });
    const racket = this.racket = pivot(this.arms[1].elbow, 0, -0.27, 0);
    part(racket, new THREE.CylinderGeometry(0.016, 0.018, 0.16, 8), mat(0x1b1b1b), 0, -0.06, 0);
    const face = part(racket, new THREE.CylinderGeometry(0.13, 0.13, 0.038, 24), mat(id < 2 ? 0xd9ec3d : 0xf5efe2, 0.4), 0, -0.27, 0);
    face.rotation.x = Math.PI / 2; face.scale.z = 1.15;
    this.root.rotation.y = this.dir === 1 ? 0 : Math.PI;
    scene.add(this.root);
  }
  hit(y) { this.swing = 0; this.high = y > 1.7; }
  update(p, ball, dt) {
    const speed = Math.hypot(p.vx, p.vz), run = Math.min(1, speed / 4);
    this.root.position.set(p.x, 0, p.z);
    this.phase += speed * dt * 3.1;
    const fwd = -p.vz * this.dir / 5, side = p.vx * this.dir / 5;
    const stride = Math.sin(this.phase) * 0.75 * run, crouch = 0.28 * (1 - run * 0.5);
    this.legs.forEach(({ hip, knee }, i) => {
      const s = i ? 1 : -1;
      hip.rotation.x = crouch + s * stride * (fwd >= 0 ? 1 : -1) * Math.min(1, Math.abs(fwd) * 2 + 0.25);
      hip.rotation.z = s * 0.14 + s * stride * side * 0.6;
      knee.rotation.x = -crouch * 1.9 - Math.max(0, s * Math.cos(this.phase)) * run * 1.1;
    });
    this.body.position.y = 0.89 + Math.abs(Math.cos(this.phase)) * 0.05 * run;
    this.body.rotation.x = -0.16 - fwd * 0.14;
    const toBall = Math.max(-0.7, Math.min(0.7, (ball.x - p.x) * this.dir * 0.25));
    this.back += ((p.shot ? 1 : 0) - this.back) * Math.min(1, dt * 12);
    this.swing = Math.min(1, this.swing + dt * 3);
    const k = this.swing, through = k < 1 ? Math.sin(Math.min(1, k * 2.4) * Math.PI / 2) * (1 - Math.max(0, k - 0.5) * 2) : 0;
    if (k >= 1 && p.shot) this.high = ball.y > 2.1;
    const [left, right] = this.arms;
    this.body.rotation.y = -toBall * 0.5 - this.back * 0.55 + through * 1.0;
    left.shoulder.rotation.set(0.75 - through * 0.5 - stride * 0.3, 0, -0.25); left.elbow.rotation.x = 1.1;
    const arm = racketArm({ back: this.back, through, swing: k, high: this.high });
    right.shoulder.rotation.set(arm.shoulder, 0, arm.out); right.elbow.rotation.x = arm.elbow; this.racket.rotation.x = arm.wrist;
    if (k >= 1 && !p.shot && this.back < 0.05) this.high = false; // back to the ready position
  }
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xf3c9a0, 40, 95);
  scene.background = canvasTexture(4, 512, g => {
    const grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#5f9fb8'); grad.addColorStop(0.55, '#f0cfa8'); grad.addColorStop(1, '#eeb083');
    g.fillStyle = grad; g.fillRect(0, 0, 4, 512);
  });
  scene.add(new THREE.HemisphereLight(0xcfe6f2, 0xc08a62, 1.5));
  const sun = new THREE.DirectionalLight(0xffdfb4, 3);
  sun.position.set(-14, 17, 7); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 50 });
  scene.add(sun);
  const ends = buildCourt(scene);
  const crowd = buildSurroundings(scene);
  const players = [0, 1, 2, 3].map(i => new PlayerModel(scene, i));

  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.06, 18, 14), mat(0xd9ec3d, 0.6, { emissive: 0xa9bc10, emissiveIntensity: 0.55 }));
  ball.castShadow = true; scene.add(ball);
  const flat = (inner, outer, color, opacity) => {
    const r = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    r.rotation.x = -Math.PI / 2; scene.add(r);
    return r;
  };
  const marker = flat(0.2, 0.27, 0xd9ec3d, 0.95), ring = flat(0.5, 0.58, 0xffffff, 0.8), aimMark = flat(0.07, 0.14, 0xffffff, 0.9);
  const TRAIL = 14, trail = Array.from({ length: TRAIL }, (_, i) => {
    const t = new THREE.Mesh(ball.geometry, new THREE.MeshBasicMaterial({ color: 0xf3ffa0, transparent: true, opacity: 0.3 * (1 - i / TRAIL), depthWrite: false }));
    t.scale.setScalar(0.85 * (1 - i / TRAIL)); scene.add(t);
    return t;
  });
  const history = [];

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  const look = new THREE.Vector3();
  let width = 0, height = 0, cheer = 0;
  const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitPoint = new THREE.Vector3();

  return {
    onHit(e) { players[e.player].hit(e.y); },
    cheer() { cheer = 1.5; },
    /** Where the mouse points on the court floor. */
    groundAt(px, py) {
      ray.setFromCamera(new THREE.Vector2((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2), camera);
      const p = ray.ray.intersectPlane(ground, hitPoint);
      return p && { x: p.x, z: p.z };
    },
    render(view, { slot, side, spot, quality, aim, menu, target }, dt, now) {
      if (width !== innerWidth || height !== innerHeight) {
        width = innerWidth; height = innerHeight;
        renderer.setSize(width, height, false);
        camera.aspect = width / height; camera.updateProjectionMatrix();
      }
      view.players.forEach((p, i) => players[i].update(p, view.ball, dt));
      ball.position.set(view.ball.x, view.ball.y + 0.03, view.ball.z);
      if (history[0] && ball.position.distanceTo(history[0]) > 2.5) history.length = 0;
      history.unshift(ball.position.clone()); history.length = Math.min(history.length, TRAIL);
      trail.forEach((t, i) => { t.visible = !!history[i] && view.phase !== 'serve'; if (t.visible) t.position.copy(history[i]); });
      marker.visible = !!spot; if (spot) { marker.position.set(spot.x, 0.02, spot.z); marker.scale.setScalar(target ? 2.2 + Math.sin(now * 0.005) * 0.3 : 1); }
      ring.visible = !menu;
      if (!menu) {
        ring.position.set(view.players[slot].x, 0.015, view.players[slot].z);
        ring.material.color.setHex(RING[quality] ?? 0xffffff); ring.scale.setScalar(quality === 'perfect' ? 1.25 : 1);
      }
      aimMark.visible = !!aim && !menu; if (aimMark.visible) aimMark.position.set(aim.x, 0.02, aim.z);
      cheer = Math.max(0, cheer - dt);
      crowd.bodies.position.y = crowd.heads.position.y = cheer > 0 ? Math.abs(Math.sin(now * 0.011)) * 0.13 : 0;

      // Your own back wall would hide you, so it is only drawn from the menu camera.
      for (const s of [1, -1]) for (const o of ends[s]) o.visible = menu || s !== side;

      // Tall screens get a wider lens and a higher camera that follows you sideways.
      const tall = camera.aspect < 1, portrait = tall ? 1 : Math.max(1, 1.45 / camera.aspect);
      const fov = tall && !menu ? 62 : 42;
      if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
      if (menu) {
        const a = 0.55 + Math.sin(now * 0.00007) * 0.25;
        camera.position.set(Math.sin(a) * 20, 7.5, Math.cos(a) * 20); look.set(-3.5, 0.5, 0);
      } else {
        const target = tall
          ? new THREE.Vector3(view.players[slot].x * 0.5, 13, side * 19)
          : new THREE.Vector3(view.players[slot].x * 0.22, 8.8 * portrait, side * 18.2 * portrait);
        if (camera.position.distanceTo(target) > 8) camera.position.copy(target);
        camera.position.lerp(target, 1 - Math.exp(-dt * 4));
        look.set(camera.position.x * 0.6, 0, side * 2.4);
      }
      camera.lookAt(look);
      renderer.render(scene, camera);
    },
  };
}
