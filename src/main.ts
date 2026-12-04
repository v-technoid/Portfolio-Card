import "./style.css";
import {
  WebGLRenderer, Scene, PerspectiveCamera, Vector3, Vector2, FogExp2, Color, HemisphereLight, DirectionalLight,
  PointLight, PMREMGenerator, ACESFilmicToneMapping, SRGBColorSpace, Mesh, PlaneGeometry, BoxGeometry, MeshBasicMaterial,
  MeshStandardMaterial, PCFSoftShadowMap, Group, Object3D, ConeGeometry, CylinderGeometry,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { buildCar, randomTrafficCar, nightGlows, steeringWheel, addGroundFx } from "./scene/loft";
import { buildBike } from "./scene/bike";
import { loadHeroModel } from "./scene/heroModel";
import { buildShowroom } from "./scene/showroom";
import { glowTexture, makeDashboard, makeCluster } from "./scene/textures";
import { Sound, SoundProfile } from "./audio";
import { buildCity, STOPS, SECTION_COLOR, RING, Circle } from "./game/city";
import { Driver, TUNES } from "./game/drive";
import { Input, Action } from "./game/input";
import { Minimap } from "./game/minimap";

const root = document.documentElement;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
// Add ?hq or ?lite to the address to force the full or the light version
const quality = new URLSearchParams(location.search);
// The garage has a "Lite mode" switch too; its choice is remembered and wins over the guess
const litePref = (() => { try { return localStorage.getItem("drive-lite"); } catch { return null; } })();
const lowPower = quality.has("lite") || (!quality.has("hq") && (litePref === "1" || (litePref !== "0" && (innerWidth < 760 || (navigator.hardwareConcurrency ?? 8) <= 4))));
const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
if (matchMedia("(pointer: coarse)").matches || "ontouchstart" in window) root.classList.add("touch");
addEventListener("touchstart", () => root.classList.add("touch"), { once: true, passive: true });
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } },
};
const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/* ================= Loader: greetings while the city is built ================= */

const greetings = ["வணக்கம்", "नमस्ते", "ഹലോ", "హలో", "ನಮಸ್ಕಾರ", "Bonjour", "こんにちは", "Hola", "Hello"];
const loaderText = $(".loader__text");
const pctEl = $("#pct");
let progressTarget = 0, progressShown = 0;
const greetingsDone = new Promise<void>((resolve) => {
  let i = 0;
  const step = () => {
    i++;
    if (i < greetings.length) { loaderText.textContent = greetings[i]; setTimeout(step, i === greetings.length - 1 ? 450 : 170); }
    else resolve();
  };
  setTimeout(step, 700);
});
(function tickPct() {
  progressShown += (progressTarget - progressShown) * 0.12;
  pctEl.textContent = String(Math.round(progressShown));
  if (root.classList.contains("loading")) requestAnimationFrame(tickPct);
})();
function finishLoading() {
  $(".loader").classList.add("is-leaving");
  setTimeout(() => root.classList.remove("loading"), 1000);
}

/* ================= Numbers count up the first time a card is shown ================= */

const countUp = (card: HTMLElement) => {
  if (card.dataset.counted || reduceMotion) return;
  card.dataset.counted = "1";
  const fmt = new Intl.NumberFormat("en-IN");
  card.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => {
    const end = Number(el.dataset.count);
    if (!end) return;
    const t0 = performance.now(), dur = 900 + Math.min(700, end / 400);
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur);
      const v = Math.round(end * (1 - Math.pow(1 - k, 3)));
      el.textContent = end >= 10000 ? fmt.format(v) : String(v);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
};

/* ================= Quick view: the whole story on one page ================= */

