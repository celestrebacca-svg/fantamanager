// ===== DIREZIONE IMPORTO =====
function setDirezioneImporto(dir){
  const el=document.getElementById('trat-direzione-importo');
  if(el) el.value=dir;
  const btnPago=document.getElementById('btn-pago');
  const btnRicevo=document.getElementById('btn-ricevo');
  if(!btnPago||!btnRicevo) return;
  if(dir==='pago'){
    btnPago.style.borderColor='var(--rosso)';btnPago.style.background='rgba(255,68,68,0.15)';btnPago.style.color='var(--rosso)';
    btnRicevo.style.borderColor='var(--grigio-chiaro)';btnRicevo.style.background='transparent';btnRicevo.style.color='var(--testo-dim)';
  } else {
    btnRicevo.style.borderColor='var(--verde)';btnRicevo.style.background='rgba(0,255,135,0.15)';btnRicevo.style.color='var(--verde)';
    btnPago.style.borderColor='var(--grigio-chiaro)';btnPago.style.background='transparent';btnPago.style.color='var(--testo-dim)';
  }
}

// ===== DIREZIONE CONGUAGLIO SCAMBIO =====
function setDirezioneConguaglio(dir){
  const el=document.getElementById('trat-direzione-conguaglio');
  if(el) el.value=dir;
  const btnPago=document.getElementById('btn-conguaglio-pago');
  const btnRicevo=document.getElementById('btn-conguaglio-ricevo');
  if(!btnPago||!btnRicevo) return;
  if(dir==='pago'){
    btnPago.style.borderColor='var(--rosso)';btnPago.style.background='rgba(255,68,68,0.15)';btnPago.style.color='var(--rosso)';
    btnRicevo.style.borderColor='var(--grigio-chiaro)';btnRicevo.style.background='transparent';btnRicevo.style.color='var(--testo-dim)';
  } else {
    btnRicevo.style.borderColor='var(--verde)';btnRicevo.style.background='rgba(0,255,135,0.15)';btnRicevo.style.color='var(--verde)';
    btnPago.style.borderColor='var(--grigio-chiaro)';btnPago.style.background='transparent';btnPago.style.color='var(--testo-dim)';
  }
}


let bonusList=[];
const TIPI_BONUS=['gol','assist','presenze','media_voto','classifica'];
const LABEL_BONUS={gol:'⚽ Gol',assist:'🎯 Assist',presenze:'👟 Presenze',media_voto:'⭐ Media Voto',classifica:'🏆 Posizione in classifica'};

function toggleBonus(){
  const checked=document.getElementById('trat-usa-bonus').checked;
  document.getElementById('campo-bonus').style.display=checked?'block':'none';
  if(checked&&bonusList.length===0) aggiungiBonus();
}

function aggiungiBonus(){
  if(bonusList.length>=5){showToast('Max 5 bonus','error');return;}
  bonusList.push({tipo:'gol',soglia:'',importo:''});
  renderBonusLista();
}

function renderBonusLista(){
  document.getElementById('bonus-lista').innerHTML=bonusList.map((b,i)=>`
    <div style="background:var(--grigio-scuro);border-radius:8px;padding:10px;margin-bottom:8px;border-left:3px solid var(--verde)">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <span style="font-size:11px;font-weight:700;color:var(--verde)">BONUS ${i+1}</span>
        <button onclick="bonusList.splice(${i},1);renderBonusLista()" style="background:rgba(255,68,68,0.15);border:none;color:var(--rosso);border-radius:4px;padding:3px 8px;cursor:pointer;font-size:11px">✕ Rimuovi</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:6px">
        <div>
          <div style="font-size:10px;color:var(--testo-dim);margin-bottom:4px">OBIETTIVO</div>
          <select onchange="bonusList[${i}].tipo=this.value" style="width:100%;background:var(--grigio-medio);border:1px solid var(--grigio-chiaro);border-radius:6px;padding:7px 8px;color:var(--testo);font-size:13px;outline:none">
            ${TIPI_BONUS.map(t=>`<option value="${t}" ${b.tipo===t?'selected':''}>${LABEL_BONUS[t]}</option>`).join('')}
          </select>
        </div>
        <div>
          <div style="font-size:10px;color:var(--testo-dim);margin-bottom:4px">${b.tipo==='classifica'?'ENTRO POSIZIONE N.':'SOGLIA MINIMA'}</div>
          <input class="form-input" type="number" value="${b.soglia}" oninput="bonusList[${i}].soglia=this.value" placeholder="${b.tipo==='media_voto'?'Es. 6.5':b.tipo==='classifica'?'Es. 4':'Es. 10'}" style="padding:7px 8px;font-size:13px" step="${b.tipo==='media_voto'?'0.1':'1'}" min="0">
        </div>
      </div>
      <div>
        <div style="font-size:10px;color:var(--testo-dim);margin-bottom:4px">IMPORTO BONUS (FM)</div>
        <input class="form-input" type="text" value="${b.importo}" oninput="bonusList[${i}].importo=this.value" placeholder="Es. 2.5 o 2500000 (M)" style="padding:7px 8px;font-size:13px">
      </div>
    </div>`).join('');
}

// Aggiorna placeholder bonus quando cambia tipo
document.addEventListener('change',function(e){
  if(e.target.tagName==='SELECT'&&e.target.closest('#bonus-lista')){
    renderBonusLista();
  }
});

// Mostra direzione conguaglio solo se c'è un importo
document.addEventListener('input',function(e){
  if(e.target.id==='trat-conguaglio'){
    const val=parseM(e.target.value)||0;
    const campo=document.getElementById('campo-direzione-conguaglio');
    if(campo) campo.style.display=val>0?'block':'none';
  }
});

function apriNuovaTrattativa(giocatore=null){
  if(!utenteLoggato){showToast('❌ Devi essere loggato','error');return;}
  trattativaGiocatoreTarget=giocatore;
  rateList=[];
  giocatoriCambioSelezionati=[];
  giocatoriSuoiSelezionati=[];
  clausoleRecompraTemp={};
  bonusList=[];
  defReset();
  prReset();
  scExtra={};

  // Info giocatore target
  const info=document.getElementById('trattativa-giocatore-info');
  if(giocatore){
    info.style.display='flex';
    document.getElementById('trat-avatar').innerHTML=giocatore.foto_url?`<img src="${giocatore.foto_url}" style="width:32px;height:32px;object-fit:cover;border-radius:50%">`:iniziali(giocatore.nome);
    document.getElementById('trat-nome').textContent=giocatore.nome;
    const sqG=squadreDB.find(s=>s.id===giocatore.squadra_id);
    document.getElementById('trat-squadra').textContent=(sqG?sqG.nome:'—')+' • '+ruoloNome(giocatore.ruolo);
  }else{
    info.style.display='none';
  }

  // Reset
  document.getElementById('trat-tipo').value='Titolo Definitivo';
  document.getElementById('trat-importo').value='';
  setDirezioneImporto('pago');
  document.getElementById('trat-note').value='';
  document.getElementById('trat-rivendita').value='';
  document.getElementById('trat-conguaglio').value='';
  setDirezioneConguaglio('pago');
  document.getElementById('campo-direzione-conguaglio').style.display='none';
  document.getElementById('rate-lista').innerHTML='';
  document.getElementById('trat-usa-rate').checked=false;
  document.getElementById('campo-rate-inline').style.display='none';
  document.getElementById('trat-usa-bonus').checked=false;
  document.getElementById('campo-bonus').style.display='none';
  aggiornaCampiTrattativa();
  renderGiocatoriCambio();
  document.getElementById('modal-trattativa').classList.add('open');
}

let giocatoriCambioSelezionati=[];
let giocatoriSuoiSelezionati=[];

