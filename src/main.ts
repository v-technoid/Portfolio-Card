import "./style.css";
import Lenis from "lenis";
import {
  WebGLRenderer, Scene, PerspectiveCamera, Vector3, Vector2, FogExp2, Color, HemisphereLight, DirectionalLight,
  PointLight, PMREMGenerator, ACESFilmicToneMapping, SRGBColorSpace, Mesh, PlaneGeometry, BoxGeometry, MeshBasicMaterial,
  MeshStandardMaterial, AdditiveBlending, PCFSoftShadowMap, Group, Object3D,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { buildWorld, ROAD, SignData, GantryData } from "./scene/world";
import { buildCar, randomTrafficCar, nightGlows, steeringWheel, addGroundFx } from "./scene/loft";
import { buildBike } from "./scene/bike";
import { loadHeroModel } from "./scene/heroModel";
import { buildShowroom } from "./scene/showroom";
import { glowTexture, makeDashboard, makeCluster, hudTexture, projectPoster } from "./scene/textures";
import { Sound, SoundProfile } from "./audio";

const root = document.documentElement;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
// Add ?hq or ?lite to the address to force the full or the light version
const quality = new URLSearchParams(location.search);
// The garage has a "Lite mode" switch too; its choice is remembered and wins over the guess
const litePref = (() => { try { return localStorage.getItem("drive-lite"); } catch { return null; } })();
const lowPower = quality.has("lite") || (!quality.has("hq") && (litePref === "1" || (litePref !== "0" && (innerWidth < 760 || (navigator.hardwareConcurrency ?? 8) <= 4))));
const finePointer = matchMedia("(hover: hover) and (pointer: fine)").matches;
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } },
};
history.scrollRestoration = "manual";

/* ================= Loader: greetings while the scene is built ================= */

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

/* ================= Small page animations ================= */

// Name on the start screen: letters rise out of a mask when the drive begins
{
  const name = $(".start__name");
  const sub = name.querySelector("span")!;
  const text = name.firstChild!.textContent ?? "";
  name.setAttribute("aria-label", `${text} ${sub.textContent}`);
  name.firstChild!.remove();
  const frag = document.createDocumentFragment();
  [...text].forEach((ch, i) => {
    const mask = document.createElement("span"); mask.className = "mask"; mask.setAttribute("aria-hidden", "true");
    const c = document.createElement("span"); c.className = "ch1"; c.textContent = ch; c.style.transitionDelay = `${i * .035}s`;
    mask.append(c); frag.append(mask);
  });
  name.prepend(frag);
}

// Cards wipe in when they enter and play backwards when they leave. Numbers count up the first time.
const countUp = (el: HTMLElement) => {
  const end = Number(el.dataset.count);
  const fmt = new Intl.NumberFormat("en-IN");
  if (reduceMotion || !end) return;
  const t0 = performance.now(), dur = 900 + Math.min(700, end / 400);
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / dur);
    const v = Math.round(end * (1 - Math.pow(1 - k, 3)));
    el.textContent = end >= 10000 ? fmt.format(v) : String(v);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};
const revealer = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const el = e.target as HTMLElement;
    el.classList.toggle("is-in", e.isIntersecting);
    if (e.isIntersecting && !el.dataset.counted) {
      el.dataset.counted = "1";
      el.querySelectorAll<HTMLElement>("[data-count]").forEach(countUp);
    }
  }
}, { threshold: .25 });
document.querySelectorAll("[data-reveal]").forEach((el) => revealer.observe(el));

/* ================= Route: where the vehicle and the camera are for each scroll position ================= */

type V3 = [number, number, number];
type KF = { sel: string; at: number; hero: number; cam?: V3; look?: V3; linear?: boolean; close?: boolean; seat?: boolean; fov?: number; anchor?: number };
const LANE = ROAD.lanes.heroFast;

