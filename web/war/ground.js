// Draws the land away from the page's own thread, so that a dug canal does not make the picture stutter.
import { ground, PW, PH } from '/atlas.mjs';
onmessage = async ({ data: { id, land } }) => {
  const b = ground(Uint8Array.from(land, (c) => parseInt(c, 36))).b, out = new Uint8ClampedArray(PW * PH * 4); for (let i = 0, j = 0; i < b.length; i += 3, j += 4) { out[j] = b[i]; out[j + 1] = b[i + 1]; out[j + 2] = b[i + 2]; out[j + 3] = 255; }
  const map = await createImageBitmap(new ImageData(out, PW, PH)); postMessage({ id, map }, [map]);
};
