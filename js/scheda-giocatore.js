// ===== SCHEDA GIOCATORE =====
let giocatoreModificaDaScheda=null;
function apriModificaDaScheda(){
  if(!giocatoreSchedaAttiva) return;
  document.getElementById('modal-giocatore').classList.remove('open');
  apriModificaGiocatore();
  setTimeout(()=>selezionaGiocatoreAdmin(giocatoreSchedaAttiva.id),150);
}

function apriTrattativaDaScheda(){
  if(!giocatoreSchedaAttiva) return;
  document.getElementById('modal-giocatore').classList.remove('open');
  apriNuovaTrattativa(giocatoreSchedaAttiva);
}

function apriGiocatoreConTrattativa(gId){
  apriGiocatore(gId).then(()=>{
    const btn=document.getElementById('mg-trattativa-btn');
    if(btn) btn.style.display='block';
  });
}

async function apriGiocatore(gId){
  // Carica SEMPRE i dati freschi dal DB
  const{data:gFresh,error}=await sb.from('giocatori').select('*').eq('id',gId).single();
  const g=gFresh||(giocatoriDB.find(x=>String(x.id)===String(gId)));
  if(!g) return;
  // Aggiorna cache locale
  if(gFresh){
    const idx=giocatoriDB.findIndex(x=>String(x.id)===String(gId));
    if(idx>=0) giocatoriDB[idx]={...giocatoriDB[idx],...gFresh};
  }
  giocatoreSchedaAttiva=g;
  const sq=squadreDB.find(s=>s.id===g.squadra_id);
  document.getElementById('mg-title').textContent=g.nome.toUpperCase();
  // Bottone modifica: visibile SOLO se admin
  const editBtn=document.getElementById('mg-edit-btn');
  if(editBtn) editBtn.style.display=adminLoggato?'block':'none';
  const coloreC={'Titolo Definitivo':'var(--verde)','Titolo Definitivo con Clausola Recompra':'var(--argento)','Prestito Secco':'var(--blu)','Prestito con Diritto di Riscatto':'var(--oro)','Prestito con Obbligo di Riscatto':'var(--rosso)'}[g.contratto]||'var(--verde)';
  document.getElementById('mg-body').innerHTML=`
    <div class="player-hero">
      <div class="player-photo">${g.foto_url?`<img src="${g.foto_url}">`:iniziali(g.nome)}</div>
      <div>
        <div class="player-nome">${g.nome}</div>
        <div class="player-tags">
          <span class="g-ruolo ${ruoloColor(g.ruolo)}" style="font-size:12px;padding:3px 8px">${ruoloNome(g.ruolo)}</span>
          ${g.badge==='C'?'<span class="g-badge badge-c">CAPITANO</span>':''}
          ${g.badge==='V'?'<span class="g-badge badge-v">VICE CAP.</span>':''}
          ${g.badge==='P'?'<span class="g-badge badge-p">IN PRESTITO</span>':''}
          ${g.promosso?'<span class="g-badge badge-prom">PROMOSSO</span>':''}
        </div>
        <div style="font-family:'Space Mono',monospace;font-size:11px;color:var(--testo-dim)">Maglia #<span style="color:var(--verde);font-weight:700;font-size:14px">${g.maglia||'—'}</span></div>
      </div>
    </div>
    <div class="player-section">
      <div class="player-section-title">📋 Anagrafica</div>
      <div class="player-grid">
        <div class="player-info-item"><div class="pii-label">Età</div><div class="pii-val">${g.eta?g.eta+' anni':'—'}</div></div>
        <div class="player-info-item"><div class="pii-label">Data Nascita</div><div class="pii-val" style="font-size:11px">${g.data_nascita||'—'}</div></div>
        <div class="player-info-item"><div class="pii-label">Squadra Fantasy</div><div class="pii-val" style="font-size:11px">${sq?sq.nome:'—'}</div></div>
        <div class="player-info-item"><div class="pii-label">Club Attuale</div><div class="pii-val" style="font-size:11px;color:var(--blu)">${g.club_reale||'—'}</div></div>
      </div>
    </div>
    <div class="player-section">
      <div class="player-section-title">💰 Valori di Mercato</div>
      <div class="player-grid">
        <div class="player-info-item" style="border-left:3px solid var(--oro)"><div class="pii-label">Quotazione TM</div><div class="pii-val oro" style="font-size:20px;font-weight:700">${g.quotazione?g.quotazione+'M€':'—'}</div></div>
        <div class="player-info-item" style="border-left:3px solid var(--verde)"><div class="pii-label">Stipendio Netto</div><div class="pii-val verde" style="font-size:20px;font-weight:700">${g.stipendio?g.stipendio+'M€':'—'}</div></div>
      </div>
    </div>
    <div class="player-section">
      <div class="player-section-title">📄 Contratto</div>
      <div class="contratto-box" style="border-left-color:${coloreC}">
        <div class="contratto-tipo" style="color:${coloreC}">${g.contratto||'—'}</div>
        ${g.scadenza?`<div class="contratto-row"><span class="label">Scadenza</span><span class="val" style="color:var(--rosso)">${g.scadenza}</span></div>`:''}
        ${g.squadra_propr?`<div class="contratto-row"><span class="label">Proprietario</span><span class="val">${g.squadra_propr}</span></div>`:''}
        ${g.riscatto?`<div class="contratto-row"><span class="label">Riscatto</span><span class="val" style="color:var(--oro)">${fmtNum(g.riscatto)} FM</span></div>`:''}
        ${g.clausole_recompra?.length?g.clausole_recompra.map(c=>`<div class="contratto-row"><span class="label">🔄 Contro-riscatto ${c.anno}</span><span class="val" style="color:orange">${fmtNum(c.importo)} FM</span></div>`).join(''):''}
        ${g.clausola?`<div class="contratto-row"><span class="label">Clausola recompra</span><span class="val" style="color:var(--argento)">${fmtNum(g.clausola)} FM</span></div>`:''}
        ${g.rivendita?`<div class="contratto-row"><span class="label">% Futura rivendita</span><span class="val" style="color:var(--verde)">${g.rivendita}%</span></div>`:''}
        ${(g.contratto?.includes('Diritto')||g.contratto?.includes('Obbligo'))&&g.riscatto&&utenteLoggato&&utenteLoggato.id===g.squadra_id?`
        <button onclick="esercitaRiscatto(${g.id})" style="width:100%;margin-top:12px;background:rgba(255,215,0,0.15);color:var(--oro);border:1px solid rgba(255,215,0,0.4);font-family:'Bebas Neue',sans-serif;font-size:15px;letter-spacing:1px;padding:10px;border-radius:8px;cursor:pointer">
          🔑 ESERCITA RISCATTO — ${fmtNum(g.riscatto)} FM
        </button>`:''}
      </div>
    </div>
    <div class="player-section" style="border-bottom:none">
      <div class="player-section-title">⚽ Statistiche</div>
      <div class="stats-row">
        <div class="stat-box"><div class="stat-box-val">${g.gol||0}</div><div class="stat-box-label">Gol</div></div>
        <div class="stat-box"><div class="stat-box-val">${g.assist||0}</div><div class="stat-box-label">Assist</div></div>
        <div class="stat-box"><div class="stat-box-val">${g.mv||'—'}</div><div class="stat-box-label">Media V.</div></div>
        <div class="stat-box"><div class="stat-box-val">${g.presenze||0}</div><div class="stat-box-label">Presenze</div></div>
      </div>
    </div>
    <div class="player-section" style="border-bottom:none">
      <div class="player-section-title">📜 Storia Carriera</div>
      <div id="mg-storico"></div>
    </div>`;
  document.getElementById('modal-giocatore').classList.add('open');
  renderStoricoGiocatore(g.id);
}