// cam and look x are relative to the vehicle; y and z are absolute.
const KEYS: KF[] = [
  { sel: "#start", at: 0, hero: -45, cam: [45, 3.2, 21], look: [45, 1.6, -2] },
  { sel: "#about", at: 0, hero: -22, cam: [24, 2.8, 17], look: [22, 1.2, -2.4] },
  { sel: "#about", at: .42, hero: 0, cam: [6.6, 1.7, -1.0], look: [2.4, .9, LANE], close: true },
  { sel: "#about", at: .9, hero: 2, cam: [-5.8, 2.0, -.9], look: [1.5, .9, LANE], close: true },
  { sel: "#work", at: .12, hero: 14, cam: [-4, 4.2, 18], look: [8, 4.2, -6] },
  { sel: "#work", at: 1, hero: 140, cam: [-4, 4.2, 18], look: [8, 4.2, -6], linear: true },
  { sel: "#projects", at: .14, hero: 156, cam: [-9, 1.5, -.8], look: [31, 6, -16.8], fov: 34 },
  { sel: "#projects", at: .96, hero: 160, cam: [-13, 1.5, -.8], look: [27, 6, -16.8], fov: 34, linear: true },
  { sel: "#wins", at: .12, hero: 172, cam: [-10, 3.6, LANE], look: [20, 3.3, LANE], close: true },
  { sel: "#wins", at: 1, hero: 292, cam: [-10, 3.6, LANE], look: [20, 3.3, LANE], close: true, linear: true },
  { sel: "#skills", at: .5, hero: 340, cam: [-7, 6.5, LANE], look: [9, 0, LANE], close: true },
  { sel: "#contact", at: .12, hero: 384, cam: [-6.5, 2.1, LANE], look: [24, 1.2, LANE], close: true },
  { sel: "#contact", at: .45, hero: 410, seat: true },
  { sel: "#contact", at: 1, hero: 480, seat: true, linear: true },
];
const END_X = KEYS[KEYS.length - 1].hero;
const CAROUSEL = { x: 147 + 44, z: -20.3, camX: 147, camZ: -.8 };

const absTop = (el: HTMLElement) => el.getBoundingClientRect().top + scrollY;
const centerY = (el: HTMLElement) => absTop(el) + el.offsetHeight / 2 - innerHeight / 2;

function measure() {
  const max = document.documentElement.scrollHeight - innerHeight;
  for (const k of KEYS) {
    const el = $(k.sel);
    k.anchor = clamp(absTop(el) + el.offsetHeight * k.at - innerHeight * .5, 0, max);
  }
  KEYS[0].anchor = 0;
  KEYS[KEYS.length - 1].anchor = max;
}

type Vehicle = {
  id: SoundProfile; name: string; line: string; spec: string[];
  group: Object3D;
  spin: (d: number) => void;
  setPaint: (hex: string) => void;
  setReverse: (on: boolean, blink: boolean) => void;
  eye: Vector3; look: Vector3; povFov: number; povRange: number;
  pov: (on: boolean) => void;
  garage: (on: boolean) => void;
  camScale: number; zoom: number;
};

const camOf = (k: KF, v: Vehicle | null): [V3, V3, number] => {
  if (k.seat && v) return [[v.eye.x, v.eye.y, LANE + v.eye.z], [v.look.x, v.look.y, LANE + v.look.z], v.povFov];
  const cam = k.cam ?? [0, 2, LANE], look = k.look ?? [20, 1, LANE];
  if (k.close && v && v.camScale !== 1) {
    const s = v.camScale;
    return [[cam[0] * s, cam[1] * lerp(1, s, .7), LANE + (cam[2] - LANE) * s], look, k.fov ?? 42];
  }
  return [cam, look, k.fov ?? 42];
};

function sample(y: number, v: Vehicle | null) {
  let i = 0;
  while (i < KEYS.length - 2 && y > KEYS[i + 1].anchor!) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  const span = b.anchor! - a.anchor! || 1;
  let t = clamp((y - a.anchor!) / span, 0, 1);
  if (!b.linear) t = smooth(t);
  const [ca, la, fa] = camOf(a, v), [cb, lb, fb] = camOf(b, v);
  const hero = lerp(a.hero, b.hero, t);
  return {
    hero,
    cam: new Vector3(hero + lerp(ca[0], cb[0], t), lerp(ca[1], cb[1], t), lerp(ca[2], cb[2], t)),
    look: new Vector3(hero + lerp(la[0], lb[0], t), lerp(la[1], lb[1], t), lerp(la[2], lb[2], t)),
    fov: lerp(fa, fb, t),
  };
}

/* ================= Boot ================= */

