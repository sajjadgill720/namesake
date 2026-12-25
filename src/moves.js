// How the eyes behave: blink timing, and a small "brain" for the live page.
import { clamp, mix, smooth, wobble } from './random.js';

// A real blink shuts about twice as fast as it opens.
export function blinkAt(t, start, speed = 1) {
  const x = (t - start) * speed;
  if (x < 0 || x > 0.42) return 0;
  return x < 0.10 ? smooth(0, 0.10, x) : x < 0.15 ? 1 : 1 - smooth(0.15, 0.42, x);
}

// A wink to fall for, about four seconds long. The lid sinks slowly, rests, then
// lifts even more slowly. `charm` is everything round it: the smile, the lean, the
// widening pupil. It starts first and lingers after the eye is open again.
export const WINK_TIME = 4.6;
const glide = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
export function winkAt(t, start) {
  const x = t - start;
  if (x < 0 || x > WINK_TIME) return { lid: 0, charm: 0 };
  return { lid: glide(0.25, 1.55, x) * (1 - glide(1.95, 3.75, x)), charm: glide(0, 1.4, x) * (1 - glide(2.9, WINK_TIME, x)) };
}

export class Brain {
  constructor(seed = Math.random) {
    this.rand = seed;
    this.blinks = []; this.winks = [];
    this.nextBlink = 1e9; this.nextLook = 0; this.nextWink = 1e9; this.autoWink = true;
    this.gaze = [0, 0]; this.aim = [0, 0]; this.love = 0;
  }
  start(t) { this.nextBlink = t + 7; this.nextLook = t + 7.5; if (this.autoWink) this.nextWink = t + 1.8; }
  blink(t) { this.blinks.push(t); }
  // One at a time: asking again during a wink changes nothing
  wink(t) {
    if (this.winks.some((w) => t < w + WINK_TIME)) return;
    this.winks = [t];
    this.nextBlink = Math.max(this.nextBlink, t + WINK_TIME + 0.8);
    this.nextWink = this.autoWink ? t + 11 + this.rand() * 6 : 1e9;
  }

  update(pose, t, dt, pointer) {
    const { look } = pose;
    if (t > this.nextWink) this.wink(t);
    const { lid, charm } = this.winks.length ? winkAt(t, this.winks[0]) : { lid: 0, charm: 0 };
    if (t > this.nextBlink) {
      this.blink(t);
      if (this.rand() < 0.2) this.blink(t + 0.38);        // now and then, a double
      this.nextBlink = t + 2.2 + this.rand() * 3.8;
    }
    this.blinks = this.blinks.filter((b) => t < b + 1);
    this.winks = this.winks.filter((b) => t < b + WINK_TIME);

    if (pointer.active) this.aim = [clamp(pointer.fx * 0.42, -0.36, 0.36), clamp(pointer.fy * 0.30, -0.20, 0.20)];
    else if (t > this.nextLook) {
      this.aim = this.rand() < 0.55 ? [0, 0] : [(this.rand() - 0.5) * 0.5, (this.rand() - 0.5) * 0.18];
      this.nextLook = t + 0.9 + this.rand() * 2.4;
    }
    if (charm > 0.02 && !pointer.active) this.aim = [0, 0];      // she holds your gaze while she winks
    // Eyes jump to a target rather than glide
    const k = 1 - Math.exp(-dt * 19);
    this.gaze = this.gaze.map((g, i) => mix(g, this.aim[i], k));
    this.love = mix(this.love, pointer.close ? 1 : 0, 1 - Math.exp(-dt * 2.6));

    const both = Math.max(0, ...this.blinks.map((b) => blinkAt(t, b, 0.8)));
    pose.blink = [Math.max(both, 0.13 * charm), Math.max(both, lid)];
    const calm = 1 - 0.8 * charm;
    pose.gaze = [clamp(look.gaze[0] + this.gaze[0], -0.36, 0.36) + 0.006 * calm * wobble(t * 5, 1), look.gaze[1] + this.gaze[1] + 0.005 * calm * wobble(t * 5, 2)];
    pose.smile = mix(look.smile, 0.85, Math.max(this.love, charm));
    pose.brow = [0.9 * this.love + 7 * Math.max(this.gaze[1], 0), 0.9 * this.love + 7 * Math.max(this.gaze[1], 0) - 1.1 * lid];
    pose.brow[0] += 0.9 * charm;
    const p = look.pupil + 0.10 * this.love + 0.09 * charm + 0.012 * wobble(t * 0.9, 3);
    pose.pupil = [p, p];
    pose.head = [0.5 * wobble(t * 0.33, 4), 0.4 * wobble(t * 0.4, 5) + 0.12 * Math.sin(t * 1.4), look.tilt + 0.008 * wobble(t * 0.27, 6) - 0.028 * charm, 1.02 + 0.035 * charm];
  }
}
