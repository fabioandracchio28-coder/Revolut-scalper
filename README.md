# Revolut Scalper PWA v1.0

Prototipo dark mobile-first, in italiano, con visualizzazione semplice e dettagli tecnici.

## Incluso
- Dashboard, Scanner, Trading, Impostazioni.
- Parametri modificabili e salvati localmente nel browser.
- Manifest e service worker per installazione PWA/cache.
- Nessun collegamento live a Revolut X, nessuna API key e nessun invio ordini.
- I prezzi/punteggi sono dati dimostrativi, non segnali reali.

## Pubblicazione e installazione
Per installare una PWA Android serve pubblicare i file su un indirizzo HTTPS. Il file ZIP da solo non installa l'app. Dopo la pubblicazione, aprire l'indirizzo con Chrome su Android e scegliere Menu > Installa app / Aggiungi a schermata Home.

## Limiti
Le impostazioni sono salvate solo sul dispositivo. La PWA non è un motore automatico H24: non esegue scansioni in background quando viene chiusa e non gestisce ordini reali. Un backend sicuro sarà necessario prima di custodire credenziali API o automatizzare operazioni.
