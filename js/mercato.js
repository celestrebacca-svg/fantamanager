// ===== MERCATO =====
function filtraTrattative(stato,el){
  filtroTrattative=stato;
  document.querySelectorAll('.mercato-tab').forEach(t=>t.classList.remove('active'));
  el.classList.add('active');
  renderTrattative();
}

function renderTrattative(){
  const lista=filtroTrattative==='tutte'?trattativeDB:trattativeDB.filter(t=>t.stato===filtroTrattative);
  const container=document.getElementById('trattative-lista');
  if(!lista.length){container.innerHTML='<div class="empty">Nessuna trattativa</div>';return;}
  container.innerHTML=lista.map(t=>{
    const off=squadreDB.find(s=>s.id===t.squadra_offerente_id);
    const ric=squadreDB.find(s=>s.id===t.squadra_ricevente_id);
    const g=giocatoriDB.find(x=>String(x.id)===String(t.giocatore_id));
    const statoClass={'in_attesa':'stato-attesa','approvata':'stato-approvata','completata':'stato-completata','rifiutata':'stato-rifiutata'}[t.stato]||'stato-attesa';
    const statoLabel={'in_attesa':'⏳ In attesa','approvata':'✅ Approvata','completata':'🏁 Completata','rifiutata':'❌ Rifiutata'}[t.stato]||t.stato;
    return `<div class="trattativa-card">
      <div class="trattativa-header">
        <div>
          <div class="trattativa-tipo">${t.tipo}</div>
          <div style="font-size:11px;color:var(--testo-dim);margin-top:2px">${off?off.nome:'?'} → ${ric?ric.nome:'?'}</div>
        </div>
        <span class="trattativa-stato ${statoClass}">${statoLabel}</span>
      </div>
      <div class="trattativa-body">
        ${g?`<div class="trattativa-row"><span class="label">Giocatore</span><span style="font-weight:600">${g.nome} (${g.ruolo})</span></div>`:''}
        ${t.importo?`<div class="trattativa-row"><span class="label">${t.tipo?.includes('Prestito')?'💰 Cifra Prestito':'💰 Importo'}</span><span style="color:var(--verde);font-family:'Space Mono',monospace">${fmtNum(t.importo)} FM</span></div>`:''}
        ${t.importo_riscatto?`<div class="trattativa-row"><span class="label">🔑 Riscatto</span><span style="color:var(--oro);font-family:'Space Mono',monospace">${fmtNum(t.importo_riscatto)} FM${t.scadenza_riscatto?' entro '+t.scadenza_riscatto:''}</span></div>`:''}
        ${t.importo_recompra?`<div class="trattativa-row"><span class="label">🔄 Contro-riscatto</span><span style="color:orange;font-family:'Space Mono',monospace">${fmtNum(t.importo_recompra)} FM${t.scadenza_recompra?' entro '+t.scadenza_recompra:''}</span></div>`:''}
        ${t.scadenza_prestito?`<div class="trattativa-row"><span class="label">📅 Scadenza</span><span>${t.scadenza_prestito}</span></div>`:''}
        ${t.percentuale_rivendita?`<div class="trattativa-row"><span class="label">% Rivendita</span><span style="color:var(--verde)">${t.percentuale_rivendita}%</span></div>`:''}
        ${t.note?`<div class="trattativa-row"><span class="label">Note</span><span style="color:var(--testo-dim)">${t.note}</span></div>`:''}
        <div class="trattativa-row"><span class="label">Data</span><span>${new Date(t.created_at).toLocaleDateString('it-IT')}</span></div>
      </div>
      ${adminLoggato&&t.stato==='in_attesa'?`
        <div class="trattativa-footer">
          <button class="btn-rifiuta" onclick="cambiaStatoTrattativa(${t.id},'rifiutata')">❌ Rifiuta</button>
          <button class="btn-approva" onclick="cambiaStatoTrattativa(${t.id},'approvata')">✅ Approva</button>
        </div>`:''}
      ${adminLoggato&&t.stato==='approvata'?`
        <div class="trattativa-footer">
          <button onclick="annullaTrattativa(${t.id})" style="width:100%;background:rgba(255,150,0,0.15);color:orange;border:1px solid rgba(255,150,0,0.4);padding:10px;border-radius:8px;cursor:pointer;font-family:'Bebas Neue',sans-serif;font-size:14px;letter-spacing:1px">↩️ ANNULLA E RIPRISTINA</button>
        </div>`:''}
    </div>`;
  }).join('');
}

// ══════════════════════════════════════════════
// TRASFERIMENTO - usa sempre squadra_cedente_id
// e squadra_acquirente_id che sono fissi nel DB
// ══════════════════════════════════════════════
// Chi PAGA e chi INCASSA i soldi: contano le squadre salvate nella trattativa (offerente = paga,
// ricevente = incassa), che si scambiano da sole quando nel modulo si sceglie "ricevo".
// Se mancano, si usano acquirente e cedente come prima.
function _squadrePagamento(t){
  return { paga: t.squadra_offerente_id || t.squadra_acquirente_id, incassa: t.squadra_ricevente_id || t.squadra_cedente_id };
}

// Quanto si paga SUBITO all'approvazione. Senza rate: tutto l'importo.
// Con rate: solo l'acconto (se non c'è, importo totale meno la somma delle rate).
function _importoImmediatoTrattativa(t){
  const tot=parseFloat(t.importo)||0;
  const rate=(Array.isArray(t.rate)?t.rate:[]).filter(r=>r&&parseFloat(r.importo)>0&&r.data);
  if(!rate.length) return tot;
  if(t.acconto_immediato!=null&&t.acconto_immediato!=='') return parseFloat(t.acconto_immediato)||0;
  const somma=rate.reduce((x,r)=>x+(parseFloat(r.importo)||0),0);
  return Math.max(0,tot-somma);
}

