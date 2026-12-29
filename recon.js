// Reconnaissance d'une carte par son illustration, directement sur l'appareil.
// Chaque carte est résumée par une petite grille de couleurs (GW x GH). Elle ne permet pas de reconstituer l'image.
export const GW = 14, GH = 20, DIM = GW * GH * 3;
const CW = 7, CH = 10, CDIM = CW * CH * 3;
// Le filigrane « SAMPLE » et le cadre de texte changent d'une carte à l'autre : ils comptent moins que l'illustration.
const WEIGHT = Float32Array.from({length: GH}, (_, r) => {const y = (r + .5) / GH; return y > .6 ? .28 : y > .43 ? .8 : 1});

// Image de travail : sommes cumulées par couleur, pour découper n'importe quelle zone très vite.
export function prepare(src, sx, sy, sw, sh, width = 210, angle = 0) {
  const w = width, h = Math.round(width * sh / sw), c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', {willReadFrequently: true}); g.imageSmoothingQuality = 'high';
  if (angle) {g.translate(w / 2, h / 2); g.rotate(angle); g.translate(-w / 2, -h / 2)}
  g.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, W = w + 1, S = [0, 1, 2].map(() => new Float64Array(W * (h + 1)));
  for (let y = 0; y < h; y++) {const row = [0, 0, 0]; for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) {row[k] += d[(y * w + x) * 4 + k]; S[k][(y + 1) * W + x + 1] = S[k][y * W + x + 1] + row[k]}}
  return {w, h, S};
}
// Empreinte de la zone (x, y, w, h) : moyenne par case, puis couleurs recentrées pour ignorer l'éclairage.
export function describe(im, x, y, w, h, out = new Float32Array(DIM)) {
  const W = im.w + 1, xs = [], ys = [], m = .02;
  for (let i = 0; i <= GW; i++) xs.push(Math.max(0, Math.min(im.w, Math.round(x + w * (m + (1 - 2 * m) * i / GW)))));
  for (let i = 0; i <= GH; i++) ys.push(Math.max(0, Math.min(im.h, Math.round(y + h * (m + (1 - 2 * m) * i / GH)))));
  for (let k = 0; k < 3; k++) {
    const S = im.S[k]; let mean = 0, wt = 0;
    for (let r = 0; r < GH; r++) for (let c = 0; c < GW; c++) {
      const a = Math.max(1, (xs[c + 1] - xs[c]) * (ys[r + 1] - ys[r])), v = (S[ys[r + 1] * W + xs[c + 1]] - S[ys[r] * W + xs[c + 1]] - S[ys[r + 1] * W + xs[c]] + S[ys[r] * W + xs[c]]) / a;
      out[(r * GW + c) * 3 + k] = v; mean += v * WEIGHT[r]; wt += WEIGHT[r];
    }
    mean /= wt; let q = 0;
    for (let r = 0; r < GH; r++) for (let c = 0; c < GW; c++) {const i = (r * GW + c) * 3 + k; out[i] = (out[i] - mean) * WEIGHT[r]; q += out[i] * out[i]}
    const sd = Math.sqrt(q) + 60; for (let i = k; i < DIM; i += 3) out[i] /= sd; // les images presque unies pèsent moins
  }
  return unit(out);
}
const unit = v => {let q = 0; for (const x of v) q += x * x; q = Math.sqrt(q) || 1; for (let i = 0; i < v.length; i++) v[i] /= q; return v};
function coarse(v, o = new Float32Array(CDIM)) {
  for (let r = 0; r < CH; r++) for (let c = 0; c < CW; c++) for (let k = 0; k < 3; k++) {const i = (2 * r * GW + 2 * c) * 3 + k; o[(r * CW + c) * 3 + k] = v[i] + v[i + 3] + v[i + GW * 3] + v[i + GW * 3 + 3]}
  return unit(o);
}

