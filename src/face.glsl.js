// Everything about the face that is maths rather than geometry.
// Units are millimetres, using real eye proportions: 62 mm between pupils,
// ~30 mm wide eyes, ~12.6 mm iris. x is right, y is up, z comes toward you.

export const COMMON = `
precision highp float;
#define PI 3.14159265

uniform vec2  u_blink;    // 0 open .. 1 closed, for (screen-left eye, screen-right eye)
uniform vec2  u_gaze;     // radians, right / up
uniform float u_smile;    // lower lids push up
uniform vec2  u_brow;     // brow lift in mm per eye
uniform vec4  u_head;     // xy offset mm, z tilt radians, w zoom
uniform float u_relax;    // how far the upper lids rest down: 0 staring, 0.2 dreamy

uniform vec2  u_turn;     // head turned to one side: (squeeze, perspective); (1, 0) faces us
uniform vec2  u_frame;    // where the camera points, mm
uniform float u_depth;    // how much nearer parts slide sideways because of the turn
uniform float u_real;     // 1: photographic skin, 0: soft portrait skin
uniform vec4  u_browA;    // brow: height, arch, drop at the tail, thickness
uniform vec3  u_browX;    // brow: start, length, tint of the skin under it
uniform float u_veil;     // 1 with the black veil on

const float EYE_X = 31.0;     // half the distance between the eyes
const float BALL_R = 14.5;
const vec2  BALL_C = vec2(0.8, 0.75);
const float IRIS_R = 6.35;
const vec2  VIEW = vec2(59.0, 33.1875);   // half the visible field, 16:9
const vec2  VIEW_C = vec2(0.0, 2.6);

float sat(float x) { return clamp(x, 0.0, 1.0); }
float sabs(float x) { return sqrt(x * x + 6.0); }      // abs() without a crease down the nose

// Lid curves live in "local" eye space: x grows from the nose outward.
float lidU(float x) { return clamp((x + 15.2) / 30.6, 0.0, 1.0); }
float lidBase(float u) { return mix(-1.9, 1.5, smoothstep(0.0, 1.0, u)); }

float creaseWobble(float x, float side) {
  return u_real * (0.26 * sin(x * 0.23 + side * 2.0) + 0.07 * sin(x * 0.61 + 1.0 + side * 3.0));
}
float upperOpen(float u) {
  float s = pow(max(sin(PI * pow(u, 0.86)), 0.0), 0.72);
  return lidBase(u) + 6.55 * s;
}
float lowerOpen(float u) {
  float s = pow(max(sin(PI * pow(u, 1.22)), 0.0), 0.88);
  return lidBase(u) - (4.9 - 1.5 * u_smile) * s;
}
float lidClosed(float u) {
  return lidBase(u) - 3.5 * pow(max(sin(PI * u), 0.0), 0.92);
}
// The upper lid rides along with vertical gaze, like a real one.
float upperLid(float u, float blink) {
  float open = upperOpen(u) + u_gaze.y * 7.0 * sin(PI * u);
  return mix(open, lidClosed(u), 1.0 - (1.0 - blink) * (1.0 - u_relax));
}
float lowerLid(float u, float blink) {
  float open = lowerOpen(u) + u_gaze.y * 2.0 * sin(PI * u);
  return mix(open, lidClosed(u), smoothstep(0.35, 1.0, blink) * 0.25 + 0.75 * smoothstep(0.8, 1.0, blink));
}

// Picture uv (0..1) <-> face millimetres
// How far the nose, brow bone and temples stand in front of or behind the eyes, mm
float standOff(vec2 p) {
  float down = smoothstep(16.0, -34.0, p.y), w = p.x / mix(9.5, 14.6, down);
  float side = max(sabs(p.x) - 20.0, 0.0);
  return mix(5.2, 17.5, down * down * 0.55 + down * 0.45) * exp(-w * w) * mix(0.35, 1.0, smoothstep(30.0, 6.0, p.y))
       + 6.5 * smoothstep(3.0, 21.0, p.y) - 0.0060 * side * side;
}
vec2 uvToFace(vec2 uv) {
  vec2 p = (uv * 2.0 - 1.0) * VIEW / u_head.w;
  float c = cos(u_head.z), s = sin(u_head.z);
  p = mat2(c, -s, s, c) * p + VIEW_C + u_frame;
  float x = p.x / (u_turn.x - u_turn.y * p.x);
  vec2 g = vec2(x, p.y * (1.0 + u_turn.y * x)), f = g;
  if (u_depth > 0.0) for (int i = 0; i < 6; i++) f.x = g.x + u_depth * standOff(f);     // settles on the point that slid here
  return f - u_head.xy;
}
vec2 faceToClip(vec2 f) {
  f += u_head.xy;
  f.x -= u_depth * standOff(f);
  vec2 p = vec2(u_turn.x * f.x, f.y) / (1.0 + u_turn.y * f.x) - VIEW_C - u_frame;
  float c = cos(u_head.z), s = sin(u_head.z);
  p = mat2(c, s, -s, c) * p;
  return p * u_head.w / VIEW;
}
// How much bigger things look here than straight ahead
float nearer(float x) { return 1.0 / (1.0 + u_turn.y * x); }

// Each brow moves on its own; the skin between them stretches from one to the other
float browLift(float x) { return mix(u_brow.x, u_brow.y, smoothstep(-11.0, 11.0, x)); }
float browV(float ex) { return (ex - u_browX.x) / u_browX.y; }
float browY(float v) {
  return u_browA.x + u_browA.y * sin(PI * 0.68 * pow(clamp(v, 0.0, 1.0), 0.9)) - u_browA.z * smoothstep(0.62, 1.0, v);
}
`;

const NOISE = `
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= 0.5; }
  return s;
}
`;