async function eseguiTrasferimento(t){
  const tipo = t.tipo||'';
  const isPrestito = tipo.toLowerCase().includes('prestito');
  const isScambio = tipo.toLowerCase().includes('scambio');
  const hasDiritto = tipo.includes('Diritto');
  const hasObbligo = tipo.includes('Obbligo');

  // Usa i campi fissi - non cambiano mai
  const sqCedente = t.squadra_cedente_id;
  const sqAcquirente = t.squadra_acquirente_id;

  if(!sqCedente||!sqAcquirente){
    console.error('Campi squadra mancanti:', t.squadra_cedente_id, t.squadra_acquirente_id);
    return false;
  }

  // ── GIOCATORE PRINCIPALE ──
  if(t.giocatore_id){
    const gId = parseInt(t.giocatore_id);
    let upd;

    if(isPrestito){
      let tipoContratto = 'Prestito Secco';
      if(hasDiritto) tipoContratto = 'Prestito con Diritto di Riscatto';
      if(hasObbligo) tipoContratto = 'Prestito con Obbligo di Riscatto';
      upd = {
        squadra_id: sqAcquirente,
        squadra_originale_id: sqCedente,
        contratto: tipoContratto,
        badge: 'P',
        squadra_propr: sqCedente,
        scadenza: t.scadenza_prestito||null,
        riscatto: t.importo_riscatto||null,
        scadenza_riscatto: t.scadenza_riscatto||null,
      };
    } else {
      upd = {
        squadra_id: sqAcquirente,
        squadra_originale_id: null,
        contratto: 'Titolo Definitivo',
        badge: null,
        squadra_propr: null,
        scadenza: null,
        riscatto: null,
        scadenza_riscatto: null,
      };
    }

    const {error} = await sb.from('giocatori').update(upd).eq('id', gId);
    if(error){ console.error('Errore giocatore:', error); return false; }
    const idx = giocatoriDB.findIndex(g=>String(g.id)===String(t.giocatore_id));
    if(idx>=0) giocatoriDB[idx]={...giocatoriDB[idx],...upd};
    console.log('✅', upd.contratto, sqCedente, '→', sqAcquirente);

    // Storico carriera
    logStoricoGiocatore(gId, isPrestito?'prestito':'trasferimento', {
      squadra_da: sqCedente, squadra_a: sqAcquirente,
      tipo_contratto: upd.contratto,
      importo: parseFloat(t.importo)||null,
    });

    // Post social automatico — non blocca il trasferimento se fallisce
    if(typeof pubblicaPostAutomatico==='function'){
      await pubblicaPostAutomatico(t, gId);
    }
  }

  // ── SCAMBIO ──
  if(isScambio){
    const config=t.giocatori_config||[];
    const getConfigGiocatore=gId=>config.find(x=>String(x.giocatore_id)===String(gId));
    const getTipoGiocatore=gId=>{
      const c=getConfigGiocatore(gId);
      const mappa={definitivo:'Titolo Definitivo',prestito:'Prestito Secco',prestito_riscatto:'Prestito con Diritto di Riscatto',prestito_diritto_obbligo:'Prestito con Diritto che diventa Obbligo',prestito_obbligo:'Prestito con Obbligo di Riscatto'};
      return mappa[c?.tipo]||'Titolo Definitivo';
    };
    const campiRecompra=(cfg,squadraCheDetieneIlDiritto)=>{
      if(!cfg?.clausole_recompra?.length) return {clausole_recompra:null,squadra_recompra_id:null};
      return {clausole_recompra:cfg.clausole_recompra,squadra_recompra_id:squadraCheDetieneIlDiritto};
    };
    for(const gId of (t.giocatori_cambio_ids||[])){
      const tipoG=getTipoGiocatore(gId);
      const isPrestitoG=tipoG.includes('Prestito');
      const cfg=getConfigGiocatore(gId);
      const recompra=campiRecompra(cfg,sqAcquirente); // la cedente originale (che ora diventa "acquirente" nello scambio) detiene il diritto
      const upd=isPrestitoG
        ?{squadra_id:sqCedente,contratto:tipoG,badge:'P',squadra_propr:sqAcquirente,squadra_originale_id:sqAcquirente,scadenza:cfg?.scadenza_prestito||null,riscatto:cfg?.importo_riscatto||null,scadenza_riscatto:cfg?.scadenza_riscatto||null,...recompra}
        :{squadra_id:sqCedente,contratto:'Titolo Definitivo',badge:null,squadra_propr:null,scadenza:null,riscatto:null,squadra_originale_id:null,...recompra};
      await sb.from('giocatori').update(upd).eq('id',gId);
      const i=giocatoriDB.findIndex(g=>g.id==gId);
      if(i>=0) giocatoriDB[i]={...giocatoriDB[i],...upd};
      logStoricoGiocatore(gId,'scambio',{squadra_da:sqAcquirente,squadra_a:sqCedente,tipo_contratto:tipoG,note:`Scambio: ${t.tipo}`+(recompra.clausole_recompra?` • contro-riscatto: ${recompra.clausole_recompra.map(c=>c.anno+' a '+fmtNum(c.importo)+' FM').join(', ')}`:'')});
    }
    for(const gId of (t.giocatori_ids_richiesti||[])){
      const tipoG=getTipoGiocatore(gId);
      const isPrestitoG=tipoG.includes('Prestito');
      const cfg=getConfigGiocatore(gId);
      const recompra=campiRecompra(cfg,sqCedente);
      const upd=isPrestitoG
        ?{squadra_id:sqAcquirente,contratto:tipoG,badge:'P',squadra_propr:sqCedente,squadra_originale_id:sqCedente,scadenza:cfg?.scadenza_prestito||null,riscatto:cfg?.importo_riscatto||null,scadenza_riscatto:cfg?.scadenza_riscatto||null,...recompra}
        :{squadra_id:sqAcquirente,contratto:'Titolo Definitivo',badge:null,squadra_propr:null,scadenza:null,riscatto:null,squadra_originale_id:null,...recompra};
      await sb.from('giocatori').update(upd).eq('id',gId);
      const i=giocatoriDB.findIndex(g=>g.id==gId);
      if(i>=0) giocatoriDB[i]={...giocatoriDB[i],...upd};
      logStoricoGiocatore(gId,'scambio',{squadra_da:sqCedente,squadra_a:sqAcquirente,tipo_contratto:tipoG,note:`Scambio: ${t.tipo}`+(recompra.clausole_recompra?` • contro-riscatto: ${recompra.clausole_recompra.map(c=>c.anno+' a '+fmtNum(c.importo)+' FM').join(', ')}`:'')});
    }
  }

  // ── BUDGET ──
  const { paga: pagaId, incassa: incassaId } = _squadrePagamento(t);
  const importo = _importoImmediatoTrattativa(t);
  if(importo>0){
    const sqAcqDB = squadreDB.find(s=>s.id===pagaId);
    const sqCedDB = squadreDB.find(s=>s.id===incassaId);
    const g = giocatoriDB.find(x=>String(x.id)===String(t.giocatore_id));
    const nomeG = g?g.nome:'Giocatore';
    if(sqAcqDB){ sqAcqDB.budget=(sqAcqDB.budget||0)-importo; await sb.from('squadre').update({budget:sqAcqDB.budget}).eq('id',pagaId); }
    if(sqCedDB){ sqCedDB.budget=(sqCedDB.budget||0)+importo; await sb.from('squadre').update({budget:sqCedDB.budget}).eq('id',incassaId); }
    try{
      await sb.from('movimenti_budget').insert([
        {squadra_id:pagaId,importo:-importo,tipo:'uscita',descrizione:`${t.tipo}: ${nomeG}`,saldo_prima:(sqAcqDB?.budget||0)+importo,saldo_dopo:(sqAcqDB?.budget||0)},
        {squadra_id:incassaId,importo:importo,tipo:'entrata',descrizione:`${t.tipo}: ${nomeG}`,saldo_prima:(sqCedDB?.budget||0)-importo,saldo_dopo:(sqCedDB?.budget||0)}
      ]);
    }catch(e){console.warn('Log budget:',e);}
  }

  // ── RATE FUTURE: diventano rate del bilancio in automatico ──
  const rateT=(Array.isArray(t.rate)?t.rate:[]).filter(r=>r&&parseFloat(r.importo)>0&&r.data);
  if(rateT.length){
    const gR=giocatoriDB.find(x=>String(x.id)===String(t.giocatore_id));
    const nomeR=gR?gR.nome:(t.tipo||'Trattativa');
    const giaCreate=(typeof rateMercato!=='undefined'?rateMercato:[]).filter(x=>String(x.trattativa_id)===String(t.id));
    if(!giaCreate.length){
      const righe=rateT.map((r,i)=>({
        descrizione:`Rata ${i+1}/${rateT.length}: ${nomeR}`,
        squadra_debitrice_id:pagaId, squadra_creditrice_id:incassaId,
        importo:parseFloat(r.importo), data_scadenza:r.data, pagata:false,
        stagione:STAGIONE_CORRENTE, trattativa_id:String(t.id)
      }));
      let res=await sb.from('rate_mercato').insert(righe).select();
      if(res.error){ // se manca la colonna trattativa_id riprova senza
        res=await sb.from('rate_mercato').insert(righe.map(({trattativa_id,...r})=>r)).select();
      }
      if(res.error){
        console.error('Rate non create:',res.error);
        showToast('⚠️ Trasferimento eseguito ma rate NON create: aggiungile a mano dal bilancio','error');
      } else {
        (res.data||[]).forEach(x=>{ if(typeof rateMercato!=='undefined') rateMercato.push(x); });
        showToast(`📅 ${(res.data||[]).length} rate create nel bilancio`);
      }
    }
  }


  // ── FUTURA RIVENDITA: paga chi aveva il diritto e registra il nuovo ──
  await _rivApplica(t);

  // ── STIPENDI: la riga del giocatore nella finestra segue il trasferimento ──
  await _stipDopoTrasf(t);
  return true;
}

