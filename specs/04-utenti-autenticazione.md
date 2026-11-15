# 04 — Utenti e autenticazione

## Ruoli

| Ruolo      | Può                                                                                                                                          |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **viewer** | Vedere dashboard, schermi, canali, slide, media, programmazioni e anteprime. Non modifica nulla.                                             |
| **editor** | Tutto quello che fa il viewer, più creare/modificare/eliminare media, slide, canali, schermi e programmazioni; inviare comandi agli schermi. |
| **admin**  | Tutto quello che fa l'editor, più gestire utenti, impostazioni, rigenerare le chiavi degli schermi, leggere il registro attività.            |

I permessi si controllano **sul server** (decoratore/hook Fastify `requireRole('editor')`). Il client nasconde o disabilita i comandi non permessi, ma solo per comodità.

> ⏭ Fase 2: permessi per singolo schermo o gruppo (es. un editor gestisce solo gli schermi della sua sede).

## Primo avvio

1. Se la tabella `users` è vuota, `GET /api/setup` restituisce `needsSetup: true`.
2. Il client mostra la pagina **Configurazione iniziale**: nome, email, password, conferma password, fuso orario (unico per tutta l'installazione, modificabile poi nelle impostazioni).
3. `POST /api/setup` crea l'utente admin e le impostazioni di base, poi apre la sessione.
4. Da quel momento `/api/setup` risponde `409`.

In alternativa, per installazioni automatiche: comando `npm run user:create -- --email ... --role admin`.

## Login

- Form email + password + "Ricordami".
- Sessione lato server (tabella `sessions`), cookie `lam_sid` con l'id della sessione.
- Durata: 12 ore senza "Ricordami", 30 giorni con "Ricordami". La scadenza si rinnova (sliding) se l'utente è attivo e manca meno di metà della durata.
- Rate limit: massimo 10 tentativi falliti per IP ogni 15 minuti e 5 per email ogni 15 minuti; poi `429`.
- Ogni login, riuscito o fallito, va nel registro attività.
- Messaggio di errore generico ("Email o password non corretti") per non rivelare se l'email esiste.

## Password

- Hash argon2id con i parametri consigliati dalla libreria.
- Lunghezza minima 10 caratteri, nessun'altra regola di composizione; si rifiutano password uguali all'email.
- Cambio password: richiede quella attuale; chiude tutte le altre sessioni dell'utente.
- Reset da parte di un admin: genera una password temporanea mostrata **una sola volta** all'admin e imposta `must_change_password`; al login successivo l'utente deve cambiarla prima di fare altro.

> ⏭ Fase 2: recupero password via email (richiede configurazione SMTP), 2FA TOTP.

## Gestione utenti (solo admin)

- Elenco con nome, email, ruolo, stato (attivo/disattivo), ultimo accesso.
- Creazione: nome, email, ruolo, password iniziale (o generata).
- Modifica: nome, email, ruolo, attivo/disattivo.
- Disattivare un utente chiude tutte le sue sessioni.
- Vincoli: deve esistere sempre almeno un admin attivo; un admin non può eliminare o disattivare sé stesso.

## Profilo (tutti)

- Modifica nome ed email.
- Cambio password.
- Elenco delle sessioni attive (dispositivo, IP, ultimo uso) con "Esci da questa sessione" ed "Esci da tutte le altre".

## Autenticazione degli schermi

Gli schermi **non** usano account utente: si identificano con la `public_key` nell'URL (`/play/<public_key>`). Chiunque conosca l'URL può vedere i contenuti di quello schermo, ma non può modificare nulla. Se l'URL viene esposto, un admin rigenera la chiave.
