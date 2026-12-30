/* Local paper trading only. No exchange orders are submitted. */
(() => {
  const $ = id => document.getElementById(id);
  const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;
  const eur = v => num(v).toLocaleString('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
  const safe = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const defaults = {capital:500,amount:50,daily:10,maxOpen:1,sl:.5,tp:.8};
  let cfg = {...defaults};
  try { cfg = {...cfg,...JSON.parse(localStorage.getItem('rs-config')||'{}')}; } catch {}
  let state = {open:[],history:[],day:new Date().toISOString().slice(0,10),dailyPnl:0};
  try { state = {...state,...JSON.parse(localStorage.getItem('rs-paper')||'{}')}; } catch {}
  const persist = () => localStorage.setItem('rs-paper',JSON.stringify(state));
  const tickers = async () => {
    try {
      const data = await window.RSProviders.active().getTickers();
      return Array.isArray(data.data) ? data.data : [];
    } catch { return []; }
  };
  let prices = {};
  const mark = symbol => prices[symbol] ?? null;
  function close(id,price,reason) {
    const i=state.open.findIndex(p=>p.id===id); if(i<0) return;
    const p=state.open.splice(i,1)[0], pnl=(price-p.entry)*p.qty;
    state.history.unshift({...p,exit:price,pnl,reason,closedAt:new Date().toISOString()});
    state.history=state.history.slice(0,100);
    const today=new Date().toISOString().slice(0,10);
    if(state.day!==today){state.day=today;state.dailyPnl=0;}
    state.dailyPnl+=pnl; persist(); render();
  }
  function open(symbol,price) {
    if(!price || state.open.length>=num(cfg.maxOpen) || state.open.some(p=>p.symbol===symbol)) return;
    const today=new Date().toISOString().slice(0,10);
    if(state.day!==today){state.day=today;state.dailyPnl=0;}
    if(state.dailyPnl<=-Math.abs(num(cfg.daily))) return;
    const amount=Math.min(num(cfg.amount),num(cfg.capital));
    state.open.push({id:Date.now(),symbol,entry:price,qty:amount/price,amount,
      sl:price*(1-num(cfg.sl)/100),tp:price*(1+num(cfg.tp)/100),openedAt:new Date().toISOString()});
    persist();render();
  }
  function render() {
    const openPnl=state.open.reduce((a,p)=>a+((mark(p.symbol)??p.entry)-p.entry)*p.qty,0);
    const closed=state.history.reduce((a,p)=>a+p.pnl,0), total=openPnl+closed;
    if($('mOpen')) $('mOpen').textContent=state.open.length;
    if($('mPnl')) {$('mPnl').textContent=(total>=0?'+':'')+eur(total);$('mPnl').style.color=total>=0?'var(--green)':'var(--amber)';}
    if($('positions')) $('positions').innerHTML=state.open.length?state.open.map(p=>{
      const price=mark(p.symbol)??p.entry,pnl=(price-p.entry)*p.qty;
      return '<div class="signal"><div class="signal-title"><b>'+safe(p.symbol)+'</b><b>'+eur(pnl)+'</b></div><div class="signal-meta">Ingresso '+eur(p.entry)+' · Prezzo '+eur(price)+'<br>Stop '+eur(p.sl)+' · Target '+eur(p.tp)+' · Importo '+eur(p.amount)+'</div><button class="secondary" data-paper-close="'+p.id+'">Chiudi</button></div>';
    }).join(''):'<div class="muted">Nessuna posizione aperta.</div>';
    if($('history')) $('history').innerHTML=state.history.length?state.history.slice(0,12).map(p=>'<div class="kv"><span>'+safe(p.symbol)+' · '+safe(p.reason)+'<br><small>'+new Date(p.closedAt).toLocaleString('it-IT')+'</small></span><b>'+eur(p.pnl)+'</b></div>').join(''):'<div class="muted">Ancora nessuna operazione.</div>';
    document.querySelectorAll('[data-paper-close]').forEach(b=>b.onclick=()=>{
      const p=state.open.find(x=>x.id===Number(b.dataset.paperClose));
      if(p) close(p.id,mark(p.symbol)??p.entry,'Chiusura manuale');
    });
  }
  async function refresh() {
    const rows=await tickers();
    prices={};
    for(const t of rows) if(t.symbol) prices[t.symbol]=num(t.last_price)||num(t.mid);
    for(const p of [...state.open]) {
      const price=mark(p.symbol); if(price===null) continue;
      if(price<=p.sl) close(p.id,price,'Stop loss');
      else if(price>=p.tp) close(p.id,price,'Take profit');
    }
    render();
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest('[data-entry]'); if(!b)return;
    const symbol=b.dataset.entry,price=num(b.dataset.price);
    if(state.open.length>=num(cfg.maxOpen)){alert('Limite posizioni contemporanee raggiunto.');return;}
    if(state.dailyPnl<=-Math.abs(num(cfg.daily))){alert('Limite di perdita giornaliera raggiunto.');return;}
    if(confirm('Aprire una posizione SIMULATA su '+symbol+' per '+eur(cfg.amount)+'?')) open(symbol,price);
  });
  const oldRender=window.renderSignals;
  const observer=new MutationObserver(()=>{
    document.querySelectorAll('#signals .signal').forEach(el=>{
      if(el.querySelector('[data-entry]')) return;
      const title=el.querySelector('.signal-title'), badge=title?.querySelector('.tag');
      const match=title?.querySelector('b')?.textContent;
      if(!match || !badge?.textContent.includes('100/100')) return;
      const priceText=el.querySelector('.signal-meta')?.textContent.match(/Prezzo ([0-9.,]+) €/);
      if(!priceText)return;
      const price=Number(priceText[1].replace(/\./g,'').replace(',','.'));
      const btn=document.createElement('button');btn.textContent='Apri paper trade';
      btn.dataset.entry=match;btn.dataset.price=String(price);el.appendChild(btn);
    });
  });
  const target=$('signals'); if(target) observer.observe(target,{childList:true,subtree:true});
  document.addEventListener('change',e=>{
    if(e.target.id==='save') { try{cfg={...cfg,...JSON.parse(localStorage.getItem('rs-config')||'{}')};}catch{} }
  });
  render();refresh();setInterval(()=>{if(document.visibilityState==='visible')refresh();},5000);
})();