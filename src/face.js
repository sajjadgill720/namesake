// Renders the face to a texture: sculpt -> light -> skin and eyes -> hair -> veil -> lens.
import { program, prepare, target, fullscreen, FULLSCREEN_VERT } from './gl.js';
import { SCULPT_FRAG, LIGHT_FRAG, DETAIL_FRAG, FACE_FRAG, HAIR_VERT, HAIR_FRAG, VEIL_FRAG, LENS_FRAG } from './face.glsl.js';
import { rng, clamp, mix, smooth } from './random.js';

const SEGMENTS = 14;

// Every hair is 12 numbers; see HAIR_VERT for how each kind reads them.
function growHair({ brow, lash, hair }) {
  const r = rng(20261224);
  const n = () => (r() + r() + r()) / 1.5 - 1;     // roughly normal, -1..1
  const over = [];

  for (const side of [-1, 1]) {
    // Eyebrows: hairs start upright by the nose, lie flat along the arch, dip at the tail
    for (let i = 0; i < brow.count; i++) {
      const v = clamp(Math.pow(r(), 0.84));
      const across = n() * 1.12;
      const cy = brow.base + brow.arch * Math.sin(Math.PI * 0.68 * Math.pow(v, 0.9)) - brow.drop * smooth(0.62, 1, v);   // same curve as browY
      const thick = brow.thick * mix(2.7, 1.8, v) * (1 - 0.86 * clamp((v - 0.5) / 0.5) ** 1.5) * mix(0.78, 1.05, clamp(v / 0.2));
      const flow = v < 0.12 ? mix(1.30, 0.92, v / 0.12) : v < 0.5 ? mix(0.92, 0.22, (v - 0.12) / 0.38) : mix(0.22, brow.tail, (v - 0.5) / 0.5);
      const angle = flow + (n() * 0.30 - across * 0.42 * clamp(v * 3)) * mix(1, 0.35, clamp((v - 0.6) / 0.4));   // the tail lies flat
      const len = mix(4.4, 6.0, Math.sin(Math.PI * clamp(v * 1.1))) * (0.45 + 0.7 * r()) * mix(1, 0.62, clamp((v - 0.7) / 0.3));
      const x = brow.x + brow.len * v + n() * 1.3 * (1 - clamp(v / 0.25));
      const back = across < 0 ? 0.4 + 0.34 * Math.max(across, -1) : 0.4;       // hairs on the lower edge start at the edge, not below it
      over.push(x - Math.cos(angle) * len * back, cy + across * thick - Math.sin(angle) * len * back, len, angle,
        -0.20 * Math.sign(across) * r() + n() * 0.06, 0, 0, 0, brow.width * (0.040 + 0.034 * r()) * mix(0.30, 1, clamp(v / 0.28)) * mix(1, 0.3, clamp((v - 0.84) / 0.16)), r(), 1, side);
    }
    // Fine strays, mostly below the brow near the nose
    for (let i = 0; i < brow.strays; i++) {
      const v = 0.02 + 0.70 * r() ** 1.5, below = r() < 0.8 ? -1 : 1;
      const cy = brow.base + brow.arch * Math.sin(Math.PI * 0.68 * Math.pow(v, 0.9)) - brow.drop * smooth(0.62, 1, v);
      over.push(brow.x + brow.len * v, cy + below * brow.thick * (1.7 + 1.1 * r() * r()), 1.6 + 1.7 * r(), mix(1.15, 0.05, v) + n() * 0.35, -0.22 * below * r(), 0, 0, 0, 0.012 + 0.013 * r(), r(), 1, side);
    }
    // Mascara gathers lashes into uneven points, so each clump has its own length and lean
    const clumps = Array.from({ length: 40 }, () => [mix(1, 0.62 + 0.62 * r(), lash.wild), n() * lash.wild, n() * lash.wild]);
    // Upper lashes: overlapping arcs that sweep outward, gathered into loose points
    for (let i = 0; i < lash.count; i++) {
      const u = clamp(0.09 + 0.88 * ((i + 0.9 * n()) / (lash.count - 1)), 0.07, 0.975);
      const x = u * 2 - 0.9;                                        // -0.9 by the nose .. 1.05 outside
      const len = lash.len * mix(3.6, 7.6, clamp(0.16 + 0.95 * u) ** 1.2) * (0.42 + 0.62 * r()) * mix(1, lash.end, clamp((u - 0.78) / 0.20));
      const clump = Math.round(u * lash.points + 0.25 * n()), pull = (clump / lash.points - u) * 30 * mix(0.75, 0.96, lash.wild);
      const [long, lean, curl] = clumps[clump], own = 1 - 0.65 * lash.wild;              // `own`: how far a hair strays from its clump
      over.push(u, len * long, 0.44 + 0.34 * r() * own + 0.14 * curl, 0.10 * x + n() * 0.10 * own + 0.10 * lean, 0, pull + n() * 0.45 * own + 0.9 * lean, (0.30 * x + 0.10 * n() * own + 0.10 * lean) * len, 0, lash.width * (0.058 + 0.040 * r()), r(), 0, side);
    }
    // Lower lashes: short, fine, in pairs and threes
    for (let i = 0; i < 74; i++) {
      const u = clamp(0.26 + 0.70 * ((i + 1.6 * n()) / 73), 0.22, 0.965);
      const len = lash.len * mix(1.0, 2.9, u) * (0.34 + 0.70 * r());
      const c = Math.round(u * 19 + 0.2 * n()), pull = (c / 19 - u) * 30 * 0.6;
      over.push(u, len * clumps[c][0], 0.34 + 0.30 * r(), n() * 0.16, 1, pull, (0.24 * (u * 2 - 0.8) + 0.12 * n()) * len, 0, lash.low * (0.027 + 0.017 * r()), 0.5 + 0.5 * r(), 0, side);
    }
  }
  if (!hair) return over;
  // Hair: soft waves on screen-right, a slimmer fall on screen-left
  const strand = (x0, x1, b0, b1, wave, w, shade) => over.push(x0, 42, b0, b1, x1, -36, wave, r(), w, shade, 2, 1);
  for (let i = 0; i < 760; i++) {
    const lock = Math.floor(r() * 15), k = lock / 15, edge = lock < 2;      // strands gather into locks
    const top = mix(50, 77, k) + n() * 1.7;
    strand(top, mix(48, 74, k) + n() * 2.0 + 2.2 * Math.sin(lock * 2.1), 6 + 2.4 * Math.sin(lock * 1.7) + n(), -5 + 2.8 * Math.sin(lock * 3.1) + n(),
      lock * 1.9 + n() * 0.25, 0.045 + 0.075 * r(), edge ? 0.45 + 0.55 * r() : r());
  }
  for (let i = 0; i < 190; i++) {
    const lock = Math.floor(r() * 5), k = lock / 5;
    strand(-54 - 12 * k + n() * 1.3, -56 - 11 * k + n() * 1.6 + 1.6 * Math.sin(lock * 2.7), -5 + 1.5 * Math.sin(lock) + n(), 4 + n(), lock * 2.3 + n() * 0.25, 0.04 + 0.06 * r(), 0.25 + 0.75 * r());
  }
  // Strays catching the sun, kept clear of the irises
  for (const [x0, x1, b0, b1, w] of [[25, 51, 18, 9, 0.034], [31, 50, 14, 6, 0.030], [38, 46, 9, -3, 0.034], [42, 41, 6, 2, 0.028], [-31, -57, -14, -8, 0.032], [-42, -53, -9, 3, 0.028], [44, 38, 2, 5, 0.026]]) {
    strand(x0, x1, b0, b1, r() * 6, w, 1.45 + 0.4 * r());
  }
  return over;
}

