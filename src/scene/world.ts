import {
  Group, Mesh, InstancedMesh, PlaneGeometry, BoxGeometry, CylinderGeometry, SphereGeometry, BufferGeometry,
  BufferAttribute, MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial, Points, PointsMaterial,
  Matrix4, Object3D, Color, Texture, AdditiveBlending, BackSide, Vector3, FrontSide, IcosahedronGeometry, TorusGeometry,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { asphaltTexture, windowsTexture, facadeTexture, highwaySign, gantrySign, roadWord } from "./textures";

export const ROAD = {
  start: -220,
  end: 720,
  half: 9,
  lanes: { heroFast: -2.6, heroSlow: -6.1, oncomingFast: 2.6, oncomingSlow: 6.1 },
};

export type SignData = { x: number; title: string; line: string; when: string };
export type GantryData = { x: number; kicker: string; title: string; line: string };
export type WorldConfig = {
  signs: SignData[];
  gantries: GantryData[];
  words: { x: number; text: string }[];
  carousel: { x: number; z: number; posters: Texture[] };
};

export function buildWorld(glow: Texture, cfg: WorldConfig, lowPower: boolean) {
  const { signs, gantries, words } = cfg;
  const world = new Group();
  const length = ROAD.end - ROAD.start;
  const midX = (ROAD.start + ROAD.end) / 2;
  const dummy = new Object3D();

  /* Sky dome that follows the camera */
  const sky = new Mesh(
    new SphereGeometry(700, 32, 16),
    new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new Color("#04030b") },
        mid: { value: new Color("#120e2c") },
        low: { value: new Color("#3b2150") },
        glow: { value: new Color("#c4704a") },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
      fragmentShader: `
        uniform vec3 top, mid, low, glow; varying vec3 vP;
        void main(){
          float h = vP.y;
          vec3 c = mix(low, mid, smoothstep(-0.02, 0.18, h));
          c = mix(c, top, smoothstep(0.18, 0.7, h));
          c += glow * 0.35 * exp(-abs(h) * 22.0) * smoothstep(0.2, -0.9, vP.z);
          gl_FragColor = vec4(c, 1.);
        }`,
    })
  );
  world.add(sky);

  /* Stars */
  const starCount = lowPower ? 500 : 1200;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(Math.random() * 0.85 + 0.12);
    starPos.set([Math.cos(th) * Math.sin(ph) * 600, Math.cos(ph) * 600, Math.sin(th) * Math.sin(ph) * 600], i * 3);
  }
  const starGeo = new BufferGeometry();
  starGeo.setAttribute("position", new BufferAttribute(starPos, 3));
  const stars = new Points(starGeo, new PointsMaterial({ color: "#d9d6ff", size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: .8 }));
  world.add(stars);

  /* Moon */
  const moon = new Mesh(new SphereGeometry(14, 24, 12), new MeshBasicMaterial({ color: new Color("#fff4dc").multiplyScalar(2.2), fog: false, toneMapped: false }));
  moon.position.set(120, 190, -560);
  sky.add(moon);

  /* Ground beyond the road */
  const ground = new Mesh(new PlaneGeometry(length + 600, 900), new MeshStandardMaterial({ color: "#0a0914", roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(midX, -.02, 0);
  world.add(ground);

  /* Road surface, slightly wet */
  const asphalt = asphaltTexture();
  asphalt.repeat.set(length / 10, 2);
  const road = new Mesh(
    new PlaneGeometry(length, ROAD.half * 2),
    new MeshStandardMaterial({ map: asphalt, color: "#3a3a44", roughness: .38, metalness: .25, envMapIntensity: .55 })
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(midX, 0, 0);
  world.add(road);

  /* Lane markings */
  const white = new MeshBasicMaterial({ color: new Color("#e8e8e2").multiplyScalar(.9) });
  const dashGeo = new BoxGeometry(3, .02, .15);
  const dashLines = [-4.35, 4.35];
  const perLine = Math.floor(length / 9);
  const dashes = new InstancedMesh(dashGeo, white, perLine * dashLines.length);
  let k = 0;
  for (const z of dashLines) for (let i = 0; i < perLine; i++) {
    dummy.position.set(ROAD.start + i * 9, .012, z);
    dummy.updateMatrix();
    dashes.setMatrixAt(k++, dummy.matrix);
  }
  world.add(dashes);
  for (const z of [-8.3, -.75, .75, 8.3]) {
    const line = new Mesh(new BoxGeometry(length, .02, .14), z === -.75 || z === .75 ? new MeshBasicMaterial({ color: "#d9a531" }) : white);
    line.position.set(midX, .012, z);
    world.add(line);
  }

  /* Median barrier with amber reflectors */
  const median = new Mesh(new BoxGeometry(length, .8, .5), new MeshStandardMaterial({ color: "#5d5d66", roughness: .9 }));
  median.position.set(midX, .4, 0);
  world.add(median);
  const reflectorMat = new MeshBasicMaterial({ color: new Color("#ffb03a").multiplyScalar(3), toneMapped: false });
  const refCount = Math.floor(length / 6) * 2;
  const reflectors = new InstancedMesh(new BoxGeometry(.12, .1, .02), reflectorMat, refCount);
  k = 0;
  for (let i = 0; i < refCount / 2; i++) for (const z of [-.26, .26]) {
    dummy.position.set(ROAD.start + i * 6, .62, z);
    dummy.updateMatrix();
    reflectors.setMatrixAt(k++, dummy.matrix);
  }
  world.add(reflectors);

  /* Guardrails */
  const railMat = new MeshStandardMaterial({ color: "#8a8f98", metalness: .8, roughness: .35 });
  for (const z of [-9.4, 9.4]) {
    const rail = new Mesh(new BoxGeometry(length, .3, .08), railMat);
    rail.position.set(midX, .7, z);
    world.add(rail);
  }
  const postCount = Math.floor(length / 4) * 2;
  const posts = new InstancedMesh(new BoxGeometry(.1, .8, .1), railMat, postCount);
  k = 0;
  for (let i = 0; i < postCount / 2; i++) for (const z of [-9.45, 9.45]) {
    dummy.position.set(ROAD.start + i * 4, .4, z);
    dummy.updateMatrix();
    posts.setMatrixAt(k++, dummy.matrix);
  }
  world.add(posts);

  /* Sodium street lights on the median */
  const spacing = 30;
  const lightCount = Math.floor(length / spacing);
  const poleMat = new MeshStandardMaterial({ color: "#4b4d55", metalness: .6, roughness: .5 });
  const poles = new InstancedMesh(new CylinderGeometry(.12, .16, 10, 8), poleMat, lightCount);
  const arms = new InstancedMesh(new BoxGeometry(.12, .12, 6.4), poleMat, lightCount);
  const headMat = new MeshBasicMaterial({ color: new Color("#ffb45a").multiplyScalar(5), toneMapped: false });
  const heads = new InstancedMesh(new BoxGeometry(.9, .14, .45), headMat, lightCount * 2);
  const poolMat = new MeshBasicMaterial({ color: "#ff9d3c", alphaMap: glow, transparent: true, opacity: .12, blending: AdditiveBlending, depthWrite: false });
  const pools = new InstancedMesh(new PlaneGeometry(1, 1), poolMat, lightCount * 2);
  k = 0;
  for (let i = 0; i < lightCount; i++) {
    const x = ROAD.start + 10 + i * spacing;
    dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
    dummy.position.set(x, 5.8, 0); dummy.updateMatrix(); poles.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, 10.6, 0); dummy.updateMatrix(); arms.setMatrixAt(i, dummy.matrix);
    for (const z of [-3.1, 3.1]) {
      dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      dummy.position.set(x, 10.45, z); dummy.updateMatrix(); heads.setMatrixAt(k, dummy.matrix);
      dummy.rotation.set(-Math.PI / 2, 0, 0); dummy.scale.set(16, 11, 1);
      dummy.position.set(x, .02, z * 1.25); dummy.updateMatrix(); pools.setMatrixAt(k, dummy.matrix);
      k++;
    }
  }
  world.add(poles, arms, heads, pools);

  // Soft cones of light hanging under each lamp, so the night air feels a little hazy
  const coneMat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false,
    uniforms: { uColor: { value: new Color("#ffb45a") }, uStrength: { value: .2 } },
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
        // clamp everything: a negative number in pow() gives NaN, which the bloom spreads into black boxes
        float facing = clamp(abs(dot(normalize(vN), normalize(vV))), 0., 1.);
        float a = pow(clamp(vH, 0., 1.), 1.7) * pow(facing, 2.2) * uStrength;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
  const cones = new InstancedMesh(new CylinderGeometry(.3, 4.4, 10.3, 24, 1, true), coneMat, lightCount * 2);
  k = 0;
  dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
  for (let i = 0; i < lightCount; i++) for (const z of [-3.1, 3.1]) {
    dummy.position.set(ROAD.start + 10 + i * spacing, 5.25, z); dummy.updateMatrix(); cones.setMatrixAt(k++, dummy.matrix);
  }
  cones.frustumCulled = false;
  world.add(cones);

  /* City skyline: merged towers with lit windows */
  const winTex = windowsTexture();
  const towers: BufferGeometry[] = [];
  const addTowers = (zMin: number, zMax: number, count: number, hMin: number, hMax: number) => {
    for (let i = 0; i < count; i++) {
      const w = 10 + Math.random() * 16, d = 10 + Math.random() * 14;
      const h = hMin + Math.pow(Math.random(), 1.7) * (hMax - hMin);
      const g = new BoxGeometry(w, h, d);
      const uv = g.getAttribute("uv") as BufferAttribute;
      // scale UVs by face size so windows keep a constant size
      for (let f = 0; f < 6; f++) {
        const sx = f < 2 ? d / 16 : w / 16;
        const sy = f === 2 || f === 3 ? d / 16 : h / 32;
        for (let v = 0; v < 4; v++) {
          const idx = f * 4 + v;
          uv.setXY(idx, uv.getX(idx) * sx, uv.getY(idx) * sy);
        }
      }
      g.translate(ROAD.start - 60 + Math.random() * (length + 120), h / 2, zMin + Math.random() * (zMax - zMin));
      towers.push(g);
    }
  };
  addTowers(-150, -48, lowPower ? 90 : 170, 10, 95);
  addTowers(60, 150, lowPower ? 40 : 80, 8, 60);
  const skyline = new Mesh(
    mergeGeometries(towers),
    new MeshStandardMaterial({ map: facadeTexture(), color: "#0e0d1c", roughness: .8, emissive: new Color("#ffffff"), emissiveMap: winTex, emissiveIntensity: 1.6 })
  );
  world.add(skyline);

  /* Highway signs (experience) */
  const signPost = new MeshStandardMaterial({ color: "#6e737c", metalness: .7, roughness: .4 });
  const lampMat = new MeshBasicMaterial({ color: new Color("#f3f6ff").multiplyScalar(3), toneMapped: false });
  for (const s of signs) {
    const g = new Group();
    const board = new Mesh(new PlaneGeometry(12, 6), new MeshBasicMaterial({ map: highwaySign(s.title, s.line, s.when), side: FrontSide }));
    board.position.y = 8.2;
    g.add(board);
    const back = new Mesh(new BoxGeometry(12.2, 6.2, .15), signPost);
    back.position.set(0, 8.2, -.1);
    g.add(back);
    for (const x of [-4.2, 4.2]) {
      const post = new Mesh(new CylinderGeometry(.18, .18, 11.3, 10), signPost);
      post.position.set(x, 5.6, -.2);
      g.add(post);
    }
    const lamp = new Mesh(new BoxGeometry(11, .12, .5), lampMat);
    lamp.position.set(0, 11.5, .5);
    g.add(lamp);
    g.position.set(s.x, 0, -12.5);
    world.add(g);
  }

  /* Overhead gantries (achievements), spanning the carriageway you drive on */
  for (const gt of gantries) {
    const g = new Group();
    for (const z of [-10.1, -.2]) {
      const post = new Mesh(new CylinderGeometry(.22, .26, 8.4, 10), signPost);
      post.position.set(0, 4.2, z);
      g.add(post);
    }
    for (const y of [7.5, 8.3]) {
      const beam = new Mesh(new BoxGeometry(.22, .18, 10.4), signPost);
      beam.position.set(0, y, -5.15);
      g.add(beam);
    }
    const board = new Mesh(new PlaneGeometry(9.6, 3.15), new MeshBasicMaterial({ map: gantrySign(gt.kicker, gt.title, gt.line) }));
    board.rotation.y = -Math.PI / 2;
    board.position.set(-.16, 6.9, -5.15);
    g.add(board);
    const back = new Mesh(new BoxGeometry(.12, 3.3, 9.8), signPost);
    back.position.set(-.06, 6.9, -5.15);
    g.add(back);
    const lamp = new Mesh(new BoxGeometry(.4, .1, 9), lampMat);
    lamp.position.set(-.6, 8.7, -5.15);
    g.add(lamp);
    g.position.x = gt.x;
    g.traverse((o) => { if (o instanceof Mesh && o !== board && o !== lamp) o.castShadow = true; });
    world.add(g);
  }

  /* Skills painted on the road, in your lane. Text reads correctly as you drive toward it. */
  const basis = new Matrix4().makeBasis(new Vector3(0, 0, 1), new Vector3(1, 0, 0), new Vector3(0, 1, 0));
  for (const wd of words) {
    const mark = new Mesh(
      new PlaneGeometry(3.0, 5.6),
      new MeshStandardMaterial({ map: roadWord(wd.text), transparent: true, roughness: .75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })
    );
    mark.quaternion.setFromRotationMatrix(basis);
    mark.position.set(wd.x, .016, ROAD.lanes.heroFast);
    mark.receiveShadow = true;
    world.add(mark);
  }

  /* Project carousel: a tower of four big screens that turns as you scroll */
  const carousel = new Group();
  const spinner = new Group();
  carousel.position.set(cfg.carousel.x, 0, cfg.carousel.z);
  carousel.add(spinner);
  const R = 10, PH = 9, PW = 16, CY = 9.2;
  const column = new Mesh(new CylinderGeometry(.8, 1.1, CY + PH / 2 + 1.2, 20), signPost);
  column.position.y = (CY + PH / 2 + 1.2) / 2;
  column.castShadow = true;
  carousel.add(column);
  const ringMat = new MeshBasicMaterial({ color: new Color("#ffb45a").multiplyScalar(2.4), toneMapped: false });
  for (const y of [CY - PH / 2 - .35, CY + PH / 2 + .35]) {
    const ring = new Mesh(new TorusGeometry(R + .25, .09, 8, 96), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    spinner.add(ring);
  }
  cfg.carousel.posters.forEach((poster, i) => {
    const a = (i / cfg.carousel.posters.length) * Math.PI * 2;
    const panel = new Group();
    const screen = new Mesh(new PlaneGeometry(PW, PH), new MeshBasicMaterial({ map: poster }));
    const back = new Mesh(new BoxGeometry(PW + .4, PH + .4, .3), signPost);
    back.position.z = -.18;
    back.castShadow = true;
    panel.add(screen, back);
    panel.position.set(Math.sin(a) * R, CY, Math.cos(a) * R);
    panel.rotation.y = a;
    spinner.add(panel);
    const arm = new Mesh(new BoxGeometry(.25, .25, R), signPost);
    arm.position.set(Math.sin(a) * R / 2, CY, Math.cos(a) * R / 2);
    arm.rotation.y = a;
    spinner.add(arm);
  });
  world.add(carousel);

  /* Trees along both sides */
  const treeSpots: [number, number, number][] = [];
  for (let x = ROAD.start; x < ROAD.end; x += 7 + Math.random() * 6) {
    for (const side of [-1, 1]) {
      if (Math.random() < .25) continue;
      const z = side < 0 ? -(14 + Math.random() * 9) : 25 + Math.random() * 10; // the right side stays clear for the roadside cameras
      if (side < 0 && signs.some((sg) => Math.abs(sg.x - x) < 10)) continue;
      if (side < 0 && Math.abs(x - cfg.carousel.x) < 20) continue;
      treeSpots.push([x, z, .75 + Math.random() * .7]);
    }
  }
  const trunkMat = new MeshStandardMaterial({ color: "#4a3a2c", roughness: 1 });
  const leafMat = new MeshStandardMaterial({ color: "#ffffff", roughness: .95, flatShading: true });
  const trunks = new InstancedMesh(new CylinderGeometry(.16, .24, 3, 6), trunkMat, treeSpots.length);
  const crowns = new InstancedMesh(new IcosahedronGeometry(1.9, 1), leafMat, treeSpots.length * 2);
  const leaf = new Color();
  treeSpots.forEach(([x, z, sc], i) => {
    dummy.rotation.set(0, Math.random() * 6, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.position.set(x, 1.5 * sc, z); dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
    dummy.scale.set(sc, sc * 1.15, sc);
    dummy.position.set(x, 4.1 * sc, z); dummy.updateMatrix(); crowns.setMatrixAt(i * 2, dummy.matrix);
    dummy.scale.set(sc * .7, sc * .75, sc * .7);
    dummy.position.set(x + .9 * sc, 5.3 * sc, z + .5 * sc); dummy.updateMatrix(); crowns.setMatrixAt(i * 2 + 1, dummy.matrix);
    leaf.setHSL(.27 + Math.random() * .08, .45, .2 + Math.random() * .1);
    crowns.setColorAt(i * 2, leaf);
    crowns.setColorAt(i * 2 + 1, leaf.offsetHSL(0, 0, .03));
  });
  trunks.castShadow = true; crowns.castShadow = true;
  dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
  world.add(trunks, crowns);

  /* Day and night: t = 0 is night, 1 is day */
  const skyU = (sky.material as ShaderMaterial).uniforms;
  const pal = {
    night: { top: new Color("#04030b"), mid: new Color("#120e2c"), low: new Color("#3b2150"), glow: new Color("#c4704a"), ground: new Color("#0a0914"), towers: new Color("#0e0d1c"), road: new Color("#3a3a44") },
    day: { top: new Color("#3f7fcf"), mid: new Color("#8dbde9"), low: new Color("#dfe9f0"), glow: new Color("#fff0cf"), ground: new Color("#5f6b4c"), towers: new Color("#ffffff"), road: new Color("#6b6b72") },
  };
  const towersMat = skyline.material as MeshStandardMaterial;
  const groundMat = ground.material as MeshStandardMaterial;
  const roadMat = road.material as MeshStandardMaterial;
  const headBase = headMat.color.clone();
  const lampBase = lampMat.color.clone();
  ground.receiveShadow = true;
  road.receiveShadow = true;
  median.receiveShadow = true; median.castShadow = true;
  const setDay = (t: number) => {
    for (const k of ["top", "mid", "low", "glow"] as const) skyU[k].value.copy(pal.night[k]).lerp(pal.day[k], t);
    (stars.material as PointsMaterial).opacity = .8 * (1 - t);
    moon.visible = t < .5;
    groundMat.color.copy(pal.night.ground).lerp(pal.day.ground, t);
    towersMat.color.copy(pal.night.towers).lerp(pal.day.towers, t);
    towersMat.emissiveIntensity = 1.6 * (1 - t) + .05;
    towersMat.metalness = .5 * t; towersMat.roughness = .8 - .4 * t;
    roadMat.color.copy(pal.night.road).lerp(pal.day.road, t);
    roadMat.roughness = .38 + .4 * t;
    headMat.color.copy(headBase).multiplyScalar(1 - t * .85);
    lampMat.color.copy(lampBase).multiplyScalar(1 - t * .8);
    poolMat.opacity = .12 * (1 - t);
    coneMat.uniforms.uStrength.value = .2 * (1 - t);
    cones.visible = t < .98;
  };

  const follow = (camPos: Vector3) => {
    sky.position.copy(camPos);
    stars.position.set(camPos.x, 0, camPos.z);
  };

  return { world, follow, setDay, carousel: spinner };
}
