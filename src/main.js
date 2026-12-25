// The live page. Everything is drawn only out of names, and there are two pictures:
// the photo from picture.js, and a portrait made in code whose eyes watch the pointer,
// blink and wink. With ?look=veil or ?look=sunset the page shows just that portrait,
// and the words melt into its skin.
import { createGL } from './gl.js';
import { Face, prepareFace, eyesOf } from './face.js';
import { LOOKS, restPose } from './looks.js';
import { GlyphField } from './glyphs.js';
import { MY_PICTURE, loadPicture } from './picture.js';
import { Brain } from './moves.js';
import { POOKIE_WORDS } from './words.js';
import { clamp, mix, smooth, wobble } from './random.js';

const canvas = document.querySelector('canvas');
const controls = document.querySelector('.controls');
const input = document.querySelector('#words');
const say = document.querySelector('#say');
const winkButton = document.querySelector('#wink'), swapButton = document.querySelector('#swap');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const now = () => performance.now() / 1000;
const pause = (s) => new Promise((r) => setTimeout(r, s * 1000));

// Picture widths, best first. Slow graphics cards step down until it runs smoothly.
// Some screens and browser panes only ever show 30 frames a second, so 30 counts as
// smooth: a sharp face matters more here than a higher frame rate.
const SIZES = [1280, 960, 640];
// The flying letters are the heavy part, so once they have melted away it tries the
// next size up again, and remembers if that proves too much.
let size = 0, best = 0, slowFrames = 0, easyFrames = 0, words = 1;

const look = LOOKS[new URLSearchParams(location.search).get('look')];
const scenes = {};
let gl, face, shown = 'portrait', next = null;
try {
  gl = createGL(canvas);
  if (look) {
    face = new Face(gl, { width: SIZES[0], height: SIZES[0] * 9 / 16 });
    scenes.portrait = { field: new GlyphField(gl), aspect: 16 / 9, crop: 1.3 };
  } else {
    const names = { cols: 300, alone: true };
    // Without a picture in assets/ the page shows the portrait made in code
    const photo = await loadPicture(gl, MY_PICTURE).catch(() => null);
    scenes.portrait = { field: new GlyphField(gl, names), aspect: 16 / 9, crop: 1.3, zone: [0.150, 0.120] };
    if (photo) {
      scenes.photo = { field: new GlyphField(gl, { ...names, aspect: photo.aspect }), aspect: photo.aspect, crop: 1.06, photo };
      shown = 'photo';
    } else {
      console.info(`No picture at ${MY_PICTURE.url}, so this is the portrait made in code. The README says how to add yours.`);
      face = new Face(gl, { width: 800, height: 450 });
    }
  }
} catch (err) {
  document.body.classList.add('failed');
  document.querySelector('.problem').textContent = err.message;
  throw err;
}

const pose = restPose(look);
const brain = new Brain();
brain.autoWink = !calm;
const pointer = { x: 0.5, y: 0.5, fx: 0, fy: 0, active: false, close: false, last: -1e9, push: 0 };
const born = now();
let burstAt = null, settledAt = born + 5;      // when the picture last finished forming
let openAt = born + 4.4, awake = false;        // when the portrait opens her eyes
const drift = [0, 0];

// Fill the window, but on tall phones keep both eyes in view. The photo is barely cropped.
let view = { x: 0, y: 0, w: 1, h: 1 };
function resize() {
  const dpr = Math.min(devicePixelRatio || 1, 2), { aspect, crop } = scenes[shown];
  canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
  const across = canvas.width / aspect, down = canvas.height;
  const s = Math.min(Math.max(across, down), Math.min(across, down) * crop);
  view = { w: Math.round(aspect * s), h: Math.round(s) };
  view.x = Math.round((canvas.width - view.w) / 2); view.y = Math.round((canvas.height - view.h) / 2);
  view.dpr = dpr;
}
// Buttons that fit what is on screen. A photo of a real person is never made to wink.
function show(name) {
  shown = name;
  winkButton.hidden = name === 'photo';
  swapButton.hidden = !scenes.photo;
  swapButton.textContent = name === 'photo' ? 'Winking portrait' : 'My photo';
  resize();
}
addEventListener('resize', resize); show(shown);

let idle;
function wakeControls() {
  controls.classList.remove('hidden');
  clearTimeout(idle);
  idle = setTimeout(() => { if (!controls.contains(document.activeElement)) controls.classList.add('hidden'); }, 3500);
}
addEventListener('pointermove', (e) => {
  pointer.x = (e.clientX * view.dpr - view.x) / view.w;
  pointer.y = 1 - (e.clientY * view.dpr - view.y) / view.h;
  pointer.fx = pointer.x * 2 - 1; pointer.fy = pointer.y * 2 - 1;
  pointer.last = now(); pointer.active = true;
  wakeControls();
});
addEventListener('keydown', wakeControls);
wakeControls();

