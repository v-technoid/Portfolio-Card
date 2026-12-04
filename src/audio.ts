/*
  All sound is generated in the browser with the Web Audio API, so there are no
  audio files to download. It only starts after the visitor chooses "Drive with sound".
*/

export type SoundProfile = "bike" | "car" | "gt";

type Voice = { wave1: OscillatorType; wave2: OscillatorType; ratio2: number; idle: number; top: number; cutLow: number; cutHigh: number; gain: number; gears: number[] | null; road: number };
const VOICES: Record<SoundProfile, Voice> = {
  bike: { wave1: "sawtooth", wave2: "square", ratio2: .5, idle: 62, top: 210, cutLow: 500, cutHigh: 2400, gain: .085, gears: [0, 35, 70, 110, 150, 200], road: .5 },
  car: { wave1: "sine", wave2: "triangle", ratio2: 1.5, idle: 120, top: 640, cutLow: 1200, cutHigh: 3000, gain: .028, gears: null, road: 1 },
  gt: { wave1: "sawtooth", wave2: "sawtooth", ratio2: 1.012, idle: 40, top: 132, cutLow: 280, cutHigh: 1500, gain: .12, gears: [0, 45, 85, 125, 165, 200], road: .8 },
};

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private o1!: OscillatorNode; private o2!: OscillatorNode; private sub!: OscillatorNode;
  private engGain!: GainNode; private filter!: BiquadFilterNode;
  private roadGain!: GainNode; private roadFilter!: BiquadFilterNode;
  private beepGain!: GainNode;
  private noise!: AudioBuffer;
  private voice: Voice = VOICES.gt;
  private rev = 0;
  private beepClock = 0;
  private lastWhoosh = 0;
  on = false;

  /** Must be called from a click or key press. */
  enable(profile: SoundProfile) {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = (this.ctx = new AC());
      const comp = ctx.createDynamicsCompressor();
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(comp).connect(ctx.destination);

      // two seconds of noise, reused for road, wind and pass-by sounds
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) { last = (last + .04 * (Math.random() * 2 - 1)) / 1.04; d[i] = last * 6 + (Math.random() * 2 - 1) * .25; }

      this.filter = ctx.createBiquadFilter(); this.filter.type = "lowpass"; this.filter.Q.value = 1.2;
      this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
      this.o1 = ctx.createOscillator(); this.o2 = ctx.createOscillator(); this.sub = ctx.createOscillator();
      this.sub.type = "sine";
      const subGain = ctx.createGain(); subGain.gain.value = .6;
      this.o1.connect(this.filter); this.o2.connect(this.filter); this.sub.connect(subGain).connect(this.filter);
      this.filter.connect(this.engGain).connect(this.master);
      this.o1.start(); this.o2.start(); this.sub.start();

      const road = ctx.createBufferSource(); road.buffer = this.noise; road.loop = true;
      this.roadFilter = ctx.createBiquadFilter(); this.roadFilter.type = "bandpass"; this.roadFilter.Q.value = .6;
      this.roadGain = ctx.createGain(); this.roadGain.gain.value = 0;
      road.connect(this.roadFilter).connect(this.roadGain).connect(this.master);
      road.start();

      const air = ctx.createBufferSource(); air.buffer = this.noise; air.loop = true;
      const airFilter = ctx.createBiquadFilter(); airFilter.type = "lowpass"; airFilter.frequency.value = 240;
      const airGain = ctx.createGain(); airGain.gain.value = .05;
      air.connect(airFilter).connect(airGain).connect(this.master);
      air.start();

      const beep = ctx.createOscillator(); beep.type = "square"; beep.frequency.value = 1040;
      const beepFilter = ctx.createBiquadFilter(); beepFilter.type = "lowpass"; beepFilter.frequency.value = 2400;
      this.beepGain = ctx.createGain(); this.beepGain.gain.value = 0;
      beep.connect(beepFilter).connect(this.beepGain).connect(this.master);
      beep.start();
    }
    this.setProfile(profile);
    this.setOn(true);
    this.rev = 1; // a little rev as the engine starts
  }

  setProfile(profile: SoundProfile) {
    this.voice = VOICES[profile];
    if (!this.ctx) return;
    this.o1.type = this.voice.wave1;
    this.o2.type = this.voice.wave2;
    this.rev = Math.max(this.rev, .6);
  }

  setOn(on: boolean) {
    this.on = on && !!this.ctx;
    if (!this.ctx) return;
    if (on) void this.ctx.resume();
    this.master.gain.setTargetAtTime(on ? .55 : 0, this.ctx.currentTime, .08);
    if (!on) setTimeout(() => { if (!this.on) void this.ctx?.suspend(); }, 500);
  }

  /** Call every frame with the speed shown on the cluster. */
  update(kmh: number, reversing: boolean, dt: number, moving: boolean) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime, v = this.voice;
    this.rev = Math.max(0, this.rev - dt * .9);
    let load = Math.min(kmh / 200, 1);
    if (v.gears) {
      // climb through the gears: revs rise, drop at each shift, rise again
      let g = 0;
      while (g < v.gears.length - 2 && kmh > v.gears[g + 1]) g++;
      const frac = (kmh - v.gears[g]) / (v.gears[g + 1] - v.gears[g]);
      load = (g === 0 ? 0 : .32) + (g === 0 ? 1 : .68) * Math.min(frac, 1) * (.55 + .09 * g);
    }
    load = Math.min(1, load + this.rev * .5);
    const f = v.idle + (v.top - v.idle) * load;
    this.o1.frequency.setTargetAtTime(f, t, .06);
    this.o2.frequency.setTargetAtTime(f * v.ratio2, t, .06);
    this.sub.frequency.setTargetAtTime(f * .5, t, .06);
    this.filter.frequency.setTargetAtTime(v.cutLow + (v.cutHigh - v.cutLow) * load, t, .08);
    this.engGain.gain.setTargetAtTime(v.gain * (.55 + .45 * load), t, .1);
    const s = Math.min(kmh / 160, 1);
    this.roadFilter.frequency.setTargetAtTime(350 + s * 1100, t, .1);
    this.roadGain.gain.setTargetAtTime(s * s * .16 * v.road, t, .12);

    // reverse beeper
    if (reversing && moving) {
      this.beepClock += dt;
      const phase = this.beepClock % .8;
      this.beepGain.gain.setTargetAtTime(phase < .36 ? .035 : 0, t, .01);
    } else {
      this.beepClock = 0;
      this.beepGain.gain.setTargetAtTime(0, t, .02);
    }
  }

  /** A car passing the other way. pan: -1 left, 1 right. */
  whoosh(pan: number, strength = 1) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    if (t - this.lastWhoosh < .22) return;
    this.lastWhoosh = t;
    const src = this.ctx.createBufferSource(); src.buffer = this.noise; src.playbackRate.value = .8 + Math.random() * .5;
    const bp = this.ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = .9;
    bp.frequency.setValueAtTime(500, t); bp.frequency.exponentialRampToValueAtTime(1700, t + .16); bp.frequency.exponentialRampToValueAtTime(380, t + .55);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.2 * strength, t + .14); g.gain.exponentialRampToValueAtTime(.001, t + .6);
    const p = this.ctx.createStereoPanner();
    p.pan.setValueAtTime(-pan * .2, t); p.pan.linearRampToValueAtTime(pan, t + .5);
    src.connect(bp).connect(g).connect(p).connect(this.master);
    src.start(t, Math.random()); src.stop(t + .65);
  }

  /** Horn: two notes a bike, car or GT might have. */
  horn(profile: SoundProfile) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    const pitch = profile === "bike" ? [520, 655] : profile === "car" ? [440, 554] : [330, 415];
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.09, t + .02); g.gain.setValueAtTime(.09, t + .34); g.gain.exponentialRampToValueAtTime(.001, t + .45);
    const f = this.ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 2200;
    for (const hz of pitch) { const o = this.ctx.createOscillator(); o.type = "square"; o.frequency.value = hz; o.connect(f); o.start(t); o.stop(t + .46); }
    f.connect(g).connect(this.master);
  }

  /** A knock when you hit something. strength 0..1 */
  bump(strength: number) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noise;
    const lp = this.ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 260 + strength * 500;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(.5 * strength, t); g.gain.exponentialRampToValueAtTime(.001, t + .3);
    const o = this.ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + .2);
    const og = this.ctx.createGain(); og.gain.setValueAtTime(.35 * strength, t); og.gain.exponentialRampToValueAtTime(.001, t + .25);
    src.connect(lp).connect(g).connect(this.master); o.connect(og).connect(this.master);
    src.start(t, Math.random()); src.stop(t + .32); o.start(t); o.stop(t + .26);
  }

  /** A bright two note chime: a stop reached, a token found. */
  chime(high = false) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    const notes = high ? [988, 1319, 1760] : [659, 988];
    notes.forEach((hz, i) => {
      const o = this.ctx!.createOscillator(), g = this.ctx!.createGain();
      o.type = "sine"; o.frequency.value = hz;
      const s = t + i * .08;
      g.gain.setValueAtTime(0, s); g.gain.linearRampToValueAtTime(.11, s + .01); g.gain.exponentialRampToValueAtTime(.001, s + .5);
      o.connect(g).connect(this.master); o.start(s); o.stop(s + .52);
    });
  }

  /** Small interface sounds. */
  tick(kind: "tap" | "turn" | "go" = "tap") {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    if (kind === "tap") { o.type = "triangle"; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(820, t + .05); g.gain.setValueAtTime(.09, t); g.gain.exponentialRampToValueAtTime(.001, t + .07); }
    else if (kind === "turn") { o.type = "sine"; o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(90, t + .16); g.gain.setValueAtTime(.2, t); g.gain.exponentialRampToValueAtTime(.001, t + .2); }
    else { o.type = "triangle"; o.frequency.setValueAtTime(330, t); o.frequency.exponentialRampToValueAtTime(880, t + .25); g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + .4); }
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + .45);
  }
}
