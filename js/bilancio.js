// ===== SISTEMA BILANCIO =====

// Stagione: usa la variabile globale STAGIONE_CORRENTE (config.js, caricata da DB).
// bilancioNuovaStagione non serve più come variabile fissa: si calcola al volo
// con prossimaStagione(STAGIONE_CORRENTE).
let bilancePending = [];
let rateMercato = [];

// ===== CARICA DATI =====
async function caricaBilancioAdmin() {
  try {
    const [{ data: bp }, { data: rm }] = await Promise.all([
      sb.from('bilancio_pending').select('*').order('created_at', { ascending: false }),
      sb.from('rate_mercato').select('*').order('data_scadenza')
    ]);
    bilancePending = bp || [];
    rateMercato = rm || [];
  } catch(e) {
    console.error('Errore caricamento bilancio:', e);
  }
}

// Controlla le rate (conguagli scambio, ecc.) con scadenza oggi o passata e le
// paga automaticamente: budget trasferito da debitrice a creditrice, marcata pagata.
// Va chiamata ad ogni caricamento dati (carica-dati.js), non solo una volta l'anno.
async function controllaRateScadute(){
  if(!rateMercato || !rateMercato.length) return;
  const oggi=new Date(); oggi.setHours(0,0,0,0);
  const scadute=rateMercato.filter(r=>!r.pagata && r.data_scadenza && new Date(r.data_scadenza)<=oggi);
  for(const r of scadute){
    try{
      const sqDeb=squadreDB.find(s=>s.id===r.squadra_debitrice_id);
      const sqCred=squadreDB.find(s=>s.id===r.squadra_creditrice_id);
      if(!sqDeb||!sqCred) continue;
      const nuovoDeb=(sqDeb.budget||0)-r.importo;
      const nuovoCred=(sqCred.budget||0)+r.importo;
      await sb.from('squadre').update({budget:nuovoDeb}).eq('id',sqDeb.id);
      await sb.from('squadre').update({budget:nuovoCred}).eq('id',sqCred.id);
      sqDeb.budget=nuovoDeb; sqCred.budget=nuovoCred;
      await sb.from('rate_mercato').update({pagata:true,data_pagamento:new Date().toISOString()}).eq('id',r.id);
      r.pagata=true;
      showToast(`💳 Rata pagata: ${r.descrizione||'Conguaglio'} — ${fmtBudget(r.importo)} (${sqDeb.nome_squadra||sqDeb.nome} → ${sqCred.nome_squadra||sqCred.nome})`);
    }catch(e){ console.warn('Errore pagamento rata automatica:', e.message); }
  }
}

// ===== RENDER SEZIONE BILANCIO (visibile a tutti, per ogni squadra) =====
let movimentiBilancio = [];
let bilSqSel = null;
let bilMercatoSel = null;
let bilArchivioAperto = false;
let stipendiAnno = [];
let eventiSponsor = [];
let mercatiDB = [];
const BONUS_MERCATO = 50000000;
let stipManGid = null;
let bilAnnoSel = null;

function _bilEsc(t) {
  return String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Numeri corti per il telefono: 16.312.466 diventa "16,31 M FM"
function _bilM(v) { return typeof fmtM === 'function' ? fmtM(v) : fmtBudget(v); }
function _bilFm(v) { return (v >= 0 ? '+' : '-') + _bilM(Math.abs(v)); }

// Il mercato si ricava dalla data di scadenza: invernale dal 1 gennaio al 2 febbraio,
// estivo dal 1 luglio al 1 settembre. Una data fuori dalle finestre va al mercato successivo.
function _bilMercato(dataStr) {
  if (!dataStr) return { k: 'Senza data', o: 0 };
  const d = new Date(dataStr), m = d.getMonth() + 1, g = d.getDate(), y = d.getFullYear();
  if (m === 1 || (m === 2 && g <= 2)) return { k: 'Inverno ' + y, o: y * 10 + 1 };
  if (m <= 8 || (m === 9 && g <= 1)) return { k: 'Estate ' + y, o: y * 10 + 2 };
  return { k: 'Inverno ' + (y + 1), o: (y + 1) * 10 + 1 };
}

// Registro movimenti: usa la tabella già esistente movimenti_budget (la stessa del riscatto)
async function caricaMovimentiBilancio() {
  try {
    let r = await sb.from('movimenti_budget').select('*').order('created_at', { ascending: false }).limit(2000);
    if (r.error) r = await sb.from('movimenti_budget').select('*').limit(2000);
    movimentiBilancio = r.error ? [] : (r.data || []);
  } catch (e) { movimentiBilancio = []; }
}

// Incassi di giornata (stadio, sponsor settimanali...): stanno in sponsor_eventi, non in movimenti_budget
async function caricaEventiSponsor() {
  try {
    let r = await sb.from('sponsor_eventi').select('*').order('created_at', { ascending: false }).limit(3000);
    if (r.error) r = await sb.from('sponsor_eventi').select('*').limit(3000);
    eventiSponsor = r.error ? [] : (r.data || []);
  } catch (e) { eventiSponsor = []; }
}

// Mercati creati dall'admin (ognuno ha dato 50M a tutte le squadre)
async function caricaMercati() {
  try {
    const { data, error } = await sb.from('mercati').select('*').limit(200);
    mercatiDB = error ? [] : (data || []);
  } catch (e) { mercatiDB = []; }
}

// Le prossime sessioni di mercato da oggi: invernale 1 gen - 2 feb, estivo 1 lug - 1 set
function _bilProssimiMercati(n) {
  const oggi = new Date(), y = oggi.getFullYear(), out = [];
  for (let a = y; a <= y + 3 && out.length < n; a++) {
    [['Inverno ' + a, new Date(a, 1, 2, 23, 59)], ['Estate ' + a, new Date(a, 8, 1, 23, 59)]].forEach(([k, fine]) => { if (fine >= oggi && out.length < n) out.push(k); });
  }
  return out;
}

// Registra un movimento (importo con segno) con saldo prima/dopo. Se fallisce non blocca nulla.
async function registraMovimento(squadraId, descrizione, importo, saldoPrima) {
  try {
    const { error } = await sb.from('movimenti_budget').insert({
      squadra_id: squadraId, importo, tipo: importo >= 0 ? 'entrata' : 'uscita',
      descrizione, saldo_prima: saldoPrima, saldo_dopo: saldoPrima + importo
    });
    if (error) console.warn('Movimento non registrato:', error.message);
  } catch (e) { console.warn('Movimento non registrato:', e.message); }
}

// Stipendi: una "copia" della rosa con gli stipendi per ogni anno (tabella stipendi_anno, importi in FM)
async function caricaStipendiAnno() {
  try {
    const { data, error } = await sb.from('stipendi_anno').select('*').limit(10000);
    stipendiAnno = error ? [] : (data || []);
  } catch (e) { stipendiAnno = []; }
}
// Anno in cui chiude la stagione corrente (2026/27 -> 2027)
function _bilAnnoChiusura() {
  const a = parseInt(String(STAGIONE_CORRENTE).split(/[\/\-]/)[0], 10);
  return isNaN(a) ? new Date().getFullYear() : a + 1;
}

async function renderBilancio() {
  const container = document.getElementById('bilancio-content');
  if (!container) return;
  container.innerHTML = '<div class="loading"><div class="loading-spinner"></div>Caricamento...</div>';
  await caricaBilancioAdmin();
  await caricaMovimentiBilancio();
  await caricaStipendiAnno();
  await caricaEventiSponsor();
  await caricaMercati();
  if (!bilSqSel || !squadreDB.find(s => s.id === bilSqSel)) {
    const mia = utenteLoggato ? squadreDB.find(s => s.id === utenteLoggato.id) : null;
    bilSqSel = mia ? mia.id : (squadreDB[0] ? squadreDB[0].id : null);
  }
  disegnaBilancio();
}

// Dalla pagina di una squadra: apre la pagina Bilancio già su quella squadra
function vaiAlBilancio(id) {
  bilSqSel = id; bilMercatoSel = null; bilArchivioAperto = false;
  showSection('bilancio');
}
function bilSelSquadra(id) { bilSqSel = id; bilMercatoSel = null; bilArchivioAperto = false; disegnaBilancio(); }
function bilSelMercato(k) { bilMercatoSel = k; disegnaBilancio(); }
function bilSelAnno(v) { bilAnnoSel = parseInt(v, 10); disegnaBilancio(); }
function bilToggleArchivio() { bilArchivioAperto = !bilArchivioAperto; disegnaBilancio(); }

function _bilRigaMov(m) {
  const col = m.v >= 0 ? 'var(--verde)' : 'var(--rosso)';
  return `
    <div style="padding:9px 0;border-top:1px solid var(--grigio-chiaro)">
      <div style="font-size:12px;font-weight:600;line-height:1.35;overflow-wrap:break-word">${_bilEsc(m.t)}</div>
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px;margin-top:3px">
        <span style="font-size:10px;color:var(--testo-dim)">${m.d.toLocaleDateString('it-IT')}</span>
        <span style="font-family:'Space Mono',monospace;font-size:12px;font-weight:700;color:${col};white-space:nowrap">${_bilFm(m.v)}</span>
      </div>
    </div>`;
}

// ===== LETTORE STIPENDI (screenshot di Capology) =====
// Flusso: carichi gli screenshot -> l'AI (api/stipendi.js) legge nome e "tasso fisso netto annuo" ->
// i nomi vengono abbinati ai giocatori (quelli già visti sono riconosciuti da soli) -> salvi lo stipendio
// sui giocatori (giocatori.stipendio, in milioni) e rifai la finestra stipendi dell'anno scelto.
let stipLetti = [];
let stipInverno = new Map();      // giocatore -> { orig, dest } per chi è arrivato, partito o svincolato nel mercato invernale
let stipSvincoliInv = new Set();  // svincolati proprio in quel mercato (pagano la metà la squadra che li ha lasciati)
let stipInvAvviso = '';
let stipFase = 'carica';
let stipAlias = {};
let stipMsg = '';

function _stipNorm(s) {
  return String(s || '').toLowerCase().replace(/ı/g, 'i').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/đ/g, 'd').replace(/ß/g, 'ss')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

async function caricaAliasStipendi() {
  stipAlias = {};
  try {
    const { data, error } = await sb.from('alias_capology').select('*').limit(5000);
    if (!error) (data || []).forEach(r => { stipAlias[r.nome_norm] = r.giocatore_id; });
  } catch (e) { /* tabella non ancora creata: si va avanti senza memoria */ }
}

// Come si divide lo stipendio di un giocatore tra le squadre (importi in FM). Restituisce [{sq, eur, nota}].
//  w         = { orig, dest } se ha cambiato squadra (o è stato svincolato) nel mercato invernale, altrimenti null
//  prestito  = { pO, holder, prop } se in questo momento è in prestito (pO = % di stipendio a chi lo riceve), altrimenti null
// Regole: nel mercato invernale metà a testa (chi lo ha lasciato e chi lo ha preso). Se l'arrivo è un prestito, la % vale
// per i 6 mesi di prestito: chi lo riceve paga la sua % della metà e il resto va a chi lo ha prestato.
function _stipQuote(eur, w, prestito) {
  const q = [];
  if (w) {
    if (prestito && w.dest && w.orig && String(w.dest) === String(prestito.holder)) {
      const dest = eur / 2 * (prestito.pO / 100);
      if (dest > 0) q.push({ sq: w.dest, eur: dest, nota: `50% · prestito ${prestito.pO}% a gennaio` });
      q.push({ sq: w.orig, eur: eur - dest, nota: 'prestito a gennaio' });
      return q;
    }
    if (w.dest) q.push({ sq: w.dest, eur: eur / 2, nota: '50% · ' + (w.orig ? 'arrivato' : 'preso dagli svincolati') + ' a gennaio' });
    if (w.orig) q.push({ sq: w.orig, eur: eur / 2, nota: '50% · ' + (w.dest ? 'ceduto' : 'svincolato') + ' a gennaio' });
    return q;
  }
  if (prestito && prestito.pO < 100) {
    if (prestito.pO > 0) q.push({ sq: prestito.holder, eur: eur * prestito.pO / 100, nota: 'prestito ' + prestito.pO + '%' });
    if (prestito.prop) q.push({ sq: prestito.prop, eur: eur * (100 - prestito.pO) / 100, nota: 'prestito ' + (100 - prestito.pO) + '% a chi lo ha prestato' });
    return q;
  }
  return q;   // vuoto = tutto alla squadra che ha il giocatore
}

// Regola di gennaio: chi arriva, parte o viene svincolato nel mercato invernale costa il 50% a ciascuna squadra coinvolta.
// Si ricava dalla storia dei giocatori (storico_giocatore). Il mercato invernale dell'anno X va dal 2 settembre
// dell'anno prima al 2 febbraio di X (una trattativa fuori dalle finestre vale dal mercato successivo).
async function caricaStoricoInverno(anno) {
  stipInverno = new Map(); stipSvincoliInv = new Set(); stipInvAvviso = '';
  const da = new Date(anno - 1, 8, 2), a = new Date(anno, 1, 2, 23, 59, 59);
  let r;
  try {
    r = await sb.from('storico_giocatore').select('*').order('created_at', { ascending: true }).limit(5000);
    if (r.error) r = await sb.from('storico_giocatore').select('*').limit(5000);
  } catch (e) { r = { error: e }; }
  if (r.error) { stipInvAvviso = 'Non riesco a leggere la storia dei giocatori: la regola di gennaio non è stata applicata.'; return; }
  const dati = r.data || [];
  if (dati.length && !dati.some(e => e.created_at)) { stipInvAvviso = 'La storia dei giocatori non ha le date: la regola di gennaio non è stata applicata.'; return; }
  const per = {};
  dati.filter(e => ['trasferimento', 'prestito', 'scambio', 'svincolo'].includes(e.evento) && e.created_at)
    .filter(e => { const d = new Date(e.created_at); return d >= da && d <= a; })
    .sort((x, y) => new Date(x.created_at) - new Date(y.created_at))
    .forEach(e => { (per[String(e.giocatore_id)] = per[String(e.giocatore_id)] || []).push(e); });
  Object.keys(per).forEach(k => {
    const L = per[k], orig = L[0].squadra_da || null, ult = L[L.length - 1];
    const dest = ult.evento === 'svincolo' ? null : (ult.squadra_a || null);
    if (String(orig || '') === String(dest || '')) return;          // è tornato dov'era: stipendio intero
    stipInverno.set(k, { orig, dest });
    if (!dest) stipSvincoliInv.add(k);
  });
}

function _stipAbbina(nomeCap) {
  const n = _stipNorm(nomeCap);
  if (!n) return { gid: null, stato: 'no' };
  const pool = giocatoriDB.filter(g => g.squadra_id || stipSvincoliInv.has(String(g.id))).map(g => ({ g, n: _stipNorm(g.nome) }));   // giocatori in una squadra (niente svincolati, salvo quelli di gennaio)
  if (stipAlias[n] && pool.some(p => String(p.g.id) === String(stipAlias[n]))) return { gid: stipAlias[n], stato: 'ok', mem: true };
  let c = pool.filter(p => p.n === n);
  if (c.length === 1) return { gid: c[0].g.id, stato: 'ok' };
  // nome nell'app scritto come "P.Esposito": iniziale + cognome
  c = pool.filter(p => { const m = p.n.match(/^([a-z]) (.+)$/); return m && n.startsWith(m[1]) && (n === m[2] || n.endsWith(' ' + m[2])); });
  if (c.length === 1) return { gid: c[0].g.id, stato: 'ok' };
  // nome nell'app = solo cognome
  c = pool.filter(p => p.n.length >= 3 && n.endsWith(' ' + p.n));
  if (c.length === 1) return { gid: c[0].g.id, stato: 'proposta' };
  const cogn = n.split(' ').pop();
  c = pool.filter(p => cogn.length >= 3 && p.n.split(' ').pop() === cogn);
  if (c.length === 1) return { gid: c[0].g.id, stato: 'proposta' };
  return { gid: null, stato: 'no' };
}

function _stipComprimi(file) {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, 2200 / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('Immagine non leggibile')); };
    img.src = url;
  });
}

