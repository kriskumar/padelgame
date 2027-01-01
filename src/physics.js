// Ball physics. Units: metres, seconds, radians. x = width, y = up, z = length (net at z = 0).
export const COURT = {
  halfWidth: 5, halfLength: 10, serviceLine: 6.95,
  netHeight: 0.88, netPostHeight: 0.92,
  wallHeight: 3, backHeight: 4,
  ballRadius: 0.0325,
};

const R = COURT.ballRadius;
const GRAVITY = 9.81;
const DRAG = 0.019;      // ½·ρ·Cd·A / m for a 58 g ball
const MAGNUS = 0.00068;  // lift per unit of spin × velocity
const SPIN_DECAY = 0.15;
const SURFACE = {
  floor: { e: 0.74, mu: 0.55 },
  glass: { e: 0.8, mu: 0.2 },
  mesh: { e: 0.5, mu: 0.6 },
};

export function createBall(pos, vel = { x: 0, y: 0, z: 0 }, spin = { x: 0, y: 0, z: 0 }) {
  return {
    x: pos.x, y: pos.y, z: pos.z,
    vx: vel.x, vy: vel.y, vz: vel.z,
    wx: spin.x, wy: spin.y, wz: spin.z,
    out: false,
  };
}

export const netHeightAt = x =>
  COURT.netHeight + (COURT.netPostHeight - COURT.netHeight) * Math.min(1, Math.abs(x) / COURT.halfWidth);

// Impulse bounce of a hollow sphere against a surface with unit normal n (pointing at the ball).
function bounce(b, nx, ny, nz, { e, mu }) {
  const vn = b.vx * nx + b.vy * ny + b.vz * nz;
  if (vn >= 0) return;
  // Contact point is at -R·n; its velocity is v + w × (-R·n).
  const sx = b.vx - vn * nx - R * (b.wy * nz - b.wz * ny);
  const sy = b.vy - vn * ny - R * (b.wz * nx - b.wx * nz);
  const sz = b.vz - vn * nz - R * (b.wx * ny - b.wy * nx);
  const slip = Math.hypot(sx, sy, sz);
  // Coulomb friction, capped at the impulse that makes the ball roll.
  const k = slip > 1e-9 ? Math.min(mu * (1 + e) * -vn, 0.4 * slip) / slip : 0;
  const jx = -k * sx, jy = -k * sy, jz = -k * sz;
  b.vx += jx - (1 + e) * vn * nx;
  b.vy += jy - (1 + e) * vn * ny;
  b.vz += jz - (1 + e) * vn * nz;
  const c = -1.5 / R; // (-R·n × J) / (⅔·m·R²)
  b.wx += c * (ny * jz - nz * jy);
  b.wy += c * (nz * jx - nx * jz);
  b.wz += c * (nx * jy - ny * jx);
}

function sideWall(y, z) {
  const d = Math.abs(z);
  if (y > (d > 8 ? COURT.backHeight : COURT.wallHeight)) return null;
  if (d > 8 && y <= 3) return 'glass';
  if (d > 6 && y <= 2) return 'glass';
  return 'mesh';
}

const backWall = y => (y > COURT.backHeight ? null : y <= 3 ? 'glass' : 'mesh');

/** Advances the ball and returns what it touched, in order. */
export function stepBall(b, dt) {
  const events = [];
  const emit = type => events.push({ type, x: b.x, y: b.y, z: b.z });
  const speed = Math.hypot(b.vx, b.vy, b.vz);
  const ax = -DRAG * speed * b.vx + MAGNUS * (b.wy * b.vz - b.wz * b.vy);
  const ay = -GRAVITY - DRAG * speed * b.vy + MAGNUS * (b.wz * b.vx - b.wx * b.vz);
  const az = -DRAG * speed * b.vz + MAGNUS * (b.wx * b.vy - b.wy * b.vx);
  const px = b.x, py = b.y, pz = b.z;
  b.x += b.vx * dt + 0.5 * ax * dt * dt;
  b.y += b.vy * dt + 0.5 * ay * dt * dt;
  b.z += b.vz * dt + 0.5 * az * dt * dt;
  b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt;
  const decay = 1 - SPIN_DECAY * dt;
  b.wx *= decay; b.wy *= decay; b.wz *= decay;

  if (!b.out && pz !== b.z && (pz > 0) !== (b.z > 0)) {
    const t = pz / (pz - b.z);
    const y = py + (b.y - py) * t;
    const x = px + (b.x - px) * t;
    if (y - R < netHeightAt(x)) {
      b.x = x; b.y = y; b.z = pz > 0 ? 0.01 : -0.01;
      b.vx *= 0.3; b.vy *= 0.3; b.vz *= -0.08;
      b.wx *= 0.2; b.wy *= 0.2; b.wz *= 0.2;
      emit('net');
    }
  }

  if (!b.out) {
    for (const axis of ['x', 'z']) {
      const limit = (axis === 'x' ? COURT.halfWidth : COURT.halfLength) - R;
      const s = Math.sign(b[axis]);
      if (Math.abs(b[axis]) < limit) continue;
      const type = axis === 'x' ? sideWall(b.y, b.z) : backWall(b.y);
      if (!type) { b.out = true; emit('out'); break; }
      b[axis] = s * limit;
      bounce(b, axis === 'x' ? -s : 0, 0, axis === 'z' ? -s : 0, SURFACE[type]);
      emit(type);
    }
  }

  if (b.y < R && b.vy < 0) {
    const rolling = b.vy > -0.1;
    b.y = R;
    bounce(b, 0, 1, 0, SURFACE.floor);
    if (b.vy < 0.25) b.vy = 0;
    if (!rolling) emit('floor');
  }
  return events;
}

// Flight without walls: where it lands and how high it passes the net.
function flight(from, vel, spin) {
  const b = createBall(from, vel, spin);
  b.out = true;
  const dt = 1 / 120;
  let net = Infinity, t = 0;
  while (t < 5) {
    const pz = b.z;
    const landed = stepBall(b, dt).length > 0;
    t += dt;
    if ((pz > 0) !== (b.z > 0)) net = b.y - netHeightAt(b.x);
    if (landed) break;
  }
  return { x: b.x, z: b.z, net };
}

/** Finds the launch velocity that lands the ball on target at roughly `speed`, lofting it if needed to clear the net. */
export function solveShot(from, target, speed, spin = { x: 0, y: 0, z: 0 }, clearance = 0.12) {
  const dist = Math.hypot(target.x - from.x, target.z - from.z);
  let time = dist / speed, vel;
  for (let attempt = 0; attempt < 25; attempt++) {
    let ax = target.x, az = target.z, result;
    for (let i = 0; i < 7; i++) {
      vel = {
        x: (ax - from.x) / time,
        y: (R - from.y) / time + 0.5 * GRAVITY * time,
        z: (az - from.z) / time,
      };
      result = flight(from, vel, spin);
      ax += target.x - result.x;
      az += target.z - result.z;
    }
    if (result.net >= clearance) break;
    time *= 1.1;
  }
  return { vel, spin };
}
