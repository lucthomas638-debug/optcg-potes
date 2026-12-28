// Lecture du numéro imprimé en bas à droite de la carte, directement sur l'appareil.
let worker = null;
const start = () => worker ??= (async () => {
  const v = new URL('vendor/', import.meta.url).href;
  const w = await Tesseract.createWorker('eng', 1, {workerPath: v + 'worker.min.js', corePath: v, langPath: v, workerBlobURL: false});
  await w.setParameters({tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-', tessedit_pageseg_mode: '11'});
  return w;
})().catch(e => {worker = null; throw e});

const D = {O: 0, Q: 0, D: 0, I: 1, L: 1, Z: 2, S: 5, B: 8, G: 6, T: 7, A: 4};
const digits = s => [...s].map(c => D[c] ?? c).join('');
// Ne garde qu'un numéro qui existe vraiment dans la liste des cartes.
export function findCode(text, cards) {
  const t = text.toUpperCase().replace(/[^A-Z0-9-]+/g, ' ');
  for (const m of t.matchAll(/([O0Q]P|[S5]T|[E3F][B8]|PR[B8])\s*([0-9OQDILZSBGTA]{2})\s*-?\s*([0-9OQDILZSBGTA]{3})(?![0-9])/g)) {
    const p = /^[O0Q]P$/.test(m[1]) ? 'OP' : /^[S5]T$/.test(m[1]) ? 'ST' : /^PR/.test(m[1]) ? 'PRB' : 'EB', c = `${p}${digits(m[2])}-${digits(m[3])}`;
    if (cards[c]) return c;
  }
  const m = t.match(/(?:^|[^A-Z0-9])P\s?-?\s?([0-9OQDILZSBGTA]{3})(?![0-9])/), c = m && 'P-' + digits(m[1]);
  return c && cards[c] ? c : null;
}

function crop(src, [x, y, w, h], invert) {
  const k = Math.min(4, 900 / w), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d', {willReadFrequently: true}); g.imageSmoothingQuality = 'high'; g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height), a = d.data, H = new Uint32Array(256);
  for (let i = 0; i < a.length; i += 4) {const l = (a[i] * .3 + a[i + 1] * .59 + a[i + 2] * .11) | 0; a[i] = l; H[l]++}
  let lo = 0, hi = 255, n = 0; const cut = a.length / 4 * .02; while ((n += H[lo]) < cut) lo++; n = 0; while ((n += H[hi]) < cut) hi--;
  for (let i = 0; i < a.length; i += 4) {let l = Math.max(0, Math.min(255, (a[i] - lo) * 255 / Math.max(1, hi - lo))); if (invert) l = 255 - l; a[i] = a[i + 1] = a[i + 2] = l}
  g.putImageData(d, 0, 0); return c;
}

let flip = true;
// box : position de la carte dans l'image vidéo. Sans box (photo), on essaie plusieurs zones du bas.
export async function readCode(src, box, cards) {
  const w = await start(), W = src.videoWidth || src.width, H = src.videoHeight || src.height, zones = [];
  if (box) {const [x, y, cw, ch] = box; zones.push([x + cw * .52, y + ch * .9, cw * .48, ch * .1])}
  else zones.push([W * .5, H * .88, W * .5, H * .12], [W * .4, H * .7, W * .6, H * .3], [0, H * .5, W, H * .5]);
  for (const z of zones) {
    const x = Math.max(0, z[0]), y = Math.max(0, z[1]), r = [x, y, Math.min(z[2], W - x), Math.min(z[3], H - y)];
    // Le numéro est souvent clair sur fond sombre : en vidéo, on inverse après un échec, on essaie les deux en photo.
    for (const inv of box ? [flip] : [true, false]) {
      const {data} = await w.recognize(crop(src, r, inv)), c = findCode(data.text, cards); if (c) return c;
    }
  }
  flip = !flip;
  return null;
}