const soon = () => Math.max(now(), calm ? 0 : born + 5);      // not before it has formed once
const scatter = () => { if (!next) burstAt = soon(); };
const wink = () => { if (shown === 'portrait' && awake) brain.wink(now()); };
const blink = () => { if (shown === 'portrait' && awake) brain.blink(now()); };
// The letters fly apart and come back as the other picture
function swap() {
  if (next || !scenes.photo) return;
  burstAt = soon(); next = shown === 'photo' ? 'portrait' : 'photo';
}
canvas.addEventListener('click', scatter);
document.querySelector('#scatter').addEventListener('click', scatter);
winkButton.addEventListener('click', wink);
swapButton.addEventListener('click', swap);
addEventListener('keydown', (e) => {
  if (e.target === input || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest?.('button') && (e.key === ' ' || e.key === 'Enter')) return;
  if (e.key === ' ') { e.preventDefault(); blink(); }
  if (e.key === 'w') wink();
  if (e.key === 's') scatter();
  if (e.key === 'p') swap();
});
document.querySelector('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const typed = input.value.split(',').map((w) => w.trim().slice(0, 40)).filter(Boolean).slice(0, 80);
  for (const { field } of Object.values(scenes)) field.setWords(typed.length ? typed : POOKIE_WORDS);
  say.textContent = typed.length ? `Now made of: ${typed.join(', ')}` : 'Back to the usual names';
  input.blur(); scatter();
});

// The portrait takes a while to set up. Behind the photo that happens in the background,
// in small steps, so the letters keep moving.
async function buildPortrait() {
  await prepareFace(gl);
  await pause(Math.max(0, settledAt - now()));
  const made = new Face(gl, { width: 800, height: 450 });
  await pause(0.05); made.hairFor(pose.look);
  await pause(0.05); made.render(pose, 0);
  face = made;
}
if (!face) buildPortrait();

function tuneSize(dt) {
  slowFrames = dt > 1 / 27 && dt < 0.1 ? slowFrames + 1 : Math.max(0, slowFrames - 2);
  easyFrames = words === 0 && dt <= 1 / 27 ? easyFrames + 1 : 0;
  const step = slowFrames > 40 && size < SIZES.length - 1 ? 1 : easyFrames > 45 && size > best ? -1 : 0;
  if (step) {
    size += step; slowFrames = easyFrames = 0;
    if (step > 0 && words === 0) best = size;
    face.setSize(SIZES[size], SIZES[size] * 9 / 16);
  }
}

// One moment of the portrait made in code
function livePortrait(t, dt) {
  const opened = calm ? 1 : smooth(openAt, openAt + 1.1, t);
  if (!awake && opened >= 1) { awake = true; brain.start(t); }
  // Hover over an eye and she notices
  const [lx, ly, rx, ry] = eyesOf(pose);
  pointer.close = pointer.active && [[lx, ly], [rx, ry]].some(([x, y]) => Math.hypot((pointer.x - x) * 1.78, pointer.y - y) < 0.17);
  brain.update(pose, t, dt, pointer);
  if (opened < 1) pose.blink = [1 - opened, 1 - opened];
  return face.render(pose, t);
}

let prev = now();
function frame() {
  const t = now(), dt = Math.min(t - prev, 0.1); prev = t;
  if (look) tuneSize(dt);
  const age = t - born;
  let form = calm ? 1 : smooth(1.0, 4.6, age), appear = calm ? 1 : smooth(0.1, 1.5, age);
  if (burstAt !== null && t >= burstAt) {
    let b = t - burstAt;
    // Swap while the letters are a cloud. If the portrait is not ready yet, they wait there.
    if (next && b > 0.55) {
      if (next === 'photo' || face) { show(next); next = null; openAt = t + 2.3; awake = false; brain.winks = []; brain.blinks = []; }
      else { burstAt = t - 0.55; b = 0.55; }
    }
    const low = calm ? 0.9 : 0.22;
    form = b < 0.45 ? 1 - (1 - low) * smooth(0, 0.45, b) : low + (1 - low) * smooth(0.6, 3.0, b);
    if (b > 3.1) { burstAt = null; settledAt = t; }
  }
  const { field, photo, zone } = scenes[shown];
  // With ?look= the words stay a moment to be read once the face has formed, then melt
  // into her skin. Scattering brings them back, and so does the pointer.
  words = field.alone ? 1 : 1 - smooth(1.4, 4.2, burstAt !== null ? 0 : t - settledAt);
  if (t - pointer.last > 2.5) pointer.active = false;
  pointer.push += ((pointer.active && !calm ? 1 : 0) - pointer.push) * clamp(dt * 6);

  // A hand-held camera: it breathes in and out, floats, and leans away from the pointer
  const lean = pointer.active ? [-0.022 * clamp(pointer.fx, -1, 1), -0.014 * clamp(pointer.fy, -1, 1)] : [0, 0];
  for (const i of [0, 1]) drift[i] = mix(drift[i], lean[i], 1 - Math.exp(-dt * 2.2));
  const cam = !field.alone || calm ? [0, 0, 1]
    : [drift[0] + 0.012 * wobble(t * 0.22, 21), drift[1] + 0.008 * wobble(t * 0.26, 22), 1.035 + 0.02 * Math.sin(t * 0.33)];

  const src = photo || livePortrait(t, dt);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.viewport(view.x, view.y, view.w, view.h);
  field.draw(src, {
    form, appear, words, cam, ...(zone && { zone }), ...(photo && { zone: photo.zone }), eyes: photo ? photo.eyes : eyesOf(pose),
    time: field.alone && calm ? 0 : age, poke: [pointer.x, pointer.y, 0.055, 0.55 * pointer.push],
  });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.pookie = { pose, brain, scenes, gl, get face() { return face; }, get shown() { return shown; } };
