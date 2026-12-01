import {
  Group, Object3D, Mesh, Box3, Vector3, Color, Texture, CanvasTexture, SRGBColorSpace, MeshStandardMaterial,
  MeshPhysicalMaterial, Material, MeshBasicMaterial, BoxGeometry,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/*
  Hero car: "Car Concept" by Eric Chadwick, Darmstadt Graphics Group, for the Khronos Group,
  CC BY 4.0, based on a public domain model by Unity Fan. Modified here: Khronos logos removed,
  new paint colour, Indian number plate, and a custom dashboard display.
*/

export type HeroModel = {
  pivot: Group;
  wheels: Object3D[];
  wheelR: number;
  eye: Vector3;        // driver's eye, in pivot space (front of car is +x)
  lookAhead: Vector3;  // a point far ahead along the driver's view, in pivot space
  body: Object3D[];    // exterior parts to hide in the cockpit view if needed
  windshield: Object3D[];
  setPaint: (hex: string) => void;
  setReverse: (on: boolean) => void;
  length: number;
};

function plateTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f4f4ef"; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = "#111"; g.lineWidth = 6; g.strokeRect(6, 6, 500, 116);
  g.fillStyle = "#1d3f9a"; g.fillRect(12, 12, 46, 104);
  g.fillStyle = "#fff"; g.font = "700 26px system-ui, sans-serif"; g.textAlign = "center";
  g.fillText("IND", 35, 104);
  g.fillStyle = "#111"; g.font = '800 70px "Atkinson Hyperlegible", system-ui, sans-serif';
  g.fillText("TN 59 VP 25", 285, 90);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.flipY = false;
  return t;
}

export async function loadHeroModel(url: string, dashboard: CanvasTexture, onProgress?: (p: number) => void): Promise<HeroModel> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  // A page can ship the model inline as base64 (used for the single file preview)
  const inline = (window as unknown as { __HERO_GLB__?: string }).__HERO_GLB__;
  const gltf = inline
    ? await loader.parseAsync(Uint8Array.from(atob(inline), (c) => c.charCodeAt(0)).buffer, "")
    : await loader.loadAsync(url, (e) => { if (e.total) onProgress?.(e.loaded / e.total); });
  const root = gltf.scene;

  // Markers placed in the model's own (Z up, front toward -Y) space, read back later
  const modelSpace = root.getObjectByName("BodyUnderside") ?? root;
  const eyeMark = new Object3D();
  eyeMark.position.set(0, -0.78, 0.96);
  const aheadMark = new Object3D();
  aheadMark.position.set(0, -40, 0.75);
  modelSpace.add(eyeMark, aheadMark);

  const paints: MeshPhysicalMaterial[] = [];
  const plate = plateTexture();
  const seen = new Set<Material>();
  const isLogo = (t: Texture | null) => !!t && !!t.image && t.image.width === 512 && t.image.height === 128;

  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.castShadow = true;
    o.receiveShadow = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats as MeshStandardMaterial[]) {
      if (seen.has(m)) continue;
      seen.add(m);
      const name = m.name || "";
      if (isLogo(m.emissiveMap)) { m.emissiveMap = null; m.emissive = new Color(0, 0, 0); }
      if (name === "License") {
        const old = m.map;
        plate.offset.copy(old?.offset ?? plate.offset);
        plate.repeat.copy(old?.repeat ?? plate.repeat);
        plate.rotation = old?.rotation ?? 0;
        m.map = plate;
      } else if (isLogo(m.map)) {
        m.map = null;
      }
      if (name === "Dashboard") {
        const old = m.emissiveMap;
        dashboard.flipY = false;
        if (old) { dashboard.offset.copy(old.offset); dashboard.repeat.copy(old.repeat); dashboard.rotation = old.rotation; }
        m.emissiveMap = dashboard;
        m.emissive = new Color(1, 1, 1);
        m.emissiveIntensity = 1.6;
      }
      if (name.startsWith("Paint 1")) paints.push(m as MeshPhysicalMaterial);
      if (name.startsWith("Interior 3")) { m.color.set("#2b2730"); }
      if (name === "Interior 2") { m.color.set("#5a3a22"); }
      if (name === "Headlight") { m.emissive = new Color("#e6efff"); m.emissiveIntensity = 6; }
      if (name === "Brakelight") { m.emissive = new Color("#ff2236"); m.emissiveIntensity = 4; }
      m.envMapIntensity = 1;
      m.needsUpdate = true;
    }
  });

  // Orient: model front points to +z after loading; we drive toward +x
  root.rotation.y = Math.PI / 2;
  const pivot = new Group();
  pivot.add(root);
  pivot.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root);
  root.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
  pivot.updateMatrixWorld(true);

  const eye = pivot.worldToLocal(eyeMark.getWorldPosition(new Vector3()));
  const lookAhead = pivot.worldToLocal(aheadMark.getWorldPosition(new Vector3()));

  const wheels = ["WheelFrontL", "WheelFrontR", "WheelRearL", "WheelRearR"]
    .map((n) => root.getObjectByName(n))
    .filter((w): w is Object3D => !!w);

  const body = ["BodyHood", "BodyRoofPanel", "BodyPillars", "BodyRearPanelsColor1"]
    .map((n) => root.getObjectByName(n))
    .filter((w): w is Object3D => !!w);

  const windshield = ["BodyWindshield"].map((n) => root.getObjectByName(n)).filter((w): w is Object3D => !!w);

  const setPaint = (hex: string) => paints.forEach((p) => p.color.set(hex));
  setPaint("#e9a23b");

  // Reverse lamps: two small white lights low on the tail
  const size = new Box3().setFromObject(root);
  const revMat = new MeshBasicMaterial({ color: "#26262b", toneMapped: false });
  for (const z of [-.34, .34]) {
    const lamp = new Mesh(new BoxGeometry(.03, .035, .16), revMat);
    lamp.position.set(size.min.x + .05, .47, z);
    pivot.add(lamp);
  }
  const setReverse = (on: boolean) => { revMat.color.set(on ? "#ffffff" : "#26262b").multiplyScalar(on ? 5 : 1); };

  return { pivot, wheels, wheelR: .38, eye, lookAhead, body, windshield, setPaint, setReverse, length: size.max.x - size.min.x };
}
