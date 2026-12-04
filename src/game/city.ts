import {
  Group, Mesh, InstancedMesh, PlaneGeometry, BoxGeometry, CylinderGeometry, SphereGeometry, CircleGeometry, RingGeometry,
  OctahedronGeometry, ConeGeometry, IcosahedronGeometry, BufferGeometry, BufferAttribute, MeshStandardMaterial, MeshBasicMaterial,
  ShaderMaterial, Points, PointsMaterial, Sprite, SpriteMaterial, CanvasTexture, SRGBColorSpace, Object3D, Color, Texture,
  AdditiveBlending, BackSide, DoubleSide, Vector3, RepeatWrapping,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { asphaltTexture, windowsTexture, facadeTexture, highwaySign, gantrySign, roadWord, projectPoster, PosterKind } from "../scene/textures";

/*
  The city you drive around. Everything is laid out on the ground plane (x, z), y is up.

  Layout, seen from above with north at the top (north is -z):

              projects boulevard (4 screens)
                        |
   wins way (4 gantries) --( roundabout )-- career road (3 signs) -> Visteon campus
                        |
                home street: About, then Skills painted on the road
                        |
     ring road all the way round ------------ spur to the pit stop: Contact
*/

const DISPLAY = '"Unbounded", system-ui, sans-serif';
const BODY = '"Atkinson Hyperlegible", system-ui, sans-serif';

export const RING = { r: 120, half: 7 };
const AVE = { half: 6.5, len: RING.r };
const HUB = { r: 17, island: 8 };
export const LIMIT = 172;

export type Section = "about" | "work" | "projects" | "wins" | "skills" | "contact";
export type Stop = { id: string; title: string; section: Section; x: number; z: number; r: number };
export type Box = { x0: number; x1: number; z0: number; z1: number };
export type Circle = { x: number; z: number; r: number };
export type Token = { x: number; z: number; label: string; mesh: Object3D; found: boolean };

export const SECTION_COLOR: Record<Section, string> = {
  about: "#8f7bff", work: "#3ee08f", projects: "#ff5d8f", wins: "#5aa8ff", skills: "#f4b942", contact: "#ffd27a",
};

export const STOPS: Stop[] = [
  { id: "about", title: "About me", section: "about", x: 0, z: 34, r: 9 },
  { id: "work-1", title: "Visteon, engineer", section: "work", x: 36, z: 0, r: 8.5 },
  { id: "work-2", title: "Visteon, intern", section: "work", x: 60, z: 0, r: 8.5 },
  { id: "work-3", title: "VITeach and TechnoVIT", section: "work", x: 84, z: 0, r: 8.5 },
  { id: "proj-1", title: "Corpus", section: "projects", x: 0, z: -38, r: 9 },
  { id: "proj-2", title: "Chalkline", section: "projects", x: 0, z: -60, r: 9 },
  { id: "proj-3", title: "Screen Studio", section: "projects", x: 0, z: -82, r: 9 },
  { id: "proj-4", title: "Prescription reader", section: "projects", x: 0, z: -104, r: 9 },
  { id: "win-1", title: "Hackathon, 1st place", section: "wins", x: -38, z: 0, r: 8.5 },
  { id: "win-2", title: "Tata semi finalist", section: "wins", x: -60, z: 0, r: 8.5 },
  { id: "win-3", title: "Springer paper", section: "wins", x: -82, z: 0, r: 8.5 },
  { id: "win-4", title: "LeetCode Guardian", section: "wins", x: -104, z: 0, r: 8.5 },
  { id: "skills", title: "Skills", section: "skills", x: 0, z: 78, r: 10 },
  { id: "contact", title: "Pit stop: let's talk", section: "contact", x: 0, z: 138, r: 9.5 },
];

const SKILLS = ["JAVA", "PYTHON", "C", "JAVASCRIPT", "SPRING BOOT", "REACT", "NODE.JS", "PYTORCH", "DOCKER", "MICROSERVICES"];

/* ---------- small canvas helpers ---------- */

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}
function fit(g: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight: string, family: string) {
  let s = size;
  do { g.font = `${weight} ${s}px ${family}`; s -= 4; } while (g.measureText(text).width > maxW && s > 16);
}

/** Floating name tag above a landmark: always faces you, readable from far away. */
function labelSprite(text: string, color: string, sub?: string) {
  const tex = canvasTex(768, sub ? 220 : 160, (g) => {
    const H = sub ? 220 : 160;
    g.fillStyle = "rgba(10,8,24,.82)"; rr(g, 8, 8, 752, H - 16, 40); g.fill();
    g.strokeStyle = color; g.lineWidth = 6; rr(g, 8, 8, 752, H - 16, 40); g.stroke();
    g.fillStyle = color; g.beginPath(); g.arc(70, 80, 18, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#ffffff"; fit(g, text, 600, 64, "800", DISPLAY); g.fillText(text, 112, 102);
    if (sub) { g.fillStyle = "#cfc9f2"; fit(g, sub, 640, 40, "700", BODY); g.fillText(sub, 112, 168); }
  });
  const s = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }));
  s.scale.set(9.6, sub ? 2.75 : 2, 1);
  s.renderOrder = 5;
  return s;
}