function apriLettoreStipendi() {
  if (!adminLoggato) return;
  let m = document.getElementById('modal-stipendi-lettore');
  if (!m) {
    m = document.createElement('div');
    m.className = 'modal-overlay'; m.id = 'modal-stipendi-lettore';
    m.setAttribute('onclick', "closeModal('modal-stipendi-lettore',event)");
    m.innerHTML = `<div class="modal" style="border-color:var(--oro);max-width:520px">
      <div class="modal-header"><div class="modal-title" style="color:var(--oro)">📸 CARICA STIPENDI</div>
      <button class="modal-close" onclick="document.getElementById('modal-stipendi-lettore').classList.remove('open')">×</button></div>
      <div style="padding:16px" id="stip-lettore-body"></div></div>`;
    document.body.appendChild(m);
  }
  stipLetti = []; stipFase = 'carica'; stipMsg = '';
  disegnaLettore();
  m.classList.add('open');
}

function disegnaLettore() {
  const b = document.getElementById('stip-lettore-body');
  if (!b) return;
  const bottone = 'width:100%;background:var(--oro);color:var(--nero);font-family:\'Bebas Neue\',sans-serif;font-size:18px;letter-spacing:1px;padding:12px;border-radius:10px;border:none;cursor:pointer';
  const err = stipMsg ? `<div style="font-size:13px;color:${stipMsg.startsWith('❌') ? 'var(--rosso)' : 'var(--testo-dim)'};margin-bottom:10px">${_bilEsc(stipMsg)}</div>` : '';
  if (stipFase === 'carica') {
    b.innerHTML = `${err}
      <div style="font-size:13px;color:var(--testo-dim);margin-bottom:10px;line-height:1.5">Carica gli screenshot di Capology (anche tanti insieme). Su Capology deve essere attivo <b>RETE</b>. Leggo solo il <b>tasso fisso netto annuo</b>. Contano solo i giocatori che stanno in una squadra, non gli svincolati.</div>
      <input type="file" id="stip-files" accept="image/*" multiple style="width:100%;margin-bottom:12px">
      <button onclick="stipLeggi()" style="${bottone}">LEGGI GLI STIPENDI</button>`;
    return;
  }
  if (stipFase === 'lettura') {
    b.innerHTML = `<div style="text-align:center;padding:24px 0;font-size:14px;color:var(--testo-dim)">${_bilEsc(stipMsg || 'Leggo...')}</div>`;
    return;
  }
  const ok = stipLetti.map((x, i) => ({ x, i })).filter(o => o.x.stato === 'ok');
  const prop = stipLetti.map((x, i) => ({ x, i })).filter(o => o.x.stato === 'proposta');
  const no = stipLetti.map((x, i) => ({ x, i })).filter(o => o.x.stato === 'no');
  const nomeG = gid => { const g = giocatoriDB.find(z => String(z.id) === String(gid)); return g ? g.nome : '?'; };
  const riga = (o, extra) => `<div style="padding:9px 0;border-top:1px solid var(--grigio-chiaro);font-size:13px">
      <div style="display:flex;justify-content:space-between;gap:8px"><span style="min-width:0;word-break:break-word">${_bilEsc(o.x.nomeCap)}${o.x.gid ? ' <span style="color:var(--testo-dim)">→ ' + _bilEsc(nomeG(o.x.gid)) + '</span>' : ''}${o.x.gid && stipInverno.has(String(o.x.gid)) ? ' <span style="font-size:10px;padding:1px 6px;border-radius:999px;background:rgba(255,215,0,0.12);color:var(--oro);border:1px solid rgba(255,215,0,0.3)">½ gennaio</span>' : ''}</span>
      <span style="font-family:'Space Mono',monospace;font-weight:700;white-space:nowrap">${_bilM(o.x.eur)}</span></div>${extra || ''}</div>`;
  const cerca = i => `<input type="text" placeholder="Cerca il giocatore per nome..." oninput="stipCerca(${i},this.value)" style="width:100%;margin-top:6px;padding:8px;border-radius:8px;background:var(--grigio-scuro);color:var(--testo);border:1px solid var(--grigio-chiaro);font-size:13px"><div id="stip-res-${i}"></div>`;
  b.innerHTML = `${err}
    <div style="font-size:13px;color:var(--testo-dim);margin-bottom:10px">Letti ${stipLetti.length} giocatori · ✅ ${ok.length} riconosciuti · 💡 ${prop.length} da confermare · ❓ ${no.length} non trovati</div>
    ${prop.length ? `<div style="font-family:'Bebas Neue',sans-serif;font-size:15px;color:var(--oro);letter-spacing:1px">💡 DA CONFERMARE (${prop.length})</div>
      ${prop.map(o => riga(o, `<div style="display:flex;gap:6px;margin-top:6px"><button onclick="stipConferma(${o.i})" style="flex:1;background:rgba(0,255,135,0.1);color:var(--verde);border:1px solid rgba(0,255,135,0.3);padding:6px;border-radius:6px;cursor:pointer">✓ È lui</button><button onclick="stipAnnulla(${o.i})" style="flex:1;background:var(--grigio-scuro);color:var(--testo);border:1px solid var(--grigio-chiaro);padding:6px;border-radius:6px;cursor:pointer">Cerca altro</button></div>`)).join('')}` : ''}
    <details style="margin-top:10px"><summary style="cursor:pointer;font-family:'Bebas Neue',sans-serif;font-size:15px;color:var(--verde);letter-spacing:1px">✅ RICONOSCIUTI (${ok.length})</summary>
      ${ok.map(o => riga(o, `<div style="text-align:right"><button onclick="stipAnnulla(${o.i})" style="background:none;border:none;color:var(--testo-dim);font-size:11px;cursor:pointer">togli</button></div>`)).join('')}</details>
    <details style="margin-top:10px" ${no.length && !prop.length && !ok.length ? 'open' : ''}><summary style="cursor:pointer;font-family:'Bebas Neue',sans-serif;font-size:15px;color:var(--testo-dim);letter-spacing:1px">❓ NON TROVATI (${no.length}) — se non sono nel gioco, lasciali così</summary>
      ${no.map(o => riga(o, cerca(o.i))).join('')}</details>
    <div style="font-size:12px;color:var(--testo-dim);margin:14px 0 10px;line-height:1.4">I giocatori riconosciuti vengono aggiunti alla finestra stipendi della Rosa ${bilAnnoSel - 1} (si aggiunge a quelli già inseriti; per ripartire da zero usa SVUOTA).</div>
    <button onclick="stipSalva()" id="stip-salva-btn" style="${bottone}">SALVA ${ok.length} STIPENDI</button>`;
}

async function stipLeggi() {
  const inp = document.getElementById('stip-files');
  const files = Array.from((inp && inp.files) || []);
  if (!files.length) { stipMsg = '❌ Scegli almeno uno screenshot'; disegnaLettore(); return; }
  const righe = new Map();
  stipFase = 'lettura';
  for (let i = 0; i < files.length; i++) {
    stipMsg = `Leggo lo screenshot ${i + 1} di ${files.length}...`; disegnaLettore();
    try {
      const img = await _stipComprimi(files[i]);
      let j = null, ultimoErrore = '';
      for (let t = 1; t <= 4; t++) {                       // se non risponde subito, riprova da solo (fino a 4 volte)
        let r = null;
        try {
          r = await fetch('/api/stipendi', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (typeof SESSIONE_TOKEN !== 'undefined' && SESSIONE_TOKEN ? SESSIONE_TOKEN : '') },
            body: JSON.stringify({ immagine: img })
          });
          j = await r.json().catch(() => null);
        } catch (e) { j = null; }
        if (j && j.ok) break;
        const definitivo = r && [400, 401, 403, 413, 422].includes(r.status);
        ultimoErrore = (j && j.error) || (r ? 'Errore ' + r.status : 'Connessione assente');
        if (definitivo || t === 4) throw new Error(ultimoErrore);
        stipMsg = `Screenshot ${i + 1} di ${files.length}: non ha risposto, riprovo (${t + 1}/4)...`; disegnaLettore();
        await new Promise(res => setTimeout(res, t * 3000));
      }
      if (j.modo === 'lordo') throw new Error('Lo screenshot ' + (i + 1) + ' mostra gli stipendi LORDI: su Capology attiva RETE e rifai lo screenshot');
      if (j.valuta && j.valuta !== 'EUR') throw new Error('Lo screenshot ' + (i + 1) + ' non è in EUR: su Capology scegli EUR');
      (j.righe || []).forEach(x => righe.set(_stipNorm(x.nome), { nomeCap: x.nome, eur: x.stipendio }));
    } catch (e) { stipFase = 'carica'; stipMsg = '❌ ' + e.message; disegnaLettore(); return; }
  }
  await caricaAliasStipendi();
  await caricaStoricoInverno(bilAnnoSel);
  stipLetti = Array.from(righe.values()).map(x => ({ ...x, ..._stipAbbina(x.nomeCap) }));
  stipFase = 'revisione'; stipMsg = '';
  disegnaLettore();
}

function stipConferma(i) { stipLetti[i].stato = 'ok'; stipLetti[i].mem = false; disegnaLettore(); }
function stipAnnulla(i) { stipLetti[i].stato = 'no'; stipLetti[i].gid = null; stipLetti[i].mem = false; disegnaLettore(); }
function stipScegli(i, gid) { stipLetti[i].gid = gid; stipLetti[i].stato = 'ok'; stipLetti[i].mem = false; disegnaLettore(); }
function stipCerca(i, q) {
  const box = document.getElementById('stip-res-' + i);
  if (!box) return;
  const n = _stipNorm(q);
  if (n.length < 2) { box.innerHTML = ''; return; }
  const trovati = giocatoriDB.filter(g => (g.squadra_id || stipSvincoliInv.has(String(g.id))) && _stipNorm(g.nome).includes(n)).slice(0, 6);
  box.innerHTML = trovati.length ? trovati.map(g => {
    const sq = squadreDB.find(s => String(s.id) === String(g.squadra_id));
    return `<button onclick="stipScegli(${i},'${g.id}')" style="display:block;width:100%;text-align:left;margin-top:4px;padding:8px;border-radius:6px;background:var(--grigio-scuro);color:var(--testo);border:1px solid var(--grigio-chiaro);font-size:13px;cursor:pointer">${_bilEsc(g.nome)} <span style="color:var(--testo-dim)">· ${_bilEsc(sq ? sq.nome : 'senza squadra')}</span></button>`;
  }).join('') : '<div style="font-size:12px;color:var(--testo-dim);padding:6px 0">Nessun giocatore trovato</div>';
}

