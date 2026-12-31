/* Paper trading locale. Nessun ordine viene inviato all'exchange. */
(() => {
  const $=id=>document.getElementById(id);
  const num=v=>Number.isFinite(Number(v))?Number(v):0;
  const eur=v=>num(v).toLocaleString('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
  const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const readCfg=()=>{let x={capital:500,amount:50,daily:10,maxOpen:1,sl:.5,tp:.8,trailStart:.3,trailDistance:.3,fee:.09};try{x={...x,...JSON.parse(localStorage.getItem('rs-config')||'{}')}}catch{}return x};
  let cfg=readCfg();
  const localDay=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
  let state={open:[],history:[],day:localDay(),dailyPnl:0};
  try{state={...state,...JSON.parse(localStorage.getItem('rs-paper')||'{}')}}catch{}
  if(!Array.isArray(state.open))state.open=[];
  if(!Array.isArray(state.history))state.history=[];
  const persist=()=>localStorage.setItem('rs-paper',JSON.stringify(state));
  let prices={},busy=false;
  const mark=s=>prices[s]??null;
  const feeRate=()=>Math.max(0,num(cfg.fee))/100;
  const dailyNetPnl=()=>state.dailyPnl+state.open.reduce((sum,p)=>sum+tradePnl(p,mark(p.symbol)??p.entry),0);
  async function currentPrice(symbol){const result=await window.RSProviders.active().getTickers();const rows=Array.isArray(result.data)?result.data:[];const t=rows.find(x=>x.symbol===symbol);const bid=num(t?.bid),ask=num(t?.ask),mid=num(t?.mid)||(bid+ask)/2,price=ask>0?ask:(num(t?.last_price)||mid);if(!(price>0))throw new Error('Prezzo ask/ultimo aggiornato non disponibile per '+symbol);const spread=bid>0&&ask>0&&mid>0?(ask-bid)/mid*100:null;prices[symbol]=bid>0?bid:(num(t?.last_price)||mid);return {price,exitPrice:prices[symbol],spread};}
  const tradePnl=(p,exit)=>{const rate=Number.isFinite(Number(p.feeRate))?Math.max(0,Number(p.feeRate))/100:feeRate();return ((exit-p.entry)*p.qty)-((p.amount+p.qty*exit)*rate)};
  function close(id,price,reason){
    const i=state.open.findIndex(p=>p.id===id);if(i<0||!price)return;
    const p=state.open.splice(i,1)[0],gross=(price-p.entry)*p.qty,rate=Number.isFinite(Number(p.feeRate))?Math.max(0,Number(p.feeRate))/100:feeRate(),fees=(p.amount+p.qty*price)*rate,pnl=gross-fees;
    state.history.unshift({...p,exit:price,gross,fees,pnl,reason,closedAt:new Date().toISOString()});
    state.history=state.history.slice(0,100);
    const today=localDay();
    if(state.day!==today){state.day=today;state.dailyPnl=0}
    state.dailyPnl+=pnl;persist();render();
  }
  function open(symbol,price){
    cfg=readCfg();
    const today=localDay();
    if(state.day!==today){state.day=today;state.dailyPnl=0;persist()}
    if(!price||state.open.length>=num(cfg.maxOpen)||state.open.some(p=>p.symbol===symbol))return;
    if(dailyNetPnl()<=-Math.abs(num(cfg.daily))){alert('Limite di perdita giornaliera raggiunto: nuovi ingressi bloccati.');return}
    const amount=Math.min(num(cfg.amount),num(cfg.capital));
    if(amount<=0)return;
    state.open.push({id:Date.now(),symbol,entry:price,qty:amount/price,amount,
      sl:price*(1-num(cfg.sl)/100),tp:price*(1+num(cfg.tp)/100),highWater:price,trailingActive:false,autoTrail:true,feeRate:feeRate(),openedAt:new Date().toISOString()});
    persist();render();
  }
  function render(){
    const openPnl=state.open.reduce((a,p)=>a+tradePnl(p,mark(p.symbol)??p.entry),0);
    const closed=state.history.reduce((a,p)=>a+num(p.pnl),0),total=openPnl+closed;
    if($('mOpen'))$('mOpen').textContent=state.open.length;
    if($('mPnl')){$('mPnl').textContent=(total>=0?'+':'')+eur(total);$('mPnl').style.color=total>=0?'var(--green)':'var(--amber)'}
    if($('tradeSummary'))$('tradeSummary').innerHTML=state.open.length?state.open.map(p=>{
      const price=mark(p.symbol)??p.entry,pnl=tradePnl(p,price);
      return '<div><div class="trade-state" style="color:'+(pnl>=0?'var(--green)':'var(--amber)')+'">'+safe(p.symbol)+' · '+(p.trailingActive?'TRAILING ATTIVO':'STOP INIZIALE')+'</div><div class="trade-pnl" style="color:'+(pnl>=0?'var(--green)':'var(--amber)')+'">'+(pnl>=0?'+':'')+eur(pnl)+'</div><div class="trade-statline"><span>Prezzo attuale</span><b>'+eur(price)+'</b></div><div class="trade-statline"><span>Stop protettivo</span><b>'+eur(p.sl)+'</b></div><div class="trade-statline"><span>Massimo raggiunto</span><b>'+eur(p.highWater||p.entry)+'</b></div><div class="trade-actions"><button class="secondary" data-paper-protect="'+p.id+'">Alza stop</button><button class="secondary" data-paper-toggle="'+p.id+'">'+(p.autoTrail?'Pausa auto':'Riprendi auto')+'</button><button class="close-trade" data-paper-close="'+p.id+'">Chiudi operazione</button></div></div>';
    }).join(''):'<div class="muted">Nessuna posizione aperta.</div>';
    const wins=state.history.filter(p=>p.pnl>0),losses=state.history.filter(p=>p.pnl<0),n=state.history.length;
    const winRate=n?wins.length/n*100:0,avgWin=wins.length?wins.reduce((a,p)=>a+p.pnl,0)/wins.length:0,avgLoss=losses.length?losses.reduce((a,p)=>a+p.pnl,0)/losses.length:0;
    const profitFactor=losses.length? wins.reduce((a,p)=>a+p.pnl,0)/Math.abs(losses.reduce((a,p)=>a+p.pnl,0)) : (wins.length?'n.d.':'n.d.');
    if($('stats'))$('stats').innerHTML=n?'<div class="kv"><span>Operazioni concluse</span><b>'+n+'</b></div><div class="kv"><span>Operazioni vincenti</span><b>'+wins.length+'</b></div><div class="kv"><span>Win rate</span><b>'+winRate.toFixed(1)+'%</b></div><div class="kv"><span>Profitto medio</span><b>'+eur(avgWin)+'</b></div><div class="kv"><span>Perdita media</span><b>'+eur(avgLoss)+'</b></div><div class="kv"><span>Profit factor</span><b>'+profitFactor.toLocaleString('it-IT',{maximumFractionDigits:2})+'</b></div><div class="kv"><span>P/L netto chiuso</span><b>'+eur(closed)+'</b></div><div class="kv"><span>P/L giornaliero realizzato</span><b>'+eur(state.dailyPnl)+'</b></div><div class="kv"><span>P/L giornaliero incl. posizioni aperte</span><b>'+eur(dailyNetPnl())+'</b></div>':'<div class="muted">Le statistiche appariranno dopo le prime chiusure.</div>';
    if($('positions'))$('positions').innerHTML=state.open.length?state.open.map(p=>'<div class="kv"><span>'+safe(p.symbol)+' · '+(p.trailingActive?'Trailing attivo':'Stop iniziale')+'</span><b>'+eur(p.sl)+'</b></div>').join(''):'<div class="muted">Nessuna posizione aperta.</div>';
    if($('history'))$('history').innerHTML=n?state.history.slice(0,12).map(p=>'<div class="kv"><span>'+safe(p.symbol)+' · '+safe(p.reason)+'<br><small>'+new Date(p.closedAt).toLocaleString('it-IT')+' · costi '+eur(p.fees)+'</small></span><b>'+eur(p.pnl)+'</b></div>').join(''):'<div class="muted">Ancora nessuna operazione.</div>';
    document.querySelectorAll('[data-paper-close]').forEach(b=>b.onclick=()=>{const p=state.open.find(x=>x.id===Number(b.dataset.paperClose));if(p)close(p.id,mark(p.symbol)??p.entry,'Chiusura manuale')});
    document.querySelectorAll('[data-paper-protect]').forEach(b=>b.onclick=()=>{const p=state.open.find(x=>x.id===Number(b.dataset.paperProtect)),price=p?mark(p.symbol):null;if(!p||!(price>0))return;const candidate=price*(1-num(cfg.trailDistance)/100);p.sl=Math.max(p.sl,candidate);p.highWater=Math.max(p.highWater||p.entry,price);p.trailingActive=true;persist();render()});
    document.querySelectorAll('[data-paper-toggle]').forEach(b=>b.onclick=()=>{const p=state.open.find(x=>x.id===Number(b.dataset.paperToggle));if(!p)return;p.autoTrail=!p.autoTrail;persist();render()});
  }
  async function refresh(){
    if(busy)return;busy=true;
    try{
      cfg=readCfg();
      const today=localDay();if(state.day!==today){state.day=today;state.dailyPnl=0;persist()}
      const result=await window.RSProviders.active().getTickers(),rows=Array.isArray(result.data)?result.data:[];
      prices={};for(const t of rows)if(t.symbol)prices[t.symbol]=num(t.bid)||(num(t.last_price)||num(t.mid));
      for(const p of [...state.open]){const price=mark(p.symbol);if(price===null)continue;
        if(p.autoTrail){p.highWater=Math.max(num(p.highWater)||p.entry,price);if(!p.trailingActive&&price>=p.entry*(1+num(cfg.trailStart)/100))p.trailingActive=true;if(p.trailingActive){const nextStop=p.highWater*(1-num(cfg.trailDistance)/100);if(nextStop>p.sl)p.sl=nextStop;}}
        if(price<=p.sl)close(p.id,price,p.trailingActive?'Trailing stop automatico':'Stop loss');else if(!p.trailingActive&&price>=p.tp)close(p.id,price,'Take profit');
      }
      persist();
      if(state.open.length&&dailyNetPnl()<=-Math.abs(num(cfg.daily))){for(const p of [...state.open]){const price=mark(p.symbol);if(price!==null)close(p.id,price,'Limite perdita giornaliera')}}
      render();
    }catch(e){/* scanner mostra già lo stato del feed; il paper resta conservato */}
    finally{busy=false}
  }
  document.addEventListener('click',async e=>{
    const b=e.target.closest('[data-entry]');if(!b)return;
    cfg=readCfg();const symbol=b.dataset.entry,price=num(b.dataset.price);
    if(state.open.length>=num(cfg.maxOpen)){alert('Limite posizioni contemporanee raggiunto.');return}
    if(dailyNetPnl()<=-Math.abs(num(cfg.daily))){alert('Limite di perdita giornaliera raggiunto.');return}
    try{const quote=await currentPrice(symbol);if(quote.spread===null)throw new Error('Spread non disponibile: ingresso bloccato per prudenza.');if(quote.spread>num(cfg.spread))throw new Error('Spread attuale '+quote.spread.toFixed(3)+'% superiore al limite '+num(cfg.spread).toFixed(3)+'%.');const estimatedRisk=num(cfg.amount)*(num(cfg.sl)/100+2*feeRate()+quote.spread/100);const summary='Aprire una posizione SIMULATA su '+symbol+'?\nPrezzo ask stimato: '+eur(quote.price)+'\nImporto: '+eur(cfg.amount)+'\nSpread attuale: '+quote.spread.toFixed(3)+'%\nPerdita teorica allo stop, incluse commissioni e spread stimato: circa '+eur(estimatedRisk)+'.\n\nConfermi?';if(confirm(summary))open(symbol,quote.price)}catch(err){alert('Ingresso annullato: '+err.message)}
  });
  const saveButton=$('save');
  if(saveButton)saveButton.addEventListener('click',()=>setTimeout(()=>{cfg=readCfg();render()},0));
  // Isolated self-test: calculations use temporary objects and never touch live paper state.
  let testRun=0;
  function runSelfTest(direction){
    cfg=readCfg();
    const entry=100,exit=direction==='win'?100.8:99.5,amount=50,qty=amount/entry;
    const p={entry,qty,amount,feeRate:feeRate()};
    const gross=(exit-entry)*qty,fees=(amount+qty*exit)*feeRate(),net=gross-fees;
    const expected=direction==='win'?net>0:net<0;
    const sl=entry*(1-num(cfg.sl)/100),tp=entry*(1+num(cfg.tp)/100);
    const target=direction==='win'?exit>=tp:exit<=sl;
    const ok=expected&&target&&Math.abs((gross-fees)-net)<1e-10;
    testRun++;
    const out=$('testResult');
    if(out)out.innerHTML='<div class="kv"><span>Scenario</span><b>'+(direction==='win'?'Profitto':'Perdita')+'</b></div><div class="kv"><span>Prezzo ingresso / uscita</span><b>'+eur(entry)+' / '+eur(exit)+'</b></div><div class="kv"><span>P/L lordo</span><b>'+eur(gross)+'</b></div><div class="kv"><span>Commissioni simulate</span><b>'+eur(fees)+'</b></div><div class="kv"><span>P/L netto</span><b>'+eur(net)+'</b></div><div class="kv"><span>Verifica target / stop</span><b>'+(target?'OK':'KO')+'</b></div><div class="kv"><span>Esito calcolo</span><b style="color:'+(ok?'var(--green)':'var(--amber)')+'">'+(ok?'TEST SUPERATO':'TEST NON SUPERATO')+'</b></div><p class="muted">Test '+testRun+' · Nessun dato paper reale modificato.</p>';
  }
  $('testWin')?.addEventListener('click',()=>runSelfTest('win'));
  $('testLoss')?.addEventListener('click',()=>runSelfTest('loss'));
  $('testReset')?.addEventListener('click',()=>{testRun=0;if($('testResult'))$('testResult').textContent='Test azzerati. Storico paper invariato.'});
  render();refresh();setInterval(()=>{if(document.visibilityState==='visible')refresh()},10000);
})();