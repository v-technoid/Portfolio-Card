import {
  BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial,
  LatheGeometry, CylinderGeometry, BoxGeometry, PlaneGeometry, SphereGeometry, TorusGeometry, Vector2, Color, Object3D,
  Texture, AdditiveBlending, DoubleSide, Material,
} from "three";

/*
  Cars are lofted in code: the body is a skin stretched over smooth cross sections
  from tail to nose, which gives rounded, modern shapes with real reflections.
  Local axes: +x is the front of the car, +y is up, z is across the width.
*/

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const spow = (v: number, p: number) => Math.sign(v) * Math.pow(Math.abs(v), p);
const smooth = (t: number) => { t = clamp01(t); return t * t * (3 - 2 * t); };
const ease = (q: number) => 1 - Math.pow(1 - clamp01(q), 1.7);
const DEG = Math.PI / 180;

export type CarSpec = {
  L: number; W: number; clearance: number;
  belt: number; hood: number; deck: number; roof: number;
  cabin: [number, number, number, number]; // along the length, 0 = tail, 1 = nose: rear glass base, roof start, roof end, windscreen base
  wheelbase: number; r: number; nose: number; tail: number;
  bar?: boolean; // full width LED light bars front and rear
};

export const SPECS: Record<string, CarSpec> = {
  city: { L: 4.15, W: 1.84, clearance: .2, belt: .98, hood: .82, deck: .98, roof: 1.52, cabin: [.03, .2, .55, .8], wheelbase: 2.62, r: .35, nose: .16, tail: .1, bar: true },
  hatch: { L: 3.8, W: 1.7, clearance: .19, belt: .92, hood: .78, deck: .92, roof: 1.48, cabin: [.03, .17, .52, .77], wheelbase: 2.42, r: .3, nose: .15, tail: .09 },
  sedan: { L: 4.55, W: 1.78, clearance: .18, belt: .9, hood: .76, deck: .85, roof: 1.42, cabin: [.14, .35, .58, .78], wheelbase: 2.72, r: .32, nose: .15, tail: .12 },
  suv: { L: 4.6, W: 1.9, clearance: .27, belt: 1.08, hood: .98, deck: 1.08, roof: 1.76, cabin: [.02, .1, .57, .75], wheelbase: 2.76, r: .39, nose: .13, tail: .08 },
};

/** Night only glow materials (headlight spill, red glow), faded out in day mode. */
export const nightGlows: MeshBasicMaterial[] = [];

type Fn = (u: number, t: number) => [number, number, number];

function surface(fn: Fn, us: number[], ts: number[], opts: { wrap?: boolean; offset?: number } = {}): BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  const nt = ts.length;
  for (const u of us) for (const t of ts) pos.push(...fn(u, t));
  const cols = opts.wrap ? nt : nt - 1;
  for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < cols; j++) {
    const a = i * nt + j, b = i * nt + ((j + 1) % nt), c = a + nt, d = b + nt;
    idx.push(a, c, b, b, c, d);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Make sure the skin faces outward
  const n = g.getAttribute("normal"), p = g.getAttribute("position");
  let dot = 0;
  for (let k = 0; k < p.count; k++) dot += n.getY(k) * (p.getY(k) - .62) + n.getZ(k) * p.getZ(k);
  if (dot < 0) {
    for (let k = 0; k < idx.length; k += 3) { const tmp = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = tmp; }
    g.setIndex(idx);
    g.computeVertexNormals();
  }
  if (opts.offset) {
    const nn = g.getAttribute("normal");
    for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) + nn.getX(k) * opts.offset, p.getY(k) + nn.getY(k) * opts.offset, p.getZ(k) + nn.getZ(k) * opts.offset);
  }
  return g;
}

const range = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));

