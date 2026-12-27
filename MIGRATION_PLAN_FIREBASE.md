# Piano Migrazione Appwrite → Firebase

> **Documento storico di piano** (fase di migrazione). Lo stato corrente dell'architettura è in `docs/ARCHITECTURE.md` e le verifiche in `docs/STATUS.md`: nel frattempo lo storage è passato a un archivio compatibile S3 (Firebase Storage non è usato) e il cron usa GitHub Actions o Cloud Scheduler via API, non Firebase Functions.

## Obiettivo
Migrazione completa da Appwrite a Firebase (Auth + Firestore + Storage + Functions) mantenendo tutte le funzionalità esistenti, aggiungendo social login, e rimuovendo **tutto** il codice Appwrite.

---

## 1. Mappatura Architetturale

| Componente Appwrite | Componente Firebase | Note |
|---------------------|---------------------|------|
| Appwrite Auth | **Firebase Auth** | Email/password + Social (Google, GitHub, Apple, Microsoft) + MFA TOTP + Magic links |
| TablesDB (33 tabelle) | **Cloud Firestore** | Collezioni con security rules, indici compositi |
| Storage (bucket `files`) | **Firebase Storage** | Stesso bucket per documenti privati e media pubblici (via security rules) |
| Appwrite Functions (`tick`) | **Cloud Functions (Node.js 20)** | Cron via Cloud Scheduler + HTTP triggers |
| Appwrite Realtime | **Firestore Realtime** | `onSnapshot` listeners |
| Appwrite Webhooks | **Cloud Functions HTTPS endpoints** | Brevo, Telegram, cron |

---

## 2. Schema Firestore (33 Collezioni)

### Struttura Collezioni
```
settings/ (doc: "system")
roles/ (doc per ruolo)
role_permissions/ (subcollection di roles o collezione root)
user_roles/ (doc: userId, subcollection roles)
members/ (doc: memberId)
medical_certificates/ (doc: certId)
member_documents/ (doc: docId)
membership_types/ (doc: typeId)
memberships/ (doc: membershipId)
payments/ (doc: paymentId)
garments/ (doc: garmentId)
garment_variants/ (doc: variantId)
order_campaigns/ (doc: campaignId)
campaign_items/ (doc: itemId)
clothing_orders/ (doc: orderId)
order_items/ (doc: itemId)
events/ (doc: eventId)
event_registrations/ (doc: regId)
news_posts/ (doc: postId)
site_pages/ (doc: pageId)
sponsors/ (doc: sponsorId)
contact_messages/ (doc: msgId)
messages/ (doc: msgId)
message_deliveries/ (doc: deliveryId)
communication_templates/ (doc: templateId)
mailing_subscribers/ (doc: subscriberId)
telegram_links/ (doc: userId)
push_subscriptions/ (doc: subId)
notifications/ (doc: notifId)
reminder_dispatches/ (doc: dispatchId)
import_batches/ (doc: batchId)
rate_limits/ (doc: limitId)
audit_log/ (doc: logId)
```

### Campi Comuni (tutti i documenti)
- `id` (string) - ID documento Firestore
- `createdAt` (Timestamp)
- `updatedAt` (Timestamp)

### Indici Compositi Necessari
Vedere `firestore.indexes.json` generato.

---

## 3. Firebase Auth Configuration

### Provider Abilitati
- Email/Password ✅
- Google ✅
- GitHub ✅
- Apple ✅ (richiede Apple Developer Program)
- Microsoft ✅

### MFA
- TOTP (Authenticator apps) ✅
- Backup codes ✅
- SMS (opzionale, costi)

### Custom Claims per Ruoli
```javascript
// Dopo login, imposta custom claims
await admin.auth().setCustomUserClaims(uid, {
  roles: ["admin"], // o ["segreteria"], ["vestiario"], etc.
  permissions: ["members.read", "members.write", ...]
});
```

### Session Management
- Firebase ID tokens (JWT, 1h) + Refresh tokens
- Server-side: `admin.auth().verifyIdToken(token)`
- Client-side: `onAuthStateChanged` + `getIdToken()`

---

## 4. Security Rules (Firestore)

