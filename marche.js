// Marché : compte, annonces, messages. Le paiement et la remise se font entre les personnes, jamais ici.
import {SUPABASE_URL as URL_, SUPABASE_KEY as KEY, CONTACT} from './config.js?v=9';

const STATE = {neuve: 'Comme neuve', tres_bon: 'Très bon état', bon: 'Bon état', abimee: 'Abîmée'}, LANG = {fr: 'Français', en: 'Anglais', jp: 'Japonais'};
const ERR = {pas_visible: 'Cette collection a changé ou n’est plus visible.', offre_finie: 'Cette offre a déjà une réponse ou a été remplacée.', message_invalide: 'Vérifie le prix et ton message.', non_connecte: 'Connecte-toi d’abord.', trop_messages: 'Tu as envoyé beaucoup de messages. Réessaie un peu plus tard.', trop_annonces: 'Tu as déjà 500 annonces en cours.', annonce_finie: 'Cette annonce n’est plus en ligne.', ta_propre_annonce: 'C’est ta propre annonce.', bloque: 'Tu ne peux pas écrire à cette personne.', conversation_inconnue: 'Cette conversation n’existe plus.',
  invalid_credentials: 'Pseudo ou mot de passe incorrect.', user_already_exists: 'Ce pseudo est déjà pris.', email_exists: 'Ce pseudo est déjà pris.', weak_password: 'Ce mot de passe est trop simple.', email_address_invalid: 'Ce pseudo n’est pas accepté.', over_request_rate_limit: 'Trop d’essais. Attends une minute.', over_email_send_rate_limit: 'Trop d’inscriptions en ce moment. Réessaie plus tard.', signup_disabled: 'Les inscriptions sont fermées pour l’instant.'};