function monumentTexture() {
  return canvasTex(1600, 800, (g) => {
    const grad = g.createLinearGradient(0, 0, 1600, 800);
    grad.addColorStop(0, "#120f2a"); grad.addColorStop(1, "#24123a");
    g.fillStyle = grad; g.fillRect(0, 0, 1600, 800);
    const heat = g.createLinearGradient(0, 0, 1600, 0);
    heat.addColorStop(0, "#6a4cff"); heat.addColorStop(.5, "#c2408f"); heat.addColorStop(1, "#f4b942");
    g.fillStyle = heat; g.fillRect(0, 0, 1600, 16); g.fillRect(0, 784, 1600, 16);
    g.fillStyle = "#ffffff"; fit(g, "Vishnuppriyan PL", 1440, 190, "800", DISPLAY); g.fillText("Vishnuppriyan PL", 80, 330);
    g.fillStyle = "#d9d4ff"; g.font = `400 62px ${BODY}`;
    g.fillText("Software engineer at Visteon. Maker of Corpus and Chalkline.", 84, 450);
    g.fillStyle = "#f4b942"; g.font = `700 58px ${BODY}`;
    g.fillText("Drive into the glowing rings to read my story.", 84, 610);
    g.fillStyle = "#b5afdc"; g.font = `700 44px ${BODY}`;
    g.fillText("Collect the 10 skill tokens on the ring road.", 84, 700);
  });
}

function plaqueTexture(title: string, line: string, color: string) {
  return canvasTex(1024, 400, (g) => {
    g.fillStyle = "#0f0d22"; rr(g, 0, 0, 1024, 400, 36); g.fill();
    g.fillStyle = color; g.fillRect(56, 70, 120, 12);
    g.fillStyle = "#ffffff"; fit(g, title, 900, 110, "800", DISPLAY); g.fillText(title, 56, 210);
    g.fillStyle = "#cfc9f2"; fit(g, line, 900, 46, "400", BODY); g.fillText(line, 58, 300);
  });
}

function campusTexture() {
  return canvasTex(1024, 256, (g) => {
    g.fillStyle = "#0b0a14"; g.fillRect(0, 0, 1024, 256);
    g.fillStyle = "#ffffff"; g.font = `800 120px ${DISPLAY}`; g.fillText("Visteon", 60, 160);
    g.fillStyle = "#3ee08f"; g.font = `700 44px ${BODY}`; g.fillText("Coimbatore", 640, 158);
  });
}

function pitTexture() {
  return canvasTex(1024, 256, (g) => {
    g.fillStyle = "#14101e"; g.fillRect(0, 0, 1024, 256);
    const heat = g.createLinearGradient(0, 0, 1024, 0);
    heat.addColorStop(0, "#6a4cff"); heat.addColorStop(.5, "#c2408f"); heat.addColorStop(1, "#f4b942");
    g.fillStyle = heat; g.font = `800 140px ${DISPLAY}`; g.fillText("Let's talk", 70, 175);
  });
}

/* ---------- the city ---------- */