### Principi
- **Default deny**: tutte le letture/scritture negate salvo regole esplicite
- **Role-based**: controllo via `request.auth.token.roles` e `permissions`
- **Owner-based**: utenti leggono/scrivevano solo i propri documenti
- **Admin bypass**: ruolo `admin` ha accesso completo

### Esempi Regole Chiave
```javascript
// members: owner o staff con members.read
match /members/{memberId} {
  allow read: if isOwner(memberId) || hasPerm("members.read");
  allow write: if hasPerm("members.write");
}

// medical_certificates: owner o staff con certificates.verify
match /medical_certificates/{certId} {
  allow read: if isOwner(resource.data.member_id) || hasPerm("certificates.verify");
  allow create: if isOwner(member_id) || hasPerm("members.write");
  allow update: if hasPerm("certificates.verify");
}
```

---

## 5. Cloud Functions (Node.js 20)

### Funzioni da Migrare
| Appwrite Function | Firebase Function | Trigger |
|-------------------|-------------------|---------|
| `tick` (cron) | `runCron` | Cloud Scheduler (ogni 10 min) |
| Webhook Brevo | `brevoWebhook` | HTTPS POST |
| Webhook Telegram | `telegramWebhook` | HTTPS POST |
| Webhook cron esterno | `externalCron` | HTTPS POST + secret header |
| Push notifications | `sendPush` | Callable / HTTPS |

### Deploy
```bash
firebase deploy --only functions
```

---

## 6. Environment Variables (Nuove)

```env
# Firebase Client (pubblici - NEXT_PUBLIC_)
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=

# Firebase Admin (server-only - segreti)
FIREBASE_ADMIN_PROJECT_ID=
FIREBASE_ADMIN_CLIENT_EMAIL=
FIREBASE_ADMIN_PRIVATE_KEY=

# Firebase Config (server)
FIREBASE_STORAGE_BUCKET=

# External Services (invariati)
BREVO_API_KEY=
BREVO_WEBHOOK_SECRET=
TELEGRAM_BOT_TOKEN=
TELEGRAM_WEBHOOK_SECRET=
VAPID_PUBLIC_KEY=
VAPID_PRIVATE_KEY=
VAPID_SUBJECT=

# App
APP_URL=https://pedalebellariese.appwrite.network
CRON_SECRET=
```

---

## 7. File da Creare/Modificare

### Nuovi File (Firebase Core)
```
src/lib/firebase/
├── client.ts          # Firebase client SDK (browser)
├── admin.ts           # Firebase Admin SDK (server)
├── auth.ts            # Auth helpers (server + client)
├── firestore.ts       # Firestore helpers (server)
├── storage.ts         # Storage helpers (server)
├── functions.ts       # Cloud Functions helpers
├── security-rules.ts  # Type-safe security rules helpers
└── indexes.ts         # Indici compositi definiti in codice
```

### File da Riscrivere Completamente
```
src/lib/auth.ts                    → Nuovo auth Firebase
src/lib/appwrite/server.ts         → ELIMINATO
src/lib/appwrite/schema.ts         → ELIMINATO (→ firestore schema)
src/lib/appwrite/bootstrap.ts      → ELIMINATO (→ firebase-init script)
src/app/actions.ts                 → Riscritto con Firebase
src/lib/notifications.ts           → Aggiornato per Firebase
src/lib/reminders.ts               → Aggiornato per Firebase
src/lib/audit.ts                   → Aggiornato per Firebase
src/lib/import.ts                  → Aggiornato per Firebase
src/lib/gdpr.ts                    → Aggiornato per Firebase
src/lib/mfa.ts                     → Riscritto per Firebase Auth MFA
src/lib/rate-limit.ts              → Firestore-based
src/lib/services-sync.ts           → Firebase webhooks
src/lib/webhook-sync.ts            → Firebase webhooks
src/lib/brevo.ts                   → Invariato (usa Firebase Functions)
src/lib/setup-check.ts             → Riscritto per Firebase
src/lib/setup.ts                   → Riscritto per Firebase
src/lib/deploy-config.ts           → Semplificato (solo Firebase)
```

