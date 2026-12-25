// The picture the names draw. To use another one, replace assets/my-picture.png,
// or change the address here. `eyes` is the middle of each eye and `zone`
// half its size, as fractions of the picture from the bottom left: hearts between the
// names keep away from them.
import { canvasTexture } from './gl.js';

export const MY_PICTURE = { url: '/assets/my-picture.png', eyes: [0.135, 0.391, 0.460, 0.383], zone: [0.105, 0.065] };

export async function loadPicture(gl, { url, eyes, zone }) {
  const img = new Image();
  img.src = url;
  await img.decode().catch(() => { throw new Error(`The picture ${url} could not be opened.`); });
  const w = img.naturalWidth, h = img.naturalHeight;
  return { tex: canvasTexture(gl, img, { mips: true }), w, h, aspect: w / h, eyes, zone };
}