async function stipSalva() {
  const ok = stipLetti.filter(x => x.stato === 'ok' && x.gid);
  if (!ok.length) { stipMsg = '❌ Non c\'è niente da salvare'; disegnaLettore(); return; }
  const btn = document.getElementById('stip-salva-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'SALVO...'; }
  const anno = bilAnnoSel;
  let errori = 0;
  // 1) lo stipendio sulla scheda del giocatore (in milioni, 6.000.000 -> 6)
  for (let k = 0; k < ok.length; k += 10) {
    await Promise.all(ok.slice(k, k + 10).map(async x => {
      const m = Math.round(x.eur / 1e4) / 100;
      const { error } = await sb.from('giocatori').update({ stipendio: m }).eq('id', x.gid);
      if (error) { errori++; return; }
      const i = giocatoriDB.findIndex(g => String(g.id) === String(x.gid));
      if (i >= 0) giocatoriDB[i] = { ...giocatoriDB[i], stipendio: m };
    }));
  }
  // 2) la finestra stipendi: si aggiungono SOLO i giocatori caricati adesso
  await caricaStipendiAnno();
  const bloccate = new Set(stipendiAnno.filter(r => r.anno === anno && r.pagato).map(r => String(r.squadra_id)));
  const righe = [], esclusi = [];
  const riga = (g, sqId, eur, nota) => righe.push({ anno, squadra_id: String(sqId), tipo: 'calciatore', giocatore_id: String(g.id), nome: g.nome + (nota ? ' (' + nota + ')' : ''), stipendio: Math.round(eur), pagato: false });
  ok.forEach(x => {
    const g = giocatoriDB.find(z => String(z.id) === String(x.gid));
    if (!g) return;
    if (g.lista === 'primavera' || g.promosso) { esclusi.push(g.nome); return; }     // Primavera e promosso: 0
    const w = stipInverno.get(String(g.id)) || null;
    const tp = typeof _trattativaPrestito === 'function' ? _trattativaPrestito(g) : null;
    const cfgPr = tp ? tp.cfg : null;
    const prestito = (g.badge === 'P' && cfgPr && cfgPr.stipendio_pct_ospite != null)
      ? { pO: cfgPr.stipendio_pct_ospite, holder: g.squadra_id, prop: g.squadra_propr || tp.t.squadra_cedente_id } : null;
    const quote = _stipQuote(x.eur, w, prestito);
    if (quote.length) { quote.forEach(c => { if (!bloccate.has(String(c.sq))) riga(g, c.sq, c.eur, c.nota); }); return; }
    if (!g.squadra_id || bloccate.has(String(g.squadra_id))) return;
    riga(g, g.squadra_id, x.eur, '');
  });
  const ids = ok.map(x => String(x.gid));
  for (let k = 0; k < ids.length; k += 50) {       // se il giocatore c'era già, la riga vecchia si sostituisce
    const { error } = await sb.from('stipendi_anno').delete().eq('anno', anno).eq('pagato', false).in('giocatore_id', ids.slice(k, k + 50));
    if (error) errori++;
  }
  // allenatori (decisi con l'asta, stanno nella squadra): si aggiungono se non ci sono
  const conAll = new Set(stipendiAnno.filter(r => r.anno === anno && r.tipo === 'allenatore').map(r => String(r.squadra_id)));
  squadreDB.forEach(sq => {
    const all = parseM(sq.stip_all);
    if (all > 0 && !conAll.has(String(sq.id)) && !bloccate.has(String(sq.id))) righe.push({ anno, squadra_id: String(sq.id), tipo: 'allenatore', giocatore_id: null, nome: sq.allenatore || 'Allenatore', stipendio: all, pagato: false });
  });
  for (let k = 0; k < righe.length; k += 200) {
    const { error } = await sb.from('stipendi_anno').insert(righe.slice(k, k + 200));
    if (error) { errori++; showToast('❌ ' + error.message, 'error'); }
  }
  // 3) nomi di Capology ricordati per la volta dopo
  const nuovi = ok.filter(x => !x.mem).map(x => ({ nome_norm: _stipNorm(x.nomeCap), giocatore_id: String(x.gid) }));
  let aliasKo = false;
  if (nuovi.length) {
    try { const { error } = await sb.from('alias_capology').upsert(nuovi, { onConflict: 'nome_norm' }); if (error) aliasKo = true; } catch (e) { aliasKo = true; }
  }
  const nCal = righe.filter(r => r.tipo === 'calciatore').length;
  const nMeta = righe.filter(r => /50%/.test(r.nome)).length;
  if (stipInvAvviso) alert('⚠️ ' + stipInvAvviso);
  showToast(errori ? `⚠️ Alcuni salvataggi non sono riusciti (${errori})` : `✅ ${nCal} righe aggiunte alla Rosa ${anno - 1}${nMeta ? ' · ' + nMeta + ' a metà (gennaio)' : ''}${esclusi.length ? ' · esclusi (Primavera/promosso): ' + esclusi.length : ''}${aliasKo ? ' · nomi non memorizzati: manca la tabella alias_capology' : ''}`);
  document.getElementById('modal-stipendi-lettore').classList.remove('open');
  await renderBilancio();
}

// Svuota la finestra stipendi di un anno (solo le righe non ancora pagate), per ripartire da zero.
async function svuotaStipendiAnno(anno) {
  if (!adminLoggato) return;
  if (!confirm(`Svuoto la finestra stipendi Rosa ${anno - 1} di TUTTE le squadre?\nLe squadre con stipendi già pagati non si toccano. Poi li rimetti caricando gli screenshot.`)) return;
  const { error } = await sb.from('stipendi_anno').delete().eq('anno', anno).eq('pagato', false);
  if (error) { showToast('❌ ' + error.message, 'error'); return; }
  showToast(`🗑 Finestra stipendi Rosa ${anno - 1} svuotata`);
  await renderBilancio();
}

// ===== STIPENDI A MANO: togliere una riga o aggiungerne una =====
function _stipParse(v) {
  const t = String(v || '').trim().replace(',', '.');
  if (/k$/i.test(t)) return Math.round(parseFloat(t) * 1000) || 0;
  return parseM(t) || 0;
}

async function stipRimuovi(id) {
  if (!adminLoggato) return;
  const r = stipendiAnno.find(x => String(x.id) === String(id));
  if (!r) return;
  if (r.pagato) { showToast('⚠️ Stipendio già pagato: non si può togliere', 'error'); return; }
  const tipoAll = r.tipo === 'allenatore';
  if (!confirm(`Tolgo ${r.nome} dalla Rosa ${r.anno - 1}?\nAzzero anche lo stipendio salvato ${tipoAll ? 'sull\'allenatore' : 'sulla sua scheda'}.`)) return;
  const { error } = await sb.from('stipendi_anno').delete().eq('id', r.id);
  if (error) { showToast('❌ ' + error.message, 'error'); return; }
  if (tipoAll) {
    await sb.from('squadre').update({ stip_all: null }).eq('id', r.squadra_id);
    const i = squadreDB.findIndex(z => String(z.id) === String(r.squadra_id)); if (i >= 0) squadreDB[i].stip_all = null;
  } else if (r.giocatore_id) {
    let q = await sb.from('giocatori').update({ stipendio: null }).eq('id', r.giocatore_id);
    if (q.error) await sb.from('giocatori').update({ stipendio: 0 }).eq('id', r.giocatore_id);
    const i = giocatoriDB.findIndex(z => String(z.id) === String(r.giocatore_id)); if (i >= 0) giocatoriDB[i] = { ...giocatoriDB[i], stipendio: null };
  }
  showToast('🗑 ' + r.nome + ' tolto');
  await renderBilancio();
}

function apriStipendioManuale(gidPreselezionato) {
  if (!adminLoggato) return;
  const m = _bilModal('modal-stipendio-manuale', '➕ AGGIUNGI STIPENDIO', 'stipendio-manuale-body');
  stipManGid = null;
  const sq = squadreDB.find(z => String(z.id) === String(bilSqSel));
  const stile = "width:100%;padding:10px;border-radius:8px;background:var(--grigio-scuro);color:var(--testo);border:1px solid var(--grigio-chiaro);font-size:14px;margin-bottom:10px";
  document.getElementById('stipendio-manuale-body').innerHTML = `
    <div style="font-size:12px;color:var(--testo-dim);margin-bottom:10px">Rosa ${bilAnnoSel - 1}</div>
    <select id="sm-tipo" onchange="stipManTipo()" style="${stile}"><option value="calciatore">Calciatore</option><option value="allenatore">Allenatore di ${_bilEsc(sq ? sq.nome : '')}</option></select>
    <div id="sm-cal">
      <input id="sm-cerca" type="text" placeholder="Cerca il giocatore per nome..." oninput="stipManCerca(this.value)" style="${stile};margin-bottom:4px">
      <div id="sm-res"></div>
      <div id="sm-scelto" style="font-size:13px;color:var(--verde);margin:6px 0 10px"></div>
    </div>
    <div id="sm-all" style="display:none"><input id="sm-nome" type="text" placeholder="Nome dell'allenatore" value="${_bilEsc(sq && sq.allenatore ? sq.allenatore : '')}" style="${stile}"></div>
    <input id="sm-importo" type="text" placeholder="Stipendio, es. 2,5 (milioni) o 450K" style="${stile}">
    <button onclick="stipAggiungiManuale()" style="width:100%;background:var(--oro);color:var(--nero);font-family:'Bebas Neue',sans-serif;font-size:18px;letter-spacing:1px;padding:12px;border-radius:10px;border:none;cursor:pointer">AGGIUNGI</button>`;
  m.classList.add('open');
  if (gidPreselezionato) stipManScegli(gidPreselezionato);
}
function stipManTipo() {
  const all = document.getElementById('sm-tipo').value === 'allenatore';
  document.getElementById('sm-cal').style.display = all ? 'none' : 'block';
  document.getElementById('sm-all').style.display = all ? 'block' : 'none';
}
function stipManCerca(q) {
  const box = document.getElementById('sm-res');
  const n = _stipNorm(q);
  if (n.length < 2) { box.innerHTML = ''; return; }
  const t = giocatoriDB.filter(g => g.squadra_id && _stipNorm(g.nome).includes(n)).slice(0, 8);
  box.innerHTML = t.length ? t.map(g => {
    const sq = squadreDB.find(s => String(s.id) === String(g.squadra_id));
    return `<button onclick="stipManScegli('${g.id}')" style="display:block;width:100%;text-align:left;margin-top:4px;padding:8px;border-radius:6px;background:var(--grigio-scuro);color:var(--testo);border:1px solid var(--grigio-chiaro);font-size:13px;cursor:pointer">${_bilEsc(g.nome)} <span style="color:var(--testo-dim)">· ${_bilEsc(sq ? sq.nome : '?')}</span></button>`;
  }).join('') : '<div style="font-size:12px;color:var(--testo-dim);padding:6px 0">Nessun giocatore trovato</div>';
}
function stipManScegli(gid) {
  stipManGid = gid;
  const g = giocatoriDB.find(z => String(z.id) === String(gid));
  const sq = g && squadreDB.find(s => String(s.id) === String(g.squadra_id));
  document.getElementById('sm-res').innerHTML = '';
  document.getElementById('sm-scelto').textContent = g ? `✓ ${g.nome} · ${sq ? sq.nome : '?'}` : '';
}

async function stipAggiungiManuale() {
  if (!adminLoggato) return;
  const anno = bilAnnoSel;
  const eur = _stipParse((document.getElementById('sm-importo') || {}).value);
  if (!(eur > 0)) { showToast('❌ Scrivi lo stipendio (es. 2,5)', 'error'); return; }
  await caricaStipendiAnno();
  const bloccata = id => stipendiAnno.some(r => r.anno === anno && r.pagato && String(r.squadra_id) === String(id));
  const tipo = document.getElementById('sm-tipo').value;
  let riga;
  if (tipo === 'allenatore') {
    const sq = squadreDB.find(z => String(z.id) === String(bilSqSel));
    if (!sq) return;
    if (bloccata(sq.id)) { showToast('⚠️ Stipendi già pagati per questa squadra', 'error'); return; }
    const nome = (document.getElementById('sm-nome').value || '').trim() || sq.allenatore || 'Allenatore';
    await sb.from('stipendi_anno').delete().eq('anno', anno).eq('pagato', false).eq('squadra_id', String(sq.id)).eq('tipo', 'allenatore');
    riga = { anno, squadra_id: String(sq.id), tipo: 'allenatore', giocatore_id: null, nome, stipendio: eur, pagato: false };
    await sb.from('squadre').update({ stip_all: eur / 1e6 }).eq('id', sq.id);
    sq.stip_all = eur / 1e6;
  } else {
    const g = giocatoriDB.find(z => String(z.id) === String(stipManGid));
    if (!g) { showToast('❌ Scegli il giocatore dalla ricerca', 'error'); return; }
    if (!g.squadra_id) { showToast('⚠️ Il giocatore non è in nessuna squadra', 'error'); return; }
    if (bloccata(g.squadra_id)) { showToast('⚠️ Stipendi già pagati per la sua squadra', 'error'); return; }
    await sb.from('stipendi_anno').delete().eq('anno', anno).eq('pagato', false).eq('giocatore_id', String(g.id));
    riga = { anno, squadra_id: String(g.squadra_id), tipo: 'calciatore', giocatore_id: String(g.id), nome: g.nome, stipendio: Math.round(eur), pagato: false };
    const m = Math.round(eur / 1e4) / 100;
    await sb.from('giocatori').update({ stipendio: m }).eq('id', g.id);
    const i = giocatoriDB.findIndex(z => String(z.id) === String(g.id)); if (i >= 0) giocatoriDB[i] = { ...giocatoriDB[i], stipendio: m };
  }
  const { error } = await sb.from('stipendi_anno').insert(riga);
  if (error) { showToast('❌ ' + error.message, 'error'); return; }
  document.getElementById('modal-stipendio-manuale').classList.remove('open');
  showToast('✅ ' + riga.nome + ' aggiunto');
  await renderBilancio();
}

// ===== CHI MANCA: giocatori in rosa senza stipendio nella finestra dell'anno =====
// Contano i giocatori di una squadra che non sono Primavera né promossi e non hanno una riga per quella squadra.
function _stipMancanti(anno) {
  const righe = new Set(stipendiAnno.filter(r => r.anno === anno && r.tipo !== 'allenatore' && r.giocatore_id).map(r => String(r.squadra_id) + '|' + String(r.giocatore_id)));
  const out = {};
  giocatoriDB.forEach(g => {
    if (!g.squadra_id || g.lista === 'primavera' || g.promosso) return;
    if (righe.has(String(g.squadra_id) + '|' + String(g.id))) return;
    (out[String(g.squadra_id)] = out[String(g.squadra_id)] || []).push(g);
  });
  Object.keys(out).forEach(k => out[k].sort((a, b) => String(a.nome).localeCompare(String(b.nome))));
  return out;
}
function _stipSenzaAllenatore(anno, sqId) {
  return !stipendiAnno.some(r => r.anno === anno && r.tipo === 'allenatore' && String(r.squadra_id) === String(sqId));
}

function apriChiManca() {
  if (!adminLoggato) return;
  const m = _bilModal('modal-chi-manca', '🔍 CHI MANCA', 'chi-manca-body');
  const anno = bilAnnoSel;
  const manc = _stipMancanti(anno);
  const totG = Object.keys(manc).reduce((t, k) => t + manc[k].length, 0);
  const sqOrd = squadreDB.slice().sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
  const totA = sqOrd.filter(sq => _stipSenzaAllenatore(anno, sq.id)).length;
  const blocchi = sqOrd.map(sq => {
    const lista = manc[String(sq.id)] || [];
    const senzaAll = _stipSenzaAllenatore(anno, sq.id);
    const nProb = lista.length + (senzaAll ? 1 : 0);
    const col = nProb ? 'var(--oro)' : 'var(--verde)';
    return `<details ${nProb ? 'open' : ''} style="background:var(--grigio-scuro);border:1px solid var(--grigio-chiaro);border-radius:10px;margin-bottom:8px">
      <summary style="cursor:pointer;padding:10px 12px;display:flex;justify-content:space-between;gap:8px"><span style="font-weight:600;font-size:14px">${_bilEsc(sq.nome)}</span><span style="font-size:12px;color:${col}">${nProb ? nProb + ' da sistemare' : '✅ completa'}</span></summary>
      <div style="padding:0 12px 8px">
        ${senzaAll ? `<div style="padding:7px 0;border-top:1px solid var(--grigio-chiaro);font-size:13px;color:var(--oro)">⚽ Allenatore senza stipendio${sq.allenatore ? ' (' + _bilEsc(sq.allenatore) + ')' : ''}</div>` : ''}
        ${lista.map(g => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 0;border-top:1px solid var(--grigio-chiaro);font-size:13px"><span>${_bilEsc(g.nome)} <span style="color:var(--testo-dim);font-size:11px">${_bilEsc(g.lista || '')}</span></span><button onclick="document.getElementById('modal-chi-manca').classList.remove('open');bilSqSel='${sq.id}';apriStipendioManuale('${g.id}')" style="background:rgba(0,255,135,0.1);color:var(--verde);border:1px solid rgba(0,255,135,0.3);border-radius:6px;padding:5px 10px;cursor:pointer;font-size:12px">➕ stipendio</button></span></div>`).join('')}
      </div></details>`;
  }).join('');
  document.getElementById('chi-manca-body').innerHTML = `
    <div style="font-size:13px;color:var(--testo-dim);margin-bottom:10px;line-height:1.5">Rosa ${anno - 1} · mancano <b style="color:var(--oro)">${totG}</b> giocatori${totA ? ' e <b style="color:var(--oro)">' + totA + '</b> allenatori' : ''}. Primavera e promossi non contano.</div>
    ${blocchi}`;
  m.classList.add('open');
}

// ===== Gli stipendi seguono il giocatore =====
// Quando un giocatore cambia squadra (o viene svincolato) nel mercato invernale della stagione in corso,
// le sue righe non ancora pagate nella finestra stipendi si rifanno con la regola di gennaio.
async function _stipRifaiGiocatore(gid, daId, aId, prestito) {
  const anno = _bilAnnoChiusura();
  const sess = typeof _trfSessione === 'function' ? _trfSessione(new Date()).k : '';
  if (sess !== 'Inverno ' + anno) return false;             // fuori dal mercato invernale di questa stagione: nessuna modifica
  const g = giocatoriDB.find(z => String(z.id) === String(gid));
  if (!g) return false;
  await caricaStipendiAnno();
  const righe = stipendiAnno.filter(r => r.anno === anno && String(r.giocatore_id) === String(gid));
  if (!righe.length || righe.some(r => r.pagato)) return false;      // non è nella finestra, oppure già pagato
  const eur = Math.round((parseFloat(g.stipendio) || 0) * 1e6);
  if (!eur) return false;
  // chi lo aveva all'inizio del mercato: se c'è già una riga "ceduto/svincolato a gennaio" è quella squadra, altrimenti chi lo cede ora
  const rigaOrig = righe.find(r => /ceduto|svincolato|a chi lo ha prestato|prestito a gennaio/.test(r.nome));
  const orig = rigaOrig ? rigaOrig.squadra_id : daId;
  const w = (String(orig || '') === String(aId || '')) ? null : { orig: orig || null, dest: aId || null };
  const quote = _stipQuote(eur, w, prestito);
  const nuove = quote.length ? quote : (aId ? [{ sq: aId, eur, nota: '' }] : []);
  const { error: eDel } = await sb.from('stipendi_anno').delete().eq('anno', anno).eq('pagato', false).eq('giocatore_id', String(gid));
  if (eDel) throw eDel;
  if (nuove.length) {
    const { error } = await sb.from('stipendi_anno').insert(nuove.map(c => ({
      anno, squadra_id: String(c.sq), tipo: 'calciatore', giocatore_id: String(g.id),
      nome: g.nome + (c.nota ? ' (' + c.nota + ')' : ''), stipendio: Math.round(c.eur), pagato: false
    })));
    if (error) throw error;
  }
  return true;
}

// Dopo un trasferimento: prestito = { pO, holder, prop } se è un prestito, altrimenti null
async function stipendiDopoTrasferimento(gid, daId, aId, prestito) {
  try { return await _stipRifaiGiocatore(gid, daId, aId, prestito); }
  catch (e) { console.warn('Stipendio dopo trasferimento:', e.message); showToast('⚠️ Trasferimento fatto, ma lo stipendio nella finestra va controllato a mano', 'error'); return false; }
}
// Dopo uno svincolo: paga metà solo chi lo ha lasciato
async function stipendiDopoSvincolo(gid, daId) {
  try { return await _stipRifaiGiocatore(gid, daId, null, null); }
  catch (e) { console.warn('Stipendio dopo svincolo:', e.message); return false; }
}

function _bilStipendiHtml(sq) {
  const chiusura = _bilAnnoChiusura();
  const anni = Array.from(new Set(stipendiAnno.map(r => r.anno).concat([0, 1, 2, 3, 4].map(n => chiusura + n)))).sort((a, b) => a - b);
  if (!bilAnnoSel || !anni.includes(bilAnnoSel)) bilAnnoSel = chiusura;
  const righe = stipendiAnno.filter(r => String(r.squadra_id) === String(sq.id) && r.anno === bilAnnoSel);
  const all = righe.filter(r => r.tipo === 'allenatore');
  const cal = righe.filter(r => r.tipo !== 'allenatore').sort((a, b) => b.stipendio - a.stipendio);
  const tot = righe.reduce((t, r) => t + (r.stipendio || 0), 0);
  const pagati = righe.length > 0 && righe.every(r => r.pagato);
  const ultimo = righe.reduce((m, r) => { const d = r.aggiornato_il ? new Date(r.aggiornato_il).getTime() : 0; return d > m ? d : m; }, 0);
  const riga = r => `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-top:1px solid var(--grigio-chiaro);font-size:13px">
      <span style="min-width:0;word-break:break-word">${_bilEsc(r.nome)}</span>
      <span style="display:flex;align-items:center;gap:10px"><span style="font-family:'Space Mono',monospace;font-weight:700;white-space:nowrap">${_bilM(r.stipendio || 0)}</span>${adminLoggato && !r.pagato ? `<button onclick="stipRimuovi(${r.id})" title="Togli" style="background:none;border:1px solid var(--grigio-chiaro);color:var(--rosso);border-radius:6px;width:28px;height:28px;cursor:pointer;font-size:14px">✕</button>` : ''}</span>
    </div>`;
  return `
    <div style="background:var(--grigio);border:1px solid var(--grigio-chiaro);border-radius:14px;padding:14px;margin-bottom:16px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <div style="font-family:'Bebas Neue',sans-serif;font-size:20px;letter-spacing:1px">👥 STIPENDI</div>
        ${righe.length ? (pagati
          ? `<span style="font-size:10px;padding:3px 10px;border-radius:999px;background:rgba(0,255,135,0.12);color:var(--verde);border:1px solid rgba(0,255,135,0.3)">✓ GIÀ PAGATI</span>`
          : `<span style="font-size:10px;padding:3px 10px;border-radius:999px;background:rgba(255,215,0,0.12);color:var(--oro);border:1px solid rgba(255,215,0,0.3)">DA PAGARE</span>`) : ''}
      </div>
      <div style="font-size:11px;color:var(--testo-dim);margin:4px 0 10px">Ultimo aggiornamento: ${ultimo ? new Date(ultimo).toLocaleDateString('it-IT') : 'mai'}</div>
      <select onchange="bilSelAnno(this.value)" style="width:100%;padding:8px;border-radius:8px;background:var(--grigio-scuro);color:var(--testo);border:1px solid var(--grigio-chiaro);font-size:13px">
        ${anni.map(a => `<option value="${a}" ${a === bilAnnoSel ? 'selected' : ''}>Rosa ${a - 1}</option>`).join('')}
      </select>
      ${adminLoggato ? `<div style="display:flex;gap:8px;margin:8px 0">
        <button onclick="apriLettoreStipendi()" style="flex:1;background:rgba(255,215,0,0.1);color:var(--oro);border:1px solid rgba(255,215,0,0.3);font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;padding:8px;border-radius:8px;cursor:pointer">📸 CARICA STIPENDI</button>
        <button onclick="apriChiManca()" style="flex:1;background:rgba(255,215,0,0.1);color:var(--oro);border:1px solid rgba(255,215,0,0.3);font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;padding:8px;border-radius:8px;cursor:pointer">🔍 CHI MANCA</button>
        <button onclick="svuotaStipendiAnno(bilAnnoSel)" style="flex:1;background:var(--grigio-scuro);color:var(--testo);border:1px solid var(--grigio-chiaro);font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;padding:8px;border-radius:8px;cursor:pointer">🗑 SVUOTA ROSA ${bilAnnoSel - 1}</button>
      </div>
      <button onclick="apriStipendioManuale()" style="width:100%;margin:0 0 8px;background:var(--grigio-scuro);color:var(--testo);border:1px solid var(--grigio-chiaro);font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;padding:8px;border-radius:8px;cursor:pointer">➕ AGGIUNGI STIPENDIO A MANO</button>` : ''}
      <div style="font-size:11px;color:var(--testo-dim);margin:6px 0 4px">Rosa e stipendi della stagione ${bilAnnoSel - 1}/${String(bilAnnoSel).slice(2)}: si pagano a fine stagione, prima del mercato estate ${bilAnnoSel} e prima di aprire il nuovo bilancio.</div>
      ${righe.length ? `
        <div style="font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;color:var(--oro);margin-top:10px">⚽ ALLENATORE</div>
        ${all.length ? all.map(riga).join('') : '<div style="font-size:12px;color:var(--testo-dim);padding:6px 0">Non inserito</div>'}
        <div style="font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;color:var(--oro);margin-top:12px">👕 CALCIATORI (${cal.length})</div>
        ${cal.map(riga).join('')}
        <div style="display:flex;justify-content:space-between;align-items:center;padding-top:12px;margin-top:6px;border-top:2px solid var(--grigio-chiaro)">
          <span style="font-family:'Bebas Neue',sans-serif;font-size:16px;letter-spacing:1px">TOTALE</span>
          <span style="font-family:'Space Mono',monospace;font-size:16px;font-weight:700;color:var(--rosso)">-${_bilM(tot)}</span>
        </div>` : '<div style="font-size:12px;color:var(--testo-dim);padding:12px 0">Nessuno stipendio caricato per questo anno.</div>'}
      ${adminLoggato ? (() => {
        const manc = _stipMancanti(bilAnnoSel)[String(sq.id)] || [];
        if (!manc.length) return '';
        return `<details open style="margin-top:12px;background:rgba(255,215,0,0.06);border:1px solid rgba(255,215,0,0.3);border-radius:10px;padding:0 10px">
          <summary style="cursor:pointer;padding:10px 0;font-size:13px;color:var(--oro)">⚠️ Senza stipendio (${manc.length})</summary>
          ${manc.map(g => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 0;border-top:1px solid var(--grigio-chiaro);font-size:13px"><span>${_bilEsc(g.nome)}</span><button onclick="apriStipendioManuale('${g.id}')" style="background:rgba(0,255,135,0.1);color:var(--verde);border:1px solid rgba(0,255,135,0.3);border-radius:6px;padding:5px 10px;cursor:pointer;font-size:12px">➕ stipendio</button></div>`).join('')}
        </details>`;
      })() : ''}
    </div>`;
}

// Un solo rigo per GIORNATA con la somma (verde o rossa); toccando si vedono i singoli movimenti.
// I movimenti senza giornata (rate, svincoli, manuali...) restano uno per uno.
function _bilGiorni(movs) {
  const gruppi = [], idx = {};
  movs.forEach(m => {
    const k = m.g ? 'G' + m.g : 'M' + gruppi.length;   // senza giornata: ogni movimento resta da solo
    if (idx[k] === undefined) { idx[k] = gruppi.length; gruppi.push({ k, g: m.g || null, data: m.d.toLocaleDateString('it-IT'), tot: 0, items: [] }); }
    gruppi[idx[k]].tot += m.v; gruppi[idx[k]].items.push(m);
  });
  return gruppi.map(g => {
    if (g.items.length === 1 && !g.g) return _bilRigaMov(g.items[0]);
    const col = g.tot >= 0 ? 'var(--verde)' : 'var(--rosso)';
    const titolo = g.g ? 'Giornata ' + g.g : g.data;
    const sotto = g.items.length + (g.items.length === 1 ? ' movimento' : ' movimenti') + (g.g ? ' · ' + g.data : '') + ' · tocca';
    return `
    <details class="bil-g" style="border-top:1px solid var(--grigio-chiaro)">
      <summary style="cursor:pointer;padding:9px 0;display:flex;justify-content:space-between;align-items:center;gap:6px">
        <span style="min-width:0"><span style="display:block;font-size:13px;font-weight:700">${titolo}</span><span style="display:block;font-size:10px;color:var(--testo-dim);margin-top:2px">${sotto}</span></span>
        <span style="font-family:'Space Mono',monospace;font-size:13px;font-weight:700;color:${col};white-space:nowrap">${_bilFm(g.tot)}</span>
      </summary>
      <div style="padding-left:8px;border-left:2px solid var(--grigio-chiaro);margin-bottom:6px">${g.items.map(_bilRigaMov).join('')}</div>
    </details>`;
  }).join('');
}

function disegnaBilancio() {
  const container = document.getElementById('bilancio-content');
  if (!container) return;
  const sq = squadreDB.find(s => s.id === bilSqSel);

  let html = `
    <style>.bil-g>summary{list-style:none}.bil-g>summary::-webkit-details-marker{display:none}</style>
    <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:16px">
      <div>
        <div class="page-title">💰 BILANCIO</div>
        <div class="page-sub">Stagione ${STAGIONE_CORRENTE}</div>
      </div>
      ${adminLoggato ? `<button onclick="apriAdminBilancio()" style="background:var(--oro);color:var(--nero);font-family:'Bebas Neue',sans-serif;font-size:15px;letter-spacing:1px;padding:10px 20px;border-radius:8px;border:none;cursor:pointer">⚙️ ADMIN BILANCIO</button>` : ''}
    </div>

    <div style="display:flex;gap:8px;overflow-x:auto;padding:2px 2px 12px;margin-bottom:4px;-webkit-overflow-scrolling:touch">
      ${squadreDB.map(s => {
        const sel = s.id === bilSqSel;
        const ico = s.logo_url
          ? `<img src="${s.logo_url}" style="width:20px;height:20px;object-fit:contain;border-radius:4px">`
          : `<div style="width:20px;height:20px;border-radius:4px;background:${s.avatar_bg || '#333'};display:flex;align-items:center;justify-content:center;font-size:10px">${s.avatar || '⚽'}</div>`;
        return `<button onclick="bilSelSquadra('${s.id}')" style="flex:0 0 auto;display:flex;align-items:center;gap:6px;padding:7px 12px;border-radius:999px;cursor:pointer;font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;white-space:nowrap;color:${sel ? 'var(--nero)' : 'var(--testo)'};background:${sel ? 'var(--oro)' : 'var(--grigio)'};border:1px solid ${sel ? 'var(--oro)' : 'var(--grigio-chiaro)'}">${ico}${_bilEsc(s.nome)}</button>`;
      }).join('')}
    </div>`;

  if (sq) {
    const budget = sq.budget || 0;
    const budgetColor = budget >= 0 ? 'var(--verde)' : 'var(--rosso)';

    // ----- RATE (colonna sinistra) -----
    const rateSq = rateMercato.filter(r => r.squadra_debitrice_id === sq.id || r.squadra_creditrice_id === sq.id);
    const mercati = {};
    rateSq.forEach(r => { const m = _bilMercato(r.data_scadenza); mercati[m.k] = m.o; });
    mercatiDB.forEach(m => { if (!(m.nome in mercati)) mercati[m.nome] = m.anno * 10 + (m.tipo === 'inverno' ? 1 : 2); });
    _bilProssimiMercati(2).forEach(k => { if (!(k in mercati)) { const an = parseInt(k.split(' ')[1], 10); mercati[k] = an * 10 + (k.startsWith('Inverno') ? 1 : 2); } });
    const chiavi = Object.keys(mercati).sort((a, b) => mercati[a] - mercati[b]);
    if (!bilMercatoSel || !chiavi.includes(bilMercatoSel)) {
      const prossimo = _bilProssimiMercati(1)[0];
      bilMercatoSel = chiavi.find(k => rateSq.some(r => !r.pagata && _bilMercato(r.data_scadenza).k === k)) || (chiavi.includes(prossimo) ? prossimo : null) || chiavi[chiavi.length - 1] || null;
    }
    const rateMer = rateSq.filter(r => _bilMercato(r.data_scadenza).k === bilMercatoSel)
      .sort((a, b) => new Date(a.data_scadenza) - new Date(b.data_scadenza));
    const totDaRicevere = rateSq.filter(r => !r.pagata && r.squadra_creditrice_id === sq.id).reduce((s, r) => s + r.importo, 0);
    const totDaPagare = rateSq.filter(r => !r.pagata && r.squadra_debitrice_id === sq.id).reduce((s, r) => s + r.importo, 0);

    const mercatoCreato = mercatiDB.find(m => m.nome === bilMercatoSel);
    const bonusMercatoHtml = (bilMercatoSel && bilMercatoSel !== 'Senza data') ? `
        <div style="padding:10px;background:var(--grigio-scuro);border-radius:10px;margin-bottom:8px;border-left:3px solid ${mercatoCreato ? 'var(--grigio-chiaro)' : 'var(--verde)'};${mercatoCreato ? 'opacity:0.75' : ''}">
          <div style="font-size:12px;font-weight:600">Bonus mercato</div>
          <div style="font-size:10px;color:var(--testo-dim);margin-top:2px">Per tutte le squadre</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:6px;flex-wrap:wrap">
            <div style="font-family:'Space Mono',monospace;font-size:13px;font-weight:700;color:var(--verde)">+${_bilM(BONUS_MERCATO)}</div>
            ${mercatoCreato
              ? `<span style="font-size:9px;padding:2px 8px;border-radius:999px;background:rgba(0,255,135,0.12);color:var(--verde);border:1px solid rgba(0,255,135,0.3);white-space:nowrap">✓ GIÀ ACCREDITATO</span>`
              : `<span style="font-size:9px;padding:2px 8px;border-radius:999px;background:rgba(255,215,0,0.12);color:var(--oro);border:1px solid rgba(255,215,0,0.3);white-space:nowrap">IN ARRIVO</span>`}
          </div>
        </div>` : '';
    const righeRate = rateMer.map(r => {
      const deb = r.squadra_debitrice_id === sq.id;
      const ctrl = squadreDB.find(s => s.id === (deb ? r.squadra_creditrice_id : r.squadra_debitrice_id));
      const col = deb ? 'var(--rosso)' : 'var(--verde)';
      const scad = r.data_scadenza ? new Date(r.data_scadenza).toLocaleDateString('it-IT') : '—';
      const badge = r.pagata
        ? `<span style="font-size:9px;padding:2px 8px;border-radius:999px;background:rgba(0,255,135,0.12);color:var(--verde);border:1px solid rgba(0,255,135,0.3);white-space:nowrap">✓ GIÀ PAGATA</span>`
        : `<span style="font-size:9px;padding:2px 8px;border-radius:999px;background:rgba(255,215,0,0.12);color:var(--oro);border:1px solid rgba(255,215,0,0.3);white-space:nowrap">${deb ? 'DA PAGARE' : 'DA RICEVERE'}</span>`;
      return `
        <div style="padding:10px;background:var(--grigio-scuro);border-radius:10px;margin-bottom:8px;border-left:3px solid ${r.pagata ? 'var(--grigio-chiaro)' : col};${r.pagata ? 'opacity:0.75' : ''}">
          <div style="font-size:12px;font-weight:600;line-height:1.3;word-break:break-word">${_bilEsc(r.descrizione || 'Rata mercato')}</div>
          <div style="font-size:10px;color:var(--testo-dim);margin-top:2px">${deb ? 'A' : 'Da'}: ${_bilEsc(ctrl ? ctrl.nome : '?')} · ${scad}</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:6px;flex-wrap:wrap">
            <div style="font-family:'Space Mono',monospace;font-size:13px;font-weight:700;color:${col}">${deb ? '-' : '+'}${_bilM(r.importo)}</div>
            ${badge}
          </div>
        </div>`;
    }).join('');

    // ----- MOVIMENTI (colonna destra) -----
    const mov = [];
    rateSq.filter(r => r.pagata && r.data_pagamento).forEach(r => {
      const deb = r.squadra_debitrice_id === sq.id;
      const ctrl = squadreDB.find(s => s.id === (deb ? r.squadra_creditrice_id : r.squadra_debitrice_id));
      mov.push({ d: new Date(r.data_pagamento), t: 'Rata: ' + (r.descrizione || 'Rata mercato') + (ctrl ? ' (' + (deb ? 'a ' : 'da ') + ctrl.nome + ')' : ''), v: deb ? -r.importo : r.importo });
    });
    movimentiBilancio.filter(m => String(m.squadra_id) === String(sq.id)).forEach(m => {
      mov.push({ d: new Date(m.created_at), t: m.descrizione, v: m.importo });
    });
    eventiSponsor.filter(e => String(e.squadra_id) === String(sq.id) && e.soldi).forEach(e => {
      mov.push({ d: new Date(e.created_at || Date.now()), t: (e.nome_sponsor || e.tipo_sponsor || 'Incasso') + (e.giornata ? ' · giornata ' + e.giornata : ''), v: e.soldi, g: e.giornata || null });
    });
    mov.sort((a, b) => (b.d - a.d) || ((b.g || 0) - (a.g || 0)));
    const limite = Date.now() - 30 * 86400000;
    const recenti = mov.filter(m => m.d.getTime() >= limite);
    const vecchi = mov.filter(m => m.d.getTime() < limite);

    let archivioHtml = '';
    if (bilArchivioAperto) {
      const gruppi = {};
      vecchi.forEach(m => { const k = m.d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }); (gruppi[k] = gruppi[k] || []).push(m); });
      archivioHtml = Object.keys(gruppi).length
        ? Object.keys(gruppi).map(k => `<div style="font-family:'Bebas Neue',sans-serif;font-size:13px;color:var(--oro);letter-spacing:1px;margin-top:12px;text-transform:uppercase">${k}</div>${_bilGiorni(gruppi[k])}`).join('')
        : '<div style="font-size:11px;color:var(--testo-dim);padding:8px 0">Archivio vuoto</div>';
    }

    html += `
      <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;margin-bottom:16px;align-items:start">

        <div style="background:var(--grigio);border:1px solid var(--grigio-chiaro);border-radius:14px;padding:12px;min-width:0">
          <div style="font-family:'Bebas Neue',sans-serif;font-size:16px;letter-spacing:1px;margin-bottom:8px">💳 RATE</div>
          ${chiavi.length ? `
            <select onchange="bilSelMercato(this.value)" style="width:100%;margin-bottom:10px;padding:8px;border-radius:8px;background:var(--grigio-scuro);color:var(--testo);border:1px solid var(--grigio-chiaro);font-size:12px">
              ${chiavi.map(k => `<option value="${_bilEsc(k)}" ${k === bilMercatoSel ? 'selected' : ''}>Mercato ${_bilEsc(k)}</option>`).join('')}
            </select>
            <div style="max-height:340px;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding-right:2px">${bonusMercatoHtml}${righeRate || '<div style="font-size:11px;color:var(--testo-dim)">Nessuna rata in questo mercato</div>'}</div>
          ` : '<div style="font-size:11px;color:var(--testo-dim)">Nessuna rata</div>'}
        </div>

        <div style="background:var(--grigio);border:1px solid var(--grigio-chiaro);border-radius:14px;padding:12px;min-width:0">
          <div style="background:linear-gradient(135deg,rgba(255,215,0,0.12),rgba(0,0,0,0));border:1px solid rgba(255,215,0,0.3);border-radius:10px;padding:10px;margin-bottom:12px">
            <div style="font-size:10px;color:var(--testo-dim);text-transform:uppercase;letter-spacing:1px;margin-bottom:4px">Budget attuale</div>
            <div style="font-family:'Space Mono',monospace;font-size:20px;font-weight:700;color:${budgetColor};white-space:nowrap">${_bilM(budget)}</div>
            <div style="font-size:9px;color:var(--testo-dim);margin-top:2px;white-space:nowrap">${fmtBudget(budget)}</div>
            <div style="font-size:10px;color:var(--testo-dim);margin-top:6px;line-height:1.5">
              Da ricevere: <span style="color:var(--verde)">+${_bilM(totDaRicevere)}</span><br>
              Da pagare: <span style="color:var(--rosso)">-${_bilM(totDaPagare)}</span>
            </div>
          </div>
          <div style="font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;color:var(--testo-dim)">ULTIMI MOVIMENTI · 30 GIORNI</div>
          <div style="max-height:260px;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding-right:2px">${recenti.length ? _bilGiorni(recenti) : '<div style="font-size:11px;color:var(--testo-dim);padding:8px 0">Nessun movimento nell\'ultimo mese</div>'}</div>
          <button onclick="bilToggleArchivio()" style="width:100%;margin-top:10px;background:var(--grigio-medio);color:var(--testo);font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;padding:8px;border-radius:8px;border:1px solid var(--grigio-chiaro);cursor:pointer">${bilArchivioAperto ? '✕ CHIUDI ARCHIVIO' : '📁 ARCHIVIO (' + vecchi.length + ')'}</button>
          ${archivioHtml ? `<div style="max-height:260px;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch">${archivioHtml}</div>` : ''}
        </div>
      </div>`;

    // FM in arrivo al nuovo bilancio (pending non erogati)
    const mieiPending = bilancePending.filter(p => p.squadra_id === sq.id && !p.erogato);
    if (mieiPending.length > 0) {
      const totPending = mieiPending.reduce((s, p) => s + p.importo, 0);
      html += `
        <div style="background:var(--grigio);border:1px solid rgba(0,255,135,0.2);border-radius:14px;padding:16px;margin-bottom:16px">
          <div style="font-family:'Bebas Neue',sans-serif;font-size:18px;color:var(--verde);letter-spacing:1px;margin-bottom:4px">📬 FM IN ARRIVO AL NUOVO BILANCIO</div>
          <div style="font-size:11px;color:var(--testo-dim);margin-bottom:12px">Verranno accreditati all'apertura del nuovo bilancio</div>
          ${mieiPending.map(p => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;background:var(--grigio-scuro);border-radius:8px;margin-bottom:6px">
              <div style="font-size:12px;color:var(--testo)">${_bilEsc(p.descrizione)}</div>
              <div style="font-family:'Space Mono',monospace;font-size:14px;font-weight:700;color:var(--verde)">+${_bilM(p.importo)}</div>
            </div>`).join('')}
          <div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px solid var(--grigio-chiaro);margin-top:6px">
            <div style="font-size:12px;color:var(--testo-dim)">Totale in arrivo</div>
            <div style="font-family:'Space Mono',monospace;font-size:18px;font-weight:700;color:var(--verde)">+${_bilM(totPending)}</div>
          </div>
        </div>`;
    }
  }

  if (sq) html += _bilStipendiHtml(sq);
  container.innerHTML = html;
}

function renderClassificaBudget() {
  const righe = [...squadreDB].sort((a, b) => (b.budget || 0) - (a.budget || 0));
  return `
    <div style="background:var(--grigio);border:1px solid var(--grigio-chiaro);border-radius:14px;overflow:hidden">
      <div style="padding:14px 16px;border-bottom:1px solid var(--grigio-chiaro)">
        <div style="font-family:'Bebas Neue',sans-serif;font-size:18px;letter-spacing:1px">💰 BUDGET SQUADRE</div>
      </div>
      ${righe.map((sq, i) => {
        const budget = sq.budget || 0;
        const budgetColor = budget >= 0 ? 'var(--verde)' : 'var(--rosso)';
        const maxBudget = Math.max(...squadreDB.map(s => Math.abs(s.budget || 0)));
        const pct = maxBudget > 0 ? Math.abs(budget) / maxBudget * 100 : 0;
        return `
          <div style="padding:12px 16px;border-bottom:1px solid var(--grigio-chiaro)${i===righe.length-1?';border-bottom:none':''}">
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px">
              ${sq.logo_url ? `<img src="${sq.logo_url}" style="width:24px;height:24px;object-fit:contain;border-radius:4px">` : `<div style="width:24px;height:24px;border-radius:4px;background:${sq.avatar_bg||'#333'};display:flex;align-items:center;justify-content:center;font-size:10px">${sq.avatar||'⚽'}</div>`}
              <div style="flex:1;font-size:13px;font-weight:600">${sq.nome}</div>
              <div style="font-family:'Space Mono',monospace;font-size:14px;font-weight:700;color:${budgetColor}">${fmtBudget(budget)}</div>
            </div>
            <div style="height:4px;background:var(--grigio-scuro);border-radius:2px;overflow:hidden">
              <div style="height:100%;width:${pct}%;background:${budgetColor};border-radius:2px;transition:width 0.3s"></div>
            </div>
          </div>`;
      }).join('')}
    </div>`;
}

// ===== ADMIN BILANCIO =====
function apriAdminBilancioRate() {
  // Apre la modal admin direttamente sul tab RATE
  apriAdminBilancio();
  // Aspetta che la modal sia aperta e poi switcha al tab rate
  setTimeout(() => {
    const btn = document.getElementById('tab-brate');
    if (btn) showAdminBilancioTab('rate', btn);
    // Apre subito il form nuova rata
    setTimeout(() => apriNuovaRata(), 50);
  }, 100);
}

function apriAdminBilancio() {
  if (!adminLoggato) return;
  document.getElementById('modal-bilancio-admin').classList.add('open');
  renderAdminBilancio();
}

async function renderAdminBilancio() {
  await caricaBilancioAdmin();
  const body = document.getElementById('bilancio-admin-body');
  body.innerHTML = `
    <div style="display:flex;gap:8px;margin-bottom:20px;flex-wrap:wrap">
      <button onclick="showAdminBilancioTab('nuovo',this)" id="tab-bnuovo" style="background:var(--oro);color:var(--nero);font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;padding:8px 16px;border-radius:8px;border:none;cursor:pointer">🆕 NUOVO BILANCIO</button>
      <button onclick="showAdminBilancioTab('pending',this)" id="tab-bpending" style="background:var(--grigio-medio);color:var(--testo);font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;padding:8px 16px;border-radius:8px;border:1px solid var(--grigio-chiaro);cursor:pointer">📬 FM PENDING</button>
      <button onclick="showAdminBilancioTab('rate',this)" id="tab-brate" style="background:var(--grigio-medio);color:var(--testo);font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;padding:8px 16px;border-radius:8px;border:1px solid var(--grigio-chiaro);cursor:pointer">💳 RATE</button>
      <button onclick="showAdminBilancioTab('manuale',this)" id="tab-bmanuale" style="background:var(--grigio-medio);color:var(--testo);font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;padding:8px 16px;border-radius:8px;border:1px solid var(--grigio-chiaro);cursor:pointer">✏️ MANUALE</button>
    </div>
    <div id="bilancio-admin-tab-content"></div>`;
  showAdminBilancioTab('nuovo', document.getElementById('tab-bnuovo'));
}

function showAdminBilancioTab(tab, btn) {
  ['tab-bnuovo','tab-bpending','tab-brate','tab-bmanuale'].forEach(id => {
    const b = document.getElementById(id);
    if (b) { b.style.background='var(--grigio-medio)'; b.style.color='var(--testo)'; b.style.border='1px solid var(--grigio-chiaro)'; }
  });
  btn.style.background='var(--oro)'; btn.style.color='var(--nero)'; btn.style.border='none';
  const c = document.getElementById('bilancio-admin-tab-content');
  if (tab==='nuovo') renderTabNuovoBilancio(c);
  else if (tab==='pending') renderTabPending(c);
  else if (tab==='rate') renderTabRate(c);
  else if (tab==='manuale') renderTabManuale(c);
}

// TAB NUOVO BILANCIO
async function renderTabNuovoBilancio(container) {
  // Calcola anteprima per ogni squadra
  const righe = await Promise.all(squadreDB.map(async sq => {
    // 1. FM Competizioni pending
    const fmComp = bilancePending
      .filter(p => p.squadra_id === sq.id && !p.erogato && p.tipo === 'competizione')
      .reduce((s, p) => s + p.importo, 0);

    // 2. Rendita museo
    const trofei = sq.trofei || [];
    const fmMuseo = calcolaRenditaMuseo(trofei);

    // 3. 50M fissi apertura
    const fmFissi = 50000000;

    // 4. Rate in scadenza (da pagare)
    const rateDebito = rateMercato
      .filter(r => r.squadra_debitrice_id === sq.id && !r.pagata)
      .reduce((s, r) => s + r.importo, 0);

    // 5. Rate in entrata
    const rateCredito = rateMercato
      .filter(r => r.squadra_creditrice_id === sq.id && !r.pagata)
      .reduce((s, r) => s + r.importo, 0);

    const totaleEntrate = fmComp + fmMuseo + fmFissi + rateCredito;
    const totaleUscite = rateDebito;
    const netto = totaleEntrate - totaleUscite;

    return { sq, fmComp, fmMuseo, fmFissi, rateDebito, rateCredito, netto };
  }));

  container.innerHTML = `
    <div style="background:rgba(255,215,0,0.06);border:1px solid rgba(255,215,0,0.2);border-radius:10px;padding:14px;margin-bottom:16px;font-size:12px;color:var(--testo-dim);line-height:1.7">
      ⚠️ <strong style="color:var(--oro)">Apertura Nuovo Bilancio (16 Giugno)</strong><br>
      Questa operazione accredita a ogni squadra: <strong style="color:var(--testo)">FM competizioni + rendita museo + rate in entrata</strong> (i 50M arrivano con il nuovo mercato) e addebita le rate in uscita. Prima toglie gli stipendi dell'anno che chiude, se caricati. Avanza automaticamente anche la stagione (da ${STAGIONE_CORRENTE} a ${prossimaStagione(STAGIONE_CORRENTE)}), usata ovunque nell'app. L'operazione è irreversibile.
    </div>

    <div style="display:flex;align-items:center;gap:8px;margin-bottom:16px;font-size:12px">
      <span style="color:var(--testo-dim)">Stagione attuale:</span>
      <input id="corr-stagione" class="form-input" style="width:100px;padding:6px 8px" value="${STAGIONE_CORRENTE}">
      <button onclick="correggiStagioneManuale()" style="background:var(--grigio-medio);color:var(--testo);border:1px solid var(--grigio-chiaro);font-size:11px;padding:6px 10px;border-radius:6px;cursor:pointer">✏️ Correggi</button>
    </div>

    <div style="font-family:'Bebas Neue',sans-serif;font-size:14px;color:var(--testo-dim);letter-spacing:1px;margin-bottom:10px">ANTEPRIMA PER SQUADRA</div>

    ${righe.map(r => `
      <div style="background:var(--grigio-scuro);border:1px solid var(--grigio-chiaro);border-radius:12px;padding:14px;margin-bottom:10px">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">
          ${r.sq.logo_url ? `<img src="${r.sq.logo_url}" style="width:24px;height:24px;object-fit:contain;border-radius:4px">` : ''}
          <div style="font-family:'Bebas Neue',sans-serif;font-size:16px;letter-spacing:1px">${r.sq.nome}</div>
          <div style="margin-left:auto;font-family:'Space Mono',monospace;font-size:14px;font-weight:700;color:${r.netto>=0?'var(--verde)':'var(--rosso)'}">
            ${r.netto >= 0 ? '+' : ''}${fmtBudget(r.netto)}
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;font-size:11px">
          <div style="color:var(--verde)">✅ 50M fissi</div>
          <div style="color:var(--verde);text-align:right">${fmtBudget(r.fmFissi)}</div>
          ${r.fmComp > 0 ? `<div style="color:var(--verde)">🏆 FM Competizioni</div><div style="color:var(--verde);text-align:right">+${fmtBudget(r.fmComp)}</div>` : ''}
          ${r.fmMuseo > 0 ? `<div style="color:var(--verde)">🏛️ Rendita Museo</div><div style="color:var(--verde);text-align:right">+${fmtBudget(r.fmMuseo)}</div>` : ''}
          ${r.rateCredito > 0 ? `<div style="color:var(--verde)">💵 Rate in entrata</div><div style="color:var(--verde);text-align:right">+${fmtBudget(r.rateCredito)}</div>` : ''}
          ${r.rateDebito > 0 ? `<div style="color:var(--rosso)">💸 Rate in uscita</div><div style="color:var(--rosso);text-align:right">-${fmtBudget(r.rateDebito)}</div>` : ''}
        </div>
      </div>`).join('')}

    <button onclick="apriNuovoBilancio()" style="background:var(--oro);color:var(--nero);font-family:'Bebas Neue',sans-serif;font-size:18px;letter-spacing:2px;padding:14px;border-radius:10px;border:none;cursor:pointer;width:100%;margin-top:8px">
      🆕 APRI NUOVO BILANCIO — ${prossimaStagione(STAGIONE_CORRENTE)}
    </button>`;
}

// Calcola rendita museo da trofei
function calcolaRenditaMuseo(trofei) {
  if (!trofei || trofei.length === 0) return 0;
  const valoriBase = {
    'campionato': 2500000, 'formula_1': 1800000, 'champions': 1500000,
    'coopmeiners': 1000000, 'talent_boy': 1000000, 'coppa_eroi': 1000000,
    'campionato_2': 800000, 'europa_league': 700000, 'coppa_crediti': 700000,
    'coppa_italia': 700000, 'coppa_tua': 600000, 'konami': 500000,
    'campionato_3': 300000, 'coppa_coglioni': 200000
  };

  // Raggruppa per competizione e calcola con moltiplicatori
  const perComp = {};
  trofei.forEach(t => {
    const compId = t.compId || t.comp_id;
    if (!perComp[compId]) perComp[compId] = [];
    perComp[compId].push(t);
  });

  let totale = 0;
  Object.entries(perComp).forEach(([compId, arr]) => {
    const base = valoriBase[compId] || 500000;
    const molt = getMolt(arr.length);
    totale += base * molt;
  });
  return totale;
}

// Correzione manuale della stagione (per errori, NON per il normale avanzamento
// a fine anno — quello è automatico con "Apri Nuovo Bilancio")
async function correggiStagioneManuale() {
  let val = document.getElementById('corr-stagione').value.trim();
  if (/^\d{4}\/\d{4}$/.test(val)) val = normalizzaStagione(val); // accetta anche "2025/2026" e lo converte
  if (!/^\d{4}\/\d{2}$/.test(val)) { showToast('❌ Formato non valido, usa es. 2025/26','error'); return; }
  if (!confirm(`Correggere manualmente la stagione a ${val}?\nVerrà usata subito ovunque nell'app (bilancio, competizioni, risiko, storia giocatori).`)) return;
  try {
    await sb.from('impostazioni').update({ stagione_corrente: val }).eq('id', 1);
    STAGIONE_CORRENTE = val;
    showToast(`✅ Stagione corretta a ${val}`);
    renderAdminBilancio();
  } catch(e) { showToast('❌ Errore: '+e.message,'error'); }
}