function shapeOf(s: CarSpec) {
  const w = s.W / 2;
  const [c0, c1, c2, c3] = s.cabin;
  const cap = (u: number): [number, number] => {
    let d = 1;
    if (u < s.tail) d = u / s.tail; else if (u > 1 - s.nose) d = (1 - u) / s.nose;
    d = clamp01(d);
    return [Math.pow(1 - Math.pow(1 - d, 2.6), 1 / 2.6), Math.pow(1 - Math.pow(1 - d, 4), 1 / 4)];
  };
  const beltAt = (u: number) => (u < c0 ? lerp(s.deck, s.belt, smooth(u / Math.max(c0, 1e-3))) : u > c3 ? lerp(s.belt, s.hood, smooth((u - c3) / (1 - c3))) : s.belt);
  const body: Fn = (u, t) => {
    const [pf, hf] = cap(u);
    const top = beltAt(u);
    const mid = (s.clearance + top) / 2;
    const hy = ((top - s.clearance) / 2) * hf;
    const c = Math.cos(t), sn = Math.sin(t);
    const tuck = 1 - .13 * Math.pow(Math.max(0, -sn), 1.5);
    return [(u - .5) * s.L, mid + hy * spow(sn, 2 / 3.2), w * pf * spow(c, 2 / 2.5) * tuck];
  };
  const glassK = (u: number) => {
    if (u <= c0 || u >= c3) return 0;
    if (u < c1) return ease((u - c0) / (c1 - c0));
    if (u > c2) return ease((c3 - u) / (c3 - c2));
    const m = (c1 + c2) / 2, h = (c2 - c1) / 2 || 1;
    return 1 - .05 * Math.pow((u - m) / h, 2) + .05;
  };
  const glass: Fn = (u, t) => {
    const [pf] = cap(u);
    const k = glassK(u);
    const base = beltAt(u) - .05;
    const h = (s.roof - s.belt) * k / 1.05 + .05;
    const wg = w * pf * .93 * (.86 + .14 * Math.min(1, k));
    const c = Math.cos(t), sn = Math.max(0, Math.sin(t));
    return [(u - .5) * s.L, base + h * Math.pow(sn, 2 / 2.7), wg * spow(c, 2 / 3) * (1 - .15 * Math.pow(sn, 1.3))];
  };
  return { body, glass, beltAt, w };
}

type Kit = { body: BufferGeometry; glass: BufferGeometry; roof: BufferGeometry; trim: BufferGeometry[]; seams: BufferGeometry[]; head: BufferGeometry[]; tail: BufferGeometry[]; rev: BufferGeometry[] };
const kits = new Map<string, Kit>();

function kitFor(key: string, lowDetail: boolean): Kit {
  const id = key + (lowDetail ? ":lo" : "");
  const hit = kits.get(id);
  if (hit) return hit;
  const s = SPECS[key];
  const { body, glass } = shapeOf(s);
  const nu = lowDetail ? 30 : 56, nt = lowDetail ? 20 : 36;
  // Stations bunch up toward the nose and tail, where the shape curves fastest
  const us = Array.from({ length: nu + 1 }, (_, i) => lerp(.5 - .5 * Math.cos((Math.PI * i) / nu), i / nu, .4));
  const ts = Array.from({ length: nt }, (_, j) => (j / nt) * Math.PI * 2);
  const [c0, c1, c2, c3] = s.cabin;
  const patch = (u0: number, u1: number, t0: number, t1: number, n = 8) => surface(body, range(u0, u1, n), range(t0 * DEG, t1 * DEG, n), { offset: .012 });
  const both = (u0: number, u1: number, t0: number, t1: number, n = 8) => [patch(u0, u1, t0, t1, n), patch(u0, u1, 180 - t1, 180 - t0, n)];
  const N = s.nose, T = s.tail;
  const kit: Kit = {
    body: surface(body, us, ts, { wrap: true }),
    glass: surface(glass, range(c0, c3, lowDetail ? 18 : 30), range(0, Math.PI, lowDetail ? 14 : 22)),
    roof: surface(glass, range(c1 + .015, c2 - .01, 10), range(26 * DEG, 154 * DEG, 14), { offset: .014 }),
    trim: [
      ...both(.13, .87, -62, -26, 14),                       // rocker panels
      patch(1 - N * .5, 1 - N * .1, 236, 304, 8),            // front intake
      patch(T * .1, T * .5, 236, 304, 8),                    // rear diffuser
    ],
    head: s.bar
      ? [...both(1 - N * .62, 1 - N * .36, 26, 40, 6), patch(1 - N * .2, 1 - N * .155, 20, 160, 24)]
      : [...both(1 - N * .6, 1 - N * .2, 16, 50), patch(1 - N * .19, 1 - N * .09, 58, 122, 10)],
    tail: s.bar
      ? [patch(T * .13, T * .19, 16, 164, 24), ...both(T * .2, T * .5, 30, 44, 6)]
      : [...both(T * .16, T * .55, 18, 54), patch(T * .08, T * .18, 56, 124, 10)],
    rev: both(T * .18, T * .45, 2, 13, 5),
    // Door seams: thin dark lines that make the side read as doors, not a single blob
    seams: lowDetail ? [] : [
      ...both(c3 - .04, c3 - .036, -40, 72, 10),
      ...both((c1 + c2) / 2 - .002, (c1 + c2) / 2 + .002, -40, 72, 10),
      ...both(c0 + .06, c0 + .064, -10, 72, 10),
      ...both(c0 + .064, c3 - .04, -42, -38, 16),
    ],
  };
  kits.set(id, kit);
  return kit;
}

