import { STOPS, SECTION_COLOR, RING, Token } from "./city";

/*
  The map in the corner. North is up. Tap a stop on it to set it as your destination.
  "Big" mode shows the whole city with names.
*/

const SPAN = 182; // metres from the centre to the edge of the map

export class Minimap {
  private g: CanvasRenderingContext2D;
  big = false;

  constructor(private canvas: HTMLCanvasElement, private tokens: Token[]) {
    this.g = canvas.getContext("2d")!;
  }

  private size() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    return { w, h, dpr };
  }

  /** World point to canvas pixel. */
  private map(x: number, z: number, w: number, h: number) {
    const s = Math.min(w, h) / 2 / SPAN;
    return [w / 2 + x * s, h / 2 + z * s, s] as const;
  }

  draw(px: number, pz: number, ph: number, target: string | null, visited: Set<string>) {
    const { w, h, dpr } = this.size();
    const g = this.g;
    g.clearRect(0, 0, w, h);
    const [cx, cy, s] = this.map(0, 0, w, h);

    // roads
    g.strokeStyle = "rgba(255,255,255,.22)";
    g.lineCap = "round";
    g.lineWidth = Math.max(2, 13 * s);
    g.beginPath(); g.arc(cx, cy, RING.r * s, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.moveTo(cx - RING.r * s, cy); g.lineTo(cx + RING.r * s, cy); g.moveTo(cx, cy - RING.r * s); g.lineTo(cx, cy + (RING.r + 30) * s); g.stroke();
    g.fillStyle = "rgba(255,255,255,.22)";
    g.beginPath(); g.arc(cx, cy, 17 * s, 0, Math.PI * 2); g.fill();

    // route line to the destination
    const t = STOPS.find((p) => p.id === target);
    if (t) {
      const [tx, ty] = this.map(t.x, t.z, w, h), [ax, ay] = this.map(px, pz, w, h);
      g.strokeStyle = "rgba(244,185,66,.85)"; g.lineWidth = 2.5 * dpr; g.setLineDash([5 * dpr, 5 * dpr]);
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(tx, ty); g.stroke(); g.setLineDash([]);
    }

    // skill tokens still out there
    g.fillStyle = "#f4b942";
    for (const k of this.tokens) if (!k.found) {
      const [x, y] = this.map(k.x, k.z, w, h);
      g.beginPath(); g.moveTo(x, y - 3.2 * dpr); g.lineTo(x + 3.2 * dpr, y); g.lineTo(x, y + 3.2 * dpr); g.lineTo(x - 3.2 * dpr, y); g.closePath(); g.fill();
    }

    // stops
    g.font = `700 ${11 * dpr}px "Atkinson Hyperlegible", system-ui, sans-serif`;
    g.textBaseline = "middle";
    for (const p of STOPS) {
      const [x, y] = this.map(p.x, p.z, w, h);
      const r = (p.id === target ? 6.5 : 5) * dpr;
      g.fillStyle = visited.has(p.id) ? "rgba(255,255,255,.35)" : SECTION_COLOR[p.section];
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      if (p.id === target) { g.strokeStyle = "#fff"; g.lineWidth = 2 * dpr; g.stroke(); }
      if (visited.has(p.id)) {
        g.strokeStyle = "#0c0a1c"; g.lineWidth = 1.8 * dpr;
        g.beginPath(); g.moveTo(x - 2.4 * dpr, y); g.lineTo(x - .6 * dpr, y + 2 * dpr); g.lineTo(x + 2.6 * dpr, y - 2 * dpr); g.stroke();
      }
      if (this.big) {
        g.fillStyle = "rgba(243,240,255,.92)";
        if (Math.abs(p.z) < 5) {
          // stops along the east-west avenue sit close together: slant their names
          g.save(); g.translate(x, y); g.rotate(-.75); g.textAlign = "left";
          g.fillText(p.title, 9 * dpr, 0); g.restore();
        } else {
          const left = p.x < -5 || (Math.abs(p.x) < 5 && p.z > 100);
          g.textAlign = left ? "right" : "left";
          g.fillText(p.title, x + (left ? -10 : 10) * dpr, y);
        }
      }
    }

    // you
    const [ax, ay] = this.map(px, pz, w, h);
    g.save();
    g.translate(ax, ay);
    g.rotate(-ph);
    g.fillStyle = "#ffffff"; g.strokeStyle = "#0c0a1c"; g.lineWidth = 2 * dpr;
    g.beginPath(); g.moveTo(9 * dpr, 0); g.lineTo(-6 * dpr, 6 * dpr); g.lineTo(-3 * dpr, 0); g.lineTo(-6 * dpr, -6 * dpr); g.closePath();
    g.fill(); g.stroke();
    g.restore();
  }

  /** Which stop is under this screen point, if any. */
  pick(clientX: number, clientY: number) {
    const r = this.canvas.getBoundingClientRect();
    const { w, h } = this.size();
    const x = (clientX - r.left) * (w / r.width), y = (clientY - r.top) * (h / r.height);
    let best: string | null = null, bestD = (this.big ? 26 : 18) * (w / r.width);
    for (const p of STOPS) {
      const [sx, sy] = this.map(p.x, p.z, w, h);
      const d = Math.hypot(sx - x, sy - y);
      if (d < bestD) { bestD = d; best = p.id; }
    }
    return best;
  }
}
