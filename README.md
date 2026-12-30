# Revolut Scalper PWA v1.6

Architettura predisposta per più exchange: il motore tecnico usa un contratto comune definito in `providers.js`.

## Provider
- Revolut X: connettore attualmente implementato tramite Cloudflare Worker pubblico.
- Binance e Kraken: predisposizioni non ancora implementate né attive. Non selezionabili finché non vengono sviluppate e testate.

## Stato attuale
- Ticker pubblici EUR aggiornati ogni 5 secondi mentre la pagina è aperta.
- Analisi di massimo 5 coppie filtrate con candele a 5 minuti, EMA veloce/lenta, RSI e volume relativo.
- Nessun accesso al conto e nessun ordine reale viene inviato.
- I risultati sono sperimentali e vanno validati in paper trading.

## Aggiunta di un exchange
Aggiungere un adapter che restituisca dati normalizzati compatibili con il motore. Prima di abilitarlo verificare simboli, valute quotate, precisione, limiti API, autenticazione, commissioni, storico candele ed errori. Le credenziali non devono mai essere inserite nel frontend o nel repository pubblico.
