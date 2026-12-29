// Lecture d'une carte : on repère les lignes de caractères, on les redresse, puis on les lit (numéro, puissance, coût, nom).
const size = s => [s.videoWidth || s.width, s.videoHeight || s.height];
// Copie une zone en gris. k : agrandissement.
function grey(src, [x, y, w, h], k) {
  const [W, H] = size(src), x0 = Math.max(0, x), y0 = Math.max(0, y), w0 = Math.min(W, x + w) - x0, h0 = Math.min(H, y + h) - y0;
  const c = document.createElement('canvas'); c.width = Math.max(8, Math.round(w0 * k)); c.height = Math.max(8, Math.round(h0 * k));
  const g = c.getContext('2d', {willReadFrequently: true}); g.imageSmoothingQuality = 'high'; g.drawImage(src, x0, y0, w0, h0, 0, 0, c.width, c.height);
  const d = g.getImageData(0, 0, c.width, c.height).data, a = new Float32Array(c.width * c.height); for (let i = 0; i < a.length; i++) a[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
  return {a, w: c.width, h: c.height, c};
}
// Taches plus claires (ou plus foncées) que leur voisinage, de la taille d'un caractère.
function blobs({a, w, h}, light, lo, hi, soft) {
  const W = w + 1, S = new Float64Array(W * (h + 1)), r = Math.round(hi * .75), ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {let s = 0; for (let x = 0; x < w; x++) {s += a[y * w + x]; S[(y + 1) * W + x + 1] = S[y * W + x + 1] + s}}
  for (let y = 0; y < h; y++) {const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1); for (let x = 0; x < w; x++) {const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), m = (S[y1 * W + x1] - S[y0 * W + x1] - S[y1 * W + x0] + S[y0 * W + x0]) / ((x1 - x0) * (y1 - y0)), v = a[y * w + x] - m; ink[y * w + x] = (light ? v : -v) > (soft ? 4 + m * .025 : 9 + m * .06)}}
  const out = [], st = new Int32Array(w * h);
  for (let i = 0; i < ink.length; i++) if (ink[i]) {
    let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, area = 0; st[n++] = i; ink[i] = 0;
    while (n) {const p = st[--n], x = p % w, y = p / w | 0; area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (x && ink[p - 1]) {ink[p - 1] = 0; st[n++] = p - 1} if (x < w - 1 && ink[p + 1]) {ink[p + 1] = 0; st[n++] = p + 1} if (y && ink[p - w]) {ink[p - w] = 0; st[n++] = p - w} if (y < h - 1 && ink[p + w]) {ink[p + w] = 0; st[n++] = p + w}}
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1; if (bh >= lo && bh <= hi && bw <= bh * 3.2 && area > bh * 1.2) out.push({x: x0, y: y0, w: bw, h: bh, cx: x0 + bw / 2, cy: y0 + bh / 2});
  }
  return out;
}
// Assemble les taches voisines de même hauteur en lignes.
function chains(l, min, space) {
  l.sort((a, b) => a.x - b.x); const used = new Set(), out = [];
  for (const s of l) if (!used.has(s)) {
    const c = [s]; used.add(s); let t = s;
    for (;;) {let b = null, bd = 1e9; for (const q of l) if (!used.has(q)) {const H = Math.max(t.h, q.h), g = q.x - (t.x + t.w); if (g > -H * .3 && g < H * space && q.cx > t.cx && Math.abs(q.cy - t.cy) < H * .3 && Math.min(t.h, q.h) > H * .62 && g < bd) {b = q; bd = g}} if (!b) break; c.push(b); used.add(b); t = b}
    if (c.length >= min) out.push(c);
  }
  return out;
}
// Découpe une ligne, droite, en noir sur blanc.
function strip(im, c, light, to = 44, pad = .45) {
  const h = c.map(q => q.h).sort((a, b) => a - b)[c.length >> 1], n = c.length, mx = c.reduce((s, q) => s + q.cx, 0) / n, my = c.reduce((s, q) => s + q.cy, 0) / n;
  let u = 0, v = 0; for (const q of c) {u += (q.cx - mx) * (q.cy - my); v += (q.cx - mx) ** 2} const t = n > 2 ? Math.atan(Math.max(-.15, Math.min(.15, u / (v || 1)))) : 0, k = to / h;
  const x0 = c[0].x - h * pad, x1 = Math.max(...c.map(q => q.x + q.w)) + h * pad, o = document.createElement('canvas'); o.width = Math.round((x1 - x0) * k); o.height = Math.round(h * (1 + 2 * pad) * k);
  const g = o.getContext('2d', {willReadFrequently: true}); g.imageSmoothingQuality = 'high'; g.translate(o.width / 2, o.height / 2); g.scale(k, k); g.rotate(-t); g.translate(-(x0 + x1) / 2, -(my + ((x0 + x1) / 2 - mx) * Math.tan(t))); g.drawImage(im.c, 0, 0);
  const d = g.getImageData(0, 0, o.width, o.height), a = d.data, b = new Uint8Array(a.length / 4), H = new Uint32Array(256); for (let i = 0; i < b.length; i++) {b[i] = a[i * 4 + 3] ? a[i * 4] * .3 + a[i * 4 + 1] * .59 + a[i * 4 + 2] * .11 : light ? 0 : 255; H[b[i]]++}
  let lo = 0, hi = 255, s = 0; while ((s += H[lo]) < b.length * .03) lo++; s = 0; while ((s += H[hi]) < b.length * .03) hi--;
  for (let i = 0; i < b.length; i++) {let q = Math.max(0, Math.min(1, (b[i] - lo) / Math.max(1, hi - lo))); if (light) q = 1 - q; a[i * 4] = a[i * 4 + 1] = a[i * 4 + 2] = q * 255; a[i * 4 + 3] = 255}
  g.putImageData(d, 0, 0); return o;
}
// Lignes de caractères d'une zone. box : la carte ; z : zone en fraction de la carte ; hh : hauteur des caractères en fraction de la largeur ; px : hauteur visée.
export function lines(src, box, z, hh, {min = 4, space = 1, px = 28, pad = .45, max = 4, rank = c => c.n} = {}) {
  const [x, y, w, h] = box, k = Math.min(4, px / (w * (hh[0] + hh[1]) / 2)), im = grey(src, [x + w * z[0], y + h * z[1], w * z[2], h * z[3]], k), out = [];
  for (const soft of [false, true]) for (const light of [true, false]) for (const c of chains(blobs(im, light, w * hh[0] * k, w * hh[1] * k, soft), min, space)) {
    const e = c[c.length - 1], o = {n: c.length, c, light, x0: c[0].x, x1: e.x + e.w, y0: Math.min(...c.map(q => q.y)), y1: Math.max(...c.map(q => q.y + q.h)), w: im.w, h: im.h};
    if (o.y0 < 2 || o.y1 > im.h - 2) continue; // ligne coupée par le bord
    if (out.some(p => p.light === light && Math.min(p.x1, o.x1) - Math.max(p.x0, o.x0) > .85 * Math.max(p.x1 - p.x0, o.x1 - o.x0) && Math.abs(p.y0 - o.y0) < 6)) continue;
    o.r = rank(o); if (o.r > 0) out.push(o);
  }
  return out.sort((a, b) => b.r - a.r).slice(0, max).map(o => strip(im, o.c, o.light, 44, pad));
}