// Esegui apertura nuovo bilancio
async function apriNuovoBilancio() {
  await caricaStipendiAnno();
  const annoChiusura = _bilAnnoChiusura();
  const stipDaPagare = stipendiAnno.filter(r => r.anno === annoChiusura && !r.pagato);
  const sqConStip = new Set(stipDaPagare.map(r => String(r.squadra_id))).size;
  const totStip = stipDaPagare.reduce((t, r) => t + (r.stipendio || 0), 0);
  const avvisoStip = stipDaPagare.length
    ? `\n\n💼 Prima verranno tolti gli stipendi della Rosa ${annoChiusura - 1}: ${sqConStip} squadre su ${squadreDB.length}, totale ${fmtBudget(totStip)}.`
    : `\n\n⚠️ ATTENZIONE: nessuno stipendio della Rosa ${annoChiusura - 1} caricato. Non verrà tolto niente.`;
  if (!confirm(`⚠️ APERTURA NUOVO BILANCIO ${prossimaStagione(STAGIONE_CORRENTE)}\n\nQuesta operazione è IRREVERSIBILE.${avvisoStip}\n\nConfermi di voler procedere?`)) return;

  const body = document.getElementById('bilancio-admin-tab-content');
  body.innerHTML = '<div class="loading"><div class="loading-spinner"></div>Apertura bilancio in corso...</div>';

  let errori = 0;
  let ok = 0;
  const negativi = [];
  // Alle rate si applicano solo quelle già scadute: le rate future (fino a 7 mercati) restano dov'erano
  const limiteRate = new Date(); limiteRate.setHours(23, 59, 59, 999);
  const rateScadute = r => !r.pagata && r.data_scadenza && new Date(r.data_scadenza) <= limiteRate;

  for (const sq of squadreDB) {
    try {
      let nuovoBudget = sq.budget || 0;

      // 0. Stipendi dell'anno che chiude (si pagano prima di aprire il nuovo bilancio)
      const stipSq = stipDaPagare.filter(r => String(r.squadra_id) === String(sq.id));
      const totStipSq = stipSq.reduce((t, r) => t + (r.stipendio || 0), 0);
      if (totStipSq > 0) {
        await registraMovimento(sq.id, `Stipendi rosa ${annoChiusura - 1}`, -totStipSq, nuovoBudget);
        nuovoBudget -= totStipSq;
        const adesso = new Date().toISOString();
        const { error: errSt } = await sb.from('stipendi_anno').update({ pagato: true, data_pagamento: adesso })
          .eq('anno', annoChiusura).eq('squadra_id', sq.id).eq('pagato', false);
        if (errSt) throw errSt;
        stipSq.forEach(r => { r.pagato = true; r.data_pagamento = adesso; });
      }

      // (i 50M non si danno più qui: arrivano con il nuovo mercato)

      // 2. FM competizioni pending
      const pendingComp = bilancePending.filter(p => p.squadra_id === sq.id && !p.erogato);
      for (const p of pendingComp) {
        registraMovimento(sq.id, p.descrizione || 'FM competizione', p.importo, nuovoBudget);
        nuovoBudget += p.importo;
        await sb.from('bilancio_pending').update({ erogato: true, data_erogazione: new Date().toISOString() }).eq('id', p.id);
        p.erogato = true;
      }

      // 3. Rendita museo
      const fmMuseo = calcolaRenditaMuseo(sq.trofei || []);
      if (fmMuseo > 0) { registraMovimento(sq.id, 'Rendita museo', fmMuseo, nuovoBudget); nuovoBudget += fmMuseo; }

      // 4. Rate in entrata (pagate)
      const rateIn = rateMercato.filter(r => r.squadra_creditrice_id === sq.id && rateScadute(r));
      for (const r of rateIn) {
        nuovoBudget += r.importo;
      }

      // 5. Rate in uscita
      const rateOut = rateMercato.filter(r => r.squadra_debitrice_id === sq.id && rateScadute(r));
      for (const r of rateOut) {
        nuovoBudget -= r.importo;
      }

      // Aggiorna budget squadra
      await sb.from('squadre').update({ budget: nuovoBudget }).eq('id', sq.id);
      const idx = squadreDB.findIndex(s => s.id === sq.id);
      if (idx >= 0) squadreDB[idx].budget = nuovoBudget;
      if (nuovoBudget < 0) negativi.push(sq.nome + ': ' + fmtBudget(nuovoBudget));
      ok++;
    } catch(e) {
      console.error('Errore per squadra', sq.nome, e);
      errori++;
    }
  }

  // Marca tutte le rate come pagate
  try {
    // Segna come pagate solo le rate già scadute (le stesse appena applicate ai budget)
    const rateDaPagare = rateMercato.filter(rateScadute);
    for (const r of rateDaPagare) {
      await sb.from('rate_mercato').update({ pagata: true, data_pagamento: new Date().toISOString() }).eq('id', r.id);
      r.pagata = true; r.data_pagamento = new Date().toISOString();
    }
  } catch(e) { console.error('Errore mark rate:', e); }

  // Azzera lo stato "promosso": con la nuova stagione lo slot aggiuntivo decade,
  // il giocatore torna un giocatore normale della lista in cui si trova.
  try {
    const promossi = giocatoriDB.filter(g => g.promosso);
    if (promossi.length > 0) {
      await sb.from('giocatori').update({ promosso: false }).eq('promosso', true);
      promossi.forEach(g => { g.promosso = false; });
    }
  } catch(e) { console.error('Errore reset promossi:', e); }

  // Avanza la stagione corrente (unificata per bilancio, competizioni, risiko, storico giocatori)
  const nuovaStagione = prossimaStagione(STAGIONE_CORRENTE);
  try {
    await sb.from('impostazioni').update({ stagione_corrente: nuovaStagione }).eq('id', 1);
    STAGIONE_CORRENTE = nuovaStagione;
  } catch(e) { console.error('Errore aggiornamento stagione:', e); }

  if (negativi.length) alert('⚠️ Chiudono in negativo (penalità):\n\n' + negativi.join('\n'));
  showToast(`✅ Bilancio aperto! ${ok} squadre aggiornate${errori > 0 ? ' ('+errori+' errori)' : ''} • Stagione ${STAGIONE_CORRENTE}`);
  await renderAdminBilancio();
}

