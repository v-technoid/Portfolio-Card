import { Box, Circle, LIMIT, onRoad } from "./city";

/*
  Arcade driving. The vehicle has a position (x, z), a heading h and a signed speed v in m/s.
  Heading 0 points along +x; the forward direction is (cos h, -sin h).
*/

export type Tune = {
  max: number;      // top speed, m/s
  accel: number;    // m/s²
  turn: number;     // turning rate at moderate speed, rad/s
  radius: number;   // collision radius, m
  lean: number;     // how far the body rolls in a turn (radians at full lock and speed)
};

export const TUNES: Record<string, Tune> = {
  bike: { max: 25, accel: 10, turn: 2.0, radius: .7, lean: .42 },
  car: { max: 21, accel: 7.5, turn: 1.7, radius: 1.15, lean: .05 },
  gt: { max: 33, accel: 11, turn: 1.6, radius: 1.25, lean: .04 },
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Driver {
  x = 0; z = 0; h = 0; v = 0;
  steer = 0;    // smoothed steering, -1..1
  roll = 0; pitch = 0;
  grass = false;

  place(x: number, z: number, h: number) { this.x = x; this.z = z; this.h = h; this.v = 0; this.steer = 0; this.roll = 0; this.pitch = 0; }

  /** Moves the vehicle one step. Returns how hard it hit something (m/s), 0 if it didn't. */
  step(dt: number, inp: { throttle: number; steer: number; brake: boolean }, t: Tune, boxes: Box[], circles: Circle[]) {
    this.grass = !onRoad(this.x, this.z);
    const top = this.grass ? t.max * .42 : t.max;
    const prevV = this.v;

    // throttle, brake, reverse
    if (inp.brake) {
      this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), 26 * dt);
    } else if (inp.throttle > 0) {
      if (this.v < 0) this.v += 22 * dt * inp.throttle;                 // braking out of reverse
      else this.v += t.accel * inp.throttle * (1 - (this.v / top) ** 2 * .7) * dt;
    } else if (inp.throttle < 0) {
      if (this.v > .5) this.v += 22 * dt * inp.throttle;                // brake first
      else this.v = Math.max(-7, this.v + t.accel * .6 * inp.throttle * dt);
    } else {
      const coast = (this.grass ? 7 : 2.6) + Math.abs(this.v) * .05;    // roll to a stop
      this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), coast * dt);
    }
    if (this.v > top) this.v -= Math.min(this.v - top, 14 * dt);

    // steering: smooth input, less grip at high speed, flips in reverse like a real car
    this.steer += (inp.steer - this.steer) * Math.min(1, dt * 7);
    const sp = Math.abs(this.v);
    const grip = clamp(sp / 4.5, 0, 1) * (1 - .45 * clamp(sp / t.max, 0, 1));
    this.h += this.steer * t.turn * grip * Math.sign(this.v) * dt;

    this.x += Math.cos(this.h) * this.v * dt;
    this.z -= Math.sin(this.h) * this.v * dt;

    // body: lean into turns, nose dips under braking
    const targetRoll = -this.steer * t.lean * clamp(sp / (t.max * .6), 0, 1) * Math.sign(this.v || 1);
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 5);
    const accel = (this.v - prevV) / Math.max(dt, 1e-3);
    this.pitch += (clamp(-accel * .004, -.05, .05) - this.pitch) * Math.min(1, dt * 6);

    return this.collide(boxes, circles, t.radius);
  }

  /** Pushes the vehicle out of anything it overlaps and takes speed off. */
  collide(boxes: Box[], circles: Circle[], r: number) {
    let impact = 0;
    const hit = (nx: number, nz: number, depth: number) => {
      this.x += nx * depth; this.z += nz * depth;
      const fx = Math.cos(this.h), fz = -Math.sin(this.h);
      const into = (fx * nx + fz * nz) * this.v;   // negative when driving into the surface
      if (into < 0) {
        impact = Math.max(impact, -into);
        const headOn = Math.abs(fx * nx + fz * nz);
        this.v = headOn > .8 && Math.abs(this.v) > 4 ? -this.v * .22 : this.v * (1 - .8 * headOn);
      }
    };
    for (const b of boxes) {
      if (this.x < b.x0 - r || this.x > b.x1 + r || this.z < b.z0 - r || this.z > b.z1 + r) continue;
      const cx = clamp(this.x, b.x0, b.x1), cz = clamp(this.z, b.z0, b.z1);
      let dx = this.x - cx, dz = this.z - cz;
      const d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d > 1e-4) { hit(dx / d, dz / d, r - d); continue; }
      // centre is inside the box: leave by the nearest side
      const pen = [this.x - b.x0, b.x1 - this.x, this.z - b.z0, b.z1 - this.z];
      const i = pen.indexOf(Math.min(...pen));
      dx = i === 0 ? -1 : i === 1 ? 1 : 0; dz = i === 2 ? -1 : i === 3 ? 1 : 0;
      hit(dx, dz, pen[i] + r);
    }
    for (const c of circles) {
      const dx = this.x - c.x, dz = this.z - c.z;
      const rr = r + c.r;
      if (Math.abs(dx) > rr || Math.abs(dz) > rr) continue;
      const d = Math.hypot(dx, dz);
      if (d < rr && d > 1e-4) hit(dx / d, dz / d, rr - d);
    }
    // the edge of the world
    if (this.x > LIMIT) hit(-1, 0, this.x - LIMIT);
    if (this.x < -LIMIT) hit(1, 0, -LIMIT - this.x);
    if (this.z > LIMIT) hit(0, -1, this.z - LIMIT);
    if (this.z < -LIMIT) hit(0, 1, -LIMIT - this.z);
    return impact;
  }
}