function renderGiocatoriCambio(){
  if(!utenteLoggato||!trattativaGiocatoreTarget) return;
  const sqAvversaria=trattativaGiocatoreTarget.squadra_id;

  // I MIEI
  const miei=giocatoriDB.filter(g=>g.squadra_id===utenteLoggato.id);
  document.getElementById('trat-miei-lista').innerHTML=miei.map(g=>`
    <div onclick="toggleMio(${g.id})" style="display:flex;align-items:center;gap:8px;padding:7px 10px;border-bottom:1px solid var(--grigio-chiaro);cursor:pointer;background:${giocatoriCambioSelezionati.includes(g.id)?'rgba(0,255,135,0.08)':''}">
      <div style="width:14px;height:14px;border-radius:3px;border:2px solid ${giocatoriCambioSelezionati.includes(g.id)?'var(--verde)':'var(--grigio-chiaro)'};background:${giocatoriCambioSelezionati.includes(g.id)?'var(--verde)':'transparent'};flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:9px">${giocatoriCambioSelezionati.includes(g.id)?'✓':''}</div>
      <div style="width:24px;height:24px;border-radius:50%;background:var(--grigio-chiaro);display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;flex-shrink:0;overflow:hidden">${g.foto_url?`<img src="${g.foto_url}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`:iniziali(g.nome)}</div>
      <div style="flex:1;min-width:0"><div style="font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${g.nome}</div><div style="font-size:9px;color:var(--testo-dim)">${g.ruolo}</div></div>
    </div>`).join('');
  document.getElementById('miei-count').textContent=giocatoriCambioSelezionati.length;

  // SUOI
  const suoi=giocatoriDB.filter(g=>g.squadra_id===sqAvversaria);
  document.getElementById('trat-suoi-lista').innerHTML=suoi.map(g=>`
    <div onclick="toggleSuo(${g.id})" style="display:flex;align-items:center;gap:8px;padding:7px 10px;border-bottom:1px solid var(--grigio-chiaro);cursor:pointer;background:${giocatoriSuoiSelezionati.includes(g.id)?'rgba(68,136,255,0.08)':''}">
      <div style="width:14px;height:14px;border-radius:3px;border:2px solid ${giocatoriSuoiSelezionati.includes(g.id)?'var(--blu)':'var(--grigio-chiaro)'};background:${giocatoriSuoiSelezionati.includes(g.id)?'var(--blu)':'transparent'};flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:9px;color:var(--nero)">${giocatoriSuoiSelezionati.includes(g.id)?'✓':''}</div>
      <div style="width:24px;height:24px;border-radius:50%;background:var(--grigio-chiaro);display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;flex-shrink:0;overflow:hidden">${g.foto_url?`<img src="${g.foto_url}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`:iniziali(g.nome)}</div>
      <div style="flex:1;min-width:0"><div style="font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${g.nome}</div><div style="font-size:9px;color:var(--testo-dim)">${g.ruolo}</div></div>
    </div>`).join('');
  document.getElementById('suoi-count').textContent=giocatoriSuoiSelezionati.length;
}

function toggleMio(gId){
  const idx=giocatoriCambioSelezionati.indexOf(gId);
  if(idx>=0) giocatoriCambioSelezionati.splice(idx,1);
  else giocatoriCambioSelezionati.push(gId);
  renderGiocatoriCambio();
  aggiornaDettagliScambio();
}

function toggleSuo(gId){
  const idx=giocatoriSuoiSelezionati.indexOf(gId);
  if(idx>=0) giocatoriSuoiSelezionati.splice(idx,1);
  else giocatoriSuoiSelezionati.push(gId);
  renderGiocatoriCambio();
  aggiornaDettagliScambio();
}

function aggiornaDettagliScambio(){
  const tutti=[...giocatoriCambioSelezionati,...giocatoriSuoiSelezionati];
  const div=document.getElementById('scambio-dettagli-giocatori');
  const form=document.getElementById('scambio-giocatori-form');
  if(!div||!form) return;
  if(tutti.length===0){div.style.display='none';return;}
  div.style.display='block';
  form.innerHTML=tutti.map(gId=>{
    const g=giocatoriDB.find(x=>x.id===gId);
    if(!g) return '';
    const isMio=giocatoriCambioSelezionati.includes(gId);
    const col=isMio?'var(--verde)':'var(--blu)';
    const label=isMio?'🟢 Offro':'🔵 Voglio';
    return `<div style="background:var(--grigio);border:1px solid ${col}33;border-radius:8px;padding:10px 12px;margin-bottom:8px">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
        ${g.foto_url?`<img src="${g.foto_url}" style="width:28px;height:28px;border-radius:50%;object-fit:cover">`:''}
        <div>
          <div style="font-size:13px;font-weight:700">${g.nome}</div>
          <div style="font-size:10px;color:${col}">${label} — ${g.ruolo}</div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
        <div>
          <div style="font-size:10px;color:var(--testo-dim);margin-bottom:3px">Tipo</div>
          <select id="scambio-tipo-${gId}" class="form-select" style="font-size:12px;padding:6px 8px" onchange="toggleRecompraGiocatore(${gId})">
            <option value="definitivo">Definitivo</option>
            <option value="prestito">Prestito</option>
            <option value="prestito_riscatto">Prestito + Diritto Riscatto</option>
            <option value="prestito_diritto_obbligo">Prestito + Diritto che diventa Obbligo</option>
            <option value="prestito_obbligo">Prestito + Obbligo Riscatto</option>
          </select>
        </div>
        <div>
          <div style="font-size:10px;color:var(--testo-dim);margin-bottom:3px">Valore (M, opzionale)</div>
          <input class="form-input" type="text" id="scambio-valore-${gId}" placeholder="Es. 5 oppure 5.5" style="font-size:12px;padding:6px 8px">
        </div>
      </div>
      <div id="scambio-extra-${gId}"></div>
      <label style="display:flex;align-items:center;gap:6px;font-size:10px;cursor:pointer;margin:8px 0 0">
        <input type="checkbox" id="scambio-recompra-chk-${gId}" onchange="toggleRecompraGiocatore(${gId})"> Contro-riscatto (il cedente può riprenderselo in futuro)
      </label>
      <div id="scambio-recompra-box-${gId}" style="display:none;margin-top:6px">
        <div style="font-size:9px;color:var(--testo-dim);margin-bottom:4px">Puoi mettere più clausole con anni e importi diversi (es. 2027 a 35M, 2028 a 40M...)</div>
        <div id="scambio-recompra-lista-${gId}"></div>
        <button type="button" onclick="aggiungiClausolaRecompra(${gId})" style="background:none;border:1px dashed var(--grigio-chiaro);color:var(--testo-dim);font-size:10px;padding:5px 8px;border-radius:6px;cursor:pointer;width:100%;margin-top:4px">➕ Aggiungi clausola</button>
      </div>
    </div>`;
  }).join('');
  tutti.forEach(gId=>toggleRecompraGiocatore(gId));
}

let clausoleRecompraTemp={}; // gId -> [{anno, importo}]

// Dettagli per giocatore nello scambio: definitivo = % futura rivendita; prestito = scadenza, stipendio %, riscatto
let scExtra={};
function scGet(gId){
  if(!scExtra[gId]) scExtra[gId]={scadp:prScadenzaDefault(),stip:'100',risc:'',riscScad:prScadenzaDefault(),riv:'',pres:'25'};
  return scExtra[gId];
}
function scRenderExtra(gId){
  const box=document.getElementById(`scambio-extra-${gId}`);
  if(!box) return;
  const tipo=document.getElementById(`scambio-tipo-${gId}`)?.value||'definitivo';
  const e=scGet(gId);
  const inp="font-size:12px;padding:6px 8px";
  const campo=(lab,inner)=>`<div style="margin-top:6px"><div style="font-size:10px;color:var(--testo-dim);margin-bottom:3px">${lab}</div>${inner}</div>`;
  let h='';
  if(tipo==='definitivo'){
    h+=campo('% futura rivendita a chi cede (1-50, vuoto = nessuna)',`<input class="form-input" type="number" min="1" max="50" value="${_defEsc(e.riv)}" oninput="scGet(${gId}).riv=this.value" style="${inp}">`);
  }else{
    h+=campo('Scadenza prestito',`<input class="form-input" type="date" value="${_defEsc(e.scadp)}" onchange="scGet(${gId}).scadp=this.value" style="${inp}">`);
    h+=campo('Stipendio: % a chi lo riceve (il resto a chi lo presta)',`<input class="form-input" type="number" min="0" max="100" value="${_defEsc(e.stip)}" oninput="scGet(${gId}).stip=this.value" style="${inp}">`);
    if(tipo!=='prestito'){
      h+=campo('Cifra riscatto (M)',`<input class="form-input" type="text" inputmode="decimal" value="${_defEsc(e.risc)}" placeholder="Es. 40" oninput="scGet(${gId}).risc=this.value" style="${inp}">`);
      h+=campo('Scadenza riscatto',`<input class="form-input" type="date" value="${_defEsc(e.riscScad)}" onchange="scGet(${gId}).riscScad=this.value" style="${inp}">`);
      if(tipo==='prestito_diritto_obbligo') h+=campo('Se fa almeno questo numero di presenze il riscatto diventa obbligatorio',`<input class="form-input" type="number" min="1" value="${_defEsc(e.pres)}" oninput="scGet(${gId}).pres=this.value" style="${inp}">`);
      h+=campo('% futura rivendita se riscattato (1-50, vuoto = nessuna)',`<input class="form-input" type="number" min="1" max="50" value="${_defEsc(e.riv)}" oninput="scGet(${gId}).riv=this.value" style="${inp}">`);
    }
  }
  box.innerHTML=h;
}

function toggleRecompraGiocatore(gId){
  scRenderExtra(gId);
  const tipo=document.getElementById(`scambio-tipo-${gId}`)?.value;
  const chk=document.getElementById(`scambio-recompra-chk-${gId}`);
  const box=document.getElementById(`scambio-recompra-box-${gId}`);
  const label=chk?.closest('label')||chk?.parentElement;
  if(!chk||!box) return;
  // Ha senso su qualunque tipo tranne il prestito secco (che torna già da solo automaticamente)
  const disponibile=tipo!=='prestito';
  if(label) label.style.display=disponibile?'flex':'none';
  if(!disponibile) chk.checked=false;
  box.style.display=(disponibile&&chk.checked)?'block':'none';
  if(chk.checked&&!clausoleRecompraTemp[gId]) { clausoleRecompraTemp[gId]=[{anno:'',importo:''}]; renderClausoleRecompra(gId); }
}

function aggiungiClausolaRecompra(gId){
  if(!clausoleRecompraTemp[gId]) clausoleRecompraTemp[gId]=[];
  clausoleRecompraTemp[gId].push({anno:'',importo:''});
  renderClausoleRecompra(gId);
}

function renderClausoleRecompra(gId){
  const box=document.getElementById(`scambio-recompra-lista-${gId}`);
  if(!box) return;
  box.innerHTML=(clausoleRecompraTemp[gId]||[]).map((c,i)=>`
    <div style="display:flex;gap:6px;margin-bottom:5px;align-items:center">
      <input class="form-input" type="number" placeholder="Anno (es. 2027)" value="${c.anno}" oninput="clausoleRecompraTemp[${gId}][${i}].anno=this.value" style="flex:1;font-size:11px;padding:6px 8px">
      <input class="form-input" type="text" placeholder="Importo M (es. 35)" value="${c.importo}" oninput="clausoleRecompraTemp[${gId}][${i}].importo=this.value" style="flex:1;font-size:11px;padding:6px 8px">
      <button type="button" onclick="clausoleRecompraTemp[${gId}].splice(${i},1);renderClausoleRecompra(${gId})" style="background:rgba(255,68,68,0.15);border:none;color:var(--rosso);border-radius:6px;padding:6px 8px;cursor:pointer;flex-shrink:0">✕</button>
    </div>`).join('');
}

// ═══════════════════════════════════════════════
// TITOLO DEFINITIVO — modulo nuovo
// Cifra totale = somma delle rate. Rata 1 = subito. Le altre rate sono legate a un mercato e si pagano
// il 1 gennaio (invernale) o il 1 luglio (estivo). Recompra per anno, % futura rivendita, bonus.
// I dati si salvano nello stesso formato di prima (rate, acconto_immediato, bonus_performance, giocatori_config).
// ═══════════════════════════════════════════════
let defN=0, defRate=[{i:''}], defRecOn=false, defRec=[], defRiv='', defBonus=[];
const DEF_BONUS_TIPI=[['classifica','🏆 Tra le prime (classifica)',false],['trofeo','🏅 Trofei vinti',false],['presenze','👟 Presenze',true],['gol','⚽ Gol',true],['assist','🎯 Assist',true]];

function defReset(){ defN=0; defRate=[{i:''}]; defRecOn=false; defRec=[]; defRiv=''; defBonus=[]; }

// le prossime 7 sessioni di mercato (es. Inverno 2027, Estate 2027...)
function defMercati(){
  if(typeof _bilProssimiMercati==='function') return _bilProssimiMercati(7);
  const out=[],y=new Date().getFullYear(),oggi=new Date();
  for(let a=y;a<=y+4&&out.length<7;a++){ [['Inverno '+a,new Date(a,1,2,23,59)],['Estate '+a,new Date(a,8,1,23,59)]].forEach(([k,f])=>{ if(f>=oggi&&out.length<7) out.push(k); }); }
  return out;
}
function defDataMercato(k){ const [t,a]=String(k).split(' '); return t==='Inverno'?a+'-01-01':a+'-07-01'; }
function _defEsc(t){ return String(t==null?'':t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function _defOpt(lista,sel){ return lista.map(k=>`<option value="${_defEsc(k)}" ${k===sel?'selected':''}>${_defEsc(k)}</option>`).join(''); }
function _defM(v){ return typeof fmtM==='function'?fmtM(v):String(v); }

function defSetN(v){
  defN=parseInt(v)||0;
  if(defN===0) defRate=[{i:defRate[0]?defRate[0].i:''}];
  else{ const m=defMercati(); while(defRate.length<defN) defRate.push({m:m[Math.min(defRate.length-1,m.length-1)],i:''}); defRate=defRate.slice(0,defN); }
  defRender();
}
function defTot(){ return defRate.reduce((a,r)=>a+(parseM(r.i)||0),0); }
function defAggiornaTot(){ const el=document.getElementById('def-tot'); if(el) el.textContent=_defM(defTot()); }

function defRender(){
  const box=document.getElementById('campo-definitivo-nuovo');
  if(!box) return;
  const merc=defMercati();
  const estati=merc.filter(k=>k.startsWith('Estate'));
  const stile="padding:9px;font-size:14px";
  const card=(titolo,corpo,col)=>`<div style="background:var(--grigio-scuro);border:1px solid ${col||'var(--grigio-chiaro)'};border-radius:12px;padding:12px;margin-bottom:12px"><div style="font-family:'Bebas Neue',sans-serif;font-size:15px;letter-spacing:1px;color:var(--oro);margin-bottom:10px">${titolo}</div>${corpo}</div>`;
  // — pagamento —
  let pag=`<div style="display:flex;align-items:center;gap:8px;margin-bottom:10px"><span style="font-size:12px;min-width:74px">N. rate</span><select class="form-select" onchange="defSetN(this.value)" style="${stile}">${[0,1,2,3,4,5,6,7,8,9,10].map(n=>`<option value="${n}" ${n===defN?'selected':''}>${n===0?'0 (pago tutto subito)':n}</option>`).join('')}</select></div>`;
  if(defN===0){
    pag+=`<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><span style="font-size:12px;min-width:74px">Cifra</span><input class="form-input" type="text" inputmode="decimal" value="${_defEsc(defRate[0].i)}" placeholder="Es. 15 (milioni)" oninput="defRate[0].i=this.value;defAggiornaTot()" style="${stile}"><span style="font-size:11px;color:var(--testo-dim)">M · subito</span></div>`;
  }else defRate.forEach((r,k)=>{
    pag+=k===0
      ?`<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><span style="font-size:12px;min-width:74px">Rata 1</span><span style="font-size:12px;color:var(--verde);min-width:58px">Subito</span><input class="form-input" type="text" inputmode="decimal" value="${_defEsc(r.i)}" placeholder="Es. 40" oninput="defRate[0].i=this.value;defAggiornaTot()" style="${stile}"><span style="font-size:11px;color:var(--testo-dim)">M</span></div>`
      :`<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><span style="font-size:12px;min-width:74px">Rata ${k+1}</span><select class="form-select" onchange="defRate[${k}].m=this.value" style="${stile};flex:1.5">${_defOpt(merc,r.m)}</select><input class="form-input" type="text" inputmode="decimal" value="${_defEsc(r.i)}" placeholder="Es. 10" oninput="defRate[${k}].i=this.value;defAggiornaTot()" style="${stile};flex:1"><span style="font-size:11px;color:var(--testo-dim)">M</span></div>`;
  });
  pag+=`<div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px solid var(--grigio-chiaro);margin-top:6px"><span style="font-size:13px">Cifra totale</span><span id="def-tot" style="font-family:'Space Mono',monospace;font-weight:700;font-size:16px;color:var(--oro)">${_defM(defTot())}</span></div>`;
  if(defN>=2) pag+=`<div style="font-size:11px;color:var(--testo-dim);margin-top:6px">Le rate si pagano il 1 gennaio (mercato invernale) o il 1 luglio (mercato estivo).</div>`;
  // — recompra —
  let rec=`<select class="form-select" onchange="defRecOn=this.value==='si';if(defRecOn&&!defRec.length)defRec.push({m:'${estati[0]||''}',i:''});defRender()" style="${stile};margin-bottom:8px"><option value="no" ${!defRecOn?'selected':''}>No</option><option value="si" ${defRecOn?'selected':''}>Sì</option></select>`;
  if(defRecOn){
    defRec.forEach((r,k)=>{ rec+=`<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><span style="font-size:12px;min-width:44px">Entro</span><select class="form-select" onchange="defRec[${k}].m=this.value" style="${stile};flex:1.5">${_defOpt(estati,r.m)}</select><input class="form-input" type="text" inputmode="decimal" value="${_defEsc(r.i)}" placeholder="Es. 75" oninput="defRec[${k}].i=this.value" style="${stile};flex:1"><span style="font-size:11px;color:var(--testo-dim)">M</span><button type="button" onclick="defRec.splice(${k},1);defRender()" style="background:rgba(255,68,68,0.15);border:none;color:var(--rosso);border-radius:6px;padding:8px 10px;cursor:pointer">✕</button></div>`; });
    rec+=`<button type="button" class="btn-secondary" onclick="defRec.push({m:'${estati[Math.min(defRec.length,estati.length-1)]||''}',i:''});defRender()" style="font-size:12px;padding:6px 12px">+ Aggiungi anno</button><div style="font-size:11px;color:var(--testo-dim);margin-top:6px">Facoltativa: puoi mettere anche un solo anno.</div>`;
  }
  // — rivendita —
  const riv=`<div style="display:flex;align-items:center;gap:8px"><span style="font-size:12px;min-width:74px">% a te</span><input class="form-input" type="number" min="1" max="50" step="1" value="${_defEsc(defRiv)}" placeholder="Vuoto = nessuna" oninput="defRiv=this.value" style="${stile}"><span style="font-size:11px;color:var(--testo-dim);white-space:nowrap">da 1% a 50%</span></div><div style="font-size:11px;color:var(--testo-dim);margin-top:6px">Vale solo per la prima rivendita (anche se il giocatore viene svincolato, tranne a 0). Poi decide chi lo compra.</div>`;
  // — bonus —
  let bon='';
  defBonus.forEach((b,k)=>{
    const t=DEF_BONUS_TIPI.find(x=>x[0]===b.t)||DEF_BONUS_TIPI[0];
    const etichetta=b.t==='classifica'?'Entro la posizione':(b.t==='trofeo'?'Quanti trofei':'Totale da raggiungere');
    bon+=`<div style="background:var(--grigio-medio);border-radius:10px;padding:10px;margin-bottom:8px">
      <div style="display:flex;gap:8px;margin-bottom:8px"><select class="form-select" onchange="defBonus[${k}].t=this.value;defRender()" style="${stile}">${DEF_BONUS_TIPI.map(x=>`<option value="${x[0]}" ${x[0]===b.t?'selected':''}>${x[1]}</option>`).join('')}</select><button type="button" onclick="defBonus.splice(${k},1);defRender()" style="background:rgba(255,68,68,0.15);border:none;color:var(--rosso);border-radius:6px;padding:8px 10px;cursor:pointer">✕</button></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <div><div style="font-size:10px;color:var(--testo-dim);margin-bottom:3px">${etichetta}</div><input class="form-input" type="number" min="1" step="1" value="${_defEsc(b.s)}" oninput="defBonus[${k}].s=this.value" style="${stile}"></div>
        ${t[2]?`<div><div style="font-size:10px;color:var(--testo-dim);margin-bottom:3px">In quanti anni</div><select class="form-select" onchange="defBonus[${k}].a=parseInt(this.value)" style="${stile}">${[1,2,3,4,5].map(n=>`<option value="${n}" ${n===(b.a||1)?'selected':''}>${n===1?'1 anno':n+' anni'}</option>`).join('')}</select></div>`:'<div></div>'}
        <div style="grid-column:1/-1"><div style="font-size:10px;color:var(--testo-dim);margin-bottom:3px">Bonus (M FM)</div><input class="form-input" type="text" inputmode="decimal" value="${_defEsc(b.i)}" placeholder="Es. 2.5" oninput="defBonus[${k}].i=this.value" style="${stile}"></div>
      </div></div>`;
  });
  bon+=`<button type="button" class="btn-secondary" onclick="if(defBonus.length>=8){showToast('Massimo 8 bonus','error');return;}defBonus.push({t:'gol',s:'',a:1,i:''});defRender()" style="font-size:12px;padding:6px 12px">+ Aggiungi bonus</button>`;
  box.innerHTML=card('💰 PAGAMENTO',pag)+card('🔒 RECOMPRA',rec)+card('📈 FUTURA RIVENDITA',riv)+card('🎯 BONUS',bon,'rgba(0,255,135,0.2)');
}

// Completa i dati della trattativa dal modulo nuovo. Restituisce true oppure il testo dell'errore.
function defCostruisci(dati){
  const tot=defTot();
  if(!(tot>0)) return 'Scrivi la cifra (o le rate)';
  dati.importo=tot;
  dati.direzione_importo='pago';
  if(defN>=2){
    const future=[];
    for(let k=1;k<defRate.length;k++){
      const imp=parseM(defRate[k].i)||0;
      if(!(imp>0)) return `La rata ${k+1} non ha l'importo`;
      future.push({importo:imp,data:defDataMercato(defRate[k].m),pagata:false});
    }
    dati.acconto_immediato=parseM(defRate[0].i)||0;
    dati.rate=future;
  }
  // futura rivendita
  const riv=parseFloat(defRiv);
  if(defRiv!==''){ if(!(riv>=1&&riv<=50)) return 'La % di rivendita va da 1 a 50'; dati.percentuale_rivendita=riv; }
  // recompra: stesso formato dello scambio (giocatori_config)
  if(defRecOn){
    const cl=[];
    for(const r of defRec){
      const imp=parseM(r.i)||0;
      if(!r.m||!(imp>0)) return 'Completa le righe della recompra (anno e cifra)';
      cl.push({anno:parseInt(String(r.m).split(' ')[1]),importo:imp});
    }
    if(cl.length) dati.giocatori_config=[{giocatore_id:dati.giocatore_id,tipo:'definitivo',valore:0,clausole_recompra:cl.sort((a,b)=>a.anno-b.anno)}];
  }
  // bonus
  const bon=[];
  for(const b of defBonus){
    const imp=parseM(b.i)||0, sogl=parseInt(b.s)||0;
    if(!(imp>0)||!(sogl>0)) return 'Completa i bonus (numero e importo)';
    const el={tipo:b.t,soglia:sogl,importo:imp};
    if((DEF_BONUS_TIPI.find(x=>x[0]===b.t)||[])[2]) el.anni=b.a||1;
    bon.push(el);
  }
  if(bon.length){
    dati.bonus_performance=bon;
    const nome={classifica:'Classifica',trofeo:'Trofei',presenze:'Presenze',gol:'Gol',assist:'Assist'};
    const nota=bon.map(b=>`${nome[b.tipo]}${b.tipo==='classifica'?' entro il ':' ≥ '}${b.soglia}${b.anni>1?' in '+b.anni+' anni':''} → +${_defM(b.importo)}`).join(' | ');
    dati.note=(dati.note?dati.note+' | ':'')+'🎯 Bonus: '+nota;
  }
  return true;
}

// ═══════════════════════════════════════════════
// PRESTITO — modulo nuovo (secco, diritto di riscatto, obbligo di riscatto)
// Si salva con i nomi di tipo di prima (Prestito Secco, Prestito con Diritto di Riscatto,
// Prestito con Diritto che diventa Obbligo, Prestito con Obbligo di Riscatto) e gli stessi campi.
// I dati nuovi (stipendio a %, controriscatto, recompra per anno) stanno in giocatori_config.
// La % di futura rivendita scatta quando il giocatore viene riscattato.
// ═══════════════════════════════════════════════
let prSub='secco', prCifra='', prScad='', prRisc='', prRiscScad='', prObb='no', prPres='25', prContr='no', prContrCifra='', prStip='100', prRiv='', prRecOn=false, prRec=[], prBonus=[];

function prScadenzaDefault(){ const d=new Date(), y=(d.getMonth()>=6)?d.getFullYear()+1:d.getFullYear(); return y+'-06-30'; }
function prReset(){ prSub='secco'; prCifra=''; prScad=prScadenzaDefault(); prRisc=''; prRiscScad=prScadenzaDefault(); prObb='no'; prPres='25'; prContr='no'; prContrCifra=''; prStip='100'; prRiv=''; prRecOn=false; prRec=[]; prBonus=[]; }

function _prBonusRows(){
  const stile="padding:9px;font-size:14px";
  let bon='';
  prBonus.forEach((b,k)=>{
    const t=DEF_BONUS_TIPI.find(x=>x[0]===b.t)||DEF_BONUS_TIPI[0];
    const etichetta=b.t==='classifica'?'Entro la posizione':(b.t==='trofeo'?'Quanti trofei':'Totale da raggiungere');
    bon+=`<div style="background:var(--grigio-medio);border-radius:10px;padding:10px;margin-bottom:8px">
      <div style="display:flex;gap:8px;margin-bottom:8px"><select class="form-select" onchange="prBonus[${k}].t=this.value;prRender()" style="${stile}">${DEF_BONUS_TIPI.map(x=>`<option value="${x[0]}" ${x[0]===b.t?'selected':''}>${x[1]}</option>`).join('')}</select><button type="button" onclick="prBonus.splice(${k},1);prRender()" style="background:rgba(255,68,68,0.15);border:none;color:var(--rosso);border-radius:6px;padding:8px 10px;cursor:pointer">✕</button></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        <div><div style="font-size:10px;color:var(--testo-dim);margin-bottom:3px">${etichetta}</div><input class="form-input" type="number" min="1" step="1" value="${_defEsc(b.s)}" oninput="prBonus[${k}].s=this.value" style="${stile}"></div>
        ${t[2]?`<div><div style="font-size:10px;color:var(--testo-dim);margin-bottom:3px">In quanti anni</div><select class="form-select" onchange="prBonus[${k}].a=parseInt(this.value)" style="${stile}">${[1,2,3,4,5].map(n=>`<option value="${n}" ${n===(b.a||1)?'selected':''}>${n===1?'1 anno':n+' anni'}</option>`).join('')}</select></div>`:'<div></div>'}
        <div style="grid-column:1/-1"><div style="font-size:10px;color:var(--testo-dim);margin-bottom:3px">Bonus (M FM)</div><input class="form-input" type="text" inputmode="decimal" value="${_defEsc(b.i)}" placeholder="Es. 2.5" oninput="prBonus[${k}].i=this.value" style="${stile}"></div>
      </div></div>`;
  });
  return bon+`<button type="button" class="btn-secondary" onclick="if(prBonus.length>=8){showToast('Massimo 8 bonus','error');return;}prBonus.push({t:'gol',s:'',a:1,i:''});prRender()" style="font-size:12px;padding:6px 12px">+ Aggiungi bonus</button>`;
}

function prRender(){
  const box=document.getElementById('campo-prestito-nuovo');
  if(!box) return;
  const stile="padding:9px;font-size:14px";
  const estati=defMercati().filter(k=>k.startsWith('Estate'));
  const card=(titolo,corpo,col)=>`<div style="background:var(--grigio-scuro);border:1px solid ${col||'var(--grigio-chiaro)'};border-radius:12px;padding:12px;margin-bottom:12px"><div style="font-family:'Bebas Neue',sans-serif;font-size:15px;letter-spacing:1px;color:var(--oro);margin-bottom:10px">${titolo}</div>${corpo}</div>`;
  const riga=(lab,inner)=>`<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><span style="font-size:12px;min-width:92px">${lab}</span>${inner}</div>`;
  const seg=['secco','diritto','obbligo'].map(k=>`<button type="button" onclick="prSub='${k}';prRender()" style="flex:1;padding:10px 4px;border-radius:10px;border:1px solid ${prSub===k?'var(--oro)':'var(--grigio-chiaro)'};background:${prSub===k?'var(--oro)':'var(--grigio)'};color:${prSub===k?'var(--nero)':'var(--testo)'};font-size:14px;font-weight:${prSub===k?'700':'400'};cursor:pointer">${k==='secco'?'Secco':k==='diritto'?'Diritto':'Obbligo'}</button>`).join('');
  let h=`<div style="display:flex;gap:6px;margin-bottom:12px">${seg}</div>`;
  h+=card('🔄 PRESTITO',
    riga('Cifra prestito',`<input class="form-input" type="text" inputmode="decimal" value="${_defEsc(prCifra)}" placeholder="Es. 5 (vuoto = 0)" oninput="prCifra=this.value" style="${stile}"><span style="font-size:11px;color:var(--testo-dim)">M</span>`)+
    riga('Scadenza',`<input class="form-input" type="date" value="${_defEsc(prScad)}" onchange="prScad=this.value" style="${stile}">`));
  if(prSub!=='secco'){
    let r=riga('Cifra riscatto',`<input class="form-input" type="text" inputmode="decimal" value="${_defEsc(prRisc)}" placeholder="Es. 40" oninput="prRisc=this.value" style="${stile}"><span style="font-size:11px;color:var(--testo-dim)">M</span>`)+
      riga('Scadenza',`<input class="form-input" type="date" value="${_defEsc(prRiscScad)}" onchange="prRiscScad=this.value" style="${stile}">`);
    if(prSub==='diritto'){
      r+=riga('Può diventare obbligo',`<select class="form-select" onchange="prObb=this.value;prRender()" style="${stile}"><option value="no" ${prObb==='no'?'selected':''}>No</option><option value="si" ${prObb==='si'?'selected':''}>Sì</option></select>`);
      if(prObb==='si') r+=riga('Se fa almeno',`<input class="form-input" type="number" min="1" value="${_defEsc(prPres)}" oninput="prPres=this.value" style="${stile}"><span style="font-size:11px;color:var(--testo-dim);white-space:nowrap">presenze</span>`)+`<div style="font-size:11px;color:var(--testo-dim);margin:-2px 0 8px">Se le raggiunge, il riscatto diventa obbligatorio.</div>`;
    }
    r+=riga('Controriscatto',`<select class="form-select" onchange="prContr=this.value;prRender()" style="${stile}"><option value="no" ${prContr==='no'?'selected':''}>No</option><option value="si" ${prContr==='si'?'selected':''}>Sì</option></select>`);
    if(prContr==='si') r+=riga('Cifra',`<input class="form-input" type="text" inputmode="decimal" value="${_defEsc(prContrCifra)}" placeholder="Es. 45" oninput="prContrCifra=this.value" style="${stile}"><span style="font-size:11px;color:var(--testo-dim)">M</span>`);
    h+=card('🔑 RISCATTO',r);
  }
  const pO=Math.max(0,Math.min(100,parseFloat(prStip)||0));
  h+=card('💶 STIPENDIO',
    riga('Chi lo riceve',`<input class="form-input" type="number" min="0" max="100" step="1" value="${pO}" oninput="prStip=this.value;document.getElementById('pr-stip-lui').textContent=(100-Math.max(0,Math.min(100,parseFloat(this.value)||0)))+'%'" style="${stile}"><span style="font-size:11px;color:var(--testo-dim)">% (tu)</span>`)+
    `<div style="display:flex;justify-content:space-between;font-size:13px"><span>Chi lo presta paga</span><span id="pr-stip-lui" style="font-family:'Space Mono',monospace;font-weight:700;color:var(--oro)">${100-pO}%</span></div><div style="font-size:11px;color:var(--testo-dim);margin-top:6px">Di solito 100% a chi ha il giocatore in rosa. La somma fa sempre 100.</div>`);
  if(prSub!=='secco') h+=card('📈 FUTURA RIVENDITA',`<div style="display:flex;align-items:center;gap:8px"><span style="font-size:12px;min-width:92px">% a chi presta</span><input class="form-input" type="number" min="1" max="50" step="1" value="${_defEsc(prRiv)}" placeholder="Vuoto = nessuna" oninput="prRiv=this.value" style="${stile}"><span style="font-size:11px;color:var(--testo-dim);white-space:nowrap">da 1% a 50%</span></div><div style="font-size:11px;color:var(--testo-dim);margin-top:6px">Scatta se il giocatore viene riscattato, sulla prima rivendita (anche svincolo, tranne a 0).</div>`);
  let rec=`<select class="form-select" onchange="prRecOn=this.value==='si';if(prRecOn&&!prRec.length)prRec.push({m:'${estati[0]||''}',i:''});prRender()" style="${stile};margin-bottom:8px"><option value="no" ${!prRecOn?'selected':''}>No</option><option value="si" ${prRecOn?'selected':''}>Sì</option></select>`;
  if(prRecOn){
    prRec.forEach((r,k)=>{ rec+=`<div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><span style="font-size:12px;min-width:44px">Entro</span><select class="form-select" onchange="prRec[${k}].m=this.value" style="${stile};flex:1.5">${_defOpt(estati,r.m)}</select><input class="form-input" type="text" inputmode="decimal" value="${_defEsc(r.i)}" placeholder="Es. 50" oninput="prRec[${k}].i=this.value" style="${stile};flex:1"><span style="font-size:11px;color:var(--testo-dim)">M</span><button type="button" onclick="prRec.splice(${k},1);prRender()" style="background:rgba(255,68,68,0.15);border:none;color:var(--rosso);border-radius:6px;padding:8px 10px;cursor:pointer">✕</button></div>`; });
    rec+=`<button type="button" class="btn-secondary" onclick="prRec.push({m:'${estati[0]||''}',i:''});prRender()" style="font-size:12px;padding:6px 12px">+ Aggiungi anno</button><div style="font-size:11px;color:var(--testo-dim);margin-top:6px">Facoltativa, anche un solo anno.</div>`;
  }
  h+=card('🔒 RECOMPRA',rec);
  h+=card('🎯 BONUS',_prBonusRows(),'rgba(0,255,135,0.2)');
  box.innerHTML=h;
}

// Completa i dati della trattativa dal modulo prestito. Restituisce true oppure il testo dell'errore.
function prCostruisci(dati){
  if(!prScad) return 'Scrivi la scadenza del prestito';
  dati.importo=parseM(prCifra)||0;
  dati.direzione_importo='pago';
  dati.scadenza_prestito=prScad;
  const cfg={giocatore_id:dati.giocatore_id,tipo:'prestito',valore:0};
  const pctOspite=Math.max(0,Math.min(100,parseFloat(prStip)));
  if(isNaN(pctOspite)) return 'Scrivi la % di stipendio';
  cfg.stipendio_pct_ospite=pctOspite;
  if(prSub==='secco') dati.tipo='Prestito Secco';
  else{
    const imp=parseM(prRisc)||0;
    if(!(imp>0)) return 'Scrivi la cifra del riscatto';
    if(!prRiscScad) return 'Scrivi la scadenza del riscatto';
    dati.importo_riscatto=imp; dati.scadenza_riscatto=prRiscScad;
    if(prSub==='obbligo') dati.tipo='Prestito con Obbligo di Riscatto';
    else if(prObb==='si'){
      const pres=parseInt(prPres)||0;
      if(!(pres>0)) return 'Scrivi quante presenze fanno scattare l\'obbligo';
      dati.tipo='Prestito con Diritto che diventa Obbligo';
      dati.condizioni_obbligo={presenze:pres,gol:0,assist:0,classifica:0};
      dati.note=(dati.note?dati.note+' | ':'')+`⚡ Obbligo scatta se: ${pres} presenze`;
    } else dati.tipo='Prestito con Diritto di Riscatto';
    if(prContr==='si'){ const c=parseM(prContrCifra)||0; if(!(c>0)) return 'Scrivi la cifra del controriscatto'; cfg.controriscatto={importo:c}; }
    const riv=parseFloat(prRiv);
    if(prRiv!==''){ if(!(riv>=1&&riv<=50)) return 'La % di rivendita va da 1 a 50'; dati.percentuale_rivendita=riv; }
  }
  if(prRecOn){
    const cl=[];
    for(const r of prRec){ const i=parseM(r.i)||0; if(!r.m||!(i>0)) return 'Completa le righe della recompra (anno e cifra)'; cl.push({anno:parseInt(String(r.m).split(' ')[1]),importo:i}); }
    if(cl.length) cfg.clausole_recompra=cl.sort((a,b)=>a.anno-b.anno);
  }
  dati.giocatori_config=[cfg];
  const bon=[];
  for(const b of prBonus){
    const i=parseM(b.i)||0, sogl=parseInt(b.s)||0;
    if(!(i>0)||!(sogl>0)) return 'Completa i bonus (numero e importo)';
    const el={tipo:b.t,soglia:sogl,importo:i};
    if((DEF_BONUS_TIPI.find(x=>x[0]===b.t)||[])[2]) el.anni=b.a||1;
    bon.push(el);
  }
  if(bon.length){
    dati.bonus_performance=bon;
    const nome={classifica:'Classifica',trofeo:'Trofei',presenze:'Presenze',gol:'Gol',assist:'Assist'};
    dati.note=(dati.note?dati.note+' | ':'')+'🎯 Bonus: '+bon.map(b=>`${nome[b.tipo]}${b.tipo==='classifica'?' entro il ':' ≥ '}${b.soglia}${b.anni>1?' in '+b.anni+' anni':''} → +${_defM(b.importo)}`).join(' | ');
  }
  return true;
}

// Trattativa diretta dell'admin: se chiude il modulo senza inviare, torna a essere se stesso
function ripristinaUtenteAdmin(){
  if(typeof adminModalitaDirettaTrattativa!=='undefined'&&adminModalitaDirettaTrattativa){
    if(typeof _utenteLoggatoBackupAdmin!=='undefined'&&_utenteLoggatoBackupAdmin) utenteLoggato=_utenteLoggatoBackupAdmin;
    adminModalitaDirettaTrattativa=false;
  }
}
function chiudiModalTrattativa(){
  ripristinaUtenteAdmin();
  document.getElementById('modal-trattativa').classList.remove('open');
}

function aggiornaCampiTrattativa(){
  const tipo=document.getElementById('trat-tipo').value;
  const isPresto=tipo.includes('Prestito');
  const hasRiscatto=tipo.includes('Diritto di Riscatto');
  const hasObbligo=tipo.includes('Obbligo di Riscatto');
  const hasCondizioni=tipo.includes('diventa Obbligo');
  const isScambio=tipo.includes('Scambio');
  const isRecompra=tipo.includes('Clausola');

  const nuovoDef=tipo==='Titolo Definitivo';
  const prestNuovo=tipo==='Prestito';
  document.querySelectorAll('.blk-old-def').forEach(el=>{el.style.display=(nuovoDef||prestNuovo)?'none':'';});
  const elPr=document.getElementById('campo-prestito-nuovo');
  if(elPr){ elPr.style.display=prestNuovo?'block':'none'; if(prestNuovo) prRender(); }
  const elDef=document.getElementById('campo-definitivo-nuovo');
  if(elDef){ elDef.style.display=nuovoDef?'block':'none'; if(nuovoDef) defRender(); }
  document.getElementById('campo-importo').style.display=(!isScambio&&!isPresto&&!nuovoDef)?'block':'none';
  const elImpPrestito=document.getElementById('campo-importo-prestito'); if(elImpPrestito) elImpPrestito.style.display=(isPresto&&!prestNuovo)?'block':'none';
  document.getElementById('campo-scambio').style.display=isScambio?'block':'none';
  document.getElementById('campo-prestito-trat').style.display=(isPresto&&!prestNuovo)?'block':'none';
  document.getElementById('campo-riscatto-trat').style.display=(hasRiscatto||hasObbligo)?'block':'none';
  document.getElementById('campo-condizioni-obbligo').style.display=hasCondizioni?'block':'none';
  document.getElementById('campo-recompra').style.display=isRecompra?'block':'none';
}

function toggleRate(){
  const checked=document.getElementById('trat-usa-rate').checked;
  document.getElementById('campo-rate-inline').style.display=checked?'block':'none';
}

function toggleControRiscatto(){
  const checked=document.getElementById('trat-usa-contriscatto').checked;
  document.getElementById('campo-contriscatto').style.display=checked?'block':'none';
}

function aggiungiRata(){
  rateList.push({importo:'',data:''});
  renderRateLista();
}

function renderRateLista(){
  document.getElementById('rate-lista').innerHTML=rateList.map((r,i)=>`
    <div style="display:flex;gap:8px;margin-bottom:8px;align-items:center">
      <span style="font-size:11px;color:var(--testo-dim);width:50px;flex-shrink:0">Rata ${i+1}</span>
      <input class="form-input" type="text" value="${r.importo}" oninput="rateList[${i}].importo=this.value" placeholder="Es. 5 o 5.5 (M)" style="flex:1;padding:8px;font-size:13px">
      <input class="form-input" type="date" value="${r.data}" oninput="rateList[${i}].data=this.value" style="flex:1;padding:8px;font-size:13px">
      <button onclick="rateList.splice(${i},1);renderRateLista()" style="background:rgba(255,68,68,0.15);border:none;color:var(--rosso);border-radius:6px;padding:8px 10px;cursor:pointer;flex-shrink:0">✕</button>
    </div>`).join('');
}

async function inviaTrattativa(){
  if(!utenteLoggato){showToast('❌ Devi essere loggato','error');return;}
  if(!trattativaGiocatoreTarget){showToast('❌ Seleziona un giocatore','error');return;}

  const tipo=document.getElementById('trat-tipo').value;
  const sqRicevente=squadreDB.find(s=>s.id===trattativaGiocatoreTarget.squadra_id);
  if(!sqRicevente){showToast('❌ Squadra non trovata','error');return;}

  const defNuovo=tipo==='Titolo Definitivo';
  const prestNuovo=tipo==='Prestito';
  const usaRate=!defNuovo&&!prestNuovo&&document.getElementById('trat-usa-rate').checked;
  const usaBonus=!defNuovo&&!prestNuovo&&document.getElementById('trat-usa-bonus').checked;
  const hasCondizioni=tipo.includes('diventa Obbligo');

  // Bonus performance
  const bonusValidi=usaBonus?bonusList.filter(b=>b.soglia&&b.importo&&parseM(b.importo)>0):[];
  const bonusNote=bonusValidi.map(b=>`${LABEL_BONUS[b.tipo]||b.tipo}≥${b.soglia}→+${new Intl.NumberFormat('it-IT').format(parseM(b.importo))}FM`).join(' | ');

  // Costruisci condizioni obbligo
  let condizioniObbligo=null;
  if(hasCondizioni){
    condizioniObbligo={
      presenze:parseInt(document.getElementById('cond-presenze').value)||0,
      gol:parseInt(document.getElementById('cond-gol').value)||0,
      assist:parseInt(document.getElementById('cond-assist').value)||0,
      classifica:parseInt(document.getElementById('cond-classifica').value)||0,
    };
  }

  // Giocatori scambio: miei + suoi
  const giocatoriMiei=tipo.includes('Scambio')?giocatoriCambioSelezionati:[];
  const giocatoriSuoi=tipo.includes('Scambio')?giocatoriSuoiSelezionati:[];
  const nomiMiei=giocatoriMiei.map(id=>giocatoriDB.find(g=>g.id===id)?.nome||'').filter(Boolean);
  const nomiSuoi=giocatoriSuoi.map(id=>giocatoriDB.find(g=>g.id===id)?.nome||'').filter(Boolean);
  // Per backward compat mantieni anche giocatoriScambio (tutti i giocatori coinvolti)
  const giocatoriScambio=[...giocatoriMiei,...giocatoriSuoi];
  const nomiScambio=[...nomiMiei.map(n=>'→'+n),...nomiSuoi.map(n=>'←'+n)];

  const dati={
    squadra_offerente_id:utenteLoggato.id,
    squadra_ricevente_id:sqRicevente.id,
    // Campi fissi che non cambiano mai - usati da mercato.js per il trasferimento
    squadra_cedente_id:sqRicevente.id,       // chi possiede il giocatore
    squadra_acquirente_id:utenteLoggato.id,  // chi vuole il giocatore
    tipo,
    giocatore_id:trattativaGiocatoreTarget.id,
    giocatori_ids:[trattativaGiocatoreTarget.id],
    stato:'in_attesa',
    note:document.getElementById('trat-note').value||null,
    percentuale_rivendita:(defNuovo||prestNuovo)?null:(parseFloat(document.getElementById('trat-rivendita').value)||null),
    giocatori_cambio_ids:giocatoriScambio,
    condizioni_obbligo:condizioniObbligo,
    rate:usaRate?rateList.filter(r=>r.importo&&r.data).map(r=>({importo:parseM(r.importo),data:r.data,pagata:false})):[],
    bonus_performance:bonusValidi.length>0?bonusValidi:null,
  };

  if(!tipo.includes('Scambio')&&!tipo.includes('Prestito')&&!defNuovo){
    dati.importo=parseM(document.getElementById('trat-importo').value)||0;
    const dir=document.getElementById('trat-direzione-importo')?.value||'pago';
    dati.direzione_importo=dir;
    // Se ricevo i soldi, inverti la direzione nel DB
    if(dir==='ricevo'){
      const tmp=dati.squadra_offerente_id;
      dati.squadra_offerente_id=dati.squadra_ricevente_id;
      dati.squadra_ricevente_id=tmp;
    }
  }
  if(defNuovo){ const esito=defCostruisci(dati); if(esito!==true){showToast('❌ '+esito,'error');return;} }
  if(prestNuovo){ const esito=prCostruisci(dati); if(esito!==true){showToast('❌ '+esito,'error');return;} }
  if(tipo.includes('Clausola Recompra')){
    dati.importo_recompra=parseM(document.getElementById('trat-importo-recompra').value)||null;
    dati.scadenza_recompra=document.getElementById('trat-scadenza-recompra').value||null;
  }
  if(tipo.includes('Scambio')){
    dati.importo=parseM(document.getElementById('trat-conguaglio').value)||0;
    dati.giocatori_cambio_ids=giocatoriMiei; // miei che offro
    dati.giocatori_ids_richiesti=giocatoriSuoi; // suoi che voglio
    if(!giocatoriMiei.length&&!giocatoriSuoi.length){showToast('❌ Seleziona almeno un giocatore per parte','error');return;}
    // Configurazione per-giocatore (tipo contratto): letta dai select mostrati
    // per ogni giocatore selezionato in aggiornaDettagliScambio()
    dati.giocatori_config=[];
    for(const gId of [...giocatoriMiei,...giocatoriSuoi]){
      const tipoG=document.getElementById(`scambio-tipo-${gId}`)?.value||'definitivo';
      const cfg={
        giocatore_id:gId,
        tipo:tipoG,
        valore:parseM(document.getElementById(`scambio-valore-${gId}`)?.value)||0,
      };
      const e=scGet(gId);
      const nomeG=(giocatoriDB.find(x=>x.id===gId)||{}).nome||'il giocatore';
      const pRiv=parseFloat(e.riv);
      if(tipoG==='definitivo'){
        if(e.riv!==''){ if(!(pRiv>=1&&pRiv<=50)){showToast(`❌ ${nomeG}: la % di rivendita va da 1 a 50`,'error');return;} cfg.percentuale_rivendita=pRiv; }
      }else{
        if(!e.scadp){showToast(`❌ ${nomeG}: scrivi la scadenza del prestito`,'error');return;}
        cfg.scadenza_prestito=e.scadp;
        const sp=parseFloat(e.stip);
        cfg.stipendio_pct_ospite=isNaN(sp)?100:Math.max(0,Math.min(100,sp));
        if(tipoG!=='prestito'){
          const ri=parseM(e.risc)||0;
          if(!(ri>0)){showToast(`❌ ${nomeG}: scrivi la cifra del riscatto`,'error');return;}
          if(!e.riscScad){showToast(`❌ ${nomeG}: scrivi la scadenza del riscatto`,'error');return;}
          cfg.importo_riscatto=ri; cfg.scadenza_riscatto=e.riscScad;
          if(tipoG==='prestito_diritto_obbligo'){ const pr=parseInt(e.pres)||0; if(!(pr>0)){showToast(`❌ ${nomeG}: scrivi le presenze che fanno scattare l'obbligo`,'error');return;} cfg.presenze_obbligo=pr; }
          if(e.riv!==''){ if(!(pRiv>=1&&pRiv<=50)){showToast(`❌ ${nomeG}: la % di rivendita va da 1 a 50`,'error');return;} cfg.percentuale_rivendita=pRiv; }
        }
      }
      if(document.getElementById(`scambio-recompra-chk-${gId}`)?.checked){
        const clausole=(clausoleRecompraTemp[gId]||[])
          .filter(c=>c.anno&&c.importo)
          .map(c=>({anno:parseInt(c.anno),importo:parseM(c.importo)}))
          .sort((a,b)=>a.anno-b.anno);
        if(clausole.length) cfg.clausole_recompra=clausole;
      }
      dati.giocatori_config.push(cfg);
    }
    if(dati.importo>0){
      const dirCong=document.getElementById('trat-direzione-conguaglio')?.value||'pago';
      dati.direzione_importo=dirCong;
      // Se ricevo il conguaglio, swappa le squadre (coerente con la logica titolo definitivo)
      if(dirCong==='ricevo'){
        const tmp=dati.squadra_offerente_id;
        dati.squadra_offerente_id=dati.squadra_ricevente_id;
        dati.squadra_ricevente_id=tmp;
      }
    }
  }
  if(usaRate){
    dati.importo=parseM(document.getElementById('trat-importo-totale').value)||0;
    // Acconto immediato: pagato subito all'approvazione (il resto va in rate)
    const acconto=parseM(document.getElementById('trat-acconto-immediato')?.value)||0;
    if(acconto>0) dati.acconto_immediato=acconto;
  }
  if(tipo.includes('Prestito')&&!prestNuovo){
    dati.importo=parseM(document.getElementById('trat-cifra-prestito')?.value)||0;
    dati.scadenza_prestito=document.getElementById('trat-scadenza-prestito').value||null;
  }
  if(tipo.includes('Diritto di Riscatto')||tipo.includes('Obbligo di Riscatto')){
    dati.importo_riscatto=parseM(document.getElementById('trat-importo-riscatto').value)||null;
    dati.scadenza_riscatto=document.getElementById('trat-scadenza-riscatto').value||null;
  }
  if(hasCondizioni){
    dati.importo_riscatto=parseM(document.getElementById('trat-importo-riscatto-cond').value)||null;
    dati.scadenza_riscatto=document.getElementById('trat-scadenza-riscatto-cond').value||null;
  }

  // Costruisci nota automatica per condizioni
  if(condizioniObbligo){
    const conds=[];
    if(condizioniObbligo.presenze) conds.push(`${condizioniObbligo.presenze} presenze`);
    if(condizioniObbligo.gol) conds.push(`${condizioniObbligo.gol} gol`);
    if(condizioniObbligo.assist) conds.push(`${condizioniObbligo.assist} assist`);
    if(condizioniObbligo.classifica) conds.push(`top ${condizioniObbligo.classifica} in campionato`);
    if(conds.length) dati.note=(dati.note?dati.note+' | ':'')+'⚡ Obbligo scatta se: '+conds.join(' OPPURE ');
  }
  if(nomiScambio.length) dati.note=(dati.note?dati.note+' | ':'')+'🔄 Cambio: '+nomiScambio.join(', ');
  if(bonusNote) dati.note=(dati.note?dati.note+' | ':'')+'🎯 Bonus: '+bonusNote;

  const btn=document.getElementById('btn-invia-trattativa');
  btn.disabled=true;btn.textContent='Invio...';
  try{
    const{data,error}=await sb.from('trattative').insert(dati).select();
    if(error) throw error;
    trattativeDB.unshift(data[0]);

    if(typeof adminModalitaDirettaTrattativa!=='undefined'&&adminModalitaDirettaTrattativa){
      // Modalità admin diretta: esegue subito invece di lasciare in attesa di approvazione
      await cambiaStatoTrattativa(data[0].id,'approvata');
      utenteLoggato=_utenteLoggatoBackupAdmin;
      adminModalitaDirettaTrattativa=false;
      document.getElementById('modal-trattativa').classList.remove('open');
      showToast('✅ Trattativa diretta creata ed eseguita subito!');
    } else {
      showToast('📤 Proposta inviata!');
      document.getElementById('modal-trattativa').classList.remove('open');
      renderTrattative();
    }
  }catch(e){showToast('❌ Errore: '+e.message,'error');}
  finally{btn.disabled=false;btn.textContent='📤 INVIA PROPOSTA';}
}


function apriApprovazione(){
  showSection('mercato',null);
  document.querySelectorAll('.nav-btn').forEach(b=>b.classList.remove('active'));
  filtraTrattative('in_attesa',document.querySelector('.mercato-tab:nth-child(2)'));
}
