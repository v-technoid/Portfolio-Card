/*
  Keyboard and touch controls.
  Keyboard: WASD or arrow keys to drive, Space to brake, H horn, C camera, M map, R reset, ? help.
  Touch: a joystick in the bottom left. Push up to drive, down to reverse, sideways to steer.
*/

export type Action = "horn" | "camera" | "map" | "reset" | "help";

const typing = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export class Input {
  enabled = false;
  touched = false;          // true once the person has used any control
  usingTouch = false;
  private keys = new Set<string>();
  private stick = { x: 0, y: 0, id: -1 };

  constructor(stickEl: HTMLElement, knob: HTMLElement, onAction: (a: Action) => void) {
    addEventListener("keydown", (e) => {
      if (!this.enabled || typing(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " ", "w", "a", "s", "d"].includes(k)) {
        e.preventDefault();
        this.keys.add(k);
        this.touched = true;
      }
      if (e.repeat) return;
      if (k === "h") onAction("horn");
      if (k === "c") onAction("camera");
      if (k === "m") onAction("map");
      if (k === "r") onAction("reset");
      if (k === "?" || k === "/") onAction("help");
    });
    addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener("blur", () => this.keys.clear());

    // Joystick
    const R = 46;
    const set = (cx: number, cy: number) => {
      const r = stickEl.getBoundingClientRect();
      let dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
      const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      this.stick.x = dx / R; this.stick.y = dy / R;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    stickEl.addEventListener("pointerdown", (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.stick.id = e.pointerId;
      stickEl.setPointerCapture(e.pointerId);
      stickEl.classList.add("is-active");
      this.touched = this.usingTouch = true;
      set(e.clientX, e.clientY);
    });
    stickEl.addEventListener("pointermove", (e) => { if (e.pointerId === this.stick.id) set(e.clientX, e.clientY); });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.stick.id) return;
      this.stick = { x: 0, y: 0, id: -1 };
      knob.style.transform = "";
      stickEl.classList.remove("is-active");
    };
    stickEl.addEventListener("pointerup", end);
    stickEl.addEventListener("pointercancel", end);
  }

  /** throttle: -1 reverse to 1 forward. steer: 1 is left, -1 is right. */
  read() {
    if (!this.enabled) return { throttle: 0, steer: 0, brake: false };
    const k = this.keys;
    let throttle = (k.has("w") || k.has("arrowup") ? 1 : 0) - (k.has("s") || k.has("arrowdown") ? 1 : 0);
    let steer = (k.has("a") || k.has("arrowleft") ? 1 : 0) - (k.has("d") || k.has("arrowright") ? 1 : 0);
    if (this.stick.id >= 0) {
      const dead = (v: number) => (Math.abs(v) < .15 ? 0 : (v - Math.sign(v) * .15) / .85);
      throttle = -dead(this.stick.y);
      steer = -dead(this.stick.x);
    }
    return { throttle, steer, brake: k.has(" ") };
  }

  clear() { this.keys.clear(); }
}
