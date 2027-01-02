/* Exchange adapter contract. Public market data only; no trading credentials or orders. */
(() => {
  const base = "https://revolut-scalper-feed.fabio-andracchio28.workers.dev";
  const cache = new Map();
  let blockedUntil = 0;
  let rateLimitStreak = 0;
  let successesSinceRateLimit = 0;
  const maxBackoffMs = 15 * 60 * 1000;
  let requestQueue = Promise.resolve();
  let lastNetworkRequestAt = 0;
  const diagnostics = {requests:0,successes:0,failures:0,rateLimits:0,cacheHits:0,lastSuccessAt:0,lastErrorAt:0,lastError:"",lastLatencyMs:null,totalLatencyMs:0,latencySamples:0,currentBackoffSeconds:0,lastRateLimit:null,recentRequests:[]};
  const recordRequest = item => { diagnostics.recentRequests.unshift({...item,at:Date.now()}); diagnostics.recentRequests=diagnostics.recentRequests.slice(0,12); };
  const queueNetworkRequest = task => {
    const run = requestQueue.then(async () => {
      const waitMs = Math.max(0, 900 - (Date.now() - lastNetworkRequestAt));
      if (waitMs) await new Promise(resolve => setTimeout(resolve, waitMs));
      if (Date.now() < blockedUntil) {
        const seconds = Math.ceil((blockedUntil - Date.now()) / 1000);
        throw new Error("Pausa anti-rate-limit: nuovo tentativo tra " + seconds + " s.");
      }
      lastNetworkRequestAt = Date.now();
      return task();
    });
    requestQueue = run.catch(() => {});
    return run;
  };
  const getJson = async (url, ttlMs) => {
    const now = Date.now(), old = cache.get(url);
    if (old?.pending) { diagnostics.cacheHits++; recordRequest({url,source:"richiesta condivisa",latencyMs:0}); return old.pending; }
    if (old?.value && now-old.time < ttlMs) { diagnostics.cacheHits++; recordRequest({url,source:"cache",latencyMs:0}); return old.value; }
    if (now < blockedUntil) {
      const seconds = Math.ceil((blockedUntil-now)/1000);
      throw new Error("Pausa anti-rate-limit: nuovo tentativo tra "+seconds+" s.");
    }
    const pending = queueNetworkRequest(async () => {
      const startedAt = Date.now();
      diagnostics.requests++;
      try {
        const response = await fetch(url, {cache:"no-store",headers:{Accept:"application/json"}});
        if (!response.ok) {
          if (response.status === 429) {
            const retryAfter = response.headers.get("Retry-After");
            const feedCache = response.headers.get("X-Feed-Cache") || "non esposto";
            diagnostics.lastRateLimit = {at:Date.now(),url,status:response.status,retryAfter:retryAfter||"assente",feedCache};
            let serverDelayMs = 0;
            if (retryAfter) {
              const seconds = Number(retryAfter);
              if (Number.isFinite(seconds) && seconds > 0) serverDelayMs = seconds * 1000;
              else {
                const retryDate = Date.parse(retryAfter);
                if (Number.isFinite(retryDate)) serverDelayMs = Math.max(0, retryDate - Date.now());
              }
            }
            rateLimitStreak++;
            successesSinceRateLimit = 0;
            const fallbackMs = Math.min(maxBackoffMs, 60000 * Math.pow(2, Math.min(rateLimitStreak - 1, 4)));
            const delayMs = serverDelayMs > 0 ? serverDelayMs : fallbackMs;
            blockedUntil = Math.max(blockedUntil, Date.now() + delayMs);
            diagnostics.rateLimits++;
            diagnostics.currentBackoffSeconds = Math.ceil((blockedUntil - Date.now()) / 1000);
          }
          const httpError = new Error(response.status===429 ? "Pausa anti-rate-limit: nuovo tentativo tra "+Math.max(1,Math.ceil((blockedUntil-Date.now())/1000))+" s. (HTTP 429)" : "Risposta API HTTP "+response.status);
          httpError.responseStatus=response.status;
          httpError.retryAfter=response.headers.get("Retry-After")||null;
          httpError.feedCache=response.headers.get("X-Feed-Cache")||"non esposto";
          throw httpError;
        }
        const value = await response.json();
        const latency = Date.now()-startedAt;
        recordRequest({url,source:"rete",latencyMs:latency,status:"OK"});
        diagnostics.successes++;
        if (rateLimitStreak > 0 && ++successesSinceRateLimit >= 6) { rateLimitStreak = 0; successesSinceRateLimit = 0; diagnostics.currentBackoffSeconds = 0; }
        diagnostics.lastSuccessAt = Date.now();
        diagnostics.lastLatencyMs = latency;
        diagnostics.totalLatencyMs += latency;
        diagnostics.latencySamples++;
        cache.set(url,{time:Date.now(),value});
        return value;
      } catch(error) {
        diagnostics.failures++;
        diagnostics.lastErrorAt = Date.now();
        diagnostics.lastError = error.message || "Errore feed";
        recordRequest({url,source:"rete",latencyMs:Date.now()-startedAt,status:"ERRORE",httpStatus:error.responseStatus||null,retryAfter:error.retryAfter||null,feedCache:error.feedCache||null});
        throw error;
      }
    });
    cache.set(url,{time:now,pending});
    try { return await pending; }
    catch(e) {
      const latest=cache.get(url);
      if(latest?.pending) {
        if(old?.value) cache.set(url,{time:old.time,value:old.value});
        else cache.delete(url);
      }
      // A 429 must stop new network traffic. Reuse only bounded, previously
      // successful candle data: 1m up to 90s, 5m up to 5m, 15m context up to 10m.
      // candleSignal still enforces candle freshness and integrity.
      const candleMatch = url.match(/\/candles\/[^?]+\?interval=(1|5|15)(?:&|$)/);
      const fallbackLimitMs = candleMatch ? (candleMatch[1]==="1" ? 90000 : candleMatch[1]==="5" ? 300000 : 600000) : 0;
      const cacheAgeMs = old?.value ? Date.now()-old.time : Infinity;
      if(e?.responseStatus===429 && fallbackLimitMs>0 && old?.value && cacheAgeMs<=fallbackLimitMs) {
        recordRequest({url,source:"cache di riserva dopo HTTP 429",latencyMs:0,status:"STALE-FALLBACK",cacheAgeMs});
        return old.value;
      }
      throw e;
    }
  };
  const adapters = {
    revolut: {
      id:"revolut",label:"Revolut X",ready:true,
      getTickers:() => getJson(base+"/tickers",30000),
      getCandles:(symbol,interval=5) => {
        const tf=Number(interval)||5, ttl=tf<=1?60000:tf<=5?120000:tf<=15?600000:60000;
        return getJson(base+"/candles/"+encodeURIComponent(symbol)+"?interval="+encodeURIComponent(interval),ttl);
      },
      getOrderBook:(symbol,limit=20) => getJson(base+"/order-book/"+encodeURIComponent(symbol)+"?limit="+encodeURIComponent(limit),60000)
    },
    binance:{id:"binance",label:"Binance",ready:false,reason:"Connettore non ancora implementato."},
    kraken:{id:"kraken",label:"Kraken",ready:false,reason:"Connettore non ancora implementato."}
  };
  const activeId=()=>{const requested=localStorage.getItem("rs-provider")||"revolut";return adapters[requested]?.ready?requested:"revolut";};
  window.RSProviders={
    list:()=>Object.values(adapters).map(({id,label,ready,reason})=>({id,label,ready,reason})),
    get:id=>adapters[id]||null,activeId,active:()=>adapters[activeId()],
    diagnostics:()=>({...diagnostics,averageLatencyMs:diagnostics.latencySamples?Math.round(diagnostics.totalLatencyMs/diagnostics.latencySamples):null,blockedUntilMs:blockedUntil,blockedForSeconds:Math.max(0,Math.ceil((blockedUntil-Date.now())/1000))}),
    select:id=>{if(!adapters[id]?.ready)throw new Error("Provider non disponibile.");localStorage.setItem("rs-provider",id);return adapters[id];}
  };
})();