export function buildCity(glow: Texture, lowPower: boolean) {
  const group = new Group();
  const boxes: Box[] = [];
  const circles: Circle[] = [];
  const dummy = new Object3D();

  /* Sky */
  const skyMat = new ShaderMaterial({
    side: BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new Color("#04030b") }, mid: { value: new Color("#120e2c") }, low: { value: new Color("#3b2150") }, glow: { value: new Color("#c4704a") } },
    vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `
      uniform vec3 top, mid, low, glow; varying vec3 vP;
      void main(){
        float h = vP.y;
        vec3 c = mix(low, mid, smoothstep(-0.02, 0.18, h));
        c = mix(c, top, smoothstep(0.18, 0.7, h));
        c += glow * 0.3 * exp(-abs(h) * 18.0);
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const sky = new Mesh(new SphereGeometry(700, 32, 16), skyMat);
  group.add(sky);
  const starCount = lowPower ? 500 : 1200;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * .85 + .12);
    starPos.set([Math.cos(th) * Math.sin(ph) * 600, Math.cos(ph) * 600, Math.sin(th) * Math.sin(ph) * 600], i * 3);
  }
  const starGeo = new BufferGeometry(); starGeo.setAttribute("position", new BufferAttribute(starPos, 3));
  const starMat = new PointsMaterial({ color: "#d9d6ff", size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: .8 });
  const stars = new Points(starGeo, starMat);
  group.add(stars);
  const moon = new Mesh(new SphereGeometry(14, 24, 12), new MeshBasicMaterial({ color: new Color("#fff4dc").multiplyScalar(2.2), fog: false, toneMapped: false }));
  moon.position.set(160, 200, -520);
  sky.add(moon);

  /* Ground */
  const groundMat = new MeshStandardMaterial({ color: "#0a0914", roughness: 1 });
  const ground = new Mesh(new PlaneGeometry(1200, 1200), groundMat);
  ground.rotation.x = -Math.PI / 2; ground.position.y = -.02; ground.receiveShadow = true;
  group.add(ground);

  /* Roads */
  const roadMat = new MeshStandardMaterial({ map: asphaltTexture(), color: "#3a3a44", roughness: .4, metalness: .2, envMapIntensity: .5 });
  (roadMat.map as Texture).wrapS = (roadMat.map as Texture).wrapT = RepeatWrapping;
  const roadMats: MeshStandardMaterial[] = [];
  const road = (geo: BufferGeometry, x: number, z: number, repeat: [number, number], rotZ = 0) => {
    const m = roadMat.clone(); m.map = roadMat.map!.clone(); m.map.repeat.set(...repeat); m.map.needsUpdate = true;
    roadMats.push(m);
    const mesh = new Mesh(geo, m);
    mesh.rotation.set(-Math.PI / 2, 0, rotZ); mesh.position.set(x, 0, z); mesh.receiveShadow = true;
    group.add(mesh);
  };
  road(new RingGeometry(RING.r - RING.half, RING.r + RING.half, 160, 1), 0, 0, [24, 24]);
  road(new PlaneGeometry(AVE.len * 2, AVE.half * 2), 0, 0, [AVE.len / 5, 2.6]);            // east-west avenue
  road(new PlaneGeometry(AVE.half * 2, AVE.len * 2), 0, 0, [2.6, AVE.len / 5]);            // north-south avenue
  road(new PlaneGeometry(AVE.half * 2, 30), 0, RING.r + 15, [2.6, 6]);                      // spur to the pit stop
  road(new CircleGeometry(HUB.r, 64), 0, 0, [7, 7]);
  // plazas: paved circles for About, Skills and the pit stop
  const plazaMat = new MeshStandardMaterial({ color: "#2b2a35", roughness: .7 });
  const plaza = (x: number, z: number, r: number) => {
    const m = new Mesh(new CircleGeometry(r, 48), plazaMat); m.rotation.x = -Math.PI / 2; m.position.set(x, .006, z); m.receiveShadow = true; group.add(m);
  };
  plaza(0, RING.r + 22, 16);

  // markings
  const white = new MeshBasicMaterial({ color: new Color("#e8e8e2").multiplyScalar(.85) });
  const yellow = new MeshBasicMaterial({ color: "#d9a531" });
  const dashGeo = new BoxGeometry(3, .02, .16);
  const dashSpots: [number, number, number][] = [];
  for (let d = HUB.r + 3; d < AVE.len - RING.half; d += 8) for (const s of [-1, 1]) { dashSpots.push([d * s, 0, 0]); dashSpots.push([0, d * s, Math.PI / 2]); }
  for (let i = 0; i < 150; i++) { const a = (i / 150) * Math.PI * 2; dashSpots.push([Math.cos(a) * RING.r, Math.sin(a) * RING.r, -a + Math.PI / 2]); }
  const dashes = new InstancedMesh(dashGeo, yellow, dashSpots.length);
  dashSpots.forEach(([x, z, ry], i) => { dummy.position.set(x, .012, z); dummy.rotation.set(0, ry, 0); dummy.updateMatrix(); dashes.setMatrixAt(i, dummy.matrix); });
  group.add(dashes);
  for (const r of [RING.r - RING.half + .5, RING.r + RING.half - .5]) {
    const line = new Mesh(new RingGeometry(r - .07, r + .07, 160, 1), white); line.rotation.x = -Math.PI / 2; line.position.y = .012; group.add(line);
  }
  const hubLine = new Mesh(new RingGeometry(HUB.r - .6, HUB.r - .46, 64, 1), white); hubLine.rotation.x = -Math.PI / 2; hubLine.position.y = .012; group.add(hubLine);

  // skill words painted on home street
  SKILLS.forEach((w, i) => {
    const m = new Mesh(new PlaneGeometry(9, 3.5), new MeshBasicMaterial({ map: roadWord(w), transparent: true, depthWrite: false }));
    m.rotation.set(-Math.PI / 2, 0, Math.PI); m.position.set(0, .015, 52 + i * 5.4); group.add(m);
  });

  /* Roundabout island with the name monument */
  const grassMat = new MeshStandardMaterial({ color: "#13221a", roughness: 1 });
  const island = new Mesh(new CylinderGeometry(HUB.island, HUB.island + .3, .3, 48), grassMat);
  island.position.y = .15; group.add(island);
  circles.push({ x: 0, z: 0, r: HUB.island + .2 });
  const kerb = new Mesh(new CylinderGeometry(HUB.island + .35, HUB.island + .35, .32, 48, 1, true), new MeshStandardMaterial({ color: "#c9c4b8", roughness: .8, side: DoubleSide }));
  kerb.position.y = .16; group.add(kerb);
  const monTex = monumentTexture();
  const frame = new MeshStandardMaterial({ color: "#1b1830", metalness: .6, roughness: .4 });
  const glowEdge = new MeshBasicMaterial({ color: new Color("#f4b942").multiplyScalar(2), toneMapped: false });
  for (const ry of [0, Math.PI / 2]) {
    const m = new Group();
    const back = new Mesh(new BoxGeometry(12.4, 6.4, .5), frame); back.position.y = 5.6; m.add(back);
    for (const s of [1, -1]) {
      const face = new Mesh(new PlaneGeometry(12, 6), new MeshBasicMaterial({ map: monTex, toneMapped: false }));
      face.position.set(0, 5.6, s * .26); face.rotation.y = s > 0 ? 0 : Math.PI; m.add(face);
    }
    const bar = new Mesh(new BoxGeometry(12.6, .12, .6), glowEdge); bar.position.y = 8.85; m.add(bar);
    for (const x of [-4.5, 4.5]) { const leg = new Mesh(new BoxGeometry(.4, 2.6, .4), frame); leg.position.set(x, 1.3, 0); m.add(leg); }
    m.rotation.y = ry;
    group.add(m);
  }

  /* Street lights: avenues and ring road */
  const lampSpots: [number, number][] = [];
  for (let d = 26; d < AVE.len - 10; d += 22) for (const s of [-1, 1]) for (const side of [-1, 1]) {
    lampSpots.push([d * s, side * (AVE.half + 1.2)]);
    lampSpots.push([side * (AVE.half + 1.2), d * s]);
  }
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2 + .04; lampSpots.push([Math.cos(a) * (RING.r - RING.half - 1.2), Math.sin(a) * (RING.r - RING.half - 1.2)]); }
  const poleMat = new MeshStandardMaterial({ color: "#4b4d55", metalness: .6, roughness: .5 });
  const lampHeadBase = new Color("#ffb45a").multiplyScalar(5);
  const lampHeadMat = new MeshBasicMaterial({ color: lampHeadBase.clone(), toneMapped: false });
  const poles = new InstancedMesh(new CylinderGeometry(.12, .16, 8.6, 8), poleMat, lampSpots.length);
  const heads = new InstancedMesh(new SphereGeometry(.38, 12, 8), lampHeadMat, lampSpots.length);
  const poolMat = new MeshBasicMaterial({ color: "#ff9d3c", alphaMap: glow, transparent: true, opacity: .14, blending: AdditiveBlending, depthWrite: false });
  const pools = new InstancedMesh(new PlaneGeometry(1, 1), poolMat, lampSpots.length);
  const coneMat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false,
    uniforms: { uColor: { value: new Color("#ffb45a") }, uStrength: { value: .18 } },
    vertexShader: `
      varying float vH; varying vec3 vN; varying vec3 vV;
      void main() {
        vH = uv.y;
        vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.);
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uStrength;
      varying float vH; varying vec3 vN; varying vec3 vV;
      void main() {
        // clamp: a negative number in pow() gives NaN, which the bloom spreads into black boxes
        float facing = clamp(abs(dot(normalize(vN), normalize(vV))), 0., 1.);
        float a = pow(clamp(vH, 0., 1.), 1.7) * pow(facing, 2.2) * uStrength;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
  const cones = new InstancedMesh(new CylinderGeometry(.25, 3.6, 8.4, 20, 1, true), coneMat, lampSpots.length);
  lampSpots.forEach(([x, z], i) => {
    dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
    dummy.position.set(x, 4.3, z); dummy.updateMatrix(); poles.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, 8.7, z); dummy.updateMatrix(); heads.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, 4.4, z); dummy.updateMatrix(); cones.setMatrixAt(i, dummy.matrix);
    dummy.rotation.set(-Math.PI / 2, 0, 0); dummy.scale.set(12, 12, 1); dummy.position.set(x, .02, z); dummy.updateMatrix(); pools.setMatrixAt(i, dummy.matrix);
    circles.push({ x, z, r: .3 });
  });
  poles.castShadow = true;
  cones.frustumCulled = false; pools.frustumCulled = false;
  group.add(poles, heads, pools, cones);

  /* Landmarks */
  const signPost = new MeshStandardMaterial({ color: "#6e737c", metalness: .7, roughness: .4 });
  const lampBarBase = new Color("#f3f6ff").multiplyScalar(2.5);
  const lampBar = new MeshBasicMaterial({ color: lampBarBase.clone(), toneMapped: false });

  // Career road: three green highway signs, read while driving east
  const workText: [string, string, string][] = [
    ["Visteon", "Software Development Engineer", "Aug 2025 to now"],
    ["Visteon", "Software Development Engineer, Intern", "Jan to Jun 2025"],
    ["VITeach & TechnoVIT", "Head of App Development, Design and Video", "2023 to 2024"],
  ];
  workText.forEach(([title, line, when], i) => {
    const s = STOPS.find((p) => p.id === `work-${i + 1}`)!;
    const g = new Group();
    const board = new Mesh(new PlaneGeometry(10, 5), new MeshBasicMaterial({ map: highwaySign(title, line, when) }));
    board.position.y = 6.6; g.add(board);
    const back = new Mesh(new BoxGeometry(10.2, 5.2, .15), signPost); back.position.set(0, 6.6, -.1); g.add(back);
    for (const x of [-3.5, 3.5]) { const p = new Mesh(new CylinderGeometry(.16, .16, 9.2, 10), signPost); p.position.set(x, 4.6, -.2); g.add(p); }
    g.position.set(s.x + 9, 0, -(AVE.half + 3.4));
    g.rotation.y = -Math.PI / 2 + .35; // faces drivers coming from the west
    group.add(g);
    circles.push({ x: g.position.x - 1.2, z: g.position.z - 3.3, r: .3 }, { x: g.position.x + 1.2, z: g.position.z + 3.3, r: .3 });
  });

  // Visteon campus: a glass office block with a lit name on top
  let campusGlass: MeshStandardMaterial;
  {
    const g = new Group();
    const glass = campusGlass = new MeshStandardMaterial({ color: "#0f1a2c", metalness: .8, roughness: .18, emissive: new Color("#ffffff"), emissiveMap: windowsTexture(), emissiveIntensity: 1.2 });
    const body = new Mesh(new BoxGeometry(26, 16, 18), glass); body.position.y = 8; body.castShadow = true; g.add(body);
    const wing = new Mesh(new BoxGeometry(14, 9, 26), glass); wing.position.set(-14, 4.5, 4); wing.castShadow = true; g.add(wing);
    const sign = new Mesh(new PlaneGeometry(16, 4), new MeshBasicMaterial({ map: campusTexture(), toneMapped: false })); sign.position.set(0, 18.5, 9.2); g.add(sign);
    const signBack = new Mesh(new BoxGeometry(16.4, 4.4, .4), frame); signBack.position.set(0, 18.5, 8.9); g.add(signBack);
    g.position.set(96, 0, -32);
    group.add(g);
    boxes.push({ x0: 96 - 13, x1: 96 + 13, z0: -32 - 9, z1: -32 + 9 }, { x0: 96 - 21, x1: 96 - 7, z0: -32 - 9, z1: -32 + 17 });
  }

  // Projects boulevard: four big screens, alternating sides
  const posterInfo: [PosterKind, string, string, string][] = [
    ["corpus", "Corpus", "Every rupee you own, added up in your browser.", "corpusnetworth.in"],
    ["chalkline", "Chalkline", "Draw flowcharts and diagrams in seconds, free.", "chalkline.in"],
    ["screen", "Screen Studio", "Record, edit and split audio. All offline.", "screen-studio-seven.vercel.app"],
    ["rx", "Prescription reader", "Reads a doctor's handwriting, then reminds you.", "github.com/v-technoid/MediMate"],
  ];
  const screenRim = new MeshBasicMaterial({ color: new Color("#ffffff").multiplyScalar(1.6), toneMapped: false });
  posterInfo.forEach(([kind, name, tag, url], i) => {
    const s = STOPS.find((p) => p.id === `proj-${i + 1}`)!;
    const side = i % 2 ? 1 : -1;
    const g = new Group();
    const screen = new Mesh(new PlaneGeometry(16, 9), new MeshBasicMaterial({ map: projectPoster(kind, name, tag, url), toneMapped: false }));
    screen.position.y = 8.4; g.add(screen);
    const back = new Mesh(new BoxGeometry(16.6, 9.6, .6), frame); back.position.set(0, 8.4, -.35); g.add(back);
    const rim = new Mesh(new BoxGeometry(16.8, .14, .7), screenRim); rim.position.set(0, 13.25, -.2); g.add(rim);
    const pole = new Mesh(new CylinderGeometry(.5, .6, 4, 12), signPost); pole.position.set(0, 2, -.4); g.add(pole);
    g.position.set(side * (AVE.half + 9), 0, s.z - 4);
    g.rotation.y = side < 0 ? Math.PI / 2 - .5 : -Math.PI / 2 + .5; // angled toward drivers heading north
    group.add(g);
    circles.push({ x: g.position.x, z: g.position.z, r: .8 });
  });

  // Wins way: four blue gantries over the road
  const winText: [string, string, string][] = [
    ["Gear Up Hackathon 2025", "1st place worldwide", "80+ teams across 6 Visteon locations"],
    ["Tata Imagination Challenge 2024", "National semi finalist", "From 314,000+ engineers"],
    ["Springer journal, impact factor 2.8", "Published researcher", "Multi-scale attention with Pyramid Vision Transformer"],
    ["Competitive programming", "LeetCode Guardian 2184", "Codeforces Specialist 1560"],
  ];
  winText.forEach(([kicker, title, line], i) => {
    const s = STOPS.find((p) => p.id === `win-${i + 1}`)!;
    const g = new Group();
    const board = new Mesh(new PlaneGeometry(11, 3.6), new MeshBasicMaterial({ map: gantrySign(kicker, title, line) }));
    board.position.set(0, 6.6, .12); g.add(board);
    const back = new Mesh(new BoxGeometry(11.2, 3.8, .2), signPost); back.position.y = 6.6; g.add(back);
    const beam = new Mesh(new BoxGeometry(.3, .3, 15.4), signPost); beam.position.y = 8.7; beam.rotation.y = Math.PI / 2; g.add(beam);
    for (const z of [-7.6, 7.6]) { const p = new Mesh(new CylinderGeometry(.2, .24, 8.8, 10), signPost); p.position.set(z, 4.4, 0); g.add(p); }
    const lamp = new Mesh(new BoxGeometry(10, .1, .4), lampBar); lamp.position.set(0, 8.5, .5); g.add(lamp);
    g.position.set(s.x - 6, 0, 0);
    g.rotation.y = Math.PI / 2; // faces drivers heading west
    group.add(g);
    circles.push({ x: g.position.x, z: -7.6, r: .35 }, { x: g.position.x, z: 7.6, r: .35 });
  });

  // Home street: a small house for About, a toolbox shed for Skills
  {
    const wall = new MeshStandardMaterial({ color: "#e8dcc8", roughness: .85 });
    const roof = new MeshStandardMaterial({ color: "#9a3b2c", roughness: .7 });
    const winMat = new MeshBasicMaterial({ color: new Color("#ffcf7a").multiplyScalar(1.6), toneMapped: false });
    const g = new Group();
    const body = new Mesh(new BoxGeometry(9, 5, 8), wall); body.position.y = 2.5; body.castShadow = true; g.add(body);
    const top = new Mesh(new ConeGeometry(7.2, 3.6, 4), roof); top.position.y = 6.8; top.rotation.y = Math.PI / 4; top.castShadow = true; g.add(top);
    for (const z of [-2, 2]) { const w = new Mesh(new PlaneGeometry(1.6, 1.4), winMat); w.position.set(-4.52, 2.8, z); w.rotation.y = -Math.PI / 2; g.add(w); }
    const door = new Mesh(new PlaneGeometry(1.4, 2.4), new MeshStandardMaterial({ color: "#3a2416" })); door.position.set(-4.52, 1.2, 0); door.rotation.y = -Math.PI / 2; g.add(door);
    const plaque = new Mesh(new PlaneGeometry(5, 1.95), new MeshBasicMaterial({ map: plaqueTexture("About me", "From Madurai, working in Coimbatore", SECTION_COLOR.about), toneMapped: false }));
    plaque.position.set(-6.5, 2.4, -3.5); plaque.rotation.y = -Math.PI / 2 + .5; g.add(plaque);
    g.position.set(AVE.half + 10, 0, 34);
    group.add(g);
    boxes.push({ x0: AVE.half + 5.5, x1: AVE.half + 14.5, z0: 30, z1: 38 });
  }
  {
    const shed = new MeshStandardMaterial({ color: "#2a2840", roughness: .6, metalness: .3 });
    const g = new Group();
    const body = new Mesh(new BoxGeometry(10, 5.5, 12), shed); body.position.y = 2.75; body.castShadow = true; g.add(body);
    const door = new Mesh(new PlaneGeometry(7, 4.2), new MeshBasicMaterial({ color: new Color("#f4b942").multiplyScalar(1.2), toneMapped: false })); door.position.set(5.02, 2.1, 0); door.rotation.y = Math.PI / 2; g.add(door);
    const plaque = new Mesh(new PlaneGeometry(6, 2.35), new MeshBasicMaterial({ map: plaqueTexture("Toolbox", "Skills, painted on the road", SECTION_COLOR.skills), toneMapped: false }));
    plaque.position.set(5.05, 6.8, 0); plaque.rotation.y = Math.PI / 2; g.add(plaque);
    g.position.set(-(AVE.half + 11), 0, 78);
    group.add(g);
    boxes.push({ x0: -(AVE.half + 16), x1: -(AVE.half + 6), z0: 72, z1: 84 });
  }

  // Pit stop: a garage building past the ring road, the end of the drive
  {
    const g = new Group();
    const shell = new MeshStandardMaterial({ color: "#1a1828", metalness: .5, roughness: .45 });
    const body = new Mesh(new BoxGeometry(36, 9, 10), shell); body.position.set(0, 4.5, 0); body.castShadow = true; g.add(body);
    for (let i = 0; i < 4; i++) {
      const bay = new Mesh(new PlaneGeometry(6.6, 6), new MeshBasicMaterial({ color: new Color("#fff1cf").multiplyScalar(i === 1 || i === 2 ? 1.0 : .7), toneMapped: false }));
      bay.position.set(-12.6 + i * 8.4, 3.2, -5.02); bay.rotation.y = Math.PI; g.add(bay);
    }
    const sign = new Mesh(new PlaneGeometry(20, 5), new MeshBasicMaterial({ map: pitTexture(), toneMapped: false })); sign.position.set(0, 11.6, -5.1); sign.rotation.y = Math.PI; g.add(sign);
    const roofBar = new Mesh(new BoxGeometry(36.4, .16, .6), glowEdge); roofBar.position.set(0, 9.1, -5.2); g.add(roofBar);
    // chequered flag line on the ground
    const flag = canvasTex(512, 64, (c) => { for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? "#f2f2f2" : "#111"; c.fillRect(i * 16, j * 16, 16, 16); } });
    const line = new Mesh(new PlaneGeometry(14, 1.75), new MeshBasicMaterial({ map: flag })); line.rotation.x = -Math.PI / 2; line.position.set(0, .02, -14); g.add(line);
    g.position.set(0, 0, RING.r + 33);
    group.add(g);
    boxes.push({ x0: -18, x1: 18, z0: RING.r + 28, z1: RING.r + 38 });
  }

  /* Buildings: a city of towers filling the blocks between roads */
  const winTex = windowsTexture();
  const towers: BufferGeometry[] = [];
  const keepClear: Circle[] = [
    ...STOPS.map((s) => ({ x: s.x, z: s.z, r: s.r + 4 })),
    { x: 96, z: -32, r: 26 }, { x: 0, z: RING.r + 30, r: 26 },
  ];
  const free = (x: number, z: number, w: number, d: number) => {
    const pad = 3;
    if (Math.abs(x) - w / 2 < AVE.half + 6 + pad && Math.abs(z) < AVE.len) return false;                // north-south avenue
    if (Math.abs(z) - d / 2 < AVE.half + 6 + pad && Math.abs(x) < AVE.len) return false;                // east-west avenue
    if (Math.abs(x) - w / 2 < AVE.half + 26 && z < -12 && z > -AVE.len) return false;                     // room for the screens
    const rad = Math.hypot(x, z), ext = Math.hypot(w, d) / 2;
    if (Math.abs(rad - RING.r) < RING.half + ext + pad) return false;
    if (rad < HUB.r + ext + 6) return false;
    if (Math.abs(x) < AVE.half + ext + 4 && z > RING.r && z < RING.r + 50) return false;                  // spur and pit
    for (const c of keepClear) if (Math.hypot(x - c.x, z - c.z) < c.r + ext) return false;
    for (const b of boxes) if (x + w / 2 > b.x0 - 4 && x - w / 2 < b.x1 + 4 && z + d / 2 > b.z0 - 4 && z - d / 2 < b.z1 + 4) return false;
    return true;
  };
  const addTower = (x: number, z: number, w: number, d: number, h: number) => {
    const g = new BoxGeometry(w, h, d);
    const uv = g.getAttribute("uv") as BufferAttribute;
    for (let f = 0; f < 6; f++) {
      const sx = f < 2 ? d / 16 : w / 16, sy = f === 2 || f === 3 ? d / 16 : h / 32;
      for (let v = 0; v < 4; v++) { const k = f * 4 + v; uv.setXY(k, uv.getX(k) * sx, uv.getY(k) * sy); }
    }
    g.translate(x, h / 2, z);
    towers.push(g);
    boxes.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
  };
  const tries = lowPower ? 260 : 520;
  for (let i = 0; i < tries; i++) {
    const x = (Math.random() * 2 - 1) * 165, z = (Math.random() * 2 - 1) * 165;
    const w = 9 + Math.random() * 12, d = 9 + Math.random() * 12;
    const rad = Math.hypot(x, z);
    const h = rad > RING.r ? 18 + Math.pow(Math.random(), 1.4) * 70 : 7 + Math.pow(Math.random(), 1.8) * 34;
    if (free(x, z, w, d)) addTower(x, z, w, d, h);
  }
  // far skyline beyond the edge, just for the view
  for (let i = 0; i < (lowPower ? 50 : 110); i++) {
    const a = Math.random() * Math.PI * 2, r = 210 + Math.random() * 160;
    const w = 14 + Math.random() * 20, h = 30 + Math.pow(Math.random(), 1.3) * 110;
    const g = new BoxGeometry(w, h, w);
    const uv = g.getAttribute("uv") as BufferAttribute;
    for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const k = f * 4 + v; uv.setXY(k, uv.getX(k) * w / 16, uv.getY(k) * (f === 2 || f === 3 ? w / 16 : h / 32)); }
    g.translate(Math.cos(a) * r, h / 2, Math.sin(a) * r);
    towers.push(g);
  }
  const towersMat = new MeshStandardMaterial({ map: facadeTexture(), color: "#0e0d1c", roughness: .8, emissive: new Color("#ffffff"), emissiveMap: winTex, emissiveIntensity: 1.6 });
  const skyline = new Mesh(mergeGeometries(towers), towersMat);
  skyline.castShadow = true; skyline.receiveShadow = true;
  group.add(skyline);

  /* Trees along the roads */
  const treeSpots: [number, number][] = [];
  for (let i = 0; i < (lowPower ? 90 : 180); i++) {
    const x = (Math.random() * 2 - 1) * 160, z = (Math.random() * 2 - 1) * 160;
    const nearRoad = Math.min(Math.abs(Math.abs(x) - (AVE.half + 4)), Math.abs(Math.abs(z) - (AVE.half + 4)), Math.abs(Math.hypot(x, z) - (RING.r + RING.half + 4)), Math.abs(Math.hypot(x, z) - (RING.r - RING.half - 4)));
    if (nearRoad > 3 && Math.random() > .25) continue;
    if (onRoad(x, z, 2.5)) continue;
    if (!free(x, z, 3, 3) && Math.random() > .2) continue;
    let hit = false;
    for (const b of boxes) if (x > b.x0 - 2 && x < b.x1 + 2 && z > b.z0 - 2 && z < b.z1 + 2) { hit = true; break; }
    for (const c of keepClear) if (Math.hypot(x - c.x, z - c.z) < c.r) hit = true;
    if (Math.abs(x) < AVE.half + 26 && z < -12 && z > -AVE.len) hit = true;
    if (!hit) treeSpots.push([x, z]);
  }
  const leafMat = new MeshStandardMaterial({ color: "#2f6b45", roughness: .9, flatShading: true });
  const trunkMat = new MeshStandardMaterial({ color: "#4a3324", roughness: 1 });
  const leaves = new InstancedMesh(new IcosahedronGeometry(1.9, 0), leafMat, treeSpots.length);
  const trunks = new InstancedMesh(new CylinderGeometry(.18, .26, 2.4, 6), trunkMat, treeSpots.length);
  treeSpots.forEach(([x, z], i) => {
    const s = .8 + Math.random() * .6;
    dummy.rotation.set(0, Math.random() * 6, 0); dummy.scale.set(s, s * (1 + Math.random() * .4), s);
    dummy.position.set(x, 2.4 + 1.4 * s, z); dummy.updateMatrix(); leaves.setMatrixAt(i, dummy.matrix);
    dummy.scale.set(1, 1, 1); dummy.position.set(x, 1.2, z); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
    circles.push({ x, z, r: .45 });
  });
  leaves.castShadow = true;
  group.add(leaves, trunks);

  /* Stop markers: a glowing ring on the ground, a beam of light, and a floating name */
  type Marker = { stop: Stop; ring: Mesh; beam: Mesh; label: Sprite; mat: MeshBasicMaterial; beamMat: ShaderMaterial; visited: boolean };
  const markers: Marker[] = [];
  const beamGeo = new CylinderGeometry(1.4, 1.4, 60, 20, 1, true);
  for (const s of STOPS) {
    const color = new Color(SECTION_COLOR[s.section]);
    const mat = new MeshBasicMaterial({ color: color.clone().multiplyScalar(2.2), transparent: true, opacity: .9, toneMapped: false, depthWrite: false, side: DoubleSide });
    const ring = new Mesh(new RingGeometry(s.r - .35, s.r, 64, 1), mat);
    ring.rotation.x = -Math.PI / 2; ring.position.set(s.x, .03, s.z);
    group.add(ring);
    const beamMat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, side: DoubleSide,
      uniforms: { uColor: { value: color.clone() }, uStrength: { value: .55 } },
      vertexShader: `varying float vH; void main(){ vH = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform vec3 uColor; uniform float uStrength; varying float vH; void main(){ float a = pow(1. - clamp(vH, 0., 1.), 2.) * uStrength; gl_FragColor = vec4(uColor * a, a); }`,
    });
    const beam = new Mesh(beamGeo, beamMat);
    beam.position.set(s.x, 30, s.z);
    group.add(beam);
    const label = labelSprite(s.title, SECTION_COLOR[s.section]);
    label.position.set(s.x, 12.5, s.z);
    group.add(label);
    markers.push({ stop: s, ring, beam, label, mat, beamMat, visited: false });
  }
  const markVisited = (id: string, on = true) => {
    const m = markers.find((k) => k.stop.id === id);
    if (!m) return;
    m.visited = on;
    m.beamMat.uniforms.uStrength.value = on ? .14 : .55;
    m.mat.opacity = on ? .35 : .9;
  };

  /* Skill tokens on the ring road */
  const tokens: Token[] = [];
  const tokenGeo = new OctahedronGeometry(.9, 0);
  const tokenMat = new MeshStandardMaterial({ color: "#f4b942", metalness: .6, roughness: .25, emissive: new Color("#f4b942"), emissiveIntensity: .9 });
  SKILLS.forEach((label, i) => {
    const a = (i / SKILLS.length) * Math.PI * 2 + Math.PI / SKILLS.length;
    const lane = i % 2 ? RING.r + 3.2 : RING.r - 3.2;
    const holder = new Group();
    const gem = new Mesh(tokenGeo, tokenMat); gem.castShadow = true; holder.add(gem);
    const halo = new Sprite(new SpriteMaterial({ map: glow, color: "#ffb45a", transparent: true, opacity: .8, blending: AdditiveBlending, depthWrite: false }));
    halo.scale.set(4, 4, 1); holder.add(halo);
    const tag = labelSprite(label, SECTION_COLOR.skills); tag.scale.multiplyScalar(.42); tag.position.y = 2; holder.add(tag);
    holder.position.set(Math.cos(a) * lane, 1.6, Math.sin(a) * lane);
    group.add(holder);
    tokens.push({ x: holder.position.x, z: holder.position.z, label, mesh: holder, found: false });
  });
  const collect = (t: Token) => { t.found = true; t.mesh.visible = false; };

  /* Day and night */
  const pal = {
    night: { top: new Color("#04030b"), mid: new Color("#120e2c"), low: new Color("#3b2150"), glow: new Color("#c4704a"), ground: new Color("#0a0914"), grass: new Color("#13221a"), towers: new Color("#0e0d1c"), road: new Color("#3a3a44") },
    day: { top: new Color("#3f7fcf"), mid: new Color("#8dbde9"), low: new Color("#dfe9f0"), glow: new Color("#fff0cf"), ground: new Color("#56663f"), grass: new Color("#4f7a3a"), towers: new Color("#ffffff"), road: new Color("#6b6b72") },
  };
  const setDay = (t: number) => {
    for (const k of ["top", "mid", "low", "glow"] as const) skyMat.uniforms[k].value.copy(pal.night[k]).lerp(pal.day[k], t);
    starMat.opacity = .8 * (1 - t);
    moon.visible = t < .5;
    groundMat.color.copy(pal.night.ground).lerp(pal.day.ground, t);
    grassMat.color.copy(pal.night.grass).lerp(pal.day.grass, t);
    towersMat.color.copy(pal.night.towers).lerp(pal.day.towers, t);
    towersMat.emissiveIntensity = 1.6 * (1 - t) + .05;
    towersMat.metalness = .5 * t; towersMat.roughness = .8 - .4 * t;
    campusGlass.color.set("#0f1a2c").lerp(new Color("#7fa6cf"), t);
    campusGlass.emissiveIntensity = 1.2 * (1 - t) + .04;
    for (const m of roadMats) { m.color.copy(pal.night.road).lerp(pal.day.road, t); m.roughness = .4 + .4 * t; }
    plazaMat.color.set("#2b2a35").lerp(new Color("#8a8890"), t);
    lampHeadMat.color.copy(lampHeadBase).multiplyScalar(1 - t * .8);
    lampBar.color.copy(lampBarBase).multiplyScalar(1 - t * .7);
    poolMat.opacity = .14 * (1 - t);
    coneMat.uniforms.uStrength.value = .18 * (1 - t);
    cones.visible = t < .98;
    for (const m of markers) m.beamMat.uniforms.uStrength.value = (m.visited ? .14 : .55) * (1 - t * .45);
  };

  /* Per frame: sky follows the camera, markers pulse, tokens spin */
  const update = (time: number, cam: Vector3) => {
    sky.position.copy(cam);
    stars.position.set(cam.x, 0, cam.z);
    const pulse = .5 + .5 * Math.sin(time * 3);
    for (const m of markers) {
      if (!m.visited) { const k = 1 + pulse * .04; m.ring.scale.set(k, k, 1); }
      m.label.position.y = 12.5 + Math.sin(time * 1.6 + m.stop.x) * .25;
    }
    for (const t of tokens) {
      if (t.found) continue;
      t.mesh.children[0].rotation.y = time * 1.8;
      t.mesh.position.y = 1.6 + Math.sin(time * 2.4 + t.x) * .25;
    }
  };

  return { group, boxes, circles, markers, markVisited, tokens, collect, setDay, update };
}

/** Is this point on a road or a paved plaza? Grass slows you down. */
export function onRoad(x: number, z: number, pad = 0) {
  const r = Math.hypot(x, z);
  if (Math.abs(r - RING.r) < RING.half + pad) return true;
  if (r < HUB.r + pad) return true;
  if (Math.abs(z) < AVE.half + pad && Math.abs(x) < AVE.len) return true;
  if (Math.abs(x) < AVE.half + pad && Math.abs(z) < AVE.len) return true;
  if (Math.abs(x) < AVE.half + pad && z > RING.r && z < RING.r + 32) return true;
  if (Math.hypot(x, z - (RING.r + 22)) < 16 + pad) return true;
  return false;
}
