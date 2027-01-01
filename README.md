# Revolut Scalper PWA

Scanner sperimentale basato sui dati pubblici ufficiali di Revolut X (regione EEA).

## Fonte dati e precisione
- Ticker: `GET /api/1.0/public/tickers?region=EEA` — bid, ask, mid, ultimo prezzo e statistiche 24h direttamente da Revolut X.
- Candele: `GET /api/1.0/public/candles/{symbol}` — OHLCV generato dal mercato Revolut X.
- Order book: `GET /api/2.0/public/order-book/{symbol}?limit=20&region=EEA` — livelli bid/ask del book pubblico, disponibili tramite l'adapter.
- Non vengono usati prezzi di Binance/Kraken per generare i segnali. Il confronto Kraken, se premuto, è solo informativo e separato.
- I ticker e il book hanno cache edge di circa 1 secondo; le candele hanno cache più lunga perché cambiano solo alla chiusura dell'intervallo. La cache è una scelta tecnica e non garantisce dati tick-by-tick né il prezzo effettivo di esecuzione.
- L'API pubblica Revolut documenta un limite di 1 richiesta al secondo per endpoint; il Worker applica cache e l'app gestisce le risposte 429.

## Stato e sicurezza
- Nessun accesso al conto, nessuna API key e nessun ordine reale.
- Paper trading soltanto. Prima di ogni uso operativo occorre confrontare bid/ask, book e prezzo eseguibile nell'app Revolut X.
- Segnali sperimentali: non sono raccomandazioni né garanzia di esecuzione.
- Cloudflare Worker è un proxy CORS/cache per gli endpoint pubblici ufficiali; non inoltra credenziali.

## Avvio
Pubblicare la cartella su GitHub Pages e installare la PWA dal browser Android.
