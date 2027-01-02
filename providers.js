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
  const binanceBase = "https://data-api.binance.vision";
  const binanceCache = new Map();
  let binanceQueue = Promise.resolve(), binanceLastRequestAt = 0, binanceBlockedUntil = 0;
  const binanceDiagnostics = {requests:0,successes:0,failures:0,rateLimits:0,cacheHits:0,lastSuccessAt:0,lastErrorAt:0,lastError:"",lastLatencyMs:null,totalLatencyMs:0,latencySamples:0,recentRequests:[]};
  const recordBinance = item => { binanceDiagnostics.recentRequests.unshift({...item,at:Date.now()}); binanceDiagnostics.recentRequests=binanceDiagnostics.recentRequests.slice(0,12); };
  const binanceJson = async (path, ttlMs) => {
    const url=binanceBase+path, now=Date.now(), old=binanceCache.get(url);
    if(old?.pending){binanceDiagnostics.cacheHits++;recordBinance({url,source:"richiesta condivisa",latencyMs:0});return old.pending;}
    if(old?.value&&now-old.time<ttlMs){binanceDiagnostics.cacheHits++;if(/\/api\/v3\/klines/.test(url))binanceWs.restCacheReads++;recordBinance({url,source:"cache",latencyMs:0});return old.value;}
    if(now<binanceBlockedUntil)throw new Error("Binance in pausa anti-rate-limit: nuovo tentativo tra "+Math.ceil((binanceBlockedUntil-now)/1000)+" s.");
    const pending=binanceQueue.then(async()=>{
      const waitMs=Math.max(0,100-(Date.now()-binanceLastRequestAt));if(waitMs)await new Promise(resolve=>setTimeout(resolve,waitMs));
      if(Date.now()<binanceBlockedUntil)throw new Error("Binance in pausa anti-rate-limit: nuovo tentativo tra "+Math.ceil((binanceBlockedUntil-Date.now())/1000)+" s.");
      binanceLastRequestAt=Date.now();const started=Date.now();binanceDiagnostics.requests++;if(/\/api\/v3\/klines/.test(url))binanceWs.restNetworkFetches++;
      try{
        const response=await fetch(url,{cache:"no-store",headers:{Accept:"application/json"}});
        if(!response.ok){
          if(response.status===429||response.status===418){const retry=response.headers.get("Retry-After");const seconds=Number(retry);const delay=Number.isFinite(seconds)&&seconds>0?seconds*1000:60000;binanceBlockedUntil=Math.max(binanceBlockedUntil,Date.now()+delay);binanceDiagnostics.rateLimits++;}
          const error=new Error("Binance API HTTP "+response.status);error.responseStatus=response.status;throw error;
        }
        const value=await response.json(),latency=Date.now()-started;
        binanceDiagnostics.successes++;binanceDiagnostics.lastSuccessAt=Date.now();binanceDiagnostics.lastLatencyMs=latency;binanceDiagnostics.totalLatencyMs+=latency;binanceDiagnostics.latencySamples++;
        recordBinance({url,source:"rete",latencyMs:latency,status:"OK"});binanceCache.set(url,{time:Date.now(),value});return value;
      }catch(error){binanceDiagnostics.failures++;binanceDiagnostics.lastErrorAt=Date.now();binanceDiagnostics.lastError=error.message||"Errore Binance";recordBinance({url,source:"rete",latencyMs:Date.now()-started,status:"ERRORE",httpStatus:error.responseStatus||null});throw error;}
    });
    binanceQueue=pending.catch(()=>{});binanceCache.set(url,{time:now,pending});
    try{return await pending;}catch(error){if(binanceCache.get(url)?.pending){if(old?.value)binanceCache.set(url,{time:old.time,value:old.value});else binanceCache.delete(url);}throw error;}
  };
  const binanceQuote = () => localStorage.getItem("rs-quote-currency") || "EUR";
  const binanceSymbol = symbol => String(symbol||"").replace(/[^A-Z0-9]/g,"");
  // One public WebSocket connection carries the all-market ticker stream and
  // dynamically subscribed kline streams. REST remains the history bootstrap/fallback.
  const binanceWs = {socket:null,state:"DISCONNECTED",desired:new Set(["!ticker@arr"]),subscribed:new Set(),nextId:1,retryMs:1000,retryTimer:null,lastMessageAt:0,lastTickerAt:0,tickerRows:[],messages:0,klineMessages:0,klineByInterval:{1:0,5:0,15:0},wsCandleReads:0,restCandleReads:0,restNetworkFetches:0,restCacheReads:0,historyBootstraps:0,staleRestFallbacks:0,shortBufferRestFallbacks:0,reconnects:0,errors:0,candles:new Map()};
  const wsKey=(symbol,tf)=>binanceSymbol(symbol).toLowerCase()+"@kline_"+tf+"m";
  const wsRecord=(source,status="OK")=>recordBinance({url:"wss://stream.binance.com:9443/ws",source,latencyMs:0,status});
  const applyWsKline=k=>{
    if(!k)return;const tf=Number(String(k.i||"").replace("m",""));if(![1,5,15].includes(tf))return;
    const symbol=String(k.s||"");if(!symbol.endsWith("EUR"))return;
    const key=symbol+"@"+tf,old=binanceWs.candles.get(key),row={start:Number(k.t),open:Number(k.o),high:Number(k.h),low:Number(k.l),close:Number(k.c),volume:Number(k.v)};
    const rows=old?.rows?old.rows.slice():[];
    const index=rows.findIndex(x=>x.start===row.start);if(index>=0)rows[index]=row;else rows.push(row);
    rows.sort((a,b)=>a.start-b.start);while(rows.length>120)rows.shift();
    binanceWs.candles.set(key,{rows,lastAt:Date.now(),closed:!!k.x,historyReady:!!old?.historyReady});binanceWs.klineMessages++;binanceWs.klineByInterval[tf]=(binanceWs.klineByInterval[tf]||0)+1;
  };
  const handleWsMessage=raw=>{
    let msg;try{msg=JSON.parse(raw)}catch{return;}
    if(msg.result===null&&msg.id!==undefined)return;
    const payload=msg.data??msg;
    if(Array.isArray(payload)){
      const quote=payload.filter(t=>String(t.s||"").endsWith("EUR")&&Number(t.c)>0&&Number(t.b)>0&&Number(t.a)>0).map(t=>({symbol:t.s.slice(0,-3)+"/EUR",last_price:Number(t.c),bid:Number(t.b),ask:Number(t.a),mid:(Number(t.b)+Number(t.a))/2,quote_volume_24h:Number(t.q),price_change_24h:Number(t.p)}));
      if(quote.length){binanceWs.tickerRows=quote;binanceWs.lastTickerAt=Date.now();}
    }else if(payload.e==="kline"&&payload.k)applyWsKline(payload.k);
    binanceWs.lastMessageAt=Date.now();binanceWs.messages++;
  };
  const sendWsSubscribe=()=>{
    if(binanceWs.socket?.readyState!==WebSocket.OPEN)return;
    const wanted=[...binanceWs.desired].filter(x=>!binanceWs.subscribed.has(x));
    if(!wanted.length)return;
    binanceWs.socket.send(JSON.stringify({method:"SUBSCRIBE",params:wanted,id:binanceWs.nextId++}));
    wanted.forEach(x=>binanceWs.subscribed.add(x));
  };
  const connectBinanceWs=()=>{
    if(binanceWs.retryTimer)clearTimeout(binanceWs.retryTimer);
    if(binanceWs.socket&&(binanceWs.socket.readyState===WebSocket.OPEN||binanceWs.socket.readyState===WebSocket.CONNECTING))return;
    binanceWs.state="CONNECTING";
    try{
      const socket=new WebSocket("wss://stream.binance.com:9443/ws");binanceWs.socket=socket;
      socket.onopen=()=>{binanceWs.state="CONNECTED";binanceWs.retryMs=1000;binanceWs.subscribed.clear();sendWsSubscribe();wsRecord("websocket connesso");};
      socket.onmessage=event=>handleWsMessage(event.data);
      socket.onerror=()=>{binanceWs.errors++;binanceWs.state="ERROR";};
      socket.onclose=()=>{binanceWs.state="DISCONNECTED";binanceWs.subscribed.clear();binanceWs.reconnects++;const delay=binanceWs.retryMs;binanceWs.retryMs=Math.min(30000,binanceWs.retryMs*2);binanceWs.retryTimer=setTimeout(connectBinanceWs,delay);};
    }catch(error){binanceWs.errors++;binanceWs.state="ERROR";binanceWs.retryTimer=setTimeout(connectBinanceWs,binanceWs.retryMs);binanceWs.retryMs=Math.min(30000,binanceWs.retryMs*2);}
  };
  const prepareBinanceStreams=(symbols,timeframes=[15,5,1])=>{
    for(const symbol of symbols)for(const tf of timeframes){
      const stream=wsKey(symbol,tf);
      if(!binanceWs.desired.has(stream))binanceWs.desired.add(stream);
    }
    connectBinanceWs();
    sendWsSubscribe();
  };
  const subscribeBinanceKline=(symbol,tf)=>{
    const stream=wsKey(symbol,tf);if(!binanceWs.desired.has(stream)){binanceWs.desired.add(stream);sendWsSubscribe();}
    connectBinanceWs();
  };
  connectBinanceWs();
  const binanceAdapter = {
    id:"binance",label:"Binance Spot · dati pubblici",ready:true,
    prepareStreams:(symbols,timeframes)=>prepareBinanceStreams(symbols,timeframes),
    getTickers:async()=>{
      const quote=binanceQuote();if(quote!=="EUR")throw new Error("Il pilot Binance supporta per ora le coppie EUR. Seleziona EUR come valuta.");
      if(binanceWs.tickerRows.length&&Date.now()-binanceWs.lastTickerAt<15000){binanceDiagnostics.cacheHits++;recordBinance({url:"wss://stream.binance.com:9443/ws/!ticker@arr",source:"websocket ticker",latencyMs:0,status:"OK"});return {data:binanceWs.tickerRows};}
      const rows=await binanceJson("/api/v3/ticker/24hr",20000);
      if(!Array.isArray(rows))throw new Error("Formato ticker Binance non riconosciuto.");
      return {data:rows.filter(t=>String(t.symbol||"").endsWith("EUR")&&Number(t.lastPrice)>0&&Number(t.bidPrice)>0&&Number(t.askPrice)>0).map(t=>({symbol:t.symbol.slice(0,-3)+"/EUR",last_price:Number(t.lastPrice),bid:Number(t.bidPrice),ask:Number(t.askPrice),mid:(Number(t.bidPrice)+Number(t.askPrice))/2,quote_volume_24h:Number(t.quoteVolume),price_change_24h:Number(t.priceChange)}))};
    },
    getCandles:async(symbol,interval=5)=>{
      const tf=Number(interval)||5,ttl=tf<=1?10000:tf<=5?20000:tf<=15?60000:30000,rawSymbol=binanceSymbol(symbol),key=rawSymbol+"@"+tf;
      const live=binanceWs.candles.get(key),fresh=live&&Date.now()-live.lastAt<15000&&binanceWs.state==="CONNECTED";
      // A WebSocket buffer is not usable until it contains the historical
      // context required by candleSignal. Bootstrap each symbol/timeframe once.
      const hasHistory=!!live?.historyReady&&live.rows.length>=80;
      if(fresh&&hasHistory){binanceWs.wsCandleReads++;recordBinance({url:"wss://stream.binance.com:9443/ws/"+wsKey(symbol,tf),source:"websocket candele",latencyMs:0,status:"OK"});return {data:live.rows};}
      binanceWs.restCandleReads++;
      if(!hasHistory){binanceWs.shortBufferRestFallbacks++;binanceWs.historyBootstraps++;}
      else binanceWs.staleRestFallbacks++;
      const rows=await binanceJson("/api/v3/klines?"+new URLSearchParams({symbol:rawSymbol,interval:tf+"m",limit:"100"}).toString(),ttl);
      if(!Array.isArray(rows))throw new Error("Formato candele Binance non riconosciuto.");
      const history=rows.map(k=>({start:Number(k[0]),open:Number(k[1]),high:Number(k[2]),low:Number(k[3]),close:Number(k[4]),volume:Number(k[5])}));
      const latest=binanceWs.candles.get(key),merged=new Map(history.map(row=>[row.start,row]));
      // Preserve any live kline updates that arrived while REST was in flight.
      for(const row of latest?.rows||[])if(row.start>=history[0]?.start)merged.set(row.start,row);
      const data=[...merged.values()].sort((a,b)=>a.start-b.start).slice(-120);
      binanceWs.candles.set(key,{rows:data,lastAt:latest?.lastAt||Date.now(),closed:latest?.closed??true,historyReady:true});
      subscribeBinanceKline(symbol,tf);
      return {data};
    },
    getOrderBook:async(symbol,limit=20)=>{
      const book=await binanceJson("/api/v3/depth?"+new URLSearchParams({symbol:binanceSymbol(symbol),limit:String(limit)}).toString(),5000);
      return {data:{bids:(book.bids||[]).map(x=>({price:Number(x[0]),quantity:Number(x[1])})),asks:(book.asks||[]).map(x=>({price:Number(x[0]),quantity:Number(x[1])}))}};
    },
    diagnostics:()=>({...binanceDiagnostics,averageLatencyMs:binanceDiagnostics.latencySamples?Math.round(binanceDiagnostics.totalLatencyMs/binanceDiagnostics.latencySamples):null,blockedForSeconds:Math.max(0,Math.ceil((binanceBlockedUntil-Date.now())/1000)),websocket:{state:binanceWs.state,messages:binanceWs.messages,klineMessages:binanceWs.klineMessages,klineByInterval:{...binanceWs.klineByInterval},wsCandleReads:binanceWs.wsCandleReads,restCandleReads:binanceWs.restCandleReads,restNetworkFetches:binanceWs.restNetworkFetches,restCacheReads:binanceWs.restCacheReads,historyBootstraps:binanceWs.historyBootstraps,staleRestFallbacks:binanceWs.staleRestFallbacks,shortBufferRestFallbacks:binanceWs.shortBufferRestFallbacks,reconnects:binanceWs.reconnects,errors:binanceWs.errors,lastMessageAt:binanceWs.lastMessageAt,lastTickerAt:binanceWs.lastTickerAt,subscriptions:binanceWs.desired.size}})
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
    binance:binanceAdapter,
    kraken:{id:"kraken",label:"Kraken",ready:false,reason:"Connettore non ancora implementato."}
  };
  const activeId=()=>{const requested=localStorage.getItem("rs-provider")||"revolut";return adapters[requested]?.ready?requested:"revolut";};
  window.RSProviders={
    list:()=>Object.values(adapters).map(({id,label,ready,reason})=>({id,label,ready,reason})),
    get:id=>adapters[id]||null,activeId,active:()=>adapters[activeId()],prepareStreams:(symbols,timeframes)=>{if(activeId()==="binance")binanceAdapter.prepareStreams(symbols,timeframes);},
    diagnostics:()=>activeId()==="binance"?binanceAdapter.diagnostics():({...diagnostics,averageLatencyMs:diagnostics.latencySamples?Math.round(diagnostics.totalLatencyMs/diagnostics.latencySamples):null,blockedUntilMs:blockedUntil,blockedForSeconds:Math.max(0,Math.ceil((blockedUntil-Date.now())/1000))}),
    select:id=>{if(!adapters[id]?.ready)throw new Error("Provider non disponibile.");localStorage.setItem("rs-provider",id);return adapters[id];}
  };
})();