// ---------------------------------------------------------------------------
// Pass 1: sculpt the skin as a height field. Output: normal.xy, height, 1.
export const SCULPT_FRAG = `#version 300 es
${COMMON}
${NOISE}
in vec2 v_uv;
out vec4 o;

float smax(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return max(a, b) + h * h * k * 0.25;
}
float bell(float x) { return exp(-x * x); }

float skinHeight(vec2 p) {
  float side = p.x < 0.0 ? 0.0 : 1.0;
  float blink = side < 0.5 ? u_blink.x : u_blink.y;
  float lift = browLift(p.x);
  vec2 e = vec2(sabs(p.x) - EYE_X, p.y);
  float ax = sabs(p.x);

  // Face curving away toward the temples
  float h = -0.0052 * pow(max(ax - 20.0, 0.0), 2.0);

  // Forehead, brow ridge
  h += 4.4 * smoothstep(3.0, 27.0, p.y - 0.10 * lift);
  h += 2.3 * bell((p.y - 17.5 - lift * 0.6 + 0.004 * pow(e.x - 2.0, 2.0)) / 5.5) * smoothstep(48.0, 14.0, ax);

  // Nose: narrow between the eyes, wider and taller going down
  float down = smoothstep(16.0, -34.0, p.y);
  float nw = mix(8.8, 14.6, down);
  h += mix(5.2, 17.5, down * down * 0.55 + down * 0.45) * bell(p.x / nw) * mix(0.12, 1.0, smoothstep(30.0, 6.0, p.y));

  // Hollow between the nose and the eye, and under the brow bone
  h -= 0.9 * bell((e.x + 16.0) / 8.0) * bell((e.y - 1.0) / 12.0);
  h -= 1.7 * bell((e.x - 2.0) / 15.0) * bell((e.y - 10.5) / 5.0);

  // Cheek
  h += 6.5 * smoothstep(-11.0, -34.0, p.y) * bell((e.x - 7.0) / 24.0);

  // Lids stretched over the eyeball
  vec2 b = e - BALL_C;
  float rl = BALL_R + 2.2;
  float b2 = dot(b, b);
  float ball = 2.6 - b2 / (2.0 * rl) - b2 * b2 * 5.5e-5;
  h = smax(h - 1.4, ball - 1.3 * smoothstep(-2.0, -11.0, b.y), 10.5);

  float u = lidU(e.x);
  float win = smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.86, u);
  float yu = upperLid(u, blink), yl = lowerLid(u, blink);

  // Crease: skin folds over the upper lid when open, irons out when closed
  h += u_real * (0.75 * (noise(p * 0.15 + 3.0) - 0.5) + 0.15 * (noise(mat2(0.8, 0.6, -0.6, 0.8) * p * 0.42 + 11.0) - 0.5));
  float crease = upperOpen(u) + 1.55 + 0.95 * sin(PI * pow(u, 0.8)) + lift * 0.18 + creaseWobble(e.x, side);
  float openK = 1.0 - 0.72 * blink;
  float dc = p.y - crease;
  float winC = smoothstep(0.0, 0.20, u) * smoothstep(1.0, 0.76, u);
  h += openK * winC * (1.05 * smoothstep(-0.35, 0.75, dc) * exp(-max(dc, 0.0) / 6.5) - 0.42 * mix(0.55, 1.0, u) * bell(dc / 0.62) - 0.10 * bell((dc + 1.5) / 0.4));

  // Lid edge has a little thickness
  h += 0.55 * win * smoothstep(1.7, 0.2, p.y - yu) * step(yu - 0.4, p.y);
  h += 0.5 * win * smoothstep(1.5, 0.2, yl - p.y) * step(p.y, yl + 0.4);

  // Soft roll under the eye (the cute bit) and the groove below it
  float under = yl - p.y;
  h += (0.16 + 0.62 * u_smile) * win * bell((under - 2.9) / 2.2);
  h -= (0.04 + 0.20 * u_smile) * win * bell((under - 7.0) / 3.2);
  return h;
}

void main() {
  vec2 p = uvToFace(v_uv);
  const float d = 0.16;
  float h = skinHeight(p);
  float hx = skinHeight(p + vec2(d, 0)) - skinHeight(p - vec2(d, 0));
  float hy = skinHeight(p + vec2(0, d)) - skinHeight(p - vec2(0, d));
  vec3 n = normalize(vec3(-hx, -hy, 2.0 * d));
  o = vec4(n.xy, h, 1.0);
}`;

// ---------------------------------------------------------------------------
// The light: one main light, a softer one from the other side, and the room.
// Their colours and directions come from the look (see looks.js).
const LIGHT = `
uniform vec3 u_key, u_keyCol, u_fill, u_fillCol, u_sky;
uniform vec2 u_fall;       // how light changes across the face, left to right
#define KEY u_key
#define KEY_COL u_keyCol
#define FILL u_fill
#define FILL_COL u_fillCol
#define SKY u_sky
vec3 toLinear(vec3 c) { return pow(c, vec3(2.2)); }
`;

// Pass 2: how much light lands on each point of skin (no colour of its own yet).
// rgb: light, a: how much of it is direct sun.
export const LIGHT_FRAG = `#version 300 es
${COMMON}
${NOISE}
${LIGHT}
in vec2 v_uv;
out vec4 o;
uniform sampler2D u_sculpt;
uniform float u_time;

float near_;       // size of a millimetre at this pixel, set first thing in main
vec2 toUv(vec2 mm) {
  float c = cos(u_head.z), s = sin(u_head.z);
  return mat2(c, s, -s, c) * mm * near_ / (2.0 * VIEW);
}

float shadow(float z) {
  // March the height field toward the sun, keeping the softest miss
  float s = 1.0, j = hash(gl_FragCoord.xy);
  vec2 dir = toUv(KEY.xy);
  for (int i = 0; i < 16; i++) {
    float t = 0.9 + (float(i) + j * 0.8) * 2.1;
    s = min(s, 0.5 + 0.5 * (z + KEY.z * t - texture(u_sculpt, v_uv + dir * t).z) / (0.32 * t + 0.45));
  }
  return smoothstep(0.0, 1.0, sat(s));
}

float occlusion(float z) {
  float a = 0.0, j = hash(gl_FragCoord.yx + 7.0) * 6.28;
  for (int i = 0; i < 12; i++) {
    float an = float(i) * 2.39996 + j, r = 1.0 + 9.0 * float(i) / 12.0;
    a += sat((texture(u_sculpt, v_uv + toUv(vec2(cos(an), sin(an)) * r)).z - z) / r - 0.04);
  }
  return exp(-a / 12.0 * 2.5);
}

void main() {
  vec2 p = uvToFace(v_uv);
  near_ = u_head.w * nearer(p.x);
  vec3 s = texture(u_sculpt, v_uv).xyz;
  // The space between the brows stays clean and evenly lit: no spot, no mark
  float glabella = exp(-pow(p.x / 19.0, 2.0) - pow((p.y - 9.0) / 13.0, 2.0));
  s.xy *= 1.0 - 0.66 * glabella;
  vec3 n = vec3(s.xy, sqrt(max(1.0 - dot(s.xy, s.xy), 0.02)));
  float sh = mix(shadow(s.z), 0.90, 0.85 * glabella);
  float ao = mix(occlusion(s.z), 1.0, 0.8 * glabella);
  vec2 ue = vec2(sabs(p.x) - EYE_X, p.y);
  float rested = 0.72 * exp(-pow((ue.x + 3.0) / 20.0, 2.0) - pow((ue.y + 9.5) / 6.5, 2.0));
  sh = mix(sh, 1.0, rested); ao = mix(ao, 1.0, rested);
  n = normalize(mix(n, vec3(-0.10, 0.05, 1.0), rested * 0.55));

  // A soft band of sun lies across the eyes; the edges of the face sit in shade
  float q = p.y * 0.95 + p.x * 0.20 + 1.6 * (noise(p * 0.07 + u_time * 0.03) - 0.5);
  float band = smoothstep(-44.0, -14.0, q) * smoothstep(33.0, 13.0, q);
  float sun = mix(0.50, 1.10, band) * mix(u_fall.x, u_fall.y, smoothstep(-22.0, 56.0, p.x));

  float key = pow(max((dot(n, KEY) + 0.16) / 1.16, 0.0), 1.15) * sh * sun;
  vec3 e = KEY_COL * key;
  e += FILL_COL * max(dot(n, FILL) * 0.75 + 0.25, 0.0) * ao;
  e += SKY * ao * (0.75 + 0.25 * n.y);
  o = vec4(e, sh * sun);
}`;