// TAB PENDING
function renderTabPending(container) {
  const nonErogati = bilancePending.filter(p => !p.erogato);
  const erogati = bilancePending.filter(p => p.erogato);

  container.innerHTML = `
    <div style="font-family:'Bebas Neue',sans-serif;font-size:14px;color:var(--testo-dim);letter-spacing:1px;margin-bottom:10px">FM DA EROGARE (${nonErogati.length})</div>
    ${nonErogati.length === 0 ? '<div style="color:var(--testo-dim);font-size:13px;padding:10px 0">Nessun FM in attesa</div>' :
    nonErogati.map(p => {
      const sq = squadreDB.find(s => s.id === p.squadra_id);
      return `
        <div style="display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--grigio-scuro);border-radius:8px;margin-bottom:6px;border-left:2px solid var(--verde)">
          <div style="flex:1">
            <div style="font-size:12px;font-weight:600">${sq?.nome || '?'}</div>
            <div style="font-size:11px;color:var(--testo-dim)">${p.descrizione}</div>
            <div style="font-size:10px;color:var(--testo-dim)">${new Date(p.created_at).toLocaleDateString('it-IT')}</div>
          </div>
          <div style="font-family:'Space Mono',monospace;font-size:14px;font-weight:700;color:var(--verde)">+${fmtBudget(p.importo)}</div>
          <button onclick="eliminaPending(${p.id})" style="background:rgba(255,68,68,0.1);color:var(--rosso);border:1px solid rgba(255,68,68,0.3);font-size:10px;padding:4px 8px;border-radius:5px;cursor:pointer">🗑️</button>
        </div>`;
    }).join('')}

    <div style="font-family:'Bebas Neue',sans-serif;font-size:14px;color:var(--testo-dim);letter-spacing:1px;margin-top:16px;margin-bottom:10px">GIÀ EROGATI (${erogati.length})</div>
    ${erogati.slice(0, 20).map(p => {
      const sq = squadreDB.find(s => s.id === p.squadra_id);
      return `
        <div style="display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--grigio-scuro);border-radius:8px;margin-bottom:6px;opacity:0.5;border-left:2px solid var(--testo-dim)">
          <div style="flex:1">
            <div style="font-size:12px;font-weight:600">${sq?.nome || '?'}</div>
            <div style="font-size:11px;color:var(--testo-dim)">${p.descrizione}</div>
          </div>
          <div style="font-family:'Space Mono',monospace;font-size:13px;color:var(--testo-dim)">+${fmtBudget(p.importo)}</div>
          <div style="font-size:10px;color:var(--verde)">✅</div>
        </div>`;
    }).join('')}`;
}

