import {
  Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, MeshBasicMaterial, CylinderGeometry, SphereGeometry, BoxGeometry,
  TorusGeometry, CapsuleGeometry, PlaneGeometry, Vector3, Quaternion, Color, Object3D, Texture, Material,
} from "three";
import { makeWheel, addGroundFx } from "./loft";

/*
  A street bike modelled from simple parts. Local axes: +x is the front, +y is up.
*/

const UP = new Vector3(0, 1, 0);
function tube(a: [number, number, number], b: [number, number, number], r: number, mat: Material, capsule = false) {
  const va = new Vector3(...a), vb = new Vector3(...b);
  const len = va.distanceTo(vb);
  const m = new Mesh(capsule ? new CapsuleGeometry(r, len, 4, 10) : new CylinderGeometry(r, r, len, 10), mat);
  m.position.copy(va).add(vb).multiplyScalar(.5);
  m.quaternion.copy(new Quaternion().setFromUnitVectors(UP, vb.clone().sub(va).normalize()));
  return m;
}
function blob(pos: [number, number, number], scale: [number, number, number], mat: Material, rotZ = 0) {
  const m = new Mesh(new SphereGeometry(1, 20, 14), mat);
  m.position.set(...pos);
  m.scale.set(...scale);
  m.rotation.z = rotZ;
  return m;
}

export type Bike = {
  group: Group; wheels: Object3D[]; r: number; length: number; speed: number;
  rider: Group; display: Mesh; indicators: MeshBasicMaterial;
  setPaint: (hex: string) => void;
};