// ---------------------------------------------------------------------------
// Pores, freckles and blotches never change, so they are drawn once at start-up
// into two maps of the whole face instead of being worked out for every frame.
const SKIN_MAP = `
const vec2 MAP = vec2(68.0, 43.0);        // half its size in mm, a little beyond the picture
vec2 skinUv(vec2 p) { return (p - VIEW_C) / (2.0 * MAP) + 0.5; }
`;

export const DETAIL_FRAG = `#version 300 es
${COMMON}
${NOISE}
${SKIN_MAP}
in vec2 v_uv;
out vec4 o;
uniform float u_tone;       // 0: pores, 1: colour

// Tiny pits, one per cell
float pits(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d = 1.0;
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    vec2 g = vec2(float(x), float(y)) + (step(0.5, f) - 1.0);
    vec2 h = vec2(hash(i + g), hash(i + g + 31.7));
    d = min(d, length(g + 0.2 + 0.6 * h - f));
  }
  return smoothstep(0.03, 0.27, d);
}

float pores(vec2 p) {
  mat2 a = mat2(0.80, 0.60, -0.60, 0.80);
  vec2 w = p + 0.35 * vec2(noise(p * 1.7), noise(p * 1.7 + 19.0));
  return mix(0.8, pits(a * w * 2.3), 0.35 + 0.65 * noise(w * 0.6 + 4.0)) * 0.65 + pits(a * a * w * 3.9 + 5.0) * 0.35;
}

void main() {
  vec2 p = (v_uv - 0.5) * 2.0 * MAP + VIEW_C;
  if (u_tone < 0.5) {
    const float d = 0.11;
    float h = pores(p);
    o = vec4(pores(p + vec2(d, 0)) - h, pores(p + vec2(0, d)) - h, h, 0.55 + 0.75 * smoothstep(0.35, 0.7, fbm(p * 0.21 + 40.0)));
    return;
  }
  vec3 c = vec3(1.0);
  float blot = fbm(p * 0.13 + 3.0), fine = fbm(p * 0.9 + 17.0);
  c *= mix(vec3(0.97, 0.88, 0.86), vec3(1.03, 1.05, 1.05), smoothstep(0.25, 0.70, blot));
  c *= mix(vec3(0.985, 0.94, 0.93), vec3(1.01, 1.03, 1.03), smoothstep(0.3, 0.7, fine));

  // A few faint sun freckles, on the cheeks and nose only
  vec2 fc = floor(p * 0.62), ff = fract(p * 0.62);
  float fr = smoothstep(0.30, 0.10, length(ff - 0.25 - 0.5 * vec2(hash(fc + 3.0), hash(fc + 8.0)))) * step(0.62, hash(fc + 20.0)) * (0.4 + 0.6 * hash(fc + 40.0));
  c *= 1.0 - vec3(0.10, 0.20, 0.24) * fr * smoothstep(-8.0, -17.0, p.y) * exp(-pow((abs(p.x) - 13.0) / 20.0, 2.0));
  o = vec4(c / 1.25, 1.0);
}`;

