// Who we see. Each look is one set of numbers: head, light, colours, brows, lashes.
// Colours are linear light, lengths are millimetres. Add ?look=sunset to the page
// address to see the earlier portrait.
const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const times = (v, k) => v.map((x) => x * k);

export const LOOKS = {
  // Black veil, pale eyes, bold brows, soft daylight, head turned to one side. Shown in
  // black and white: mono drops every colour below at the very end (0 brings them back).
  veil: {
    veil: 1, real: 1, mono: 1,
    turn: [0.88, -0.0056], depth: 0.42, frame: [10.5, -1.0], tilt: -0.13, gaze: [0.12, 0.0],
    pupil: 0.34, smile: 0.20, relax: 0.14,
    skin: [0.80, 0.545, 0.435],
    key: unit([0.50, 0.46, 0.73]), keyCol: times([1.0, 0.93, 0.87], 1.52),
    fill: unit([-0.80, -0.02, 0.58]), fillCol: times([0.78, 0.74, 0.90], 0.19), sky: [0.100, 0.092, 0.102],
    lid: [0.47, 0.375, 0.365, 0.85], bleed: [0.90, 0.85],
    fall: [0.52, 1.10], warm: 0.1,
    iris: [0.115, 0.255, 0.315], core: [0.36, 0.52, 0.55, 0.38], window: [-0.13, 0.27, 0.66, 0.0],
    brow: { x: -17.0, len: 37.5, base: 12.4, arch: 5.2, drop: 5.8, tail: -0.82, thick: 1.34, width: 1.02, count: 1750, strays: 60, tint: 0.60 },
    lash: { len: 1.12, width: 1.35, count: 175, end: 0.50, low: 0.95, points: 21, wild: 1 }, ink: [0.52, 0.50, 0.52], hair: false,
  },
  // Golden hour, honey eyes, loose hair
  sunset: {
    veil: 0, real: 0, mono: 0,
    turn: [1, 0], depth: 0, frame: [0, 0], tilt: -0.05, gaze: [0, 0],
    pupil: 0.47, smile: 0.32, relax: 0.19,
    skin: [0.700, 0.377, 0.271],
    key: unit([-0.62, 0.42, 0.78]), keyCol: times([1.0, 0.82, 0.66], 1.62),
    fill: unit([0.80, -0.05, 0.58]), fillCol: times([0.84, 0.70, 0.86], 0.29), sky: [0.112, 0.106, 0.134],
    lid: [0.62, 0.38, 0.38, 0], bleed: [0.72, 0.60],
    fall: [1.12, 0.34], warm: 1,
    iris: [0.285, 0.128, 0.056], core: [0.413, 0.166, 0.059, 0.22], window: [-0.36, 0.33, 1, 1],
    brow: { x: -15.5, len: 34, base: 14.3, arch: 5.1, drop: 1.5, tail: -0.46, thick: 1, width: 1, count: 1500, strays: 0, tint: 0.72 },
    lash: { len: 1, width: 1, count: 150, end: 0.80, low: 1, points: 26, wild: 0 }, ink: [1, 1, 1], hair: true,
  },
};

export const restPose = (look = LOOKS.veil) => ({
  look, blink: [0, 0], gaze: [...look.gaze], smile: look.smile, relax: look.relax, brow: [0, 0],
  head: [0, 0, look.tilt, 1], pupil: [look.pupil, look.pupil],
});