async function eliminaPending(id) {
  if (!confirm('Eliminare questo FM pending?')) return;
  try {
    await sb.from('bilancio_pending').delete().eq('id', id);
    bilancePending = bilancePending.filter(p => p.id !== id);
    showToast('🗑️ Eliminato');
    renderTabPending(document.getElementById('bilancio-admin-tab-content'));
  } catch(e) { showToast('❌ '+e.message,'error'); }
}

// TAB RATE
function renderTabRate(container) {
  const nonPagate = rateMercato.filter(r => !r.pagata).sort((a,b) => new Date(a.data_scadenza)-new Date(b.data_scadenza));
  const pagate = rateMercato.filter(r => r.pagata);

  container.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:8px">
      <div style="font-family:'Bebas Neue',sans-serif;font-size:14px;color:var(--testo-dim);letter-spacing:1px">RATE IN SOSPESO (${nonPagate.length})</div>
      <button onclick="apriAdminBilancioRate()" style="background:var(--verde);color:var(--nero);font-family:'Bebas Neue',sans-serif;font-size:13px;letter-spacing:1px;padding:6px 14px;border-radius:8px;border:none;cursor:pointer">+ NUOVA RATA</button>
    </div>
    ${adminLoggato ? `<button onclick="apriNuovoMercato()" style="width:100%;margin-bottom:8px;background:rgba(0,255,135,0.1);color:var(--verde);border:1px solid rgba(0,255,135,0.3);font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;padding:8px;border-radius:8px;cursor:pointer">➕ NUOVO MERCATO (+50M a tutte le squadre)</button>` : ''}
    ${adminLoggato ? `<button onclick="importaVecchieRate()" style="width:100%;margin-bottom:12px;background:rgba(255,215,0,0.1);color:var(--oro);border:1px solid rgba(255,215,0,0.3);font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px;padding:8px;border-radius:8px;cursor:pointer">📥 IMPORTA VECCHIE RATE (dalle trattative)</button>` : ''}
    <div id="form-nuova-rata" style="display:none;background:var(--grigio-scuro);border-radius:10px;padding:14px;margin-bottom:14px"></div>

    ${nonPagate.length === 0 ? '<div style="color:var(--testo-dim);font-size:13px;margin-bottom:16px">Nessuna rata in sospeso</div>' :
    nonPagate.map(r => {
      const sqDeb = squadreDB.find(s => s.id === r.squadra_debitrice_id);
      const sqCred = squadreDB.find(s => s.id === r.squadra_creditrice_id);
      const scad = new Date(r.data_scadenza);
      const oggi = new Date();
      const diff = Math.ceil((scad - oggi) / (1000*60*60*24));
      const scadColor = diff < 0 ? 'var(--rosso)' : diff <= 7 ? 'var(--oro)' : 'var(--testo-dim)';
      return `
        <div style="padding:12px;background:var(--grigio-scuro);border-radius:10px;margin-bottom:8px;border-left:3px solid ${scadColor}">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
            <div style="font-size:12px;font-weight:600">${r.descrizione || 'Rata mercato'}</div>
            <div style="font-family:'Space Mono',monospace;font-size:14px;font-weight:700;color:var(--oro)">${fmtBudget(r.importo)}</div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--testo-dim)">
            <div>Da: <span style="color:var(--rosso)">${sqDeb?.nome||'?'}</span> → A: <span style="color:var(--verde)">${sqCred?.nome||'?'}</span></div>
            <div style="color:${scadColor}">${scad.toLocaleDateString('it-IT')} ${diff<0?'⚠️ SCADUTA':diff===0?'⚠️ OGGI':'('+diff+'gg)'}</div>
          </div>
          <div style="display:flex;gap:6px;margin-top:8px">
            <button onclick="pagaRata(${r.id})" style="flex:1;background:rgba(0,255,135,0.1);color:var(--verde);border:1px solid rgba(0,255,135,0.3);font-family:'Bebas Neue',sans-serif;font-size:12px;padding:5px;border-radius:6px;cursor:pointer">✅ PAGA ORA</button>
            <button onclick="eliminaRata(${r.id})" style="background:rgba(255,68,68,0.1);color:var(--rosso);border:1px solid rgba(255,68,68,0.3);font-size:11px;padding:5px 10px;border-radius:6px;cursor:pointer">🗑️</button>
          </div>
        </div>`;
    }).join('')}

    <div style="font-family:'Bebas Neue',sans-serif;font-size:14px;color:var(--testo-dim);letter-spacing:1px;margin-top:16px;margin-bottom:10px">PAGATE (${pagate.length})</div>
    ${pagate.slice(0,10).map(r => {
      const sqDeb = squadreDB.find(s => s.id === r.squadra_debitrice_id);
      const sqCred = squadreDB.find(s => s.id === r.squadra_creditrice_id);
      return `
        <div style="display:flex;align-items:center;gap:10px;padding:10px;background:var(--grigio-scuro);border-radius:8px;margin-bottom:6px;opacity:0.5">
          <div style="flex:1;font-size:12px">${r.descrizione || 'Rata'} — ${sqDeb?.nome||'?'} → ${sqCred?.nome||'?'}</div>
          <div style="font-size:12px;color:var(--verde)">${fmtBudget(r.importo)} ✅</div>
        </div>`;
    }).join('')}`;
}

// ===== NUOVO MERCATO: ogni sessione dà 50M a tutte le squadre =====
function _bilModal(id, titolo, bodyId) {
  let m = document.getElementById(id);
  if (!m) {
    m = document.createElement('div'); m.className = 'modal-overlay'; m.id = id;
    m.setAttribute('onclick', `closeModal('${id}',event)`);
    m.innerHTML = `<div class="modal" style="border-color:var(--oro);max-width:480px">
      <div class="modal-header"><div class="modal-title" style="color:var(--oro)">${titolo}</div>
      <button class="modal-close" onclick="document.getElementById('${id}').classList.remove('open')">×</button></div>
      <div style="padding:16px" id="${bodyId}"></div></div>`;
    document.body.appendChild(m);
  }
  return m;
}

function apriNuovoMercato() {
  if (!adminLoggato) return;
  const m = _bilModal('modal-nuovo-mercato', '➕ NUOVO MERCATO', 'nuovo-mercato-body');
  const prossimo = _bilProssimiMercati(1)[0] || 'Inverno ' + (new Date().getFullYear() + 1);
  const stile = "width:100%;padding:10px;border-radius:8px;background:var(--grigio-scuro);color:var(--testo);border:1px solid var(--grigio-chiaro);font-size:14px;margin-bottom:10px";
  document.getElementById('nuovo-mercato-body').innerHTML = `
    <div style="font-size:13px;color:var(--testo-dim);line-height:1.5;margin-bottom:12px">Crea la sessione di mercato e accredita <b>${_bilM(BONUS_MERCATO)}</b> a tutte le ${squadreDB.length} squadre. Ogni mercato si può creare una volta sola.</div>
    <select id="nm-tipo" style="${stile}"><option value="inverno" ${prossimo.startsWith('Inverno') ? 'selected' : ''}>Invernale (1 gennaio - 2 febbraio)</option><option value="estate" ${prossimo.startsWith('Estate') ? 'selected' : ''}>Estivo (1 luglio - 1 settembre)</option></select>
    <input id="nm-anno" type="number" value="${prossimo.split(' ')[1]}" style="${stile}">
    <button onclick="creaMercato()" style="width:100%;background:var(--oro);color:var(--nero);font-family:'Bebas Neue',sans-serif;font-size:18px;letter-spacing:1px;padding:12px;border-radius:10px;border:none;cursor:pointer">CREA E ACCREDITA</button>`;
  m.classList.add('open');
}

async function creaMercato() {
  if (!adminLoggato) return;
  const tipo = document.getElementById('nm-tipo').value;
  const anno = parseInt(document.getElementById('nm-anno').value, 10);
  if (!anno || anno < 2026 || anno > 2040) { showToast('❌ Anno non valido', 'error'); return; }
  const nome = (tipo === 'inverno' ? 'Inverno ' : 'Estate ') + anno;
  if (mercatiDB.some(m => m.nome === nome)) { showToast('⚠️ Il Mercato ' + nome + ' è già stato creato', 'error'); return; }
  if (!confirm(`Creo il Mercato ${nome} e accredito ${_bilM(BONUS_MERCATO)} a ${squadreDB.length} squadre?\n\nSi fa una volta sola.`)) return;
  // prima si segna il mercato (nome unico): se qualcuno lo ha già creato, ci si ferma e non si paga due volte
  const { error: eIns } = await sb.from('mercati').insert({ nome, tipo, anno });
  if (eIns) { showToast(/duplicate|unique|23505/i.test(eIns.message || '') ? '⚠️ Mercato già creato' : '❌ ' + eIns.message, 'error'); return; }
  const falliti = [];
  for (const sq of squadreDB) {
    const prima = sq.budget || 0;
    const { error } = await sb.from('squadre').update({ budget: prima + BONUS_MERCATO }).eq('id', sq.id);
    if (error) { falliti.push(sq.nome); continue; }
    sq.budget = prima + BONUS_MERCATO;
    await registraMovimento(sq.id, 'Bonus Mercato ' + nome, BONUS_MERCATO, prima);
  }
  document.getElementById('modal-nuovo-mercato').classList.remove('open');
  await renderBilancio();
  if (falliti.length) alert('⚠️ Mercato creato, ma i 50M NON sono arrivati a:\n' + falliti.join('\n') + '\n\nDaglieli con un movimento manuale.');
  else showToast(`✅ Mercato ${nome} creato: ${_bilM(BONUS_MERCATO)} a ${squadreDB.length} squadre`);
}

// Una volta sola: copia nel nuovo bilancio le rate NON pagate rimaste dentro le vecchie trattative.
// Salta da sola quelle già presenti e mostra l'elenco prima di fare qualsiasi cosa.
async function importaVecchieRate() {
  if (!adminLoggato) return;
  const { data: tr, error } = await sb.from('trattative').select('*');
  if (error) { showToast('❌ ' + error.message, 'error'); return; }
  const daImportare = [], giaPresenti = [], daFareAMano = [];
  const stessa = (a, b) => String(a.squadra_debitrice_id) === String(b.squadra_debitrice_id) && String(a.squadra_creditrice_id) === String(b.squadra_creditrice_id) && Number(a.importo) === Number(b.importo) && String(a.data_scadenza).slice(0, 10) === String(b.data_scadenza).slice(0, 10);
  (tr || []).forEach(t => {
    if (t.stato === 'rifiutata' || !Array.isArray(t.rate)) return;
    const paga = t.squadra_offerente_id || t.squadra_cedente_id;
    const incassa = t.squadra_ricevente_id || t.squadra_acquirente_id;
    const g = giocatoriDB.find(x => String(x.id) === String(t.giocatore_id));
    const nome = (g && g.nome) || t.giocatore_nome || t.tipo || 'Trattativa';
    t.rate.forEach((r, i) => {
      const imp = parseFloat(r.importo);
      if (r.pagata || r.importata || !r.data || !(imp > 0)) return;
      if (!paga || !incassa) { daFareAMano.push(`${nome} (${r.data}, ${fmtBudget(imp)})`); return; }
      const riga = { descrizione: `Rata: ${nome}`, squadra_debitrice_id: paga, squadra_creditrice_id: incassa, importo: imp, data_scadenza: r.data, pagata: false, stagione: STAGIONE_CORRENTE, trattativa_id: String(t.id) };
      if (rateMercato.some(x => !x.pagata && stessa(x, riga)) || daImportare.some(x => stessa(x.riga, riga))) giaPresenti.push(riga);
      else daImportare.push({ riga, tid: t.id, idx: i });
    });
  });
  const nomeSq = id => (squadreDB.find(s => String(s.id) === String(id)) || {}).nome || '?';
  let msg = `Rate da importare: ${daImportare.length}\nGià presenti nel bilancio (saltate): ${giaPresenti.length}`;
  if (daImportare.length) msg += '\n\n' + daImportare.map(x => `• ${x.riga.descrizione}: ${nomeSq(x.riga.squadra_debitrice_id)} → ${nomeSq(x.riga.squadra_creditrice_id)}, ${fmtBudget(x.riga.importo)}, ${x.riga.data_scadenza}`).join('\n');
  if (daFareAMano.length) msg += '\n\nDa inserire a mano (manca una squadra):\n' + daFareAMano.map(x => '• ' + x).join('\n');
  if (!daImportare.length) { alert(msg); return; }
  if (!confirm(msg + '\n\nImporto?')) return;
  let res = await sb.from('rate_mercato').insert(daImportare.map(x => x.riga)).select();
  if (res.error) res = await sb.from('rate_mercato').insert(daImportare.map(x => { const { trattativa_id, ...r } = x.riga; return r; })).select();
  if (res.error) { showToast('❌ Importazione non riuscita: ' + res.error.message, 'error'); return; }
  (res.data || []).forEach(x => rateMercato.push(x));
  // segna le rate vecchie come importate, così non si ripetono
  const perT = {};
  daImportare.forEach(x => { (perT[x.tid] = perT[x.tid] || []).push(x.idx); });
  for (const tid of Object.keys(perT)) {
    const t = (tr || []).find(z => String(z.id) === String(tid));
    const nuove = t.rate.map((r, i) => perT[tid].includes(i) ? { ...r, importata: true } : r);
    await sb.from('trattative').update({ rate: nuove }).eq('id', t.id);
  }
  showToast(`✅ ${(res.data || []).length} rate importate`);
  renderAdminBilancio();
}

function apriNuovaRata() {
  let form = document.getElementById('form-nuova-rata');
  if (!form) {
    // Crealo al volo nel tab content
    const parent = document.getElementById('bilancio-admin-tab-content');
    if (!parent) return;
    form = document.createElement('div');
    form.id = 'form-nuova-rata';
    form.style.cssText = 'background:var(--grigio-scuro);border-radius:10px;padding:14px;margin-bottom:14px;display:none';
    parent.insertBefore(form, parent.firstChild);
  }
  if (form.style.display === 'block') { form.style.display = 'none'; return; }
  form.innerHTML = `
    <div style="font-family:'Bebas Neue',sans-serif;font-size:16px;color:var(--verde);letter-spacing:1px;margin-bottom:12px">➕ NUOVA RATA</div>
    <div class="form-group">
      <label class="form-label">Descrizione</label>
      <input id="rata-desc" class="form-input" type="text" placeholder="es. Rata acquisto Mbappé - 2ª tranche">
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="form-group">
        <label class="form-label">Squadra Debitrice (paga)</label>
        <select id="rata-deb" class="form-select">${squadreDB.map(s=>`<option value="${s.id}">${s.nome}</option>`).join('')}</select>
      </div>
      <div class="form-group">
        <label class="form-label">Squadra Creditrice (riceve)</label>
        <select id="rata-cred" class="form-select">${squadreDB.map(s=>`<option value="${s.id}">${s.nome}</option>`).join('')}</select>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="form-group">
        <label class="form-label">Importo (FM) es. 5M, 1.5M</label>
        <input id="rata-importo" class="form-input" type="text" placeholder="Es. 5M o 1.5M">
      </div>
      <div class="form-group">
        <label class="form-label">Data Scadenza</label>
        <input id="rata-scad" class="form-input" type="date">
      </div>
    </div>
    <button onclick="salvaRata()" style="background:var(--verde);color:var(--nero);font-family:'Bebas Neue',sans-serif;font-size:16px;letter-spacing:1px;padding:10px;border-radius:8px;border:none;cursor:pointer;width:100%;margin-top:4px">💾 SALVA RATA</button>`;
  form.style.display = 'block';
}

async function salvaRata() {
  const desc = document.getElementById('rata-desc').value.trim();
  const debId = document.getElementById('rata-deb').value;
  const credId = document.getElementById('rata-cred').value;
  const importo = parseFM(document.getElementById('rata-importo').value);
  const scad = document.getElementById('rata-scad').value;
  if (!desc || !debId || !credId || !importo || !scad) { showToast('❌ Compila tutti i campi','error'); return; }
  if (debId === credId) { showToast('❌ Le due squadre devono essere diverse','error'); return; }
  try {
    const { data, error } = await sb.from('rate_mercato').insert({
      descrizione: desc, squadra_debitrice_id: debId, squadra_creditrice_id: credId,
      importo, data_scadenza: scad, pagata: false, stagione: STAGIONE_CORRENTE
    }).select().single();
    if (error) throw error;
    rateMercato.push(data);
    showToast('✅ Rata salvata!');
    const fform=document.getElementById('form-nuova-rata'); if(fform) fform.style.display='none';
    renderTabRate(document.getElementById('bilancio-admin-tab-content'));
  } catch(e) { showToast('❌ '+e.message,'error'); }
}

async function pagaRata(id) {
  const r = rateMercato.find(x => x.id === id);
  if (!r) return;
  if (!confirm(`Pagare ${fmtBudget(r.importo)} da ${squadreDB.find(s=>s.id===r.squadra_debitrice_id)?.nome} a ${squadreDB.find(s=>s.id===r.squadra_creditrice_id)?.nome}?`)) return;
  try {
    // Debit squadra debitrice
    const sqDeb = squadreDB.find(s => s.id === r.squadra_debitrice_id);
    const sqCred = squadreDB.find(s => s.id === r.squadra_creditrice_id);
    if (sqDeb) {
      const nb = (sqDeb.budget||0) - r.importo;
      await sb.from('squadre').update({ budget: nb }).eq('id', sqDeb.id);
      sqDeb.budget = nb;
    }
    if (sqCred) {
      const nb = (sqCred.budget||0) + r.importo;
      await sb.from('squadre').update({ budget: nb }).eq('id', sqCred.id);
      sqCred.budget = nb;
    }
    await sb.from('rate_mercato').update({ pagata: true, data_pagamento: new Date().toISOString() }).eq('id', id);
    const idx = rateMercato.findIndex(x => x.id === id);
    if (idx >= 0) { rateMercato[idx].pagata = true; }
    showToast('✅ Rata pagata!');
    renderTabRate(document.getElementById('bilancio-admin-tab-content'));
  } catch(e) { showToast('❌ '+e.message,'error'); }
}

async function eliminaRata(id) {
  if (!confirm('Eliminare questa rata?')) return;
  try {
    await sb.from('rate_mercato').delete().eq('id', id);
    rateMercato = rateMercato.filter(r => r.id !== id);
    showToast('🗑️ Eliminata');
    renderTabRate(document.getElementById('bilancio-admin-tab-content'));
  } catch(e) { showToast('❌ '+e.message,'error'); }
}

// TAB MANUALE — accredita/addebita manualmente
function renderTabManuale(container) {
  container.innerHTML = `
    <div style="font-family:'Bebas Neue',sans-serif;font-size:16px;color:var(--oro);letter-spacing:1px;margin-bottom:14px">✏️ MOVIMENTO MANUALE</div>
    <div class="form-group">
      <label class="form-label">Squadra</label>
      <select id="man-sq" class="form-select">${squadreDB.map(s=>`<option value="${s.id}">${s.nome}</option>`).join('')}</select>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="form-group">
        <label class="form-label">Tipo</label>
        <select id="man-tipo" class="form-select">
          <option value="entrata">➕ Entrata</option>
          <option value="uscita">➖ Uscita</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Importo (FM) es. 5M, 1.5M</label>
        <input id="man-importo" class="form-input" type="text" placeholder="Es. 5M o 1.5M">
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Descrizione</label>
      <input id="man-desc" class="form-input" type="text" placeholder="es. Premio giornata più alta">
    </div>
    <label style="display:flex;align-items:center;gap:8px;font-size:13px;color:var(--testo);margin-bottom:16px;cursor:pointer">
      <input type="checkbox" id="man-immediato" checked style="width:16px;height:16px"> Accredita subito (non aspettare nuovo bilancio)
    </label>
    <button onclick="salvaMovimentoManuale()" style="background:var(--oro);color:var(--nero);font-family:'Bebas Neue',sans-serif;font-size:16px;letter-spacing:1px;padding:12px;border-radius:8px;border:none;cursor:pointer;width:100%">💾 APPLICA MOVIMENTO</button>`;
}

async function salvaMovimentoManuale() {
  const sqId = document.getElementById('man-sq').value;
  const tipo = document.getElementById('man-tipo').value;
  const importo = parseFM(document.getElementById('man-importo').value);
  const desc = document.getElementById('man-desc').value.trim();
  const immediato = document.getElementById('man-immediato').checked;
  if (!sqId || !importo || !desc) { showToast('❌ Compila tutti i campi','error'); return; }
  const delta = tipo === 'entrata' ? importo : -importo;
  try {
    if (immediato) {
      const sq = squadreDB.find(s => s.id === sqId);
      if (!sq) return;
      const nuovoBudget = (sq.budget || 0) + delta;
      await sb.from('squadre').update({ budget: nuovoBudget }).eq('id', sqId);
      const idx = squadreDB.findIndex(s => s.id === sqId);
      if (idx >= 0) squadreDB[idx].budget = nuovoBudget;
      registraMovimento(sqId, desc, delta, nuovoBudget - delta);
      showToast(`✅ ${delta>0?'+':''}${fmtBudget(delta)} applicato a ${sq.nome}`);
    } else {
      const { data, error } = await sb.from('bilancio_pending').insert({
        squadra_id: sqId, importo: delta, tipo: 'manuale',
        descrizione: desc, stagione: STAGIONE_CORRENTE, erogato: false
      }).select().single();
      if (error) throw error;
      bilancePending.push(data);
      showToast('✅ Aggiunto ai FM pending per il nuovo bilancio');
    }
    renderTabManuale(document.getElementById('bilancio-admin-tab-content'));
  } catch(e) { showToast('❌ '+e.message,'error'); }
}

// ===== FUNZIONE ESTERNA: aggiungi FM competizione a pending =====
async function aggiungiFMCompPending(squadraId, importo, descrizione) {
  try {
    const { data, error } = await sb.from('bilancio_pending').insert({
      squadra_id: squadraId, importo, tipo: 'competizione',
      descrizione, stagione: STAGIONE_CORRENTE, erogato: false
    }).select().single();
    if (error) throw error;
    bilancePending.push(data);
    return true;
  } catch(e) {
    console.error('Errore aggiunta FM pending:', e);
    return false;
  }
}