// Builds the face's programs without holding up the page. Optional, before `new Face`.
export const prepareFace = (gl) => prepare(gl, [
  ...[SCULPT_FRAG, LIGHT_FRAG, FACE_FRAG, LENS_FRAG, VEIL_FRAG, DETAIL_FRAG].map((frag) => [FULLSCREEN_VERT, frag]), [HAIR_VERT, HAIR_FRAG],
]);

export class Face {
  constructor(gl, { width = 1600, height = 900 } = {}) {
    this.gl = gl;
    this.sculptProg = program(gl, 'sculpt', FULLSCREEN_VERT, SCULPT_FRAG);
    this.lightProg = program(gl, 'light', FULLSCREEN_VERT, LIGHT_FRAG);
    this.faceProg = program(gl, 'face', FULLSCREEN_VERT, FACE_FRAG);
    this.lensProg = program(gl, 'lens', FULLSCREEN_VERT, LENS_FRAG);
    this.hairProg = program(gl, 'hair', HAIR_VERT, HAIR_FRAG);
    this.veilProg = program(gl, 'veil', FULLSCREEN_VERT, VEIL_FRAG);
    this.setSize(width, height);
    this.empty = gl.createVertexArray();

    // The parts of the skin that never change
    const bake = program(gl, 'detail', FULLSCREEN_VERT, DETAIL_FRAG);
    const paint = (tone, float) => {
      const t = target(gl, 2048, 1295, { float, mips: true });
      gl.disable(gl.BLEND);
      t.bind(); bake.use().set({ u_tone: tone }); fullscreen(gl, this.empty); t.finish();
      return t;
    };
    this.detail = paint(0, true);
    this.tone = paint(1, false);
    gl.deleteProgram(bake.handle);

    const strip = [];
    for (let i = 0; i <= SEGMENTS; i++) strip.push(i / SEGMENTS, -1, i / SEGMENTS, 1);
    this.strip = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.strip);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(strip), gl.STATIC_DRAW);
    this.grown = new Map();
  }

  // Hair for one look, grown the first time that look is drawn
  hairFor(look) {
    if (this.grown.has(look)) return this.grown.get(look);
    const { gl } = this, data = new Float32Array(growHair(look));
    const hair = { vao: gl.createVertexArray(), count: data.length / 12 };
    this.grown.set(look, hair);
    gl.bindVertexArray(hair.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.strip);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(1 + i);
      gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, 48, i * 16);
      gl.vertexAttribDivisor(1 + i, 1);
    }
    gl.bindVertexArray(null);
    return hair;
  }

  setSize(width, height) {
    for (const t of [this.sculpt, this.light, this.scene, this.output]) t?.dispose();
    const w = Math.round(width * 0.6), h = Math.round(height * 0.6);
    this.sculpt = target(this.gl, w, h, { float: true });
    this.light = target(this.gl, w, h, { float: true, mips: true });
    this.scene = target(this.gl, width, height, { mips: true, samples: 4 });
    this.output = target(this.gl, width, height, { mips: true });
  }

  render(pose, time) {
    const { gl } = this, { look } = pose, { brow } = look;
    const hair = this.hairFor(look);
    const u = {
      u_blink: pose.blink, u_gaze: pose.gaze, u_smile: pose.smile, u_brow: pose.brow, u_head: pose.head, u_relax: pose.relax,
      u_pupil: pose.pupil, u_time: time, u_size: [this.output.w, this.output.h],
      u_turn: look.turn, u_frame: pose.pan || look.frame, u_veil: look.veil, u_skin: look.skin, u_fall: look.fall, u_warm: look.warm, u_mono: look.mono,
      u_key: look.key, u_keyCol: look.keyCol, u_fill: look.fill, u_fillCol: look.fillCol, u_sky: look.sky,
      u_irisTint: look.iris, u_irisCore: look.core, u_window: look.window, u_ink: look.ink, u_lid: look.lid, u_bleed: look.bleed,
      u_browA: [brow.base, brow.arch, brow.drop, brow.thick], u_browX: [brow.x, brow.len, brow.tint], u_depth: look.depth, u_real: look.real,
    };
    gl.disable(gl.BLEND);
    this.sculpt.bind();
    this.sculptProg.use().set(u);
    fullscreen(gl, this.empty);

    this.light.bind();
    this.lightProg.use().set({ ...u, u_sculpt: this.sculpt });
    fullscreen(gl, this.empty);
    this.light.finish();

    this.scene.bind();
    this.faceProg.use().set({ ...u, u_sculpt: this.sculpt, u_light: this.light, u_detail: this.detail, u_tone: this.tone });
    fullscreen(gl, this.empty);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.hairProg.use().set(u);
    gl.bindVertexArray(hair.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2, hair.count);
    if (look.veil) { this.veilProg.use().set(u); fullscreen(gl, this.empty); }
    gl.disable(gl.BLEND);
    this.scene.finish();

    this.output.bind();
    this.lensProg.use().set({ ...u, u_scene: this.scene });
    fullscreen(gl, this.empty);
    this.output.finish();
    return this.output;
  }
}

