import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { PushSetup } from "@/components/client/PushSetup";
import { requireMemberPage } from "@/lib/auth";
import { COLLECTIONS, getDoc, getSetting } from "@/lib/data";
import { mergePrefs } from "@/lib/defaults";
import { getVapidKeys } from "@/lib/notifications";
import { requestPhoneVerificationAction, savePreferencesAction, saveTelegramLinkCodeAction, unlinkTelegramAction, verifyPhoneCodeAction } from "@/app/actions";
import { identityVerificationSummary, maskEmail, maskPhone, normalizeIdentitySettings, smsProviderConfigured } from "@/lib/identity-validation";
import { formatDateTime } from "@/lib/utils";
import { SocialFollowCard } from "@/components/SocialFollowCard";
import { getSiteSettings } from "@/lib/content";

export const dynamic = "force-dynamic";

export const metadata = { title: "Preferenze" };

export default async function PreferencesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireMemberPage();
  const prefs = mergePrefs(session.member.prefs);
  const [telegram, vapid, settings, identityRaw] = await Promise.all([
    getDoc(COLLECTIONS.telegramLinks, session.uid).catch(() => null),
    getVapidKeys().catch(() => null),
    getSiteSettings(),
    getSetting<any>("identity", {}).catch(() => ({})),
  ]);
  const identitySettings = normalizeIdentitySettings(identityRaw);
  const verification = identityVerificationSummary(session.member, { emailVerified: session.emailVerified });
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const linked = Boolean(telegram?.active && telegram?.chatId);
  const codeExpiryMs = telegram?.codeExpiresAt?.toMillis?.() ?? (telegram?.codeExpiresAt?.seconds ? telegram.codeExpiresAt.seconds * 1000 : new Date(telegram?.codeExpiresAt || 0).getTime());
  const pendingCode = telegram?.linkCode && codeExpiryMs > Date.now() ? telegram.linkCode : "";
  const botUsername = process.env.TELEGRAM_BOT_USERNAME || "";
  const botLink = botUsername && pendingCode ? `https://t.me/${botUsername.replace(/^@/, "")}?start=${pendingCode}` : "";
  return (
    <div>
      <PageHeader
        kicker="Come vuoi essere informato"
        title="Preferenze e canali."
        intro="Scegli come ricevere gli avvisi del club. Le comunicazioni di servizio (scadenze, conferme, ordini) sono legate alla tua iscrizione; newsletter e iniziative richiedono il consenso separato."
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {sp.ok === "salvato" ? <Notice tone="ok" className="mb-6">Preferenze aggiornate.</Notice> : null}
      {sp.ok === "telegram-scollegato" ? <Notice tone="ok" className="mb-6">Telegram scollegato da questo account.</Notice> : null}
      {sp.ok === "social" ? <Notice tone="ok" className="mb-6">Collegamento social salvato nella tua area personale.</Notice> : null}
      {sp.ok === "social-scollegato" ? <Notice tone="ok" className="mb-6">Collegamento social rimosso.</Notice> : null}
      {typeof sp.ok === "string" && sp.ok.startsWith("codice-telefono-") ? <Notice tone="ok" className="mb-6">Codice inviato via {sp.ok.replace("codice-telefono-","")}. Scade tra 10 minuti.</Notice> : null}
      {sp.ok === "telefono-verificato" ? <Notice tone="ok" className="mb-6">Cellulare confermato.</Notice> : null}


      <section className="card mb-6">
        <h2 className="panel-title">Verifica identità e contatti</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Badge tone={verification.emailVerified ? "ok" : "warn"}>Email {verification.emailVerified ? "verificata" : "da verificare"} · {maskEmail(session.email)}</Badge>
          <Badge tone={verification.phoneVerified ? "ok" : "warn"}>Cellulare {verification.phoneVerified ? `confermato via ${verification.phoneChannel}` : "non confermato"} · {maskPhone(session.member.phone)}</Badge>
          <Badge tone={verification.identityVerified ? "ok" : "neutral"}>Identità scheda {verification.identityVerified ? "verificata" : "in attesa staff"}</Badge>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-nero/65">Email verificata prova il possesso della mailbox. {smsProviderConfigured() ? "Il codice SMS prova il possesso del cellulare." : "Senza provider SMS il codice usa Telegram collegato o email verificata e conferma il canale, non da solo la proprietà del numero."} Telefono/nome non collegano mai automaticamente una scheda esistente.</p>
        {identitySettings.phone_verification_mode !== "off" ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <form action={requestPhoneVerificationAction} className="space-y-3">
              <div><label className="label" htmlFor="verify-phone">Cellulare da confermare</label><input id="verify-phone" name="phone" type="tel" defaultValue={session.member.phone || ""} className="input" required /></div>
              <SubmitButton variant="outline" className="btn-sm">Invia codice</SubmitButton>
            </form>
            <form action={verifyPhoneCodeAction} className="space-y-3">
              <input type="hidden" name="phone" value={session.member.phoneVerification?.phone || session.member.phone || ""} />
              <div><label className="label" htmlFor="verify-phone-code">Codice ricevuto</label><input id="verify-phone-code" name="phone_code" inputMode="numeric" autoComplete="one-time-code" className="input" required placeholder="6 cifre" /></div>
              <SubmitButton variant="primary" className="btn-sm">Conferma cellulare</SubmitButton>
            </form>
          </div>
        ) : <p className="mt-3 text-sm text-nero/65">Verifica cellulare disattivata dal club.</p>}
      </section>
      <div className="mb-6">
        <SocialFollowCard member={session.member} facebook={settings.facebook} instagram={settings.instagram} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="space-y-6">
          <form action={savePreferencesAction} className="card space-y-5">
            <h2 className="panel-title">Canali</h2>
            <div className="space-y-4">
              <label className="flex items-start gap-3 rounded-xl border border-nero/10 bg-paper/60 p-4">
                <input type="checkbox" name="email_service" defaultChecked={prefs.email_service} className="checkbox mt-0.5" />
                <span>
                  <span className="block text-sm font-bold">Email di servizio</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-nero/65">Scadenze di certificati e tessere, conferme d'ordine, avvisi importanti del club.</span>
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-nero/10 bg-paper/60 p-4">
                <input type="checkbox" name="email_marketing" defaultChecked={prefs.email_marketing} className="checkbox mt-0.5" />
                <span>
                  <span className="block text-sm font-bold">Newsletter e comunicazioni promozionali</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-nero/65">Notizie, eventi e iniziative del club. Puoi revocare il consenso in ogni momento.</span>
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-nero/10 bg-paper/60 p-4">
                <input type="checkbox" name="inapp" defaultChecked={prefs.inapp} className="checkbox mt-0.5" />
                <span>
                  <span className="block text-sm font-bold">Notifiche interne</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-nero/65">Le trovi sempre nel centro notifiche dell'area soci.</span>
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-nero/10 bg-paper/60 p-4">
                <input type="checkbox" name="telegram" defaultChecked={prefs.telegram} className="checkbox mt-0.5" />
                <span>
                  <span className="block text-sm font-bold">Telegram</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-nero/65">Avvisi e promemoria sul tuo account Telegram, dopo il collegamento.</span>
                </span>
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-nero/10 bg-paper/60 p-4">
                <input type="checkbox" name="push" defaultChecked={prefs.push} className="checkbox mt-0.5" />
                <span>
                  <span className="block text-sm font-bold">Notifiche push web</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-nero/65">Sul dispositivo dove hai installato il sito o autorizzato le notifiche.</span>
                </span>
              </label>
            </div>
            <SubmitButton variant="primary">Salva preferenze <Icon name="check" /></SubmitButton>
            <p className="text-xs leading-relaxed text-nero/65">
              Puoi disiscriverti anche dal link presente in fondo a ogni email promozionale. Le comunicazioni di servizio non includono newsletter.
            </p>
          </form>

          <section className="card">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="panel-title">Notifiche push web</h2>
              <Icon name="bell" className="text-cyano-dark" />
            </div>
            <p className="mb-4 text-sm leading-relaxed text-nero/60">
              Installa il sito dalla schermata Home del telefono e attiva le notifiche push per ricevere avvisi anche quando l'app non è aperta. Su iPhone e iPad il push web funziona solo con il sito aggiunto alla schermata Home (iOS 16.4 o successivo).
            </p>
            <PushSetup vapidPublicKey={vapid?.publicKey || ""} />
          </section>
        </div>

        <div className="space-y-6">
          <section className="card">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="panel-title">Collegamento Telegram</h2>
              <Icon name="send" className="text-cyano-dark" />
            </div>
            {linked ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="ok">Collegato</Badge>
                  {telegram?.telegramUsername ? <span className="text-sm font-semibold">@{telegram.telegramUsername}</span> : null}
                </div>
                <p className="mt-3 text-sm leading-relaxed text-nero/60">Riceverai su Telegram gli avvisi del club, in base alle preferenze qui a fianco. Per scollegare questo account usa il pulsante.</p>
                <form action={unlinkTelegramAction} className="mt-4">
                  <SubmitButton variant="outline" className="btn-sm">Scollega Telegram</SubmitButton>
                </form>
              </>
            ) : (
              <>
                <p className="text-sm leading-relaxed text-nero/60">
                  Collega il tuo account Telegram al bot del club: premi <strong>Genera codice</strong>, poi apri il bot e invia <code className="rounded bg-nero/[0.06] px-1.5 py-0.5">/start CODICE</code>.
                </p>
                {pendingCode ? (
                  <div className="mt-4 rounded-2xl border border-nero/10 bg-paper p-4 text-center">
                    <div className="eyebrow">Il tuo codice</div>
                    <div className="mt-2 font-mono text-2xl font-bold tracking-[0.18em]">{pendingCode}</div>
                    <div className="mt-1 text-[11px] text-nero/65">Valido fino alle                     {formatDateTime(new Date(codeExpiryMs).toISOString()).split(", ").pop()}</div>
                    {botLink ? (
                      <a href={botLink} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm mt-3 w-full">Apri il bot su Telegram <Icon name="external" /></a>
                    ) : (
                      <p className="mt-3 text-xs text-nero/65">Apri il bot del club su Telegram e invia il comando con il codice qui sopra.</p>
                    )}
                  </div>
                ) : null}
                <form action={saveTelegramLinkCodeAction} className="mt-4">
                  <SubmitButton variant="dark" className="btn-sm">{pendingCode ? "Genera un nuovo codice" : "Genera codice di collegamento"} <Icon name="arrow" /></SubmitButton>
                </form>
                <p className="mt-3 text-xs leading-relaxed text-nero/65">Il bot del club deve essere attivo. Se non lo trovi, chiedi alla segreteria il nome del bot ufficiale.</p>
              </>
            )}
          </section>

          <section className="card-flat text-xs leading-relaxed text-nero/65">
            <div className="eyebrow mb-2">Privacy e consensi</div>
            I consensi possono essere modificati in qualsiasi momento. Le email promozionali includono sempre un link di disiscrizione; le comunicazioni di servizio sono necessarie alla gestione del rapporto associativo. Per chiarimenti consulta la <a href="/privacy" className="font-semibold text-nero underline underline-offset-2">privacy policy</a>.
          </section>
        </div>
      </div>
    </div>
  );
}