// ===== STORIA CARRIERA =====
async function renderStoricoGiocatore(gId){
  const box=document.getElementById('mg-storico');
  if(!box) return;
  box.innerHTML='<div style="padding:10px 0;color:var(--testo-dim);font-size:12px">Caricamento storico...</div>';
  try{
    const{data,error}=await sb.from('storico_giocatore').select('*').eq('giocatore_id',gId).order('created_at',{ascending:false});
    if(error) throw error;
    if(!data||!data.length){
      box.innerHTML='<div style="padding:10px 0;color:var(--testo-dim);font-size:12px;font-style:italic">Nessuno storico ancora registrato. Da qui in poi ogni trasferimento, prestito, riscatto o cambio maglia verrà tracciato automaticamente.</div>';
      return;
    }
    const icone={trasferimento:'💼',prestito:'🔄',rientro_prestito:'↩️',riscatto:'🔑',scambio:'🔀',svincolo:'🔓',modifica_admin:'✏️'};
    const labelEvento={trasferimento:'Trasferimento',prestito:'Prestito',rientro_prestito:'Rientro da prestito',riscatto:'Riscatto esercitato',scambio:'Scambio',svincolo:'Svincolo',modifica_admin:'Aggiornamento dati'};
    const nomeSq=id=>id?(squadreDB.find(s=>String(s.id)===String(id))?.nome||id):null;

    // Raggruppa per stagione mantenendo l'ordine (più recente prima)
    const stagioni=[];
    const perStagione={};
    for(const r of data){
      if(!perStagione[r.stagione]){perStagione[r.stagione]=[];stagioni.push(r.stagione);}
      perStagione[r.stagione].push(r);
    }

    box.innerHTML=stagioni.map(st=>{
      const eventi=perStagione[st];
      const maglieStagione=[...new Set(eventi.filter(e=>e.numero_maglia).map(e=>e.numero_maglia))];
      return `<div style="margin-bottom:14px">
        <div style="font-family:'Bebas Neue',sans-serif;font-size:13px;letter-spacing:1px;color:var(--oro);margin-bottom:6px;display:flex;align-items:center;gap:8px">
          📅 STAGIONE ${st}
          ${maglieStagione.length?`<span style="font-family:'Space Mono',monospace;font-size:11px;color:var(--testo-dim)">— Maglia ${maglieStagione.map(m=>'#'+m).join(', ')}</span>`:''}
        </div>
        ${eventi.map(e=>{
          const da=nomeSq(e.squadra_da), a=nomeSq(e.squadra_a);
          let movimento='';
          if(da&&a) movimento=`${da} → ${a}`;
          else if(a) movimento=`→ ${a}`;
          else if(da) movimento=`${da} →`;
          return `<div style="display:flex;gap:8px;padding:6px 0;border-bottom:1px solid var(--grigio-chiaro);font-size:12px">
            <div style="flex-shrink:0">${icone[e.evento]||'•'}</div>
            <div style="flex:1">
              <div style="font-weight:600">${labelEvento[e.evento]||e.evento}${movimento?' — '+movimento:''}</div>
              <div style="color:var(--testo-dim);font-size:11px;margin-top:2px">
                ${e.tipo_contratto?e.tipo_contratto+' • ':''}${e.importo?fmtNum(e.importo)+' FM • ':''}${new Date(e.created_at).toLocaleDateString('it-IT')}
              </div>
              ${e.note?`<div style="color:var(--testo-dim);font-size:11px;font-style:italic;margin-top:2px">${e.note}</div>`:''}
            </div>
          </div>`;
        }).join('')}
      </div>`;
    }).join('');
  }catch(e){
    box.innerHTML='<div style="padding:10px 0;color:var(--rosso);font-size:12px">Errore caricamento storico: '+e.message+'</div>';
  }
}

