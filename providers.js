/* Exchange adapter contract. Public market data only; no trading credentials or orders. */
(() => {
  const base = "https://revolut-scalper-feed.fabio-andracchio28.workers.dev";
  const cache = new Map();
  let tickerBlockedUntil = 0;
  const getJson = async (url, ttlMs) => {
    const now = Date.now(), old = cache.get(url);
    if (old && now-old.time < ttlMs) return old.value;
    if (old?.pending) return old.pending;
    const pending = (async () => {
      const r = await fetch(url, {cache:"no-store",headers:{Accept:"application/json"}});
      if (!r.ok) {
        if (r.status === 429) tickerBlockedUntil = Date.now()+45000;
        throw new Error(r.status===429 ? "Limite temporaneo API (429). Attendo prima di riprovare." : "Risposta API HTTP "+r.status);
      }
      const value = await r.json();
      cache.set(url,{time:Date.now(),value});
      return value;
    })();
    cache.set(url,{time:now,pending});
    try { return await pending; }
    catch(e) { cache.delete(url); throw e; }
  };
  const adapters = {
    revolut: {
      id:"revolut",label:"Revolut X",ready:true,
      getTickers:() => {
        if (Date.now()<tickerBlockedUntil) return Promise.reject(new Error("Pausa anti-rate-limit attiva. Riprovo automaticamente tra poco."));
        return getJson(base+"/tickers",20000);
      },
      getCandles:(symbol,interval=5) => getJson(base+"/candles/"+encodeURIComponent(symbol)+"?interval="+encodeURIComponent(interval),60000)
    },
    binance:{id:"binance",label:"Binance",ready:false,reason:"Connettore non ancora implementato."},
    kraken:{id:"kraken",label:"Kraken",ready:false,reason:"Connettore non ancora implementato."}
  };
  const activeId=()=>{const requested=localStorage.getItem("rs-provider")||"revolut";return adapters[requested]?.ready?requested:"revolut";};
  window.RSProviders={
    list:()=>Object.values(adapters).map(({id,label,ready,reason})=>({id,label,ready,reason})),
    get:id=>adapters[id]||null,activeId,active:()=>adapters[activeId()],
    select:id=>{if(!adapters[id]?.ready)throw new Error("Provider non disponibile.");localStorage.setItem("rs-provider",id);return adapters[id];}
  };
})();