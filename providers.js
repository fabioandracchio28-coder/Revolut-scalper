/* Exchange adapter contract. Public market data only; no trading credentials or orders. */
(() => {
  const base = "https://revolut-scalper-feed.fabio-andracchio28.workers.dev";
  const cache = new Map();
  let blockedUntil = 0;
  const getJson = async (url, ttlMs) => {
    const now = Date.now(), old = cache.get(url);
    // Coalesce concurrent requests before checking freshness.
    if (old?.pending) return old.pending;
    if (old?.value && now-old.time < ttlMs) return old.value;
    if (now < blockedUntil) {
      // Do not silently serve stale market data while rate-limited.
      const seconds = Math.ceil((blockedUntil-now)/1000);
      throw new Error("Pausa anti-rate-limit: nuovo tentativo tra "+seconds+" s.");
    }
    const pending = (async () => {
      const response = await fetch(url, {cache:"no-store",headers:{Accept:"application/json"}});
      if (!response.ok) {
        if (response.status === 429) {
          const retryAfter = Number(response.headers.get("Retry-After"));
          blockedUntil = Date.now() + (Number.isFinite(retryAfter)&&retryAfter>0 ? retryAfter*1000 : 60000);
        }
        throw new Error(response.status===429 ? "Pausa anti-rate-limit: nuovo tentativo tra "+Math.max(1,Math.ceil((blockedUntil-Date.now())/1000))+" s. (HTTP 429)" : "Risposta API HTTP "+response.status);
      }
      const value = await response.json();
      cache.set(url,{time:Date.now(),value});
      return value;
    })();
    cache.set(url,{time:now,pending});
    try { return await pending; }
    catch(e) {
      const latest=cache.get(url);
      if(latest?.pending) {
        if(old?.value) cache.set(url,{time:old.time,value:old.value});
        else cache.delete(url);
      }
      throw e;
    }
  };
  const adapters = {
    revolut: {
      id:"revolut",label:"Revolut X",ready:true,
      getTickers:() => {
        return getJson(base+"/tickers",30000);
      },
      getCandles:(symbol,interval=5) => { const tf=Number(interval)||5; const ttl=tf<=1?15000:tf<=5?30000:tf<=15?60000:90000; return getJson(base+"/candles/"+encodeURIComponent(symbol)+"?interval="+encodeURIComponent(interval),ttl); }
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