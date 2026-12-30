/* Exchange adapter contract. Only Revolut X is implemented and enabled. */
(() => {
  const base = "https://revolut-scalper-feed.fabio-andracchio28.workers.dev";
  const getJson = async (url) => {
    const r = await fetch(url, {cache:"no-store", headers:{Accept:"application/json"}});
    if (!r.ok) throw new Error(r.status === 429 ? "Limite temporaneo API (429)." : "Risposta API HTTP " + r.status);
    return r.json();
  };
  const adapters = {
    revolut: {
      id:"revolut", label:"Revolut X", ready:true,
      getTickers:() => getJson(base + "/tickers"),
      getCandles:(symbol, interval=5) => getJson(base + "/candles/" + encodeURIComponent(symbol) + "?interval=" + encodeURIComponent(interval))
    },
    binance:{id:"binance",label:"Binance",ready:false,reason:"Connettore non ancora implementato."},
    kraken:{id:"kraken",label:"Kraken",ready:false,reason:"Connettore non ancora implementato."}
  };
  const activeId = () => {
    const requested = localStorage.getItem("rs-provider") || "revolut";
    return adapters[requested]?.ready ? requested : "revolut";
  };
  window.RSProviders = {
    list:() => Object.values(adapters).map(({id,label,ready,reason})=>({id,label,ready,reason})),
    get:(id)=>adapters[id] || null,
    activeId,
    active:()=>adapters[activeId()],
    select:(id)=>{
      if (!adapters[id]?.ready) throw new Error("Provider non disponibile.");
      localStorage.setItem("rs-provider",id);
      return adapters[id];
    }
  };
})();