// ---------------------------------------------------------------------------
// Pass 3: skin and eyes.
export const FACE_FRAG = `#version 300 es
${COMMON}
${NOISE}
${LIGHT}
${SKIN_MAP}
in vec2 v_uv;
out vec4 o;
uniform sampler2D u_sculpt;
uniform sampler2D u_light;
uniform sampler2D u_detail;   // pore slope xy, pore height, oiliness
uniform sampler2D u_tone;     // unevenness of the skin colour
uniform vec2  u_pupil;     // pupil radius as a fraction of the iris, per eye
uniform float u_time;
uniform vec3  u_irisTint;
uniform vec4  u_irisCore;  // colour round the pupil; w: how light the gaps between fibres are
uniform vec4  u_window;    // reflected window: x, y, size, warmth
uniform vec3  u_skin;
uniform vec4  u_lid;       // eyeshadow colour; w: how far it smokes into the crease
uniform vec2  u_bleed;     // least green and blue left in thin shadows

// What the eyes are looking at: a glowing window, and its light coming back off the room
vec3 room(vec3 r, float wide) {
  vec3 c = mix(vec3(0.030, 0.018, 0.020), vec3(0.16, 0.10, 0.10), smoothstep(-0.1, 0.9, r.y));
  vec2 q = r.xy - u_window.xy;
  q = mat2(0.97, 0.24, -0.24, 0.97) * q;
  q.x += q.y * q.y * 0.5;                                         // the cornea bends straight edges
  vec2 w = abs(q) - u_window.z * (vec2(0.155, 0.215) - mix(0.08, 0.125, u_real));
  float d = length(max(w, 0.0)) + min(max(w.x, w.y), 0.0) - mix(0.08, 0.125, u_real) * u_window.z;
  c += mix(mix(vec3(0.86, 0.94, 1.0), vec3(1.0, 0.70, 0.46), u_window.w), vec3(1.0, 0.95, 0.90), smoothstep(-0.18, 0.16, q.y)) * 4.4 * smoothstep(0.055 + wide, -0.060 - wide, d);
  float a = atan(r.y, r.x) + 0.72, m = length(r.xy);
  c += vec3(1.0, 0.72, 0.52) * 0.22 * exp(-pow((m - 0.60) / (0.055 + wide), 2.0)) * exp(-pow(a / 0.42, 2.0));
  return c;
}

// Light that enters skin comes out again a little way off: red furthest, blue
// hardly at all. This is what makes shadows glow warm at the edges.
float near_;
vec3 scattered() {
  float c = cos(u_head.z), s = sin(u_head.z);
  mat2 m = mat2(c, s, -s, c);
  vec2 k = vec2(near_) / (2.0 * VIEW);
  vec3 sum = texture(u_light, v_uv).rgb * vec3(0.25, 0.70, 1.0), wt = vec3(0.25, 0.70, 1.0);
  float j = hash(gl_FragCoord.xy) * 6.28;
  for (int i = 0; i < 14; i++) {
    float r = 3.4 * sqrt((float(i) + 0.5) / 14.0), a = float(i) * 2.39996 + j;
    vec3 w = exp(-r * r / (2.0 * vec3(1.45, 0.72, 0.45) * vec3(1.45, 0.72, 0.45)));
    sum += textureLod(u_light, v_uv + m * vec2(cos(a), sin(a)) * r * k, 1.0).rgb * w;
    wt += w;
  }
  sum /= wt;
  // Thin folds would otherwise fill with nothing but red
  return max(sum, sum.r * vec3(1.0, u_bleed));
}

// Silky lines in the thin skin round the eye. They move with the lids.
float lines(vec2 e, float under, float above) {
  if (above > 0.0) return noise(vec2(e.x * 0.35, above * 3.6));
  return noise(vec2(e.x * 0.55 + under * 0.25, under * 3.1)) * 0.6 + noise(vec2(e.x * 1.1 - under * 0.8, under * 4.7 + 9.0)) * 0.4;
}

vec3 shadeSkin(vec2 p, vec2 e, vec3 s, float blink, float lift) {
  float u = lidU(e.x), yu = upperLid(u, blink), yl = lowerLid(u, blink);
  float above = p.y - yu, below = yl - p.y;
  float win = smoothstep(0.0, 0.12, u) * smoothstep(1.0, 0.86, u);
  float glabella = exp(-pow(p.x / 19.0, 2.0) - pow((p.y - 9.0) / 13.0, 2.0));
  vec4 L = texture(u_light, v_uv);

  // Skin is thin and lined near the eye, porous on the nose and cheeks
  float thin = smoothstep(1.65, 0.60, length((e - vec2(0.5, -0.5)) / vec2(19.0, 12.0)));
  const float d = 0.11;
  vec4 D = texture(u_detail, skinUv(p));
  float h0 = mix(D.z, lines(e, below, above), thin);
  vec2 g = D.xy;
  if (thin > 0.0) {
    float l0 = lines(e, below, above);
    g = mix(g, vec2(lines(e + vec2(d * sign(p.x), 0), below, above), lines(e + vec2(0, d), below - d, above + d)) - l0, thin);
  }
  g *= mix(0.34, 0.22, thin) * (1.0 - 0.45 * glabella) * mix(1.0, 1.45, u_real);
  vec2 ns = s.xy * (1.0 - 0.66 * glabella);
  vec3 n = normalize(vec3(ns - g * 0.55, sqrt(max(1.0 - dot(ns, ns), 0.02))));

  // Colour under the surface: uneven, warm, with a flush over the cheeks and nose
  vec3 alb = u_skin;
  alb *= mix(vec3(1.0), texture(u_tone, skinUv(p)).rgb * 1.25, mix(1.0, 0.72, u_real));
  float flush = smoothstep(-7.0, -24.0, p.y) * exp(-pow((e.x - 6.0) / 19.0, 2.0)) + 0.55 * smoothstep(-8.0, -30.0, p.y) * exp(-pow(p.x / 11.0, 2.0));
  alb = mix(alb, alb * vec3(1.03, 0.66, 0.68), sat(flush) * 0.62);
  float halo = exp(-pow(length((e - vec2(0.5, 0.5)) / vec2(17.0, 11.0)), 2.0) * 0.9);
  alb = mix(alb, alb * vec3(0.96, 0.80, 0.82), 0.62 * halo);
  // Tired brown-rose shade that everyone has round the eyes, deepest by the nose
  float ring_ = exp(-pow(length((e - vec2(-1.5, 1.5)) / vec2(19.5, 12.5)), 2.4)) * (0.75 + 0.5 * noise(p * 0.35 + 50.0));
  alb = mix(alb, alb * vec3(0.60, 0.515, 0.515), u_real * sat(ring_) * mix(0.85, 0.50, smoothstep(-14.0, 6.0, e.x)));
  alb = mix(alb, alb * vec3(0.90, 0.80, 0.86), 0.35 * win * exp(-pow((below - 4.5) / 3.4, 2.0)));      // cooler, thinner skin
  alb = mix(alb, alb * vec3(1.02, 0.66, 0.62), mix(0.55, 0.28, u_real) * exp(-pow((e.x + 15.5) / 3.4, 2.0) - pow((e.y + 1.2) / 3.2, 2.0)));
  alb = mix(alb, alb * vec3(0.92, 0.70, 0.68), mix(0.50, 0.28, u_real) * win * smoothstep(1.7, 0.0, below) * step(0.0, below));

  float fold = upperOpen(u) + 1.55 + 0.95 * sin(PI * pow(u, 0.8)) + lift * 0.18 + creaseWobble(e.x, p.x < 0.0 ? 0.0 : 1.0);
  float foldIn = smoothstep(0.04, 0.34, u) * smoothstep(1.0, 0.80, u) * (1.0 - 0.85 * blink);
  float dcr = p.y - fold;
  alb *= mix(vec3(1.0), u_lid.rgb, u_lid.w * exp(-pow((dcr - 0.4) / 3.0, 2.0)) * smoothstep(0.0, 0.45, u) * smoothstep(1.18, 0.80, u) * (1.0 - 0.6 * blink));
  float foldLine = foldIn * mix(0.75, 0.62, u_real) * (exp(-pow(dcr / mix(0.26, 0.20, u_real), 2.0)) + mix(0.56, 0.40, u_real) * exp(-pow((dcr + 0.45) / 1.0, 2.0)));
  // Finer creases above and below the main one
  foldLine += u_real * foldIn * (0.30 * exp(-pow((dcr + 1.15 + 0.5 * sin(e.x * 0.21)) / 0.16, 2.0)) * smoothstep(0.30, 0.55, u) + 0.24 * exp(-pow((dcr - 1.5 - 0.6 * sin(e.x * 0.17 + 1.0)) / 0.20, 2.0)) * smoothstep(0.75, 0.35, u));

  // Soft rose-brown on the lid, melting upward instead of ending in an edge
  float reach = mix(5.0, 8.0, u);
  float lidZone = exp(-pow(max(above, 0.0) / reach, 1.6)) * smoothstep(-0.3, 0.3 + 3.0 * smoothstep(13.0, 17.5, e.x), above) * smoothstep(-16.5, -7.0, e.x) * smoothstep(19.5, 11.0, e.x);
  alb = mix(alb, alb * u_lid.rgb, lidZone * mix(0.50, 0.95, smoothstep(0.25, 1.0, u)));

  vec3 light = scattered();
  vec3 col = alb * light;
  col *= mix(vec3(1.0), mix(vec3(0.42, 0.37, 0.38), vec3(0.34, 0.37, 0.41), u_real), sat(foldLine) * mix(0.55, 1.0, u));
  col *= 1.0 + dot(-g, KEY.xy) * 0.85 * L.a - 0.10 * (1.0 - h0) * (1.0 - thin);

  // Sheen: a broad soft layer plus a tighter moist one, broken up by the relief
  vec3 hv = normalize(KEY + vec3(0, 0, 1));
  float nh = max(dot(n, hv), 0.0), oil = D.w;
  float spec = 0.045 * pow(nh, 11.0) + 0.060 * pow(nh, 46.0) * oil;
  spec += u_real * (0.022 * pow(nh, 14.0) + 0.060 * pow(nh, 55.0) * oil) * (0.75 + 0.5 * noise(p * 2.3));
  spec *= 1.0 - 0.72 * u_real * thin;                                 // the thin skin round the eye is matte
  spec += 0.055 * lidZone * pow(nh, 20.0) * (0.6 + 1.6 * pow(hash(floor(p * 7.0)), 10.0));              // satin shimmer
  col += KEY_COL * spec * L.a * (0.35 + 0.85 * h0);
  float rim = pow(1.0 - n.z, 2.0) * max(dot(n, FILL), 0.0);
  col += FILL_COL * rim * 0.9;

  // Depth right at the lash roots, smudged like slept-in kajal rather than drawn on
  float root = exp(-pow(max(above, 0.0) / mix(0.32, 0.80, smoothstep(0.1, 0.9, u)), 1.4)) * smoothstep(-0.5, 0.0, above) * smoothstep(0.03, 0.22, u) * smoothstep(1.0, 0.90, u);
  vec2 w = e - vec2(14.6, upperLid(0.96, blink) + 0.5);
  w = mat2(0.88, -0.47, 0.47, 0.88) * w;
  float smoke = exp(-pow(w.y / 1.3, 2.0)) * smoothstep(-5.0, -0.5, w.x) * smoothstep(5.5, 0.0, w.x) * step(0.0, above);
  root = max(root, 0.42 * smoke);
  root = max(root, 0.46 * exp(-pow(max(below, 0.0) / 0.55, 1.5)) * smoothstep(-0.3, 0.0, below) * smoothstep(0.30, 0.85, u) * smoothstep(1.0, 0.92, u));
  col = mix(col, vec3(0.020, 0.010, 0.009) + col * 0.10, sat(root) * 0.90);

  // Soft tint under the brow hairs
  float v = browV(e.x), by = browY(v) + lift;
  float bt = u_browA.w * mix(2.7, 1.8, sat(v)) * smoothstep(1.06, 0.55, v);
  float brow = smoothstep(bt + 1.5, bt * 0.10, abs(p.y - by)) * smoothstep(-0.05, 0.26, v) * smoothstep(1.04, 0.82, v);
  brow *= mix(1.0, 0.55 + 0.75 * noise(vec2(e.x * 0.9, p.y * 0.9)), u_real);
  col = mix(col, col * vec3(0.42, 0.32, 0.29), u_browX.z * brow);

  // Shade under the hair on either side
  float hairR = smoothstep(42.0, 57.0, p.x + 0.06 * p.y + 2.2 * sin(p.y * 0.09));
  float hairL = smoothstep(51.0, 61.0, -p.x + 1.5 * sin(p.y * 0.07 + 1.0));
  col = mix(col, vec3(0.030, 0.014, 0.010) + col * 0.10, max(hairR, hairL * 0.75) * (1.0 - u_veil));
  return col;
}

vec3 shadeEye(vec2 p, vec2 e, float side, float blink) {
  float sgn = side < 0.5 ? -1.0 : 1.0;
  float u = lidU(e.x);
  float yu = upperLid(u, blink), yl = lowerLid(u, blink);
  vec2 b = (e - BALL_C) * vec2(sgn, 1.0);        // world orientation, so light agrees on both eyes
  float r2 = min(dot(b, b), BALL_R * BALL_R * 0.985);
  vec3 n = vec3(b, sqrt(BALL_R * BALL_R - r2)) / BALL_R;
  vec4 L = textureLod(u_light, v_uv, 2.5);

  // Where is this point in the iris' own frame?
  vec2 g = u_gaze + vec2(-sgn * 0.022, 0.0);     // eyes converge slightly on the viewer
  vec3 fwd = normalize(vec3(sin(g.x) * cos(g.y), sin(g.y), cos(g.x) * cos(g.y)));
  vec3 rt = normalize(cross(vec3(0, 1, 0), fwd));
  vec3 up = cross(fwd, rt);
  vec2 q = vec2(dot(n, rt), dot(n, up)) * BALL_R;
  // The head is turned but the eyes look at us, so each iris must still look round
  float w = 1.0 + u_turn.y * sgn * EYE_X;
  q.x *= mix(1.0, u_turn.x / w, 0.85);
  float rad = length(q) / IRIS_R;

  // The white of the eye: warm ivory, pinker toward the corners, faint veins
  float corner = sat(smoothstep(0.34, 0.02, u) + smoothstep(0.70, 1.0, u));
  vec3 scl = mix(vec3(0.70, 0.635, 0.605), vec3(0.58, 0.34, 0.31), corner * 0.72);
  float web = abs(fbm(b * vec2(0.34, 0.75) + sgn * 9.0) - 0.47);
  scl = mix(scl, vec3(0.60, 0.21, 0.18), smoothstep(0.035, 0.0, web) * smoothstep(1.15, 2.1, rad) * 0.24);
  scl *= 0.94 + 0.12 * fbm(b * 0.5 + 5.0);

  // Iris: sink the pattern behind the cornea, then draw the fibres in polar space
  vec2 iq = q / IRIS_R;
  iq -= (fwd.xy - b / BALL_R) * 0.10 * (1.0 - sat(rad * rad));
  float ir = length(iq), an = atan(iq.y, iq.x);
  float pr = (side < 0.5 ? u_pupil.x : u_pupil.y) * (1.0 + 0.012 * sin(an * 3.0 + sgn));
  float t = sat((ir - pr) / (1.0 - pr));         // 0 at the pupil edge, 1 at the rim
  vec2 ring = vec2(cos(an), sin(an));
  float warp = fbm(ring * 3.0 + ir * 2.0 + sgn * 4.0);
  float f1 = noise(vec2(an * 19.0 + warp * 4.0, t * 1.8 + sgn * 5.0));
  float f2 = noise(vec2(an * 47.0 + warp * 6.0, t * 3.0 + 11.0));
  float f3 = fbm(ring * 7.0 + t * 1.3 + sgn);
  float fibre = pow(0.42 * f1 + 0.28 * f2 + 0.30 * f3, 1.4) * 1.75;
  // Real irises are patchy: cloudy sectors, and faint rings where the pupil has pulled
  float cloud = fbm(iq * 2.6 + sgn * 3.0);
  fibre = mix(fibre, fibre * 0.62 + 0.50 * cloud, u_real) * (1.0 - u_real * 0.13 * smoothstep(0.35, 0.65, sin(t * 21.0 + 2.5 * warp + 1.5 * sin(an * 2.0))));
  float col0 = 0.20 + 0.10 * (noise(vec2(an * 5.0, sgn)) - 0.5) + 0.04 * f1;
  vec3 deep = u_irisTint * u_irisCore.w, mid = u_irisTint * 0.80, gold = u_irisCore.rgb;
  vec3 iris = mix(deep, mid, fibre);
  iris = mix(iris, gold * (0.30 + 0.9 * fibre), 0.50 * smoothstep(0.75, 0.05, t));
  iris += gold * smoothstep(0.13, 0.0, abs(t - col0)) * 0.20 * fibre;
  iris *= 1.0 - 0.35 * smoothstep(0.58, 0.75, noise(ring * 5.0 + vec2(t * 2.5, sgn * 3.0))) * smoothstep(0.1, 0.5, t);
  // Sun entering from the upper left pools as honey on the opposite side
  float pool = sat(dot(normalize(iq + 1e-4), -normalize(KEY.xy)) * 0.5 + 0.5);
  iris *= 0.58 + mix(1.05, 1.9, u_window.w) * pow(pool, 2.6) * smoothstep(0.1, 0.6, ir) * smoothstep(1.06, 0.72, ir);
  iris *= mix(1.0, 0.16, smoothstep(0.66, 1.0, ir + u_real * 0.05 * (noise(ring * 4.0 + 8.0) - 0.5)));
  iris *= mix(vec3(1.0), mix(vec3(0.80, 0.90, 0.98), vec3(1.22, 1.08, 0.88), smoothstep(0.35, 0.65, noise(ring * 1.6 + 2.0 * t + sgn * 7.0))), u_real * 0.8);
  iris *= smoothstep(-0.05, 0.10, ir - pr);
  float inIris = smoothstep(1.06 + 0.04 * u_real, 0.93 - 0.03 * u_real, rad);
  vec3 alb = mix(scl * mix(1.0, 0.62, smoothstep(1.32, 1.0, rad)), iris, inIris);

  // The ball is lit like the skin round it, then shaded by its lids and lashes
  float gapU = yu - p.y, gapL = p.y - yl;
  float streak = noise(vec2(e.x * 1.5 + gapU * 0.25, 2.0)) - 0.5;
  float lid = mix(0.10, 1.0, smoothstep(-0.3, 4.4 + 1.6 * u_real, gapU + (0.5 - 0.28 * u_real) * streak));
  lid *= mix(0.60, 1.0, smoothstep(0.0, 2.0, gapL));
  lid *= mix(0.40, 1.0, smoothstep(0.02, 0.26, u)) * mix(0.34, 1.0, smoothstep(1.0, 0.76, u));
  float round_ = 0.55 + 0.45 * sat(dot(n, KEY) * 0.9 + 0.18);
  vec3 light = L.rgb * 0.86 + SKY * 0.6;
  vec3 col = alb * light * lid * mix(round_, 1.0, 0.45 * inIris);

  // Pink inner corner, moist
  float car = smoothstep(1.0, 0.35, length((e - vec2(-13.4, -1.5)) / vec2(2.8, 1.7)));
  float bumps = noise(e * 2.6);
  col = mix(col, vec3(0.62, 0.27, 0.235) * light * 0.62 * (0.80 + 0.28 * bumps), car * 0.85);
  col += KEY_COL * L.a * car * 0.05 * smoothstep(0.45, 1.0, bumps) * smoothstep(0.6, 0.0, abs(e.y + 1.1));

  // Wet reflections. The cornea bulges, so it bends reflections more than the white does.
  float cor = smoothstep(1.14, 0.88, rad);
  vec3 nc = normalize(vec3(b + (q / IRIS_R) * 3.9 * cor - fwd.xy * 2.0 * cor, sqrt(BALL_R * BALL_R - r2)) / BALL_R);
  nc.xy += 0.014 * (vec2(noise(e * 1.1 + u_time * 0.05), noise(e * 1.1 + 9.0)) - 0.5);
  nc = normalize(nc);
  vec3 rf = reflect(vec3(0, 0, -1), nc);
  float fres = 0.030 + 0.97 * pow(1.0 - sat(nc.z), 5.0);
  float under = smoothstep(-0.2, 2.4, gapU + 1.5 * streak);          // lashes break up the top of the reflection
  col += room(rf, mix(0.12, 0.0, cor)) * mix(0.30, 1.0, cor) * fres * 6.2 * under * mix(0.55, 1.0, sat(L.a)) * smoothstep(0.06, 0.30, u) * smoothstep(1.0, 0.86, u);

  // Wet rim of the lower lid, with the light caught in the tear line
  float ends = smoothstep(0.05, 0.25, u) * smoothstep(1.0, 0.84, u);
  float wl = smoothstep(0.95, 0.45, gapL) * smoothstep(0.02, 0.18, u) * smoothstep(1.0, 0.93, u);
  col = mix(col, vec3(0.66, 0.315, 0.275) * mix(vec3(1.0), vec3(0.95, 1.18, 1.20), u_real) * light * 0.66 * (1.0 + u_real * 0.35 * (noise(e * 1.7) - 0.5)), wl * mix(0.86, 0.74, u_real));
  float tear = exp(-pow((gapL - 1.0) / 0.26, 2.0)) * ends;
  col += KEY_COL * tear * (0.035 + 0.30 * pow(noise(vec2(e.x * 0.8 + 4.0, sgn)), 2.5)) * (0.3 + L.a) * 0.62;
  return col;
}

void main() {
  vec2 p = uvToFace(v_uv);
  near_ = u_head.w * nearer(p.x);
  float side = p.x < 0.0 ? 0.0 : 1.0;
  float blink = side < 0.5 ? u_blink.x : u_blink.y;
  float lift = browLift(p.x);
  vec2 e = vec2(sabs(p.x) - EYE_X, p.y);
  float u = lidU(e.x);
  vec3 s = texture(u_sculpt, v_uv).xyz;

  const float aa = 0.13;
  float yu = upperLid(u, blink), yl = lowerLid(u, blink);
  float open = smoothstep(-aa, aa, yu - p.y) * smoothstep(-aa, aa, p.y - yl);
  open *= step(-15.2, e.x) * step(e.x, 15.4) * smoothstep(0.05, 0.35, yu - yl);

  vec3 col = shadeSkin(p, e, s, blink, lift);
  if (open > 0.0) col = mix(col, shadeEye(p, e, side, blink), open);

  // Filmic curve, then display gamma
  col *= 0.74;
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  o = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;

// ---------------------------------------------------------------------------
// Pass 5: the veil. Ribbed black cloth over the nose and mouth, and a hood round the face.
export const VEIL_FRAG = `#version 300 es
${COMMON}
${NOISE}
${LIGHT}
in vec2 v_uv;
out vec4 o;
uniform float u_time;