async function cambiaStatoTrattativa(id, stato){
  try{
    const t = trattativeDB.find(x=>String(x.id)===String(id));
    if(!t) throw new Error('Trattativa non trovata');

    if(stato==='approvata'){
      const ok = await eseguiTrasferimento(t);
      if(!ok) throw new Error('Trasferimento fallito');
    }

    await sb.from('trattative').update({stato, approvata_da:'admin', approvata_at:new Date().toISOString()}).eq('id', id);
    const idx = trattativeDB.findIndex(x=>String(x.id)===String(id));
    if(idx>=0) trattativeDB[idx].stato = stato;

    showToast(stato==='approvata'?'✅ Trattativa approvata!':'❌ Trattativa rifiutata!');
    renderTrattative();
    if(stato==='approvata') renderOverview();
  }catch(e){
    showToast('❌ '+e.message,'error');
    console.error('Errore:', e);
  }
}

async function annullaTrattativa(id){
  if(!adminLoggato) return;
  if(!confirm('⚠️ Annullare?\nI giocatori torneranno alle squadre originali.')) return;
  try{
    const t = trattativeDB.find(x=>String(x.id)===String(id));
    if(!t) throw new Error('Trattativa non trovata');

    const sqCedente = t.squadra_cedente_id||t.squadra_ricevente_id;
    const sqAcquirente = t.squadra_acquirente_id||t.squadra_offerente_id;

    if(t.giocatore_id){
      const reset={squadra_id:sqCedente,contratto:'Titolo Definitivo',badge:null,squadra_propr:null,scadenza:null,riscatto:null,scadenza_riscatto:null,squadra_originale_id:null};
      await sb.from('giocatori').update(reset).eq('id',parseInt(t.giocatore_id));
      const i=giocatoriDB.findIndex(g=>String(g.id)===String(t.giocatore_id));
      if(i>=0) giocatoriDB[i]={...giocatoriDB[i],...reset};
    }

    for(const gId of (t.giocatori_cambio_ids||[])){
      const upd={squadra_id:sqAcquirente,contratto:'Titolo Definitivo',badge:null,squadra_propr:null,scadenza:null};
      await sb.from('giocatori').update(upd).eq('id',gId);
      const i=giocatoriDB.findIndex(g=>g.id==gId);
      if(i>=0) giocatoriDB[i]={...giocatoriDB[i],...upd};
    }

    const impImm=_importoImmediatoTrattativa(t);
    if(impImm>0){
      const { paga: pagaId, incassa: incassaId } = _squadrePagamento(t);
      const sqAcqDB=squadreDB.find(s=>s.id===pagaId);
      const sqCedDB=squadreDB.find(s=>s.id===incassaId);
      if(sqAcqDB){sqAcqDB.budget=(sqAcqDB.budget||0)+impImm;await sb.from('squadre').update({budget:sqAcqDB.budget}).eq('id',pagaId);}
      if(sqCedDB){sqCedDB.budget=(sqCedDB.budget||0)-impImm;await sb.from('squadre').update({budget:sqCedDB.budget}).eq('id',incassaId);}
    }
    // Rate create da questa trattativa e non ancora pagate: vengono tolte (quelle già pagate restano)
    try{
      await sb.from('rate_mercato').delete().eq('trattativa_id',String(t.id)).eq('pagata',false);
      if(typeof rateMercato!=='undefined') rateMercato=rateMercato.filter(x=>!(String(x.trattativa_id)===String(t.id)&&!x.pagata));
    }catch(e){console.warn('Rate non rimosse:',e);}
    await _rivAnnulla(t);

    await sb.from('trattative').update({stato:'in_attesa'}).eq('id',id);
    const idx=trattativeDB.findIndex(x=>String(x.id)===String(id));
    if(idx>=0) trattativeDB[idx].stato='in_attesa';

    showToast('↩️ Annullata!');
    renderTrattative();
    renderOverview();
  }catch(e){
    showToast('❌ '+e.message,'error');
    console.error('Errore annulla:', e);
  }
}

// ══════════════════════════════════════════════
// TABELLA TRASFERIMENTI — visibile a tutti, con ogni dettaglio
// (trattative approvate o completate: prezzo, acconto, rate, bonus, clausole...)
// ══════════════════════════════════════════════
let trfCerca='', trfSq='', trfTipo='';