async function boot() {
  scrollTo(0, 0);
  measure();
  const canvas = $<HTMLCanvasElement>("#scene");
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: !lowPower, powerPreference: "high-performance" });
  } catch {
    // No 3D available: show the page as plain scrolling content
    root.classList.add("no-webgl");
    root.dataset.view = "drive"; root.dataset.go = "1";
    await greetingsDone;
    finishLoading();
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, lowPower ? 1.25 : 1.75));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  // Canvas textures need the fonts before they draw
  await Promise.all([
    document.fonts.load('800 40px "Unbounded"'),
    document.fonts.load('400 20px "Atkinson Hyperlegible"'),
    document.fonts.load('700 20px "Atkinson Hyperlegible"'),
  ]).catch(() => {});
  measure();
  progressTarget = 10; await nextFrame();

  /* ---------- The road scene ---------- */
  const scene = new Scene();
  const NIGHT = { bg: new Color("#0c0a1c"), fog: new Color("#171332"), hemiSky: new Color("#4b4a9a"), hemiGround: new Color("#0a0812"), sun: new Color("#9fb2ff") };
  const DAY = { bg: new Color("#a9cdee"), fog: new Color("#bcd5ea"), hemiSky: new Color("#dcebff"), hemiGround: new Color("#77705c"), sun: new Color("#fff0d6") };
  scene.background = NIGHT.bg.clone();
  const fog = new FogExp2(NIGHT.fog.clone(), lowPower ? .0085 : .0068);
  scene.fog = fog;
  const env = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
  scene.environment = env;
  scene.environmentIntensity = .28;

  const camera = new PerspectiveCamera(42, innerWidth / innerHeight, .03, 1400);
  const hemi = new HemisphereLight(NIGHT.hemiSky.clone(), NIGHT.hemiGround.clone(), .55);
  scene.add(hemi);
  const sun = new DirectionalLight(NIGHT.sun.clone(), .7);
  sun.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 400 });
  sun.shadow.bias = -.0004;
  sun.shadow.normalBias = .03;
  scene.add(sun, sun.target);
  const lamp = new PointLight("#ffae55", 34, 34, 1.6);
  const fill = new PointLight("#7f8dff", 25, 22, 1.8);
  scene.add(lamp, fill);

  // Signs, gantries and road words are placed where the vehicle will be when each card is on screen
  const stopsOf = (kind: string) => [...document.querySelectorAll<HTMLElement>(`.stop[data-stop="${kind}"]`)];
  const heroAt = (el: HTMLElement) => sample(centerY(el), null).hero;
  const signText: [string, string, string][] = [
    ["Visteon", "Software Development Engineer", "Aug 2025 to now"],
    ["Visteon", "Software Development Engineer, Intern", "Jan to Jun 2025"],
    ["VITeach & TechnoVIT", "Head of App Development, Design and Video", "2023 to 2024"],
  ];
  const signs: SignData[] = stopsOf("sign").map((s, i) => ({ x: heroAt(s) + 10, title: signText[i][0], line: signText[i][1], when: signText[i][2] }));
  const gantryText: [string, string, string][] = [
    ["Gear Up Hackathon 2025", "1st place worldwide", "80+ teams across 6 Visteon locations"],
    ["Tata Imagination Challenge 2024", "National semi finalist", "From 314,000+ engineers"],
    ["Springer journal, impact factor 2.8", "Published researcher", "Multi-scale attention with Pyramid Vision Transformer"],
    ["Competitive programming", "LeetCode Guardian 2184", "Codeforces Specialist 1560"],
  ];
  const gantries: GantryData[] = stopsOf("gantry").map((s, i) => ({ x: heroAt(s) + 24, kicker: gantryText[i][0], title: gantryText[i][1], line: gantryText[i][2] }));
  const words = ["JAVA", "PYTHON", "C", "JAVASCRIPT", "SPRING BOOT", "REACT", "NODE.JS", "PYTORCH", "DOCKER", "MICROSERVICES"].map((text, i) => ({ x: 302 + i * 7.6, text }));
  const posters = [
    projectPoster("corpus", "Corpus", "Every rupee you own, added up in your browser.", "corpusnetworth.in"),
    projectPoster("chalkline", "Chalkline", "Draw flowcharts and diagrams in seconds, free.", "chalkline.in"),
    projectPoster("screen", "Screen Studio", "Record, edit and split audio. All offline.", "screen-studio-seven.vercel.app"),
    projectPoster("rx", "Prescription reader", "Reads a doctor's handwriting, then reminds you.", "github.com/v-technoid/MediMate"),
  ];

  const glow = glowTexture();
  const { world, follow, setDay: setWorldDay, carousel } = buildWorld(glow, { signs, gantries, words, carousel: { x: CAROUSEL.x, z: CAROUSEL.z, posters } }, lowPower);
  scene.add(world);
  const carouselFace = Math.atan2(CAROUSEL.camX - CAROUSEL.x, CAROUSEL.camZ - CAROUSEL.z);
  progressTarget = 34; await nextFrame();

  /* ---------- Three vehicles ---------- */
  let paint = store.get("drive-paint") ?? "#e9a23b";
  const dashboard = makeDashboard();
  const cluster = makeCluster();
  const vehicles: Vehicle[] = [];

  // 1. Street bike
  {
    const bike = buildBike(paint, glow, cluster.texture);
    vehicles.push({
      id: "bike", name: "Street bike", line: "Light and quick. Slips through traffic.", spec: ["2 wheels", "Petrol", "Buzzy"],
      group: bike.group,
      spin: (d) => bike.wheels.forEach((w) => (w.rotation.z -= d / bike.r)),
      setPaint: bike.setPaint,
      setReverse: (on, blink) => bike.indicators.color.set(on && blink ? "#ffb020" : "#3a2a10").multiplyScalar(on && blink ? 4 : 1),
      eye: new Vector3(-.3, 1.48, 0), look: new Vector3(40, 1.02, 0), povFov: 62, povRange: 2.4,
      pov: (on) => (bike.rider.visible = !on),
      garage: (on) => (bike.rider.visible = !on),
      camScale: .62, zoom: .58,
    });
  }
  // 2. City car, with a tiny cabin for the driver's view
  {
    const car = buildCar("city", paint, glow);
    const dark = new MeshStandardMaterial({ color: "#14121c", roughness: .8 });
    const dash = new Mesh(new BoxGeometry(.6, .12, 1.56), dark); dash.position.set(.98, .96, 0);
    const screen = new Mesh(new PlaneGeometry(.64, .2), new MeshBasicMaterial({ map: cluster.texture, toneMapped: false }));
    screen.position.set(.7, 1.09, .2); screen.rotation.set(0, -Math.PI / 2, 0); screen.rotateX(-.12);
    const wheel = steeringWheel(); wheel.position.set(.5, .99, .36); wheel.rotation.order = "YXZ"; wheel.rotation.y = Math.PI / 2; wheel.rotation.x = -.4;
    car.interior.add(dash, screen, wheel);
    vehicles.push({
      id: "car", name: "City car", line: "Quiet and electric. The sensible choice.", spec: ["4 wheels", "Electric", "Quiet"],
      group: car.group,
      spin: (d) => car.wheels.forEach((w) => (w.rotation.z -= d / car.r)),
      setPaint: car.setPaint,
      setReverse: (on) => car.setReverse(on),
      eye: new Vector3(.02, 1.23, .36), look: new Vector3(40, .96, .36), povFov: 58, povRange: 1.2,
      pov: (on) => { car.interior.visible = on; car.glassMesh.visible = !on; car.roofMesh.visible = !on; },
      garage: () => {},
      camScale: .95, zoom: .95,
    });
  }
  progressTarget = 42; await nextFrame();
  // 3. Sports car (detailed model)
  try {
    const model = await loadHeroModel(new URL("models/hero-car.glb", document.baseURI).href, dashboard.texture, (p) => (progressTarget = 42 + p * 40));
    addGroundFx(model.pivot, glow, model.length, 1.95, model.length / 2, -model.length / 2).shadow.visible = true;
    vehicles.push({
      id: "gt", name: "Concept GT", line: "Low, wide and loud. For dramatic entrances.", spec: ["4 wheels", "Petrol", "Loud"],
      group: model.pivot,
      spin: (d) => model.wheels.forEach((w) => (w.rotation.x += d / model.wheelR)),
      setPaint: model.setPaint,
      setReverse: (on) => model.setReverse(on),
      eye: model.eye, look: model.lookAhead, povFov: 58, povRange: 1.2,
      pov: (on) => model.windshield.forEach((w) => (w.visible = !on)),
      garage: () => {},
      camScale: 1, zoom: 1,
    });
  } catch (err) {
    console.warn("Sports car model failed to load", err);
    document.querySelector('[data-ride="2"]')?.remove();
  }
  vehicles.forEach((v) => v.setPaint(paint));
  progressTarget = 84; await nextFrame();

  let active = clamp(Number(store.get("drive-ride") ?? vehicles.length - 1) || 0, 0, vehicles.length - 1);
  const heroPivot = new Group();
  heroPivot.position.set(KEYS[0].hero, 0, LANE);
  scene.add(heroPivot);

  // Windscreen head up display with the contact details
  const hudMat = new MeshBasicMaterial({ map: hudTexture(), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false });
  const hud = new Mesh(new PlaneGeometry(1.0, .39), hudMat);
  hud.renderOrder = 10;
  hud.rotation.y = -Math.PI / 2;
  heroPivot.add(hud);

  /* ---------- Garage ---------- */
  const showroom = buildShowroom(env, vehicles.length, { mirror: !lowPower, reduceMotion });
  // Road glows (headlight spill, soft shadow) only make sense on the road
  const setFx = (v: Vehicle, on: boolean) => v.group.traverse((o) => { if (o.userData.fx) o.visible = on; });
  vehicles.forEach((v, i) => { showroom.slots[i].add(v.group); v.garage(true); setFx(v, false); });

  /* ---------- Traffic ---------- */
  type Mover = { group: Object3D; speed: number; spin: (d: number) => void };
  type Lane = { z: number; dir: 1 | -1; speed: number; cars: Mover[] };
  const perLane = lowPower ? 5 : 8;
  const lanes: Lane[] = [
    { z: ROAD.lanes.oncomingFast, dir: -1, speed: 21, cars: [] },
    { z: ROAD.lanes.oncomingSlow, dir: -1, speed: 15, cars: [] },
    { z: ROAD.lanes.heroSlow, dir: 1, speed: 11, cars: [] },
  ];
  const TRAFFIC_BIKE = ["#c8324a", "#1f3f8a", "#e8e8ee", "#17171d"];
  for (const lane of lanes) {
    let x = -90 + Math.random() * 20;
    const count = lane.dir === 1 ? Math.ceil(perLane * .6) : perLane;
    for (let i = 0; i < count; i++) {
      let mover: Mover;
      if (lane !== lanes[0] && i % 4 === 2) {
        const b = buildBike(TRAFFIC_BIKE[(Math.random() * TRAFFIC_BIKE.length) | 0], glow);
        mover = { group: b.group, speed: 0, spin: (d) => b.wheels.forEach((w) => (w.rotation.z -= d / b.r)) };
      } else {
        const c = randomTrafficCar(glow);
        mover = { group: c.group, speed: 0, spin: (d) => c.wheels.forEach((w) => (w.rotation.z -= d / c.r)) };
      }
      mover.speed = lane.speed * (.85 + Math.random() * .3);
      mover.group.position.set(x, 0, lane.z + (Math.random() - .5) * .3);
      if (lane.dir === -1) mover.group.rotation.y = Math.PI;
      scene.add(mover.group);
      lane.cars.push(mover);
      x += 20 + Math.random() * 26;
    }
    progressTarget += 3; await nextFrame();
  }
  progressTarget = 94; await nextFrame();

  /* ---------- Post processing ---------- */
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(showroom.scene, showroom.camera);
  composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(new Vector2(innerWidth / 2, innerHeight / 2), .75, .5, .96);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  // Final look: darker corners, a touch of lens colour fringing and fine film grain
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
    setWorldDay(t);
    (scene.background as Color).copy(NIGHT.bg).lerp(DAY.bg, t);
    fog.color.copy(NIGHT.fog).lerp(DAY.fog, t);
    fog.density = (lowPower ? .0085 : .0068) * (1 - t) + .0024 * t;
    hemi.color.copy(NIGHT.hemiSky).lerp(DAY.hemiSky, t);
    hemi.groundColor.copy(NIGHT.hemiGround).lerp(DAY.hemiGround, t);
    hemi.intensity = .55 + t * 1.1;
    sun.color.copy(NIGHT.sun).lerp(DAY.sun, t);
    sun.intensity = .7 + t * 2.6;
    sun.castShadow = t > .5;
    scene.environmentIntensity = .28 + t * .7;
    lamp.intensity = 34 * (1 - t);
    fill.intensity = 25 * (1 - t) + 4 * t;
    nightGlows.forEach((m) => (m.opacity = (m.userData.base ?? .2) * (1 - t)));
  };
  applyDay(day);
  const syncLight = () => { ttLight.setAttribute("aria-pressed", String(dayTarget === 0)); root.dataset.mode = dayTarget ? "day" : "night"; };
  syncLight();

  /* ---------- Sound ---------- */
  const sound = new Sound();
  const ttSound = $<HTMLButtonElement>("#tt-sound");
  const syncSound = () => ttSound.setAttribute("aria-pressed", String(sound.on));

  /* ---------- Mode: garage or drive ---------- */
  let mode: "garage" | "drive" = "garage";
  const mainEl = $("#drive"), clusterEl = $(".cluster"), navEl = $(".nav"), garageEl = $("#garage");
  const setInert = (drive: boolean) => {
    for (const el of [mainEl, clusterEl, navEl]) el.inert = !drive;
    garageEl.inert = drive;
  };
  setInert(false);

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
      s.textContent = ch === " " ? " " : ch; s.style.animationDelay = `${j * .03}s`;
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

  // Drag the vehicle round in the garage
  // Drag to spin the chosen vehicle. A plain click or tap on any vehicle chooses it.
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
    if (mode !== "garage") return;
    if (e.key === "ArrowLeft") showRide(active - 1);
    if (e.key === "ArrowRight") showRide(active + 1);
  });

  // Smooth scrolling is only created when the drive starts. While it is paused it
  // swallows touch moves, which made taps on the garage buttons fail on phones.
  let lenis: Lenis | null = null;
  const scrollToY = (y: number, duration = 1.6) => (lenis ? lenis.scrollTo(y, { duration }) : scrollTo(0, y));

  const mountHero = () => {
    const v = vehicles[active];
    vehicles.forEach((o, i) => { if (i !== active) { showroom.slots[i].add(o.group); o.garage(true); setFx(o, false); } });
    v.group.rotation.set(0, 0, 0);
    heroPivot.add(v.group);
    v.garage(false);
    setFx(v, true);
    hud.position.copy(v.eye).add(new Vector3(2.2, -.06, 0));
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
      setInert(true);
      scrollTo(0, 0);
      measure();
      if (!reduceMotion && !lenis) lenis = new Lenis({ lerp: .085 });
      wipe.className = "wipe is-out";
      setTimeout(() => (root.dataset.go = "1"), 250);
      setTimeout(() => (wipe.className = "wipe"), 1000);
    }, 600);
  };
  const liteBtn = $<HTMLButtonElement>("#lite");
  liteBtn.setAttribute("aria-pressed", String(lowPower));
  liteBtn.addEventListener("click", () => {
    store.set("drive-lite", lowPower ? "0" : "1");
    const url = new URL(location.href); url.searchParams.delete("lite"); url.searchParams.delete("hq");
    location.replace(url.toString());
  });
  $("#go-sound").addEventListener("click", () => startDrive(true));
  $("#go-mute").addEventListener("click", () => startDrive(false));

  // Telltales: change vehicle, lights (night and day), sound
  let pop = 0;
  $("#tt-ride").addEventListener("click", (e) => {
    showRide(active + 1, true);
    mountHero();
    pop = 1;
    sound.tick("turn");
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
  document.querySelectorAll<HTMLElement>(".btn, .arrow, .rides button, .pnav button, .nav__cta").forEach((el) => el.addEventListener("pointerenter", () => finePointer && sound.tick("tap")));

  document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((a) =>
    a.addEventListener("click", (e) => {
      const target = document.querySelector<HTMLElement>(a.getAttribute("href")!);
      if (!target) return;
      e.preventDefault();
      scrollToY(a.getAttribute("href") === "#contact" ? document.documentElement.scrollHeight : absTop(target), 2.4);
    })
  );

  // Project carousel: one stop per screen
  const pstops = stopsOf("project");
  pstops.forEach((stop, i) => stop.querySelectorAll<HTMLButtonElement>("[data-pgo]").forEach((b) =>
    b.addEventListener("click", () => { const to = pstops[i + Number(b.dataset.pgo)]; if (to) scrollToY(centerY(to), 1.3); })
  ));
  let pIndex = 0, carouselAngle = carouselFace;

  const mouse = new Vector2(), parallax = new Vector2();
  if (finePointer && !reduceMotion) addEventListener("pointermove", (e) => mouse.set(e.clientX / innerWidth - .5, e.clientY / innerHeight - .5), { passive: true });

  const speedEl = $("#speed"), fillEl = $("#route-fill"), gearEl = $("#gear");
  const routeItems = [...document.querySelectorAll<HTMLElement>(".cluster__route li")];
  const chapters = routeItems.map((li) => document.getElementById(li.dataset.for!)!);
  let tops = chapters.map(absTop);
  const onResize = () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    composer.setSize(innerWidth, innerHeight);
    measure();
    tops = chapters.map(absTop);
  };
  addEventListener("resize", onResize);
  new ResizeObserver(() => { measure(); tops = chapters.map(absTop); }).observe(mainEl);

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
  let last = performance.now();
  let lastScroll = scrollY, scrollVel = 0, navY = scrollY;
  let prevHero = KEYS[0].hero, vel = 0, still = 0, frame = 0, fovKick = 0, gear = "P";
  const eyeWorld = new Vector3(), right = new Vector3(), tmp = new Vector3();
  const clock = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit", hour12: true });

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

    lenis?.raf(now);
    const y = scrollY;
    scrollVel += ((y - lastScroll) - scrollVel) * .12;
    lastScroll = y;
    const v = vehicles[active];

    // Day and night blend
    if (Math.abs(dayTarget - day) > .001) {
      day += (dayTarget - day) * Math.min(dt * 2.2, 1);
      if (Math.abs(dayTarget - day) < .002) day = dayTarget;
      applyDay(day);
    }
    bloom.strength = .75 - day * .6;
    grade.uniforms.uVig.value = .5 - day * .22;
    renderer.toneMappingExposure = 1.1 - day * .15;

    // Vehicle and camera from scroll. Scrolling back up really reverses the vehicle.
    const s = sample(y, v);
    heroPivot.position.x = s.hero;
    const moved = s.hero - prevHero;
    prevHero = s.hero;
    v.spin(moved);
    vel += (moved / Math.max(dt, 1e-3) - vel) * .1;
    const moving = Math.abs(vel) > .6;
    still = moving ? 0 : still + dt;
    const nextGear = moving ? (vel < 0 ? "R" : "D") : still > .5 ? "P" : gear;
    if (nextGear !== gear) {
      gear = nextGear;
      gearEl.textContent = gear;
      gearEl.classList.toggle("is-reverse", gear === "R");
    }
    v.setReverse(gear === "R", Math.floor(now / 350) % 2 === 0);

    if (pop > 0) { pop = Math.max(0, pop - dt * 2.4); const k = 1 - pop; heroPivot.scale.setScalar(1 + Math.sin(k * Math.PI) * .12 * (1 - k) - pop * pop * .5); } else heroPivot.scale.setScalar(1);

    parallax.lerp(mouse, .05);
    eyeWorld.copy(v.eye).add(heroPivot.position);
    const seatDist = s.cam.distanceTo(eyeWorld);
    const inSeat = seatDist < 1.2;
    const px = inSeat ? .06 : 1.3;
    camera.position.set(s.cam.x + parallax.x * px * .6, s.cam.y - parallax.y * px * .4, s.cam.z);
    camera.lookAt(s.look);
    const portrait = Math.max(1, 1 / camera.aspect) ** .62;
    fovKick += (clamp(Math.abs(scrollVel) * .09, 0, 7) * (inSeat ? .4 : 1) - fovKick) * .08;
    camera.fov = Math.min(s.fov * portrait + fovKick, 92);
    // On tall phone screens the cards fill the lower half, so slide the picture up to keep the vehicle in view
    if (camera.aspect < .8 && !inSeat) camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * .15, innerWidth, innerHeight);
    else { camera.clearViewOffset(); camera.updateProjectionMatrix(); }

    v.pov(seatDist < v.povRange);
    hudMat.opacity = clamp(1 - seatDist / .6, 0, 1) * .95;
    hud.visible = hudMat.opacity > .01;

    // Top bar hides while you drive down, comes back when you scroll up
    if (y > navY + 2 && y > 140) navEl.classList.add("is-hidden");
    if ((y < navY - 6 && !inSeat) || y < 60) navEl.classList.remove("is-hidden");
    navY = y;

    // Project carousel follows the stop that is on screen, and rests on each screen
    if (pstops.length) {
      const y0 = centerY(pstops[0]), stepY = pstops[0].offsetHeight || 1;
      const c = clamp((y - y0) / stepY, 0, pstops.length - 1);
      const i = Math.floor(c), f = c - i;
      const eased = i + smooth(clamp((f - .2) / .6, 0, 1));
      const targetAngle = carouselFace - eased * (Math.PI * 2 / pstops.length);
      carouselAngle += (targetAngle - carouselAngle) * Math.min(1, dt * 6);
      carousel.rotation.y = carouselAngle;
      const idx = Math.round(c);
      if (idx !== pIndex) { pIndex = idx; sound.tick("turn"); }
    }

    // Traffic: oncoming cars rush right to left, faster when you scroll faster
    const boost = 1 + Math.min(Math.abs(scrollVel) * .06, 3.5);
    const cx = camera.position.x;
    camera.getWorldDirection(tmp);
    right.crossVectors(tmp, camera.up).normalize();
    for (const lane of lanes) {
      for (const car of lane.cars) {
        const d = car.speed * (lane.dir === -1 ? boost : 1) * (reduceMotion ? .5 : 1) * dt;
        const p = car.group.position;
        const before = p.x;
        p.x += d * lane.dir;
        car.spin(d);
        if (lane.dir === -1 && before > cx && p.x <= cx) {
          const side = tmp.copy(p).sub(camera.position).dot(right);
          if (Math.abs(side) < 16) sound.whoosh(clamp(side / 6, -1, 1), clamp(1.4 - Math.abs(side) / 14, .3, 1));
        }
      }
      for (const car of lane.cars) {
        const p = car.group.position;
        if (lane.dir === -1 && p.x < cx - 110) p.x = Math.max(cx + 120, Math.max(...lane.cars.map((c) => c.group.position.x)) + 20 + Math.random() * 28);
        if (lane.dir === 1 && p.x > cx + 170) p.x = Math.min(cx - 100, Math.min(...lane.cars.map((c) => c.group.position.x)) - 22 - Math.random() * 28);
        if (lane.dir === 1 && p.x < cx - 260) p.x = cx + 60 + Math.random() * 80;
        if (lane.dir === -1 && p.x > cx + 400) p.x = cx + 120 + Math.random() * 60;
      }
    }

    // Lights that travel with the view; the sun's shadow box follows the vehicle
    const hx = heroPivot.position.x;
    lamp.position.set(hx + 11, 11, 1);
    fill.position.set(camera.position.x, 6, camera.position.z * .5 + 4);
    sun.target.position.set(hx + 8, 0, 0);
    sun.position.set(hx + 120 - 60 * day, 220 - 80 * day, -300 + 390 * day);
    follow(camera.position);

    // Cluster
    const kmh = clamp(Math.abs(vel) * 3.6 * .45, 0, 199);
    speedEl.textContent = String(Math.round(kmh));
    const max = document.documentElement.scrollHeight - innerHeight;
    fillEl.style.width = `${(y / Math.max(max, 1)) * 100}%`;
    let on = 0;
    chapters.forEach((_, i) => { if (y + innerHeight * .5 >= tops[i]) on = i; });
    routeItems.forEach((li, i) => li.classList.toggle("is-on", i === on));

    if (frame % 5 === 0) {
      const left = Math.max(0, END_X - hx);
      const line = left > 2 ? `${(left * 4).toFixed(0)} m to go` : "You have arrived";
      const time = clock.format(new Date());
      if (v.id === "gt") { if (seatDist < 5) dashboard.draw(kmh, time, line); }
      else cluster.draw(kmh, time, line, gear);
    }

    sound.update(kmh, gear === "R", dt, moving);
    if (draw) composer.render(dt);
  };
  const loop = (now: number) => {
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    requestAnimationFrame(loop);
    tick(now, dt, true);
  };
  requestAnimationFrame(loop);
  // Lets a test (or a very slow machine) fast forward the animation without drawing every frame
  (window as unknown as { __warp: (n?: number) => void }).__warp = (n = 60) => { for (let i = 0; i < n; i++) tick(performance.now(), 1 / 20, false); };
}

/* ================= Contact form (EmailJS REST) ================= */

const form = document.getElementById("contact-form") as HTMLFormElement | null;
if (form) {
  const status = form.querySelector<HTMLElement>(".form__status")!;
  const button = form.querySelector<HTMLButtonElement>("button")!;
  const say = (msg: string, kind = "") => { status.textContent = msg; status.className = "form__status" + (kind ? ` is-${kind}` : ""); };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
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
}

boot();
