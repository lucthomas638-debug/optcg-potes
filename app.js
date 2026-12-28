import {SUPABASE_URL, SUPABASE_KEY} from './config.js';
import {ROLES, DECKS, STARTER} from './data/decks.js';
import {readCode} from './scan.js';

const $ = i => document.getElementById(i);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt()};`);
const load = (k, d) => {try {return JSON.parse(localStorage.getItem(k)) ?? d} catch {return d}};
const store = (k, v) => {try {localStorage.setItem(k, JSON.stringify(v)); return true} catch {toast('Ton navigateur refuse d’enregistrer sur cet appareil.'); return false}};
const fold = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const CODE = /^(?:(?:OP|ST|EB|PRB)\d{2}|P)-\d{3}$/;
const clean = o => Object.fromEntries(Object.entries(o || {}).filter(([c, q]) => CODE.test(c) && Number.isInteger(q) && q > 0 && q <= 999));

// Index des cartes : code → [nom anglais, nom français, couleurs, coût, catégorie, rareté, puissance, versions]
const CARDS = await fetch('data/cards.json').then(r => r.json());
const INDEX = Object.entries(CARDS).map(([c, x]) => [c, fold(c + ' ' + x[0] + ' ' + x[1]), c.replace('-', '').toLowerCase()]);
const COL = {Red: ['Rouge', '#e0392f'], Green: ['Vert', '#2f9e55'], Blue: ['Bleu', '#2f7fd0'], Purple: ['Violet', '#8a45b8'], Black: ['Noir', '#333'], Yellow: ['Jaune', '#f0cd2e']};
const CAT = {Leader: 'Leader', Character: 'Personnage', Event: 'Événement', Stage: 'Lieu'};
const name = c => CARDS[c]?.[0] || 'Carte ' + c;

let own = clean(load('optcg-cards', {})), past = [], color = '', nRes = 24, nMine = 60, only = false, found = [];
let friends = load('optcg-friends', {}), me = load('optcg-me', ''), team = load('optcg-team', null), group = null, target = null, view3 = 'his', dirty = load('optcg-dirty', false);
const pics = {};

let tt; function toast(t) {$('toast').textContent = t; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 3500)}

/* ---------- affichage ---------- */
const tile = (c, need, extra = '') => {
  const x = CARDS[c], v = own[c] || 0;
  const info = x ? x[2].split('/').map(k => COL[k] ? `<i class="dot" style="background:${COL[k][1]}"></i>` : '').join('') + [c, CAT[x[4]], x[5], x[3] != null && x[4] !== 'Leader' ? 'coût ' + x[3] : '', x[6] ? x[6] + ' de puissance' : ''].filter(Boolean).join(', ') : c;
  return `<article class="c ${need && v >= need ? 'ok' : ''}">${pics[c] ? `<img src="${pics[c]}" alt="${esc(name(c))}" loading="lazy">` : ''}<div class="h">${need ? `<div class="q">×${need}</div>` : ''}<div><b>${esc(name(c))}</b><span>${x?.[1] ? esc(x[1]) + '<br>' : ''}${info}</span></div></div>${ROLES[c]?.[2] ? `<p>${ROLES[c][2]}</p>` : ''}${extra}
  <a href="https://en.onepiece-cardgame.com/cardlist/?freewords=${c}" target="_blank" rel="noopener">Voir la carte officielle</a>
  <div class="s"><span>J’en ai</span><button data-c="${c}" data-d="-1" ${v ? '' : 'disabled'} aria-label="Retirer une ${esc(name(c))} ${c}">−</button><output>${v}${need ? ' / ' + need : ''}</output><button data-c="${c}" data-d="1" aria-label="Ajouter une ${esc(name(c))} ${c}">+</button></div></article>`;
};
const search = () => {
  const q = $('find').value, w = fold(q).split(' ').filter(Boolean), tight = q.replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (!w.length && !color) return [];
  return INDEX.filter(([c, t, k]) => (!color || CARDS[c][2].includes(color)) && (!w.length || w.every(x => (' ' + t).includes(' ' + x)) || (/\d/.test(tight) && k.startsWith(tight)))).map(x => x[0]);
};
const have = (d, o = own) => d.list.reduce((s, [c, q]) => s + Math.min(q, o[c] || 0), 0), size = d => d.list.reduce((s, x) => s + x[1], 0);
const route = () => {const h = location.hash.slice(1); return h.startsWith('deck-') && DECKS[h.slice(5)] ? ['deck', h.slice(5)] : ['scan', 'decks', 'potes'].includes(h) ? [h] : ['cartes']};

function draw() {
  const [v, id] = route();
  for (const s of document.querySelectorAll('main > section')) s.hidden = s.id !== 'v-' + v;
  for (const a of document.querySelectorAll('nav a')) a.hash === '#' + (v === 'deck' ? 'decks' : v) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  const n = Object.values(own).reduce((a, b) => a + b, 0), k = Object.keys(own).length;
  $('sum').textContent = n ? `${n} carte${n > 1 ? 's' : ''}, ${k} différente${k > 1 ? 's' : ''}` : 'Ajoute ta première carte par son nom, son numéro ou avec le scanner.';
  $('undo').disabled = !past.length;
  if (v !== 'scan') stopCam();
  if (v === 'cartes') {
    const r = search(), f = $('find').value.trim() || color;
    $('res').innerHTML = r.slice(0, nRes).map(c => tile(c)).join(''); $('more').hidden = r.length <= nRes;
    $('fmsg').textContent = f ? (r.length ? `${r.length} carte${r.length > 1 ? 's' : ''} trouvée${r.length > 1 ? 's' : ''}. Choisis la bonne avec +.` : 'Aucune carte trouvée. Essaie avec le nom anglais ou le numéro.') : '';
    const m = Object.keys(own).sort(); $('mine').innerHTML = m.slice(0, nMine).map(c => tile(c)).join('') || '<p>Ta collection est vide pour l’instant.</p>'; $('moremine').hidden = m.length <= nMine;
  }
  if (v === 'scan') $('found').innerHTML = found.map(c => tile(c)).join('');
  if (v === 'decks') $('dl').innerHTML = Object.entries(DECKS).sort((a, b) => have(b[1]) / size(b[1]) - have(a[1]) / size(a[1])).map(([i, d]) => {const h = have(d), s = size(d); return `<div class="d"><div><h3>${esc(d.name)}</h3><p class="tag">${esc(d.tag)}</p><p>${esc(d.why)}</p></div><div><p class="n">${h === s ? 'Complet !' : `Il te manque ${s - h} carte${s - h > 1 ? 's' : ''} sur ${s}`}${own[d.leader] ? '' : ', et le leader'}</p><div class="bar"><i style="width:${100 * h / s}%"></i></div></div><a class="btn go" href="#deck-${i}">Voir le deck</a></div>`}).join('');
  if (v === 'deck') {
    const d = DECKS[id], h = have(d), s = size(d);
    $('dh').innerHTML = `<h2>${esc(d.name)}</h2><p class="tag">${esc(d.tag)}</p><p>${esc(d.why)}</p><p class="n" style="margin-top:12px">Tu as ${h} cartes sur ${s}.</p><div class="bar"><i style="width:${100 * h / s}%"></i></div>`;
    $('only').setAttribute('aria-pressed', only); $('only').textContent = only ? 'Voir toutes les cartes' : 'Voir seulement les manquantes';
    const lend = (c, q) => {const l = people().filter(p => (p.cards[c] || 0) > 0); return (own[c] || 0) < q && l.length ? `<p class="tag">${l.map(p => `${esc(p.pseudo)} en a ${p.cards[c]}`).join(', ')}</p>` : ''};
    $('dg').innerHTML = [[d.leader, 1], ...d.list].filter(([c, q]) => !only || (own[c] || 0) < q).map(([c, q]) => tile(c, q, lend(c, q))).join('') || '<p>Rien ne manque.</p>';
  }
  if (v === 'potes') drawPotes();
}

/* ---------- collection ---------- */
function commit() {store('optcg-cards', own); if (team) {dirty = true; store('optcg-dirty', true); push()}}
function change(f) {past.push({...own}); if (past.length > 40) past.shift(); f(); own = clean(own); commit(); draw()}
const addAll = o => change(() => {for (const c in o) own[c] = Math.min(999, (own[c] || 0) + o[c])});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-c]'); if (!b) return;
  const {c, d} = b.dataset, g = b.closest('.grid').id; change(() => own[c] = (own[c] || 0) + +d);
  document.querySelector(`#${g} [data-c="${c}"][data-d="${d}"]`)?.focus({preventScroll: true});
});
$('undo').onclick = () => {own = past.pop(); commit(); draw(); toast('Dernière modification annulée.')};
$('find').oninput = () => {nRes = 24; draw()};
$('more').onclick = () => {nRes += 48; draw()}; $('moremine').onclick = () => {nMine += 120; draw()};
$('colors').innerHTML = Object.entries(COL).map(([k, [n, h]]) => `<button data-k="${k}" aria-pressed="false"><i class="dot" style="background:${h}"></i>${n}</button>`).join('');
$('colors').onclick = e => {const b = e.target.closest('[data-k]'); if (!b) return; color = color === b.dataset.k ? '' : b.dataset.k; for (const x of $('colors').children) x.setAttribute('aria-pressed', x.dataset.k === color); nRes = 24; draw()};
const RX = '(?:(?:OP|ST|EB|PRB)\\s?\\d{2}[\\s-]?\\d{3}|P-\\d{3})';
const norm = c => {c = c.toUpperCase().replace(/\s/g, ''); return /^P-/.test(c) ? c : c.replace(/^([A-Z]+\d\d)-?/, '$1-')};
function parse(t) {
  const out = {};
  for (const l of t.split(/[\n,;]+/)) {
    const m = [...l.matchAll(new RegExp(`(?:(\\d{1,3})\\s*[x×]?\\s*)?(?<![A-WYZ])(${RX})(?!\\d)(?:\\s*[x×]\\s*(\\d{1,3}))?`, 'gi'))];
    for (const x of m) {let q = +(x[1] || x[3] || 0); if (!q && m.length === 1) q = +(l.match(/^\s*(\d{1,3})\s*[x×]?\s/i)?.[1] || 0); const c = norm(x[2]); out[c] = (out[c] || 0) + (q || 1)}
  }
  return out;
}
$('add').onclick = () => {const p = parse($('txt').value), n = Object.values(p).reduce((a, b) => a + b, 0); if (!n) return toast('Aucun numéro reconnu, comme OP17-094.'); addAll(p); $('txt').value = ''; toast(`${n} carte${n > 1 ? 's' : ''} ajoutée${n > 1 ? 's' : ''}.`)};
$('st').onclick = () => {addAll(Object.fromEntries(STARTER)); toast('Starter ST-34 ajouté : 50 cartes et le leader.')};
const copy = async (b, t) => {const o = b.textContent; try {await navigator.clipboard.writeText(t); b.textContent = 'Copié'} catch {b.textContent = 'Copie refusée'} setTimeout(() => b.textContent = o, 1600)};
$('exp').onclick = e => copy(e.target, Object.keys(own).sort().map(c => `${own[c]}x ${name(c)} ${c}`).join('\n') || 'Collection vide');
$('only').onclick = () => {only = !only; draw()};
$('cm').onclick = e => {const d = DECKS[route()[1]]; copy(e.target, [[d.leader, 1], ...d.list].filter(([c, q]) => (own[c] || 0) < q).map(([c, q]) => `${q - (own[c] || 0)}x ${name(c)} ${c}`).join('\n') || 'Rien ne manque')};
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
async function images(l) {
  const got = new Map(); $('imsg').textContent = 'Je place tes images…';
  for (const f of l) try {for (const [n, b] of /\.zip$/i.test(f.name) ? await unzip(f) : [[f.name, f]]) {const m = n.split('/').pop().match(new RegExp(RX, 'i')); if (m) got.set(norm(m[0]), b)}} catch {}
  got.forEach((b, c) => put(c, b)); let kept = true; if (got.size) try {await idb(s => {got.forEach((b, c) => s.put(b, c))})} catch {kept = false}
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
  if (pics[c]) return;
  const k = document.createElement('canvas'); k.width = Math.min(600, Math.round(w)); k.height = Math.round(k.width * h / w); k.getContext('2d').drawImage(src, x, y, w, h, 0, 0, k.width, k.height);
  const b = await new Promise(ok => k.toBlob(ok, 'image/jpeg', .85)); if (!b || pics[c]) return;
  put(c, b); draw(); try {await idb(s => {s.put(b, c)})} catch {}
}
function hit(c) {found = [c, ...found.filter(x => x !== c)].slice(0, 12); navigator.vibrate?.(60); addAll({[c]: 1}); $('smsg').textContent = `${name(c)} (${c}) ajoutée, tu en as ${own[c]}. Passe à la suivante.`}
$('on').onclick = async () => {
  if (stream) return stopCam(), $('smsg').textContent = '';
  if (!navigator.mediaDevices?.getUserMedia) {$('smsg').textContent = 'La caméra n’est pas disponible ici. Utilise le bouton photo.'; return}
  const id = ++run; $('smsg').textContent = 'J’ouvre la caméra…';
  try {
    const s = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment', width: {ideal: 1920}, height: {ideal: 1440}}, audio: false});
    if (id !== run) return s.getTracks().forEach(t => t.stop());
    stream = s; $('vid').srcObject = s; await $('vid').play(); $('on').textContent = 'Fermer la caméra'; $('smsg').textContent = 'Je prépare la lecture…';
  } catch {if (id === run) $('smsg').textContent = 'Je n’ai pas accès à la caméra. Autorise-la dans ton navigateur, ou utilise le bouton photo.'; return}
  // Deux lectures identiques valident une carte ; elle n'est recomptée qu'après avoir quitté le cadre.
  let last = '', done = '', none = 0;
  while (id === run) {
    const v = $('vid'); if (!v.videoWidth) {await new Promise(r => setTimeout(r, 200)); continue}
    const W = v.clientWidth, H = v.clientHeight, k = Math.max(W / v.videoWidth, H / v.videoHeight), f = $('frame').getBoundingClientRect(), r = v.getBoundingClientRect();
    const box = [(f.left - r.left + (v.videoWidth * k - W) / 2) / k, (f.top - r.top + (v.videoHeight * k - H) / 2) / k, f.width / k, f.height / k];
    let c = null; try {c = await readCode(v, box, CARDS)} catch {if (id === run) {$('smsg').textContent = 'La lecture n’a pas pu démarrer. Recharge la page.'; stopCam()} return}
    if (id !== run) return;
    if (!c) {last = ''; if (++none > 6) done = ''; if (!done && none === 1 && !found.length) $('smsg').textContent = 'Je cherche le numéro…'}
    else {none = 0; if (c === last && c !== done) {done = c; keep(c, v, box); hit(c)} last = c}
    await new Promise(r => setTimeout(r, 120));
  }
};
$('photo').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; stopCam(); $('smsg').textContent = 'Je lis la photo…';
  try {const i = await createImageBitmap(f), c = await readCode(i, null, CARDS); c ? (keep(c, i, [0, 0, i.width, i.height]), hit(c)) : $('smsg').textContent = 'Je n’ai pas réussi à lire le numéro. Reprends la photo bien droite, avec la carte qui remplit l’image, ou cherche-la par son nom.'}
  catch {$('smsg').textContent = 'Cette photo n’a pas pu être lue.'}
};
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
const live = !!(SUPABASE_URL && SUPABASE_KEY);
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
  try {group = await rpc('optcg_state', {p_secret: team}); const m = group.members.find(x => x.me); if (m && !dirty && !sending) {const c = clean(m.cards); if (JSON.stringify(Object.entries(c).sort()) !== JSON.stringify(Object.entries(own).sort())) {own = c; store('optcg-cards', own); draw()}} if (['potes', 'deck'].includes(route()[0]) && !$('grp').contains(document.activeElement)) draw()}
  catch (e) {if (e.message === 'membre_inconnu') {team = group = null; store('optcg-team', null); draw()} if (first) fail(e)}
}
async function enter(fn, body) {try {const r = await rpc(fn, {...body, p_pseudo: me, p_cards: own}); team = r.secret; store('optcg-team', team); dirty = false; store('optcg-dirty', false); await sync(true); draw()} catch (e) {fail(e)}}
function drawPotes() {
  const g = $('grp');
  if (!live) g.innerHTML = '';
  else if (!team) g.innerHTML = `<div class="box"><h3>Groupe en direct</h3><p>Chacun voit les cartes des autres, toujours à jour.</p><label class="lb" for="gm">Ton pseudo</label><input id="gm" maxlength="24" value="${esc(me)}"><label class="lb" for="gc">Code du groupe, si un pote t’en a donné un</label><input id="gc" maxlength="12" autocapitalize="characters"><label class="lb" for="gn">Ou nom d’un nouveau groupe</label><input id="gn" maxlength="40"><div class="row"><button class="go" id="gj">Rejoindre</button><button id="gk">Créer le groupe</button></div></div>`;
  else g.innerHTML = `<div class="box"><h3>${esc(group?.name || 'Ton groupe')}</h3>${group ? `<p>Code à donner à tes potes :</p><p class="code">${esc(group.code)}</p>` : '<p>Connexion au groupe…</p>'}<div class="row"><button id="gc2">Copier le code</button><button id="gq">Quitter le groupe</button></div></div>`;
  if (live && !team) {const go = (fn, k, id) => {me = $('gm').value.trim(); store('optcg-me', me); $('me').value = me; const v = $(id).value.trim(); if (!me || !v) return toast(!me ? 'Écris ton pseudo.' : id === 'gc' ? 'Écris le code du groupe.' : 'Donne un nom au groupe.'); enter(fn, {[k]: v})}; $('gj').onclick = () => go('optcg_join', 'p_code', 'gc'); $('gk').onclick = () => go('optcg_create', 'p_name', 'gn')}
  if (live && team) {$('gc2').onclick = e => group && copy(e.target, group.code); let sure = false; $('gq').onclick = async e => {if (!sure) {sure = true; e.target.textContent = 'Confirmer : quitter le groupe'; return} try {await rpc('optcg_leave', {p_secret: team}); team = group = null; store('optcg-team', null); draw()} catch (x) {fail(x)}}}
  const l = people(); if (!l.some(p => p.id === target)) target = l[0]?.id;
  const p = l.find(x => x.id === target); if (!p) {$('cmp').innerHTML = '<p>Personne à comparer pour l’instant.</p>'; return}
  const all = [...new Set([...Object.keys(own), ...Object.keys(p.cards)])].sort(), A = c => own[c] || 0, B = c => p.cards[c] || 0;
  const V = {his: [`${p.pseudo} a, pas toi`, all.filter(c => B(c) && !A(c))], mine: [`Tu as, pas ${p.pseudo}`, all.filter(c => A(c) && !B(c))], both: ['En commun', all.filter(c => A(c) && B(c))], swap: ['Échanges possibles', all.filter(c => (A(c) > 4 && B(c) < 4) || (B(c) > 4 && A(c) < 4))]};
  $('cmp').innerHTML = `<div class="row" role="group" aria-label="Choisir un pote">${l.map(x => `<button data-p="${esc(x.id)}" aria-pressed="${x.id === target}">${esc(x.pseudo)}</button>`).join('')}</div>
  <h3 style="margin:20px 0 10px">Toi et ${esc(p.pseudo)}</h3>${p.link ? `<p class="soft">Cartes reçues par lien le ${new Date(p.at).toLocaleDateString('fr-FR')}. <button data-x="${esc(p.link)}">Retirer</button></p>` : ''}
  <div class="row" style="margin:10px 0">${Object.entries(V).map(([k, [t, x]]) => `<button data-v="${k}" aria-pressed="${k === view3}">${esc(t)} (${x.length})</button>`).join('')}</div>${view3 === 'swap' ? '<p class="soft">Cartes que l’un a en plus de 4 exemplaires et qui manquent à l’autre.</p>' : ''}
  <div>${V[view3][1].slice(0, 300).map(c => `<div class="m"><b>${esc(name(c))} <span class="soft">${c}</span></b><span>Toi ${A(c)}</span><span>${esc(p.pseudo)} ${B(c)}</span></div>`).join('') || '<p>Aucune carte ici.</p>'}</div>`;
}
$('cmp').onclick = e => {const b = e.target.closest('button'); if (!b) return; if (b.dataset.p) target = b.dataset.p; if (b.dataset.v) view3 = b.dataset.v; if (b.dataset.x) {delete friends[b.dataset.x]; store('optcg-friends', friends)} draw()};

addEventListener('hashchange', async () => {await readLink(); draw(); scrollTo(0, 0)});
await readLink(); draw(); sync(true); setInterval(() => sync(), 20000); document.addEventListener('visibilitychange', () => sync());
