import {SUPABASE_URL, SUPABASE_KEY, MARCHE} from './config.js?v=9';
import {market, VIEWS} from './marche.js?v=9';
import {ROLES, DECKS, STARTER} from './data/decks.js';
import {ready, similar, fold} from './scan.js?v=9';
import {read, lookup, readPhoto, warm} from './lire.js?v=9';

const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const load = (k, d) => {try {return JSON.parse(localStorage.getItem(k)) ?? d} catch {return d}};
const store = (k, v) => {try {localStorage.setItem(k, JSON.stringify(v)); return true} catch {toast('Ton navigateur refuse d’enregistrer sur cet appareil.'); return false}};
// Une carte est rangée sous son numéro. Les versions ajoutent _v2, _v3… et les DON!! commencent par DON_.
const CODE = /^(?:(?:(?:OP|ST|EB|PRB)\d{2}|P)-\d{3}(?:_v\d+)?|P|DON_[a-z0-9-]+)$/;
const base = k => k.replace(/_v\d+$/, ''), ver = k => k.match(/_v(\d+)$/)?.[1];
const total = (o, c) => {let n = o[c] || 0; for (const k of VERS[c] || []) if (k !== c) n += o[k] || 0; return n};
const clean = o => Object.fromEntries(Object.entries(o || {}).filter(([c, q]) => CODE.test(c) && Number.isInteger(q) && q > 0 && q <= 999));

// Index des cartes : code → [nom anglais, nom français, couleurs, coût (ou vie), catégorie, rareté, puissance, contre, types anglais, types français]
const [CARDS, KEYS] = await Promise.all(['cards', 'empreintes'].map(f => fetch(`data/${f}.json`).then(r => r.json())));
const VERS = {}; for (const k of new Set(KEYS)) (VERS[base(k)] ??= []).push(k);
for (const c in VERS) VERS[c].sort((a, b) => (ver(a) || 0) - (ver(b) || 0));
// Descriptions : code → [effet anglais, déclenchement anglais, effet français, déclenchement français, 1 si le texte français est officiel]
let TXT = {}, FULL = null;
const INDEX = Object.entries(CARDS).map(([c, x]) => [c, fold(c + ' ' + x[0] + ' ' + x[1]), c.replace('-', '').toLowerCase()]);
const COL = {Red: ['Rouge', '#e0392f'], Green: ['Vert', '#2f9e55'], Blue: ['Bleu', '#2f7fd0'], Purple: ['Violet', '#8a45b8'], Black: ['Noir', '#333'], Yellow: ['Jaune', '#f0cd2e']};
const CAT = {Leader: 'Leader', Character: 'Personnage', Event: 'Événement', Stage: 'Lieu', DON: 'Carte DON!!'};
let lang = load('optcg-lang', 'fr');
const name = k => {const x = CARDS[base(k)], v = ver(k); return (x ? (lang === 'fr' && x[1]) || x[0] : 'Carte ' + k) + (v ? ` (version ${v})` : '')};
const num = k => k.startsWith('DON_') ? '' : k.replace('_', ' ');

let own = clean(load('optcg-cards', {})), past = [], color = '', nRes = 24, nMine = 120, only = false, found = [];
let friends = load('optcg-friends', {}), me = load('optcg-me', ''), team = load('optcg-team', null), group = null, target = null, view3 = 'all', nCol = 60, dirty = load('optcg-dirty', false);
const pics = {}, sel = {}; let M = null;
// Vraies images rangées en paquets (data/images.json + img/*.webp, des WebP à plusieurs images), chargées seulement quand la carte est à l'écran.
let IMG = {}; const real = {}, packs = {};
const one = (b, o, l) => {
  const d = new Uint8Array(b, o, l), a = d[0] === 65, h = new Uint8Array(a ? 30 : 12), v = new DataView(h.buffer), put = (t, i) => {for (const c of t) h[i++] = c.charCodeAt(0)};
  put('RIFF', 0); v.setUint32(4, h.length - 8 + l, true); put('WEBP', 8);
  if (a) {put('VP8X', 12); v.setUint32(16, 10, true); h[20] = 16; h.set(new Uint8Array(b, o - 10, 6), 24)} // image avec transparence
  return new Blob([h, d], {type: 'image/webp'});
};
const loadPack = n => packs[n] ??= fetch(`img/${String(n).padStart(3, '0')}.webp`).then(r => {if (!r.ok) throw Error(r.status); return r.arrayBuffer()}).then(b => {for (const k in IMG) if (IMG[k][0] === n) real[k] = URL.createObjectURL(one(b, IMG[k][1], IMG[k][2]))}).catch(e => {delete packs[n]; throw e});
const VIDE = 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="63" height="88"/%3E';
const has = k => !!(real[k] || IMG[k] || pics[k]);
// Balise image : la vraie image si elle existe, sinon celle de l'appareil, sinon l'aperçu de secours.
const pic = (k, alt = '', spare = '') => {const u = real[k] || (IMG[k] ? '' : pics[k] || spare); return u ? `<img src="${u}" alt="${esc(alt)}">` : IMG[k] ? `<img src='${VIDE}' class="wait" data-img="${k}" alt="${esc(alt)}">` : ''};
const seer = new IntersectionObserver(l => {for (const e of l) if (e.isIntersecting) {seer.unobserve(e.target); fill(e.target)}}, {rootMargin: '400px'});
async function fill(i, again = 2) {const k = i.dataset.img; try {await loadPack(IMG[k][0]); i.src = real[k]; i.classList.remove('wait')} catch {if (again) setTimeout(() => i.isConnected && fill(i, again - 1), 1500); else if (pics[k]) i.src = pics[k]}}
new MutationObserver(l => {for (const m of l) for (const n of m.addedNodes) if (n.nodeType === 1) for (const i of n.matches('[data-img]') ? [n] : n.querySelectorAll('[data-img]')) seer.observe(i)}).observe(document.body, {childList: true, subtree: true});
fetch('data/images.json').then(r => r.ok ? r.json() : {}).then(j => {IMG = j; draw()}).catch(() => {});
let maybe = [];

let tt; function toast(t) {$('toast').textContent = t; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 3500)}

