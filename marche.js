// Marché : compte, annonces, messages. Le paiement et la remise se font entre les personnes, jamais ici.
import {SUPABASE_URL as URL_, SUPABASE_KEY as KEY, CONTACT} from './config.js?v=6';

const STATE = {neuve: 'Comme neuve', tres_bon: 'Très bon état', bon: 'Bon état', abimee: 'Abîmée'}, LANG = {fr: 'Français', en: 'Anglais', jp: 'Japonais'};
const ERR = {non_connecte: 'Connecte-toi d’abord.', trop_messages: 'Tu as envoyé beaucoup de messages. Réessaie un peu plus tard.', trop_annonces: 'Tu as déjà 500 annonces en cours.', annonce_finie: 'Cette annonce n’est plus en ligne.', ta_propre_annonce: 'C’est ta propre annonce.', bloque: 'Tu ne peux pas écrire à cette personne.', conversation_inconnue: 'Cette conversation n’existe plus.',
  invalid_credentials: 'Email ou mot de passe incorrect.', user_already_exists: 'Un compte existe déjà avec cet email.', email_exists: 'Un compte existe déjà avec cet email.', weak_password: 'Ce mot de passe est trop simple.', email_address_invalid: 'Cet email n’est pas valide.', email_not_confirmed: 'Confirme d’abord ton adresse avec l’email reçu.', over_request_rate_limit: 'Trop d’essais. Attends une minute.', over_email_send_rate_limit: 'Trop d’inscriptions en ce moment. Réessaie plus tard.', signup_disabled: 'Les inscriptions sont fermées pour l’instant.'};
const euro = c => (c / 100).toLocaleString('fr-FR', {style: 'currency', currency: 'EUR'});
const cents = s => {const t = String(s).replace(/[\s€]/g, '').replace(',', '.'); return /^\d{1,5}(\.\d{1,2})?$/.test(t) ? Math.round(+t * 100) : 0};
const when = d => {const t = new Date(d), n = Date.now() - t; return n < 6e4 ? 'à l’instant' : n < 36e5 ? `il y a ${Math.round(n / 6e4)} min` : t.toDateString() === new Date().toDateString() ? t.toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'}) : t.toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'})};
export const VIEWS = ['marche', 'compte', 'messages', 'msg', 'vendeur', 'regles'];