// index : {keys: ['OP01-001', 'OP01-001 v2', 'DON!! Kyros'…]} et une empreinte de DIM octets par clé.
export class Recon {
  constructor(keys, bytes) {
    this.keys = keys; this.n = keys.length; this.F = new Float32Array(this.n * DIM); this.C = new Float32Array(this.n * CDIM);
    for (let i = 0; i < this.n; i++) {const v = this.F.subarray(i * DIM, (i + 1) * DIM); for (let j = 0; j < DIM; j++) v[j] = bytes[i * DIM + j]; unit(v); coarse(v, this.C.subarray(i * CDIM, (i + 1) * CDIM))}
  }
  // Aperçu flou d'une carte, refait à partir de son empreinte, pour qui n'a pas importé les images.
  thumb(key) {
    const i = this.keys.indexOf(key); if (i < 0) return ''; const c = document.createElement('canvas'), f = this.F.subarray(i * DIM, (i + 1) * DIM); c.width = GW; c.height = GH;
    const g = c.getContext('2d'), d = g.createImageData(GW, GH), v = f.map((x, j) => x / WEIGHT[j / (GW * 3) | 0]); let q = 0; for (const x of v) q += x * x; const k = 62 / Math.sqrt(q / DIM);
    for (let j = 0; j < GW * GH; j++) {for (let n = 0; n < 3; n++) d.data[j * 4 + n] = 125 + v[j * 3 + n] * k; d.data[j * 4 + 3] = 255}
    g.putImageData(d, 0, 0); return c.toDataURL();
  }
  // box : position supposée de la carte dans src. spread : à quel point elle peut être décalée ou plus petite.
  find(src, box, {scales = [.88, .94, 1, 1.06], shifts = [-.05, 0, .05], angles = [0, -.05, .05], top = 8} = {}) {
    const [bx, by, bw, bh] = box, pad = .12, W = src.videoWidth || src.width, H = src.videoHeight || src.height;
    const x0 = Math.max(0, bx - bw * pad), y0 = Math.max(0, by - bh * pad), x1 = Math.min(W, bx + bw * (1 + pad)), y1 = Math.min(H, by + bh * (1 + pad));
    const k = 210 / (x1 - x0), bases = angles.map(a => prepare(src, x0, y0, x1 - x0, y1 - y0, 210, a));
    const cx = (bx + bw / 2 - x0) * k, cy = (by + bh / 2 - y0) * k, w = bw * k, h = bh * k, {n, C, F} = this;
    const best = new Float32Array(n).fill(-1), who = new Int32Array(n), cands = [], v = new Float32Array(DIM), c = new Float32Array(CDIM);
    // 1. Recherche grossière sur toutes les cartes et plusieurs cadrages.
    const tryAt = p => {
      const im = bases[p[4]]; describe(im, p[0] - p[2] / 2, p[1] - p[3] / 2, p[2], p[3], v); coarse(v, c); const id = cands.push(p) - 1;
      for (let i = 0, o = 0; i < n; i++, o += CDIM) {let s = 0; for (let j = 0; j < CDIM; j += 6) s += c[j] * C[o + j] + c[j + 1] * C[o + j + 1] + c[j + 2] * C[o + j + 2] + c[j + 3] * C[o + j + 3] + c[j + 4] * C[o + j + 4] + c[j + 5] * C[o + j + 5]; if (s > best[i]) {best[i] = s; who[i] = id}}
    };
    angles.forEach((_, a) => {for (const s of a ? [scales[scales.length >> 1]] : scales) for (const dx of shifts) for (const dy of shifts) tryAt([cx + dx * w, cy + dy * h, w * s, h * s, a])});
    // 2. Cadrage affiné pour les meilleures candidates.
    const ids = [...best.keys()].sort((a, b) => best[b] - best[a]).slice(0, 70), dot = i => {let s = 0; for (let j = 0, o = i * DIM; j < DIM; j++) s += v[j] * F[o + j]; return s};
    const e = new Float32Array(GW * GH), keepN = Math.round(GW * GH * .75);
    // Score final : les 25 % de cases les plus différentes (reflet, doigt, texte traduit) sont ignorées.
    const robust = (p, i) => {
      describe(bases[p[4]], p[0] - p[2] / 2, p[1] - p[3] / 2, p[2], p[3], v); const o = i * DIM;
      for (let q = 0; q < e.length; q++) {let s = 0; for (let k = 0; k < 3; k++) {const d = v[q * 3 + k] - F[o + q * 3 + k]; s += d * d} e[q] = s}
      const cut = e.slice().sort()[keepN], m = [0, 0, 0], M = [0, 0, 0]; let t = 0;
      for (let q = 0; q < e.length; q++) if (e[q] <= cut) {const w = WEIGHT[q / GW | 0]; t += w * w; for (let k = 0; k < 3; k++) {m[k] += v[q * 3 + k] * w; M[k] += F[o + q * 3 + k] * w}}
      let ab = 0, aa = 0, bb = 0;
      for (let q = 0; q < e.length; q++) if (e[q] <= cut) {const w = WEIGHT[q / GW | 0]; for (let k = 0; k < 3; k++) {const a = v[q * 3 + k] - m[k] / t * w, b = F[o + q * 3 + k] - M[k] / t * w; ab += a * b; aa += a * a; bb += b * b}}
      return ab / Math.sqrt(aa * bb || 1);
    };
    const at = (p, i) => {describe(bases[p[4]], p[0] - p[2] / 2, p[1] - p[3] / 2, p[2], p[3], v); return dot(i)};
    const res = ids.map(i => ({i, p: cands[who[i]], s: at(cands[who[i]], i)})).sort((a, b) => b.s - a.s).slice(0, 30);
    for (const r of res) for (const st of [.025, .012]) for (let turn = 0, moved = true; moved && turn < 4; turn++) {
      moved = false;
      for (const d of [[st, 0, 0, 0], [-st, 0, 0, 0], [0, st, 0, 0], [0, -st, 0, 0], [0, 0, st, 0], [0, 0, -st, 0], [0, 0, 0, st], [0, 0, 0, -st]]) {
        const p = [r.p[0] + d[0] * w, r.p[1] + d[1] * h, r.p[2] + d[2] * w, r.p[3] + d[3] * h, r.p[4]], s = at(p, r.i); if (s > r.s) {r.s = s; r.p = p; moved = true}
      }
    }
    for (const r of res) r.s = robust(r.p, r.i);
    res.sort((a, b) => b.s - a.s);
    return res.slice(0, top).map(r => ({key: this.keys[r.i], score: r.s, box: [(r.p[0] - r.p[2] / 2) / k + x0, (r.p[1] - r.p[3] / 2) / k + y0, r.p[2] / k, r.p[3] / k]}));
  }
}
export async function loadRecon() {
  const u = f => new URL('data/' + f, import.meta.url), [j, b] = await Promise.all([fetch(u('empreintes.json')).then(r => r.json()), fetch(u('empreintes.bin')).then(r => r.arrayBuffer())]);
  return new Recon(j, new Int8Array(b));
}
