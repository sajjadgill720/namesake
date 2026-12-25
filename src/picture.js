// The picture the names draw. To use another one, save it as assets/my-picture.png.
// Any picture works as it is. To also keep the little hearts between the names off the
// eyes, say where the eyes are in assets/my-picture.json: `eyes` is the middle of each
// eye and `zone` half its size, as fractions of the picture from the bottom left.
import { canvasTexture } from './gl.js';

export const MY_PICTURE = { url: '/assets/my-picture.png', notes: '/assets/my-picture.json' };

export async function loadPicture(gl, { url, notes }) {
  const img = new Image();
  img.src = url;
  await img.decode().catch(() => { throw new Error(`The picture ${url} could not be opened.`); });
  const w = img.naturalWidth, h = img.naturalHeight;
  return { tex: canvasTexture(gl, img, { mips: true }), w, h, aspect: w / h, ...(notes && await readNotes(notes)) };
}

async function readNotes(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return {};                       // most pictures have none
    const { eyes, zone } = await res.json();
    return { eyes, zone };
  } catch (err) {
    console.warn(`${url} could not be read, so it is ignored: ${err.message}`);
    return {};
  }
}
