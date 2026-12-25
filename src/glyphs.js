// Turns a picture into a field of letters. One instanced quad per letter; the
// graphics card works out where each one is, so 28,000 of them stay smooth.
import { program, canvasTexture } from './gl.js';
import { layoutWords, POOKIE_WORDS } from './words.js';

const VERT = `#version 300 es
precision highp float;
precision highp usampler2D;
uniform sampler2D u_src;       // the eyes
uniform sampler2D u_alt;       // a second picture (the closing message)
uniform float u_altMix;
uniform usampler2D u_chars;    // which letter sits in which cell
uniform ivec2 u_grid;
uniform ivec2 u_atlasGrid;
uniform float u_form;          // 0 scattered .. 1 settled
uniform float u_appear;        // letters fading in out of nothing
uniform float u_time;
uniform float u_aspect;
uniform float u_lod;
uniform vec4  u_poke;          // pointer xy (0..1), radius, strength
out vec2 v_cell;
flat out vec2 v_glyph;
flat out vec2 v_home;
flat out vec2 v_step;
flat out vec3 v_avg;
flat out float v_settled;
flat out float v_fade;
flat out float v_near;
flat out float v_ink;
uniform float u_alone;         // 1: only letters on black, 0: letters over the picture
uniform float u_words;
uniform vec4  u_eyes;          // middle of each eye, as fractions of the picture
uniform vec2  u_zone;          // half the size of an eye, the same way
uniform float u_heart;         // which letter is the heart
uniform vec3  u_cam;           // the camera: sideways, up, zoom

float h1(float n) { return fract(sin(n) * 43758.5453123); }
vec3 h3(float n) { return vec3(h1(n + 0.17), h1(n * 1.31 + 5.3), h1(n * 1.73 + 11.9)); }

void main() {
  int id = gl_InstanceID;
  ivec2 cell = ivec2(id % u_grid.x, id / u_grid.x);
  vec2 stepUv = 1.0 / vec2(u_grid);
  vec2 home = (vec2(cell) + 0.5) * stepUv;
  home.y = 1.0 - home.y;                                   // first row at the top, so it reads normally
  vec2 corner = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1) - 0.5;

  vec3 rnd = h3(float(id) * 0.0137 + 1.0);
  vec3 rnd2 = h3(float(id) * 0.0211 + 7.0);
  vec3 avg = mix(textureLod(u_src, home, u_lod).rgb, textureLod(u_alt, home, u_lod).rgb, u_altMix);
  float lum = dot(avg, vec3(0.299, 0.587, 0.114));

  // Each letter leaves at its own moment; the middle of the picture lands first
  float dist = length((home - 0.5) * vec2(u_aspect, 1.0));
  float delay = 0.42 * rnd.x + 0.33 * dist;
  float k = clamp((u_form * 1.75 - delay) / 1.0, 0.0, 1.0);
  float e = k * k * k * (k * (k * 6.0 - 15.0) + 10.0);

  // Scattered state: a slowly turning cloud with depth
  float ang = 6.28318 * rnd.y + u_time * (0.55 + 0.75 * rnd2.x) * (0.45 + 0.8 * (1.0 - rnd.z));
  float rad = pow(rnd.z, 0.62) * 0.66;
  float depth = rnd2.y * 2.0 - 1.0;
  vec2 cloud = vec2(cos(ang) * 1.20, sin(ang) * 0.74) * rad;
  cloud += 0.055 * vec2(sin(u_time * 1.9 + rnd2.z * 40.0), cos(u_time * 1.6 + rnd2.x * 40.0));
  cloud *= 1.0 + 0.40 * depth;

  vec2 pos = (home - 0.5) * vec2(u_aspect, 1.0);
  vec2 d = cloud - pos;
  // Letters spiral in rather than flying straight
  float tw = (1.0 - e) * (0.9 + 0.8 * rnd2.z) * smoothstep(0.0, 0.25, k);
  vec2 p = pos + mat2(cos(tw), sin(tw), -sin(tw), cos(tw)) * d * (1.0 - e);

  // Pointer pushes letters aside
  vec2 away = p - ((u_poke.xy - 0.5) * vec2(u_aspect, 1.0) / u_cam.z - u_cam.xy);
  float pd = length(away) + 1e-4;
  float push = u_poke.w * exp(-pd * pd / (u_poke.z * u_poke.z));
  push *= u_words;
  p += away / pd * push * u_poke.z * (0.7 + 0.6 * rnd.x);
  // On their own the letters are never quite still. Rows ripple like cloth in a breeze,
  // strongly where it is dark and barely on the face.
  float ripple = u_alone * e * mix(0.0085, 0.0020, smoothstep(0.12, 0.45, lum));
  p += ripple * vec2(sin(u_time * 1.15 + pos.y * 9.0 + pos.x * 3.0), 0.8 * sin(u_time * 0.95 + pos.x * 7.0 - pos.y * 4.0));
  float loose = clamp((1.0 - e) + push * 0.7 * u_words, 0.0, 1.0);
  v_near = 0.85 * exp(-pd * pd / (u_poke.z * u_poke.z * 5.0)) * smoothstep(0.0, 0.5, u_poke.w);      // the pointer brings words back

  // Tone: bright skin gets full letters, shadows get small dim ones
  float tone = pow(clamp(lum, 0.0, 1.0), 0.70);
  float settledSize = mix(0.42, 1.16, smoothstep(0.02, 0.72, tone));
  float cloudSize = mix(0.55, 1.65, rnd2.y) * (0.65 + 0.6 * rnd.x);
  // Letters on their own: lift the local contrast so eyes and brows stay readable, then
  // let light areas be big bright letters and dark areas shrink to faint dots
  float broad = textureLod(u_src, home, u_lod + 3.0).g, close = textureLod(u_src, home, u_lod + 1.6).g;
  float lit = clamp((lum + 0.45 * (lum - broad) + 1.1 * (lum - close) - 0.07) / 0.80, 0.0, 1.0);
  v_ink = mix(0.07, 1.0, pow(lit, 0.84)) * (1.0 + 0.05 * sin(u_time * 1.4 + rnd2.x * 6.28318));
  // A soft band of light crosses the picture every nine seconds
  float beam = (pos.x + 0.35 * pos.y - (fract(u_time / 9.0) * 3.4 - 1.5)) / 0.17;
  v_ink *= mix(0.90, 1.30, exp(-beam * beam));
  settledSize = mix(settledSize, mix(0.50, 1.04, sqrt(lit)), u_alone);
  float size = mix(settledSize, cloudSize, loose);
  float spin = loose * (rnd.y - 0.5) * 5.0 + loose * sin(u_time * 2.0 + rnd.x * 30.0) * 0.5;
  vec2 q = corner * vec2(stepUv.x * u_aspect, stepUv.y) * size;
  q = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * q;
  p += q;

  uint g = texelFetch(u_chars, cell, 0).r;
  v_glyph = vec2(float(int(g) % u_atlasGrid.x), float(int(g) / u_atlasGrid.x));
  v_cell = corner + 0.5;
  v_home = home;
  v_step = stepUv * size;
  v_avg = avg;
  v_settled = 1.0 - loose;
  float shown = smoothstep(0.0, 0.16, u_appear * 1.16 - rnd2.z);
  v_fade = shown * mix(0.62 + 0.38 * depth, 1.0, 1.0 - loose);
  // Hearts sit between the words on her skin, never on her eyes
  vec2 ea = (home - u_eyes.xy) / u_zone, eb = (home - u_eyes.zw) / u_zone;
  if (abs(float(g) - u_heart) < 0.5 && min(dot(ea, ea), dot(eb, eb)) < 1.0) v_fade = 0.0;
  p = (p + u_cam.xy) * u_cam.z;
  gl_Position = vec4(p.x / u_aspect * 2.0, p.y * 2.0, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp int;      // must match the vertex shader, where int is highp by default
uniform sampler2D u_src;
uniform sampler2D u_alt;
uniform float u_altMix;
uniform sampler2D u_atlas;
uniform ivec2 u_atlasGrid;
in vec2 v_cell;
flat in vec2 v_glyph;
flat in vec2 v_home;
flat in vec2 v_step;
flat in vec3 v_avg;
flat in float v_settled;
flat in float v_fade;
flat in float v_near;
flat in float v_ink;
uniform float u_alone;
uniform float u_words;         // 1: the words show, 0: they have melted into the skin
out vec4 o;
void main() {
  vec2 inset = mix(vec2(0.02), vec2(0.98), v_cell);
  vec2 uv = (v_glyph + vec2(inset.x, 1.0 - inset.y)) / vec2(u_atlasGrid);
  float a = texture(u_atlas, vec2(uv.x, 1.0 - uv.y)).r;
  // Once settled, the picture shows through each letter at full detail
  vec2 at = v_home + (v_cell - 0.5) * v_step;
  vec3 fine = mix(texture(u_src, at).rgb, texture(u_alt, at).rgb, u_altMix);
  vec3 loose = v_avg * 0.55 + 0.375;                 // plain light: the only colour is the picture's own
  vec3 col = mix(loose, fine + (1.0 - fine) * 0.23 * smoothstep(0.02, 0.45, dot(fine, vec3(0.333))) + 0.012, v_settled);
  col = mix(col, mix(loose, vec3(v_ink), v_settled), u_alone);
  col /= max(1.0, max(col.r, max(col.g, col.b)));    // scale instead of clipping, or skin turns yellow
  a *= v_fade * mix(1.0, max(u_words, v_near), v_settled);
  if (a < 0.004) discard;
  o = vec4(col * a, a);
}`;