/* ---------- lecture des caractères ---------- */
const workers = {}, V = new URL('vendor/', import.meta.url).href;
const reader = (id, lang, params) => workers[id] ??= (async () => {const w = await Tesseract.createWorker(lang, 1, {workerPath: V + 'worker.min.js', corePath: V, langPath: V, workerBlobURL: false}); await w.setParameters(params); return w})().catch(e => {delete workers[id]; throw e});
const R = {
  num: () => reader('num', 'eng', {tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-', tessedit_pageseg_mode: '7'}),
  dig: () => reader('dig', 'eng', {tessedit_char_whitelist: '0123456789', tessedit_pageseg_mode: '7'}),
  txt: () => reader('txt', 'fra', {tessedit_pageseg_mode: '7'})
};
export const warm = () => Promise.all(Object.values(R).map(f => f()));
const ocr = async (id, im) => (await (await R[id]()).recognize(im)).data.text.trim();

const D = {O: 0, Q: 0, D: 0, U: 0, I: 1, L: 1, Z: 2, S: 5, B: 8, G: 6, T: 7, A: 4}, digits = s => [...s].map(c => D[c] ?? c).join('');
// Ne garde qu'un numéro qui existe vraiment dans le catalogue.
export function findCode(text, cards) {
  const t = text.toUpperCase().replace(/[^A-Z0-9-]+/g, '');
  for (const m of t.matchAll(/([O0QCGD]P|[S5]T|[E3F][B8]|PR[B8])-?([0-9OQDUILZSBGTA]{2})-?([0-9OQDUILZSBGTA]{3})/g)) {
    const p = /P$/.test(m[1]) ? 'OP' : /T$/.test(m[1]) ? 'ST' : /^PR/.test(m[1]) ? 'PRB' : 'EB', c = `${p}${digits(m[2])}-${digits(m[3])}`;
    if (cards[c]) return c;
  }
  const m = t.match(/(?:^|[^A-Z0-9])P-([0-9OQDUILZSBGTA]{3})/), c = m && 'P-' + digits(m[1]);
  return c && cards[c] ? c : null;
}
async function readNumber(src, box, cards) {
  const raw = []; // à droite et en bas de la carte
  for (const im of lines(src, box, [.48, .87, .56, .17], [.013, .032], {min: 3, space: 1.15, rank: o => (o.x1 / o.w > .45 ? 1 : 0) * (o.x0 / o.w + .5 * o.y0 / o.h) * (o.n > 12 ? .6 : 1), max: 4})) {
    const t = await ocr('num', im), c = findCode(t, cards); if (c) return {code: c, raw: [t]}; if (/\d.*\d/.test(t)) raw.push(t);
  }
  return {code: null, raw};
}
async function readPower(src, box) {
  for (const im of lines(src, box, [.42, -.05, .6, .19], [.042, .09], {min: 3, space: .6, max: 3, rank: o => o.x1 / o.w > .3 ? o.x1 / o.w : 0})) {
    const m = (await ocr('dig', im)).replace(/\s/g, '').match(/(1[0-3]|[1-9])000/); if (m) return +m[0];
  }
  return null;
}
async function readCost(src, box) {
  for (const im of lines(src, box, [-.05, -.05, .3, .22], [.045, .1], {min: 1, space: .35, pad: .22, max: 3, rank: o => {const w = (o.x1 - o.x0) / (o.y1 - o.y0), cx = (o.x0 + o.x1) / 2 / o.w, cy = (o.y0 + o.y1) / 2 / o.h; return o.n > 2 || w > 1.5 || w < .25 || cx > .75 || cy > .85 ? 0 : 1.5 - Math.abs(cx - .43) - Math.abs(cy - .5)}})) {
    const n = +(await ocr('dig', im)).replace(/\D/g, '') || 0; if (n > 0 && n <= 10) return n;
  }
  return null;
}
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/gi, 'oe').toLowerCase().replace(/[^a-z0-9]+/g, '');
const pairs = s => {const m = new Map(), t = `^${s}$`; for (let i = 0; i < t.length - 1; i++) {const k = t.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1)} return m};
let NAMES = null;
const names = cards => NAMES ??= (() => {const m = new Map(); for (const c in cards) for (const n of [cards[c][0], cards[c][1]]) if (n && !c.startsWith('DON')) {const k = plain(n); if (k) (m.get(k) ?? m.set(k, {p: pairs(k), n: k.length + 1, codes: new Set()}).get(k)).codes.add(c)} return [...m.values()]})();
// Noms du catalogue qui ressemblent au texte lu : carte -> ressemblance de 0 à 1.
export function matchName(text, cards) {
  const out = {}, k = plain(text); if (k.length < 2) return out; const p = pairs(k), n = k.length + 1;
  for (const q of names(cards)) {let s = 0; for (const [a, b] of p) s += Math.min(b, q.p.get(a) || 0); const r = 2 * s / (n + q.n); if (r > (k.length < 4 ? .99 : .5)) for (const c of q.codes) if (r > (out[c] || 0)) out[c] = r}
  return out;
}
async function readName(src, box, cards) {
  let best = {text: '', hit: {}, top: 0};
  for (const im of lines(src, box, [.03, .8, .94, .16], [.022, .06], {min: 2, space: 1.3, max: 3})) {
    const text = await ocr('txt', im), hit = matchName(text, cards), top = Math.max(0, ...Object.values(hit)); if (top > best.top) best = {text, hit, top}; if (top > .85) break;
  }
  return best;
}
// Lit tout en même temps. Renvoie ce qui est écrit sur la carte.
export async function read(src, box, cards) {
  const [n, power, cost, name] = await Promise.all([readNumber(src, box, cards), readPower(src, box), readCost(src, box), readName(src, box, cards)]);
  return {...n, power, cost, name};
}

