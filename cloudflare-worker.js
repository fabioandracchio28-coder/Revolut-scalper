export default {
  async fetch(request) {
    const allowedOrigin = "https://fabioandracchio28-coder.github.io";
    const origin = request.headers.get("Origin") || "";
    const corsOrigin = origin === allowedOrigin ? origin : allowedOrigin;
    const headers = {
      "Access-Control-Allow-Origin": corsOrigin,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Expose-Headers": "Retry-After, X-Feed-Cache",
      "Access-Control-Max-Age": "86400",
      "Vary": "Origin"
    };
    if (request.method === "OPTIONS") return new Response(null,{status:204,headers});
    if (request.method !== "GET") return new Response("Method not allowed",{status:405,headers});
    const url = new URL(request.url);
    let upstreamUrl, cacheSeconds = 30;
    if (url.pathname === "/" || url.pathname === "/tickers") {
      upstreamUrl = "https://revx.revolut.com/api/1.0/public/tickers?region=EEA";
      cacheSeconds = 30;
    } else if (url.pathname.startsWith("/candles/")) {
      const symbol = decodeURIComponent(url.pathname.slice("/candles/".length));
      if (!/^[A-Z0-9]+-[A-Z0-9]+$/.test(symbol)) return new Response("Invalid symbol",{status:400,headers});
      const interval = url.searchParams.get("interval") || "5";
      if (!["1","5","15","30","60","240","1440","2880","5760","10080","20160","40320"].includes(interval)) return new Response("Invalid interval",{status:400,headers});
      const since = url.searchParams.get("since"), until = url.searchParams.get("until");
      const params = new URLSearchParams({interval,region:"EEA"});
      if (since && /^\d+$/.test(since)) params.set("since",since);
      if (until && /^\d+$/.test(until)) params.set("until",until);
      upstreamUrl = "https://revx.revolut.com/api/1.0/public/candles/"+symbol+"?"+params.toString();
      cacheSeconds = interval === "1" ? 30 : interval === "5" ? 120 : interval === "15" ? 300 : 60;
    } else if (url.pathname.startsWith("/order-book/")) {
      const symbol = decodeURIComponent(url.pathname.slice("/order-book/".length));
      if (!/^[A-Z0-9]+-[A-Z0-9]+$/.test(symbol)) return new Response("Invalid symbol",{status:400,headers});
      const limit = url.searchParams.get("limit") || "20";
      if (!/^([1-9]|[1-4][0-9]|50)$/.test(limit)) return new Response("Invalid limit",{status:400,headers});
      upstreamUrl = "https://revx.revolut.com/api/2.0/public/order-book/"+symbol+"?"+new URLSearchParams({limit,region:"EEA"}).toString();
      cacheSeconds = 30;
    } else {
      return new Response("Not found",{status:404,headers});
    }
    try {
      const cache = caches.default, cacheKey = new Request(upstreamUrl,{method:"GET"});
      const cached = await cache.match(cacheKey);
      if (cached) {
        const cachedBody = await cached.text();
        return new Response(cachedBody,{status:200,headers:{...headers,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Feed-Cache":"HIT"}});
      }
      const upstream = await fetch(upstreamUrl,{headers:{"Accept":"application/json","User-Agent":"Mozilla/5.0"}});
      const body = await upstream.text();
      if (upstream.ok) {
        const cacheResponse = new Response(body,{status:200,headers:{"Content-Type":upstream.headers.get("Content-Type")||"application/json; charset=utf-8","Cache-Control":"public, max-age="+cacheSeconds}});
        await cache.put(cacheKey,cacheResponse);
      }
      const responseHeaders = {...headers,"Content-Type":upstream.headers.get("Content-Type")||"application/json; charset=utf-8","Cache-Control":"no-store","X-Feed-Cache":"MISS"};
      const retryAfter = upstream.headers.get("Retry-After");
      if (upstream.status === 429 && retryAfter) responseHeaders["Retry-After"] = retryAfter;
      return new Response(body,{status:upstream.status,headers:responseHeaders});
    } catch (error) {
      return new Response(JSON.stringify({error:"upstream_fetch_failed"}),{status:502,headers:{...headers,"Content-Type":"application/json"}});
    }
  }
};