// The picture itself behind the letters, a little darker than they are: the face
// looks real, and the words read as light resting on the skin.
const UNDER_VERT = `#version 300 es
out vec2 v_uv;
void main() { v_uv = vec2(gl_VertexID & 1, gl_VertexID >> 1); gl_Position = vec4(v_uv * 2.0 - 1.0, 0.0, 1.0); }`;
const UNDER_FRAG = `#version 300 es
precision highp float;
uniform sampler2D u_src; uniform sampler2D u_alt; uniform float u_altMix; uniform float u_amount;
uniform float u_grain; uniform float u_time;
in vec2 v_uv; out vec4 o;
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec3 c = mix(texture(u_src, v_uv).rgb, texture(u_alt, v_uv).rgb, u_altMix);
  // Film grain, strongest in the mid tones, a new pattern twelve times a second
  float l = dot(c, vec3(0.333)), seed = floor(u_time * 12.0) * 17.0;
  vec2 g = gl_FragCoord.xy / 1.5;
  float n = h2(floor(g) + seed) + h2(floor(g + 0.5) + seed + 91.0) - 1.0;
  c += n * u_grain * (0.35 + 2.6 * l * (1.0 - l));
  o = vec4(max(c, 0.0) * u_amount, 1.0);
}`;

const CELL_W = 60, CELL_H = 100;