export function buildBike(color: string, glow: Texture | null, displayTex?: Texture): Bike {
  const group = new Group();
  const paint = new MeshPhysicalMaterial({ color, metalness: .6, roughness: .3, clearcoat: 1, clearcoatRoughness: .06 });
  const frame = new MeshStandardMaterial({ color: "#17171c", metalness: .7, roughness: .45 });
  const engine = new MeshStandardMaterial({ color: "#4a4d55", metalness: .9, roughness: .38 });
  const chrome = new MeshStandardMaterial({ color: "#d9dce3", metalness: 1, roughness: .16 });
  const gold = new MeshStandardMaterial({ color: "#c9a24a", metalness: 1, roughness: .25 });
  const seat = new MeshStandardMaterial({ color: "#0d0d10", roughness: .92 });
  const head = new MeshBasicMaterial({ color: new Color("#e4ecff").multiplyScalar(5), toneMapped: false });
  const tail = new MeshBasicMaterial({ color: new Color("#ff1a2e").multiplyScalar(4), toneMapped: false });
  const indicators = new MeshBasicMaterial({ color: "#3a2a10", toneMapped: false });

  const R = .31, AX = .7;
  const wheels: Object3D[] = [];
  const front = makeWheel(R, .11, 5, 0); front.position.set(AX, R, 0);
  const rear = makeWheel(R, .16, 5, 0); rear.position.set(-AX, R, 0);
  // front brake: a drilled look disc and a red caliper on the fork
  const caliperMat = new MeshStandardMaterial({ color: "#d8342c", metalness: .3, roughness: .4 });
  const discMat = new MeshStandardMaterial({ color: "#a7aab3", metalness: 1, roughness: .28 });
  const fdisc = new Mesh(new CylinderGeometry(.17, .17, .008, 32), discMat); fdisc.rotation.x = Math.PI / 2; fdisc.position.set(AX, R, -.075); group.add(fdisc);
  const cal = new Mesh(new BoxGeometry(.09, .05, .04), caliperMat); cal.position.set(AX - .05, R + .13, -.09); cal.rotation.z = .5; group.add(cal);
  group.add(front, rear); wheels.push(front, rear);

  // Fork, clamp, bars
  for (const z of [-.075, .075]) {
    group.add(tube([AX, R, z], [.56, .62, z], .032, gold), tube([.56, .62, z], [.41, .97, z], .022, chrome));
  }
  const clamp = new Mesh(new BoxGeometry(.07, .035, .21), frame); clamp.position.set(.41, .975, 0); clamp.rotation.z = -.4; group.add(clamp);
  group.add(tube([.37, 1.045, -.33], [.37, 1.045, .33], .013, frame));
  for (const z of [-1, 1]) {
    group.add(tube([.37, 1.045, z * .25], [.37, 1.045, z * .36], .02, seat));
    group.add(tube([.39, .985, z * .06], [.37, 1.045, z * .1], .012, frame));
    group.add(tube([.37, 1.045, z * .24], [.35, 1.19, z * .32], .006, frame));
    group.add(blob([.345, 1.2, z * .33], [.012, .04, .065], frame));
    // indicators, front and rear
    group.add(blob([.47, .9, z * .15], [.025, .018, .03], indicators), blob([-.74, .8, z * .12], [.025, .018, .03], indicators));
    // foot pegs
    group.add(tube([-.2, .4, z * .12], [-.2, .4, z * .22], .012, frame));
    // swingarm
    group.add(tube([-.16, .43, z * .1], [-AX, R, z * .1], .024, frame));
    // subframe
    group.add(tube([-.08, .72, z * .08], [-.66, .87, z * .07], .014, frame));
    // trellis
    group.add(tube([.4, .93, z * .04], [-.14, .6, z * .11], .017, frame), tube([.4, .93, z * .04], [-.1, .76, z * .1], .015, frame), tube([.16, .78, z * .1], [.02, .58, z * .11], .012, frame));
  }

  // Headlight and a small screen for the rider
  const lamp = new Mesh(new CylinderGeometry(.088, .07, .1, 20), frame);
  lamp.rotation.z = Math.PI / 2; lamp.position.set(.5, .9, 0); group.add(lamp);
  const lens = new Mesh(new CylinderGeometry(.075, .075, .01, 20), head);
  lens.rotation.z = Math.PI / 2; lens.position.set(.553, .9, 0); group.add(lens);
  const drl = new Mesh(new TorusGeometry(.079, .008, 8, 32), head); drl.rotation.y = Math.PI / 2; drl.position.set(.556, .9, 0); group.add(drl);
  const display = new Mesh(new PlaneGeometry(.2, .0625), new MeshBasicMaterial({ map: displayTex ?? null, color: displayTex ? "#ffffff" : "#0a0a12", toneMapped: false }));
  display.position.set(.4, 1.075, 0); display.rotation.set(0, -Math.PI / 2, 0); display.rotateX(-.5); group.add(display);
  const bezel = new Mesh(new BoxGeometry(.02, .08, .22), frame); bezel.position.set(.412, 1.07, 0); bezel.rotation.z = -.5; group.add(bezel);

  // Front mudguard
  const guard = new Mesh(new TorusGeometry(R + .03, .045, 8, 18, 1.75), paint);
  guard.scale.z = 1.35; guard.rotation.z = .45; guard.position.set(AX, R, 0); group.add(guard);

  // Tank, seat, tail
  group.add(blob([.09, .875, 0], [.27, .125, .15], paint, -.1));
  group.add(blob([.25, .8, 0], [.14, .1, .13], paint, -.5));
  group.add(blob([-.31, .825, 0], [.29, .05, .125], seat, .1));
  group.add(blob([-.56, .865, 0], [.2, .065, .1], paint, .26));
  const tl = new Mesh(new BoxGeometry(.02, .03, .1), tail); tl.position.set(-.75, .875, 0); group.add(tl);

  // Engine: rounded crankcase, two finned cylinders leaning forward, polished side covers
  group.add(blob([.04, .43, 0], [.2, .13, .13], engine));
  for (const zc of [-.06, .06]) {
    group.add(tube([.06, .5, zc], [.2, .72, zc], .055, engine));
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const fin = new Mesh(new CylinderGeometry(.075, .075, .012, 18), engine);
      fin.position.set(.08 + t * .11, .53 + t * .17, zc);
      fin.rotation.z = -.68;
      group.add(fin);
    }
    group.add(tube([.2, .72, zc], [.23, .76, zc], .065, chrome));
  }
  for (const z of [-1, 1]) {
    const cover = new Mesh(new CylinderGeometry(.1, .1, .03, 24), chrome);
    cover.rotation.x = Math.PI / 2; cover.position.set(-.03, .42, z * .135); group.add(cover);
    const inner = new Mesh(new CylinderGeometry(.06, .06, .034, 20), frame);
    inner.rotation.x = Math.PI / 2; inner.position.set(-.03, .42, z * .137); group.add(inner);
  }
  const rad = new Mesh(new BoxGeometry(.03, .2, .26), frame); rad.position.set(.33, .6, 0); rad.rotation.z = -.25; group.add(rad);
  const belly = blob([.06, .3, 0], [.24, .05, .12], frame); group.add(belly);

  // Rear shock, exhaust, sprocket, plate
  group.add(tube([-.24, .48, 0], [-.3, .76, 0], .03, gold));
  group.add(tube([.2, .52, .1], [.12, .3, .13], .022, chrome), tube([.12, .3, .13], [-.3, .31, .16], .022, chrome));
  group.add(tube([-.3, .32, .17], [-.72, .5, .19], .055, engine, true));
  const tip = tube([-.72, .5, .19], [-.78, .525, .19], .04, chrome); group.add(tip);
  const sprocket = new Mesh(new CylinderGeometry(.1, .1, .012, 20), engine); sprocket.rotation.x = Math.PI / 2; sprocket.position.set(-AX, R, -.1); group.add(sprocket);
  group.add(tube([-AX, R + .1, -.1], [-.03, .46, -.1], .008, frame), tube([-AX, R - .1, -.1], [-.03, .38, -.1], .008, frame));
  group.add(tube([-.6, .83, 0], [-.86, .62, 0], .018, frame));
  const plate = new Mesh(new PlaneGeometry(.2, .12), new MeshStandardMaterial({ color: "#f2f2ec", roughness: .5 }));
  plate.position.set(-.875, .6, 0); plate.rotation.set(0, -Math.PI / 2, 0); plate.rotateX(-.3); group.add(plate);

  // Rider
  const rider = new Group();
  const suit = new MeshStandardMaterial({ color: "#1b1b22", roughness: .75 });
  const visor = new MeshPhysicalMaterial({ color: "#05070d", metalness: .8, roughness: .05, clearcoat: 1 });
  rider.add(tube([-.34, 1.0, 0], [-.02, 1.33, 0], .12, suit, true));
  rider.add(blob([.02, 1.5, 0], [.135, .135, .125], paint));
  rider.add(blob([.075, 1.49, 0], [.095, .075, .105], visor, -.2));
  for (const z of [-1, 1]) {
    rider.add(tube([-.03, 1.34, z * .17], [.17, 1.17, z * .27], .045, suit, true), tube([.17, 1.17, z * .27], [.35, 1.06, z * .31], .04, suit, true));
    rider.add(tube([-.34, .97, z * .1], [.03, .8, z * .2], .065, suit, true), tube([.03, .8, z * .2], [-.18, .43, z * .2], .05, suit, true));
    const boot = new Mesh(new BoxGeometry(.2, .07, .08), seat); boot.position.set(-.14, .4, z * .2); rider.add(boot);
  }
  group.add(rider);

  if (glow) addGroundFx(group, glow, 2.0, .5, .9, -.9);
  group.traverse((o) => { if (o instanceof Mesh && (o.material as Material).type !== "MeshBasicMaterial") o.castShadow = true; });

  return { group, wheels, r: R, length: 2.05, speed: 0, rider, display, indicators, setPaint: (hex) => paint.color.set(hex) };
}
