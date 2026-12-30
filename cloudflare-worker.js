export default {
  async fetch(request) {
    const allowedOrigin = "https://fabioandracchio28-coder.github.io";
    const origin = request.headers.get("Origin") || "";
    const corsOrigin = origin === allowedOrigin ? origin : allowedOrigin;

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": corsOrigin,
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin"
        }
      });
    }

    const url = new URL(request.url);
    if (url.pathname !== "/" && url.pathname !== "/tickers") {
      return new Response("Not found", { status: 404 });
    }

    try {
      const upstream = await fetch(
        "https://revx.revolut.com/api/1.0/public/tickers?region=EEA",
        {
          headers: {
            "Accept": "application/json",
            "User-Agent": "Mozilla/5.0"
          },
          cf: { cacheTtl: 0, cacheEverything: false }
        }
      );

      const body = await upstream.text();
      return new Response(body, {
        status: upstream.status,
        headers: {
          "Content-Type": upstream.headers.get("Content-Type") || "application/json; charset=utf-8",
          "Access-Control-Allow-Origin": corsOrigin,
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Vary": "Origin",
          "Cache-Control": "no-store"
        }
      });
    } catch (error) {
      return new Response(JSON.stringify({ error: "upstream_fetch_failed" }), {
        status: 502,
        headers: {
          "Content-Type": "application/json",
          "Access-Control-Allow-Origin": corsOrigin,
          "Vary": "Origin"
        }
      });
    }
  }
};