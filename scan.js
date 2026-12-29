// Recherche dans les descriptions, et comparaison d'image de secours (cartes DON!! et cartes illisibles).
import {loadRecon} from './recon.js';

let recon = null;
export const ready = () => recon ??= loadRecon().catch(e => {recon = null; throw e});

export const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const base = k => k.replace(/_v\d+$/, '');
// Rassemble les versions d'une même carte et mesure l'écart avec la carte suivante.
function group(list) {
  const g = new Map(); for (const r of list) {const c = base(r.key), o = g.get(c); if (!o) g.set(c, {code: c, key: r.key, score: r.score, box: r.box}); else if (r.score > o.score) Object.assign(o, {key: r.key, score: r.score, box: r.box})}
  return [...g.values()].sort((a, b) => b.score - a.score);
}

// Cartes qui ressemblent le plus à l'image, de la plus proche à la moins proche. Ne sert jamais à valider une carte.
export async function similar(src, box) {
  const R = await ready(), W = src.videoWidth || src.width, H = src.videoHeight || src.height;
  if (box) return group(R.find(src, box, {top: 20}));
  const h = Math.min(H, W * 88 / 63), w = h * 63 / 88, all = [];
  for (const s of [1, .8, .62]) all.push(...R.find(src, [(W - w * s) / 2, (H - h * s) / 2, w * s, h * s], {top: 20, scales: [.88, .96, 1.04], angles: [0]}));
  return group(all);
}
