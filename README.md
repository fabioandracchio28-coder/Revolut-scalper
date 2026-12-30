# Revolut Scalper PWA v1.1

Prototipo mobile-first in italiano, con scanner collegato al feed pubblico ticker di Revolut X.

## Incluso
- Dashboard, Scanner EUR, Trading e Impostazioni.
- Lettura dei ticker pubblici Revolut X tramite `GET /api/1.0/public/tickers?region=EEA` (nessuna API key).
- Se la lettura diretta viene bloccata dal browser, tenta un proxy pubblico esterno come ripiego.
- Prezzo ultimo/mid, spread bid-ask, volume 24h in valuta quotata e variazione 24h calcolata.
- Filtro visuale su volume minimo e spread massimo configurabili.
- Aggiornamento manuale e automatico ogni 30 secondi mentre la pagina è visibile.
- Parametri salvati localmente; manifest e service worker PWA.

## Limiti importanti
- La lettura diretta può essere bloccata da CORS. Il ripiego tramite proxy pubblico esterno non è garantito, può essere lento o soggetto a limiti; se fallisce servirà un proxy/backend HTTPS affidabile.
- Questa versione legge solo ticker. Non calcola ancora EMA, RSI o volume relativo su candele e non genera segnali di ingresso verificati.
- Non accede al conto, non contiene API key e non invia, modifica o cancella ordini. La schermata Trading è ancora dimostrativa.
- L'aggiornamento si ferma o rallenta quando la pagina è chiusa/non visibile: non è un motore H24.
- Prezzi, spread e volumi possono cambiare; verificare sempre i dati nell'app Revolut X prima di qualsiasi decisione.

## Pubblicazione
Caricare i file nella root del repository GitHub e usare GitHub Pages da `main` / `/(root)`. Aprire il sito HTTPS su Android e scegliere dal menu del browser “Installa app” o “Aggiungi a schermata Home”.