const euro = c => (c / 100).toLocaleString('fr-FR', {style: 'currency', currency: 'EUR'});
const cents = s => {const t = String(s).replace(/[\s€]/g, '').replace(',', '.'); return /^\d{1,5}(\.\d{1,2})?$/.test(t) ? Math.round(+t * 100) : 0};
const when = d => {const t = new Date(d), n = Date.now() - t; return n < 6e4 ? 'à l’instant' : n < 36e5 ? `il y a ${Math.round(n / 6e4)} min` : t.toDateString() === new Date().toDateString() ? t.toLocaleTimeString('fr-FR', {hour: '2-digit', minute: '2-digit'}) : t.toLocaleDateString('fr-FR', {day: 'numeric', month: 'short'})};
export const VIEWS = ['marche', 'compte', 'messages', 'msg', 'membres', 'vendeur', 'regles'];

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
  const push = () => {if (!ses) return store('optcg-acc-late', 'hors'); if (late !== 'hors') late = true; store('optcg-acc-late', late); clearTimeout(timer); timer = setTimeout(async () => {
    if (!on() || late === 'hors') return; const s = JSON.stringify(x.own()); try {await rows('optcg_collections?on_conflict=user_id', {method: 'POST', body: {user_id: ses.id, cards: x.own(), updated_at: new Date().toISOString()}, headers: {Prefer: 'resolution=merge-duplicates,return=minimal'}}); if (s === JSON.stringify(x.own())) {late = false; store('optcg-acc-late', false)}} catch {}
  }, 900)};
  async function pull() {
    const r = await api(`/rest/v1/optcg_collections?select=cards&user_id=eq.${ses.id}`), got = x.clean(r[0]?.cards), who = load('optcg-acc-seen', null), mine = x.own(), merge = () => {const o = {...got}; for (const c in mine) o[c] = Math.max(o[c] || 0, mine[c]); late = false; x.setOwn(o); if (JSON.stringify(o) !== JSON.stringify(got)) push(); else store('optcg-acc-late', false)}; late = load('optcg-acc-late', false);
    if (who && who !== ses.id) {late = false; store('optcg-acc-late', false); x.setOwn(got)} // l'appareil servait à quelqu'un d'autre
    // Premier passage, cartes ajoutées sans être connecté, ou rien d'enregistré dans le compte : on garde le plus grand nombre de chaque.
    else if (!who || late === 'hors' || !r[0]) merge();
    else if (late) push(); else x.setOwn(got);
    store('optcg-acc-seen', ses.id);
  }
  async function enter() {
    const r = await api(`/rest/v1/optcg_profiles?select=id,pseudo,city,dept,show_cards&id=eq.${ses.id}`); prof = r[0] || null; badge(); if (prof) {await pull().catch(() => {}); inbox()}
  }
  async function inbox() {if (!on()) return; try {box = await rpc('optcg_inbox'); badge(); if (view === 'messages') paintInbox()} catch {}}
  function badge() {const n = box.reduce((s, t) => s + t.unread, 0); $('acc').textContent = prof ? prof.pseudo : 'Se connecter'; $('inb').hidden = !on(); $('inb').innerHTML = `Messages${n ? ` <b>${n}</b>` : ''}`}

  /* ---------- annonces ---------- */
  const place = l => `${esc(l.city)}${l.dept ? ` (${esc(l.dept)})` : ''}${l.km != null && !l.mine ? `, à ${l.km < 2 ? 'moins de 2' : l.km} km` : ''}`;
  const count = o => Object.values(o).reduce((a, b) => a + b, 0), title = l => l.items ? l.title || `Lot de ${count(l.items)} cartes` : name(l.card);
  const imgs = (o, c) => o && Object.keys(o).length > 1 ? `<div class="mos">${Object.keys(o).slice(0, 4).map(k => pic(k, name(k))).join('')}</div>` : pic(c, name(c));
  const listOf = o => `<ul class="its">${Object.entries(o).map(([k, n]) => `<li><b>${n}×</b> ${esc(name(k))} <span class="soft">${num(k)}</span></li>`).join('')}</ul>`;
  const ad = l => `<article class="c ad"><div class="im">${imgs(l.items, l.card)}</div><div class="tx"><p class="eur">${euro(l.price)}${l.items ? ` <span class="soft">le lot de ${count(l.items)}</span>` : l.qty > 1 ? ` <span class="soft">l’unité, ${l.qty} dispo</span>` : ''}</p><div class="h"><div><b>${esc(title(l))}</b>${l.items ? '' : `<span>${num(l.card)}</span>`}</div></div>${l.items ? `<details><summary>Voir les cartes</summary>${listOf(l.items)}</details>` : ''}
    <p class="soft">${STATE[l.state]}${l.items ? ' minimum' : ''}, ${LANG[l.lang].toLowerCase()}</p>${l.note ? `<p>${esc(l.note)}</p>` : ''}<p class="soft"><a href="#vendeur-${l.seller}">${esc(l.pseudo)}</a><br>${place(l)}</p>${l.mine ? '<a class="btn" href="#compte">Gérer mon annonce</a>' : `<button class="go" data-ask="${l.id}">Contacter</button><button data-bid="${l.id}">Proposer un prix</button>`}</div></article>`;
  const filters = () => ({p_lang: $('ml').value || null, p_state: $('ms').value || null, p_max: cents($('mp').value) || null, p_km: on() ? +$('mk').value || null : null, p_sort: $('mo').value});
  async function find(more) {
    if (!more) {off = 0; end = false; items = []} const id = ++seq, q = $('mq').value.trim(), codes = q ? x.codes(q) : null;
    $('mk').disabled = !on(); $('mo').querySelector('[value=distance]').disabled = !on(); $('mkh').hidden = on();
    if (q && !codes.length) {$('mres').innerHTML = ''; $('mmore').hidden = true; $('mmsg').textContent = 'Aucune carte ne correspond. Essaie avec son numéro, comme OP01-016.'; return}
    if (!more) $('mmsg').textContent = 'Je cherche…';
    try {
      const r = await rpc('optcg_market', {...filters(), p_codes: codes, p_limit: 40, p_offset: off}); if (id !== seq) return;
      items = [...items, ...r]; off += r.length; end = r.length < 40; $('mres').innerHTML = items.map(ad).join(''); $('mmore').hidden = end;
      $('mmsg').innerHTML = items.length ? `${items.length}${end ? '' : '+'} annonce${items.length > 1 ? 's' : ''}` : q ? 'Personne ne vend cette carte pour l’instant.' : 'Aucune annonce pour l’instant. Mets la première carte en vente depuis « Collection ».';
    } catch (e) {if (id === seq) $('mmsg').textContent = 'Les annonces ne répondent pas. Vérifie ta connexion.'}
  }
  const loadPrices = () => rpc('optcg_prices').then(p => {prices = p || {}; x.draw()}).catch(() => {});
  const opt = (o, v) => Object.entries(o).map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('');

  const dlg = $('dlg'), open = h => {dlg.innerHTML = h; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0};
  // Mettre en vente une carte ou un lot (items), ou modifier une annonce.
  function sell(card, ad, items = ad?.items) {
    if (!on()) {next = () => sell(card, ad, items); toast('Crée ton compte pour vendre.'); location.hash = 'compte'; return}
    const p = !items && prices[base(card)];
    open(`<form id="sf"><h2>${ad ? 'Modifier l’annonce' : items ? 'Vendre ce lot' : 'Mettre en vente'}</h2>${items ? listOf(items) + `<label class="lb" for="st1">Nom du lot</label><input id="st1" maxlength="60" autocomplete="off" placeholder="Lot Mugiwara, deck rouge…" value="${esc(ad?.title || '')}">` : `<div class="qc">${pic(card, '')}<div><b>${esc(name(card))}</b><br>${num(card)}${p ? `<p class="soft">En vente à partir de ${euro(p[1])}, toutes versions.</p>` : ''}</div></div>`}
      <label class="lb" for="sp">${items ? 'Prix du lot entier' : 'Prix d’une carte'}, en euros</label><input id="sp" inputmode="decimal" required autocomplete="off" placeholder="2,50" value="${ad ? (ad.price / 100).toFixed(2).replace('.', ',') : ''}">
      <div class="two">${items ? '' : `<div><label class="lb" for="sq">Combien</label><input id="sq" type="number" inputmode="numeric" min="1" max="99" value="${ad?.qty || 1}"></div>`}<div><label class="lb" for="se">État${items ? ' de la moins belle' : ''}</label><select id="se">${opt(STATE, ad?.state || 'neuve')}</select></div><div><label class="lb" for="sl">Langue</label><select id="sl">${opt(LANG, ad?.lang || 'fr')}</select></div></div>
      <label class="lb" for="sn">Précision (facultatif)</label><textarea id="sn" rows="2" maxlength="300" placeholder="Petit point blanc au dos, envoi possible…">${esc(ad?.note || '')}</textarea>
      <div class="row"><button class="go">${ad ? 'Enregistrer' : 'Mettre en vente'}</button><button type="button" data-shut>Annuler</button></div></form>`);
    $('sf').onsubmit = async e => {
      e.preventDefault(); const price = cents($('sp').value), qty = items ? 1 : +$('sq').value; if (price < 5) {toast('Écris un prix, comme 2,50.'); return $('sp').focus()} if (!(qty >= 1 && qty <= 99)) return toast('Indique combien tu en vends.');
      const b = {qty, price, state: $('se').value, lang: $('sl').value, note: $('sn').value.trim(), ...(items ? {title: $('st1').value.trim() || null} : {})}, go = e.submitter; if (go) go.disabled = true;
      try {if (ad) await rows('optcg_listings?id=eq.' + ad.id, {method: 'PATCH', body: b}); else await rows('optcg_listings', {method: 'POST', body: {...b, card, seller: ses.id, ...(items ? {items} : {})}}); dlg.close(); stopPick(); toast(ad ? 'Annonce modifiée.' : `${items ? 'Ton lot' : name(card)} est en vente à ${euro(price)}.`); loadPrices(); if (view === 'compte') paintAccount()} catch (x) {say(x); if (go) go.disabled = false}
    };
  }
  // Proposer un prix : sur une annonce, sur des cartes d'une collection, ou en contre-offre dans une conversation.
  function bid({listing, user, pseudo, items, thread, card, price}) {
    const again = () => bid({listing, user, pseudo, items, thread, card, price}); if (!on()) {next = again; toast('Crée ton compte pour proposer un prix.'); location.hash = 'compte'; return}
    open(`<form id="bf"><h2>Proposer un prix à ${esc(pseudo)}</h2>${items ? listOf(items) : `<div class="qc">${pic(card, '')}<div><b>${esc(name(card))}</b><br>${num(card)}</div></div>`}${price ? `<p>Prix demandé : <b>${euro(price)}</b></p>` : !thread ? `<p class="soft">Ces cartes ne sont pas forcément à vendre : ${esc(pseudo)} peut refuser.</p>` : ''}
      <label class="lb" for="bp">Ton prix pour ${items && count(items) > 1 ? 'le tout' : 'la carte'}, en euros</label><input id="bp" inputmode="decimal" required autocomplete="off"><label class="lb" for="bb">Message (facultatif)</label><textarea id="bb" rows="2" maxlength="900"></textarea><p class="soft">Une offre acceptée n’est pas un paiement : vous vous arrangez ensuite par message.</p>
      <div class="row"><button class="go">Envoyer l’offre</button><button type="button" data-shut>Annuler</button></div></form>`);
    $('bf').onsubmit = async e => {e.preventDefault(); const p = cents($('bp').value); if (p < 5) return toast('Écris un prix, comme 2,50.'); const go = e.submitter; if (go) go.disabled = true;
      try {const t = await rpc('optcg_offer', {p_price: p, p_body: $('bb').value, ...(thread ? {p_thread: thread} : listing ? {p_listing: listing} : {p_user: user, p_items: items})}); dlg.close(); stopPick(); toast('Offre envoyée.'); await inbox(); if (view === 'msg' && arg === t) paintThread(); else location.hash = 'msg-' + t} catch (x) {say(x); if (go) go.disabled = false}};
  }
  /* Choisir plusieurs cartes, dans sa collection (lot) ou celle d'un membre (offre). */
  let sel = null;
  const bar = $('bar'), paintBar = () => {bar.hidden = !sel; if (!sel) return; const n = count(sel.items); bar.innerHTML = `<b>${n ? `${n} carte${n > 1 ? 's' : ''} choisie${n > 1 ? 's' : ''}` : 'Touche une carte pour l’ajouter, encore pour en mettre plusieurs'}</b><button class="go" id="bok" ${n ? '' : 'disabled'}>${sel.user ? 'Proposer un prix' : 'Continuer'}</button><button id="bno">Annuler</button>`; $('bno').onclick = stopPick; $('bok').onclick = () => {if (sel.user) return bid({...sel}); const k = Object.keys(sel.items); if (n < 2) return toast('Un lot contient au moins 2 cartes.'); sell(k[0], null, {...sel.items})}};
  function startPick(o) {sel = {...o, items: {}}; paintBar()}
  function stopPick() {if (!sel) return; sel = null; paintBar(); for (const b of document.querySelectorAll('.cell.on')) b.outerHTML = x.cell(b.dataset.cell, +b.dataset.n)}
  function pick(b) {if (!sel) return false; const k = b.dataset.cell, n = +b.dataset.n, q = ((sel.items[k] || 0) + 1) % (Math.min(n, 99) + 1); if (q) {if (!sel.items[k] && Object.keys(sel.items).length >= 100) {toast('100 cartes différentes au maximum.'); return true} sel.items[k] = q} else delete sel.items[k]; b.outerHTML = x.cell(k, n, q); paintBar(); return true}
  $('lot').onclick = () => on() ? startPick({}) : (toast('Crée ton compte pour vendre.'), location.hash = 'compte');
  function ask(l) {
    if (!on()) {next = () => ask(l); toast('Crée ton compte pour écrire au vendeur.'); location.hash = 'compte'; return}
    open(`<form id="af"><h2>Écrire à ${esc(l.pseudo)}</h2><div class="qc">${pic(l.card, '')}<div><b>${esc(title(l))}</b><br>${l.items ? '' : num(l.card)}<p class="eur">${euro(l.price)}</p></div></div><label class="lb" for="ab">Ton message</label><textarea id="ab" rows="4" maxlength="1000">Salut ! ${l.items ? `Ton lot « ${esc(title(l))} »` : `Ta carte ${esc(name(l.card))} (${num(l.card)})`} à ${euro(l.price)} est toujours disponible ?</textarea>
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
  // Pas d'email : Supabase en exige un, on lui donne donc une adresse interne tirée du pseudo, qui ne reçoit rien.
  const PSEUDO = /^[a-z0-9][a-z0-9_-]{2,19}$/i, RULE = 'Pseudo : 3 à 20 lettres sans accent ou chiffres, sans espace.', login = p => p.toLowerCase() + '@membre.optcg-potes.pages.dev';
  function paintLogin(signup) {
    const c = $('cpt'); c.innerHTML = `<h2>${signup ? 'Créer ton compte' : 'Se connecter'}</h2><p>Un compte sert à vendre, écrire aux vendeurs et retrouver ta collection sur tous tes appareils.</p><form class="box" id="lf"><label class="lb" for="lp1">Ton pseudo</label><input id="lp1" maxlength="20" autocomplete="username" autocapitalize="none" spellcheck="false" required><label class="lb" for="lw">Mot de passe${signup ? ', 8 caractères ou plus' : ''}</label><input id="lw" type="password" minlength="${signup ? 8 : 1}" autocomplete="${signup ? 'new-password' : 'current-password'}" required>
      ${signup ? `<p class="soft">Garde-le bien : on ne te demande pas d’email, donc personne ne peut te le renvoyer.</p>${cityHtml('lc')}<p class="soft">Seuls ta ville et ton pseudo sont visibles, jamais ton adresse.</p><fieldset><legend class="lb">Les membres peuvent-ils voir ta collection ?</legend><label class="ck"><input type="radio" name="sh" value="1" required> Oui, et me proposer un prix pour mes cartes</label><label class="ck"><input type="radio" name="sh" value="" required> Non, seulement mes annonces</label></fieldset><label class="ck"><input type="checkbox" id="lo" required> J’ai 15 ans ou plus et j’accepte les <a href="#regles">règles</a>.</label>` : ''}
      <div class="row"><button class="go">${signup ? 'Créer mon compte' : 'Se connecter'}</button><button type="button" id="ls">${signup ? 'J’ai déjà un compte' : 'Créer un compte'}</button></div></form>`;
    const city = signup && cityBox('lc'); $('ls').onclick = () => paintLogin(!signup);
    $('lf').onsubmit = async e => {
      e.preventDefault(); const go = e.submitter || $('lf').querySelector('.go'), pseudo = $('lp1').value.trim();
      if (!PSEUDO.test(pseudo)) return toast(signup ? RULE : ERR.invalid_credentials); if (signup && !city()) {toast('Choisis ta ville dans la liste.'); return $('lc').focus()}
      go.disabled = true;
      try {
        if (signup) {const t = await rows('optcg_profiles?select=id&pseudo=ilike.' + encodeURIComponent(pseudo.replace(/_/g, '\\_'))); if (t.length) {go.disabled = false; return toast('Ce pseudo est déjà pris.')}}
        const r = await raw(signup ? '/auth/v1/signup' : '/auth/v1/token?grant_type=password', {method: 'POST', body: {email: login(pseudo), password: $('lw').value}, auth: false});
        if (!r.access_token) throw Error('signup_disabled');
        keep(r); if (signup) await rows('optcg_profiles', {method: 'POST', body: {id: ses.id, pseudo, show_cards: !!$('lf').elements.sh.value, ...city()}}).catch(x => {if (x.code !== '23505') throw x; toast('Ce pseudo vient d’être pris, choisis-en un autre.')});
        await enter(); done();
      } catch (x) {say(x); go.disabled = false}
    };
  }
  function paintProfile() { // compte créé mais profil manquant
    $('cpt').innerHTML = `<h2>Termine ton profil</h2><form class="box" id="pf"><label class="lb" for="pp">Ton pseudo</label><input id="pp" maxlength="20" required>${cityHtml('pc')}<div class="row"><button class="go">Enregistrer</button><button type="button" id="po">Me déconnecter</button></div></form>`; const city = cityBox('pc'); $('po').onclick = leave;
    $('pf').onsubmit = async e => {e.preventDefault(); const pseudo = $('pp').value.trim(); if (!PSEUDO.test(pseudo)) return toast(RULE); if (!city()) return toast('Choisis ta ville dans la liste.'); try {await rows('optcg_profiles', {method: 'POST', body: {id: ses.id, pseudo, ...city()}}); await enter(); done()} catch (x) {x.code === '23505' ? toast('Ce pseudo est déjà pris.') : say(x)}};
  }
  const done = () => {const f = next; next = null; if (f) {location.hash = 'marche'; setTimeout(f, 60)} else paintAccount(); toast(`Bienvenue ${prof?.pseudo || ''} !`)};
  function leave() {raw('/auth/v1/logout', {method: 'POST'}).catch(() => {}); keep(null); prof = null; box = []; badge(); paintLogin(false)}
  async function paintAccount() {
    if (!ses) return paintLogin(false); const c = $('cpt'); if (!prof) {try {await enter()} catch (e) {if (!ses) return paintLogin(false); c.innerHTML = '<p>Ton compte ne répond pas. Vérifie ta connexion.</p>'; return} if (!prof) return paintProfile()}
    let l = []; try {l = await api('/rest/v1/optcg_listings?select=id,card,items,title,qty,price,state,lang,note,status,created_at&order=status.asc,created_at.desc&seller=eq.' + ses.id)} catch (e) {say(e)}
    if (view !== 'compte') return; const act = l.filter(a => a.status === 'active'), old = l.filter(a => a.status === 'sold');
    c.innerHTML = `<div class="row head"><h2>${esc(prof.pseudo)}</h2><button id="ao">Me déconnecter</button></div><p>${esc(prof.city)}${prof.dept ? ` (${esc(prof.dept)})` : ''}</p>
      <h3>Mes cartes en vente (${act.length})</h3>${act.map(a => `<div class="m ln">${pic(a.card, '')}<b>${esc(title(a))} <span class="soft">${a.items ? `${count(a.items)} cartes` : num(a.card)}</span><br><span class="soft">${euro(a.price)}${a.qty > 1 ? ` × ${a.qty}` : ''}, ${STATE[a.state].toLowerCase()}</span></b><button data-edit="${a.id}">Modifier</button><button data-sold="${a.id}">${a.qty > 1 ? '1 vendue' : 'Vendue'}</button><button data-del="${a.id}">Retirer</button></div>`).join('') || '<p>Aucune annonce. Dans « Collection », touche une carte puis « Vendre », ou crée un lot.</p>'}
      ${old.length ? `<details><summary>Vendues (${old.length})</summary>${old.map(a => `<div class="m"><b>${esc(title(a))} <span class="soft">${a.items ? '' : num(a.card)}</span></b><span>${euro(a.price)}${a.qty > 1 ? ` × ${a.qty}` : ''}</span></div>`).join('')}</details>` : ''}
      <div class="box"><h3>Réglages</h3><label class="ck"><input type="checkbox" id="ash" ${prof.show_cards ? 'checked' : ''}> Montrer ma collection aux membres et recevoir des offres</label><form id="cf">${cityHtml('ac', `${prof.city}${prof.dept ? ` (${prof.dept})` : ''}`)}<button>Changer de ville</button></form><p><a href="#regles">Règles, conseils et données</a></p><button id="ad">Supprimer mon compte</button></div>`;
    $('ao').onclick = leave; const city = cityBox('ac');
    $('ash').onchange = async e => {const v = e.target.checked; try {await rows('optcg_profiles?id=eq.' + ses.id, {method: 'PATCH', body: {show_cards: v}}); prof.show_cards = v; toast(v ? 'Ta collection est visible.' : 'Ta collection est cachée.')} catch (x) {e.target.checked = !v; say(x)}};
    $('cf').onsubmit = async e => {e.preventDefault(); if (!city()) return toast('Choisis une ville dans la liste.'); try {await rows('optcg_profiles?id=eq.' + ses.id, {method: 'PATCH', body: city()}); Object.assign(prof, city()); toast('Ville changée.'); paintAccount()} catch (x) {say(x)}};
    let sure = false; $('ad').onclick = async e => {if (!sure) {sure = true; e.target.textContent = 'Confirmer : tout effacer (annonces, messages, compte)'; return} try {await rpc('optcg_delete_me'); keep(null); prof = null; box = []; store('optcg-acc-seen', null); badge(); paintLogin(false); toast('Compte supprimé. Tes cartes restent sur cet appareil.')} catch (x) {say(x)}};
    c.onclick = async e => {
      const b = e.target.closest('[data-edit],[data-sold],[data-del]'); if (!b) return; const {edit, sold, del} = b.dataset, a = l.find(q => q.id === (edit || sold || del)); if (!a) return; if (edit) return sell(a.card, a); b.disabled = true;
      try {
        if (del) {await rows('optcg_listings?id=eq.' + a.id, {method: 'DELETE'}); toast('Annonce retirée.')}
        else {await rows('optcg_listings?id=eq.' + a.id, {method: 'PATCH', body: a.qty > 1 ? {qty: a.qty - 1} : {status: 'sold'}}); x.change(o => {for (const [k, n] of Object.entries(a.items || {[a.card]: 1})) if (o[k]) o[k] = Math.max(0, o[k] - n)}); toast(`Vendu ! ${a.items ? 'Cartes retirées' : 'Carte retirée'} de ta collection.${a.qty > 1 ? ` Il en reste ${a.qty - 1} en vente.` : ''}`)}
        loadPrices(); paintAccount();
      } catch (z) {b.disabled = false; say(z)}
    };
  }

  /* ---------- messages ---------- */
  function paintInbox() {
    $('mbox').innerHTML = `<h2>Messages</h2>${!on() ? '<p>Connecte-toi pour voir tes messages.</p><a class="btn go" href="#compte">Se connecter</a>' : box.map(t => `<a class="m th${t.unread ? ' nw' : ''}" href="#msg-${t.id}">${pic(t.card, '')}<span class="gr"><b>${esc(t.pseudo)}</b>, ${esc(title(t))}<br><span class="soft">${t.offer ? `Offre de ${euro(t.offer)}` : esc((t.last || '').slice(0, 90))}</span></span><span class="soft">${when(t.last_at)}</span></a>`).join('') || '<p>Aucun message. Contacte un vendeur depuis le marché.</p>'}`;
  }
  let shown = '';
  async function paintThread(first) {
    const id = arg, c = $('mbox'); if (!on()) return paintInbox();
    try {
      const l = await rpc('optcg_open', {p_thread: id}); if (view !== 'msg' || arg !== id) return; let t = box.find(q => q.id === id); if (!t) {await inbox(); t = box.find(q => q.id === id)} if (!t) throw Error('conversation_inconnue');
      if (first) {
        c.innerHTML = `<div class="row"><a class="btn" href="#messages">Tous les messages</a></div><div class="qc">${pic(t.card, '')}<div><b>${esc(title(t))}</b>${t.items ? '' : `<br>${num(t.card)}`}${t.price ? `<p class="eur">${euro(t.price)}${t.status === 'sold' ? ' <span class="soft">vendu</span>' : ''}</p>` : `<p class="soft">${t.listing_id ? 'Annonce retirée' : 'Pas d’annonce, offre directe'}</p>`}<a href="#vendeur-${t.other}">${esc(t.pseudo)}</a></div></div>${t.items ? `<details><summary>Voir les cartes (${count(t.items)})</summary>${listOf(t.items)}</details>` : ''}<div id="ml2" class="ms" aria-live="polite"></div>
          <form id="mf"><label class="lb" for="mt">Ton message</label><textarea id="mt" rows="2" maxlength="1000" required></textarea><div class="row"><button class="go">Envoyer</button><button type="button" id="mo2">Proposer un prix</button><button type="button" id="mb">Bloquer</button><button type="button" id="mr">Signaler</button></div></form>`; shown = '';
        $('mf').onsubmit = async e => {e.preventDefault(); const v = $('mt').value.trim(); if (!v) return; const go = e.submitter; if (go) go.disabled = true; try {await rpc('optcg_send', {p_body: v, p_thread: id}); $('mt').value = ''; await paintThread()} catch (x) {say(x)} if (go) go.disabled = false};
        $('mo2').onclick = () => bid({thread: id, pseudo: t.pseudo, items: t.items, card: t.card}); let sure = false; $('mb').onclick = async e => {if (!sure) {sure = true; e.target.textContent = `Confirmer : bloquer ${t.pseudo}`; return} try {await rpc('optcg_block', {p_user: t.other}); toast(`${t.pseudo} ne peut plus t’écrire.`); location.hash = 'messages'} catch (x) {say(x)}}; $('mr').onclick = () => report({p_thread: id, p_target: t.other});
      }
      const got = load('optcg-moved', []), WORD = {attente: m => m.mine ? 'En attente de réponse' : '', oui: () => 'Acceptée', non: () => 'Refusée', remplacee: () => 'Remplacée par une autre offre'};
      const offer = m => `<b class="of2">Offre : ${euro(m.offer)}</b>${m.body !== 'Offre de prix' ? esc(m.body).replace(/\n/g, '<br>') : ''}<span>${WORD[m.answer](m)}</span>${m.answer === 'attente' && !m.mine ? `<div class="row"><button class="go" data-yes2="${m.id}">Accepter</button><button data-no2="${m.id}">Refuser</button></div>` : ''}${m.answer === 'oui' && !got.includes(m.id) && !(t.selling && t.listing_id) ? `<button data-mv="${m.id}">${t.selling ? 'Vendu : retirer de ma collection' : 'Reçu : ajouter à ma collection'}</button>` : ''}`;
      const s = JSON.stringify([l.map(m => [m.id, m.answer]), got.length]); if (s !== shown) {shown = s; $('ml2').innerHTML = l.map(m => `<div class="${m.mine ? 'me' : 'yo'}">${m.offer ? offer(m) : esc(m.body).replace(/\n/g, '<br>')}<span>${when(m.created_at)}</span></div>`).join(''); $('ml2').lastElementChild?.scrollIntoView({block: 'nearest'})}
      $('ml2').onclick = async e => {
        const b = e.target.closest('button'); if (!b) return; const {yes2, no2, mv} = b.dataset; b.disabled = true;
        if (mv) {store('optcg-moved', [...got, +mv].slice(-300)); x.change(o => {for (const [k, n] of Object.entries(t.items || {[t.card]: 1})) o[k] = Math.max(0, (o[k] || 0) + (t.selling ? -n : n))}); toast(t.selling ? 'Cartes retirées de ta collection.' : 'Cartes ajoutées à ta collection.'); return paintThread()}
        try {await rpc('optcg_answer', {p_message: +(yes2 || no2), p_yes: !!yes2}); await paintThread()} catch (z) {say(z); paintThread()}
      };
      if (t.unread) {t.unread = 0; badge()}
    } catch (e) {if (first) c.innerHTML = `<p>${ERR[e.message] || 'La conversation ne répond pas. Vérifie ta connexion.'}</p><a class="btn" href="#messages">Tous les messages</a>`}
  }

  /* ---------- page d'un vendeur, règles ---------- */
  async function paintSeller() {
    const id = arg, c = $('vnd'); if (!/^[0-9a-f-]{36}$/.test(id)) return c.innerHTML = '<p>Vendeur introuvable.</p>'; c.innerHTML = '<p>Je charge…</p>';
    try {
      const [[p], l] = await Promise.all([api('/rest/v1/optcg_profiles?select=id,pseudo,city,dept,show_cards,created_at&id=eq.' + id), rpc('optcg_market', {p_seller: id, p_limit: 100})]); if (view !== 'vendeur' || arg !== id) return; if (!p) return c.innerHTML = '<p>Ce compte n’existe plus.</p>';
      let o = {}; if (p.show_cards && on()) o = x.clean((await api('/rest/v1/optcg_collections?select=cards&user_id=eq.' + id))[0]?.cards); const k = Object.keys(o);
      items = l; const mine = id === ses?.id;
      c.innerHTML = `<div class="row"><a class="btn" href="#membres">Tous les membres</a></div><div class="row head"><h2>${esc(p.pseudo)}</h2>${on() && !mine ? '<button id="vr">Signaler</button>' : ''}</div><p>${esc(p.city)}${p.dept ? ` (${esc(p.dept)})` : ''}, inscrit en ${new Date(p.created_at).toLocaleDateString('fr-FR', {month: 'long', year: 'numeric'})}</p><h3>En vente (${l.length})</h3><div class="grid">${l.map(ad).join('') || '<p>Rien en vente pour l’instant.</p>'}</div>
        <h3>Sa collection${k.length ? ` (${count(o)} cartes)` : ''}</h3>${!on() ? '<p>Connecte-toi pour voir les collections.</p><a class="btn go" href="#compte">Se connecter</a>' : !p.show_cards ? `<p>${esc(p.pseudo)} ne montre pas sa collection.</p>` : !k.length ? '<p>Sa collection est vide pour l’instant.</p>' : `<label class="lb" for="vq">Chercher dans sa collection</label><input id="vq" type="search" autocomplete="off">${mine ? '' : '<div class="row"><button class="go" id="vo">Proposer un prix pour plusieurs cartes</button></div>'}<div class="cel" id="vc"></div><button id="vm" hidden>Voir plus de cartes</button>`}`;
      if ($('vr')) $('vr').onclick = () => report({p_target: id});
      if ($('vc')) {
        let n = 120; const paint = () => {const m = x.sorted(o, $('vq').value, 'num'); $('vc').innerHTML = m.slice(0, n).map(q => x.cell(q, o[q], sel?.items[q])).join('') || '<p>Aucune carte ne correspond.</p>'; $('vm').hidden = m.length <= n}; paint(); $('vq').oninput = () => {n = 120; paint()}; $('vm').onclick = () => {n += 120; paint()};
        if ($('vo')) $('vo').onclick = () => startPick({user: id, pseudo: p.pseudo}); $('vc').onclick = e => {const b = e.target.closest('[data-cell]'); if (b && !pick(b) && !mine) bid({user: id, pseudo: p.pseudo, items: {[b.dataset.cell]: 1}})};
      }
    } catch {c.innerHTML = '<p>Cette page ne répond pas. Vérifie ta connexion.</p>'}
  }
  /* ---------- liste des membres ---------- */
  let mem = [];
  function paintMembers() {
    const c = $('mbs'); if (!on()) return c.innerHTML = `<p>Connecte-toi pour voir les membres, leurs collections et ce qu’ils vendent.</p><a class="btn go" href="#compte">Se connecter</a>`;
    c.innerHTML = `<div class="two"><div><label class="lb" for="mbq">Pseudo ou ville</label><input id="mbq" type="search" autocomplete="off"></div><div><label class="lb" for="mbo">Trier par</label><select id="mbo"><option value="distance">Plus proches</option><option value="ventes">Plus d’annonces</option><option value="recent">Derniers inscrits</option></select></div></div><div id="mbl"></div><button id="mbm" hidden>Voir plus de membres</button>`;
    let t, n = 0; const go = async more => {const id = ++n; if (!more) mem = []; try {const r = await rpc('optcg_members', {p_q: $('mbq').value.trim(), p_sort: $('mbo').value, p_offset: mem.length}); if (id !== n || !$('mbl')) return; mem = [...mem, ...r]; $('mbm').hidden = r.length < 40;
      $('mbl').innerHTML = mem.map(m => `<a class="m th" href="#vendeur-${m.id}"><span class="gr"><b>${esc(m.pseudo)}</b><br><span class="soft">${esc(m.city)}${m.dept ? ` (${esc(m.dept)})` : ''}, à ${m.km < 2 ? 'moins de 2' : m.km} km</span></span><span class="soft rt">${m.sale ? `<b>${m.sale} en vente</b><br>` : ''}${m.show_cards ? `${m.cards || 0} carte${m.cards > 1 ? 's' : ''}` : 'Collection cachée'}</span></a>`).join('') || `<p>${$('mbq').value.trim() ? 'Personne ne correspond.' : 'Tu es le premier ! Envoie le lien du site à tes potes.'}</p>`} catch (e) {say(e)}};
    $('mbq').oninput = () => {clearTimeout(t); t = setTimeout(() => go(), 300)}; $('mbo').onchange = () => go(); $('mbm').onclick = () => go(true); go();
  }
  const paintRules = () => $('rgl').innerHTML = `<h2>Règles, conseils et données</h2><div class="box"><h3>Pour acheter et vendre sans souci</h3><p>Le site met seulement les gens en contact. Il n’encaisse rien, ne vérifie pas les cartes et ne règle pas les litiges.</p><p>Demande une photo de la vraie carte, recto et verso, avant de payer.</p><p>Retrouvez-vous dans un lieu public, en journée. Si tu as moins de 18 ans, viens avec un adulte.</p><p>Pour un envoi, utilise un paiement avec protection acheteur et un envoi suivi. Ne donne jamais un code reçu par SMS.</p></div>
    <div class="box"><h3>Ce qui est interdit</h3><p>Fausses cartes et proxys vendus comme vrais, annonces de cartes que tu n’as pas, insultes, spam. Un compte signalé peut être supprimé.</p></div>
    <div class="box"><h3>Tes données</h3><p>Le site garde ton pseudo, ta ville, ta collection, tes annonces et tes messages, pour faire marcher le marché. Ils sont stockés chez Supabase, à Paris. Rien n’est vendu et il n’y a pas de publicité.</p><p>Tout le monde voit ton pseudo, ta ville et tes annonces. Les membres connectés voient ta collection seulement si tu l’as accepté, dans ton compte. Tes messages sont lus par toi et l’autre personne, et par l’administrateur en cas de signalement.</p><p>« Supprimer mon compte », dans ton compte, efface tout.${CONTACT ? ` Pour toute question : ${esc(CONTACT)}` : ''}</p></div>`;

  /* ---------- affichage ---------- */
  function show(v, a) {
    if (v === view && a === arg) return; const was = view; view = v; arg = a || ''; stopPick();
    if (v === 'marche') {if (arg) $('mq').value = arg; if (arg || was !== 'marche') find()} else if (v === 'compte') paintAccount(); else if (v === 'messages') {paintInbox(); inbox()} else if (v === 'msg') {$('mbox').innerHTML = '<p>Je charge…</p>'; paintThread(true)} else if (v === 'vendeur') paintSeller(); else if (v === 'membres') paintMembers(); else if (v === 'regles') paintRules();
  }
  let w; const soon = () => {clearTimeout(w); w = setTimeout(() => find(), 350)};
  $('ms').innerHTML = '<option value="">Tous les états</option><option value="neuve">Comme neuve</option><option value="tres_bon">Très bon état minimum</option><option value="bon">Bon état minimum</option>'; $('ml').innerHTML = '<option value="">Toutes les langues</option>' + opt(LANG);
  $('mq').oninput = $('mp').oninput = soon; for (const i of ['ml', 'ms', 'mk', 'mo']) $(i).onchange = () => find(); $('mmore').onclick = () => find(true);
  document.addEventListener('click', e => {const b = e.target.closest('[data-sell],[data-ask],[data-bid]'); if (!b) return; if (b.dataset.sell) sell(b.dataset.sell); else if (b.dataset.bid) {const l = items.find(q => q.id === b.dataset.bid); if (l) bid({listing: l.id, pseudo: l.pseudo, items: l.items, card: l.card, price: l.price})} else {const l = items.find(q => q.id === b.dataset.ask); if (l) ask(l)}});
  badge(); loadPrices(); if (ses) enter().then(() => {if (view === 'marche') find(); if (['compte', 'messages', 'msg', 'membres', 'vendeur'].includes(view)) {const [v, a] = [view, arg]; view = ''; show(v, a)}}).catch(() => {});
  setInterval(() => {if (document.hidden || !on()) return; if (view === 'msg') paintThread()}, 8000); setInterval(() => {if (!document.hidden) inbox()}, 45000); document.addEventListener('visibilitychange', () => {if (document.hidden || !on()) return; inbox(); if (!late) pull().catch(() => {})});
  // Connexion ou cartes changées dans un autre onglet.
  addEventListener('storage', e => {if (e.key === 'optcg-cards') x.reload(); if (e.key === 'optcg-session') {const was = ses?.id; ses = load('optcg-session', null); if (!ses) {prof = null; box = []; badge()} else if (ses.id !== was) enter().catch(() => {})} if (e.key === 'optcg-acc-late') late = load('optcg-acc-late', false)});
  return {show, push, on, pick, chosen: k => sel && !sel.user ? sel.items[k] || 0 : 0, offer: c => {const p = prices[c]; return p ? `<a href="#marche=${c}">${p[0]} en vente dès ${euro(p[1])}</a>` : ''}};
}