/* ---------- affichage ---------- */
// pick : 'sel' pour choisir la version affichée, 'move' pour corriger la version d'une carte scannée.
const rich = t => esc(t).replace(/&#91;([^&]*?)&#93;|\[([^\]]*)\]/g, (m, a, b) => `<b class="k">${a ?? b}</b>`).replace(/ • /g, '<br>• ');
const tile = (k, {need = 0, extra = '', pick = ''} = {}) => {
  const c = base(k), x = CARDS[c], v = need ? total(own, c) : own[k] || 0, fr = lang === 'fr', t = TXT[c], vs = VERS[c] || [];
  const other = x && (fr ? (x[1] ? x[0] : '') : x[1]), types = x && ((fr && x[9]) || x[8]);
  const info = x ? x[2].split('/').map(k => COL[k] ? `<i class="dot" style="background:${COL[k][1]}"></i>` : '').join('') + [num(k), CAT[x[4]], x[5] === 'DON' ? '' : x[5]].filter(Boolean).join(', ') : num(k);
  const stats = x ? [x[3] != null ? [x[4] === 'Leader' ? 'Vie' : 'Coût', x[3]] : 0, x[6] != null ? ['Puissance', x[6]] : 0, x[7] ? ['Contre', '+' + x[7]] : 0].filter(Boolean) : [];
  const text = t && (fr ? [t[2], t[3]] : [t[0], t[1]]).filter(Boolean);
  const chips = pick && vs.length > 1 ? `<div class="row vs" role="group" aria-label="Version">${vs.map(q => `<button data-${pick}="${k}" data-to="${q}" aria-pressed="${q === k}">${ver(q) ? 'v' + ver(q) : 'Normale'}${own[q] ? ` (${own[q]})` : ''}</button>`).join('')}</div>` : '';
  return `<article class="c ${need && v >= need ? 'ok' : ''}">${pic(k, name(k))}<div class="h">${need ? `<div class="q">×${need}</div>` : ''}<div><b>${esc(name(k))}</b><span>${other ? esc(other) + '<br>' : ''}${info}</span></div></div>
  ${stats.length ? `<dl>${stats.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>` : ''}${types ? `<p class="soft ty">${esc(types.replace(/\//g, ', '))}</p>` : ''}${ROLES[c]?.[2] ? `<p>${ROLES[c][2]}</p>` : ''}
  ${text?.length ? `<details ${pick === 'move' ? 'open' : ''}><summary>Description</summary><p lang="${lang}">${text.map(rich).join('<br>')}</p>${fr && !t[4] ? '<p class="soft">Carte jamais sortie en français : traduction non officielle.</p>' : ''}</details>` : ''}${chips}${extra}${!need && M?.offer(c) ? `<p class="of">${M.offer(c)}</p>` : ''}
  <div class="s"><span>J’en ai</span><button data-c="${k}" data-d="-1" ${v ? '' : 'disabled'} aria-label="Retirer une ${esc(name(k))} ${num(k)}">−</button><output>${v}${need ? ' / ' + need : ''}</output><button data-c="${k}" data-d="1" aria-label="Ajouter une ${esc(name(k))} ${num(k)}">+</button></div>${M && !need && own[k] ? `<button data-sell="${k}">Vendre</button>` : ''}</article>`;
};
const search = () => {
  const q = $('find').value, w = fold(q).split(' ').filter(Boolean), tight = q.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (!w.length && !color) return [];
  const ok = c => !color || CARDS[c][2].includes(color), hit = t => w.every(x => (' ' + t).includes(' ' + x));
  const byName = INDEX.filter(([c, t, k]) => ok(c) && (!w.length || hit(t) || (/\d/.test(tight) && k.startsWith(tight)))).map(x => x[0]);
  // Ensuite, les cartes dont la description ou le type contient les mots cherchés.
  if (!FULL || w.join('').length < 4) return byName;
  const seen = new Set(byName); return [...byName, ...FULL.filter(([c, f, e]) => !seen.has(c) && ok(c) && (hit(f) || hit(e))).map(x => x[0])];
};
const have = (d, o = own) => d.list.reduce((s, [c, q]) => s + Math.min(q, total(o, c)), 0), size = d => d.list.reduce((s, x) => s + x[1], 0);
const route = () => {const h = location.hash.slice(1); return h.startsWith('deck-') && DECKS[h.slice(5)] ? ['deck', h.slice(5)] : M && /^msg-/.test(h) ? ['msg', h.slice(4)] : M && /^vendeur-/.test(h) ? ['vendeur', h.slice(8)] : M && /^marche=/.test(h) ? ['marche', h.slice(7)] : ['collection', 'scan', 'decks', 'potes'].includes(h) || (M && VIEWS.includes(h)) ? [h] : ['cartes']};

function draw() {
  const [v, id] = route();
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== 'v-' + (v === 'msg' ? 'messages' : v);
  for (const a of document.querySelectorAll('nav a')) a.hash === '#' + ({deck: 'collection', decks: 'collection', potes: 'collection', vendeur: 'membres'}[v] || v) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  const n = Object.values(own).reduce((a, b) => a + b, 0), k = Object.keys(own).length;
  $('sum').textContent = n ? `${n} carte${n > 1 ? 's' : ''}, ${k} différente${k > 1 ? 's' : ''}` : 'Ajoute ta première carte par son nom, son numéro ou avec le scanner.';
  $('undo').disabled = !past.length;
  if (v !== 'scan') stopCam(); M?.show(v, id);
  if (v === 'cartes') {
    const r = search(), f = $('find').value.trim() || color;
    $('res').innerHTML = r.slice(0, nRes).map(c => tile(sel[c] || c, {pick: 'sel'})).join(''); $('more').hidden = r.length <= nRes;
    $('fmsg').textContent = f ? (r.length ? `${r.length} carte${r.length > 1 ? 's' : ''} trouvée${r.length > 1 ? 's' : ''}. Choisis la bonne avec +.` : 'Aucune carte trouvée. Essaie avec le nom anglais ou le numéro.') : '';
    }
  if (v === 'collection') drawMine();
  if (detail && $('dt')) $('dt').innerHTML = tile(detail, {pick: 'move'});
  if (v === 'scan') {
    $('found').innerHTML = found.map(k => tile(k, {pick: 'move'})).join('');
    $('maybe').hidden = !maybe.length; $('maybe').innerHTML = maybe.length ? `<h3>Est-ce l’une de ces cartes ?</h3><div class="grid">${maybe.map(k => `<button class="mb" data-yes="${k}">${pic(k)}<span><b>${esc(name(base(k)))}</b><br>${num(base(k))}</span></button>`).join('')}</div><button data-yes="">Aucune</button>` : '';
  }
  if (v === 'decks') $('dl').innerHTML = Object.entries(DECKS).sort((a, b) => have(b[1]) / size(b[1]) - have(a[1]) / size(a[1])).map(([i, d]) => {const h = have(d), s = size(d); return `<div class="d"><div><h3>${esc(d.name)}</h3><p class="tag">${esc(d.tag)}</p><p>${esc(d.why)}</p></div><div><p class="n">${h === s ? 'Complet !' : `Il te manque ${s - h} carte${s - h > 1 ? 's' : ''} sur ${s}`}${total(own, d.leader) ? '' : ', et le leader'}</p><div class="bar"><i style="width:${100 * h / s}%"></i></div></div><a class="btn go" href="#deck-${i}">Voir le deck</a></div>`}).join('');
  if (v === 'deck') {
    const d = DECKS[id], h = have(d), s = size(d);
    $('dh').innerHTML = `<h2>${esc(d.name)}</h2><p class="tag">${esc(d.tag)}</p><p>${esc(d.why)}</p><p class="n" style="margin-top:12px">Tu as ${h} cartes sur ${s}.</p><div class="bar"><i style="width:${100 * h / s}%"></i></div>`;
    $('only').setAttribute('aria-pressed', only); $('only').textContent = only ? 'Voir toutes les cartes' : 'Voir seulement les manquantes';
    const lend = (c, q) => {const l = people().filter(p => total(p.cards, c) > 0); return total(own, c) < q && l.length ? `<p class="tag">${l.map(p => `${esc(p.pseudo)} en a ${total(p.cards, c)}`).join(', ')}</p>` : ''};
    $('dg').innerHTML = [[d.leader, 1], ...d.list].filter(([c, q]) => !only || total(own, c) < q).map(([c, q]) => tile(c, {need: q, extra: lend(c, q)})).join('') || '<p>Rien ne manque.</p>';
  }
  if (v === 'potes') drawPotes();
}

/* ---------- ma collection ---------- */
// Case d'une collection : une petite image avec le nombre d'exemplaires. on : nombre choisi pour un lot ou une offre.
const cell = (k, n, on = 0) => `<button class="cell${on ? ' on' : ''}" data-cell="${k}" data-n="${n}">${pic(k, '') || '<i class="noim"></i>'}<span><b>×${n}</b> ${esc(name(k))}</span><span class="soft">${num(k)}</span>${on ? `<em>${on}</em>` : ''}</button>`;
let detail = null;
const sorted = (o, q, by) => {const w = fold(q).split(' ').filter(Boolean), t = q.replace(/[^a-z0-9]/gi, '').toLowerCase(), F = Intl.Collator('fr'); return Object.keys(o).filter(k => !w.length || w.every(x => (' ' + fold(`${k} ${CARDS[base(k)]?.[0] || ''} ${CARDS[base(k)]?.[1] || ''}`)).includes(' ' + x)) || (/\d/.test(t) && k.replace('-', '').toLowerCase().startsWith(t))).sort((a, b) => by === 'nom' ? F.compare(name(a), name(b)) : by === 'qty' ? o[b] - o[a] || F.compare(a, b) : F.compare(a, b))};
function drawMine() {
  const m = sorted(own, $('cq').value, $('cs').value), n = Object.values(own).reduce((a, b) => a + b, 0), empty = !Object.keys(own).length;
  $('csum').textContent = n ? `${n} carte${n > 1 ? 's' : ''}, ${Object.keys(own).length} différente${Object.keys(own).length > 1 ? 's' : ''}. Touche une carte pour la modifier${M ? ' ou la vendre' : ''}.` : ''; $('cflt').hidden = empty;
  $('mine').innerHTML = m.slice(0, nMine).map(k => cell(k, own[k], M?.chosen(k))).join('') || `<p>${empty ? 'Ta collection est vide. Scanne tes cartes ou cherche-les dans « Cartes ».' : 'Aucune carte ne correspond.'}</p>`; $('moremine').hidden = m.length <= nMine;
}
const openCard = k => {detail = k; $('dlg').innerHTML = `<div class="grid one" id="dt">${tile(k, {pick: 'move'})}</div><div class="row" style="margin-top:12px"><button data-shut>Fermer</button></div>`; if (!$('dlg').open) $('dlg').showModal(); $('dlg').scrollTop = 0};
$('dlg').addEventListener('click', e => {if (e.target.closest('[data-shut]')) $('dlg').close()}); $('dlg').addEventListener('close', () => {detail = null; $('dlg').innerHTML = ''});
$('mine').onclick = e => {const b = e.target.closest('[data-cell]'); if (b && !M?.pick(b)) openCard(b.dataset.cell)};
$('cq').oninput = () => {nMine = 120; drawMine()}; $('cs').onchange = () => drawMine();

/* ---------- collection ---------- */
// Quand le site est ouvert dans Claude, la collection est aussi gardée dans le compte, pour la retrouver sur tous ses appareils.
let cloud = null, cloudBusy = false, cloudDirty = false;
async function saveCloud() {
  if (!cloud) return; cloudDirty = true; if (cloudBusy) return; cloudBusy = true;
  try {while (cloudDirty) {cloudDirty = false; await cloud.set({cards: {...own}})}; store('optcg-cloud-late', false)}
  catch {store('optcg-cloud-late', true); toast('Pas de connexion : ta carte est gardée sur cet appareil et sera envoyée plus tard.')} cloudBusy = false;
}
async function openCloud() {
  const db = await window.claude?.use?.('db').catch(() => null); if (!db) return; const d = db.doc('state/collection'); let first = true;
  d.onSnapshot(s => {
    if (s.metadata?.fromCache || cloudBusy || cloudDirty) return; const got = clean(s.exists ? s.data().cards : {});
    if (first) {
      first = false; cloud = d; const mine = {...own};
      // Des cartes notées ici avant la connexion : on garde le plus grand nombre de chaque.
      if (!s.exists || load('optcg-cloud-late', false) || !load('optcg-cloud-seen', false)) {own = {...got}; for (const c in mine) own[c] = Math.max(own[c] || 0, mine[c]); store('optcg-cloud-seen', true); if (JSON.stringify(own) !== JSON.stringify(got)) saveCloud()} else own = got;
    } else own = got;
    store('optcg-cards', own); draw();
  }, () => {if (first) toast('Ta collection en ligne ne répond pas. Les ajouts restent sur cet appareil pour l’instant.')});
}
let kept = false; // demande au navigateur de ne pas effacer la collection tout seul
function commit() {store('optcg-cards', own); if (!kept) {kept = true; navigator.storage?.persist?.().catch(() => {})} if (!cloud && window.claude?.use) store('optcg-cloud-late', true); saveCloud(); M?.push(); if (team) {dirty = true; store('optcg-dirty', true); push()}}
function change(f) {past.push({...own}); if (past.length > 40) past.shift(); f(); own = clean(own); commit(); draw()}
const addAll = o => change(() => {for (const c in o) own[c] = Math.min(999, (own[c] || 0) + o[c])});
document.addEventListener('click', e => {
  const w = e.target.closest('[data-sel],[data-move],[data-yes]');
  if (w) {
    const {sel: a, move, to, yes} = w.dataset;
    if (a) {sel[base(a)] = to; draw()}
    else if (move && to !== move) {if (detail === move) detail = to; found = [...new Set(found.map(x => x === move ? to : x))]; const n = Math.min(own[move] || 0, scanned[move] || 1); scanned[to] = n; change(() => {own[move] = (own[move] || 0) - n; own[to] = (own[to] || 0) + n}); toast(`Corrigé : ${name(to)}.`)}
    else if (yes !== undefined) {maybe = []; (async () => {if (yes) await accept(base(yes), yes, null); else draw(); answered?.()})()}
    return;
  }
  const b = e.target.closest('[data-c]'); if (!b) return;
  const {c, d} = b.dataset, g = b.closest('.grid').id;
  // Dans un deck, le total compte toutes les versions : on retire d'abord celle qu'on possède.
  change(() => {const k = +d < 0 && !own[c] ? (VERS[c] || []).find(q => own[q]) || c : c; own[k] = (own[k] || 0) + +d});
  document.querySelector(`#${g} [data-c="${c}"][data-d="${d}"]`)?.focus({preventScroll: true});
});
$('undo').onclick = () => {own = past.pop(); commit(); draw(); toast('Dernière modification annulée.')};
$('find').oninput = () => {nRes = 24; draw()};
$('more').onclick = () => {nRes += 48; draw()}; $('moremine').onclick = () => {nMine += 120; draw()};
$('colors').innerHTML = Object.entries(COL).map(([k, [n, h]]) => `<button data-k="${k}" aria-pressed="false"><i class="dot" style="background:${h}"></i>${n}</button>`).join('');
$('colors').onclick = e => {const b = e.target.closest('[data-k]'); if (!b) return; color = color === b.dataset.k ? '' : b.dataset.k; for (const x of $('colors').children) x.setAttribute('aria-pressed', x.dataset.k === color); nRes = 24; draw()};
for (const b of document.querySelectorAll('[data-lang]')) b.onclick = () => {lang = b.dataset.lang; store('optcg-lang', lang); showLang(); draw()};
function showLang() {for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', b.dataset.lang === lang)}
showLang();
const RX = '(?:(?:OP|ST|EB|PRB)\\s?\\d{2}[\\s-]?\\d{3}|P-\\d{3})';
const norm = c => {c = c.toUpperCase().replace(/\s/g, ''); return /^P-/.test(c) ? c : c.replace(/^([A-Z]+\d\d)-?/, '$1-')};
function parse(t) {
  const out = {};
  for (const l of t.split(/[\n,;]+/)) {
    const m = [...l.matchAll(new RegExp(`(?:(\\d{1,3})\\s*[x×]?\\s*)?(?<![A-WYZ])(${RX})(?!\\d)(?:[ _]v(\\d+))?(?:\\s*[x×]\\s*(\\d{1,3}))?`, 'gi'))];
    for (const x of m) {let q = +(x[1] || x[4] || 0); if (!q && m.length === 1) q = +(l.match(/^\s*(\d{1,3})\s*[x×]?\s/i)?.[1] || 0); const c = norm(x[2]) + (x[3] > 1 ? '_v' + x[3] : ''); out[c] = (out[c] || 0) + (q || 1)}
  }
  return out;
}
$('add').onclick = () => {const p = parse($('txt').value), n = Object.values(p).reduce((a, b) => a + b, 0); if (!n) return toast('Aucun numéro reconnu, comme OP17-094.'); addAll(p); $('txt').value = ''; toast(`${n} carte${n > 1 ? 's' : ''} ajoutée${n > 1 ? 's' : ''}.`)};
$('st').onclick = () => {addAll(Object.fromEntries(STARTER)); toast('Starter ST-34 ajouté : 50 cartes et le leader.')};
const copy = async (b, t) => {const o = b.textContent; try {await navigator.clipboard.writeText(t); b.textContent = 'Copié'} catch {b.textContent = 'Copie refusée'} setTimeout(() => b.textContent = o, 1600)};
$('exp').onclick = e => copy(e.target, Object.keys(own).sort().map(c => `${own[c]}x ${name(c)} ${num(c)}`.trim()).join('\n') || 'Collection vide');
$('only').onclick = () => {only = !only; draw()};
$('cm').onclick = e => {const d = DECKS[route()[1]]; copy(e.target, [[d.leader, 1], ...d.list].filter(([c, q]) => total(own, c) < q).map(([c, q]) => `${q - total(own, c)}x ${name(c)} ${c}`).join('\n') || 'Rien ne manque')};
$('cd').onclick = e => {const d = DECKS[route()[1]]; copy(e.target, [[d.leader, 1], ...d.list].map(([c, q]) => `${q}x${c}`).join('\n'))};

/* ---------- images personnelles (restent sur l'appareil) ---------- */
const idb = f => new Promise((ok, no) => {const q = indexedDB.open('optcg-img', 1); q.onupgradeneeded = () => q.result.createObjectStore('i'); q.onerror = () => no(q.error); q.onsuccess = () => {const t = q.result.transaction('i', 'readwrite'), o = f(t.objectStore('i')); t.oncomplete = () => {q.result.close(); ok(Array.isArray(o) ? o.map(x => x.result) : 0)}; t.onerror = t.onabort = () => no(t.error)}});
async function unzip(file) {
  const b = await file.arrayBuffer(), v = new DataView(b), out = []; let e = b.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw Error('zip');
  let p = v.getUint32(e + 16, true);
  for (let k = v.getUint16(e + 10, true); k--;) {
    const m = v.getUint16(p + 10, true), z = v.getUint32(p + 20, true), l = v.getUint16(p + 28, true), x = v.getUint16(p + 30, true), c = v.getUint16(p + 32, true), o = v.getUint32(p + 42, true), n = new TextDecoder().decode(new Uint8Array(b, p + 46, l)); p += 46 + l + x + c;
    if (!/\.(png|jpe?g|webp)$/i.test(n) || n.includes('__MACOSX')) continue;
    const at = o + 30 + v.getUint16(o + 26, true) + v.getUint16(o + 28, true); let d = new Blob([b.slice(at, at + z)]); if (m === 8) d = await new Response(d.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    out.push([n, new Blob([d], {type: /\.png$/i.test(n) ? 'image/png' : /\.webp$/i.test(n) ? 'image/webp' : 'image/jpeg'})]);
  }
  return out;
}
const put = (c, b) => {if (pics[c]) URL.revokeObjectURL(pics[c]); pics[c] = URL.createObjectURL(b)};
const slug = s => s.normalize('NFD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
// « OP01-016 Nami v3.webp » → OP01-016_v3, « DON!! Kyros.webp » → DON_kyros
function keyOf(file) {
  const f = file.split('/').pop().replace(/\.\w+$/, ''); if (/^DON!!/.test(f)) return 'DON_' + slug(f.slice(5)); if (/^P /.test(f)) return 'P';
  const m = f.match(new RegExp(RX, 'i')), v = f.match(/ v(\d+)$/); return m && norm(m[0]) + (v ? '_v' + v[1] : '');
}
async function images(l) {
  const got = new Map(); $('imsg').textContent = 'Je place tes images…';
  for (const f of l) try {for (const [n, b] of /\.zip$/i.test(f.name) ? await unzip(f) : [[f.name, f]]) {const k = keyOf(n); if (k) got.set(k, b)}} catch {}
  got.forEach((b, c) => put(c, b)); let kept = true; const all = [...got];
  try {for (let i = 0; i < all.length; i += 250) {await idb(s => {for (const [c, b] of all.slice(i, i + 250)) s.put(b, c)}); if (all.length > 250) $('imsg').textContent = `J’enregistre tes images : ${Math.min(i + 250, all.length)} sur ${all.length}…`}} catch {kept = false}
  $('imsg').textContent = got.size ? `${got.size} images placées, ${Object.keys(pics).length} au total.${kept ? '' : ' Cet appareil ne pourra pas les garder.'}` : 'Aucune image reconnue : le numéro de la carte doit être dans le nom du fichier.'; draw();
}
$('files').onchange = e => {const l = [...e.target.files]; e.target.value = ''; if (l.length) images(l)};
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => {e.preventDefault(); const l = [...e.dataTransfer.files]; if (l.length) images(l)});
idb(s => [s.getAllKeys(), s.getAll()]).then(([k, v]) => {k.forEach((c, i) => put(c, v[i])); if (k.length) draw()}).catch(() => {});

/* ---------- scanner ---------- */
let stream = null, run = 0;
function stopCam() {run++; if (!stream) return; stream.getTracks().forEach(t => t.stop()); stream = null; $('vid').srcObject = null; $('on').textContent = 'Ouvrir la caméra'}
// Garde la photo de la carte scannée comme image, si elle n'en a pas déjà une. Elle reste sur l'appareil.
async function keep(c, src, [x, y, w, h]) {
  if (has(c)) return;
  const k = document.createElement('canvas'); k.width = Math.min(600, Math.round(w)); k.height = Math.round(k.width * h / w); k.getContext('2d').drawImage(src, x, y, w, h, 0, 0, k.width, k.height);
  const b = await new Promise(ok => k.toBlob(ok, 'image/jpeg', .85)); if (!b || pics[c]) return;
  put(c, b); draw(); try {await idb(s => {s.put(b, c)})} catch {}
}
// n : nombre total d'exemplaires possédés, saisi après le scan. Il remplace l'ancien nombre.
const scanned = {};
let hits = 0;
function hit(k, n) {hits++; maybe = []; found = [k, ...found.filter(x => x !== k)].slice(0, 12); scanned[k] = n; change(() => {own[k] = n}); $('smsg').textContent = `${name(k)}${num(k) ? ` (${num(k)})` : ''} enregistrée : tu en as ${n}. Passe à la suivante.`}
async function askCount(k, shot) {
  const R = await ready(), box = $('pick'), had = own[k] || 0; let n = had || 1; maybe = []; draw(); $('smsg').textContent = 'Combien en as-tu ?'; navigator.vibrate?.(60);
  box.innerHTML = `<h2 id="pt">Combien en as-tu ?</h2><div class="qc">${pic(k, '', shot?.toDataURL('image/jpeg', .7) || R.thumb(k))}<div><b>${esc(name(k))}</b><br>${num(k)}<p class="soft">${had ? `Tu en avais noté ${had}. ` : ''}Compte tous tes exemplaires${(VERS[base(k)] || []).length > 1 ? ' de cette version' : ''}.</p></div></div>
  <div class="qn"><button data-q="-1" aria-label="Un de moins">−</button><input id="qi" type="number" inputmode="numeric" min="1" max="99" value="${n}" aria-label="Nombre d’exemplaires"><button data-q="1" aria-label="Un de plus">+</button></div>
  <div class="qs">${[1, 2, 3, 4].map(x => `<button data-n="${x}">${x}</button>`).join('')}</div><button class="go" data-ok>Enregistrer</button><button class="no" data-no>Ne pas ajouter</button>`;
  return new Promise(ok => {
    let out = null; const i = $('qi'), clean = v => Math.max(1, Math.min(99, Math.round(+v) || 1)), show = v => {n = clean(v); i.value = n; box.querySelectorAll('[data-n]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === n))}; show(n);
    i.oninput = () => {if (i.value) {n = clean(i.value); box.querySelectorAll('[data-n]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.n === n))}}; i.onfocus = () => i.select(); i.onblur = () => show(i.value);
    i.onkeydown = e => {if (e.key === 'Enter') {e.preventDefault(); show(i.value); out = n; box.close()}};
    box.onclick = e => {const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.q) show(n + +d.q); else if (d.n) show(d.n); else {if ('ok' in d) {show(i.value); out = n} box.close()}};
    box.onclose = () => {box.innerHTML = ''; ok(out)}; box.showModal(); box.querySelector('[data-ok]').focus({preventScroll: true}); box.scrollTop = 0;
  });
}
// Une carte qui existe en plusieurs versions n'est ajoutée qu'après avoir choisi la bonne. Renvoie la version, ou null.
function snap(src, [x, y, w, h]) {const c = document.createElement('canvas'); c.width = 500; c.height = Math.round(500 * h / w); c.getContext('2d').drawImage(src, x, y, w, h, 0, 0, c.width, c.height); return c}
async function chooseVersion(code, likely) {
  const l = VERS[code] || [code]; if (l.length < 2) return l[0];
  const R = await ready(), box = $('pick'); maybe = []; draw(); $('smsg').textContent = 'Choisis ta version.'; navigator.vibrate?.(60);
  const blur = l.some(k => !has(k));
  box.innerHTML = `<h2 id="pt">${esc(name(code))}, ${num(code)}</h2><p>Cette carte existe en ${l.length} versions. Touche la tienne, je te demande ensuite combien tu en as.</p>${blur ? '<p class="soft">Les aperçus flous montrent les couleurs de la carte. Pour voir les vraies images, importe-les dans « Mes cartes ».</p>' : ''}
  <div class="vg">${l.map(k => `<button value="${k}" ${k === likely ? 'class="like"' : ''}>${pic(k, '', R.thumb(k))}<b>${ver(k) ? 'Version ' + ver(k) : 'Normale'}</b><span>${[k === likely && 'La plus ressemblante', own[k] && `Tu en as ${own[k]}`].filter(Boolean).join('<br>')}</span></button>`).join('')}</div><button value="" class="no">Ne pas ajouter</button>`;
  return new Promise(ok => {
    let out = null; box.onclick = e => {const b = e.target.closest('button'); if (b) {out = b.value || null; box.close()}};
    box.onclose = () => {box.innerHTML = ''; ok(out)}; box.showModal(); box.scrollTop = 0;
  });
}
async function accept(code, likely, shot) {
  const k = await chooseVersion(code, likely);
  const n = k && await askCount(k, shot);
  if (!n) {$('smsg').textContent = 'Carte non ajoutée. Passe à la suivante.'; return}
  if (shot) keep(k, shot, [0, 0, shot.width, shot.height]); hit(k, n);
}
const suggest = l => {maybe = l.filter(k => CARDS[base(k)]).slice(0, 8); draw()};
// Ce qui a été lu sur la carte, affiché en direct.
const told = q => q && [q.name, q.cost && `coût ${q.cost}`, q.power && `puissance ${q.power}`, q.code].filter(Boolean).join(', ');
// Carte trouvée : on cherche la version la plus ressemblante, seulement pour l'entourer dans la liste.
async function got(code, src, box) {
  let like = null; if ((VERS[code] || []).length > 1) try {like = (await similar(src, box)).find(x => x.code === code)?.key} catch {}
  await accept(code, like, snap(src, box));
}
// L'appli Claude bloque la caméra en direct : on met alors le bouton photo en avant.
const NOCAM = (self === top ? 'Je n’ai pas accès à la caméra. Autorise-la pour ce site dans les réglages du navigateur, puis recharge la page. Sinon, t' : 'La caméra en direct est bloquée ici. T') + 'ouche « Prendre une photo », ou choisis plusieurs photos d’un coup.';
const noCam = () => {$('cam').classList.add('off'); $('on').classList.remove('go'); $('lp').classList.add('go'); $('lp').parentNode.prepend($('lp'))};
$('on').onclick = async () => {
  if (stream) return stopCam(), $('smsg').textContent = '';
  if (!navigator.mediaDevices?.getUserMedia) {$('smsg').textContent = NOCAM; noCam(); return}
  const id = ++run; $('smsg').textContent = 'J’ouvre la caméra…';
  try {
    const s = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment', width: {ideal: 2560}, height: {ideal: 1920}}, audio: false});
    if (id !== run) return s.getTracks().forEach(t => t.stop());
    stream = s; $('cam').classList.remove('off'); $('vid').srcObject = s; await $('vid').play(); $('on').textContent = 'Fermer la caméra'; $('smsg').textContent = 'Je prépare la reconnaissance…';
  } catch {if (id === run) $('smsg').textContent = NOCAM; if (id === run) noCam(); return}
  try {await warm(); ready()} catch {if (id === run) {$('smsg').textContent = 'La lecture n’a pas pu démarrer. Vérifie ta connexion et recharge la page.'; stopCam()} return}
  if (id !== run) return; const wait = 'Place une carte dans le cadre.'; $('smsg').textContent = wait;
  // Les lectures de plusieurs images de suite se complètent. Une carte n'est redemandée qu'après avoir quitté le cadre.
  let reads = [], done = '', gone = 0, tries = 0, shown = '';
  const still = document.createElement('canvas'), pen = still.getContext('2d', {willReadFrequently: true});
  while (id === run) {
    const v = $('vid'); if (!v.videoWidth) {await new Promise(r => setTimeout(r, 200)); continue}
    const W = v.clientWidth, H = v.clientHeight, k = Math.max(W / v.videoWidth, H / v.videoHeight), f = $('frame').getBoundingClientRect(), q = v.getBoundingClientRect();
    const box = [(f.left - q.left + (v.videoWidth * k - W) / 2) / k, (f.top - q.top + (v.videoHeight * k - H) / 2) / k, f.width / k, f.height / k];
    still.width = v.videoWidth; still.height = v.videoHeight; pen.drawImage(v, 0, 0);
    let x = null; try {x = await read(still, box, CARDS)} catch (e) {console.warn(e)}
    if (id !== run) return;
    const some = x && (x.code || x.name.top > .7 || (x.power && x.cost));
    if (!some) {if (++gone > 5) {reads = []; done = ''; tries = 0; if (!maybe.length) $('smsg').textContent = wait}}
    else {
      gone = 0; const last = reads[reads.length - 1];
      // Autre carte dans le cadre : on repart de zéro.
      if (last && ((x.code && last.code && x.code !== last.code) || (x.name.top > .85 && last.name.top > .85 && !Object.keys(x.name.hit).some(c => x.name.hit[c] > .85 && last.name.hit[c] > .85)))) {reads = []; tries = 0}
      reads.push(x); if (reads.length > 8) reads.shift();
      const l = lookup(reads, CARDS), mine = done && (l.code === done || (!l.sure && l.list.includes(done)));
      if (!mine) {
        const t = told(l.read); if (t) $('smsg').textContent = `Je lis : ${t}${maybe.length ? '. Choisis la bonne carte en dessous, ou rapproche-toi du numéro en bas à droite.' : ''}`;
        if (l.sure) {done = l.code; reads = []; tries = 0; await got(l.code, still, box); if (id !== run) return}
        else if (++tries === 6 && l.list.length) suggest(l.list);
      }
    }
    // Rien de lisible depuis un moment (carte DON!!, reflet) : on propose les cartes qui ressemblent.
    if (!some && gone === 5 && !maybe.length) {try {const g = await similar(still, box); if (id !== run) return; if (g[0]?.score > .9 && g[0].code !== done) {suggest(g.slice(0, 5).map(o => o.key)); $('smsg').textContent = 'Je n’arrive pas à lire cette carte. Est-ce l’une de celles-ci ?'}} catch {}}
    await new Promise(r => setTimeout(r, 30));
  }
};
// Photos : une seule, ou plusieurs lues l'une après l'autre. En cas de doute, on attend le choix avant de passer à la suivante.
let answered = null, batch = 0;
async function photos(e) {
  const l = [...e.target.files]; e.target.value = ''; if (!l.length) return;
  stopCam(); const id = ++batch, from = hits; answered?.();
  for (const [i, f] of l.entries()) {
    const at = l.length > 1 ? `Photo ${i + 1} sur ${l.length}. ` : '';
    maybe = []; draw(); $('smsg').textContent = at + 'Je regarde la photo…';
    try {
      const b = await createImageBitmap(f, {imageOrientation: 'from-image'}); await warm(); const r = await readPhoto(b, CARDS);
      if (id !== batch) return;
      if (r?.sure) await got(r.code, b, r.box);
      else {
        let list = r?.list || []; if (!list.length) {const g = await similar(b); if (g[0]?.score > .85) list = g.slice(0, 5).map(o => o.key)}
        suggest(list); const t = told(r?.read); $('smsg').textContent = at + (maybe.length ? `${t ? `Je lis : ${t}. ` : ''}Choisis la bonne carte en dessous.` : 'Carte illisible. Reprends-la bien droite et sans reflet.');
        if (l.length > 1 && maybe.length) {$('maybe').scrollIntoView({block: 'nearest'}); await new Promise(ok => answered = ok); answered = null}
      }
      b.close();
    } catch (x) {console.warn(x); $('smsg').textContent = at + 'Cette photo n’a pas pu être lue.'}
    if (id !== batch) return;
  }
  const saved = hits - from; if (l.length > 1) $('smsg').textContent = `${l.length} photos lues, ${saved} carte${saved > 1 ? 's' : ''} enregistrée${saved > 1 ? 's' : ''}.`;
}
$('photo').onchange = $('photos').onchange = photos;
document.addEventListener('visibilitychange', () => {if (document.hidden) stopCam()});

/* ---------- potes ---------- */
const people = () => [...(group?.members || []).filter(m => !m.me).map(m => ({id: 'g' + m.id, pseudo: m.pseudo, cards: clean(m.cards)})), ...Object.entries(friends).map(([k, f]) => ({id: 'l' + k, pseudo: f.pseudo, cards: clean(f.cards), link: k, at: f.at}))];
const b64 = u => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt());
const pipe = async (d, T) => new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(T)).arrayBuffer());
const link = async () => {const t = JSON.stringify([me, Object.entries(own).map(([c, q]) => c + '*' + q).join(' ')]), z = await pipe(new TextEncoder().encode(t), new CompressionStream('deflate-raw')); let s = ''; for (let i = 0; i < z.length; i += 3000) s += b64(z.slice(i, i + 3000)); return location.origin + location.pathname + '#ami=' + s};
async function readLink() {
  if (!location.hash.startsWith('#ami=')) return;
  try {
    const [p, l] = JSON.parse(new TextDecoder().decode(await pipe(un64(location.hash.slice(5)), new DecompressionStream('deflate-raw')))), pseudo = String(p).trim().slice(0, 24) || 'Pote';
    friends[fold(pseudo) || 'pote'] = {pseudo, cards: clean(Object.fromEntries(String(l).split(' ').map(x => {const [c, q] = x.split('*'); return [c, +q]}))), at: Date.now()};
    store('optcg-friends', friends); target = 'l' + (fold(pseudo) || 'pote'); toast(`Cartes de ${pseudo} ajoutées.`);
  } catch {toast('Ce lien est abîmé. Demande à ton pote de le renvoyer.')}
  history.replaceState(null, '', '#potes');
}
$('me').value = me; $('me').oninput = () => {me = $('me').value.trim(); store('optcg-me', me)};
$('share').onclick = async () => {
  if (!me) {$('shmsg').textContent = 'Écris d’abord ton pseudo.'; return $('me').focus()} if (!Object.keys(own).length) return $('shmsg').textContent = 'Ajoute d’abord des cartes à ta collection.';
  const u = await link(); if (navigator.share) try {await navigator.share({title: `Les cartes de ${me}`, url: u}); return} catch (e) {if (e.name === 'AbortError') return}
  try {await navigator.clipboard.writeText(u); $('shmsg').textContent = 'Lien copié. Envoie-le à ton pote.'} catch {$('shmsg').textContent = 'Copie refusée par le navigateur.'}
};
const live = !!(SUPABASE_URL && SUPABASE_KEY) && self === top; // la page Claude ne peut pas joindre Supabase
async function rpc(fn, body) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {method: 'POST', headers: {apikey: SUPABASE_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify(body)}), t = await r.text(), j = t ? JSON.parse(t) : null;
  if (!r.ok) throw Error(j?.message || 'erreur'); return j;
}
const ERR = {groupe_inconnu: 'Ce code de groupe n’existe pas.', pseudo_pris: 'Ce pseudo est déjà pris dans le groupe.', groupe_plein: 'Ce groupe est complet (30 personnes).', membre_inconnu: 'Tu ne fais plus partie de ce groupe.'};
const fail = e => toast(ERR[e.message] || 'Le groupe ne répond pas. Réessaie dans un instant.');
let timer, sending = false;
function push() {clearTimeout(timer); timer = setTimeout(async () => {if (sending) return push(); sending = true; const s = JSON.stringify(own); try {await rpc('optcg_save', {p_secret: team, p_cards: own}); if (s === JSON.stringify(own)) {dirty = false; store('optcg-dirty', false)}} catch {} sending = false}, 700)}
async function sync(first) {
  if (!live || !team || document.hidden) return;
  if (dirty) push();
  try {group = await rpc('optcg_state', {p_secret: team}); const m = group.members.find(x => x.me); if (m && !dirty && !sending && !M?.on()) {const c = clean(m.cards); if (JSON.stringify(Object.entries(c).sort()) !== JSON.stringify(Object.entries(own).sort())) {own = c; store('optcg-cards', own); draw()}} if (['potes', 'deck'].includes(route()[0]) && !$('grp').contains(document.activeElement)) draw()}
  catch (e) {if (e.message === 'membre_inconnu') {team = group = null; store('optcg-team', null); draw()} if (first) fail(e)}
}
async function enter(fn, body) {try {const r = await rpc(fn, {...body, p_pseudo: me, p_cards: own}); team = r.secret; store('optcg-team', team); dirty = false; store('optcg-dirty', false); await sync(true); draw()} catch (e) {fail(e)}}
// Même personne sur un autre appareil : un lien privé rouvre sa collection, et les cartes déjà notées ici sont ajoutées.
async function readMe() {
  const m = location.hash.match(/^#moi=([0-9a-f-]{36})$/i); if (!m || !live) return; history.replaceState(null, '', '#potes');
  try {
    const g = await rpc('optcg_state', {p_secret: m[1]}), x = g.members.find(q => q.me), c = clean(x.cards); for (const k in own) c[k] = Math.max(c[k] || 0, own[k]);
    team = m[1]; group = g; own = c; me = x.pseudo; store('optcg-team', team); store('optcg-me', me); $('me').value = me; dirty = true; commit(); toast(`Collection de ${me} retrouvée.`);
  } catch (e) {fail(e)}
}
const many = o => {const n = Object.values(o).reduce((a, b) => a + b, 0); return `${n} carte${n > 1 ? 's' : ''}`};
function drawPotes() {
  const g = $('grp');
  if (!live) g.innerHTML = '';
  else if (!team) g.querySelector('#gj') || (g.innerHTML = `<div class="box"><h3>Groupe en direct</h3><p>Chacun voit les cartes des autres, toujours à jour.</p><label class="lb" for="gm">Ton pseudo</label><input id="gm" maxlength="24" value="${esc(me)}"><label class="lb" for="gc">Code du groupe, si un pote t’en a donné un</label><input id="gc" maxlength="12" autocapitalize="characters"><label class="lb" for="gn">Ou nom d’un nouveau groupe</label><input id="gn" maxlength="40"><div class="row"><button class="go" id="gj">Rejoindre</button><button id="gk">Créer le groupe</button></div></div>`);
  else g.innerHTML = `<div class="box"><h3>${esc(group?.name || 'Ton groupe')}</h3>${group ? `<p>Code à donner à tes potes :</p><p class="code">${esc(group.code)}</p><p>${group.members.map(m => `<b>${esc(m.pseudo)}</b> : ${many(m.me ? own : clean(m.cards))}`).join('<br>')}</p>` : '<p>Connexion au groupe…</p>'}<div class="row"><button class="go" id="gc2">Copier le code</button><button id="gm2">Mon lien pour un autre appareil</button><button id="gq">Quitter le groupe</button></div></div>`;
  if (live && !team) {const go = (fn, k, id) => {me = $('gm').value.trim(); store('optcg-me', me); $('me').value = me; const v = $(id).value.trim(); if (!me || !v) return toast(!me ? 'Écris ton pseudo.' : id === 'gc' ? 'Écris le code du groupe.' : 'Donne un nom au groupe.'); enter(fn, {[k]: v})}; $('gj').onclick = () => go('optcg_join', 'p_code', 'gc'); $('gk').onclick = () => go('optcg_create', 'p_name', 'gn')}
  if (live && team) {$('gc2').onclick = e => group && copy(e.target, group.code); $('gm2').onclick = async e => {await copy(e.target, location.origin + location.pathname + '#moi=' + team); toast('Lien copié. Garde-le pour toi : il permet de modifier ta collection.')}; let sure = false; $('gq').onclick = async e => {if (!sure) {sure = true; e.target.textContent = 'Confirmer : quitter le groupe'; return} try {await rpc('optcg_leave', {p_secret: team}); team = group = null; store('optcg-team', null); draw()} catch (x) {fail(x)}}}
  const l = people(); if (!l.some(p => p.id === target)) target = l[0]?.id;
  const p = l.find(x => x.id === target); if (!p) {$('cmp').innerHTML = `<p>${team ? 'Donne le code à tes potes : leurs collections apparaîtront ici.' : 'Aucune collection à voir pour l’instant.'}</p>`; return}
  const all = [...new Set([...Object.keys(own), ...Object.keys(p.cards)])].sort(), A = c => own[c] || 0, B = c => p.cards[c] || 0;
  const V = {all: ['Toutes ses cartes', all.filter(B)], his: [`${p.pseudo} a, pas toi`, all.filter(c => B(c) && !A(c))], mine: [`Tu as, pas ${p.pseudo}`, all.filter(c => A(c) && !B(c))], both: ['En commun', all.filter(c => A(c) && B(c))], swap: ['Échanges possibles', all.filter(c => (A(c) > 4 && B(c) < 4) || (B(c) > 4 && A(c) < 4))]};
  $('cmp').innerHTML = `<div class="row" role="group" aria-label="Choisir un pote">${l.map(x => `<button data-p="${esc(x.id)}" aria-pressed="${x.id === target}">${esc(x.pseudo)}</button>`).join('')}</div>
  <h3 style="margin:20px 0 10px">Toi et ${esc(p.pseudo)}</h3>${p.link ? `<p class="soft">Cartes reçues par lien le ${new Date(p.at).toLocaleDateString('fr-FR')}. <button data-x="${esc(p.link)}">Retirer</button></p>` : ''}
  <div class="row" style="margin:10px 0">${Object.entries(V).map(([k, [t, x]]) => `<button data-v="${k}" aria-pressed="${k === view3}">${esc(t)} (${x.length})</button>`).join('')}</div>${view3 === 'swap' ? '<p class="soft">Cartes que l’un a en plus de 4 exemplaires et qui manquent à l’autre.</p>' : ''}
  ${view3 === 'all' ? `<div class="col">${V.all[1].slice(0, nCol).map(c => `<figure>${pic(c, name(c))}<figcaption><b>×${B(c)}</b> ${esc(name(c))}<span class="soft">${num(c)}</span></figcaption></figure>`).join('') || '<p>Sa collection est vide pour l’instant.</p>'}</div>${V.all[1].length > nCol ? '<button data-more>Voir plus de cartes</button>' : ''}` : `<div>${V[view3][1].slice(0, 300).map(c => `<div class="m"><b>${esc(name(c))} <span class="soft">${num(c)}</span></b><span>Toi ${A(c)}</span><span>${esc(p.pseudo)} ${B(c)}</span></div>`).join('') || '<p>Aucune carte ici.</p>'}</div>`}`;
}
$('cmp').onclick = e => {const b = e.target.closest('button'); if (!b) return; if (b.dataset.p) {target = b.dataset.p; nCol = 60} if ('more' in b.dataset) nCol += 60; if (b.dataset.v) view3 = b.dataset.v; if (b.dataset.x) {delete friends[b.dataset.x]; store('optcg-friends', friends)} draw()};

// Descriptions, chargées après l'affichage. Elles servent aussi à la recherche et au scanner.
let loading; const texts = () => loading ??= fetch('data/textes.json').then(r => r.json()).then(j => {
  TXT = j; FULL = Object.keys(CARDS).map(c => {const t = TXT[c] || [], x = CARDS[c]; return [c, fold(`${t[2] || ''} ${t[3] || ''} ${x[9] || x[8]}`), fold(`${t[0] || ''} ${t[1] || ''} ${x[8]}`)]}); draw();
}).catch(e => {loading = null; throw e});
addEventListener('hashchange', async () => {await readLink(); await readMe(); draw(); scrollTo(0, 0)});
// Arrivée depuis l'ancienne adresse : on reprend les cartes, en gardant le plus grand nombre de chaque.
function readMove() {
  if (!location.hash.startsWith('#reprise=')) return;
  try {
    if (/^https:\/\/(optcg-potes\.pages\.dev|lucthomas638-debug\.github\.io)\//.test(document.referrer)) {
      const o = JSON.parse(decodeURIComponent(location.hash.slice(9))), c = clean(o.c), n = Object.keys(c).length; for (const k in c) own[k] = Math.max(own[k] || 0, c[k]);
      if (n) {store('optcg-cards', own); store('optcg-acc-late', 'hors'); toast('Bienvenue à la nouvelle adresse ! Tes cartes t’ont suivi.')}
      if (!team && /^[0-9a-f-]{36}$/i.test(o.t || '')) {team = o.t; store('optcg-team', team); dirty = true; store('optcg-dirty', true)} if (!me && o.m) {me = String(o.m).slice(0, 24); store('optcg-me', me); $('me').value = me}
    }
  } catch {} history.replaceState(null, '', '#collection');
}
readMove(); await readLink(); draw(); await readMe(); draw(); sync(true); setInterval(() => sync(), 20000); document.addEventListener('visibilitychange', () => sync());
// Recherche du marché : numéros des cartes dont le nom, le numéro ou le type correspond.
const codesFor = q => {const w = fold(q).split(' ').filter(Boolean), t = q.replace(/[^a-z0-9]/gi, '').toLowerCase(); return INDEX.filter(([c, n, k]) => w.every(x => (' ' + n).includes(' ' + x)) || (/\d/.test(t) && k.startsWith(t))).map(x => x[0])};
if (live && MARCHE) {
  for (const e of document.querySelectorAll('[data-mk]')) e.hidden = false;
  M = market({$, esc, toast, name, num, pic, base, load, store, clean, draw, cell, sorted, own: () => own, reload: () => {own = clean(load('optcg-cards', {})); draw()}, setOwn: o => {own = clean(o); store('optcg-cards', own); draw()}, change: f => change(() => f(own)), codes: codesFor}); draw();
}
texts().catch(() => toast('Les descriptions n’ont pas pu être chargées.'));
openCloud();