/* ---------- Wheels ---------- */

type WheelGeo = { tire: LatheGeometry; barrel: CylinderGeometry; face: CylinderGeometry; lip: TorusGeometry; spoke: BoxGeometry; hub: CylinderGeometry; nut: CylinderGeometry; disc: CylinderGeometry };
const wheelCache = new Map<string, WheelGeo>();
let wheelMats: { tire: MeshStandardMaterial; rim: MeshStandardMaterial; dark: MeshStandardMaterial; disc: MeshStandardMaterial; wall: MeshStandardMaterial } | null = null;

/**
 * A wheel that spins about z. `side` is +1 when the outer face points to +z, -1 for -z,
 * and 0 for a bike, where both faces are on show.
 */
export function makeWheel(r: number, w: number, spokes = 5, side: -1 | 0 | 1 = 1): Group {
  const key = `${r}:${w}`;
  let geo = wheelCache.get(key);
  if (!geo) {
    const rr = r * .64; // rim radius
    // Tyre profile: rounded shoulders, a slightly bulged sidewall, tread across the top
    const pts: [number, number][] = [
      [rr - .005, -w * .44], [rr + .02, -w * .5], [r - .05, -w * .5], [r - .018, -w * .46], [r - .004, -w * .36], [r, -w * .2],
      [r, w * .2], [r - .004, w * .36], [r - .018, w * .46], [r - .05, w * .5], [rr + .02, w * .5], [rr - .005, w * .44],
    ];
    geo = {
      tire: new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), 40),
      barrel: new CylinderGeometry(rr, rr, w * .86, 32, 1, true),
      face: new CylinderGeometry(rr * .96, rr * .96, .006, 32),
      lip: new TorusGeometry(rr, .011, 8, 40),
      spoke: new BoxGeometry(rr * .78, w * .1, r * .05),
      hub: new CylinderGeometry(r * .13, r * .15, w * .14, 20),
      nut: new CylinderGeometry(r * .018, r * .018, w * .05, 6),
      disc: new CylinderGeometry(rr * .82, rr * .82, w * .1, 32),
    };
    wheelCache.set(key, geo);
  }
  if (!wheelMats) wheelMats = {
    tire: new MeshStandardMaterial({ color: "#0c0c0f", roughness: .9 }),
    wall: new MeshStandardMaterial({ color: "#16161b", roughness: .7, side: DoubleSide }),
    rim: new MeshStandardMaterial({ color: "#c9ccd4", metalness: 1, roughness: .2 }),
    dark: new MeshStandardMaterial({ color: "#0f1014", metalness: .6, roughness: .55, side: DoubleSide }),
    disc: new MeshStandardMaterial({ color: "#8a8d96", metalness: 1, roughness: .32 }),
  };
  const M = wheelMats;
  const inner = new Group();
  inner.add(new Mesh(geo.tire, M.tire), new Mesh(geo.barrel, M.dark));
  // brake disc, seen through the spokes
  const disc = new Mesh(geo.disc, M.disc);
  inner.add(disc);
  const faces = side === 0 ? [-1, 1] : [side];
  for (const f of faces) {
    const y = f * w * .34;
    const back = new Mesh(geo.face, M.dark); back.position.y = f * w * .1; inner.add(back);
    const lip = new Mesh(geo.lip, M.rim); lip.rotation.x = Math.PI / 2; lip.position.y = f * w * .42; inner.add(lip);
    const hub = new Mesh(geo.hub, M.rim); hub.position.y = y; inner.add(hub);
    // twin spokes: each pair splays slightly, which reads as a modern alloy
    for (let i = 0; i < spokes; i++) for (const d of [-.09, .09]) {
      const holder = new Group();
      holder.rotation.y = (i / spokes) * Math.PI * 2 + d;
      const spoke = new Mesh(geo.spoke, M.rim);
      spoke.position.set(r * .34, y, 0);
      spoke.rotation.z = f * -.08; // dish: spokes lean in toward the hub
      holder.add(spoke);
      inner.add(holder);
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const nut = new Mesh(geo.nut, M.dark);
      nut.position.set(Math.cos(a) * r * .075, y + f * w * .08, Math.sin(a) * r * .075);
      inner.add(nut);
    }
  }
  inner.rotation.x = Math.PI / 2; // axle along z: local +y becomes +z
  inner.traverse((o) => { if (o instanceof Mesh) o.castShadow = true; });
  const spin = new Group();
  spin.add(inner);
  return spin;
}

