import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { getSetting } from "@/lib/data";
import { isDataConfigured } from "@/lib/data/bootstrap";
import { DEFAULT_EMAIL, DEFAULT_REMINDERS, DEFAULT_SITE, DEFAULT_TELEGRAM, type SiteSettings } from "@/lib/defaults";
import { getSystemConfig, isEmailConfigured, isTelegramConfigured } from "@/lib/notifications";
import {
  deployFunctionAction,
  deployRulesAction,
  refreshTickFunctionAction,
  rotateBrevoWebhookSecretAction,
  rotateCronSecretAction,
  rotateTelegramWebhookSecretAction,
  runCronNowAction,
  saveSettingsAction,
  setupTelegramAction,
  syncServicesAction,
} from "@/app/actions";
import { formatDateTime, todayInRome } from "@/lib/utils";
import { formatReceiptNumber, normalizeReceiptNumbering } from "@/lib/receipt-numbering";
import { describeCronSchedule, getCronSchedule } from "@/lib/deploy-config";
import { collectServicesReport, type ServicesReport } from "@/lib/services-sync";
import { SERVICE_STATE_LABEL, type ServiceItem } from "@/lib/services-check";
import { getStorageConfiguration } from "@/lib/storage-config";
import { getBaseUrl } from "@/lib/utils";
import { BackupRestoreWizard } from "@/components/client/BackupRestoreWizard";
import { ActionsMenu } from "@/components/client/ActionsMenu";
import { BACKUP_EXCLUDED, BACKUP_INCLUDED, normalizeBackupFrequency } from "@/lib/backup";
import { normalizeStripeSettings, stripeAvailability, stripeEnvConfig } from "@/lib/stripe";
import { normalizeStaffDigestSettings, STAFF_DIGEST_WEEKDAYS } from "@/lib/staff-digest";
import { normalizeExpenseDigestSettings } from "@/lib/expense-digest";
import { normalizeAnnualBalanceDigestSettings } from "@/lib/annual-balance-digest";
import { normalizePublicBalanceSettings } from "@/lib/public-balance";
import { normalizeIdentitySettings, smsProviderConfigured } from "@/lib/identity-validation";

export const dynamic = "force-dynamic";

export const metadata = { title: "Impostazioni" };