function _trfEsc(t){ return String(t==null?'':t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function _trfNomeSq(id){ const s=squadreDB.find(x=>String(x.id)===String(id)); return s?s.nome:'?'; }
function _trfNomeG(id){ const g=giocatoriDB.find(x=>String(x.id)===String(id)); return g?g.nome:'Giocatore'; }
function _trfDataIt(d){ const x=new Date(d); return isNaN(x)?'—':x.toLocaleDateString('it-IT'); }
function _trfM(v){ return typeof fmtM==='function'?fmtM(v):String(v); }

// Sessione di mercato di una data: invernale 1 gennaio - 2 febbraio, estivo 1 luglio - 1 settembre.
// Una data fuori dalle finestre appartiene al mercato successivo (es. novembre 2026 -> Inverno 2027).
function _trfSessione(d){
  const x=new Date(d), m=x.getMonth()+1, g=x.getDate(), y=x.getFullYear();
  if(m===1||(m===2&&g<=2)) return {k:'Inverno '+y,o:y*10+1};
  if(m<=8||(m===9&&g<=1)) return {k:'Estate '+y,o:y*10+2};
  return {k:'Inverno '+(y+1),o:(y+1)*10+1};
}

// Una rata è pagata se lo dice la tabella rate_mercato (pagamento automatico) o, per le vecchie, il campo nella trattativa
function _trfRataPagata(t,r){
  const rm=(typeof rateMercato!=='undefined'?rateMercato:[]).find(x=>String(x.trattativa_id)===String(t.id)
    &&Number(x.importo)===Number(r.importo)&&String(x.data_scadenza).slice(0,10)===String(r.data).slice(0,10));
  return rm?!!rm.pagata:!!r.pagata;
}

function _trfGiocatori(t){
  const tipo=t.tipo||'';
  if(tipo.includes('Scambio')){
    const suoi=(t.giocatori_ids_richiesti&&t.giocatori_ids_richiesti.length)?t.giocatori_ids_richiesti:(t.giocatore_id?[t.giocatore_id]:[]);
    const miei=t.giocatori_cambio_ids||[];
    return { scambio:true, a:suoi, b:miei };
  }
  return { scambio:false, a:t.giocatore_id?[t.giocatore_id]:[], b:[] };
}

function renderTrasferimenti(){
  const c=document.getElementById('trasferimenti-contenuto');
  if(!c) return;
  const stile="width:100%;padding:9px;border-radius:8px;background:var(--grigio-scuro);color:var(--testo);border:1px solid var(--grigio-chiaro);font-size:13px";
  c.innerHTML=`
    <div style="font-size:12px;color:var(--testo-dim);margin-bottom:8px">Tutti i trasferimenti della lega, con prezzo, rate e clausole. Tocca un trasferimento per aprirlo.</div>
    <input type="text" placeholder="Cerca un giocatore o una squadra..." value="${_trfEsc(trfCerca)}" oninput="trfCerca=this.value;disegnaListaTrasferimenti()" style="${stile};margin-bottom:8px">
    <div style="display:flex;gap:8px;margin-bottom:8px">
      <select onchange="trfSq=this.value;disegnaListaTrasferimenti()" style="${stile}"><option value="">Tutte le squadre</option>${squadreDB.map(s=>`<option value="${s.id}" ${String(s.id)===String(trfSq)?'selected':''}>${_trfEsc(s.nome)}</option>`).join('')}</select>
      <select onchange="trfTipo=this.value;disegnaListaTrasferimenti()" style="${stile}">
        ${[['','Tutti i tipi'],['Definitivo','Definitivo'],['Scambio','Scambio'],['Prestito','Prestito']].map(o=>`<option value="${o[0]}" ${o[0]===trfTipo?'selected':''}>${o[1]}</option>`).join('')}
      </select>
    </div>
    <style>.trf>summary{list-style:none}.trf>summary::-webkit-details-marker{display:none}</style>
    <div id="trf-lista"></div>`;
  disegnaListaTrasferimenti();
}

function disegnaListaTrasferimenti(){
  const box=document.getElementById('trf-lista');
  if(!box) return;
  const q=String(trfCerca||'').toLowerCase().trim();
  let lista=trattativeDB.filter(t=>t.stato==='approvata'||t.stato==='completata')
    .sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
  if(trfSq) lista=lista.filter(t=>[t.squadra_cedente_id,t.squadra_acquirente_id,t.squadra_offerente_id,t.squadra_ricevente_id].some(x=>String(x)===String(trfSq)));
  if(trfTipo) lista=lista.filter(t=>(t.tipo||'').includes(trfTipo)||(trfTipo==='Definitivo'&&(t.tipo||'').includes('Titolo')));
  if(q) lista=lista.filter(t=>{
    const g=_trfGiocatori(t);
    const testo=[...g.a,...g.b].map(_trfNomeG).concat([_trfNomeSq(t.squadra_cedente_id),_trfNomeSq(t.squadra_acquirente_id)]).join(' ').toLowerCase();
    return testo.includes(q);
  });
  const filtrato=!!(q||trfSq||trfTipo);
  const gruppi={};
  lista.forEach(t=>{ const se=_trfSessione(t.created_at); (gruppi[se.k]=gruppi[se.k]||{o:se.o,items:[]}).items.push(t); });
  const corrente=_trfSessione(new Date());
  const nTr=n=>`${n} trasferiment${n===1?'o':'i'}`;
  const archivio=Object.keys(gruppi).filter(k=>k!==corrente.k).sort((a,b)=>gruppi[b].o-gruppi[a].o);
  const inCorso=(gruppi[corrente.k]||{items:[]}).items;
  if(!lista.length){ box.innerHTML=filtrato?'<div class="empty">Nessun trasferimento trovato</div>':`<div class="empty">Nessun trasferimento ancora</div>`; return; }
  const sty="background:var(--grigio);border:1px solid var(--grigio-chiaro);border-radius:14px;margin-bottom:10px";
  box.innerHTML=`
    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin:4px 0 8px">
      <div style="font-family:'Bebas Neue',sans-serif;font-size:20px;letter-spacing:1px;color:var(--verde)">MERCATO ${_trfEsc(corrente.k.toUpperCase())}</div>
      <div style="font-size:11px;color:var(--testo-dim)">sessione in corso · ${nTr(inCorso.length)}</div>
    </div>
    ${inCorso.length?inCorso.map(_trfCard).join(''):'<div class="empty" style="margin-bottom:10px">Nessun trasferimento in questa sessione, per ora</div>'}
    ${archivio.length?`
    <details ${filtrato?'open':''} style="${sty};margin-top:14px">
      <summary style="cursor:pointer;padding:12px;font-family:'Bebas Neue',sans-serif;font-size:18px;letter-spacing:1px">📁 ARCHIVIO <span style="font-family:'DM Sans',sans-serif;font-size:11px;color:var(--testo-dim);letter-spacing:0">· ${archivio.length} sessione${archivio.length===1?'':'i'}</span></summary>
      <div style="padding:0 10px 4px">
        ${archivio.map(k=>`
        <details ${filtrato?'open':''} style="background:var(--grigio-scuro);border:1px solid var(--grigio-chiaro);border-radius:12px;margin-bottom:10px">
          <summary style="cursor:pointer;padding:10px 12px;display:flex;justify-content:space-between;align-items:baseline;gap:8px"><span style="font-family:'Bebas Neue',sans-serif;font-size:17px;letter-spacing:1px">MERCATO ${_trfEsc(k.toUpperCase())}</span><span style="font-size:11px;color:var(--testo-dim)">${nTr(gruppi[k].items.length)}</span></summary>
          <div style="padding:0 8px 2px">${gruppi[k].items.map(_trfCard).join('')}</div>
        </details>`).join('')}
      </div>
    </details>`:''}`;
}

function _trfCard(t){
  const tipo=t.tipo||'';
  const col=tipo.includes('Scambio')?['#4da3ff','rgba(77,163,255,0.1)','rgba(77,163,255,0.4)']
    :tipo.includes('Prestito')?['var(--oro)','rgba(255,215,0,0.1)','rgba(255,215,0,0.4)']
    :['var(--verde)','rgba(0,255,135,0.1)','rgba(0,255,135,0.4)'];
  const g=_trfGiocatori(t);
  const nomiA=g.a.map(_trfNomeG).join(' + ')||(t.giocatore_nome||'—');
  const nomiB=g.b.map(_trfNomeG).join(' + ');
  const titolo=g.scambio?`${_trfEsc(nomiA)} <span style="color:var(--testo-dim);font-size:14px">⇄</span> ${_trfEsc(nomiB||'—')}`:_trfEsc(nomiA);
  const sq=g.scambio
    ?`${_trfEsc(_trfNomeSq(t.squadra_cedente_id))} <span style="color:var(--testo-dim)">⇄</span> ${_trfEsc(_trfNomeSq(t.squadra_acquirente_id))}`
    :`${_trfEsc(_trfNomeSq(t.squadra_cedente_id))} <span style="color:var(--testo-dim)">→</span> ${_trfEsc(_trfNomeSq(t.squadra_acquirente_id))}`;
  const rate=(Array.isArray(t.rate)?t.rate:[]).filter(r=>r&&parseFloat(r.importo)>0&&r.data);
  const nPagate=rate.filter(r=>_trfRataPagata(t,r)).length;
  const { paga, incassa }=_squadrePagamento(t);
  const importo=parseFloat(t.importo)||0;
  let riepilogo;
  if(tipo.includes('Prestito')) riepilogo=importo>0?`Prestito · ${_trfM(importo)}`:'Prestito';
  else if(g.scambio) riepilogo=importo>0?`Conguaglio ${_trfM(importo)}`:'Scambio alla pari';
  else riepilogo=importo>0?_trfM(importo):'Nessun importo';
  const sub=rate.length?`${rate.length} rat${rate.length===1?'a':'e'} · ${nPagate} pagat${nPagate===1?'a':'e'}`:(t.scadenza_prestito?`fino al ${_trfDataIt(t.scadenza_prestito)}`:'');
  const riga=(a,b)=>`<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid var(--grigio-chiaro);font-size:13px"><span style="min-width:0;overflow-wrap:break-word">${a}</span><span style="text-align:right">${b}</span></div>`;
  const mono=v=>`<span style="font-family:'Space Mono',monospace;font-weight:700">${v}</span>`;
  const sez=n=>`<div style="font-size:11px;letter-spacing:.8px;text-transform:uppercase;color:var(--testo-dim);margin:12px 0 2px">${n}</div>`;
  let det='';
  // — pagamento —
  const pag=[];
  if(importo>0){
    pag.push(riga(tipo.includes('Prestito')?'Cifra del prestito':(g.scambio?'Conguaglio':'Prezzo totale'),mono(_trfM(importo))));
    pag.push(riga('Paga / incassa',`${_trfEsc(_trfNomeSq(paga))} <span style="color:var(--testo-dim)">→</span> ${_trfEsc(_trfNomeSq(incassa))}`));
    if(rate.length){
      const imm=typeof _importoImmediatoTrattativa==='function'?_importoImmediatoTrattativa(t):0;
      pag.push(riga('Pagato subito (acconto)',mono(_trfM(imm))));
      rate.slice().sort((a,b)=>new Date(a.data)-new Date(b.data)).forEach((r,i)=>{
        const ok=_trfRataPagata(t,r);
        pag.push(riga(`Rata ${i+1} · ${_trfDataIt(r.data)}`,`${mono(_trfM(parseFloat(r.importo)))} ${ok?'<span style="color:var(--verde)">✓ pagata</span>':'<span style="color:var(--oro)">⏳ da pagare</span>'}`));
      });
    }
  }
  if(pag.length) det+=sez('Pagamento')+pag.join('');
  // — giocatori di uno scambio, uno per uno —
  if(Array.isArray(t.giocatori_config)&&t.giocatori_config.length&&(g.scambio||(t.giocatori_config[0].clausole_recompra||[]).length)){
    const gc=t.giocatori_config.map(cfg=>{
      const parti=[];
      (cfg.clausole_recompra||[]).forEach(x=>parti.push(`recompra ${x.anno}: ${_trfM(x.importo)}`));
      if(cfg.scadenza_prestito) parti.push('prestito fino al '+_trfDataIt(cfg.scadenza_prestito));
      if(cfg.presenze_obbligo) parti.push('obbligo se fa '+cfg.presenze_obbligo+' presenze');
      if(cfg.importo_riscatto) parti.push('riscatto '+_trfM(cfg.importo_riscatto)+(cfg.scadenza_riscatto?' entro il '+_trfDataIt(cfg.scadenza_riscatto):''));
      if(cfg.stipendio_pct_ospite!=null&&cfg.stipendio_pct_ospite<100) parti.push('stipendio '+cfg.stipendio_pct_ospite+'% a chi lo riceve');
      if(cfg.percentuale_rivendita) parti.push('rivendita '+cfg.percentuale_rivendita+'%');
      const cl=parti.join(' · ');
      return riga(_trfEsc(_trfNomeG(cfg.giocatore_id)),`${_trfEsc(cfg.tipo||'definitivo')}${cfg.valore?' · '+_trfM(cfg.valore):''}${cl?'<br><span style="color:var(--testo-dim);font-size:11px">'+_trfEsc(cl)+'</span>':''}`);
    }).join('');
    det+=sez('Giocatori')+gc;
  }
  // — bonus performance —
  if(Array.isArray(t.bonus_performance)&&t.bonus_performance.length){
    const nomiB={gol:'Gol',assist:'Assist',presenze:'Presenze',media_voto:'Media voto',classifica:'Classifica',trofeo:'Trofei'};
    det+=sez('Bonus performance')+t.bonus_performance.map(b=>riga(`${nomiB[b.tipo]||_trfEsc(b.tipo)} ${b.tipo==='classifica'?'entro il':'≥'} ${_trfEsc(b.soglia)}${b.anni>1?' in '+b.anni+' anni':''}`,mono('+'+_trfM(typeof parseM==='function'?parseM(b.importo):b.importo)))).join('');
  }
  // — clausole —
  const cla=[];
  if(t.importo_riscatto) cla.push(riga('Riscatto'+(t.scadenza_riscatto?' entro il '+_trfDataIt(t.scadenza_riscatto):''),mono(_trfM(t.importo_riscatto))));
  if(t.importo_recompra) cla.push(riga('Contro-riscatto'+(t.scadenza_recompra?' · '+_trfEsc(t.scadenza_recompra):''),mono(_trfM(t.importo_recompra))));
  if(t.percentuale_rivendita) cla.push(riga('% di rivendita',`${_trfEsc(t.percentuale_rivendita)}%`));
  if(t.scadenza_prestito) cla.push(riga('Scadenza prestito',_trfDataIt(t.scadenza_prestito)));
  if(tipo.includes('Prestito')){
    const cfg0=(Array.isArray(t.giocatori_config)&&t.giocatori_config[0])||{};
    const pO=cfg0.stipendio_pct_ospite;
    if(pO!=null) cla.push(riga('Stipendio',`${_trfEsc(pO)}% ${_trfEsc(_trfNomeSq(t.squadra_acquirente_id))}<br><span style="color:var(--testo-dim);font-size:11px">${100-pO}% ${_trfEsc(_trfNomeSq(t.squadra_cedente_id))}</span>`));
    else if(tipo.includes('Prestito Secco')) cla.push(riga('Lo stipendio lo paga',_trfEsc(_trfNomeSq(t.squadra_acquirente_id))));
    if(cfg0.controriscatto) cla.push(riga('Controriscatto',mono(_trfM(cfg0.controriscatto.importo))));
  }
  if(cla.length) det+=sez('Clausole')+cla.join('');
  if(t.note) det+=sez('Note')+`<div style="font-size:13px;color:var(--testo-dim);overflow-wrap:break-word">${_trfEsc(t.note)}</div>`;
  det+=sez('Data')+riga('Trattativa del',_trfDataIt(t.created_at));
  return `
    <details class="trf" style="background:var(--grigio);border:1px solid var(--grigio-chiaro);border-radius:14px;margin-bottom:10px">
      <summary style="cursor:pointer;padding:12px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px"><span style="font-size:11px;color:var(--testo-dim)">${_trfDataIt(t.created_at)}</span>
          <span style="font-size:10px;padding:2px 9px;border-radius:999px;border:1px solid ${col[2]};background:${col[1]};color:${col[0]};white-space:nowrap">${_trfEsc(tipo.toUpperCase())}</span></div>
        <div style="font-family:'Bebas Neue',sans-serif;font-size:20px;letter-spacing:1px;margin-top:4px;overflow-wrap:break-word">${titolo}</div>
        <div style="font-size:13px;margin-top:2px">${sq}</div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-top:8px"><span style="font-family:'Space Mono',monospace;font-size:16px;font-weight:700;color:var(--oro)">${riepilogo}</span><span style="font-size:11px;color:var(--testo-dim)">${sub} ▾</span></div>
      </summary>
      <div style="padding:0 12px 12px">${det}</div>
    </details>`;
}


// ══════════════════════════════════════════════
// FUTURA RIVENDITA
// Una trattativa (titolo definitivo) può riservare al venditore una % sulla PRIMA rivendita del giocatore.
// La % scatta quando il giocatore passa a un'altra squadra (si paga sul prezzo, rate comprese: ogni rata ha la sua
// quota alla stessa data) e anche se viene svincolato (si paga sulla cifra dello svincolo, tranne se è 0).
// Dopo la prima volta il diritto è chiuso: il nuovo proprietario decide se metterne uno nuovo.
// Tabella: diritti_rivendita.
// ══════════════════════════════════════════════
async function _rivMuovi(daId, aId, importo, descr){
  const da=squadreDB.find(x=>String(x.id)===String(daId)), a=squadreDB.find(x=>String(x.id)===String(aId));
  importo=Math.round(importo);
  if(!da||!a||!(importo>0)) return false;
  const pDa=da.budget||0, pA=a.budget||0;
  const r1=await sb.from('squadre').update({budget:pDa-importo}).eq('id',da.id);
  if(r1.error) throw r1.error;
  da.budget=pDa-importo;
  const r2=await sb.from('squadre').update({budget:pA+importo}).eq('id',a.id);
  if(r2.error) throw r2.error;
  a.budget=pA+importo;
  if(typeof registraMovimento==='function'){
    await registraMovimento(da.id,descr+' (a '+a.nome+')',-importo,pDa);
    await registraMovimento(a.id,descr+' (da '+da.nome+')',importo,pA);
  }
  return true;
}

async function _rivDiritto(gid){
  const { data, error }=await sb.from('diritti_rivendita').select('*').eq('giocatore_id',String(gid)).eq('attivo',true).limit(1);
  return (!error&&data&&data.length)?data[0]:null;
}

// Paga (se c'è da pagare) e chiude il diritto attivo di un giocatore.
async function _rivConsuma(t, x){
  const d=await _rivDiritto(x.gid);
  if(!d) return null;
  const pct=parseFloat(d.percentuale)||0;
  const g=giocatoriDB.find(z=>String(z.id)===String(x.gid));
  const nome=g?g.nome:'Giocatore';
  let pagato=0;
  if(String(d.beneficiario_id)!==String(x.venditore)&&pct>0){
    const quota=Math.round((x.prezzo||0)*pct/100);
    if(quota>0&&await _rivMuovi(x.venditore,d.beneficiario_id,quota,`Quota rivendita ${pct}% · ${nome}`)) pagato=quota;
    const righe=(x.rate||[]).map((r,i)=>({
      descrizione:`Quota rivendita ${pct}% · ${nome} (rata ${i+1})`,
      squadra_debitrice_id:x.venditore, squadra_creditrice_id:d.beneficiario_id,
      importo:Math.round(parseFloat(r.importo)*pct/100), data_scadenza:r.data, pagata:false,
      stagione:STAGIONE_CORRENTE, trattativa_id:String(t.id)
    })).filter(r=>r.importo>0);
    if(righe.length){
      let res=await sb.from('rate_mercato').insert(righe).select();
      if(res.error) res=await sb.from('rate_mercato').insert(righe.map(({trattativa_id,...r})=>r)).select();
      if(!res.error&&typeof rateMercato!=='undefined') (res.data||[]).forEach(r=>rateMercato.push(r));
    }
  }
  await sb.from('diritti_rivendita').update({attivo:false,usato_il:new Date().toISOString(),usato_in_trattativa_id:String(t.id),importo_pagato:pagato,pagata_da:String(x.venditore)}).eq('id',d.id);
  return { pagato, beneficiario:d.beneficiario_id, percentuale:pct };
}

// Chiamata a fine trasferimento: chiude il diritto vecchio (pagandolo) e apre quello nuovo, se la trattativa lo prevede.
async function _rivApplica(t){
  try{
    const tipo=t.tipo||'';
    if(tipo.includes('Prestito')) return;                       // un prestito non è una rivendita
    const lista=[];
    if(tipo.includes('Scambio')){
      const cfg=Array.isArray(t.giocatori_config)?t.giocatori_config:[];
      const valore=gid=>{ const c=cfg.find(z=>String(z.giocatore_id)===String(gid)); return (c&&c.tipo!=='prestito'&&parseFloat(c.valore))||0; };
      const suoi=(t.giocatori_ids_richiesti&&t.giocatori_ids_richiesti.length)?t.giocatori_ids_richiesti:(t.giocatore_id?[t.giocatore_id]:[]);
      suoi.forEach(g=>lista.push({gid:g,venditore:t.squadra_cedente_id,prezzo:valore(g),rate:[]}));
      (t.giocatori_cambio_ids||[]).forEach(g=>lista.push({gid:g,venditore:t.squadra_acquirente_id,prezzo:valore(g),rate:[]}));
    }else if(t.giocatore_id){
      const rate=(Array.isArray(t.rate)?t.rate:[]).filter(r=>r&&parseFloat(r.importo)>0&&r.data);
      lista.push({gid:t.giocatore_id,venditore:t.squadra_cedente_id,prezzo:_importoImmediatoTrattativa(t),rate});
    }
    for(const x of lista){
      const r=await _rivConsuma(t,x);
      if(r&&r.pagato>0) showToast(`💸 Quota rivendita ${r.percentuale}% pagata: ${_trfM(r.pagato)}`);
    }
    if(tipo.includes('Scambio')){                       // ogni giocatore di uno scambio può avere la sua % (definitivi)
      for(const c of (Array.isArray(t.giocatori_config)?t.giocatori_config:[])){
        const pc=parseFloat(c.percentuale_rivendita)||0;
        if(c.tipo!=='definitivo'||!(pc>=1&&pc<=50)) continue;
        const mio=(t.giocatori_cambio_ids||[]).map(String).includes(String(c.giocatore_id));
        const venditore=mio?t.squadra_acquirente_id:t.squadra_cedente_id;
        const { error }=await sb.from('diritti_rivendita').insert({giocatore_id:String(c.giocatore_id),beneficiario_id:String(venditore),percentuale:pc,trattativa_id:String(t.id),attivo:true});
        if(error) throw error;
      }
    }
    const pct=parseFloat(t.percentuale_rivendita)||0;
    if(!tipo.includes('Scambio')&&t.giocatore_id&&pct>=1&&pct<=50){
      const { error }=await sb.from('diritti_rivendita').insert({giocatore_id:String(t.giocatore_id),beneficiario_id:String(t.squadra_cedente_id),percentuale:pct,trattativa_id:String(t.id),attivo:true});
      if(error) throw error;
    }
  }catch(e){
    console.error('Futura rivendita:',e);
    showToast('⚠️ Trasferimento eseguito, ma la % di futura rivendita non è stata gestita: controllala a mano','error');
  }
}

// Da chiamare quando un giocatore viene svincolato: paga la % sulla cifra dello svincolo (se è > 0) e chiude il diritto.
async function applicaRivendutaSvincolo(giocatoreId, squadraSvincolanteId, importoSvincolo){
  const d=await _rivDiritto(giocatoreId);
  if(!d) return null;
  const pct=parseFloat(d.percentuale)||0;
  const imp=Math.max(0,parseFloat(importoSvincolo)||0);
  const g=giocatoriDB.find(z=>String(z.id)===String(giocatoreId));
  let pagato=0;
  if(String(d.beneficiario_id)!==String(squadraSvincolanteId)&&pct>0&&imp>0){
    const quota=Math.round(imp*pct/100);
    if(await _rivMuovi(squadraSvincolanteId,d.beneficiario_id,quota,`Quota rivendita ${pct}% (svincolo) · ${g?g.nome:'Giocatore'}`)) pagato=quota;
  }
  await sb.from('diritti_rivendita').update({attivo:false,usato_il:new Date().toISOString(),usato_in_trattativa_id:null,importo_pagato:pagato,pagata_da:String(squadraSvincolanteId)}).eq('id',d.id);
  return { pagato, beneficiario:d.beneficiario_id, percentuale:pct };
}

// Annullando una trattativa: si restituisce la quota pagata, si riapre il diritto che aveva chiuso e si toglie quello che aveva creato.
async function _rivAnnulla(t){
  try{
    const { data }=await sb.from('diritti_rivendita').select('*').eq('usato_in_trattativa_id',String(t.id));
    for(const d of (data||[])){
      if(d.importo_pagato>0&&d.pagata_da) await _rivMuovi(d.beneficiario_id,d.pagata_da,d.importo_pagato,'Annullata quota rivendita');
      await sb.from('diritti_rivendita').update({attivo:true,usato_il:null,usato_in_trattativa_id:null,importo_pagato:null,pagata_da:null}).eq('id',d.id);
    }
    await sb.from('diritti_rivendita').delete().eq('trattativa_id',String(t.id)).eq('attivo',true);
  }catch(e){ console.error('Annulla rivendita:',e); showToast('⚠️ Controlla a mano la % di rivendita di questa trattativa','error'); }
}


// ══════════════════════════════════════════════
// PRESTITI: trattativa attiva, obbligo di riscatto automatico
// ══════════════════════════════════════════════
// Trova la trattativa di prestito di un giocatore (anche dentro uno scambio) e la sua configurazione.
function _trattativaPrestito(g){
  const lista=(typeof trattativeDB!=='undefined'?trattativeDB:[]).filter(t=>t.stato==='approvata'||t.stato==='completata');
  let best=null;
  lista.forEach(t=>{
    const tipo=t.tipo||'';
    let cfg=null;
    if(tipo.includes('Scambio')){
      const ids=[...(t.giocatori_ids_richiesti||[]),...(t.giocatori_cambio_ids||[]),t.giocatore_id].map(String);
      if(!ids.includes(String(g.id))) return;
      cfg=(t.giocatori_config||[]).find(c=>String(c.giocatore_id)===String(g.id));
      if(!cfg||!String(cfg.tipo||'').startsWith('prestito')) return;
    }else if(tipo.includes('Prestito')&&String(t.giocatore_id)===String(g.id)){
      cfg=(t.giocatori_config||[]).find(c=>String(c.giocatore_id)===String(g.id))||{};
    }else return;
    if(!best||new Date(t.created_at||0)>new Date(best.t.created_at||0)) best={t,cfg};
  });
  return best;
}

// Il riscatto è obbligatorio? Obbligo puro; oppure "diritto che diventa obbligo" se ha fatto le presenze richieste.
function _obbligoDovuto(g,tp){
  if(!tp||!(parseFloat(g.riscatto)>0)) return false;
  const t=tp.t, tipo=t.tipo||'';
  if(tipo.includes('Scambio')){
    const c=tp.cfg||{};
    if(c.tipo==='prestito_obbligo') return true;
    if(c.tipo==='prestito_diritto_obbligo'){ const n=parseInt(c.presenze_obbligo)||0; return n>0&&(parseInt(g.presenze)||0)>=n; }
    return false;
  }
  if(tipo.includes('Obbligo di Riscatto')) return true;
  if(tipo.includes('diventa Obbligo')){
    const n=parseInt((t.condizioni_obbligo||{}).presenze)||0;
    return n>0&&(parseInt(g.presenze)||0)>=n;
  }
  return false;
}

// Dopo un riscatto (voluto o obbligatorio): paga l'eventuale diritto di rivendita di prima e registra quello nuovo.
async function _rivDopoRiscatto(tp,g,venditoreId,prezzo){
  const t=tp.t;
  const r0=await _rivConsuma(t,{gid:g.id,venditore:venditoreId,prezzo,rate:[]});
  if(r0&&r0.pagato>0) showToast(`💸 Quota rivendita ${r0.percentuale}% pagata: ${_trfM(r0.pagato)}`);
  const pct=parseFloat(String(t.tipo||'').includes('Scambio')?(tp.cfg||{}).percentuale_rivendita:t.percentuale_rivendita)||0;
  if(pct>=1&&pct<=50){
    const { error }=await sb.from('diritti_rivendita').insert({giocatore_id:String(g.id),beneficiario_id:String(venditoreId),percentuale:pct,trattativa_id:String(t.id),attivo:true});
    if(error) throw error;
  }
}

// Esegue il riscatto obbligatorio alla scadenza: chi ha il giocatore paga la cifra a chi lo aveva prestato e lo tiene definitivo.
// Se il budget non basta si va in negativo (penalità). Se un altro dispositivo l'ha già eseguito, ci si ferma.
async function eseguiRiscattoObbligatorio(g,tp){
  const sq=squadreDB.find(x=>String(x.id)===String(g.squadra_id));
  const sqPropr=squadreDB.find(x=>String(x.id)===String(g.squadra_propr));
  const prezzo=Math.round(parseFloat(g.riscatto)||0);
  if(!sq||!sqPropr||!(prezzo>0)) return false;
  const upd={contratto:'Titolo Definitivo',badge:null,squadra_propr:null,scadenza:null,riscatto:null,scadenza_riscatto:null,squadra_originale_id:null};
  const claim=await sb.from('giocatori').update(upd).eq('id',g.id).eq('badge','P').select();
  if(claim.error||!claim.data||!claim.data.length) return false;           // già eseguito altrove
  try{
    await _rivMuovi(sq.id,sqPropr.id,prezzo,`Riscatto obbligatorio: ${g.nome}`);
    await sb.from('trattative').update({stato:'completata'}).eq('id',tp.t.id);
    const tIdx=trattativeDB.findIndex(x=>x.id===tp.t.id); if(tIdx>=0) trattativeDB[tIdx].stato='completata';
    try{ await _rivDopoRiscatto(tp,g,sqPropr.id,prezzo); }
    catch(e){ console.warn('Futura rivendita obbligo:',e.message); showToast('⚠️ Riscatto fatto, ma la % di futura rivendita non è stata gestita: controllala a mano','error'); }
  }finally{
    const gIdx=giocatoriDB.findIndex(x=>String(x.id)===String(g.id));
    if(gIdx>=0) giocatoriDB[gIdx]={...giocatoriDB[gIdx],...upd};
  }
  logStoricoGiocatore(g.id,'riscatto',{squadra_da:sqPropr.id,squadra_a:sq.id,tipo_contratto:'Titolo Definitivo',importo:prezzo,note:'Obbligo di riscatto a scadenza'});
  showToast(`🔒 Obbligo di riscatto: ${g.nome} resta a ${sq.nome} (${_trfM(prezzo)} a ${sqPropr.nome})`);
  if(sq.budget<0) showToast(`⚠️ ${sq.nome} chiude in negativo dopo il riscatto di ${g.nome}`,'error');
  return true;
}


// Dopo un trasferimento sposta le righe di stipendio dei giocatori coinvolti (funzione in bilancio.js)
async function _stipDopoTrasf(t){
  if(typeof stipendiDopoTrasferimento!=='function') return;
  const tipo=t.tipo||'';
  const cfgs=Array.isArray(t.giocatori_config)?t.giocatori_config:[];
  const mov=[];
  if(tipo.includes('Scambio')){
    const suoi=(t.giocatori_ids_richiesti&&t.giocatori_ids_richiesti.length)?t.giocatori_ids_richiesti:(t.giocatore_id?[t.giocatore_id]:[]);
    suoi.forEach(g=>mov.push({gid:g,da:t.squadra_cedente_id,a:t.squadra_acquirente_id}));
    (t.giocatori_cambio_ids||[]).forEach(g=>mov.push({gid:g,da:t.squadra_acquirente_id,a:t.squadra_cedente_id}));
    mov.forEach(m=>{ const c=cfgs.find(x=>String(x.giocatore_id)===String(m.gid))||{}; m.prestito=String(c.tipo||'').startsWith('prestito'); m.pO=c.stipendio_pct_ospite!=null?c.stipendio_pct_ospite:100; });
  }else if(t.giocatore_id){
    const c=cfgs[0]||{};
    mov.push({gid:t.giocatore_id,da:t.squadra_cedente_id,a:t.squadra_acquirente_id,prestito:tipo.includes('Prestito'),pO:c.stipendio_pct_ospite!=null?c.stipendio_pct_ospite:100});
  }
  for(const m of mov){
    await stipendiDopoTrasferimento(m.gid,m.da,m.a,m.prestito?{pO:m.pO,holder:m.a,prop:m.da}:null);
  }
}