// ===== ESERCITA RISCATTO =====
async function esercitaRiscatto(gId){
  const g=giocatoriDB.find(x=>String(x.id)===String(gId));
  if(!g||!g.riscatto) return;
  const sq=squadreDB.find(s=>s.id===g.squadra_id);
  const sqPropr=squadreDB.find(s=>String(s.id)===String(g.squadra_propr));

  if(!sq||!sqPropr){showToast('❌ Errore squadre','error');return;}
  if((sq.budget||0)<g.riscatto){
    showToast(`❌ Budget insufficiente! Servono ${fmtNum(g.riscatto)} FM, hai ${fmtNum(sq.budget)} FM`,'error');
    return;
  }

  if(!confirm(`🔑 ESERCITA RISCATTO\n\n${g.nome} diventa definitivamente tuo!\nCosto: ${fmtNum(g.riscatto)} FM\nIl pagamento andrà a: ${sqPropr.nome}\n\nConfermi?`)) return;

  try{
    // 1. Aggiorna giocatore — diventa titolo definitivo
    const upd={
      contratto:'Titolo Definitivo',
      badge: g.badge==='C'||g.badge==='V'?g.badge:null,
      squadra_propr:null,
      scadenza:null,
      riscatto:null,
      scadenza_riscatto:null,
      squadra_originale_id:null,
    };
    const{error:e1}=await sb.from('giocatori').update(upd).eq('id',g.id);
    if(e1) throw e1;

    // 2. Budget: sq paga, sqPropr incassa
    const saldoSqPrima=sq.budget||0;
    const saldoProprPrima=sqPropr.budget||0;
    const nuovoSq=saldoSqPrima-g.riscatto;
    const nuovoPropr=saldoProprPrima+g.riscatto;
    await sb.from('squadre').update({budget:nuovoSq}).eq('id',sq.id);
    await sb.from('squadre').update({budget:nuovoPropr}).eq('id',sqPropr.id);
    sq.budget=nuovoSq;
    sqPropr.budget=nuovoPropr;

    // 3. Log movimenti
    try{
      await sb.from('movimenti_budget').insert([
        {squadra_id:sq.id,importo:-g.riscatto,tipo:'uscita',descrizione:`Riscatto: ${g.nome}`,saldo_prima:saldoSqPrima,saldo_dopo:nuovoSq},
        {squadra_id:sqPropr.id,importo:g.riscatto,tipo:'entrata',descrizione:`Riscatto: ${g.nome}`,saldo_prima:saldoProprPrima,saldo_dopo:nuovoPropr}
      ]);
    }catch(e){console.warn('Log riscatto:',e.message);}

    // 4. Marca trattativa come completata
    const tp=(typeof _trattativaPrestito==='function')?_trattativaPrestito(g):null;
    const trat=tp?tp.t:trattativeDB.find(t=>String(t.giocatore_id)===String(g.id)&&t.stato==='approvata');
    if(trat) await sb.from('trattative').update({stato:'completata'}).eq('id',trat.id);

    // 4b. Futura rivendita: il riscatto è una vendita. Si paga l'eventuale diritto di prima (sul prezzo del riscatto)
    //     e, se il prestito lo prevedeva, si registra la % di rivendita per chi ha prestato il giocatore.
    try{
      if(tp&&typeof _rivDopoRiscatto==='function') await _rivDopoRiscatto(tp,g,sqPropr.id,g.riscatto);
    }catch(e){console.warn('Futura rivendita riscatto:',e.message);showToast('⚠️ Riscatto fatto, ma la % di futura rivendita non è stata gestita: controllala a mano','error');}

    // 5. Aggiorna DB locale
    const gIdx=giocatoriDB.findIndex(x=>String(x.id)===String(g.id));
    if(gIdx>=0) giocatoriDB[gIdx]={...giocatoriDB[gIdx],...upd};

    showToast(`✅ Riscatto esercitato! ${g.nome} è tuo definitivamente!`);
    document.getElementById('modal-giocatore').classList.remove('open');
    if(squadraAttiva) renderRosa(tabAttivoSq);

    logStoricoGiocatore(g.id,'riscatto',{
      squadra_da: sqPropr.id, squadra_a: sq.id,
      tipo_contratto: 'Titolo Definitivo', importo: g.riscatto,
    });

  }catch(e){showToast('❌ Errore: '+e.message,'error');}
}
