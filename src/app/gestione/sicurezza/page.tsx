import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { getMfaSetup, getMfaRecoveryCodes, getMfaRecord, type MfaRecord } from "@/lib/mfa";
import { mfaEnableAction, mfaDisableAction, mfaDismissRecoveryCodesAction, mfaRegenerateRecoveryCodesAction, mfaStartSetupAction, mfaVerifySetupAction, resendVerificationAction } from "@/app/actions";
import { getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Sicurezza MFA" };

export default async function MfaSettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireStaffPage();
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  let record: MfaRecord | null = null;
  let loadError = "";
  try {
    record = await getMfaRecord(session.uid);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const setup = await getMfaSetup().catch(() => null);
  const recoveryCodes = await getMfaRecoveryCodes().catch(() => null);
  const emailVerified = Boolean(session.emailVerified);
  const totpReady = Boolean(record?.secret);
  const mfaActive = Boolean(record?.enabled);

  return (
    <div>
      <Link href="/gestione" className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero">
        <Icon name="arrow" className="rotate-180" /> Dashboard
      </Link>
      <PageHeader
        kicker="Sicurezza account"
        title="MFA per operatori."
        intro="Proteggi l'accesso alla gestione con un codice usa e getta generato da un'app di autenticazione. Dopo l'attivazione, ogni login chiederà password e codice TOTP."
        actions={<Badge tone={mfaActive ? "ok" : totpReady ? "warn" : "neutral"}>{mfaActive ? "MFA attiva" : totpReady ? "TOTP configurato" : "MFA non attiva"}</Badge>}
      />

      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "mfa-attiva" ? <Notice tone="ok" className="mb-6">MFA attivata. Conserva i codici di recupero in un luogo sicuro: li mostriamo una sola volta.</Notice> : null}
      {ok === "totp-configurato" ? <Notice tone="ok" className="mb-6">Autenticatore TOTP verificato.</Notice> : null}
      {ok === "mfa-disattiva" ? <Notice tone="ok" className="mb-6">MFA disattivata.</Notice> : null}
      {ok === "codici" ? <Notice tone="ok" className="mb-6">Nuovi codici di recupero generati: salvali ora, non verranno mostrati di nuovo.</Notice> : null}

      {recoveryCodes?.length ? (
        <section className="card mb-6 border-cyano/30 bg-cyano/[0.03]">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="kicker mb-1">Solo questa volta</div>
              <h2 className="panel-title">Codici di recupero</h2>
            </div>
            <form action={mfaDismissRecoveryCodesAction}>
              <SubmitButton variant="outline" className="btn-sm"><Icon name="check" /> Ho salvato i codici</SubmitButton>
            </form>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-nero/60">Usa un codice di recupero al posto del TOTP se perdi il telefono. Ogni codice funziona una sola volta; senza questi codici potresti non riuscire più ad accedere.</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {recoveryCodes.map((code) => (
              <code key={code} className="rounded-lg border border-nero/10 bg-white/70 px-3 py-2 text-center font-mono text-sm font-bold tracking-wider">{code}</code>
            ))}
          </div>
        </section>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-nero/10 bg-paper/60 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">Email verificata</span>
            <Badge tone={emailVerified ? "ok" : "warn"}>{emailVerified ? "Sì" : "Da verificare"}</Badge>
          </div>
          <div className="mt-2 text-xs text-nero/65">Obbligatoria per il reset password; non blocca più la MFA.</div>
        </div>
        <div className="rounded-xl border border-nero/10 bg-paper/60 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">Autenticatore TOTP</span>
            <Badge tone={totpReady ? "ok" : "warn"}>{totpReady ? "Configurato" : "Da configurare"}</Badge>
          </div>
          <div className="mt-2 text-xs text-nero/65">App di autenticazione con codice a 6 cifre.</div>
        </div>
        <div className="rounded-xl border border-nero/10 bg-paper/60 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">MFA</span>
            <Badge tone={mfaActive ? "ok" : "neutral"}>{mfaActive ? "Attiva" : "Non attiva"}</Badge>
          </div>
          <div className="mt-2 text-xs text-nero/65">Richiesta a ogni nuovo login.</div>
        </div>
      </div>

      {!emailVerified ? (
        <section className="card mt-8">
          <h2 className="panel-title mb-3">Email non ancora verificata</h2>
          <p className="text-sm leading-relaxed text-nero/60">
            L'email non verificata non blocca più la gestione né la MFA: puoi configurare l'autenticatore e attivare la verifica in due passaggi da questa pagina. Se vuoi, invia il link di verifica e aprilo dallo stesso browser.
          </p>
          <form action={resendVerificationAction} className="mt-4">
            <input type="hidden" name="back" value="/gestione/sicurezza" />
            <SubmitButton variant="outline" className="btn-sm"><Icon name="mail" /> Invia email di verifica</SubmitButton>
          </form>
        </section>
      ) : null}

      {setup ? (
        <section className="card mt-8">
          <div className="kicker mb-1">Configurazione TOTP</div>
          <h2 className="panel-title mb-3">Collega l'app di autenticazione</h2>
          <p className="text-sm leading-relaxed text-nero/60">
            Aggiungi un account all'app di autenticazione usando il codice segreto qui sotto (oppure apri il link <code>otpauth://</code> dal telefono), poi inserisci il codice a 6 cifre che compare per confermare.
          </p>
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            <div className="rounded-xl border border-nero/10 bg-paper/60 p-4">
              <div className="eyebrow mb-2">Codice segreto</div>
              <code className="block break-all font-mono text-sm font-bold tracking-wider">{setup.secret}</code>
              <div className="mt-3">
                <a href={setup.uri} className="btn-outline btn-sm"><Icon name="external" /> Apri nell'app di autenticazione</a>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-nero/65">Se il pulsante non apre nulla, copia il segreto nella tua app (tipo «inserisci chiave manualmente», basata su tempo).</p>
            </div>
            <form action={mfaVerifySetupAction} className="rounded-xl border border-nero/10 bg-paper/60 p-4">
              <label className="label" htmlFor="mfa-setup-otp">Codice a 6 cifre</label>
              <input
                id="mfa-setup-otp"
                name="otp"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                className="input text-center font-mono text-xl tracking-[0.3em]"
                placeholder="000000"
              />
              <SubmitButton variant="primary" className="btn-sm mt-3 w-full">Verifica e attiva MFA <Icon name="check" /></SubmitButton>
              <p className="mt-2 text-[11px] leading-relaxed text-nero/65">Alla conferma genereremo i codici di recupero monouso.</p>
            </form>
          </div>
        </section>
      ) : null}

      {!totpReady && !setup ? (
        <section className="card mt-8">
          <div className="kicker mb-1">Configurazione TOTP</div>
          <h2 className="panel-title mb-3">Attiva l'autenticatore</h2>
          <p className="text-sm leading-relaxed text-nero/60">
            Genera un segreto TOTP da inserire nell'app di autenticazione (Google Authenticator, Authy, 1Password o simile). Ti mostreremo il codice da copiare e poi ti chiederemo il primo codice a 6 cifre.
          </p>
          <form action={mfaStartSetupAction} className="mt-4 grid max-w-sm gap-2">
            <div>
              <label htmlFor="f-mfa-setup-password" className="label">Password attuale</label>
              <input id="f-mfa-setup-password" name="password" type="password" required autoComplete="current-password" className="input" />
            </div>
            <SubmitButton variant="primary" className="btn-sm"><Icon name="shield" /> Genera configurazione TOTP</SubmitButton>
          </form>
        </section>
      ) : null}

      {totpReady && !mfaActive ? (
        <section className="card mt-8">
          <div className="kicker mb-1">MFA pronta</div>
          <h2 className="panel-title mb-3">Attiva la richiesta a ogni login</h2>
          <p className="text-sm leading-relaxed text-nero/60">
            L'autenticatore TOTP è già verificato. Attivando la MFA, ai prossimi accessi serviranno password e codice a 6 cifre; ti verranno mostrati anche i codici di recupero.
          </p>
          <form action={mfaEnableAction} className="mt-4">
            <SubmitButton variant="primary" className="btn-sm"><Icon name="shield" /> Attiva MFA</SubmitButton>
          </form>
        </section>
      ) : null}

      {mfaActive ? (
        <section className="card mt-8">
          <div className="kicker mb-1">Gestione</div>
          <h2 className="panel-title mb-4">Codici e disattivazione</h2>
          <div className="flex flex-wrap gap-2">
            <form action={mfaRegenerateRecoveryCodesAction} className="grid gap-2">
              <div>
                <label htmlFor="f-mfa-regen-password" className="label">Password attuale</label>
                <input id="f-mfa-regen-password" name="password" type="password" required autoComplete="current-password" className="input" />
              </div>
              <SubmitButton variant="outline" className="btn-sm"><Icon name="check" /> Rigenera codici di recupero</SubmitButton>
            </form>
          </div>
          <details className="mt-5 rounded-xl border border-cyano/20 bg-cyano/[0.04] p-4">
            <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-cyano-dark">Disattiva MFA (temporaneamente)</summary>
            <p className="mt-2 text-xs leading-relaxed text-nero/60">Disattivando la MFA, l'accesso richiederà solo email e password e l'autenticatore TOTP verrà rimosso. Potrai riconfigurarlo da questa pagina in qualsiasi momento.</p>
            <form action={mfaDisableAction} className="mt-3 grid gap-2">
              <div>
                <label htmlFor="f-confirm" className="label">Scrivi DISATTIVA per confermare</label>
                <input id="f-confirm" name="confirm" required placeholder="DISATTIVA" autoComplete="off" className="input" />
              </div>
              <div>
                <label htmlFor="f-mfa-password" className="label">Password attuale</label>
                <input id="f-mfa-password" name="password" type="password" required autoComplete="current-password" className="input" />
              </div>
              <SubmitButton variant="danger" className="btn-sm"><Icon name="trash" /> Disattiva MFA</SubmitButton>
            </form>
          </details>
        </section>
      ) : null}

      <p className="mt-6 text-xs leading-relaxed text-nero/65">
        Gli operatori senza MFA possono continuare ad accedere; attivala almeno per gli amministratori. In caso di smarrimento del telefono usa un codice di recupero nella schermata di verifica.
      </p>
    </div>
  );
}