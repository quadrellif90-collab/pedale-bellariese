# HANDOFF — Pedale Bellariese (ASD)

**Data:** 2026-12-17  
**Ultimo commit:** `7e0ee3e` (main) — Nuova identità visiva  
**Deploy:** Appwrite Sites — `https://pedalebellariese.appwrite.network` ✅ **LIVE**  
**Progetto Appwrite:** `pedale-bellariese` (region `fra`, org `Personal Projects`)

---

## Cosa è fatto (completo)

### 1. Identità visiva ufficiale (17/12/2026)
- **Palette colori** da `Grafica PB/Palette.css` applicata ovunque:
  - `--verde-pb: #00FABC` (verde PB)
  - `--scritta-pb: #001319` (quasi-nero, testi)
  - `--turchese-divisa: #1DBECF` (turchese divisa, accento principale)
  - `--nero-divisa: #2C2A2B` (nero divisa)
  - `--grigio-pb: #545456` (grigio)
- **Logo** sostituito: teschio Pirate Pantani → **logo PB pixelato** (`public/images/loghi/pb-pixel.svg`) in `BrandMark` (header, footer, hero)
- **Sponsor** con loghi SVG/PNG ufficiali in homepage (mapping `SPONSOR_LOGOS`)
- **File grafici** pubblicati in `public/images/loghi/` e `public/images/sponsor/` (tutti i loghi da `Grafica PB/SVG` e `PNG`)

### 2. Codice pulito
- **Mojibake rimossi** da 58+ file TS/TSX (â€”, Ã , Â·, l&apos;, â€¦, â†’, â‚¬, ecc.)
- **BrandMark leggibile** su sfondo nero (era invisibile: teschio nero su nero)
- **Typecheck** ✅ `npm run typecheck` pulito
- **Build** ✅ su Appwrite Sites (116s build, 40+ route generate)

### 3. Backend Appwrite (già configurato)
- Database `pedale_bellariese`: 33 tabelle, 48 indici
- Bucket unico `files` (documenti privati + immagini pubbliche per permesso file)
- Function cron `tick` distribuita (senza schedule: piano Free non consente cron nativi)
- 6 ruoli, 36 permessi, 4 membership types, 3 pagine, settings
- Dati demo: 5 soci, 5 certificati, 5 tesseramenti, 4 eventi, 5 iscrizioni, 3 news, 3 capi vestiario, 1 campagna, 4 articoli, 2 ordini

### 4. Documentazione aggiornata
- `docs/STATUS.md` — checklist completa con tutte le voci (Fase 0, 1, audit UI, identità visiva, sponsor)
- `docs/ROADMAP.md` — roadmap operativa (Fase 0–5)
- `AGENTS.md` — regole operative per agenti

---

## Cosa MANCA (serve azione del club / umano)

Queste **non posso farle da qui** (richiedono accesso console, credenziali, decisioni del club):

| # | Azione | Dove | Blocco |
|---|--------|------|--------|
| 1 | **Registrare Web platform** `pedalebellariese.appwrite.network` | Appwrite Console → Auth → Platforms → Add Web | Email verifica/reset password falliscono ("Invalid URI") |
| 2 | **Impostare `BOOTSTRAP_ADMIN_EMAIL=quadrellif90@gmail.com`** | Appwrite Sites → Settings → Environment Variables | Nessun admin può accedere a `/gestione` |
| 3 | **Configurare cron esterno** (es. cron-job.org) | Servizio cron gratuito esterno | `POST https://pedalebellariese.appwrite.network/api/cron-run` con header `x-cron-secret` (valore in `settings/system` su Appwrite) |
| 4 | **Sbloccare IP su Brevo** | https://app.brevo.com/security/authorised_ips | API Brevo risponde 401 (IP non in allowlist) |
| 5 | **Impostare `TELEGRAM_BOT_TOKEN`** (facoltativo) | Appwrite Sites → Environment Variables | Solo se il club vuole broadcast Telegram |

---

## Come diventare amministratore (dopo #2)

1. Vai su `https://pedalebellariese.appwrite.network/registrati` con `quadrellif90@gmail.com`
2. Verifica l'email (link ricevuto)
3. Fai login e vai su `/gestione/messa-in-esercizio`
4. Il ruolo **Amministratore** viene assegnato automaticamente (una sola volta)

---

## Prossimi step per l'agente successivo

### Priorità immediata (Fase 0 - Messa in esercizio)
1. **Verificare deploy live** — hard refresh su `https://pedalebellariese.appwrite.network`
2. **Guidare il club** a fare le 5 azioni sopra (fornire istruzioni passo-passo)
3. **Testare `/gestione/messa-in-esercizio`** con l'admin appena creato
4. **Eseguire bootstrap** da Impostazioni → Sistema se tabelle/bucket non allineati

### Fase 1 - Consolidamento (codice)
- Transazioni per capienze eventi/ordini (vedi ROADMAP)
- Test E2E Playwright su preview
- CSP da `report-only` → `enforce` dopo zero violazioni
- Verifica portabilità end-to-end (altro progetto Appwrite + Docker)

### Fase 2+ - Funzionalità ufficio
- Export CSV/XLSX da UI
- PDF tessere, ricevute, check-in eventi QR
- Feed ICS/RSS/sitemap
- Vestiario: consegne e magazzino

---

## Comandi utili per l'agente

```bash
# Verifica locale
npm run typecheck
npm run test
npm run build

# Deploy manuale (se serve)
git push origin main

# Verifica deploy Appwrite
appwrite_appwrite_show --project_id=pedale-bellariese --site_id=6b229542000ef7fe56e7 --view=deployment

# Verifica salute
curl https://pedalebellariese.appwrite.network/api/health
# → {"backendConfigured":true,...}
```

---

## File chiave per orientarsi

| Area | File |
|------|------|
| Schema DB | `src/lib/appwrite/schema.ts` |
| Bootstrap | `src/lib/appwrite/bootstrap.ts` |
| Config deploy | `src/lib/deploy-config.ts` |
| Permessi | `src/lib/permissions.ts` |
| Azioni server | `src/app/actions.ts` |
| Notifiche | `src/lib/notifications.ts` |
| Messa in esercizio | `src/lib/setup-check.ts`, `src/app/gestione/messa-in-esercizio/page.tsx` |
| UI components | `src/components/ui.tsx` (BrandMark), `src/components/site/` |
| Palette | `tailwind.config.ts`, `src/app/globals.css` |
| Documentazione | `docs/STATUS.md`, `docs/ROADMAP.md`, `AGENTS.md` |

---

## Note operative

- **Stack gratuito**: Appwrite Cloud Free + Appwrite Sites Free + Brevo Free
- **Zero costi ricorrenti** — tutte le scelte rispettano i limiti Free
- **Portabilità**: tutto configurabile via env (`src/lib/deploy-config.ts`)
- **Nessun segreto nel repo** — `.env` gitignorato, chiavi solo in hosting
- **CI GitHub Actions** attivo su push/PR (typecheck, test, build)

---

**Stato deploy:** ✅ LIVE su `https://pedalebellariese.appwrite.network` (commit `7e0ee3e`)  
**Prossimo agente:** completare Fase 0 con il club → poi Fase 1 codice