/* ---------- Ground effects shared by every vehicle ---------- */

let unitPlane: PlaneGeometry | null = null;
export function addGroundFx(group: Group, glow: Texture, length: number, width: number, front: number, rear: number) {
  unitPlane ??= new PlaneGeometry(1, 1);
  const shadow = new Mesh(unitPlane, new MeshBasicMaterial({ color: "#000", alphaMap: glow, transparent: true, opacity: .7, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(length + 1.3, width + .9, 1);
  shadow.position.y = .012;
  shadow.renderOrder = 1;
  const beam = new Mesh(unitPlane, new MeshBasicMaterial({ color: "#cfe0ff", alphaMap: glow, transparent: true, opacity: .16, blending: AdditiveBlending, depthWrite: false }));
  beam.rotation.x = -Math.PI / 2;
  beam.scale.set(14, width + 2.4, 1);
  beam.position.set(front + 7, .03, 0);
  const red = new Mesh(unitPlane, new MeshBasicMaterial({ color: "#ff2a3a", alphaMap: glow, transparent: true, opacity: .2, blending: AdditiveBlending, depthWrite: false }));
  red.rotation.x = -Math.PI / 2;
  red.scale.set(3.5, width + .8, 1);
  red.position.set(rear - 1.4, .02, 0);
  for (const m of [beam, red]) { (m.material as MeshBasicMaterial).userData.base = (m.material as MeshBasicMaterial).opacity; nightGlows.push(m.material as MeshBasicMaterial); }
  for (const m of [shadow, beam, red]) m.userData.fx = true;
  group.add(shadow, beam, red);
  return { shadow, beam, red };
}

/* ---------- The car ---------- */

export type Car = {
  group: Group; wheels: Object3D[]; r: number; length: number; speed: number; spec: CarSpec;
  paint: MeshPhysicalMaterial; glassMesh: Mesh; roofMesh: Mesh; interior: Group;
  setPaint: (hex: string) => void; setReverse: (on: boolean) => void;
};

let shared: { glass: MeshPhysicalMaterial; trim: MeshStandardMaterial; head: MeshBasicMaterial; tail: MeshBasicMaterial; plate: MeshStandardMaterial; chrome: MeshStandardMaterial; seam: MeshBasicMaterial; caliper: MeshStandardMaterial } | null = null;
const mats = () => (shared ??= {
  glass: new MeshPhysicalMaterial({ color: "#05070d", metalness: .7, roughness: .04, clearcoat: 1, envMapIntensity: 1.5 }),
  trim: new MeshStandardMaterial({ color: "#101116", roughness: .6, metalness: .2 }),
  head: new MeshBasicMaterial({ color: new Color("#e4ecff").multiplyScalar(5), toneMapped: false }),
  tail: new MeshBasicMaterial({ color: new Color("#ff1020").multiplyScalar(2.4), toneMapped: false }),
  plate: new MeshStandardMaterial({ color: "#f2f2ec", roughness: .5 }),
  chrome: new MeshStandardMaterial({ color: "#d9dce3", metalness: 1, roughness: .18 }),
  seam: new MeshBasicMaterial({ color: "#050507" }),
  caliper: new MeshStandardMaterial({ color: "#d8342c", metalness: .3, roughness: .4 }),
});

export function buildCar(key: keyof typeof SPECS, color: string, glow: Texture | null, opts: { lowDetail?: boolean; gloss?: boolean } = {}): Car {
  const s = SPECS[key];
  const kit = kitFor(key as string, !!opts.lowDetail);
  const M = mats();
  const group = new Group();
  const paint = new MeshPhysicalMaterial({ color, metalness: opts.gloss ? .25 : .65, roughness: .3, clearcoat: 1, clearcoatRoughness: .06 });

  const body = new Mesh(kit.body, paint);
  const glassMesh = new Mesh(kit.glass, M.glass);
  const roofMesh = new Mesh(kit.roof, paint);
  group.add(body, glassMesh, roofMesh);
  for (const g of kit.trim) group.add(new Mesh(g, M.trim));
  for (const g of kit.seams) group.add(new Mesh(g, M.seam));
  if (!opts.lowDetail) {
    // flush door handles
    const handleGeo = new BoxGeometry(.16, .022, .02);
    for (const u of [s.cabin[3] - .1, (s.cabin[1] + s.cabin[2]) / 2 - .05]) for (const z of [-1, 1]) {
      const h = new Mesh(handleGeo, M.chrome);
      h.position.set((u - .5) * s.L, s.belt - .09, z * (s.W / 2 * .985));
      group.add(h);
    }
  }
  for (const g of kit.head) group.add(new Mesh(g, M.head));
  for (const g of kit.tail) group.add(new Mesh(g, M.tail));
  const revMat = new MeshBasicMaterial({ color: "#3a1418", toneMapped: false });
  for (const g of kit.rev) group.add(new Mesh(g, revMat));

  // Mirrors
  const mirrorGeo = new SphereGeometry(1, 12, 8);
  const mx = (s.cabin[3] - .075 - .5) * s.L;
  for (const z of [-1, 1]) {
    const m = new Mesh(mirrorGeo, paint);
    m.scale.set(.11, .065, .09);
    m.position.set(mx, s.belt + .07, z * (s.W / 2 * .95 + .07));
    group.add(m);
  }

  // Number plates
  for (const [x, ry] of [[s.L / 2 - .012, Math.PI / 2], [-s.L / 2 + .012, -Math.PI / 2]] as const) {
    const plate = new Mesh(new PlaneGeometry(.46, .11), M.plate);
    plate.position.set(x, (s.clearance + s.hood) / 2 - .1, 0);
    plate.rotation.y = ry;
    group.add(plate);
  }

  // Wheels with dark arches
  const wheels: Object3D[] = [];
  const archGeo = new CylinderGeometry(s.r + .075, s.r + .075, .03, 28);
  for (const x of [-s.wheelbase / 2, s.wheelbase / 2]) for (const z of [-1, 1]) {
    const arch = new Mesh(archGeo, M.trim);
    arch.rotation.x = Math.PI / 2;
    arch.position.set(x, s.r + .015, z * (s.W / 2 - .02));
    group.add(arch);
    const wheel = makeWheel(s.r, .22, opts.lowDetail ? 4 : 5, z as -1 | 1);
    wheel.position.set(x, s.r, z * (s.W / 2 - .085));
    group.add(wheel);
    wheels.push(wheel);
    if (!opts.lowDetail) {
      // brake caliper: does not spin, sits behind the spokes at the top of the disc
      const cal = new Mesh(new BoxGeometry(.12, .07, .05), M.caliper);
      cal.position.set(x + (x > 0 ? -.06 : .06), s.r + s.r * .38, z * (s.W / 2 - .085 - .025));
      group.add(cal);
    }
  }

  // A minimal cabin, only seen from the driver's seat
  const interior = new Group();
  interior.visible = false;
  group.add(interior);

  if (glow) addGroundFx(group, glow, s.L, s.W, s.L / 2, -s.L / 2);
  group.traverse((o) => { if (o instanceof Mesh && !(o.material as MeshBasicMaterial).alphaMap && (o.material as Material).type !== "MeshBasicMaterial") o.castShadow = true; });

  return {
    group, wheels, r: s.r, length: s.L, speed: 0, spec: s, paint, glassMesh, roofMesh, interior,
    setPaint: (hex) => paint.color.set(hex),
    setReverse: (on) => revMat.color.set(on ? "#ffffff" : "#3a1418").multiplyScalar(on ? 4 : 1),
  };
}

const TRAFFIC_COLORS = ["#f2f2f0", "#f2f2f0", "#c9ccd2", "#8d929b", "#1d1f24", "#9e1b22", "#1f3f8a", "#e8e4da", "#3b4b3f", "#b9742a"];
export function randomTrafficCar(glow: Texture): Car {
  const kinds: (keyof typeof SPECS)[] = ["hatch", "hatch", "sedan", "sedan", "suv", "city"];
  const kind = kinds[(Math.random() * kinds.length) | 0];
  return buildCar(kind, TRAFFIC_COLORS[(Math.random() * TRAFFIC_COLORS.length) | 0], glow, { lowDetail: true, gloss: Math.random() < .5 });
}

export function spinWheels(car: { wheels: Object3D[]; r: number }, distance: number) {
  for (const w of car.wheels) w.rotation.z -= distance / car.r;
}

/** Steering wheel used by the city car's cabin. */
export function steeringWheel(): Group {
  const g = new Group();
  const dark = new MeshStandardMaterial({ color: "#121019", roughness: .7 });
  g.add(new Mesh(new TorusGeometry(.175, .02, 10, 40), dark));
  const bar = new Mesh(new BoxGeometry(.33, .04, .02), dark);
  const stem = new Mesh(new BoxGeometry(.04, .17, .02), dark);
  stem.position.y = -.085;
  g.add(bar, stem);
  return g;
}
