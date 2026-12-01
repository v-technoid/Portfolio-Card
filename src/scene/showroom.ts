import {
  Scene, PerspectiveCamera, Group, Mesh, CircleGeometry, CylinderGeometry, TorusGeometry, PlaneGeometry, MeshStandardMaterial,
  MeshBasicMaterial, SpotLight, PointLight, HemisphereLight, Color, Fog, Texture, Vector3, CanvasTexture, SRGBColorSpace, Raycaster, Vector2,
  ShadowMaterial,
} from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

/*
  The garage: a dark studio with a turntable that carries the three vehicles.
  The chosen one swings round to the front, under the key light.
*/

const SLOT_R = 6.4;

export function buildShowroom(env: Texture, count: number, opts: { mirror: boolean; reduceMotion: boolean }) {
  const scene = new Scene();
  scene.background = new Color("#07060f");
  scene.fog = new Fog("#07060f", 20, 48);
  scene.environment = env;
  scene.environmentIntensity = .5;

  const camera = new PerspectiveCamera(34, 1, .1, 200);

  const table = new Group();
  scene.add(table);
  if (opts.mirror) {
    // Polished floor: a real mirror, dimmed, with a layer on top that only shows shadows
    const size = Math.min(1024, Math.round(Math.max(innerWidth, innerHeight) * .7));
    const mirror = new Reflector(new CircleGeometry(60, 64), { color: 0x50505f, textureWidth: size, textureHeight: size, clipBias: .003 });
    mirror.rotation.x = -Math.PI / 2;
    mirror.position.y = .14;
    scene.add(mirror);
    const catcher = new Mesh(new CircleGeometry(16, 48), new ShadowMaterial({ opacity: .6 }));
    catcher.rotation.x = -Math.PI / 2;
    catcher.position.set(0, .146, SLOT_R);
    catcher.receiveShadow = true;
    scene.add(catcher);
  } else {
    const floor = new Mesh(new CircleGeometry(60, 64), new MeshStandardMaterial({ color: "#08070f", roughness: .55, metalness: .2, envMapIntensity: .3 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const deck = new Mesh(new CylinderGeometry(SLOT_R + 3.6, SLOT_R + 3.8, .14, 96), new MeshStandardMaterial({ color: "#0b0a14", roughness: .6, metalness: .3, envMapIntensity: .35 }));
    deck.position.y = .07;
    deck.receiveShadow = true;
    table.add(deck);
  }
  const amber = new MeshBasicMaterial({ color: new Color("#ffb45a").multiplyScalar(1.25), toneMapped: false });
  const edge = new Mesh(new TorusGeometry(SLOT_R + 3.7, .035, 8, 128), amber);
  edge.rotation.x = Math.PI / 2;
  edge.position.y = .15;
  table.add(edge);

  const slots: Group[] = [];
  const angles: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    angles.push(a);
    const slot = new Group();
    slot.position.set(Math.sin(a) * SLOT_R, .14, Math.cos(a) * SLOT_R);
    const pad = new Mesh(new TorusGeometry(2.9, .02, 6, 72), new MeshBasicMaterial({ color: new Color("#7d6bff").multiplyScalar(.9), toneMapped: false }));
    pad.rotation.x = Math.PI / 2;
    pad.position.y = .012;
    slot.add(pad);
    const spin = new Group();
    slot.add(spin);
    table.add(slot);
    slots.push(spin);
  }

  // Studio: one soft ring overhead (it shows up as a clean highlight in the paint)
  // and a wide glow on the back wall in the site's violet to amber colours
  const softBase = new Color("#e6e9ff").multiplyScalar(1.1);
  const soft = new MeshBasicMaterial({ color: softBase.clone(), toneMapped: false });
  const ringLight = new Mesh(new TorusGeometry(5.6, .06, 8, 96), soft);
  ringLight.rotation.x = Math.PI / 2;
  ringLight.position.set(0, 9.5, SLOT_R);
  scene.add(ringLight);

  const c = document.createElement("canvas");
  c.width = 1024; c.height = 256;
  const g = c.getContext("2d")!;
  const lin = g.createLinearGradient(0, 0, 1024, 0);
  lin.addColorStop(0, "#5b3fd9"); lin.addColorStop(.5, "#c2408f"); lin.addColorStop(1, "#f4b942");
  g.fillStyle = lin; g.fillRect(0, 0, 1024, 256);
  const fade = g.createRadialGradient(512, 256, 0, 512, 256, 520);
  fade.addColorStop(0, "rgba(7,6,15,0)"); fade.addColorStop(.55, "rgba(7,6,15,.72)"); fade.addColorStop(1, "rgba(7,6,15,1)");
  g.globalCompositeOperation = "source-over"; g.fillStyle = fade; g.fillRect(0, 0, 1024, 256);
  const tex = new CanvasTexture(c); tex.colorSpace = SRGBColorSpace;
  const wallMat = new MeshBasicMaterial({ map: tex, fog: false, toneMapped: false, transparent: true, opacity: .34 });
  const wall = new Mesh(new PlaneGeometry(90, 22), wallMat);
  wall.position.set(0, 9, -24);
  scene.add(wall);

  const hemi = new HemisphereLight("#8f8cff", "#120f1c", .35);
  scene.add(hemi);
  const key = new SpotLight("#fff2dc", 230, 40, .46, .8, 1.6);
  key.position.set(2.5, 10.5, SLOT_R + 5);
  key.target.position.set(0, .4, SLOT_R);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -.0005;
  scene.add(key, key.target);
  const rimL = new PointLight("#7d6bff", 130, 30, 1.6); rimL.position.set(-9, 4, SLOT_R - 5); scene.add(rimL);
  const rimR = new PointLight("#ff9d4a", 110, 30, 1.6); rimR.position.set(9, 3.5, SLOT_R - 4); scene.add(rimR);

  let active = 0, angle = 0, target = 0, vel = 0;
  let yaw = -.62, userYaw = 0, zoom = 1, zoomTarget = 1;
  const look = new Vector3();

  const setActive = (i: number, z = 1) => {
    active = i;
    zoomTarget = z;
    const want = -angles[i];
    // shortest way round
    const turns = Math.round((angle - want) / (Math.PI * 2));
    target = want + turns * Math.PI * 2;
  };
  const nudge = (dx: number) => { userYaw += dx; };

  // The reveal: lights come on one after another while the camera rolls in
  let intro = opts.reduceMotion ? 1 : 0, revealing = opts.reduceMotion;
  const reveal = () => { revealing = true; };
  const ramp = (t: number, a: number, b: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
  const applyIntro = () => {
    const flick = intro < .1 ? 0 : intro < .26 ? (Math.sin(intro * 190) > .1 ? .9 : .08) : 1;
    soft.color.copy(softBase).multiplyScalar(flick);
    key.intensity = 230 * ramp(intro, .24, .62);
    rimL.intensity = 130 * ramp(intro, .42, .8);
    rimR.intensity = 110 * ramp(intro, .5, .88);
    wallMat.opacity = .34 * ramp(intro, .45, 1);
    hemi.intensity = .35 * (.12 + .88 * ramp(intro, .15, .7));
    amber.color.set("#ffb45a").multiplyScalar(1.25 * ramp(intro, .3, .7));
  };
  applyIntro();

  const update = (dt: number, aspect: number) => {
    if (revealing && intro < 1) { intro = Math.min(1, intro + dt / 2.8); applyIntro(); }
    const settle = 1 - ramp(intro, 0, 1);
    // springy turntable
    vel += ((target - angle) * 26 - vel * 7.5) * dt;
    angle += vel * dt;
    table.rotation.y = angle;
    yaw += dt * .22;
    zoom += (zoomTarget - zoom) * Math.min(1, dt * 4);
    slots.forEach((s, i) => { s.rotation.y = (i === active ? yaw + userYaw : -.62) - angle; });
    const portrait = aspect < 1;
    const dist = ((portrait ? 13.5 : 8.6) * zoom + 1.2) * (1 + settle * .42);
    camera.fov = portrait ? 46 : 34;
    camera.aspect = aspect;
    camera.position.set(settle * -2.2, (portrait ? 2.6 : 1.9) * (.55 + .45 * zoom) - settle * .7, SLOT_R + dist);
    look.set(0, .25 + .6 * zoom + (portrait ? .9 * zoom : 0), SLOT_R - .4);
    camera.lookAt(look);
    camera.updateProjectionMatrix();
  };

  // Which vehicle is under this screen point (-1 for none). x and y run from -1 to 1.
  const ray = new Raycaster(), point = new Vector2();
  const pick = (x: number, y: number) => {
    ray.setFromCamera(point.set(x, y), camera);
    let best = -1, bestDist = Infinity;
    slots.forEach((slot, i) => {
      const hit = ray.intersectObject(slot, true).find((h) => !h.object.userData.fx);
      if (hit && hit.distance < bestDist) { best = i; bestDist = hit.distance; }
    });
    return best;
  };

  return { scene, camera, slots, setActive, update, nudge, pick, reveal };
}