export function market(x) {
  const {$, esc, toast, name, num, pic, base, load, store} = x;
  let ses = load('optcg-session', null), prof = null, prices = {}, box = [], items = [], off = 0, end = false, seq = 0, view = '', arg = '', next = null;
  const on = () => !!(ses && prof), say = e => toast(ERR[e.message] || ERR[e.code] || (e.message === 'Failed to fetch' ? 'Pas de connexion internet.' : 'Ça n’a pas marché. Réessaie dans un instant.'));

  /* ---------- réseau ---------- */
  async function raw(path, {method = 'GET', body, headers = {}, auth = true} = {}) {
    const r = await fetch(URL_ + path, {method, headers: {apikey: KEY, ...(body ? {'Content-Type': 'application/json'} : {}), ...(auth && ses ? {Authorization: 'Bearer ' + ses.access_token} : {}), ...headers}, body: body && JSON.stringify(body)}), t = await r.text();
    let j = null; try {j = t ? JSON.parse(t) : null} catch {}
    if (!r.ok) throw Object.assign(Error(j?.error_code || j?.message || j?.msg || 'erreur'), {status: r.status, code: j?.code}); return j;
  }
  const keep = s => {ses = s && {access_token: s.access_token, refresh_token: s.refresh_token, until: Date.now() + (s.expires_in || 3600) * 1000, id: s.user?.id || ses?.id}; store('optcg-session', ses)};
  let turning = null;
  const fresh = () => turning ??= raw('/auth/v1/token?grant_type=refresh_token', {method: 'POST', body: {refresh_token: ses.refresh_token}, auth: false}).then(keep).catch(e => {if (e.status >= 400 && e.status < 500 && e.status !== 429) {keep(null); prof = null; badge()} throw e}).finally(() => turning = null);
  async function api(path, o) {if (ses && ses.until < Date.now() + 6e4) await fresh(); return raw(path, o)}
  const rpc = (f, body = {}) => api('/rest/v1/rpc/' + f, {method: 'POST', body});
  const rows = (path, o = {}) => api('/rest/v1/' + path, {...o, headers: {Prefer: 'return=minimal', ...o.headers}});

  /* ---------- collection gardée dans le compte ---------- */
  let timer, late = load('optcg-acc-late', false);
  const push = () => {if (!ses) return; late = true; store('optcg-acc-late', true); clearTimeout(timer); timer = setTimeout(async () => {
    if (!on()) return; const s = JSON.stringify(x.own()); try {await rows('optcg_collections?on_conflict=user_id', {method: 'POST', body: {user_id: ses.id, cards: x.own(), updated_at: new Date().toISOString()}, headers: {Prefer: 'resolution=merge-duplicates,return=minimal'}}); if (s === JSON.stringify(x.own())) {late = false; store('optcg-acc-late', false)}} catch {}
  }, 900)};
  async function pull() {
    const r = await api(`/rest/v1/optcg_collections?select=cards&user_id=eq.${ses.id}`), got = x.clean(r[0]?.cards), who = load('optcg-acc-seen', null), mine = x.own();
    if (who && who !== ses.id) x.setOwn(got); // l'appareil servait à quelqu'un d'autre
    else if (!who) {const o = {...got}; for (const c in mine) o[c] = Math.max(o[c] || 0, mine[c]); x.setOwn(o); if (JSON.stringify(o) !== JSON.stringify(got)) push()}
    else if (late) push(); else if (r[0]) x.setOwn(got);
    store('optcg-acc-seen', ses.id);
  }
  async function enter() {
    const r = await api(`/rest/v1/optcg_profiles?select=id,pseudo,city,dept,show_cards&id=eq.${ses.id}`); prof = r[0] || null; badge(); if (prof) {await pull().catch(() => {}); inbox()}
  }
  async function inbox() {if (!on()) return; try {box = await rpc('optcg_inbox'); badge(); if (view === 'messages') paintInbox()} catch {}}
  function badge() {const n = box.reduce((s, t) => s + t.unread, 0); $('acc').textContent = prof ? prof.pseudo : 'Se connecter'; $('inb').hidden = !on(); $('inb').innerHTML = `Messages${n ? ` <b>${n}</b>` : ''}`}

  /* ---------- annonces ---------- */
  const place = l => `${esc(l.city)}${l.dept ? ` (${esc(l.dept)})` : ''}${l.km != null && !l.mine ? `, à ${l.km < 2 ? 'moins de 2' : l.km} km` : ''}`;
  const ad = l => `<article class="c ad"><div class="im">${pic(l.card, name(l.card))}</div><div class="tx"><p class="eur">${euro(l.price)}${l.qty > 1 ? ` <span class="soft">l’unité, ${l.qty} dispo</span>` : ''}</p><div class="h"><div><b>${esc(name(l.card))}</b><span>${num(l.card)}</span></div></div>
    <p class="soft">${STATE[l.state]}, ${LANG[l.lang].toLowerCase()}</p>${l.note ? `<p>${esc(l.note)}</p>` : ''}<p class="soft"><a href="#vendeur-${l.seller}">${esc(l.pseudo)}</a><br>${place(l)}</p>${l.mine ? '<a class="btn" href="#compte">Gérer mon annonce</a>' : `<button class="go" data-ask="${l.id}">Contacter</button>`}</div></article>`;
  const filters = () => ({p_lang: $('ml').value || null, p_state: $('ms').value || null, p_max: cents($('mp').value) || null, p_km: on() ? +$('mk').value || null : null, p_sort: $('mo').value});
  async function find(more) {
    if (!more) {off = 0; end = false; items = []} const id = ++seq, q = $('mq').value.trim(), codes = q ? x.codes(q) : null;
    $('mk').disabled = !on(); $('mo').querySelector('[value=distance]').disabled = !on(); $('mkh').hidden = on();
    if (q && !codes.length) {$('mres').innerHTML = ''; $('mmore').hidden = true; $('mmsg').textContent = 'Aucune carte ne correspond. Essaie avec son numéro, comme OP01-016.'; return}
    if (!more) $('mmsg').textContent = 'Je cherche…';
    try {
      const r = await rpc('optcg_market', {...filters(), p_codes: codes, p_limit: 40, p_offset: off}); if (id !== seq) return;
      items = [...items, ...r]; off += r.length; end = r.length < 40; $('mres').innerHTML = items.map(ad).join(''); $('mmore').hidden = end;
      $('mmsg').innerHTML = items.length ? `${items.length}${end ? '' : '+'} annonce${items.length > 1 ? 's' : ''}` : q ? 'Personne ne vend cette carte pour l’instant.' : 'Aucune annonce pour l’instant. Mets la première carte en vente depuis « Cartes ».';
    } catch (e) {if (id === seq) $('mmsg').textContent = 'Les annonces ne répondent pas. Vérifie ta connexion.'}
  }
  const loadPrices = () => rpc('optcg_prices').then(p => {prices = p || {}; x.draw()}).catch(() => {});
  const opt = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('');

  const dlg = $('dlg'), open = h => {dlg.innerHTML = h; dlg.showModal(); dlg.scrollTop = 0}; dlg.addEventListener('click', e => {if (e.target.closest('[data-shut]')) dlg.close()}); dlg.onclose = () => dlg.innerHTML = '';
  // Mettre en vente, ou modifier une annonce.
  function sell(card, ad) {
    if (!on()) {next = () => sell(card, ad); toast('Crée ton compte pour vendre.'); location.hash = 'compte'; return}
    const max = Math.max(1, Math.min(99, x.own()[card] || 1)), p = prices[base(card)];
    open(`<form id="sf"><h2>${ad ? 'Modifier l’annonce' : 'Mettre en vente'}</h2><div class="qc">${pic(card, '')}<div><b>${esc(name(card))}</b><br>${num(card)}${p ? `<p class="soft">En vente à partir de ${euro(p[1])}, toutes versions.</p>` : ''}</div></div>
      <label class="lb" for="sp">Prix d’une carte, en euros</label><input id="sp" inputmode="decimal" required autocomplete="off" placeholder="2,50" value="${ad ? (ad.price / 100).toFixed(2).replace('.', ',') : ''}">
      <div class="two"><div><label class="lb" for="sq">Combien</label><input id="sq" type="number" inputmode="numeric" min="1" max="99" value="${ad?.qty || Math.min(1, max)}"></div><div><label class="lb" for="se">État</label><select id="se">${opt(STATE, ad?.state || 'neuve')}</select></div><div><label class="lb" for="sl">Langue</label><select id="sl">${opt(LANG, ad?.lang || 'fr')}</select></div></div>
      <label class="lb" for="sn">Précision (facultatif)</label><textarea id="sn" rows="2" maxlength="300" placeholder="Petit point blanc au dos, envoi possible…">${esc(ad?.note || '')}</textarea>
      <div class="row"><button class="go">${ad ? 'Enregistrer' : 'Mettre en vente'}</button><button type="button" data-shut>Annuler</button></div></form>`);
    $('sf').onsubmit = async e => {
      e.preventDefault(); const price = cents($('sp').value), qty = +$('sq').value; if (price < 5) {toast('Écris un prix, comme 2,50.'); return $('sp').focus()} if (!(qty >= 1 && qty <= 99)) return toast('Indique combien tu en vends.');
      const b = {qty, price, state: $('se').value, lang: $('sl').value, note: $('sn').value.trim()}, go = e.submitter; if (go) go.disabled = true;
      try {if (ad) await rows('optcg_listings?id=eq.' + ad.id, {method: 'PATCH', body: b}); else await rows('optcg_listings', {method: 'POST', body: {...b, card, seller: ses.id}}); dlg.close(); toast(ad ? 'Annonce modifiée.' : `${name(card)} est en vente à ${euro(price)}.`); loadPrices(); if (view === 'compte') paintAccount()} catch (x) {say(x); if (go) go.disabled = false}
    };
  }
  function ask(l) {
    if (!on()) {next = () => ask(l); toast('Crée ton compte pour écrire au vendeur.'); location.hash = 'compte'; return}
    open(`<form id="af"><h2>Écrire à ${esc(l.pseudo)}</h2><div class="qc">${pic(l.card, '')}<div><b>${esc(name(l.card))}</b><br>${num(l.card)}<p class="eur">${euro(l.price)}</p></div></div><label class="lb" for="ab">Ton message</label><textarea id="ab" rows="4" maxlength="1000">Salut ! Ta carte ${esc(name(l.card))} (${num(l.card)}) à ${euro(l.price)} est toujours disponible ?</textarea>
      <p class="soft">Ne paie pas avant d’être sûr de toi, et retrouvez-vous dans un lieu public. <a href="#regles" data-shut>Conseils</a></p><div class="row"><button class="go">Envoyer</button><button type="button" data-shut>Annuler</button></div></form>`);
    $('af').onsubmit = async e => {e.preventDefault(); const go = e.submitter; if (go) go.disabled = true; try {const t = await rpc('optcg_send', {p_body: $('ab').value, p_listing: l.id}); dlg.close(); await inbox(); location.hash = 'msg-' + t} catch (x) {say(x); if (go) go.disabled = false}};
  }
  const report = o => {open(`<form id="rf"><h2>Signaler</h2><label class="lb" for="rb">Qu’est-ce qui ne va pas ?</label><textarea id="rb" rows="3" minlength="3" maxlength="500" required></textarea><div class="row"><button class="go">Envoyer</button><button type="button" data-shut>Annuler</button></div></form>`); $('rf').onsubmit = async e => {e.preventDefault(); try {await rpc('optcg_report', {p_reason: $('rb').value, ...o}); dlg.close(); toast('Signalement envoyé, merci.')} catch (x) {say(x)}}};

  /* ---------- compte ---------- */
  function cityBox(id, start) {
    let pick = null, t, n = 0; const i = $(id), l = $(id + 'l');
    i.oninput = () => {pick = null; clearTimeout(t); const q = i.value.trim(), m = ++n; if (q.length < 2) return l.innerHTML = ''; t = setTimeout(async () => {try {
      const r = await fetch(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(q)}&fields=nom,codeDepartement,centre&boost=population&limit=6`).then(r => r.json()); if (m !== n) return;
      l.innerHTML = r.map((c, k) => `<button type="button" data-i="${k}">${esc(c.nom)} (${esc(c.codeDepartement)})</button>`).join('') || '<p class="soft">Ville introuvable.</p>';
      l.onclick = e => {const b = e.target.closest('[data-i]'); if (!b) return; const c = r[b.dataset.i]; pick = {city: c.nom, dept: c.codeDepartement, lat: c.centre.coordinates[1], lng: c.centre.coordinates[0]}; i.value = `${c.nom} (${c.codeDepartement})`; l.innerHTML = ''}
    } catch {l.innerHTML = '<p class="soft">La liste des villes ne répond pas.</p>'}}, 250)};
    return () => pick;
  }
  const cityHtml = (id, v = '') => `<label class="lb" for="${id}">Ta ville</label><input id="${id}" autocomplete="off" placeholder="Lyon, Lille…" value="${esc(v)}"><div class="row cl" id="${id}l"></div>`;
  const PSEUDO = /^[\p{L}\p{N}_.-]{3,20}$/u;
  function paintLogin(signup) {
    const c = $('cpt'); c.innerHTML = `<h2>${signup ? 'Créer ton compte' : 'Se connecter'}</h2><p>Un compte sert à vendre, écrire aux vendeurs et retrouver ta collection sur tous tes appareils.</p><form class="box" id="lf">${signup ? '<label class="lb" for="lp1">Ton pseudo</label><input id="lp1" maxlength="20" autocomplete="nickname" required>' : ''}
      <label class="lb" for="le">Email</label><input id="le" type="email" autocomplete="email" required><label class="lb" for="lw">Mot de passe${signup ? ', 8 caractères ou plus' : ''}</label><input id="lw" type="password" minlength="${signup ? 8 : 1}" autocomplete="${signup ? 'new-password' : 'current-password'}" required>
      ${signup ? `<p class="soft">Garde-le bien : le site ne peut pas encore te le renvoyer par email.</p>${cityHtml('lc')}<p class="soft">Seuls ta ville et ton pseudo sont visibles, jamais ton email ni ton adresse.</p><label class="ck"><input type="checkbox" id="lo" required> J’ai 15 ans ou plus et j’accepte les <a href="#regles">règles</a>.</label>` : ''}
      <div class="row"><button class="go">${signup ? 'Créer mon compte' : 'Se connecter'}</button><button type="button" id="ls">${signup ? 'J’ai déjà un compte' : 'Créer un compte'}</button></div></form>`;
    const city = signup && cityBox('lc'); $('ls').onclick = () => paintLogin(!signup);
    $('lf').onsubmit = async e => {
      e.preventDefault(); const go = e.submitter || $('lf').querySelector('.go'), pseudo = signup && $('lp1').value.trim();
      if (signup && !PSEUDO.test(pseudo)) return toast('Pseudo : 3 à 20 lettres ou chiffres, sans espace.'); if (signup && !city()) {toast('Choisis ta ville dans la liste.'); return $('lc').focus()}
      go.disabled = true;
      try {
        if (signup) {const t = await rows('optcg_profiles?select=id&pseudo=ilike.' + encodeURIComponent(pseudo.replace(/_/g, '\\_'))); if (t.length) {go.disabled = false; return toast('Ce pseudo est déjà pris.')}}
        const r = await raw(signup ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password', {method: 'POST', body: {email: $('le').value.trim(), password: $('lw').value}, auth: false});
        if (!r.access_token) {c.innerHTML = '<h2>Vérifie tes emails</h2><p>Touche le lien que tu viens de recevoir, puis reviens te connecter.</p>'; return}
        keep(r); if (signup) await rows('optcg_profiles', {method: 'POST', body: {id: ses.id, pseudo, ...city()}}).catch(x => {if (x.code !== '23505') throw x; toast('Ce pseudo vient d’être pris, choisis-en un autre.')});
        await enter(); done();
      } catch (x) {say(x); go.disabled = false}
    };
  }
  function paintProfile() { // compte créé mais profil manquant
    $('cpt').innerHTML = `<h2>Termine ton profil</h2><form class="box" id="pf"><label class="lb" for="pp">Ton pseudo</label><input id="pp" maxlength="20" required>${cityHtml('pc')}<div class="row"><button class="go">Enregistrer</button><button type="button" id="po">Me déconnecter</button></div></form>`; const city = cityBox('pc'); $('po').onclick = leave;
    $('pf').onsubmit = async e => {e.preventDefault(); const pseudo = $('pp').value.trim(); if (!PSEUDO.test(pseudo)) return toast('Pseudo : 3 à 20 lettres ou chiffres, sans espace.'); if (!city()) return toast('Choisis ta ville dans la liste.'); try {await rows('optcg_profiles', {method: 'POST', body: {id: ses.id, pseudo, ...city()}}); await enter(); done()} catch (x) {x.code === '23505' ? toast('Ce pseudo est déjà pris.') : say(x)}};
  }
  const done = () => {const f = next; next = null; if (f) {location.hash = 'marche'; setTimeout(f, 60)} else paintAccount(); toast(`Bienvenue ${prof?.pseudo || ''} !`)};
  function leave() {raw('/auth/v1/logout', {method: 'POST'}).catch(() => {}); keep(null); prof = null; box = []; badge(); paintLogin(false)}
  async function paintAccount() {
    if (!ses) return paintLogin(false); const c = $('cpt'); if (!prof) {try {await enter()} catch (e) {if (!ses) return paintLogin(false); c.innerHTML = '<p>Ton compte ne répond pas. Vérifie ta connexion.</p>'; return} if (!prof) return paintProfile()}
    let l = []; try {l = await api('/rest/v1/optcg_listings?select=id,card,qty,price,state,lang,note,status,created_at&order=status.asc,created_at.desc&seller=eq.' + ses.id)} catch (e) {say(e)}
    if (view !== 'compte') return; const act = l.filter(a => a.status === 'active'), old = l.filter(a => a.status === 'sold');
    c.innerHTML = `<div class="row head"><h2>${esc(prof.pseudo)}</h2><button id="ao">Me déconnecter</button></div><p>${esc(prof.city)}${prof.dept ? ` (${esc(prof.dept)})` : ''}</p>
      <h3>Mes cartes en vente (${act.length})</h3>${act.map(a => `<div class="m ln">${pic(a.card, '')}<b>${esc(name(a.card))} <span class="soft">${num(a.card)}</span><br><span class="soft">${euro(a.price)}${a.qty > 1 ? ` × ${a.qty}` : ''}, ${STATE[a.state].toLowerCase()}</span></b><button data-edit="${a.id}">Modifier</button><button data-sold="${a.id}">${a.qty > 1 ? '1 vendue' : 'Vendue'}</button><button data-del="${a.id}">Retirer</button></div>`).join('') || '<p>Aucune annonce. Dans « Cartes », touche « Vendre » sous une carte.</p>'}
      ${old.length ? `<details><summary>Vendues (${old.length})</summary>${old.map(a => `<div class="m"><b>${esc(name(a.card))} <span class="soft">${num(a.card)}</span></b><span>${euro(a.price)}${a.qty > 1 ? ` × ${a.qty}` : ''}</span></div>`).join('')}</details>` : ''}
      <div class="box"><h3>Réglages</h3><label class="ck"><input type="checkbox" id="ash" ${prof.show_cards ? 'checked' : ''}> Montrer toute ma collection aux personnes connectées</label><form id="cf">${cityHtml('ac', `${prof.city}${prof.dept ? ` (${prof.dept})` : ''}`)}<button>Changer de ville</button></form><p><a href="#regles">Règles, conseils et données</a></p><button id="ad">Supprimer mon compte</button></div>`;
    $('ao').onclick = leave; const city = cityBox('ac');
    $('ash').onchange = async e => {const v = e.target.checked; try {await rows('optcg_profiles?id=eq.' + ses.id, {method: 'PATCH', body: {show_cards: v}}); prof.show_cards = v; toast(v ? 'Ta collection est visible.' : 'Ta collection est cachée.')} catch (x) {e.target.checked = !v; say(x)}};
    $('cf').onsubmit = async e => {e.preventDefault(); if (!city()) return toast('Choisis une ville dans la liste.'); try {await rows('optcg_profiles?id=eq.' + ses.id, {method: 'PATCH', body: city()}); Object.assign(prof, city()); toast('Ville changée.'); paintAccount()} catch (x) {say(x)}};
    let sure = false; $('ad').onclick = async e => {if (!sure) {sure = true; e.target.textContent = 'Confirmer : tout effacer (annonces, messages, compte)'; return} try {await rpc('optcg_delete_me'); keep(null); prof = null; box = []; store('optcg-acc-seen', null); badge(); paintLogin(false); toast('Compte supprimé. Tes cartes restent sur cet appareil.')} catch (x) {say(x)}};
    c.onclick = async e => {
      const b = e.target.closest('[data-edit],[data-sold],[data-del]'); if (!b) return; const {edit, sold, del} = b.dataset, a = l.find(q => q.id === (edit || sold || del)); if (!a) return; if (edit) return sell(a.card, a); b.disabled = true;
      try {
        if (del) {await rows('optcg_listings?id=eq.' + a.id, {method: 'DELETE'}); toast('Annonce retirée.')}
        else {await rows('optcg_listings?id=eq.' + a.id, {method: 'PATCH', body: a.qty > 1 ? {qty: a.qty - 1} : {status: 'sold'}}); x.change(o => {if (o[a.card]) o[a.card]--}); toast(`Vendue ! Carte retirée de ta collection.${a.qty > 1 ? ` Il en reste ${a.qty - 1} en vente.` : ''}`)}
        loadPrices(); paintAccount();
      } catch (z) {b.disabled = false; say(z)}
    };
  }

  /* ---------- messages ---------- */
  function paintInbox() {
    $('mbox').innerHTML = `<h2>Messages</h2>${!on() ? '<p>Connecte-toi pour voir tes messages.</p><a class="btn go" href="#compte">Se connecter</a>' : box.map(t => `<a class="m th${t.unread ? ' nw' : ''}" href="#msg-${t.id}">${pic(t.card, '')}<span class="gr"><b>${esc(t.pseudo)}</b>, ${t.selling ? 'intéressé par ta' : 'vend'} ${esc(name(t.card))}<br><span class="soft">${esc((t.last || '').slice(0, 90))}</span></span><span class="soft">${when(t.last_at)}</span></a>`).join('') || '<p>Aucun message. Contacte un vendeur depuis le marché.</p>'}`;
  }
  let shown = '';
  async function paintThread(first) {
    const id = arg, c = $('mbox'); if (!on()) return paintInbox();
    try {
      const l = await rpc('optcg_open', {p_thread: id}); if (view !== 'msg' || arg !== id) return; let t = box.find(q => q.id === id); if (!t) {await inbox(); t = box.find(q => q.id === id)} if (!t) throw Error('conversation_inconnue');
      if (first) {
        c.innerHTML = `<div class="row"><a class="btn" href="#messages">Tous les messages</a></div><div class="qc">${pic(t.card, '')}<div><b>${esc(name(t.card))}</b><br>${num(t.card)}${t.price ? `<p class="eur">${euro(t.price)}${t.status === 'sold' ? ' <span class="soft">vendue</span>' : ''}</p>` : '<p class="soft">Annonce retirée</p>'}<a href="#vendeur-${t.other}">${esc(t.pseudo)}</a></div></div><div id="ml2" class="ms" aria-live="polite"></div>
          <form id="mf"><label class="lb" for="mt">Ton message</label><textarea id="mt" rows="2" maxlength="1000" required></textarea><div class="row"><button class="go">Envoyer</button><button type="button" id="mb">Bloquer</button><button type="button" id="mr">Signaler</button></div></form>`; shown = '';
        $('mf').onsubmit = async e => {e.preventDefault(); const v = $('mt').value.trim(); if (!v) return; const go = e.submitter; if (go) go.disabled = true; try {await rpc('optcg_send', {p_body: v, p_thread: id}); $('mt').value = ''; await paintThread()} catch (x) {say(x)} if (go) go.disabled = false};
        let sure = false; $('mb').onclick = async e => {if (!sure) {sure = true; e.target.textContent = `Confirmer : bloquer ${t.pseudo}`; return} try {await rpc('optcg_block', {p_user: t.other}); toast(`${t.pseudo} ne peut plus t’écrire.`); location.hash = 'messages'} catch (x) {say(x)}}; $('mr').onclick = () => report({p_thread: id, p_target: t.other});
      }
      const s = JSON.stringify(l.map(m => m.id)); if (s !== shown) {shown = s; $('ml2').innerHTML = l.map(m => `<p class="${m.mine ? 'me' : 'yo'}">${esc(m.body).replace(/\n/g, '<br>')}<span>${when(m.created_at)}</span></p>`).join(''); $('ml2').lastElementChild?.scrollIntoView({block: 'nearest'})}
      if (t.unread) {t.unread = 0; badge()}
    } catch (e) {if (first) c.innerHTML = `<p>${ERR[e.message] || 'La conversation ne répond pas. Vérifie ta connexion.'}</p><a class="btn" href="#messages">Tous les messages</a>`}
  }

  /* ---------- page d'un vendeur, règles ---------- */
  async function paintSeller() {
    const id = arg, c = $('vnd'); if (!/^[0-9a-f-]{36}$/.test(id)) return c.innerHTML = '<p>Vendeur introuvable.</p>'; c.innerHTML = '<p>Je charge…</p>';
    try {
      const [[p], l] = await Promise.all([api('/rest/v1/optcg_profiles?select=id,pseudo,city,dept,show_cards,created_at&id=eq.' + id), rpc('optcg_market', {p_seller: id, p_limit: 100})]); if (view !== 'vendeur' || arg !== id) return; if (!p) return c.innerHTML = '<p>Ce compte n’existe plus.</p>';
      let o = {}; if (p.show_cards && on()) o = x.clean((await api('/rest/v1/optcg_collections?select=cards&user_id=eq.' + id))[0]?.cards); const k = Object.keys(o).sort();
      items = l; c.innerHTML = `<div class="row head"><h2>${esc(p.pseudo)}</h2>${on() && id !== ses.id ? '<button id="vr">Signaler</button>' : ''}</div><p>${esc(p.city)}${p.dept ? ` (${esc(p.dept)})` : ''}, inscrit en ${new Date(p.created_at).toLocaleDateString('fr-FR', {month: 'long', year: 'numeric'})}</p><h3>En vente (${l.length})</h3><div class="grid">${l.map(ad).join('') || '<p>Rien en vente pour l’instant.</p>'}</div>${k.length ? `<h3>Sa collection (${k.length} cartes différentes)</h3><div class="col">${k.slice(0, 300).map(q => `<figure>${pic(q, name(q))}<figcaption><b>×${o[q]}</b> ${esc(name(q))}<span class="soft">${num(q)}</span></figcaption></figure>`).join('')}</div>` : ''}`;
      if ($('vr')) $('vr').onclick = () => report({p_target: id});
    } catch {c.innerHTML = '<p>Cette page ne répond pas. Vérifie ta connexion.</p>'}
  }
  const paintRules = () => $('rgl').innerHTML = `<h2>Règles, conseils et données</h2><div class="box"><h3>Pour acheter et vendre sans souci</h3><p>Le site met seulement les gens en contact. Il n’encaisse rien, ne vérifie pas les cartes et ne règle pas les litiges.</p><p>Demande une photo de la vraie carte, recto et verso, avant de payer.</p><p>Retrouvez-vous dans un lieu public, en journée. Si tu as moins de 18 ans, viens avec un adulte.</p><p>Pour un envoi, utilise un paiement avec protection acheteur et un envoi suivi. Ne donne jamais un code reçu par SMS.</p></div>
    <div class="box"><h3>Ce qui est interdit</h3><p>Fausses cartes et proxys vendus comme vrais, annonces de cartes que tu n’as pas, insultes, spam. Un compte signalé peut être supprimé.</p></div>
    <div class="box"><h3>Tes données</h3><p>Le site garde ton email, ton pseudo, ta ville, ta collection, tes annonces et tes messages, pour faire marcher le marché. Ils sont stockés chez Supabase, à Paris. Rien n’est vendu et il n’y a pas de publicité.</p><p>Tout le monde voit ton pseudo, ta ville et tes annonces. Ta collection reste cachée tant que tu ne l’actives pas. Tes messages sont lus par toi et l’autre personne, et par l’administrateur en cas de signalement.</p><p>« Supprimer mon compte », dans ton compte, efface tout.${CONTACT ? ` Pour toute question : ${esc(CONTACT)}` : ''}</p></div>`;

  /* ---------- affichage ---------- */
  function show(v, a) {
    if (v === view && a === arg) return; const was = view; view = v; arg = a || '';
    if (v === 'marche') {if (arg) $('mq').value = arg; if (arg || was !== 'marche') find()} else if (v === 'compte') paintAccount(); else if (v === 'messages') {paintInbox(); inbox()} else if (v === 'msg') {$('mbox').innerHTML = '<p>Je charge…</p>'; paintThread(true)} else if (v === 'vendeur') paintSeller(); else if (v === 'regles') paintRules();
  }
  let w; const soon = () => {clearTimeout(w); w = setTimeout(() => find(), 350)};
  $('ms').innerHTML = '<option value="">Tous les états</option><option value="neuve">Comme neuve</option><option value="tres_bon">Très bon état minimum</option><option value="bon">Bon état minimum</option>'; $('ml').innerHTML = '<option value="">Toutes les langues</option>' + opt(LANG);
  $('mq').oninput = $('mp').oninput = soon; for (const i of ['ml', 'ms', 'mk', 'mo']) $(i).onchange = () => find(); $('mmore').onclick = () => find(true);
  document.addEventListener('click', e => {const b = e.target.closest('[data-sell],[data-ask]'); if (!b) return; if (b.dataset.sell) sell(b.dataset.sell); else {const l = items.find(q => q.id === b.dataset.ask); if (l) ask(l)}});
  badge(); loadPrices(); if (ses) enter().then(() => {if (view === 'marche') find(); if (['compte', 'messages', 'msg'].includes(view)) {const [v, a] = [view, arg]; view = ''; show(v, a)}}).catch(() => {});
  setInterval(() => {if (document.hidden || !on()) return; if (view === 'msg') paintThread()}, 8000); setInterval(() => {if (!document.hidden) inbox()}, 45000); document.addEventListener('visibilitychange', () => {if (!document.hidden) inbox()});
  return {show, push, on, offer: c => {const p = prices[c]; return p ? `<a href="#marche=${c}">${p[0]} en vente dès ${euro(p[1])}</a>` : ''}};
}