float bell(float x) { return exp(-x * x); }

// Millimetres inside the cloth; negative is bare skin
float mask(vec2 p) {
  float out_ = max(abs(p.x) - 31.0, 0.0);
  float y = -12.6 + 3.3 * exp(-p.x * p.x / 170.0) + 0.0050 * out_ * out_;
  y += 0.9 * (u_smile - 0.2) * bell((abs(p.x) - 30.0) / 16.0);         // cheeks lift it in a smile
  y += 0.16 * sin(u_time * 1.25) + 0.5 * (noise(vec2(p.x * 0.10, 2.0)) - 0.5);   // and it breathes
  return y - p.y;
}
float hood(vec2 p) {
  vec2 r = vec2(p.x < 0.0 ? 53.0 : 60.0, 43.0), q = p - vec2(0.0, -3.0);
  float a = length(q / r), b = length(q / (r * r));
  return a * (a - 1.0) / max(b, 1e-4) + 0.6 * (noise(vec2(atan(q.x, q.y) * 5.0, 7.0)) - 0.5);
}

float hem(float d) { return 1.0 * (1.0 - exp(-max(d, 0.0) * 1.5)) + 0.30 * bell((d - 1.3) / 0.7) - 0.26 * bell((d - 2.7) / 0.28); }
float weave(vec2 p) {
  vec2 q = mat2(0.93, 0.36, -0.36, 0.93) * p;
  q.y += 0.12 * noise(p * 1.4);
  return 0.050 * sin(q.y * 6.6) + 0.018 * sin(q.x * 10.5 + 1.6 * sin(q.y * 6.6));
}
float cloth(vec2 p) {
  float m = mask(p), h = hood(p);
  if (m > 0.0) {
    float ax = abs(p.x);
    vec2 f = vec2(p.x * 0.035, p.y + 0.16 * ax);                       // folds hang from the nose to the cheeks
    return hem(m) + 2.6 * noise(vec2(f.x + 3.0, f.y * 0.19)) + 1.2 * noise(vec2(f.x * 2.2, f.y * 0.42 + 9.0)) + 3.0 * bell(p.x / 13.0) + weave(p);
  }
  float a = atan(p.x, p.y + 3.0);
  return hem(h) + 2.2 * noise(vec2(h * 0.23, a * 2.2)) + 0.9 * noise(vec2(h * 0.55 + 4.0, a * 3.5)) + 0.8 * weave(p.yx);
}