### API Routes da Aggiornare
```
src/app/api/cron/run/route.ts              → Cloud Function + Scheduler
src/app/api/webhooks/brevo/route.ts        → Cloud Function
src/app/api/telegram/webhook/route.ts      → Cloud Function
src/app/api/documents/route.ts             → Firebase Storage signed URLs
src/app/api/export/socio/route.ts          → Firestore export
src/app/api/export/completo/route.ts       → Firestore export
src/app/api/import/template/route.ts       → Invariato
src/app/api/mailing/conferma/route.ts      → Invariato
src/app/api/push/subscribe/route.ts        → Firebase Messaging
src/app/api/csp-report/route.ts            → Invariato
src/app/api/health/route.ts                → Firebase health check
```

### Pagine da Aggiornare (Auth + Data Fetching)
Tutte le pagine in `src/app/(auth)/`, `src/app/area/`, `src/app/gestione/`, `src/app/(sito)/` che usano `getSessionUser`, `requireStaffPage`, `requireMemberPage`, `listRows`, `createRow`, etc.

---

## 8. Dipendenze package.json

### Rimuovere
```json
"node-appwrite": "^13.x"
```

### Aggiungere
```json
"firebase": "^10.x",           // Client SDK
"firebase-admin": "^12.x",     // Admin SDK
"firebase-functions": "^4.x",  // Cloud Functions SDK
```

---

## 9. Ordine di Esecuzione

1. **Setup Firebase Project** (console.firebase.google.com)
2. **Create migration plan** ✅ (questo documento)
3. **Install Firebase SDKs** + remove node-appwrite
4. **Create Firebase config files** (client.ts, admin.ts, auth.ts, firestore.ts, storage.ts)
5. **Migrate schema** → Firestore collections + security rules + indexes
6. **Migrate auth system** → Firebase Auth + custom claims + MFA
7. **Migrate storage** → Firebase Storage + security rules
8. **Migrate server actions** (actions.ts) → Firebase equivalents
9. **Migrate API routes** → Cloud Functions + HTTPS endpoints
10. **Migrate all lib files** (notifications, reminders, audit, import, gdpr, mfa, rate-limit, etc.)
10. **Migrate all pages** (auth, area, gestione, sito)
11. **Update environment variables**
12. **Update documentation** (STATUS.md, ROADMAP.md, DATA_MODEL.md, AGENTS.md)
13. **Remove all Appwrite code** (src/lib/appwrite/, references)
14. **Run typecheck + build + tests**
15. **Deploy to Firebase Hosting** (or keep Appwrite Sites temporarily)
16. **Push to GitHub**

---

## 10. Testing Checklist

- [ ] Registrazione email/password
- [ ] Login social (Google, GitHub, Apple, Microsoft)
- [ ] MFA TOTP setup + verifica + recovery codes
- [ ] Password reset flow
- [ ] Email verification flow
- [ ] Area socio: profilo, certificati, vestiario, eventi, preferenze
- [ ] Gestione: soci, certificati, tesseramenti, vestiario, eventi, comunicazioni, mailing, contenuti, sponsor, import, utenti, impostazioni, messa in esercizio, audit
- [ ] Sito pubblico: home, news, eventi, vestiario, club, contatti, diventa socio
- [ ] Upload/download documenti (privati e pubblici)
- [ ] Notifiche (email, Telegram, push, in-app)
- [ ] Promemoria automatici (cron)
- [ ] GDPR export + anonimizzazione
- [ ] Rate limiting
- [ ] Audit log
- [ ] Webhook Brevo + Telegram
- [ ] Build production + deploy

---

## 11. Rollback Plan

Se migrazione fallisce:
1. `git revert` al commit pre-migrazione
2. Ripristino variabili ambiente Appwrite
3. Deploy su Appwrite Sites

---

## 12. Note Critiche

- **Nessun codice Appwrite deve rimanere** nel repo finale
- **Social login** deve funzionare out-of-the-box
- **MFA TOTP** deve essere equivalente a Appwrite
- **Cron** via Cloud Scheduler (non più Function Appwrite)
- **Costi**: Piano Spark Firebase gratuito per sempre (limiti generosi)
- **Regione**: europe-west1 (Francoforte) per GDPR