const standOff = (x, y) => {                       // as in the shader
  const ax = Math.sqrt(x * x + 6), down = smooth(16, -34, y), w = x / mix(9.5, 14.6, down);
  return mix(5.2, 17.5, down * down * 0.55 + down * 0.45) * Math.exp(-w * w) * mix(0.35, 1, smooth(30, 6, y)) + 6.5 * smooth(3, 21, y) - 0.006 * Math.max(ax - 20, 0) ** 2;
};

// Where a point of the face lands, in mm on the picture plane, before framing.
// The same sums as faceToClip in the shader.
export function onPlane({ look, head }, x, y) {
  x += head[0]; y += head[1];
  x -= look.depth * standOff(x, y);
  const w = 1 + look.turn[1] * x;
  return [look.turn[0] * x / w, y / w];
}
// The same point as a fraction of the picture, 0..1 from the bottom left
export function onPicture(pose, x, y) {
  const [px, py] = onPlane(pose, x, y), frame = pose.pan || pose.look.frame;
  const dx = px - frame[0], dy = py - 2.6 - frame[1], c = Math.cos(pose.head[2]), s = Math.sin(pose.head[2]);
  return [0.5 + (c * dx - s * dy) * pose.head[3] / 118, 0.5 + (s * dx + c * dy) * pose.head[3] / 66.375];
}
// The middle of both eyes in the picture: left x, y, right x, y
export const eyesOf = (pose) => [-31, 31].flatMap((x) => onPicture(pose, x, 0));