void main() {
  vec2 p = uvToFace(v_uv);
  float m = mask(p), h = hood(p);
  float fuzz = 0.16 * (noise(p * 5.0) - 0.5);
  float d = max(m, h) + fuzz;
  float a = smoothstep(-0.13, 0.13, d);
  // The cloth stands off the face a little and shades the skin beside it
  float shade = 1.0 - (1.0 - 0.55 * exp(min(m, 0.0) / 1.5)) * (1.0 - 0.78 * exp(min(h, 0.0) / 4.6));
  if (a <= 0.0 && shade < 0.004) discard;

  vec3 col = vec3(0.0);
  if (a > 0.0) {
    const float k = 0.14;
    float z = cloth(p);
    vec3 n = normalize(vec3(z - cloth(p + vec2(k, 0)), z - cloth(p + vec2(0, k)), k * 1.25));
    float lit = max(dot(n, KEY), 0.0), side = max(dot(n, FILL), 0.0);
    float fuzzLight = pow(1.0 - n.z, 1.6);
    col = vec3(0.022, 0.021, 0.024) + vec3(0.088, 0.088, 0.096) * pow(lit, 1.7) + vec3(0.026, 0.030, 0.042) * side + vec3(0.070, 0.070, 0.078) * fuzzLight * lit;
    col *= 0.86 + 0.28 * hash(floor(p * 9.0));
    if (m <= 0.0) col *= 0.80 * smoothstep(26.0, 0.0, h) + 0.20;       // the hood falls back into the dark
    else col *= mix(1.0, 0.55, smoothstep(4.0, 26.0, m));
  }
  float under = (1.0 - a) * shade;
  o = vec4(col * a + vec3(0.190, 0.082, 0.060) * under, a + under);
}`;

// ---------------------------------------------------------------------------
// Pass 6: the lens. Shallow focus, a soft-mist glow, warm film colours.
export const LENS_FRAG = `#version 300 es
${COMMON}
in vec2 v_uv;
out vec4 o;
uniform sampler2D u_scene;
uniform float u_warm;      // 1: golden hour, 0: plain daylight
uniform float u_mono;      // 1: black and white film, 0: colour
void main() {
  vec2 p = uvToFace(v_uv);
  vec2 far = (p - vec2(0.0, 3.0)) / vec2(56.0, 31.0);
  float blur = smoothstep(0.62, 1.35, length(far)) * mix(2.6, 0.6, u_real);
  blur += u_real * 6.5 * max(abs(nearer(p.x) - nearer(27.0)) - 0.09, 0.0);
  vec3 c = textureLod(u_scene, v_uv, blur * 0.6).rgb;
  if (blur > 0.05) {
    vec2 px = vec2(9.0 / 16.0, 1.0) * 0.0022 * blur;
    for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996, r = 1.25 * sqrt((float(i) + 0.7) / 12.0); c += textureLod(u_scene, v_uv + vec2(cos(a), sin(a)) * px * r, blur * 0.55).rgb; }
    c /= 13.0;
  }
  vec3 mist = textureLod(u_scene, v_uv, 3.6).rgb * 0.40 + textureLod(u_scene, v_uv, 5.0).rgb * 0.35 + textureLod(u_scene, v_uv, 6.4).rgb * 0.25;
  c = mix(c, mist, 0.07);
  c = 1.0 - (1.0 - c) * (1.0 - mist * mist * vec3(0.17, 0.09, 0.08));
  // Sun flaring softly into the lens from the upper left
  c = 1.0 - (1.0 - c) * (1.0 - vec3(1.0, 0.46, 0.26) * 0.09 * u_warm * exp(-dot(v_uv - vec2(-0.05, 1.05), v_uv - vec2(-0.05, 1.05)) * 3.2));
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, 0.97);
  c += vec3(0.020, 0.004, 0.012) * u_warm * (1.0 - l) * (1.0 - l);                                  // rosy shadows
  c *= mix(1.0, 0.80, smoothstep(0.55, 1.35, length(far)));
  // Black and white film that sees blue well: pale eyes stay bright, the warm shade round
  // them goes deep. Then a gentle print curve. All three channels are equal, so no tint is left.
  float g = min(1.07 * dot(clamp(c, 0.0, 1.0), vec3(0.22, 0.42, 0.36)), 1.0);
  g = mix(g, g * g * (3.0 - 2.0 * g), 0.45);
  c = mix(c, vec3(g), u_mono);
  o = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

