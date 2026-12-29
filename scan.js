// Lecture d'une carte : l'illustration d'abord, puis le texte (numéro, nom, coût, puissance, description) si un doute reste.
// Tout se passe sur l'appareil, aucune photo n'est envoyée.
import {loadRecon} from './recon.js';

let recon = null, texts = null;
export const ready = () => recon ??= loadRecon().catch(e => {recon = null; throw e});

const workers = {};
const worker = (lang, params) => workers[lang] ??= (async () => {
  const v = new URL('vendor/', import.meta.url).href, w = await Tesseract.createWorker(lang, 1, {workerPath: v + 'worker.min.js', corePath: v, langPath: v, workerBlobURL: false});
  await w.setParameters(params); return w;
})().catch(e => {delete workers[lang]; throw e});
const codeReader = () => worker('eng', {tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-', tessedit_pageseg_mode: '11'});
const textReader = () => worker('fra', {tessedit_pageseg_mode: '6'});

// Coût et puissance : gros chiffres seuls, lus à part.
const digitReader = () => workers.digits ??= (async () => {
  const v = new URL('vendor/', import.meta.url).href, w = await Tesseract.createWorker('eng', 1, {workerPath: v + 'worker.min.js', corePath: v, langPath: v, workerBlobURL: false});
  await w.setParameters({tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: '7'}); return w;
})().catch(e => {delete workers.digits; throw e});

const D = {O: 0, Q: 0, D: 0, I: 1, L: 1, Z: 2, S: 5, B: 8, G: 6, T: 7, A: 4}, digits = s => [...s].map(c => D[c] ?? c).join('');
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

export const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const words = s => fold(s).split(' ').filter(w => w.length > 2 || /^\d+$/.test(w));
// Index des mots, en français et en anglais. Un mot rare compte plus qu'un mot courant.
export function textIndex(cards, txt) {
  const post = new Map(), docs = [];
  for (const c in cards) for (const l of [0, 1]) {
    const t = txt[c] || [], name = new Set(words(l ? cards[c][1] || cards[c][0] : cards[c][0])), body = new Set(words(l ? `${t[2] || ''} ${t[3] || ''}` : `${t[0] || ''} ${t[1] || ''}`)), id = docs.push({c, l, name, body}) - 1;
    for (const w of new Set([...name, ...body])) (post.get(w) ?? post.set(w, []).get(w)).push(id);
  }
  const idf = w => Math.log(1 + docs.length / (1 + (post.get(w)?.length || 0)));
  for (const d of docs) d.size = [...d.body].reduce((s, w) => s + idf(w), 0) + 2 * [...d.name].reduce((s, w) => s + idf(w), 0);
  const near = w => {if (post.has(w) || w.length < 5) return w; for (let i = 0; i < w.length; i++) for (const x of [w.slice(0, i) + w.slice(i + 1), ...'aeilnort'.split('').map(l => w.slice(0, i) + l + w.slice(i + 1))]) if (post.has(x)) return x; return w};
  // Ressemblance de 0 à 1 entre le texte lu et chaque carte.
  return (name, body) => {
    const N = new Set(words(name).map(near)), B = new Set(words(body).map(near)), s = new Map(), out = {}; let q = 0;
    for (const w of new Set([...N, ...B])) {if (!post.has(w)) continue; const v = idf(w); q += (N.has(w) ? 2 : 0) * v + (B.has(w) ? 1 : 0) * v; for (const i of post.get(w)) {const d = docs[i]; s.set(i, (s.get(i) || 0) + (N.has(w) && d.name.has(w) ? 2 * v : 0) + (B.has(w) && d.body.has(w) ? v : 0))}}
    for (const [i, v] of s) {const d = docs[i], r = 2 * v / (q + d.size || 1); if (r > (out[d.c]?.s || 0)) out[d.c] = {s: r, l: d.l ? 'fr' : 'en'}}
    return out;
  };
}

function crop(src, [x, y, w, h], width, mode) {
  const W = src.videoWidth || src.width, H = src.videoHeight || src.height; x = Math.max(0, x); y = Math.max(0, y); w = Math.min(w, W - x); h = Math.min(h, H - y);
  const k = Math.min(4, width / w), c = document.createElement('canvas'); c.width = Math.max(8, Math.round(w * k)); c.height = Math.max(8, Math.round(h * k));
  const g = c.getContext('2d', {willReadFrequently: true}); g.imageSmoothingQuality = 'high'; g.drawImage(src, x, y, w, h, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height), a = d.data, HI = new Uint32Array(256);
  for (let i = 0; i < a.length; i += 4) {const l = (a[i] * .3 + a[i + 1] * .59 + a[i + 2] * .11) | 0; a[i] = l; HI[l]++}
  let lo = 0, hi = 255, n = 0; const N = a.length / 4, cut = N * .02; while ((n += HI[lo]) < cut) lo++; n = 0; while ((n += HI[hi]) < cut) hi--;
  let half = 0, m = 0; while (half < 255 && (m += HI[half]) < N / 2) half++;
  const inv = mode === 'auto' ? half - lo < (hi - lo) / 2 : mode; // Tesseract préfère un texte sombre sur fond clair.
  for (let i = 0; i < a.length; i += 4) {let l = Math.max(0, Math.min(255, (a[i] - lo) * 255 / Math.max(1, hi - lo))); if (inv) l = 255 - l; a[i] = a[i + 1] = a[i + 2] = l}
  g.putImageData(d, 0, 0); return c;
}
// Noir et blanc : on efface ce qui touche le bord (cadre, rond du coût) pour ne garder que les chiffres.
function binary(src, z, width, cut, light) {
  const c = crop(src, z, width, false), W = c.width, H = c.height, g = c.getContext('2d'), d = g.getImageData(0, 0, W, H), a = d.data, t = 255 * cut, ink = new Uint8Array(W * H), todo = [];
  for (let i = 0; i < ink.length; i++) ink[i] = light ? a[i * 4] > t : a[i * 4] < t;
  const drop = i => {if (ink[i]) {ink[i] = 0; todo.push(i)}};
  for (let x = 0; x < W; x++) {drop(x); drop((H - 1) * W + x)} for (let y = 0; y < H; y++) {drop(y * W); drop(y * W + W - 1)}
  while (todo.length) {const i = todo.pop(), x = i % W; if (x) drop(i - 1); if (x < W - 1) drop(i + 1); if (i >= W) drop(i - W); if (i < W * (H - 1)) drop(i + W)}
  let n = 0; for (let i = 0; i < ink.length; i++) {n += ink[i]; a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = ink[i] ? 0 : 255}
  if (n < ink.length * .03 || n > ink.length * .6) return null;
  g.putImageData(d, 0, 0); const o = document.createElement('canvas'); o.width = W + 40; o.height = H + 40;
  const q = o.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, o.width, o.height); q.drawImage(c, 20, 20); return o;
}
const zone = ([x, y, w, h], [a, b, c, d]) => [x + w * a, y + h * b, w * c, h * d];

let flip = false;
async function readNumber(src, box, cards, both) {
  const w = await codeReader(), z = zone(box, [.52, .905, .47, .085]);
  for (const inv of both ? ['auto', true, false] : [flip]) {const c = findCode((await w.recognize(crop(src, z, 900, inv))).data.text, cards); if (c) return c}
  flip = !flip; return null;
}
export async function readText(src, box) {
  const w = await textReader(), one = async (z, width) => (await w.recognize(crop(src, zone(box, z), width, 'auto'))).data.text;
  const d = await digitReader(), num = async (z, width, ok) => {
    const votes = {};
    for (const light of [false, true]) for (const cut of [.35, .5, .65]) {
      const im = binary(src, zone(box, z), width, cut, light); if (!im) continue;
      const n = +(await d.recognize(im)).data.text.replace(/\D/g, ''); if (ok(n) && (votes[n] = (votes[n] || 0) + 1) > 1) return n;
    }
    const v = Object.keys(votes); return v.length === 1 ? +v[0] : null;
  };
  const power = await num([.565, .012, .31, .098], 420, n => n >= 1000 && n <= 13000 && n % 1000 === 0), cost = await num([.025, .012, .14, .1], 190, n => n > 0 && n <= 10);
  return {name: await one([.12, .868, .76, .068], 900), body: await one([.05, .6, .9, .265], 1300), power, cost};
}

const base = k => k.replace(/_v\d+$/, '');
// Rassemble les versions d'une même carte et mesure l'écart avec la carte suivante.
function group(list) {
  const g = new Map(); for (const r of list) {const c = base(r.key), o = g.get(c); if (!o) g.set(c, {code: c, key: r.key, score: r.score, box: r.box}); else if (r.score > o.score) Object.assign(o, {key: r.key, score: r.score, box: r.box})}
  return [...g.values()].sort((a, b) => b.score - a.score);
}
const gap = g => g.length ? g[0].score - (g[1]?.score ?? 0) : 0;

/* Lit une carte. opts : cards (liste), search (index des textes ou null), box (cadre visé ; sinon photo entière), deep (lire le texte en cas de doute).
   Renvoie {key, code, score, sure, lang, box, others} ou null. */
export async function readCard(src, {cards, search, box = null, deep = true}) {
  const R = await ready(), W = src.videoWidth || src.width, H = src.videoHeight || src.height;
  let list;
  if (box) list = R.find(src, box, {top: 20});
  else {
    const h = Math.min(H, W * 88 / 63), w = h * 63 / 88, all = [];
    for (const s of [1, .8, .62]) for (const [dx, dy] of s === 1 ? [[0, 0]] : [[0, 0], [0, -.1], [0, .1]]) {
      const r = R.find(src, [(W - w * s) / 2 + dx * W, (H - h * s) / 2 + dy * H, w * s, h * s], {top: 20, scales: [.88, .96, 1.04], angles: [0, -.05, .05]}); all.push(...r);
      const g = group(r); if (g[0].score > .93 && gap(g) > .07) break;
    }
    list = all;
  }
  let g = group(list), top = g[0]; const done = (o, sure, extra) => ({guess: true, ...o, sure, others: g.filter(x => x.code !== o.code).slice(0, 4), ...extra});
  if (top.score > .9 && gap(g) > .05) return done(top, true, {by: 'image'});
  if (!deep) return done(top, false, {by: 'image'});
  // Un doute : on lit d'abord le numéro, puis le reste de la carte.
  const seen = [top.score > .84 ? top.box : box || top.box, ...(box && top.score <= .84 ? [top.box] : [])];
  for (const b of seen) {
    const c = await readNumber(src, b, cards, true);
    if (c) {const r = g.find(x => x.code === c); return done(r || {code: c, key: c, score: 1, box: b, guess: false}, true, {by: 'numéro'})}
  }
  if (search) {
    const t = await readText(src, seen[0]), S = search(t.name, t.body), best = Object.entries(S).sort((a, b) => b[1].s - a[1].s).slice(0, 25), m = new Map(g.map(x => [x.code, {...x, img: x.score}]));
    for (const [c] of best) if (!m.has(c)) m.set(c, {code: c, key: c, img: .62, score: 0, box: seen[0]});
    for (const o of m.values()) {
      const x = cards[o.code] || []; o.txt = S[o.code]?.s || 0; o.lang = S[o.code]?.l;
      o.score = o.img + .5 * o.txt + (t.power && x[6] === t.power ? .07 : 0) + (t.cost && x[4] !== 'Leader' && x[3] === t.cost ? .05 : 0);
    }
    g = [...m.values()].sort((a, b) => b.score - a.score); top = g[0];
    return done(top, gap(g) > .08 && (top.txt > .25 || top.img > .88), {by: 'texte', read: t});
  }
  return done(top, false, {by: 'image'});
}
