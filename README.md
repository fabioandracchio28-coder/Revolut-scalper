# Revolut Scalper PWA v1.5

Interfaccia PWA dimostrativa collegata al Worker pubblico `https://revolut-scalper-feed.fabio-andracchio28.workers.dev`.

- Ticker pubblici EUR aggiornati ogni 5 secondi mentre la pagina è aperta.
- Analisi di massimo 5 coppie filtrate con candele a 5 minuti, EMA veloce/lenta, RSI e volume relativo.
- Analisi candele sequenziale, con almeno 1,1 secondi tra le richieste e aggiornamento periodico ogni 60 secondi.
- Nessun accesso al conto Revolut e nessun ordine reale viene inviato.
- Le indicazioni sono sperimentali e vanno validate in paper trading.

Pubblicare i file statici su GitHub Pages o un hosting HTTPS. Il Worker Cloudflare deve essere già distribuito.