// ---------------------------------------------------------------------------
// Pass 4: hairs. Each one is a ribbon bent along a cubic curve.
export const HAIR_VERT = `#version 300 es
${COMMON}
layout(location = 0) in vec2 a_strip;     // t along the hair, side -1/+1
layout(location = 1) in vec4 a_a;         // meaning depends on kind
layout(location = 2) in vec4 a_b;
layout(location = 3) in vec4 a_c;         // width, shade, kind, side
uniform float u_time;
uniform vec2  u_size;
out float v_t;
out float v_s;
out float v_shade;
out float v_alpha;
out float v_kind;

vec3 bez(vec3 a, vec3 b, vec3 c, vec3 d, float t) {
  float m = 1.0 - t;
  return a * m * m * m + 3.0 * b * m * m * t + 3.0 * c * m * t * t + d * t * t * t;
}

// Lashes are fixed to the lid. As the lid rolls over the ball they swing from
// pointing up and at you to pointing down, with no extra animation needed.
vec3 lash(float t, float sgn, float blink) {
  float u = a_a.x, len = a_a.y, curl = a_a.z, splay = a_a.w;
  float lower = a_b.x, clump = a_b.y, bow = a_b.z;
  float x = u * 30.6 - 15.2;
  float y = lower < 0.5 ? upperLid(u, blink) - 0.05 : lowerLid(u, blink) + 0.05;
  vec2 bc = vec2(x, y) - BALL_C;
  float z = sqrt(max(BALL_R * BALL_R - dot(bc, bc), 1.0));
  float roll = asin(clamp(bc.y / BALL_R, -1.0, 1.0));            // how far round the ball this lid edge is
  float out2 = atan(bc.x, z) * 0.85 + splay;
  float pitch = lower < 0.5 ? roll * 1.15 - 0.34 - 0.34 * blink : roll * 1.1 - 0.62;
  // Half way down every lash points straight at us. Fan them out, or they would
  // line up into one dark bar.
  pitch += (a_c.y - 0.42) * 0.85 * sin(PI * clamp(blink * 1.05, 0.0, 1.0)) * (1.0 - lower);
  vec3 dir = vec3(sin(out2) * cos(pitch), sin(pitch), cos(out2) * cos(pitch));
  vec3 bend = lower < 0.5 ? (1.0 - 0.55 * blink) * normalize(vec3(sin(out2) * 1.15, cos(pitch), -sin(pitch) * 0.8))
                          : normalize(vec3(sin(out2) * 0.45, -cos(pitch), -0.2));
  vec3 root = vec3(x, y, z);
  vec3 p0 = root;
  vec3 p1 = root + dir * len * 0.38;
  vec3 p2 = root + dir * len * 0.72 + bend * len * curl * 0.38;
  vec3 p3 = root + dir * len * 0.92 + bend * len * curl;
  p3.x += clump + bow; p2.x += clump * 0.6 + bow * 0.30; p1.x += clump * 0.25 - bow * 0.16;
  vec3 p = bez(p0, p1, p2, p3, t);
  // A lens sees what is nearer as slightly bigger
  p.xy += (p.xy - root.xy) * (p.z - z) * 0.012;
  return vec3((p.x + EYE_X) * sgn, p.y, p.z);
}

vec3 point(float t) {
  float kind = a_c.z, sgn = a_c.w;
  float blink = sgn < 0.0 ? u_blink.x : u_blink.y;
  if (kind < 0.5) return lash(t, sgn, blink);
  if (kind < 1.5) {
    float lift = sgn < 0.0 ? u_brow.x : u_brow.y;
    vec2 d = vec2(cos(a_a.w), sin(a_a.w));
    vec2 nrm = vec2(-d.y, d.x);
    vec2 r = a_a.xy + d * a_a.z * t + nrm * a_a.z * a_b.x * t * t;
    r.y += lift - 0.35 * blink;
    return vec3((r.x + EYE_X) * sgn, r.y, 0.0);
  }
  // Loose strands of hair drifting across the face
  float sway = sin(u_time * 0.7 + a_b.w * 6.0) * 0.55 + sin(u_time * 1.7 + a_b.w * 11.0) * 0.16;
  vec3 p0 = vec3(a_a.xy, 0.0), p3 = vec3(a_b.xy, 0.0);
  vec3 p1 = vec3(mix(a_a.x, a_b.x, 0.28) + a_a.z, mix(a_a.y, a_b.y, 0.30), 0.0);
  vec3 p2 = vec3(mix(a_a.x, a_b.x, 0.70) + a_a.w, mix(a_a.y, a_b.y, 0.68), 0.0);
  p2.x += sway; p3.x += sway * 2.2;
  vec3 q = bez(p0, p1, p2, p3, t);
  q.x += sin(t * 8.0 + a_b.z) * 0.9 * smoothstep(0.0, 0.3, t);      // the wave each lock shares
  return q;
}

void main() {
  float t = a_strip.x;
  vec2 c = faceToClip(point(t).xy);
  vec2 c2 = faceToClip(point(t + 0.02).xy);
  vec2 asp = vec2(u_size.x / u_size.y, 1.0);
  vec2 dir = normalize((c2 - c) * asp + 1e-6);
  float kind = a_c.z;
  float taper = kind < 0.5 ? mix(1.0, 0.06, pow(t, 0.95)) : kind < 1.5 ? smoothstep(0.0, 0.15, t) * mix(1.0, 0.18, t) : mix(1.0, 0.55, t);
  float px = a_c.x * taper * u_head.w * nearer(point(0.0).x) / VIEW.y;               // half width in clip units
  float minPx = 1.35 / u_size.y;                              // never thinner than ~1.3 pixels, or hairs break into dots: fade instead
  v_alpha = min(px / minPx, 1.0);
  px = max(px, minPx);
  c += vec2(-dir.y, dir.x) / asp * px * a_strip.y;
  gl_Position = vec4(c, 0.0, 1.0);
  v_t = t; v_s = a_strip.y; v_shade = a_c.y; v_kind = kind;
}`;