const quick = $("#quick");
let quickOpen = false;
let onQuickChange: (open: boolean) => void = () => {};
let lastFocus: HTMLElement | null = null;
const openQuick = () => {
  if (quickOpen) return;
  quickOpen = true;
  lastFocus = document.activeElement as HTMLElement | null;
  onQuickChange(true);
  quick.hidden = false;
  quick.scrollTop = 0;
  requestAnimationFrame(() => quick.classList.add("is-open"));
  quick.querySelectorAll<HTMLElement>(".card").forEach(countUp);
  $("#quick-close").focus({ preventScroll: true });
};
const closeQuick = () => {
  if (!quickOpen) return;
  quickOpen = false;
  quick.classList.remove("is-open");
  setTimeout(() => { if (!quickOpen) quick.hidden = true; }, 350);
  onQuickChange(false);
  lastFocus?.focus({ preventScroll: true });
};
document.querySelectorAll<HTMLElement>("[data-quick]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); openQuick(); }));
$("#quick-close").addEventListener("click", closeQuick);
addEventListener("keydown", (e) => { if (e.key === "Escape" && quickOpen) closeQuick(); });

/* ================= Vehicles ================= */

type Vehicle = {
  id: SoundProfile; name: string; line: string; spec: string[];
  group: Object3D;
  spin: (d: number) => void;
  steer: (a: number) => void;
  setPaint: (hex: string) => void;
  setReverse: (on: boolean, blink: boolean) => void;
  eye: Vector3; povFov: number;
  pov: (on: boolean) => void;
  garage: (on: boolean) => void;
  size: number; zoom: number;
};

/* ================= Boot ================= */

async function boot() {
  const canvas = $<HTMLCanvasElement>("#scene");
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: !lowPower, powerPreference: "high-performance" });
  } catch {
    // No 3D available: show the one page version
    root.classList.add("no-webgl");
    root.dataset.view = "quick";
    await greetingsDone;
    finishLoading();
    openQuick();
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lowPower ? 1.25 : 1.75));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  await Promise.all([
    document.fonts.load('800 40px "Unbounded"'),
    document.fonts.load('400 20px "Atkinson Hyperlegible"'),
    document.fonts.load('700 20px "Atkinson Hyperlegible"'),
  ]).catch(() => {});
  progressTarget = 10; await nextFrame();

  /* ---------- The city ---------- */
  const scene = new Scene();
  const NIGHT = { bg: new Color("#0c0a1c"), fog: new Color("#171332"), hemiSky: new Color("#4b4a9a"), hemiGround: new Color("#0a0812"), sun: new Color("#9fb2ff") };
  const DAY = { bg: new Color("#a9cdee"), fog: new Color("#bcd5ea"), hemiSky: new Color("#dcebff"), hemiGround: new Color("#77705c"), sun: new Color("#fff0d6") };
  scene.background = NIGHT.bg.clone();
  const fog = new FogExp2(NIGHT.fog.clone(), .0062);
  scene.fog = fog;
  const env = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
  scene.environment = env;
  scene.environmentIntensity = .28;

  const camera = new PerspectiveCamera(55, innerWidth / innerHeight, .05, 1400);
  const hemi = new HemisphereLight(NIGHT.hemiSky.clone(), NIGHT.hemiGround.clone(), .55);
  scene.add(hemi);
  const sun = new DirectionalLight(NIGHT.sun.clone(), .7);
  sun.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 400 });
  sun.shadow.bias = -.0004;
  sun.shadow.normalBias = .03;
  scene.add(sun, sun.target);
  const fill = new PointLight("#ffb46a", 30, 26, 1.6);   // warm light that travels with you at night
  scene.add(fill);

  const glow = glowTexture();
  const city = buildCity(glow, lowPower);
  scene.add(city.group);
  progressTarget = 36; await nextFrame();

  /* ---------- Three vehicles ---------- */
  let paint = store.get("drive-paint") ?? "#e9a23b";
  const dashboard = makeDashboard();
  const cluster = makeCluster();
  const vehicles: Vehicle[] = [];
  {
    const bike = buildBike(paint, glow, cluster.texture);
    vehicles.push({
      id: "bike", name: "Street bike", line: "Light and quick. Leans into every corner.", spec: ["2 wheels", "Petrol", "Nimble"],
      group: bike.group,
      spin: (d) => bike.wheels.forEach((w) => (w.rotation.z -= d / bike.r)),
      steer: () => {},
      setPaint: bike.setPaint,
      setReverse: (on, blink) => bike.indicators.color.set(on && blink ? "#ffb020" : "#3a2a10").multiplyScalar(on && blink ? 4 : 1),
      eye: new Vector3(-.3, 1.48, 0), povFov: 70,
      pov: (on) => (bike.rider.visible = !on),
      garage: (on) => (bike.rider.visible = !on),
      size: .7, zoom: .58,
    });
  }
  {
    const car = buildCar("city", paint, glow);
    const dark = new MeshStandardMaterial({ color: "#14121c", roughness: .8 });
    const dash = new Mesh(new BoxGeometry(.6, .12, 1.56), dark); dash.position.set(.98, .96, 0);
    const screen = new Mesh(new PlaneGeometry(.64, .2), new MeshBasicMaterial({ map: cluster.texture, toneMapped: false }));
    screen.position.set(.7, 1.09, .2); screen.rotation.set(0, -Math.PI / 2, 0); screen.rotateX(-.12);
    const wheel = steeringWheel(); wheel.position.set(.5, .99, .36); wheel.rotation.order = "YXZ"; wheel.rotation.y = Math.PI / 2; wheel.rotation.x = -.4;
    car.interior.add(dash, screen, wheel);
    vehicles.push({
      id: "car", name: "City car", line: "Quiet and electric. Easy to park.", spec: ["4 wheels", "Electric", "Easy"],
      group: car.group,
      spin: (d) => car.wheels.forEach((w) => (w.rotation.z -= d / car.r)),
      steer: (a) => { car.wheels[2].rotation.y = a; car.wheels[3].rotation.y = a; wheel.rotation.z = -a * 3; },
      setPaint: car.setPaint,
      setReverse: (on) => car.setReverse(on),
      eye: new Vector3(.02, 1.23, .36), povFov: 66,
      pov: (on) => { car.interior.visible = on; car.glassMesh.visible = !on; car.roofMesh.visible = !on; },
      garage: () => {},
      size: 1, zoom: .95,
    });
  }
  progressTarget = 44; await nextFrame();
  try {
    const model = await loadHeroModel(new URL("models/hero-car.glb", document.baseURI).href, dashboard.texture, (p) => (progressTarget = 44 + p * 38));
    addGroundFx(model.pivot, glow, model.length, 1.95, model.length / 2, -model.length / 2).shadow.visible = true;
    vehicles.push({
      id: "gt", name: "Concept GT", line: "Low, wide and fast. For dramatic entrances.", spec: ["4 wheels", "Petrol", "Fast"],
      group: model.pivot,
      spin: (d) => model.wheels.forEach((w) => (w.rotation.x += d / model.wheelR)),
      steer: () => {},
      setPaint: model.setPaint,
      setReverse: (on) => model.setReverse(on),
      eye: model.eye, povFov: 64,
      pov: (on) => model.windshield.forEach((w) => (w.visible = !on)),
      garage: () => {},
      size: 1.1, zoom: 1,
    });
  } catch (err) {
    console.warn("Sports car model failed to load", err);
    document.querySelector('[data-ride="2"]')?.remove();
  }
  vehicles.forEach((v) => v.setPaint(paint));
  progressTarget = 84; await nextFrame();

  let active = clamp(Number(store.get("drive-ride") ?? vehicles.length - 1) || 0, 0, vehicles.length - 1);
  const heroPivot = new Group();   // position and heading
  const body = new Group();        // lean and pitch
  heroPivot.add(body);
  scene.add(heroPivot);

  // Guide arrow that floats above you and points to the next stop
  const arrowMat = new MeshBasicMaterial({ color: new Color("#f4b942").multiplyScalar(1.8), toneMapped: false, transparent: true, opacity: .95, depthTest: false });
  const arrow = new Group();
  const tip = new Mesh(new ConeGeometry(.55, 1.1, 3), arrowMat); tip.rotation.z = -Math.PI / 2; tip.position.x = .9; tip.scale.set(.3, 1, 1);
  const shaft = new Mesh(new CylinderGeometry(.16, .16, 1.2, 6), arrowMat); shaft.rotation.z = Math.PI / 2;
  arrow.add(tip, shaft);
  arrow.renderOrder = 20; tip.renderOrder = 20; shaft.renderOrder = 20;
  scene.add(arrow);

  /* ---------- Garage ---------- */
  const showroom = buildShowroom(env, vehicles.length, { mirror: !lowPower, reduceMotion });
  const setFx = (v: Vehicle, on: boolean) => v.group.traverse((o) => { if (o.userData.fx) o.visible = on; });
  vehicles.forEach((v, i) => { showroom.slots[i].add(v.group); v.garage(true); setFx(v, false); });

  /* ---------- Traffic on the ring road ---------- */
  type Mover = { group: Object3D; spin: (d: number) => void; a: number; dir: 1 | -1; lane: number; cruise: number; speed: number; passed: boolean; hit: Circle };
  const movers: Mover[] = [];
  const TRAFFIC_BIKE = ["#c8324a", "#1f3f8a", "#e8e8ee", "#17171d"];
  const count = lowPower ? 7 : 12;
  for (let i = 0; i < count; i++) {
    const dir: 1 | -1 = i % 2 ? 1 : -1;
    let group: Object3D, spin: (d: number) => void;
    if (i % 5 === 3) { const b = buildBike(TRAFFIC_BIKE[i % 4], glow); group = b.group; spin = (d) => b.wheels.forEach((w) => (w.rotation.z -= d / b.r)); }
    else { const c = randomTrafficCar(glow); group = c.group; spin = (d) => c.wheels.forEach((w) => (w.rotation.z -= d / c.r)); }
    // drive on the left, like in India: going anticlockwise (dir 1) seen from above means the outer lane
    const lane = dir === 1 ? RING.r + 3.3 : RING.r - 3.3;
    const cruise = 9 + Math.random() * 5;
    const m: Mover = { group, spin, a: (i / count) * Math.PI * 2 + Math.random() * .2, dir, lane, cruise, speed: cruise, passed: false, hit: { x: 0, z: 0, r: 1.3 } };
    scene.add(group);
    movers.push(m);
  }
  progressTarget = 92; await nextFrame();

  /* ---------- Post processing ---------- */
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(showroom.scene, showroom.camera);
  composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(new Vector2(innerWidth / 2, innerHeight / 2), .75, .5, .96);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: .5 }, uGrain: { value: .04 }, uFringe: { value: .006 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float uTime, uVig, uGrain, uFringe; varying vec2 vUv;
      void main() {
        vec2 d = vUv - .5;
        float r2 = dot(d, d);
        vec2 off = d * r2 * uFringe;
        vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
        c *= 1. - uVig * smoothstep(.1, .62, r2);
        float n = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 311., vec2(12.9898, 78.233))) * 43758.5453) - .5;
        c += n * uGrain * (1. - .5 * dot(c, vec3(.33)));
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  composer.addPass(grade);
  composer.setPixelRatio(renderer.getPixelRatio());

  /* ---------- Day and night ---------- */
  const ttLight = $<HTMLButtonElement>("#tt-light");
  let dayTarget = store.get("drive-mode") === "day" ? 1 : 0;
  let day = dayTarget;
  const applyDay = (t: number) => {
    city.setDay(t);
    (scene.background as Color).copy(NIGHT.bg).lerp(DAY.bg, t);
    fog.color.copy(NIGHT.fog).lerp(DAY.fog, t);
    fog.density = .0062 * (1 - t) + .0028 * t;
    hemi.color.copy(NIGHT.hemiSky).lerp(DAY.hemiSky, t);
    hemi.groundColor.copy(NIGHT.hemiGround).lerp(DAY.hemiGround, t);
    hemi.intensity = .55 + t * 1.1;
    sun.color.copy(NIGHT.sun).lerp(DAY.sun, t);
    sun.intensity = .7 + t * 2.6;
    sun.castShadow = t > .5;
    scene.environmentIntensity = .28 + t * .7;
    fill.intensity = 30 * (1 - t);
    nightGlows.forEach((m) => (m.opacity = (m.userData.base ?? .2) * (1 - t)));
  };
  applyDay(day);
  const syncLight = () => { ttLight.setAttribute("aria-pressed", String(dayTarget === 0)); root.dataset.mode = dayTarget ? "day" : "night"; };
  syncLight();

  /* ---------- Sound ---------- */
  const sound = new Sound();
  const ttSound = $<HTMLButtonElement>("#tt-sound");
  const syncSound = () => ttSound.setAttribute("aria-pressed", String(sound.on));

  /* ---------- Garage controls ---------- */
  let mode: "garage" | "drive" = "garage";
  const hudEl = $("#hud"), garageEl = $("#garage");
  const rideButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-ride]")];
  const rideName = $("#ride-name"), rideLine = $("#ride-line"), rideSpec = $("#ride-spec");
  const showRide = (i: number, quiet = false) => {
    active = (i + vehicles.length) % vehicles.length;
    const v = vehicles[active];
    showroom.setActive(active, v.zoom);
    rideButtons.forEach((b, j) => b.setAttribute("aria-checked", String(j === active)));
    rideName.setAttribute("aria-label", v.name);
    rideName.replaceChildren(...[...v.name].map((ch, j) => {
      const s = document.createElement("span"); s.className = "gl"; s.setAttribute("aria-hidden", "true");
      s.textContent = ch; s.style.animationDelay = `${j * .03}s`;
      return s;
    }));
    rideLine.textContent = v.line;
    rideLine.style.animation = "none"; void rideLine.offsetWidth; rideLine.style.animation = "";
    rideSpec.replaceChildren(...v.spec.map((t) => { const li = document.createElement("li"); li.textContent = t; return li; }));
    store.set("drive-ride", String(active));
    sound.setProfile(v.id);
    if (!quiet) sound.tick("turn");
  };
  showRide(active, true);
  rideButtons.forEach((b) => b.addEventListener("click", () => showRide(Number(b.dataset.ride))));
  $("#ride-prev").addEventListener("click", () => showRide(active - 1));
  $("#ride-next").addEventListener("click", () => showRide(active + 1));

  const paintButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-paint]")];
  const setPaint = (hex: string, quiet = false) => {
    paint = hex;
    vehicles.forEach((v) => v.setPaint(hex));
    paintButtons.forEach((b) => b.setAttribute("aria-checked", String(b.dataset.paint === hex)));
    store.set("drive-paint", hex);
    if (!quiet) sound.tick("tap");
  };
  setPaint(paint, true);
  paintButtons.forEach((b) => b.addEventListener("click", () => setPaint(b.dataset.paint!)));

  let dragX: number | null = null, downX = 0, downY = 0, dragged = 0;
  canvas.addEventListener("pointerdown", (e) => {
    if (mode !== "garage") return;
    dragX = downX = e.clientX; downY = e.clientY; dragged = 0;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (dragX === null) {
      if (mode === "garage" && finePointer) canvas.style.cursor = showroom.pick(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1) >= 0 ? "pointer" : "";
      return;
    }
    dragged = Math.max(dragged, Math.hypot(e.clientX - downX, e.clientY - downY));
    if (dragged > 6) showroom.nudge((e.clientX - dragX) * .008);
    dragX = e.clientX;
  });
  canvas.addEventListener("pointerup", (e) => {
    if (dragX === null) return;
    dragX = null;
    if (mode !== "garage" || dragged > 6) return;
    const hit = showroom.pick(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    if (hit >= 0 && hit !== active) showRide(hit);
  });
  canvas.addEventListener("pointercancel", () => (dragX = null));
  addEventListener("keydown", (e) => {
    if (mode !== "garage" || quickOpen) return;
    if (e.key === "ArrowLeft") showRide(active - 1);
    if (e.key === "ArrowRight") showRide(active + 1);
  });

  const liteBtn = $<HTMLButtonElement>("#lite");
  liteBtn.setAttribute("aria-pressed", String(lowPower));
  liteBtn.addEventListener("click", () => {
    store.set("drive-lite", lowPower ? "0" : "1");
    const url = new URL(location.href); url.searchParams.delete("lite"); url.searchParams.delete("hq");
    location.replace(url.toString());
  });

  /* ---------- Driving state ---------- */
  const driver = new Driver();
  const SPAWN = { x: 0, z: 24, h: -Math.PI / 2 };   // just south of the roundabout, facing south toward About
  driver.place(SPAWN.x, SPAWN.z, SPAWN.h);

  const help = $("#help");
  const showHelp = (on: boolean) => {
    help.hidden = !on;
    input.enabled = !on && !quickOpen && mode === "drive";
    if (on) $("#help-go").focus({ preventScroll: true });
  };

  const visited = new Set<string>(JSON.parse(store.get("roam-visited") ?? "[]"));
  const found = new Set<string>(JSON.parse(store.get("roam-tokens") ?? "[]"));
  visited.forEach((id) => city.markVisited(id));
  city.tokens.forEach((t) => { if (found.has(t.label)) city.collect(t); });
  const stopsDone = $("#stops-done"), tokensDone = $("#tokens-done");
  const syncProgress = () => { stopsDone.textContent = String(visited.size); tokensDone.textContent = String(found.size); };
  syncProgress();

  // Camera modes: behind, high and wide, or the driver's seat
  const CAMS = ["chase", "far", "seat"] as const;
  let camMode: typeof CAMS[number] = "chase";
  const camPos = new Vector3(), camLook = new Vector3();
  let shake = 0;

  const toast = $("#toast");
  let toastTimer = 0;
  const say = (msg: string) => {
    toast.textContent = msg;
    toast.classList.remove("is-on"); void toast.offsetWidth; toast.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-on"), 2600);
  };

  const onAction = (a: Action) => {
    if (a === "horn") sound.horn(vehicles[active].id);
    if (a === "camera") {
      camMode = CAMS[(CAMS.indexOf(camMode) + 1) % CAMS.length];
      say(camMode === "chase" ? "Camera: behind" : camMode === "far" ? "Camera: high and wide" : "Camera: driver's seat");
      sound.tick("tap");
    }
    if (a === "map") toggleMap();
    if (a === "reset") { driver.place(SPAWN.x, SPAWN.z, SPAWN.h); snapCamera(); say("Back at the start"); }
    if (a === "help") showHelp(help.hidden);
  };
  const input = new Input($("#stick"), $("#knob"), onAction);
  $("#help-go").addEventListener("click", () => showHelp(false));
  $("#tt-help").addEventListener("click", () => showHelp(true));
  $("#tt-cam").addEventListener("click", () => onAction("camera"));
  $("#horn").addEventListener("click", () => onAction("horn"));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !help.hidden) showHelp(false); });

  onQuickChange = (open) => {
    if (open) closePanel(true);
    input.enabled = !open && mode === "drive" && help.hidden;
    if (open) input.clear();
  };

  /* ---------- Map ---------- */
  const mapEl = $("#map");
  const minimap = new Minimap($<HTMLCanvasElement>("#map-canvas"), city.tokens);
  const toggleMap = () => { minimap.big = !minimap.big; mapEl.classList.toggle("is-big", minimap.big); sound.tick("tap"); };
  $("#map-size").addEventListener("click", toggleMap);
  let target: string | null = null;
  let manualTarget = false;
  $<HTMLCanvasElement>("#map-canvas").addEventListener("click", (e) => {
    const id = minimap.pick(e.clientX, e.clientY);
    if (id) {
      target = id; manualTarget = true;
      const s = STOPS.find((p) => p.id === id)!;
      say(`Destination: ${s.title}`);
      sound.tick("turn");
      if (minimap.big) toggleMap();
    } else if (!minimap.big) toggleMap();
  });
  const nextText = $("#next-text"), nextDot = $("#next-dot"), nextEl = $("#next");
  const pickTarget = () => {
    if (manualTarget && target && !visited.has(target)) return;
    manualTarget = false;
    // the closest stop you haven't seen yet
    let best: string | null = null, bestD = Infinity;
    for (const s of STOPS) {
      if (visited.has(s.id)) continue;
      const d = Math.hypot(s.x - driver.x, s.z - driver.z);
      if (d < bestD) { bestD = d; best = s.id; }
    }
    target = best;
  };
  pickTarget();

  /* ---------- Content panel: opens when you drive into a ring ---------- */
  const panel = $("#panel"), panelBody = $("#panel-body");
  let panelStop: string | null = null, dismissed: string | null = null;
  let held: { el: HTMLElement; home: Comment } | null = null;
  const returnCard = () => {
    if (!held) return;
    held.home.replaceWith(held.el);
    held = null;
  };
  const openPanel = (id: string) => {
    if (panelStop === id) return;
    returnCard();
    const el = quick.querySelector<HTMLElement>(`[data-stop="${id}"]`);
    if (!el) return;
    const home = document.createComment("card");
    el.replaceWith(home);
    held = { el, home };
    panelBody.replaceChildren(el);
    panelStop = id;
    panel.hidden = false;
    panel.dataset.section = STOPS.find((s) => s.id === id)!.section;
    panel.style.setProperty("--accent", SECTION_COLOR[STOPS.find((s) => s.id === id)!.section]);
    panel.classList.remove("is-in"); void panel.offsetWidth; panel.classList.add("is-in");
    panelBody.scrollTop = 0;
    countUp(el);
  };
  const closePanel = (instant = false) => {
    if (!panelStop) return;
    panelStop = null;
    panel.classList.remove("is-in");
    const done = () => { if (!panelStop) { panel.hidden = true; returnCard(); } };
    if (instant) done(); else setTimeout(done, 300);
  };
  $("#panel-close").addEventListener("click", () => { dismissed = panelStop; closePanel(); sound.tick("tap"); });

  /* ---------- Start the drive ---------- */
  const mountHero = () => {
    const v = vehicles[active];
    vehicles.forEach((o, i) => { if (i !== active) { showroom.slots[i].add(o.group); o.garage(true); setFx(o, false); } });
    v.group.rotation.set(0, 0, 0);
    v.group.position.set(0, 0, 0);
    body.add(v.group);
    v.garage(false);
    setFx(v, true);
  };
  const snapCamera = () => {
    const fx = Math.cos(driver.h), fz = -Math.sin(driver.h);
    camPos.set(driver.x - fx * 8, 3.4, driver.z - fz * 8);
    camLook.set(driver.x + fx * 4, 1.2, driver.z + fz * 4);
  };

  const wipe = $(".wipe");
  const startDrive = (withSound: boolean) => {
    if (mode === "drive") return;
    if (withSound) { sound.enable(vehicles[active].id); sound.tick("go"); }
    syncSound();
    wipe.className = "wipe is-in";
    setTimeout(() => {
      mode = "drive";
      mountHero();
      renderPass.scene = scene; renderPass.camera = camera;
      root.dataset.view = "drive";
      hudEl.inert = false; garageEl.inert = true;
      snapCamera();
      wipe.className = "wipe is-out";
      setTimeout(() => (wipe.className = "wipe"), 1000);
      // first visit: show the controls once
      if (!store.get("roam-helped")) { store.set("roam-helped", "1"); showHelp(true); }
      else { input.enabled = !quickOpen; say("Drive into the glowing rings"); }
    }, 600);
  };
  $("#go-sound").addEventListener("click", () => startDrive(true));
  $("#go-mute").addEventListener("click", () => startDrive(false));

  let pop = 0;
  $("#tt-ride").addEventListener("click", (e) => {
    showRide(active + 1, true);
    mountHero();
    pop = 1;
    sound.tick("turn");
    say(vehicles[active].name);
    const b = e.currentTarget as HTMLElement; b.classList.remove("is-pop"); void b.offsetWidth; b.classList.add("is-pop");
  });
  ttLight.addEventListener("click", () => {
    dayTarget = dayTarget ? 0 : 1;
    store.set("drive-mode", dayTarget ? "day" : "night");
    syncLight();
    sound.tick("tap");
  });
  ttSound.addEventListener("click", () => {
    if (sound.on) sound.setOn(false); else sound.enable(vehicles[active].id);
    syncSound();
    sound.tick("tap");
  });

  const onResize = () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
  };
  addEventListener("resize", onResize);

  // First frame, then lift the loader to show the garage
  showroom.update(0, innerWidth / innerHeight);
  renderer.compile(scene, camera);
  renderer.compile(showroom.scene, showroom.camera);
  composer.render();
  progressTarget = 100;
  await greetingsDone;
  await new Promise((r) => setTimeout(r, 250));
  finishLoading();
  setTimeout(() => showroom.reveal(), 350);

  /* ---------- The loop ---------- */
  let last = performance.now(), frame = 0, still = 0, gear = "N";
  const speedEl = $("#speed"), gearEl = $("#gear");
  const clock = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });
  const trafficCircles: Circle[] = movers.map((m) => m.hit);
  const camFwd = new Vector3(), camRight = new Vector3(), tmp = new Vector3();
  let fovNow = 55;

  const tick = (now: number, dt: number, draw: boolean) => {
    frame++;
    grade.uniforms.uTime.value = now / 1000;
    if (mode === "garage") {
      grade.uniforms.uVig.value = .55;
      showroom.update(dt, innerWidth / innerHeight);
      bloom.strength = .32;
      renderer.toneMappingExposure = .95;
      if (draw) composer.render(dt);
      return;
    }
    const v = vehicles[active];
    const tune = TUNES[v.id];

    if (Math.abs(dayTarget - day) > .001) {
      day += (dayTarget - day) * Math.min(dt * 2.2, 1);
      if (Math.abs(dayTarget - day) < .002) day = dayTarget;
      applyDay(day);
    }
    bloom.strength = .7 - day * .55;
    grade.uniforms.uVig.value = .45 - day * .2;
    renderer.toneMappingExposure = 1.1 - day * .15;

    // Traffic first, so you bump into where the cars are now
    for (const m of movers) {
      const x = Math.cos(m.a) * m.lane, z = Math.sin(m.a) * m.lane;
      // tangent in the direction of travel
      const tx = -Math.sin(m.a) * m.dir, tz = Math.cos(m.a) * m.dir;
      const dx = driver.x - x, dz = driver.z - z;
      const ahead = dx * tx + dz * tz, side = Math.abs(dx * tz - dz * tx);
      const blocked = ahead > 0 && ahead < 9 && side < 2.6;
      m.speed += ((blocked ? 0 : m.cruise) - m.speed) * Math.min(1, dt * (blocked ? 5 : 1.2));
      const d = m.speed * dt;
      m.a += (d / m.lane) * m.dir;
      m.group.position.set(Math.cos(m.a) * m.lane, 0, Math.sin(m.a) * m.lane);
      m.group.rotation.y = Math.atan2(-tz, tx);
      m.spin(d);
      m.hit.x = m.group.position.x; m.hit.z = m.group.position.z;
      // a soft whoosh as one goes by close to you
      const dist = Math.hypot(dx, dz);
      if (dist < 7 && !m.passed && Math.abs(driver.v) + m.speed > 10) {
        m.passed = true;
        camera.getWorldDirection(camFwd); camRight.crossVectors(camFwd, camera.up).normalize();
        const pan = tmp.set(-dx, 0, -dz).dot(camRight) / Math.max(dist, 1);
        sound.whoosh(clamp(pan, -1, 1), clamp(1.2 - dist / 8, .3, 1));
      }
      if (dist > 14) m.passed = false;
    }

    // Drive
    const inp = input.read();
    const impact = driver.step(dt, inp, tune, city.boxes, city.circles.concat(trafficCircles));
    if (impact > 2.5) {
      shake = Math.min(1, impact / 14);
      sound.bump(Math.min(1, impact / 16));
      if (navigator.vibrate && input.usingTouch) navigator.vibrate(Math.min(60, impact * 4));
    }
    heroPivot.position.set(driver.x, 0, driver.z);
    heroPivot.rotation.y = driver.h;
    body.rotation.set(driver.roll, 0, driver.pitch);
    v.spin(driver.v * dt);
    v.steer(driver.steer * .45);

    const moving = Math.abs(driver.v) > .4;
    still = moving ? 0 : still + dt;
    const nextGear = moving ? (driver.v < 0 ? "R" : "D") : still > .6 ? "N" : gear;
    if (nextGear !== gear) { gear = nextGear; gearEl.textContent = gear; gearEl.classList.toggle("is-reverse", gear === "R"); }
    v.setReverse(gear === "R", Math.floor(now / 350) % 2 === 0);
    if (pop > 0) { pop = Math.max(0, pop - dt * 2.4); const k = 1 - pop; body.scale.setScalar(1 + Math.sin(k * Math.PI) * .12 * (1 - k) - pop * pop * .5); } else body.scale.setScalar(1);

    // Camera
    const fx = Math.cos(driver.h), fz = -Math.sin(driver.h);
    const sp = Math.abs(driver.v);
    const inSeat = camMode === "seat";
    v.pov(inSeat);
    if (inSeat) {
      tmp.copy(v.eye).applyEuler(body.rotation).applyAxisAngle(new Vector3(0, 1, 0), driver.h);
      camera.position.set(driver.x + tmp.x, tmp.y, driver.z + tmp.z);
      camera.lookAt(driver.x + fx * 30, v.eye.y - .25, driver.z + fz * 30);
      camPos.copy(camera.position); camLook.set(driver.x + fx * 4, 1.2, driver.z + fz * 4);
    } else {
      const far = camMode === "far";
      const back = (far ? 15 : 6.6 + sp * .07) * v.size;
      const up = (far ? 8.5 : 2.5 + sp * .02) * v.size;
      // when reversing, keep the camera in front so you can see where you're going
      const flip = driver.v < -2 ? -.55 : 1;
      // pull the camera in if a building is between it and you
      let k = 1;
      for (; k > .25; k -= .08) {
        const cx = driver.x - fx * back * flip * k, cz = driver.z - fz * back * flip * k;
        if (!city.boxes.some((b) => cx > b.x0 - .6 && cx < b.x1 + .6 && cz > b.z0 - .6 && cz < b.z1 + .6)) break;
      }
      const want = tmp.set(driver.x - fx * back * flip * k, up, driver.z - fz * back * flip * k);
      camPos.lerp(want, Math.min(1, dt * (k < 1 ? 9 : far ? 2.5 : 4.2)));
      const lookAhead = far ? 2 : 3.5 + sp * .12;
      camLook.lerp(new Vector3(driver.x + fx * lookAhead, (far ? .5 : 1.1) * v.size, driver.z + fz * lookAhead), Math.min(1, dt * 7));
      camera.position.copy(camPos);
      if (shake > 0) { camera.position.x += (Math.random() - .5) * shake * .5; camera.position.y += (Math.random() - .5) * shake * .3; }
      camera.lookAt(camLook);
    }
    shake = Math.max(0, shake - dt * 3);
    const portrait = Math.max(1, 1 / camera.aspect) ** .55;
    const fovWant = Math.min((inSeat ? v.povFov : 55 + clamp(sp / tune.max, 0, 1) * 9) * portrait, 95);
    fovNow += (fovWant - fovNow) * Math.min(1, dt * 3);
    camera.fov = fovNow;
    camera.updateProjectionMatrix();

    // Stops: drive into a ring to open its card
    let inside: string | null = null;
    for (const s of STOPS) {
      const d = Math.hypot(driver.x - s.x, driver.z - s.z);
      if (d < s.r) inside = s.id;
    }
    if (inside) {
      if (!visited.has(inside)) {
        visited.add(inside);
        city.markVisited(inside);
        store.set("roam-visited", JSON.stringify([...visited]));
        syncProgress();
        sound.chime();
        if (visited.size === STOPS.length) say("Every stop visited. Thanks for the drive!");
        pickTarget();
      }
      if (inside !== dismissed) openPanel(inside);
    } else {
      // keep the card a moment after you roll out, so it doesn't flicker at the edge
      if (panelStop) {
        const s = STOPS.find((p) => p.id === panelStop)!;
        // stays open a while after you roll out, so you can read it on the move
        if (Math.hypot(driver.x - s.x, driver.z - s.z) > s.r + 16) closePanel();
      }
      if (dismissed) {
        const s = STOPS.find((p) => p.id === dismissed)!;
        if (Math.hypot(driver.x - s.x, driver.z - s.z) > s.r + 2) dismissed = null;
      }
    }

    // Skill tokens
    for (const t of city.tokens) {
      if (t.found || Math.hypot(driver.x - t.x, driver.z - t.z) > 3.4) continue;
      city.collect(t);
      found.add(t.label);
      store.set("roam-tokens", JSON.stringify([...found]));
      syncProgress();
      sound.chime(true);
      say(found.size === city.tokens.length ? `${t.label}. All 10 skills found!` : `Skill found: ${t.label}. ${found.size} of ${city.tokens.length}`);
    }

    // Guide arrow and the "next stop" line
    const tgt = STOPS.find((s) => s.id === target);
    arrow.visible = !!tgt && !inSeat && !inside;
    if (tgt) {
      const dist = Math.hypot(tgt.x - driver.x, tgt.z - driver.z);
      // a flat chevron on the road just ahead, turning to point at the stop
      const ang = Math.atan2(-(tgt.z - driver.z), tgt.x - driver.x);
      const ahead = (camMode === "far" ? 6 : 4.6) * v.size + Math.sin(now / 260) * .25;
      arrow.position.set(driver.x + Math.cos(ang) * ahead, .45, driver.z - Math.sin(ang) * ahead);
      arrow.rotation.y = ang;
      if (frame % 6 === 0) {
        nextText.textContent = `Next stop: ${tgt.title}, ${dist < 1000 ? Math.round(dist) + " m" : (dist / 1000).toFixed(1) + " km"}`;
        nextDot.style.background = SECTION_COLOR[tgt.section];
        nextEl.hidden = false;
      }
    } else if (frame % 6 === 0) {
      nextText.textContent = found.size < city.tokens.length ? `All stops visited. ${city.tokens.length - found.size} skills still hidden on the ring road` : "All stops and skills found. Nice driving!";
      nextDot.style.background = SECTION_COLOR.skills;
    }

    // Lights and shadows follow you
    fill.position.set(driver.x + fx * 6, 7, driver.z + fz * 6);
    sun.target.position.set(driver.x, 0, driver.z);
    sun.position.set(driver.x + 120 - 60 * day, 220 - 80 * day, driver.z - 300 + 390 * day);
    city.update(now / 1000, camera.position);

    // Speed, displays, map
    const kmh = sp * 3.6;
    if (frame % 3 === 0) speedEl.textContent = String(Math.round(kmh));
    if (frame % 5 === 0) {
      const line = tgt ? `${tgt.title}, ${Math.round(Math.hypot(tgt.x - driver.x, tgt.z - driver.z))} m` : "You have arrived";
      const time = clock.format(new Date());
      if (v.id === "gt") { if (inSeat) dashboard.draw(kmh, time, line); }
      else cluster.draw(kmh, time, line, gear);
    }
    if (frame % 2 === 0) minimap.draw(driver.x, driver.z, driver.h, target, visited);

    sound.update(Math.min(kmh * 1.15, 199), gear === "R", dt, moving);
    if (draw) composer.render(dt);
  };
  const loop = (now: number) => {
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    requestAnimationFrame(loop);
    tick(now, dt, true);
  };
  requestAnimationFrame(loop);

  // Test hooks: fast forward, and drive with scripted input
  const w = window as unknown as Record<string, unknown>;
  w.__warp = (n = 60) => { for (let i = 0; i < n; i++) tick(performance.now(), 1 / 20, false); };
  w.__place = (x: number, z: number, h: number) => { driver.place(x, z, h); snapCamera(); };
  w.__drive = (throttle: number, steer: number, n = 60) => {
    const real = input.read.bind(input);
    input.read = () => ({ throttle, steer, brake: false });
    for (let i = 0; i < n; i++) tick(performance.now(), 1 / 20, false);
    input.read = real;
  };
  w.__state = () => ({ x: driver.x, z: driver.z, h: driver.h, v: driver.v, panel: panelStop, visited: [...visited], found: [...found], target, mode });
}