const apart = (a, b) => {const d = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) {let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) {const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t}} return d[b.length]};
/* Cherche la carte dans le catalogue à partir d'une ou plusieurs lectures.
   frames : lectures d'images différentes (caméra). Une info lue qui contredit la carte empêche toujours la validation.
   Renvoie {code, sure, list, read} : une seule carte sûre, ou la liste de celles qui correspondent. */
export function lookup(reads, cards, frames = true) {
  const vote = k => {const m = {}; for (const r of reads) if (r[k]) m[r[k]] = (m[r[k]] || 0) + 1; return Object.entries(m).sort((a, b) => b[1] - a[1])[0] || [null, 0]};
  const [code, seen] = vote('code'), power = +vote('power')[0] || null, cost = +vote('cost')[0] || null, N = {}; for (const r of reads) for (const c in r.name.hit) N[c] = Math.max(N[c] || 0, r.name.hit[c]);
  const top = Math.max(0, ...Object.values(N)), text = reads.reduce((a, r) => r.name.top > a.top ? r.name : a, {top: 0, text: ''}).text, got = {code, power, cost, name: top > .7 ? text : ''};
  const agree = c => {const x = cards[c]; let y = 0, n = 0; if (power) x[6] === power ? y++ : n++; if (cost && x[4] !== 'Leader') x[3] === cost ? y++ : n++; if (top > .75) (N[c] || 0) > top - .15 ? y += 2 : n += 2; return [y, n]};
  // Cartes de même coût et même puissance dont le numéro ne diffère que d'un chiffre : sans le nom, on ne tranche pas.
  const twins = code && top <= .75 ? Object.keys(cards).filter(c => c.length === code.length && c !== code && cards[c][3] === cards[code][3] && cards[c][6] === cards[code][6] && [...c].filter((q, i) => q !== code[i]).length === 1) : [];
  if (code) {const [y, n] = agree(code); if ((!twins.length || (frames && seen > 3 && !n)) && ((y > n && y > 1) || (frames && !n && seen + y > 2))) return {code, sure: true, list: [code], read: got}}
  // Sans numéro sûr : nom, puissance et coût, puis le morceau de numéro lu pour départager.
  const raw = [...new Set(reads.flatMap(r => r.raw))].map(t => digits(t.toUpperCase().replace(/[^A-Z0-9]/g, ''))), near = c => c.length < 5 ? 9 : Math.min(9, ...raw.map(t => {const k = digits(c.replace('-', '')); let b = 9; for (let i = 0; i <= Math.max(0, t.length - k.length + 1); i++) b = Math.min(b, apart(t.slice(i, i + k.length), k)); return b}));
  let l = [];
  if (top > .6) for (const c in N) if (N[c] > top - .08) {const x = cards[c]; if (power && x[6] !== power) continue; if (cost && x[4] !== 'Leader' && x[3] !== cost) continue; l.push({c, s: N[c], d: near(c)})}
  // Coût ou puissance mal lu : on propose quand même les cartes de ce nom, sans rien valider.
  const loose = !l.length && top > .85; if (loose) for (const c in N) if (N[c] > top - .08) l.push({c, s: N[c] + (cards[c][6] === power ? .2 : 0) + (cards[c][3] === cost ? .2 : 0), d: near(c)});
  if (code && !l.some(x => x.c === code)) l.push({c: code, s: 1, d: 0});
  for (const c of twins) if (!l.some(x => x.c === c)) l.push({c, s: .5, d: 1});
  l.sort((a, b) => a.d - b.d || b.s - a.s);
  // Sans le numéro complet, il faut un nom net, et soit le coût et la puissance, soit presque tout le numéro.
  // Le coût, un seul chiffre, se lit parfois mal : il ne suffit pas à départager deux cartes du même nom.
  const alone = l.length === 1 && !Object.keys(N).some(c => c !== l[0].c && N[c] > top - .35 && cards[c][6] === cards[l[0].c][6]);
  const one = !loose && !!l[0] && !agree(l[0].c)[1] && top > .85 && ((power && cost) || l[0].d <= 2) && (alone || (l[0].d <= 2 && (l[1]?.d ?? 9) - l[0].d >= 2));
  return {code: l[0]?.c || null, sure: !!one, list: l.slice(0, 12).map(x => x.c), read: got};
}

// Photo entière : la carte n'occupe pas forcément toute l'image, on essaie plusieurs cadrages.
export async function readPhoto(src, cards) {
  const [W, H] = size(src), h = Math.min(H, W * 88 / 63), w = h * 63 / 88, reads = []; let best = null;
  for (const k of [1, .9, .8, .7, .6]) for (const dy of k === 1 ? [0] : [0, -.08, .08]) {
    const box = [(W - w * k) / 2, (H - h * k) / 2 + dy * H, w * k, h * k], q = await read(src, box, cards); if (!q.code && !q.name.top && !q.power) continue;
    reads.push(q); const l = lookup(reads, cards, false); l.box = box; if (l.sure) return l; if (!best || l.list.length) best = l;
  }
  return best;
}