function backupSize(bytes: number): string {
  const value = Number(bytes || 0);
  if (value <= 0) return "—";
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (value >= 1024) return `${Math.round(value / 1024)} kB`;
  return `${value} B`;
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireStaffPage("settings.manage");
  const canSystem = session.isAdmin || session.permissions.includes("system.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const msg = typeof sp.msg === "string" ? sp.msg : "";
  const [siteRaw, emailRaw, telegramRaw, remindersRaw, backupRaw, receiptsRaw, stripeRaw, identityRaw, system] = await Promise.all([
    getSetting<any>("site", {}),
    getSetting<any>("email", {}),
    getSetting<any>("telegram", {}),
    getSetting<any>("reminders", {}),
    getSetting<any>("backup", {}),
    getSetting<any>("receipts", {}),
    getSetting<any>("stripe", {}),
    getSetting<any>("identity", {}),
    getSystemConfig().catch(() => ({})),
  ]);
  const site: SiteSettings = { ...DEFAULT_SITE, ...(siteRaw || {}) };
  const publicBalance = normalizePublicBalanceSettings(site);
  const email = { ...DEFAULT_EMAIL, ...(emailRaw || {}) };
  const telegram = { ...DEFAULT_TELEGRAM, ...(telegramRaw || {}) };
  const reminders = { ...DEFAULT_REMINDERS, ...(remindersRaw || {}) };
  const staffDigest = normalizeStaffDigestSettings({
    staff_digest_frequency: reminders.staff_digest_frequency,
    staff_digest_day: reminders.staff_digest_day,
  });
  const expenseDigest = normalizeExpenseDigestSettings({
    expense_monthly_digest: reminders.expense_monthly_digest,
  });
  const annualBalanceDigest = normalizeAnnualBalanceDigestSettings({
    annual_balance_digest: reminders.annual_balance_digest,
  });
  const receipts = normalizeReceiptNumbering(receiptsRaw || {});
  const receiptExample = formatReceiptNumber(receipts, todayInRome().slice(0, 4), receipts.startNumber);
  const stripe = normalizeStripeSettings(stripeRaw || {});
  const stripeStatus = stripeAvailability(stripe, stripeEnvConfig(process.env));
  const identity = normalizeIdentitySettings(identityRaw);
  const smsConfigured = smsProviderConfigured();
  const appUrl = (process.env.APP_URL || (await getBaseUrl())).replace(/\/+$/, "");
  const configured = isDataConfigured();
  const storageConfigured = Boolean(getStorageConfiguration().config);
  const brevo = isEmailConfigured();
  const tgToken = isTelegramConfigured();
  const fromEmail = Boolean(email.from_email);
  const cronStatus = String(system.cron_function_status || system.tick_function_status || "");
  const githubCronAt = String(system.github_cron_at || "");
  const functionStatus = cronStatus || (githubCronAt ? `GitHub Actions ultimo ciclo ${formatDateTime(githubCronAt)}` : system.cron_deploy_hash ? "deploy_in_corso" : "in attesa primo ciclo GitHub Actions");
  const rotated: Record<string, string | undefined> =
    system.secrets_rotated_at && typeof system.secrets_rotated_at === "object" ? system.secrets_rotated_at : {};
  const cronSecret = Boolean(system.cron_secret);
  const telegramSecret = Boolean(system.telegram_webhook_secret);
  const emailWebhookSecret = Boolean(system.sendgrid_webhook_secret || system.brevo_webhook_secret);
  const vapidKey = Boolean(system.vapid_public_key && system.vapid_private_key);
  const rulesStatus = String(system.rules_status || "");
  const rulesDeployedAt = String(system.rules_deployed_at || "");
  const rulesError = String(system.rules_error || "");
  const backupFrequency = normalizeBackupFrequency(backupRaw?.frequency);
  const lastBackupAt = String(system.last_backup_at || "");
  const lastBackupSource = String(system.last_backup_source || "");
  const lastBackupStatus = String(system.last_backup_status || "");
  const lastBackupError = String(system.last_backup_error || "");
  const lastBackupKey = String(system.last_backup_key || "");
  const lastBackupName = String(system.last_backup_name || "");
  const lastBackupSize = Number(system.last_backup_size || 0);
  const lastBackupDocuments = Number(system.last_backup_documents || 0);
  const lastBackupFiles = Number(system.last_backup_files || 0);
  const verify = sp.verifica === "1";
  const services: ServicesReport | null = verify && configured ? await collectServicesReport().catch(() => null) : null;
  const stateTone = (state: ServiceItem["state"]) =>
    state === "allineato" ? "ok" : state === "non_configurato" ? "neutral" : state === "errore" ? "danger" : "warn";

  return (
    <div>
      <PageHeader
        kicker="Configurazione"
        title="Impostazioni."
        intro="Testi e contatti del sito, mittente email, Telegram, promemoria e stato del sistema. Ogni sezione si salva in modo indipendente."
        actions={
          <>
            <a href="#promemoria" className="btn-primary btn-sm">Promemoria</a>
            <ActionsMenu label="Vai a">
              <a href="#sistema" className="actions-menu-item">Sistema</a>
              <a href="#stripe" className="actions-menu-item">Stripe</a>
              <a href="#promemoria" className="actions-menu-item">Promemoria</a>
            </ActionsMenu>
          </>
        }
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "salvato" ? <Notice tone="ok" className="mb-6">Impostazioni salvate.</Notice> : null}
      {ok === "cron" || ok === "function" || ok === "telegram" ? <Notice tone="ok" className="mb-6">{msg || "Operazione completata."}</Notice> : null}
      {ok === "segreto" ? <Notice tone="ok" className="mb-6">{msg || "Segreto rigenerato."}</Notice> : null}
      {ok === "servizi" ? <Notice tone="ok" className="mb-6">{msg || "Servizi allineati."}</Notice> : null}
      {ok === "regole" ? <Notice tone="ok" className="mb-6">{msg || "Regole e indici distribuiti."}</Notice> : null}

      {canSystem ? <section id="sistema" className="card mb-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="kicker mb-1">Sistema</div>
            <h2 className="panel-title">Collegamenti e scheduler</h2>
          </div>
          <Badge tone={configured ? "ok" : "warn"}>{configured ? "Supabase collegato" : "Supabase non configurato"}</Badge>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[
            ["Backend Supabase", configured, configured ? "Project ID e credenziali presenti" : "Inserisci credenziali Supabase"],
            ["Archivio file (S3)", storageConfigured, storageConfigured ? "Credenziali e bucket configurati" : "Configura S3_* nell'hosting"],
            ["Email (Brevo)", brevo && fromEmail, !brevo ? "Manca BREVO_API_KEY" : !fromEmail ? "Manca il mittente" : email.from_email],
            ["Telegram", tgToken, tgToken ? "Token bot presente" : "Manca TELEGRAM_BOT_TOKEN"],
            ["URL pubblico", Boolean(appUrl), appUrl || "Imposta APP_URL per cron e link email"],
          ].map(([label, good, hint]) => (
            <div key={label as string} className="rounded-xl border border-nero/10 bg-paper/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">{label as string}</span>
                <Badge tone={good ? "ok" : "warn"}>{good ? "OK" : "Da fare"}</Badge>
              </div>
              <div className="mt-2 break-all text-xs text-nero/60">{hint as string}</div>
            </div>
          ))}
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-3">
          <div className="rounded-xl border border-nero/10 bg-paper/60 p-4">
            <div className="eyebrow mb-2">Scheduler</div>
            <div className="text-sm font-semibold">Cron GitHub Actions / scheduler</div>
            <div className="mt-1 text-xs text-nero/65">Stato: <strong>{functionStatus}</strong> · cron {describeCronSchedule(getCronSchedule())} verso <code className="break-all">/api/cron/run</code></div>
            <div className="mt-1 text-xs text-nero/65">Ultimo ciclo cron registrato: {githubCronAt ? formatDateTime(githubCronAt) : "—"} · Ultimo bootstrap schema: {system.last_bootstrap_at ? formatDateTime(system.last_bootstrap_at) : "—"}</div>
            {system.cron_deploy_error || system.tick_function_error ? <div className="mt-2 rounded-lg bg-cyano/10 px-3 py-2 text-xs text-cyano-dark">{String(system.cron_deploy_error || system.tick_function_error)}</div> : null}
            <div className="mt-4 flex flex-wrap gap-2">
              <form action={runCronNowAction}><SubmitButton variant="primary" className="btn-sm"><Icon name="clock" /> Esegui ciclo ora</SubmitButton></form>
              <form action={deployFunctionAction}><SubmitButton variant="outline" className="btn-sm"><Icon name="upload" /> Distribuisci / aggiorna cron</SubmitButton></form>
              <form action={refreshTickFunctionAction}><SubmitButton variant="outline" className="btn-sm"><Icon name="check" /> Aggiorna stato cron</SubmitButton></form>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-nero/65">Il cron elabora code di invio, promemoria di scadenze, apertura/chiusura campagne, digest compleanni, digest settimanale staff, riepilogo mensile spese, bilancio annuale, pulizia dei file import, contatori scaduti e backup pianificato. La pianificazione è il workflow gratuito GitHub Actions cron.yml; in mancanza, usa «Esegui ciclo ora» manualmente.</p>
          </div>
          <div className="rounded-xl border border-nero/10 bg-paper/60 p-4">
            <div className="eyebrow mb-2">Webhook Telegram</div>
            <div className="break-all text-xs text-nero/60">{appUrl ? `${appUrl}/api/telegram/webhook` : "Imposta APP_URL per ottenere l'URL del webhook"}</div>
            <div className="mt-1 text-xs text-nero/65">Segreto webhook: {telegramSecret ? "generato" : "mancante"} · chiave VAPID push: {vapidKey ? "generata" : "mancante"}</div>
            <form action={setupTelegramAction} className="mt-4">
              <button type="submit" className="btn-outline btn-sm" disabled={!tgToken}><Icon name="send" /> Attiva / verifica webhook Telegram</button>
            </form>
            <p className="mt-3 text-xs leading-relaxed text-nero/65">Dopo aver collegato il bot, imposta qui sotto il canale (se vuoi i broadcast) e aggiungi il bot come amministratore del canale. I soci collegano il proprio Telegram da Area soci → Preferenze.</p>
          </div>
          <div className="rounded-xl border border-nero/10 bg-paper/60 p-4">
            <div className="eyebrow mb-2">Webhook email</div>
            <div className="break-all text-xs text-nero/60">{appUrl && emailWebhookSecret ? `${appUrl}/api/webhooks/brevo?token=••••••••` : "Imposta APP_URL e completa il bootstrap per ottenere l'URL del webhook"}</div>
            <div className="mt-1 text-xs text-nero/65">Segreto webhook: {emailWebhookSecret ? "generato" : "mancante"}</div>
            <p className="mt-3 text-xs leading-relaxed text-nero/65">Con <code>BREVO_API_KEY</code> impostata il webhook eventi viene creato o aggiornato da solo in Brevo (rimbalzi, spam, disiscrizioni). Il token non viene mai mostrato: usa «Allinea tutti i servizi» per aggiornare il webhook via API.</p>
          </div>
        </div>

        <div id="regole" className="mt-6 rounded-xl border border-nero/10 bg-paper/60 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="eyebrow mb-1">Regole di sicurezza e indici</div>
              <div className="text-sm font-semibold">Regole database e indici; file gestiti dall&apos;archivio S3 lato server</div>
            </div>
            <Badge tone={rulesStatus === "active" ? "ok" : rulesStatus === "error" ? "danger" : "warn"}>
              {rulesStatus === "active" ? "Distribuite" : rulesStatus === "error" ? "Errore" : "Mai distribuite da qui"}
            </Badge>
          </div>
          <p className="mb-3 text-xs leading-relaxed text-nero/65">
            «Distribuisci regole e indici» invia a Supabase <code>supabase/migrations (RLS)</code> e gli indici mancanti di
            <code className="mx-1">supabase/migrations (indici)</code> usando le credenziali Admin: è lo stesso deploy di
            <code className="mx-1">supabase deploy --only supabase/migrations (RLS),database:indexes</code>, senza passare da GitHub.
            Il service account deve avere il ruolo <strong>Supabase Rules Admin</strong> (e <strong>Cloud Datastore Index Admin</strong> per gli indici), oppure <strong>Supabase Admin</strong> che copre entrambi. L&apos;archivio file non usa regole Supabase Storage.
          </p>
          <div className="mb-3 text-xs text-nero/65">
            Ultima distribuzione da qui: {rulesDeployedAt ? formatDateTime(rulesDeployedAt) : "—"} · verifica delle regole attive: Gestione → Messa in esercizio.
          </div>
          {rulesError ? <div className="mb-3 rounded-lg bg-cyano/10 px-3 py-2 text-xs text-cyano-dark">{rulesError}</div> : null}
          <form action={deployRulesAction}>
            <button type="submit" className="btn-outline btn-sm" disabled={!configured}><Icon name="shield" /> Distribuisci regole e indici</button>
          </form>
        </div>

        <div id="allineamento" className="mt-6 rounded-xl border border-nero/10 bg-paper/60 p-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="eyebrow mb-1">Allineamento servizi</div>
              <div className="text-sm font-semibold">Sito, Supabase, cron, Telegram ed email con gli stessi segreti</div>
            </div>
            {services ? (
              <Badge tone={services.summary.done ? "ok" : services.summary.errori ? "danger" : "warn"}>
                {services.summary.done ? "Tutto allineato" : `${services.summary.daAllineare} da allineare · ${services.summary.errori} errori`}
              </Badge>
            ) : (
              <Badge tone="neutral">Verifica non eseguita</Badge>
            )}
          </div>
          <p className="mb-4 text-xs leading-relaxed text-nero/65">
            «Allinea tutti i servizi» rigenera i segreti mancanti, ridistribuisce il job cron, reimposta il webhook Telegram e crea o aggiorna il webhook email via API. Serve confermare scrivendo <strong>RIGENERA</strong>. La verifica interroga i servizi reali e non modifica nulla.
          </p>
          {services ? (
            <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {services.items.map((item) => (
                <div key={item.id} className="rounded-lg border border-nero/10 bg-cream/60 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">{item.title}</span>
                    <Badge tone={stateTone(item.state)}>{SERVICE_STATE_LABEL[item.state]}</Badge>
                  </div>
                  <div className="mt-2 text-xs leading-relaxed text-nero/60">{item.detail}</div>
                  {item.hint ? <div className="mt-1 text-xs leading-relaxed text-nero/65">{item.hint}</div> : null}
                </div>
              ))}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <form action={syncServicesAction} className="flex flex-wrap items-center gap-2">
              <input name="confirm" className="input max-w-[180px]" placeholder="Scrivi RIGENERA" autoComplete="off" />
              <button type="submit" className="btn-primary btn-sm" disabled={!configured}><Icon name="shield" /> Allinea tutti i servizi</button>
            </form>
            <a href="/gestione/impostazioni?verifica=1#allineamento" className="btn-outline btn-sm"><Icon name="check" /> Verifica ora</a>
            {verify ? <a href="/gestione/impostazioni#allineamento" className="btn-outline btn-sm">Nascondi verifica</a> : null}
          </div>
          {services ? (
            <div className="mt-3 text-xs text-nero/65">
              Ultima verifica: {formatDateTime(services.checkedAt)} · APP_URL: {services.appUrl || "non impostato"}
            </div>
          ) : null}
        </div>

        <div id="segreti" className="mt-6 rounded-xl border border-nero/10 bg-paper/60 p-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="eyebrow mb-1">Segreti di sistema</div>
              <div className="text-sm font-semibold">Rigenerazione dei token interni</div>
            </div>
            <Badge tone="warn">Operazione irreversibile</Badge>
          </div>
          <p className="mb-4 text-xs leading-relaxed text-nero/65">
            Ogni rigenerazione sostituisce il segreto in <code>settings/system</code>. Per confermare scrivi <strong>RIGENERA</strong> nel campo di testo.
          </p>
          <div className="grid gap-4 lg:grid-cols-3">
            {[
              {
                key: "cron",
                label: "Segreto cron",
                value: cronSecret,
                warning: "Il job Cron GitHub Actions / scheduler viene ricreato; i link di disiscrizione già inviati restano validi.",
                action: rotateCronSecretAction,
              },
              {
                key: "telegram_webhook",
                label: "Webhook Telegram",
                value: telegramSecret,
                warning: "Il webhook viene riconfigurato automaticamente; se il token bot non è impostato va rifatto a mano.",
                action: rotateTelegramWebhookSecretAction,
              },
              {
                key: "brevo_webhook",
                label: "Webhook email",
                value: emailWebhookSecret,
                warning: "L'URL viene aggiornato automaticamente via API Brevo; il valore non viene mai mostrato.",
                action: rotateBrevoWebhookSecretAction,
              },
            ].map((item) => (
              <div key={item.key} className="rounded-lg border border-nero/10 bg-cream/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">{item.label}</span>
                  <Badge tone={item.value ? "ok" : "warn"}>{item.value ? "generato" : "mancante"}</Badge>
                </div>
                <div className="mt-2 text-xs text-nero/65">
                  Ultima rotazione: {rotated[item.key] ? formatDateTime(rotated[item.key]) : "mai"}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-nero/65">{item.warning}</p>
                {item.key === "cron" && item.value ? (
                  <p className="mt-2 text-xs leading-relaxed text-nero/65">Valore mai mostrato. GitHub Actions deve avere lo stesso <code>CRON_SECRET</code> nelle Actions secrets; se ruoti qui, aggiorna quel secret con il nuovo valore gestito fuori dal gestionale.</p>
                ) : null}
                <form action={item.action} className="mt-3 flex flex-col gap-2">
                  <input name="confirm" className="input" placeholder="Scrivi RIGENERA" autoComplete="off" />
                  <SubmitButton variant="outline" className="btn-sm"><Icon name="shield" /> Rigenera</SubmitButton>
                </form>
              </div>
            ))}
          </div>
          <div className="mt-4 rounded-lg border border-dashed border-nero/15 px-3 py-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">Chiavi push VAPID</span>
              <Badge tone={vapidKey ? "ok" : "warn"}>{vapidKey ? "generata" : "mancante"}</Badge>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-nero/65">
              Solo lettura: la rotazione invaliderebbe tutte le sottoscrizioni push dei soci. Si fa solo su un progetto nuovo, rigenerando le chiavi dal bootstrap.
            </p>
          </div>
        </div>

        <div id="backup" className="mt-6 rounded-xl border border-nero/10 bg-paper/60 p-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="eyebrow mb-1">Backup completo</div>
              <div className="text-sm font-semibold">Dati del club, file del bucket e ripristino guidato</div>
            </div>
            <Badge tone={lastBackupAt ? "ok" : "warn"}>{lastBackupAt ? `Backup ${lastBackupSource||"registrato"} ${formatDateTime(lastBackupAt)}` : "Nessun backup registrato"}</Badge>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-nero/10 bg-cream/60 p-3">
              <div className="text-xs text-nero/70">
                Ultimo backup riuscito: <strong>{lastBackupAt ? formatDateTime(lastBackupAt) : "mai"}</strong>
                {lastBackupSource ? ` (${lastBackupSource})` : ""}
              </div>
              {lastBackupAt ? (
                <div className="mt-1 text-xs text-nero/65">
                  {lastBackupName ? <code className="break-all">{lastBackupName}</code> : null}
                  {lastBackupSize ? ` · ${backupSize(lastBackupSize)}` : ""}
                  {lastBackupDocuments ? ` · ${lastBackupDocuments} documenti` : ""}
                  {lastBackupFiles ? ` · ${lastBackupFiles} file` : ""}
                </div>
              ) : null}
              {lastBackupStatus === "errore" ? (
                <div className="mt-2 rounded-lg bg-cyano/10 px-3 py-2 text-xs text-cyano-dark">
                  Ultimo tentativo non riuscito{lastBackupError ? `: ${lastBackupError}` : ""}
                </div>
              ) : null}
              <div className="mt-4 flex flex-wrap gap-2">
                <a href="/api/backup" className="btn-primary btn-sm"><Icon name="download" /> Scarica backup completo</a>
                {lastBackupKey ? (
                  <a href="/api/backup?ultimo=1" className="btn-outline btn-sm"><Icon name="download" /> Scarica ultimo backup pianificato</a>
                ) : null}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-nero/65">
                Il download prepara un nuovo ZIP (dati, file del bucket e manifest) e aggiorna la data dell&apos;ultimo backup riuscito.
              </p>
            </div>
            <div className="rounded-lg border border-nero/10 bg-cream/60 p-3">
              <form action={saveSettingsAction} className="flex flex-wrap items-end gap-3">
                <input type="hidden" name="section" value="backup" />
                <div className="min-w-[180px] flex-1">
                  <label htmlFor="f-backup-frequency" className="label">Backup pianificato con il cron</label>
                  <select id="f-backup-frequency" name="frequency" defaultValue={backupFrequency} className="input">
                    <option value="off">Disattivato</option>
                    <option value="daily">Ogni giorno</option>
                    <option value="weekly">Ogni settimana</option>
                  </select>
                </div>
                <SubmitButton variant="outline" className="btn-sm"><Icon name="check" /> Salva pianificazione</SubmitButton>
              </form>
              <p className="mt-2 text-xs leading-relaxed text-nero/65">
                Il cron di <code>/api/cron/run</code> salva i backup pianificati nel bucket in <code>backups/</code> e conserva gli ultimi 7 archivi.
                Per una copia fuori dal provider, scarica periodicamente il backup da qui.
              </p>
            </div>
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-nero/10 bg-cream/60 p-3">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">Cosa contiene</div>
              <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-nero/70">
                {BACKUP_INCLUDED.map((text) => <li key={text}>{text}</li>)}
              </ul>
            </div>
            <div className="rounded-lg border border-nero/10 bg-cream/60 p-3">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">Cosa non è incluso</div>
              <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-nero/70">
                {BACKUP_EXCLUDED.map((text) => <li key={text}>{text}</li>)}
              </ul>
            </div>
          </div>
          <BackupRestoreWizard />
        </div>
      </section> : null}


      <section id="identita" className="card mb-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div><div className="kicker mb-1">Sicurezza soci</div><h2 className="panel-title">Verifica email, cellulare e identità</h2></div>
          <Badge tone={smsConfigured ? "ok" : "neutral"}>{smsConfigured ? "Provider SMS configurato" : "SMS non configurato"}</Badge>
        </div>
        <p className="mb-4 text-sm leading-relaxed text-nero/65">Invito personale e verifica email provano il possesso mailbox. Collegamento a scheda esistente richiede identità forte (CF oppure tessera+data nascita) e approvazione staff se email diversa/registrazione libera. Senza SMS, codice via Telegram collegato o email verificata conferma il canale ma non prova da solo la proprietà del numero. {identity.sms_cost_note}</p>
        <form action={saveSettingsAction} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="section" value="identity" />
          <div><label className="label" htmlFor="identity-phone-mode">Verifica cellulare</label><select id="identity-phone-mode" name="phone_verification_mode" defaultValue={identity.phone_verification_mode} className="input"><option value="off">Disattivata</option><option value="optional">Facoltativa</option><option value="required">Obbligatoria per attivazione/collegamento</option></select></div>
          <div><label className="label" htmlFor="identity-sms-note">Nota costi SMS</label><input id="identity-sms-note" name="sms_cost_note" defaultValue={identity.sms_cost_note} className="input" /></div>
          <div className="sm:col-span-2"><SubmitButton variant="primary" className="btn-sm"><Icon name="check" /> Salva verifica identità</SubmitButton></div>
        </form>
      </section>
      <div className="grid gap-8 xl:grid-cols-[1.05fr_0.95fr]">
        <section className="card">
          <div className="mb-5">
            <div className="kicker mb-1">Sito pubblico</div>
            <h2 className="panel-title">Testi, contatti e pagamenti</h2>
          </div>
          <form action={saveSettingsAction} className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="section" value="site" />
            <div>
              <label htmlFor="f-club-name" className="label">Nome del club</label>
              <input id="f-club-name" name="club_name" defaultValue={site.club_name} className="input" />
            </div>
            <div>
              <label htmlFor="f-city" className="label">Città / sede</label>
              <input id="f-city" name="city" defaultValue={site.city} className="input" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="f-tagline" className="label">Tagline</label>
              <input id="f-tagline" name="tagline" defaultValue={site.tagline} className="input" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="f-hero-kicker" className="label">Kicker home</label>
              <input id="f-hero-kicker" name="hero_kicker" defaultValue={site.hero_kicker} className="input" />
            </div>
            <div>
              <label htmlFor="f-hero-title" className="label">Titolo home</label>
              <input id="f-hero-title" name="hero_title" defaultValue={site.hero_title} className="input" />
            </div>
            <div>
              <label htmlFor="f-founded-year" className="label">Anno fondazione</label>
              <input id="f-founded-year" name="founded_year" defaultValue={site.founded_year} className="input" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="f-hero-text" className="label">Testo introduttivo home</label>
              <textarea id="f-hero-text" name="hero_text" defaultValue={site.hero_text} className="textarea" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="f-about-short" className="label">Presentazione breve (footer)</label>
              <textarea id="f-about-short" name="about_short" defaultValue={site.about_short} className="textarea" />
            </div>
            <div>
              <label htmlFor="f-email" className="label">Email del club</label>
              <input id="f-email" name="email" type="email" defaultValue={site.email} className="input" />
            </div>
            <div>
              <label htmlFor="f-phone" className="label">Telefono</label>
              <input id="f-phone" name="phone" defaultValue={site.phone} className="input" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="f-address" className="label">Indirizzo / sede</label>
              <input id="f-address" name="address" defaultValue={site.address} className="input" />
            </div>
            <div>
              <label htmlFor="f-weekly-ride" className="label">Uscita fissa</label>
              <input id="f-weekly-ride" name="weekly_ride" defaultValue={site.weekly_ride} className="input" />
            </div>
            <div>
              <label htmlFor="f-newsletter-text" className="label">Testo newsletter</label>
              <input id="f-newsletter-text" name="newsletter_text" defaultValue={site.newsletter_text} className="input" />
            </div>
            <div>
              <label htmlFor="f-instagram" className="label">Instagram URL</label>
              <input id="f-instagram" name="instagram" defaultValue={site.instagram} className="input" />
            </div>
            <div>
              <label htmlFor="f-facebook" className="label">Facebook URL</label>
              <input id="f-facebook" name="facebook" defaultValue={site.facebook} className="input" />
            </div>
            <div>
              <label htmlFor="f-strava" className="label">Strava URL</label>
              <input id="f-strava" name="strava" defaultValue={site.strava} className="input" />
            </div>
            <div>
              <label htmlFor="f-youtube" className="label">YouTube URL</label>
              <input id="f-youtube" name="youtube" defaultValue={site.youtube} className="input" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="f-membership-note" className="label">Nota tesseramento</label>
              <input id="f-membership-note" name="membership_note" defaultValue={site.membership_note} className="input" />
            </div>
            <div>
              <label htmlFor="f-iban" className="label">IBAN</label>
              <input id="f-iban" name="iban" defaultValue={site.iban} className="input" />
            </div>
            <div>
              <label htmlFor="f-iban-holder" className="label">Intestatario IBAN</label>
              <input id="f-iban-holder" name="iban_holder" defaultValue={site.iban_holder} className="input" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="f-payment-instructions" className="label">Istruzioni pagamenti</label>
              <textarea id="f-payment-instructions" name="payment_instructions" defaultValue={site.payment_instructions} className="textarea" />
            </div>
            <div className="rounded-xl border border-nero/10 bg-paper/60 p-4 sm:col-span-2">
              <div className="eyebrow mb-2">Rendiconto pubblico</div>
              <label className="flex items-start gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  name="public_balance_enabled"
                  defaultChecked={publicBalance.enabled}
                  className="checkbox mt-0.5"
                />
                <span>Abilita la pagina pubblica «Rendiconto annuale» (/trasparenza) e il link nel footer del sito</span>
              </label>
              <p className="mt-2 text-xs leading-relaxed text-nero/65">
                Quando è attiva, la pagina <code>/trasparenza</code> mostra incassi, spese, saldo e spese per categoria
                dell&apos;anno scelto, senza dati personali dei soci. Se non ci sono dati o l&apos;opzione è spenta mostra
                «Rendiconto non disponibile».
              </p>
              <div className="mt-3">
                <label htmlFor="f-public-balance-note" className="label">Nota del club (facoltativa)</label>
                <textarea
                  id="f-public-balance-note"
                  name="public_balance_note"
                  rows={2}
                  defaultValue={publicBalance.note}
                  placeholder="Es. Documento riepilogativo approvato dall'assemblea dei soci."
                  className="textarea"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <SubmitButton variant="primary">Salva impostazioni sito <Icon name="check" /></SubmitButton>
            </div>
          </form>
        </section>

        <div className="space-y-8">
          <section id="email" className="card">
            <div className="mb-5">
              <div className="kicker mb-1">Email</div>
              <h2 className="panel-title">Mittente e risposta</h2>
            </div>
            <form action={saveSettingsAction} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="section" value="email" />
              <div>
                <label htmlFor="f-from-email" className="label">Email mittente *</label>
                <input id="f-from-email" name="from_email" type="email" defaultValue={email.from_email} className="input" placeholder="nome@tuodominio.it" />
                <p className="hint">Deve essere verificata in Brevo.</p>
              </div>
              <div>
                <label htmlFor="f-from-name" className="label">Nome mittente</label>
                <input id="f-from-name" name="from_name" defaultValue={email.from_name} className="input" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="f-reply-to" className="label">Reply-to (facoltativa)</label>
                <input id="f-reply-to" name="reply_to" type="email" defaultValue={email.reply_to} className="input" />
              </div>
              <div className="sm:col-span-2">
                <SubmitButton variant="primary" className="btn-sm">Salva email <Icon name="check" /></SubmitButton>
              </div>
            </form>
          </section>

          <section id="telegram" className="card">
            <div className="mb-5">
              <div className="kicker mb-1">Telegram</div>
              <h2 className="panel-title">Canale del club</h2>
            </div>
            <form action={saveSettingsAction} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="section" value="telegram" />
              <div>
                <label htmlFor="f-channel-id" className="label">ID canale (es. -100…)</label>
                <input id="f-channel-id" name="channel_id" defaultValue={telegram.channel_id} className="input" />
              </div>
              <div>
                <label htmlFor="f-channel-name" className="label">Nome canale</label>
                <input id="f-channel-name" name="channel_name" defaultValue={telegram.channel_name} className="input" />
              </div>
              <div className="sm:col-span-2">
                <SubmitButton variant="primary" className="btn-sm">Salva Telegram <Icon name="check" /></SubmitButton>
              </div>
            </form>
            <p className="mt-3 text-xs leading-relaxed text-nero/65">Per broadcast sul canale: crea il canale, aggiungi il bot come amministratore e inserisci qui l'ID (puoi ottenere l'ID scrivendo al bot o usando @userinfobot). Il token del bot si inserisce nella scheda chiavi dell'app.</p>
          </section>

          <section id="ricevute" className="card">
            <div className="mb-5">
              <div className="kicker mb-1">Pagamenti</div>
              <h2 className="panel-title">Numerazione ricevute</h2>
            </div>
            <form action={saveSettingsAction} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="section" value="receipts" />
              <div>
                <label htmlFor="f-receipt-prefix" className="label">Prefisso ricevute</label>
                <input id="f-receipt-prefix" name="prefix" defaultValue={receipts.prefix} className="input" placeholder="Es. PB-" />
              </div>
              <div>
                <label htmlFor="f-receipt-start" className="label">Numero iniziale</label>
                <input id="f-receipt-start" name="start_number" type="number" min={1} defaultValue={receipts.startNumber} className="input" />
              </div>
              <div className="sm:col-span-2">
                <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="yearly_reset" defaultChecked={receipts.yearlyReset} className="checkbox" /> Azzera la numerazione ogni anno</label>
              </div>
              <p className="text-xs leading-relaxed text-nero/65 sm:col-span-2">
                Quando registri un pagamento senza numero ricevuta, l&apos;app assegna il prossimo progressivo dell&apos;anno in una transazione (es. <strong>{receiptExample}</strong>). I pagamenti già registrati restano con il loro numero.
              </p>
              <div className="sm:col-span-2">
                <SubmitButton variant="primary" className="btn-sm">Salva numerazione ricevute <Icon name="check" /></SubmitButton>
              </div>
            </form>
          </section>

          <section id="stripe" className="card">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="kicker mb-1">Pagamenti online</div>
                <h2 className="panel-title">Stripe Checkout</h2>
              </div>
              <Badge tone={stripeStatus.ready ? "ok" : stripeStatus.enabled ? "warn" : "neutral"}>
                {stripeStatus.ready ? "Attivo" : stripeStatus.enabled ? "Configurazione incompleta" : "Non attivo"}
              </Badge>
            </div>
            <form action={saveSettingsAction} className="grid gap-4">
              <input type="hidden" name="section" value="stripe" />
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" name="enabled" defaultChecked={stripe.enabled} className="checkbox" /> Abilita i pagamenti online con Stripe
              </label>
              <p className="text-xs leading-relaxed text-nero/65">
                Permette di pagare quote e ordini di vestiario dall&apos;area soci e da un link di pagamento firmato.
                Le chiavi si leggono solo dalle variabili d&apos;ambiente dell&apos;hosting, mai dal repository.
              </p>
              <div className="grid gap-2 text-xs">
                <div className="flex items-center justify-between gap-2 rounded-xl border border-nero/10 bg-paper/60 px-3 py-2">
                  <code>STRIPE_SECRET_KEY</code>
                  <Badge tone={stripeStatus.secretKeyConfigured ? "ok" : "warn"}>{stripeStatus.secretKeyConfigured ? "Presente" : "Mancante"}</Badge>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-nero/10 bg-paper/60 px-3 py-2">
                  <code>STRIPE_WEBHOOK_SECRET</code>
                  <Badge tone={stripeStatus.webhookSecretConfigured ? "ok" : "warn"}>{stripeStatus.webhookSecretConfigured ? "Presente" : "Mancante"}</Badge>
                </div>
                <div className="break-all rounded-xl border border-nero/10 bg-paper/60 px-3 py-2 text-nero/65">
                  Webhook Stripe: <code>{appUrl ? `${appUrl}/api/webhooks/stripe` : "Imposta APP_URL"}</code>
                </div>
              </div>
              {stripeStatus.adminMessage ? <Notice tone={stripeStatus.enabled ? "warn" : "info"}>{stripeStatus.adminMessage}</Notice> : null}
              <div>
                <SubmitButton variant="primary" className="btn-sm">Salva Stripe <Icon name="check" /></SubmitButton>
              </div>
            </form>
            <p className="mt-3 text-xs leading-relaxed text-nero/65">
              Eventi webhook: <code>checkout.session.completed</code>, <code>checkout.session.async_payment_succeeded</code>,{" "}
              <code>checkout.session.async_payment_failed</code>, <code>checkout.session.expired</code>. Alla conferma
              Stripe invia il pagamento a <code>/api/webhooks/stripe</code>, che lo registra una sola volta in{" "}
              <code>payments</code>, aggiorna quota o ordine e scrive la voce nel registro attività.
            </p>
          </section>

          <section id="promemoria" className="card">
            <div className="mb-5">
              <div className="kicker mb-1">Promemoria automatici</div>
              <h2 className="panel-title">Scadenze, compleanni e digest staff</h2>
            </div>
            <form action={saveSettingsAction} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="section" value="reminders" />
              <div>
                <label htmlFor="f-certificate-warning-days" className="label">Soglia «in scadenza» certificati (giorni)</label>
                <input id="f-certificate-warning-days" name="certificate_warning_days" type="number" min={1} max={365} defaultValue={reminders.certificate_warning_days} className="input" />
              </div>
              <div>
                <label htmlFor="f-birthday-digest-day" className="label">Giorno digest compleanni</label>
                <select id="f-birthday-digest-day" name="birthday_digest_day" defaultValue={String(reminders.birthday_digest_day || 1)} className="select">
                  {["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"].map((d, i) => <option key={d} value={i + 1}>{d}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="f-cert-days-before" className="label">Promemoria certificati (giorni prima)</label>
                <input id="f-cert-days-before" name="cert_days_before" defaultValue={reminders.cert_days_before} className="input" placeholder="60, 30, 15, 7, 1" />
              </div>
              <div>
                <label htmlFor="f-membership-days-before" className="label">Promemoria tessere (giorni prima)</label>
                <input id="f-membership-days-before" name="membership_days_before" defaultValue={reminders.membership_days_before} className="input" placeholder="30, 15, 7, 1" />
              </div>
              <div>
                <label htmlFor="f-campaign-days-before" className="label">Promemoria campagne vestiario (giorni prima)</label>
                <input id="f-campaign-days-before" name="campaign_days_before" defaultValue={reminders.campaign_days_before} className="input" placeholder="3, 1" />
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="birthday_digest" defaultChecked={reminders.birthday_digest !== false} className="checkbox" /> Digest compleanni per lo staff</label>
              </div>
              <div>
                <label htmlFor="f-staff-digest-frequency" className="label">Digest settimanale staff</label>
                <select id="f-staff-digest-frequency" name="staff_digest_frequency" defaultValue={staffDigest.frequency} className="select">
                  <option value="off">Spento</option>
                  <option value="weekly">Settimanale</option>
                </select>
              </div>
              <div>
                <label htmlFor="f-staff-digest-day" className="label">Giorno del digest staff</label>
                <select id="f-staff-digest-day" name="staff_digest_day" defaultValue={String(staffDigest.day)} className="select">
                  {STAFF_DIGEST_WEEKDAYS.map((weekday) => <option key={weekday.value} value={weekday.value}>{weekday.label}</option>)}
                </select>
              </div>
              <div className="flex items-end sm:col-span-2">
                <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="expense_monthly_digest" defaultChecked={expenseDigest.enabled} className="checkbox" /> Riepilogo mensile spese</label>
              </div>
              <div className="flex items-end sm:col-span-2">
                <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="annual_balance_digest" defaultChecked={annualBalanceDigest.enabled} className="checkbox" /> Bilancio annuale</label>
              </div>
              <div className="sm:col-span-2">
                <SubmitButton variant="primary" className="btn-sm">Salva promemoria <Icon name="check" /></SubmitButton>
              </div>
            </form>
            <p className="mt-3 text-xs leading-relaxed text-nero/65">I promemoria partono dal cron e vengono inviati una sola volta per scadenza. I numeri sono giorni di anticipo separati da virgola; 0 indica il giorno stesso. Il digest settimanale staff è spento di default: quando attivo invia il riepilogo di certificati e tesseramenti in scadenza (30 giorni), quote in scadenza, iscrizioni eventi e ordini vestiario da gestire solo agli utenti con i permessi pertinenti; l&apos;anteprima è in Gestione → Comunicazioni. Il riepilogo mensile spese è spento di default: il primo giorno del mese invia agli utenti con permesso impostazioni un&apos;email con totale, movimenti, totali per categoria e fornitori principali del mese precedente. Il bilancio annuale è spento di default: il primo gennaio invia agli utenti con permesso impostazioni un&apos;email con incassi dalla prima nota, spese, saldo, totali per categoria e confronto con l&apos;anno precedente.</p>
          </section>
        </div>
      </div>
    </div>
  );
}