export const HAIR_FRAG = `#version 300 es
precision highp float;
in float v_t;
in float v_s;
in float v_shade;
in float v_alpha;
in float v_kind;
uniform vec3 u_ink;       // darkens brows and lashes
out vec4 o;
void main() {
  float round_ = 1.0 - v_s * v_s;
  vec3 col; float a = v_alpha * (1.0 - 0.55 * v_s * v_s);
  if (v_kind < 0.5) {                       // lashes: soft brown-black, fading at the tips
    col = mix(vec3(0.062, 0.036, 0.032), vec3(0.200, 0.115, 0.085), v_shade * v_t * 0.8);
    a *= 0.94 * smoothstep(1.02, 0.62, v_t);
  } else if (v_kind < 1.5) {                // brows
    col = mix(vec3(0.115, 0.066, 0.052), vec3(0.270, 0.165, 0.125), v_shade * v_shade) + vec3(0.16, 0.10, 0.06) * round_ * v_shade * (1.0 - v_t);
    a *= 0.74 * smoothstep(1.0, 0.45, v_t);
  } else {                                  // hair: chestnut with a band of sun; shade > 1 marks stray hairs lit from behind
    float gold = max(v_shade - 1.0, 0.0), sh = min(v_shade, 1.0);
    col = mix(vec3(0.085, 0.042, 0.032), vec3(0.260, 0.135, 0.090), sh * sh);
    float band = exp(-pow((v_t - 0.36 - 0.10 * sh) / 0.15, 2.0)) + 0.35 * exp(-pow((v_t - 0.72 + 0.08 * sh) / 0.10, 2.0));
    col += vec3(0.62, 0.36, 0.21) * band * (0.15 + 0.85 * sh * sh) * round_;
    col = mix(col, vec3(0.98, 0.70, 0.46), gold);
    a *= mix(0.82, 0.50, gold);
  }
  if (v_kind < 1.5) col *= u_ink;
  o = vec4(col * a, a);
}`;
