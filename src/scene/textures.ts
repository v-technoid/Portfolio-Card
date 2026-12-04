import { CanvasTexture, SRGBColorSpace, RepeatWrapping, Texture } from "three";

const DISPLAY = '"Unbounded", system-ui, sans-serif';
const BODY = '"Atkinson Hyperlegible", system-ui, sans-serif';

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

function tex(c: HTMLCanvasElement, srgb = true): CanvasTexture {
  const t = new CanvasTexture(c);
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Soft round glow, used for light pools on the road and headlight spill. */
export function glowTexture(): Texture {
  const [c, g] = canvas(128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  // Upload premultiplied, so the colour channels fade too. alphaMap reads the green
  // channel, and without this the soft edge would become a hard disc.
  const t = tex(c, false);
  t.premultiplyAlpha = true;
  return t;
}

/** Asphalt with fine grain, tiled along the road. */
export function asphaltTexture(): Texture {
  const [c, g] = canvas(512, 512);
  g.fillStyle = "#1b1b22";
  g.fillRect(0, 0, 512, 512);
  const img = g.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 22;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n + 2;
  }
  g.putImageData(img, 0, 0);
  // faint tyre tracks
  g.fillStyle = "rgba(0,0,0,0.18)";
  for (const y of [96, 160, 352, 416]) g.fillRect(0, y, 512, 22);
  const t = tex(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Office tower windows: a random pattern of lit and dark panes. */
export function windowsTexture(): Texture {
  const [c, g] = canvas(256, 512);
  g.fillStyle = "#000";
  g.fillRect(0, 0, 256, 512);
  const warm = ["#ffcf7a", "#ffe2a8", "#fff1d6", "#9fd3ff"];
  for (let y = 8; y < 512; y += 16) {
    for (let x = 6; x < 256; x += 12) {
      if (Math.random() < 0.28) {
        g.fillStyle = warm[(Math.random() * warm.length) | 0];
        g.globalAlpha = 0.35 + Math.random() * 0.65;
        g.fillRect(x, y, 7, 9);
      }
    }
  }
  g.globalAlpha = 1;
  const t = tex(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Daytime facade: pale frames around blue glass panes, same layout as the windows. */
export function facadeTexture(): Texture {
  const [c, g] = canvas(256, 512);
  g.fillStyle = "#c9ced8"; g.fillRect(0, 0, 256, 512);
  for (let y = 8; y < 512; y += 16) {
    for (let x = 6; x < 256; x += 12) {
      const v = 70 + Math.random() * 40;
      g.fillStyle = `rgb(${v * .55}, ${v * .75}, ${v + 30})`;
      g.fillRect(x - 2, y - 3, 11, 13);
    }
  }
  const t = tex(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Green National Highway style sign. */
export function highwaySign(title: string, line: string, when: string): Texture {
  const [c, g] = canvas(1024, 512);
  g.fillStyle = "#0d6b3c";
  roundRect(g, 0, 0, 1024, 512, 40); g.fill();
  g.strokeStyle = "#f4f4f0"; g.lineWidth = 14;
  roundRect(g, 22, 22, 980, 468, 28); g.stroke();
  g.fillStyle = "#f4f4f0";
  g.font = `700 34px ${BODY}`;
  g.fillText(when.toUpperCase(), 64, 98);
  fitText(g, title, 64, 250, 896, 112, `800 ${"{size}"}px ${DISPLAY}`);
  g.font = `400 40px ${BODY}`;
  wrapText(g, line, 64, 330, 896, 50);
  // arrow
  g.beginPath(); g.moveTo(900, 70); g.lineTo(960, 110); g.lineTo(900, 150); g.lineWidth = 12; g.stroke();
  g.beginPath(); g.moveTo(840, 110); g.lineTo(955, 110); g.stroke();
  return tex(c);
}

/** Blue overhead sign for an achievement, like the ones on expressway gantries. */
export function gantrySign(kicker: string, title: string, line: string): Texture {
  const [c, g] = canvas(1280, 420);
  g.fillStyle = "#1a4fb0"; roundRect(g, 0, 0, 1280, 420, 34); g.fill();
  g.strokeStyle = "#f4f4f0"; g.lineWidth = 12; roundRect(g, 18, 18, 1244, 384, 24); g.stroke();
  g.fillStyle = "#ffd65a"; g.font = `700 40px ${BODY}`;
  g.fillText(kicker, 64, 104);
  g.fillStyle = "#ffffff";
  fitText(g, title, 64, 236, 1150, 118, `800 ${"{size}"}px ${DISPLAY}`);
  g.font = `400 44px ${BODY}`; g.fillStyle = "#e6eeff";
  fitText(g, line, 64, 330, 1150, 44, `400 ${"{size}"}px ${BODY}`);
  // down arrow, lane marker
  g.strokeStyle = "#ffffff"; g.lineWidth = 12; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath(); g.moveTo(1180, 60); g.lineTo(1180, 130); g.moveTo(1150, 104); g.lineTo(1180, 134); g.lineTo(1210, 104); g.stroke();
  return tex(c);
}

/** A word painted on the road surface, a little worn. */
export function roadWord(text: string): Texture {
  const [c, g] = canvas(512, 200);
  g.fillStyle = "#f1f1ea"; g.textAlign = "center"; g.textBaseline = "middle";
  let size = 150;
  do { g.font = `800 ${size}px ${DISPLAY}`; size -= 6; } while (g.measureText(text).width > 480 && size > 30);
  g.fillText(text, 256, 106);
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 900; i++) {
    g.globalAlpha = Math.random() * .5;
    g.fillRect(Math.random() * 512, Math.random() * 200, 1 + Math.random() * 5, 1 + Math.random() * 2);
  }
  g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  return tex(c);
}

export type PosterKind = "corpus" | "chalkline" | "screen" | "rx";

/** Big screens on the project carousel. Each one gets its own small illustration. */
export function projectPoster(kind: PosterKind, name: string, tagline: string, url: string): Texture {
  const W = 1280, H = 720;
  const [c, g] = canvas(W, H);
  const hues: Record<PosterKind, [string, string]> = { corpus: ["#0f2a22", "#35d39a"], chalkline: ["#1c1a33", "#ffd65a"], screen: ["#2a1020", "#ff5d8f"], rx: ["#101f38", "#6fb6ff"] };
  const [bg, hue] = hues[kind];
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, "#0b0a16"); grad.addColorStop(1, bg);
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  // soft glow behind the illustration
  const rg = g.createRadialGradient(930, 330, 20, 930, 330, 420);
  rg.addColorStop(0, hue + "55"); rg.addColorStop(1, hue + "00");
  g.fillStyle = rg; g.fillRect(0, 0, W, H);

  g.lineCap = "round"; g.lineJoin = "round";
  const X = 700, Y = 130; // illustration box origin (500 x 420)
  if (kind === "corpus") {
    // net worth climbing, with stacked holdings underneath
    const pts = [0, 60, 40, 110, 95, 160, 150, 230, 300, 370].map((v, i) => [X + i * 52, Y + 400 - v] as const);
    g.beginPath(); g.moveTo(pts[0][0], Y + 400);
    pts.forEach(([x, y]) => g.lineTo(x, y));
    g.lineTo(pts[pts.length - 1][0], Y + 400); g.closePath();
    const ag = g.createLinearGradient(0, Y, 0, Y + 400); ag.addColorStop(0, hue + "aa"); ag.addColorStop(1, hue + "08");
    g.fillStyle = ag; g.fill();
    g.strokeStyle = hue; g.lineWidth = 10; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    const last = pts[pts.length - 1];
    g.fillStyle = "#fff"; g.beginPath(); g.arc(last[0], last[1], 16, 0, Math.PI * 2); g.fill();
    g.fillStyle = hue; g.font = `800 150px system-ui, sans-serif`; g.fillText("₹", X + 20, Y + 150);
    ["PPF", "Funds", "Gold", "Stocks"].forEach((t, i) => {
      g.fillStyle = "#ffffff18"; roundRect(g, X + i * 124, Y + 430, 112, 54, 12); g.fill();
      g.fillStyle = "#e9fff6"; g.font = `700 26px ${BODY}`; g.fillText(t, X + i * 124 + 18, Y + 466);
    });
  } else if (kind === "chalkline") {
    g.strokeStyle = "#f4f1e6"; g.lineWidth = 7; g.fillStyle = "#ffffff10";
    const node = (x: number, y: number, w: number, h: number, t: string, fill?: string) => {
      roundRect(g, x, y, w, h, 16); g.fillStyle = fill ?? "#ffffff10"; g.fill(); g.stroke();
      g.fillStyle = fill ? "#1c1a33" : "#f4f1e6"; g.font = `700 28px ${BODY}`; g.textAlign = "center"; g.fillText(t, x + w / 2, y + h / 2 + 10); g.textAlign = "left";
    };
    const arrow = (x1: number, y1: number, x2: number, y2: number) => {
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      const a = Math.atan2(y2 - y1, x2 - x1);
      g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 - 18 * Math.cos(a - .5), y2 - 18 * Math.sin(a - .5)); g.moveTo(x2, y2); g.lineTo(x2 - 18 * Math.cos(a + .5), y2 - 18 * Math.sin(a + .5)); g.stroke();
    };
    node(X + 150, Y, 200, 70, "Start", hue);
    arrow(X + 250, Y + 70, X + 250, Y + 130);
    g.beginPath(); g.moveTo(X + 250, Y + 135); g.lineTo(X + 370, Y + 205); g.lineTo(X + 250, Y + 275); g.lineTo(X + 130, Y + 205); g.closePath(); g.fillStyle = "#ffffff10"; g.fill(); g.stroke();
    g.fillStyle = "#f4f1e6"; g.font = `700 28px ${BODY}`; g.textAlign = "center"; g.fillText("Code?", X + 250, Y + 215); g.textAlign = "left";
    arrow(X + 130, Y + 205, X + 60, Y + 205); arrow(X + 60, Y + 205, X + 60, Y + 330);
    arrow(X + 370, Y + 205, X + 440, Y + 205); arrow(X + 440, Y + 205, X + 440, Y + 330);
    node(X - 40, Y + 335, 200, 70, "Draw");
    node(X + 340, Y + 335, 200, 70, "Import");
  } else if (kind === "screen") {
    g.strokeStyle = "#ffffffcc"; g.lineWidth = 7;
    roundRect(g, X, Y, 500, 290, 22); g.fillStyle = "#ffffff0d"; g.fill(); g.stroke();
    g.fillStyle = hue; g.beginPath(); g.arc(X + 44, Y + 44, 16, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#fff"; g.font = `700 28px ${BODY}`; g.fillText("REC 00:42", X + 74, Y + 54);
    g.fillStyle = "#ffffff22"; roundRect(g, X + 150, Y + 110, 200, 120, 14); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.moveTo(X + 232, Y + 140); g.lineTo(X + 282, Y + 170); g.lineTo(X + 232, Y + 200); g.closePath(); g.fill();
    // timeline with clips and a waveform
    [[0, 150], [160, 110], [280, 220]].forEach(([x, w], i) => { g.fillStyle = i === 1 ? hue : "#ffffff30"; roundRect(g, X + x, Y + 320, w - 10, 44, 10); g.fill(); });
    g.strokeStyle = hue; g.lineWidth = 5; g.beginPath();
    for (let i = 0; i < 60; i++) { const x = X + i * 8.4, h = 6 + Math.abs(Math.sin(i * .7) * Math.cos(i * .23)) * 26; g.moveTo(x, Y + 404 - h); g.lineTo(x, Y + 404 + h); }
    g.stroke();
  } else {
    // messy handwriting on the left turns into clean lines on the right
    g.strokeStyle = "#ffffffaa"; g.lineWidth = 6;
    for (let r = 0; r < 4; r++) {
      g.beginPath();
      for (let i = 0; i <= 40; i++) { const x = X + i * 4.6, y = Y + 40 + r * 62 + Math.sin(i * (1.1 + r * .37)) * 14 + Math.cos(i * .5 + r) * 7; i ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
    g.strokeStyle = hue; g.lineWidth = 9; g.beginPath(); g.moveTo(X + 205, Y + 135); g.lineTo(X + 265, Y + 135); g.moveTo(X + 245, Y + 115); g.lineTo(X + 268, Y + 135); g.lineTo(X + 245, Y + 155); g.stroke();
    ["Paracetamol 500 mg", "After food", "Twice a day"].forEach((t, i) => {
      g.fillStyle = "#ffffff14"; roundRect(g, X + 285, Y + 20 + i * 78, 250, 60, 12); g.fill();
      g.fillStyle = "#eef6ff"; g.font = `700 25px ${BODY}`; g.fillText(t, X + 302, Y + 58 + i * 78);
    });
    // reminder bell
    g.fillStyle = hue; g.beginPath(); g.arc(X + 120, Y + 360, 44, Math.PI, 0); g.lineTo(X + 176, Y + 404); g.lineTo(X + 64, Y + 404); g.closePath(); g.fill();
    g.beginPath(); g.arc(X + 120, Y + 416, 12, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#eef6ff"; g.font = `700 30px ${BODY}`; g.fillText("Reminder sent, 8:00 pm", X + 200, Y + 392);
  }

  // text block
  g.fillStyle = hue; g.fillRect(70, 150, 90, 10);
  g.fillStyle = "#ffffff";
  fitText(g, name, 70, 300, 600, 120, `800 ${"{size}"}px ${DISPLAY}`, 2);
  g.fillStyle = "#d8d4f2"; g.font = `400 40px ${BODY}`;
  wrapText(g, tagline, 70, 380, 580, 52);
  g.fillStyle = hue; g.font = `700 36px ${BODY}`;
  g.fillText(url, 70, 620);
  return tex(c);
}

/** A simple rectangular rider or driver display (bike screen, city car screen). */
export function makeCluster() {
  const [c, g] = canvas(1024, 320);
  const t = tex(c);
  const draw = (speed: number, time: string, line: string, gear: string) => {
    g.fillStyle = "#06050d"; g.fillRect(0, 0, 1024, 320);
    const gr = g.createLinearGradient(0, 0, 1024, 0);
    gr.addColorStop(0, "#6a4cff"); gr.addColorStop(.55, "#e0489f"); gr.addColorStop(1, "#ffc04d");
    g.fillStyle = gr; g.fillRect(0, 0, 1024, 8);
    g.fillStyle = "#f5f3ff"; g.textAlign = "left"; g.font = `800 170px ${DISPLAY}`;
    g.fillText(String(Math.round(speed)), 40, 216);
    g.font = `700 40px ${BODY}`; g.fillStyle = "#b8b2e6"; g.fillText("km/h", 44, 280);
    g.fillStyle = "#ffc04d"; g.font = `800 90px ${DISPLAY}`; g.fillText(gear, 420, 200);
    g.fillStyle = "#b8b2e6"; g.font = `700 34px ${BODY}`; g.fillText("Destination", 580, 96);
    g.fillStyle = "#f5f3ff"; g.font = `800 62px ${DISPLAY}`; g.fillText("Let's talk", 580, 170);
    g.fillStyle = "#ffc04d"; g.font = `700 36px ${BODY}`; g.fillText(line, 580, 226);
    g.fillStyle = "#b8b2e6"; g.font = `700 32px ${BODY}`; g.fillText(`${time}  Madurai`, 580, 280);
    t.needsUpdate = true;
  };
  draw(0, "", "", "P");
  return { texture: t, draw };
}

/**
 * The car's driver display. Drawn into the same trapezoid layout as the model's
 * dashboard texture (2048 x 512), redrawn a few times a second in the cockpit.
 */
export function makeDashboard() {
  const [c, g] = canvas(2048, 512);
  const t = tex(c);
  const heat = (x0: number, x1: number) => {
    const gr = g.createLinearGradient(x0, 0, x1, 0);
    gr.addColorStop(0, "#6a4cff"); gr.addColorStop(.55, "#e0489f"); gr.addColorStop(1, "#ffc04d");
    return gr;
  };
  const draw = (speed: number, time: string, chapter: string) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, 2048, 512);
    // panel outline
    g.beginPath();
    g.moveTo(300, 34); g.lineTo(1748, 34); g.lineTo(1968, 468); g.lineTo(76, 468); g.closePath();
    g.fillStyle = "#06050d"; g.fill();
    g.lineWidth = 6; g.strokeStyle = heat(76, 1968); g.stroke();

    // speed
    const k = Math.min(speed / 180, 1);
    const segs = 18;
    for (let i = 0; i < segs; i++) {
      g.fillStyle = i / segs < k ? heat(330, 900) : "#1d1936";
      g.fillRect(340 + i * 31, 396, 22, 30);
    }
    g.fillStyle = "#f5f3ff"; g.textAlign = "left";
    g.font = `800 230px ${DISPLAY}`;
    g.fillText(String(Math.round(speed)).padStart(2, " "), 330, 330);
    g.font = `700 52px ${BODY}`; g.fillStyle = "#b8b2e6";
    g.fillText("km/h", 880, 330);

    // gear and time, small, along the top edge
    g.fillStyle = "#ffc04d"; g.font = `800 52px ${DISPLAY}`;
    g.fillText("D", 360, 130);
    g.textAlign = "right";
    g.fillStyle = "#d9d4ff"; g.font = `700 44px ${BODY}`;
    g.fillText(`${time}  Madurai`, 1700, 122);
    g.textAlign = "left";

    // navigation
    const nx = 1010;
    g.strokeStyle = "#2a2550"; g.lineWidth = 26; g.lineCap = "round";
    g.beginPath(); g.moveTo(nx, 430); g.bezierCurveTo(nx + 10, 320, nx + 150, 280, nx + 170, 170); g.stroke();
    g.strokeStyle = heat(nx, nx + 200); g.lineWidth = 12;
    g.beginPath(); g.moveTo(nx, 430); g.bezierCurveTo(nx + 10, 320, nx + 150, 280, nx + 170, 170); g.stroke();
    g.fillStyle = "#ffc04d"; g.beginPath(); g.arc(nx + 170, 158, 22, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#b8b2e6"; g.font = `700 40px ${BODY}`;
    g.fillText("Destination", nx + 240, 222);
    g.fillStyle = "#f5f3ff"; g.font = `800 62px ${DISPLAY}`;
    g.fillText("Let's talk", nx + 240, 296);
    g.fillStyle = "#ffc04d"; g.font = `700 40px ${BODY}`;
    g.fillText(chapter, nx + 240, 356);
    t.needsUpdate = true;
  };
  draw(0, "", "");
  return { texture: t, draw };
}

/** Head up display projected on the windscreen: contact details floating over the road. */
export function hudTexture(): Texture {
  const [c, g] = canvas(1024, 400);
  g.clearRect(0, 0, 1024, 400);
  g.textAlign = "center";
  g.shadowColor = "rgba(255,190,90,0.7)"; g.shadowBlur = 18;
  g.strokeStyle = "#ffcf7a"; g.lineWidth = 10; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath(); g.moveTo(512, 110); g.lineTo(512, 40); g.moveTo(480, 70); g.lineTo(512, 36); g.lineTo(544, 70); g.stroke();
  g.fillStyle = "#ffe2ad"; g.font = `700 34px ${BODY}`;
  g.fillText("You have arrived", 512, 168);
  g.fillStyle = "#ffffff"; g.font = `800 92px ${DISPLAY}`;
  g.fillText("Let's talk", 512, 262);
  g.fillStyle = "#ffcf7a"; g.font = `700 44px ${BODY}`;
  g.fillText("pl.vishnuppriyan@gmail.com", 512, 330);
  return tex(c);
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, size: number, font: string, maxLines = 1) {
  let s = size;
  const lines = () => {
    if (maxLines === 1) return [text];
    const words = text.split(" "); const out: string[] = []; let cur = "";
    for (const w of words) {
      const test = cur ? cur + " " + w : w;
      if (g.measureText(test).width > maxW && cur) { out.push(cur); cur = w; } else cur = test;
    }
    out.push(cur);
    return out;
  };
  let ls: string[];
  do {
    g.font = font.replace("{size}", String(s));
    ls = lines();
    if (ls.length <= maxLines && ls.every((l) => g.measureText(l).width <= maxW)) break;
    s -= 4;
  } while (s > 24);
  const lh = s * 1.05;
  const top = y - (ls.length - 1) * lh;
  ls.forEach((l, i) => g.fillText(l, x, top + i * lh));
}

function wrapText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lh: number) {
  const words = text.split(" "); let line = ""; let yy = y;
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (g.measureText(test).width > maxW && line) { g.fillText(line, x, yy); line = w; yy += lh; } else line = test;
  }
  g.fillText(line, x, yy);
}