export class GlyphField {
  constructor(gl, { cols = 236, aspect = 16 / 9, words = POOKIE_WORDS, alone = false } = {}) {
    this.gl = gl;
    this.alone = alone;                             // capitals on black, no picture behind them
    this.aspect = aspect;
    this.prog = program(gl, 'glyphs', VERT, FRAG);
    this.under = program(gl, 'under', UNDER_VERT, UNDER_FRAG);
    this.vao = gl.createVertexArray();
    const dark = new OffscreenCanvas(2, 2);
    dark.getContext('2d').fillRect(0, 0, 2, 2);     // a canvas with no context cannot be uploaded (GL error 1282)
    this.blank = canvasTexture(gl, dark, { mips: true });
    this.cols = cols;
    this.rows = Math.round((cols / aspect) * (CELL_W / CELL_H));
    this.setWords(words);
  }

  setWords(words) {
    const { gl, cols, rows } = this;
    const cells = layoutWords(this.alone ? words.map((w) => w.toUpperCase()) : words, cols, rows);
    const unique = [...new Set(cells)];
    const gw = Math.ceil(Math.sqrt(unique.length * (CELL_H / CELL_W))), gh = Math.ceil(unique.length / gw);
    this.atlasGrid = [gw, gh];
    const c = new OffscreenCanvas(gw * CELL_W, gh * CELL_H), x = c.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = 5; x.lineJoin = 'round'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    unique.forEach((ch, i) => {
      const cx = (i % gw + 0.5) * CELL_W, top = Math.floor(i / gw) * CELL_H;
      x.save();
      x.beginPath(); x.rect(cx - CELL_W / 2, top, CELL_W, CELL_H); x.clip();
      if (ch === '♥') {
        // Drawn by hand so it is a solid heart in every font
        x.translate(cx, top + 53); x.scale(25, 25);
        x.beginPath(); x.moveTo(0, 0.92);
        x.bezierCurveTo(-1.5, -0.10, -0.85, -1.12, 0, -0.38);
        x.bezierCurveTo(0.85, -1.12, 1.5, -0.10, 0, 0.92); x.fill();
      } else {
        x.font = `700 92px Consolas, "Cascadia Mono", Menlo, "DejaVu Sans Mono", monospace`;
        const w = x.measureText(ch).width;
        x.translate(cx, top + 72);
        x.scale(Math.min(1.12, (CELL_W - 2) / Math.max(w, 1)), 1);
        x.fillText(ch, 0, 0);
        if (this.alone) x.strokeText(ch, 0, 0);     // heavier, so light skin reads as light
      }
      x.restore();
    });
    this.atlas = canvasTexture(gl, c, { mips: true, tex: this.atlas });

    const index = new Map(unique.map((ch, i) => [ch, i]));
    this.heart = index.get('♥') ?? -1;
    this.chars = this.chars || gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.chars);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16UI, cols, rows, 0, gl.RED_INTEGER, gl.UNSIGNED_SHORT, Uint16Array.from(cells, (ch) => index.get(ch)));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  }

  // Draws into whatever framebuffer and viewport are currently bound.
  draw(src, { form = 1, appear = 1, time = 0, alt = null, altMix = 0, eyes = [9, 9, 9, 9], zone = [0.152, 0.150], cam = [0, 0, 1], poke = [0, 0, 0.1, 0], words = 1 } = {}) {
    const { gl, cols, rows } = this;
    const common = { u_src: src, u_alt: alt || this.blank, u_altMix: alt ? altMix : 0 };
    const settled = Math.max(0, (form - 0.72) / 0.28);
    gl.bindVertexArray(this.vao);
    gl.disable(gl.BLEND);
    if (!this.alone) {
      this.under.use().set({ ...common, u_grain: 0.034 * (1 - words), u_time: time, u_amount: (1 - 0.17 * words) * settled * settled * (3 - 2 * settled) * appear });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    if (words <= 0 && form >= 1 && poke[3] <= 0.001) return;      // nothing but skin to show
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.prog.use().set({
      ...common, u_atlas: this.atlas, u_chars: this.chars, u_grid: [cols, rows], u_atlasGrid: this.atlasGrid,
      u_form: form, u_appear: appear, u_time: time, u_aspect: this.aspect, u_lod: Math.log2(src.w / cols), u_poke: poke, u_words: words, u_eyes: eyes, u_zone: zone, u_cam: cam, u_heart: this.heart, u_alone: this.alone ? 1 : 0,
    });
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, cols * rows);
    gl.disable(gl.BLEND);
  }
}