/* ================= Contact form (EmailJS REST) ================= */

document.addEventListener("submit", async (e) => {
  const form = e.target as HTMLFormElement;
  if (form.id !== "contact-form") return;
  e.preventDefault();
  const status = form.querySelector<HTMLElement>(".form__status")!;
  const button = form.querySelector<HTMLButtonElement>("button")!;
  const say = (msg: string, kind = "") => { status.textContent = msg; status.className = "form__status" + (kind ? ` is-${kind}` : ""); };
  const d = new FormData(form);
  const name = String(d.get("name") || "").trim(), email = String(d.get("email") || "").trim(), message = String(d.get("message") || "").trim();
  if (!name || !message) return say("Add your name and a message so I know who to reply to.", "error");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return say("That email doesn't look right. Check it and try again.", "error");
  button.disabled = true; say("Sending…");
  try {
    const res = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ service_id: "service_1o7g70h", template_id: "template_d5mpuc2", user_id: "ZiHmw1FLgbQozPnq2", template_params: { from_name: name, from_email: email, to_name: "Vishnuppriyan", message } }),
    });
    if (!res.ok) throw new Error();
    form.reset(); say("Message sent. I'll get back to you soon.", "ok");
  } catch { say("The message didn't go through. Email me directly at pl.vishnuppriyan@gmail.com.", "error"); }
  finally { button.disabled = false; }
});

boot();
