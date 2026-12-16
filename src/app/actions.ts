"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Query } from "node-appwrite";
import {
  BUCKETS,
  adminAccount,
  createRow,
  deleteFileFromBucket,
  deleteRowSafe,
  downloadFileFromBucket,
  getRowSafe,
  getSetting,
  listAllRows,
  listRows,
  sessionAccount,
  setSetting,
  updateRow,
  upsertRow,
  uploadMedia,
  uploadPrivateDocument,
} from "@/lib/appwrite/server";
import { ensureAppReady } from "@/lib/appwrite/bootstrap";
import {
  createOperatorAccount,
  getSessionSecret,
  getSessionUser,
  hasPermission,
  logOutCurrent,
  loginWithPassword,
  registerAthlete,
  requirePermission,
  sendVerificationEmail,
  setSessionCookie,
} from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { DEFAULT_MEMBER_PREFS, mergePrefs } from "@/lib/defaults";
import { anonymizeMember } from "@/lib/gdpr";
import {
  clearMfaRecoveryCodes,
  clearMfaSetup,
  clearPendingMfa,
  getMfaSetup,
  getPendingMfa,
  saveMfaRecoveryCodes,
  saveMfaSetup,
  savePendingMfa,
  startMfaChallengeFor,
} from "@/lib/mfa";
import { RATE_LIMITS, clientKey, rateLimit, rateLimitMessage } from "@/lib/rate-limit";
import {
  campaignEffectiveStatus,
  eventRegistrationState,
  makeOrderNumber,
} from "@/lib/domain";
import { cleanupStaleImportFiles, importMembersAndDocuments } from "@/lib/import";
import {
  dispatchCampaign,
  getEmailConfig,
  getSystemConfig,
  getVapidKeys,
  isTelegramConfigured,
  processQueue,
  releaseScheduledMessages,
  sendMailingConfirmation,
  sendTestEmail,
  sendVerificationApprovedEmail,
  setupTelegramWebhook,
  verifyUnsubscribeToken,
  createNotification,
} from "@/lib/notifications";
import { syncAllServices } from "@/lib/services-sync";
import { syncBrevoWebhook } from "@/lib/brevo";
import { runReminders } from "@/lib/reminders";
import { deployTickFunction, generateSystemSecret, refreshTickFunctionStatus } from "@/lib/appwrite/bootstrap";
import { ALL_PERMISSION_KEYS } from "@/lib/permissions";
import {
  getBaseUrl,
  getErrorMessage,
  isValidEmail,
  localInputToIso,
  normalizeEmail,
  normalizeFiscalCode,
  parseDateFlexible,
  parseEuroToCents,
  parseJson,
  randomToken,
  slugify,
  todayInRome,
} from "@/lib/utils";

/* --------------------------------- helper --------------------------------- */

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}
function bool(fd: FormData, key: string): boolean {
  const v = fd.get(key);
  return v === "on" || v === "1" || v === "true";
}
function cents(fd: FormData, key: string): number {
  return parseEuroToCents(fd.get(key));
}
function getFile(fd: FormData, key: string): File | null {
  const v = fd.get(key);
  if (v && typeof v === "object" && typeof (v as any).arrayBuffer === "function" && Number((v as any).size || 0) > 0) {
    return v as File;
  }
  return null;
}
function withQuery(path: string, params: Record<string, string | undefined | null>): string {
  const [base, existing = ""] = path.split("?");
  const sp = new URLSearchParams(existing);
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== "") sp.set(k, v);
  }
  const q = sp.toString();
  return q ? `${base}?${q}` : base;
}
function safeBack(input: any, fallback: string): string {
  const value = String(input || "");
  return value.startsWith("/") && !value.startsWith("//") ? value : fallback;
}
function friendlyAuthError(error: any): string {
  const type = error?.type || "";
  if (type === "user_invalid_credentials") return "Email o password non corretti.";
  if (type === "user_already_exists") return "Esiste giÃ  un account con questa email.";
  if (type === "user_password_mismatch" || type === "user_invalid_password") return "La password non rispetta i requisiti (almeno 8 caratteri).";
  if (type === "user_session_already_exists") return "Sei giÃ  autenticato.";
  if (type === "general_argument_invalid") return "Controlla i dati inseriti.";
  return getErrorMessage(error) || "Operazione non riuscita.";
}
function emailOk(email: string): boolean {
  return isValidEmail(email);
}
function friendlyMfaError(error: any): string {
  const type = error?.type || "";
  if (type === "user_mfa_challenge_invalid" || type === "user_invalid_token" || type === "user_mfa_invalid_challenge") {
    return "Codice non valido o scaduto. Riprova.";
  }
  if (type === "user_authenticator_not_found") return "Autenticatore non trovato.";
  if (type === "user_more_factors_required") return "Completa la verifica a due fattori per accedere.";
  return getErrorMessage(error) || "Verifica non riuscita.";
}

/* ---------------------------------- Auth ---------------------------------- */

export async function loginAction(fd: FormData) {
  const email = normalizeEmail(fd.get("email"));
  const password = str(fd, "password");
  const next = safeBack(fd.get("next"), "");
  let target = "";
  let error = "";
  const limitKey = `${await clientKey("login")}:${email || "anonimo"}`;
  const limit = await rateLimit(limitKey, RATE_LIMITS.login.limit, RATE_LIMITS.login.windowMs);
  if (!limit.allowed) {
    error = rateLimitMessage(limit);
  } else if (!emailOk(email) || !password) {
    error = "Inserisci email e password.";
  } else {
    try {
      const res = await loginWithPassword(email, password);
      if ("staff" in res) {
        target = res.staff ? "/gestione" : next || "/area";
      } else {
        try {
          const challenge = await startMfaChallengeFor(res.pendingSecret);
          await savePendingMfa({
            sessionSecret: res.pendingSecret,
            challengeId: challenge.challengeId,
            factor: challenge.factor,
          });
          target = withQuery("/mfa", { next: next || null });
        } catch (mfaError) {
          await clearPendingMfa().catch(() => undefined);
          error = friendlyMfaError(mfaError);
        }
      }
    } catch (e) {
      error = friendlyAuthError(e);
    }
  }
  if (error) redirect(withQuery("/login", { errore: error, next: next || null }));
  redirect(target);
}

export async function verifyMfaAction(fd: FormData) {
  const code = str(fd, "otp").replace(/\s+/g, "");
  const next = safeBack(fd.get("next"), "");
  let error = "";
  let target = "";
  try {
    const pending = await getPendingMfa();
    if (!pending) throw new Error("Verifica scaduta: accedi di nuovo.");
    const limit = await rateLimit(
      `${await clientKey("mfa")}:${pending.sessionSecret.slice(0, 10)}`,
      RATE_LIMITS.mfa.limit,
      RATE_LIMITS.mfa.windowMs,
    );
    if (!limit.allowed) throw new Error(rateLimitMessage(limit));
    if (!code) throw new Error("Inserisci il codice.");
    if (pending.factor !== "recoveryCode" && !/^\d{6}$/.test(code)) {
      throw new Error("Il codice deve avere 6 cifre.");
    }
    const session = await sessionAccount(pending.sessionSecret).updateMFAChallenge({
      challengeId: pending.challengeId,
      otp: code,
    });
    const finalSecret = session.secret || pending.sessionSecret;
    await setSessionCookie(finalSecret, session.expire);
    await clearPendingMfa();
    const user = await sessionAccount(finalSecret).get();
    let staff = false;
    try {
      const rows = await listRows("user_roles", [Query.equal("user_id", [user.$id])], 5);
      staff = rows.length > 0;
    } catch {
      staff = false;
    }
    await logAudit({
      actorUserId: user.$id,
      actorName: user.name || user.email || "",
      action: "auth.mfa",
      entityType: "user",
      entityId: user.$id,
      summary: "Accesso confermato con verifica a due fattori",
    });
    target = staff ? "/gestione" : next || "/area";
  } catch (e) {
    error = friendlyMfaError(e);
  }
  if (error) redirect(withQuery("/mfa", { errore: error, next: next || null }));
  redirect(target);
}

export async function mfaRecoveryCodeAction(fd: FormData) {
  const next = safeBack(fd.get("next"), "");
  let error = "";
  try {
    const pending = await getPendingMfa();
    if (!pending) throw new Error("Verifica scaduta: accedi di nuovo.");
    const limit = await rateLimit(`${await clientKey("mfa")}:${pending.sessionSecret.slice(0, 10)}`, RATE_LIMITS.mfa.limit, RATE_LIMITS.mfa.windowMs);
    if (!limit.allowed) throw new Error(rateLimitMessage(limit));
    const challenge = await sessionAccount(pending.sessionSecret).createMFAChallenge({ factor: "recoveryCode" as any });
    await savePendingMfa({ sessionSecret: pending.sessionSecret, challengeId: challenge.$id, factor: "recoveryCode" });
    const user = await sessionAccount(pending.sessionSecret).get().catch(() => null);
    await logAudit({
      actorUserId: user?.$id || "",
      actorName: user?.name || user?.email || "",
      action: "auth.mfa-recupero",
      entityType: "user",
      entityId: user?.$id || "",
      summary: "Richiesto accesso con codice di recupero MFA (telefono non disponibile)",
    });
  } catch (e) {
    error = friendlyMfaError(e);
  }
  if (error) redirect(withQuery("/mfa", { errore: error, next: next || null }));
  redirect(withQuery("/mfa", { next: next || null, ok: "codice-recupero" }));
}

export async function mfaStartSetupAction() {
  let error = "";
  try {
    const session = await getSessionUser();
    if (!session) throw new Error("Devi effettuare l'accesso.");
    const secret = await getSessionSecret();
    if (!secret) throw new Error("Sessione non trovata.");
    if (!session.user?.emailVerification) {
      throw new Error("Verifica prima il tuo indirizzo email per attivare la MFA.");
    }
    const account = sessionAccount(secret);
    const factors = await account.listMFAFactors();
    if (factors.totp && session.user?.mfa) throw new Error("La MFA Ã¨ giÃ  attiva.");
    if (!factors.totp) {
      await account.deleteMFAAuthenticator({ type: "totp" as any }).catch(() => undefined);
      const created = await account.createMFAAuthenticator({ type: "totp" as any });
      await saveMfaSetup({ secret: created.secret, uri: created.uri });
    }
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/sicurezza");
  redirect(error ? withQuery("/gestione/sicurezza", { errore: error }) : "/gestione/sicurezza?setup=1");
}

export async function mfaVerifySetupAction(fd: FormData) {
  const otp = str(fd, "otp").replace(/\s+/g, "");
  let error = "";
  let outcome = "mfa-attiva";
  try {
    const session = await getSessionUser();
    if (!session) throw new Error("Devi effettuare l'accesso.");
    const secret = await getSessionSecret();
    if (!secret) throw new Error("Sessione non trovata.");
    const setup = await getMfaSetup();
    if (!setup) throw new Error("Configurazione scaduta: ricomincia dalla pagina Sicurezza.");
    if (!/^\d{6}$/.test(otp)) throw new Error("Inserisci il codice a 6 cifre.");
    const account = sessionAccount(secret);
    await account.updateMFAAuthenticator({ type: "totp" as any, otp });
    const fresh = await account.get();
    if (fresh?.emailVerification) {
      await account.updateMFA({ mfa: true });
      outcome = "mfa-attiva";
    } else {
      outcome = "totp-configurato";
    }
    const codes = await account.createMFARecoveryCodes().catch(() => null);
    if (codes?.recoveryCodes?.length) await saveMfaRecoveryCodes(codes.recoveryCodes);
    await clearMfaSetup();
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "utente.mfa-configura",
      entityType: "user",
      entityId: session.user.$id,
      summary: outcome === "mfa-attiva" ? "Attivata MFA TOTP con codici di recupero" : "Verificato autenticatore TOTP",
    });
  } catch (e) {
    error = friendlyMfaError(e);
  }
  revalidatePath("/gestione/sicurezza");
  redirect(error ? withQuery("/gestione/sicurezza", { errore: error }) : withQuery("/gestione/sicurezza", { ok: outcome }));
}

export async function mfaEnableAction() {
  let error = "";
  try {
    const session = await getSessionUser();
    if (!session) throw new Error("Devi effettuare l'accesso.");
    const secret = await getSessionSecret();
    if (!secret) throw new Error("Sessione non trovata.");
    if (!session.user?.emailVerification) {
      throw new Error("Verifica prima il tuo indirizzo email per attivare la MFA.");
    }
    const account = sessionAccount(secret);
    const factors = await account.listMFAFactors();
    if (!factors.totp) throw new Error("Configura prima l'autenticatore TOTP.");
    await account.updateMFA({ mfa: true });
    const codes = await account.createMFARecoveryCodes().catch(() => null);
    if (codes?.recoveryCodes?.length) await saveMfaRecoveryCodes(codes.recoveryCodes);
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "utente.mfa-attiva",
      entityType: "user",
      entityId: session.user.$id,
      summary: "Attivata MFA con autenticatore TOTP giÃ  verificato",
    });
  } catch (e) {
    error = friendlyMfaError(e);
  }
  revalidatePath("/gestione/sicurezza");
  redirect(error ? withQuery("/gestione/sicurezza", { errore: error }) : "/gestione/sicurezza?ok=mfa-attiva");
}

export async function mfaDisableAction(fd: FormData) {
  let error = "";
  try {
    const session = await getSessionUser();
    if (!session) throw new Error("Devi effettuare l'accesso.");
    const secret = await getSessionSecret();
    if (!secret) throw new Error("Sessione non trovata.");
    if (str(fd, "confirm").toUpperCase() !== "DISATTIVA") {
      throw new Error("Scrivi DISATTIVA per confermare.");
    }
    const account = sessionAccount(secret);
    await account.updateMFA({ mfa: false });
    await account.deleteMFAAuthenticator({ type: "totp" as any }).catch(() => undefined);
    await clearMfaRecoveryCodes();
    await clearMfaSetup();
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "utente.mfa-disattiva",
      entityType: "user",
      entityId: session.user.$id,
      summary: "Disattivata MFA TOTP",
    });
  } catch (e) {
    error = friendlyMfaError(e);
  }
  revalidatePath("/gestione/sicurezza");
  redirect(error ? withQuery("/gestione/sicurezza", { errore: error }) : "/gestione/sicurezza?ok=mfa-disattiva");
}

export async function mfaRegenerateRecoveryCodesAction() {
  let error = "";
  try {
    const session = await getSessionUser();
    if (!session) throw new Error("Devi effettuare l'accesso.");
    const secret = await getSessionSecret();
    if (!secret) throw new Error("Sessione non trovata.");
    const account = sessionAccount(secret);
    const codes = await account.createMFARecoveryCodes();
    if (!codes?.recoveryCodes?.length) throw new Error("Codici di recupero non generati.");
    await saveMfaRecoveryCodes(codes.recoveryCodes);
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "utente.mfa-codici",
      entityType: "user",
      entityId: session.user.$id,
      summary: "Rigenerati i codici di recupero MFA",
    });
  } catch (e) {
    error = friendlyMfaError(e);
  }
  revalidatePath("/gestione/sicurezza");
  redirect(error ? withQuery("/gestione/sicurezza", { errore: error }) : "/gestione/sicurezza?ok=codici");
}

export async function mfaDismissRecoveryCodesAction() {
  await clearMfaRecoveryCodes();
  revalidatePath("/gestione/sicurezza");
  redirect("/gestione/sicurezza");
}

export async function registerAction(fd: FormData) {
  const limit = await rateLimit(await clientKey("registrati"), RATE_LIMITS.register.limit, RATE_LIMITS.register.windowMs);
  if (!limit.allowed) redirect(withQuery("/registrati", { errore: rateLimitMessage(limit) }));
  const firstName = str(fd, "first_name");
  const lastName = str(fd, "last_name");
  const email = normalizeEmail(fd.get("email"));
  const password = str(fd, "password");
  const phone = str(fd, "phone");
  const fiscalCode = normalizeFiscalCode(fd.get("fiscal_code"));
  const birthDate = parseDateFlexible(fd.get("birth_date"));
  let error = "";
  if (!firstName || !lastName) error = "Inserisci nome e cognome.";
  else if (!emailOk(email)) error = "Inserisci un indirizzo email valido.";
  else if (password.length < 8) error = "La password deve avere almeno 8 caratteri.";
  else if (fd.get("privacy") !== "on") error = "Devi accettare l'informativa privacy per registrarti.";
  if (error) redirect(withQuery("/registrati", { errore: error }));
  try {
    await ensureAppReady();
    await registerAthlete({ firstName, lastName, email, password, phone, fiscalCode, birthDate });
  } catch (e) {
    redirect(withQuery("/registrati", { errore: friendlyAuthError(e) }));
  }
  redirect("/area?ok=registrato");
}

export async function logoutAction() {
  await logOutCurrent();
  redirect("/");
}

export async function forgotPasswordAction(fd: FormData) {
  const limit = await rateLimit(await clientKey("recupera-password"), RATE_LIMITS.forgot.limit, RATE_LIMITS.forgot.windowMs);
  if (!limit.allowed) redirect(withQuery("/recupera-password", { errore: rateLimitMessage(limit) }));
  const email = normalizeEmail(fd.get("email"));
  if (!emailOk(email)) redirect(withQuery("/recupera-password", { errore: "Inserisci un indirizzo email valido." }));
  try {
    await ensureAppReady();
    const base = await getBaseUrl();
    await adminAccount().createRecovery({ email, url: `${base}/reimposta-password` });
  } catch (error) {
    console.warn("[auth] recupero password:", getErrorMessage(error));
  }
  redirect("/recupera-password?ok=inviato");
}

export async function resetPasswordAction(fd: FormData) {
  const userId = str(fd, "userId");
  const secret = str(fd, "secret");
  const email = normalizeEmail(fd.get("email"));
  const password = str(fd, "password");
  const confirm = str(fd, "confirm");
  const back = `/reimposta-password?userId=${encodeURIComponent(userId)}&secret=${encodeURIComponent(secret)}&email=${encodeURIComponent(email)}`;
  if (!userId || !secret) redirect(withQuery("/reimposta-password", { errore: "Link di recupero non valido." }));
  if (password.length < 8) redirect(withQuery(back, { errore: "La password deve avere almeno 8 caratteri." }));
  if (password !== confirm) redirect(withQuery(back, { errore: "Le due password non coincidono." }));
  let ok = false;
  try {
    await adminAccount().updateRecovery({ userId, secret, password });
    ok = true;
  } catch (e) {
    const type = e?.type || "";
    const msg = type === "user_invalid_token" ? "Il link di recupero Ã¨ scaduto o non Ã¨ valido: richiedine uno nuovo." : friendlyAuthError(e);
    redirect(withQuery("/reimposta-password", { errore: msg }));
  }
  if (ok) redirect("/login?ok=password-aggiornata");
}

export async function resendVerificationAction(fd: FormData) {
  const back = safeBack(fd.get("back"), "/area");
  const session = await getSessionUser();
  if (!session) redirect("/login");
  const { getSessionSecret } = await import("@/lib/auth");
  const secret = await getSessionSecret();
  let error = "";
  if (secret) {
    try {
      await sendVerificationEmail(secret);
    } catch (e) {
      error = getErrorMessage(e);
    }
  } else {
    error = "Sessione non trovata.";
  }
  redirect(withQuery(back, error ? { errore: "Invio email non riuscito: " + error } : { ok: "verifica-inviata" }));
}

/* --------------------------------- Pubblico -------------------------------- */

export async function subscribeMailingAction(fd: FormData) {
  const back = safeBack(fd.get("redirect_to"), "/");
  if (str(fd, "website")) redirect(withQuery(back, { mailing: "conferma-inviata" }));
  const limit = await rateLimit(await clientKey("mailing"), RATE_LIMITS.mailing.limit, RATE_LIMITS.mailing.windowMs);
  if (!limit.allowed) redirect(withQuery(back, { mailing: "errore-tentativi" }));
  const email = normalizeEmail(fd.get("email"));
  const firstName = str(fd, "first_name");
  const source = str(fd, "source") || "sito";
  if (!emailOk(email)) redirect(withQuery(back, { mailing: "errore-email" }));
  if (fd.get("consent") !== "on") redirect(withQuery(back, { mailing: "errore-consenso" }));
  let outcome = "conferma-inviata";
  try {
    await ensureAppReady();
    const existing = await listRows("mailing_subscribers", [Query.equal("email", [email])], 5);
    let token = "";
    if (existing[0]?.status === "confermato") {
      outcome = "gia-iscritto";
    } else {
      token = randomToken(20);
      if (existing[0]) {
        await updateRow("mailing_subscribers", existing[0].$id, {
          status: "in_attesa",
          token,
          first_name: firstName || existing[0].first_name || "",
          consent: true,
          unsubscribed_at: null,
        });
      } else {
        await createRow("mailing_subscribers", {
          email,
          first_name: firstName,
          status: "in_attesa",
          token,
          source,
          consent: true,
          created_at: new Date().toISOString(),
        });
      }
      try {
        await sendMailingConfirmation({ email, first_name: firstName, token });
      } catch (e) {
        console.warn("[mailing] conferma:", getErrorMessage(e));
        outcome = "conferma-non-inviata";
      }
    }
  } catch (e) {
    console.warn("[mailing] iscrizione:", getErrorMessage(e));
    outcome = "errore";
  }
  redirect(withQuery(back, { mailing: outcome }));
}

export async function contactAction(fd: FormData) {
  if (str(fd, "website")) redirect("/contatti?ok=messaggio-inviato");
  const limit = await rateLimit(await clientKey("contatti"), RATE_LIMITS.contact.limit, RATE_LIMITS.contact.windowMs);
  if (!limit.allowed) redirect(withQuery("/contatti", { errore: rateLimitMessage(limit) }));
  const name = str(fd, "name");
  const email = normalizeEmail(fd.get("email"));
  const phone = str(fd, "phone");
  const subject = str(fd, "subject");
  const message = str(fd, "message");
  let error = "";
  if (!name) error = "Inserisci il tuo nome.";
  else if (!emailOk(email)) error = "Inserisci un indirizzo email valido.";
  else if (message.length < 10) error = "Scrivi un messaggio di almeno 10 caratteri.";
  if (error) redirect(withQuery("/contatti", { errore: error }));
  try {
    await ensureAppReady();
    await createRow("contact_messages", {
      name,
      email,
      phone,
      subject: subject || "Messaggio dal sito",
      message,
      status: "nuovo",
      created_at: new Date().toISOString(),
    });
  } catch (e) {
    redirect(withQuery("/contatti", { errore: getErrorMessage(e) }));
  }
  redirect("/contatti?ok=messaggio-inviato");
}

export async function unsubscribeAction(fd: FormData) {
  const kind = str(fd, "k");
  const token = str(fd, "t");
  const id = str(fd, "id");
  let ok = false;
  try {
    if (kind === "s" && token) {
      const subs = await listRows("mailing_subscribers", [Query.equal("token", [token])], 1);
      if (subs[0]) {
        await updateRow("mailing_subscribers", subs[0].$id, {
          status: "disiscritto",
          consent: false,
          unsubscribed_at: new Date().toISOString(),
        });
        ok = true;
      }
    } else if (kind === "m" && token && id) {
      if (await verifyUnsubscribeToken(id, token)) {
        const member = await getRowSafe("members", id);
        if (member) {
          const prefs = mergePrefs(member.prefs);
          prefs.email_marketing = false;
          await updateRow("members", id, { prefs: JSON.stringify(prefs), updated_at: new Date().toISOString() });
          ok = true;
        }
      }
    }
  } catch (e) {
    console.warn("[unsubscribe]", getErrorMessage(e));
  }
  redirect(ok ? "/disiscrizione?ok=1" : "/disiscrizione?errore=1");
}

/* ------------------------------- Area atleta ------------------------------- */

async function requireMemberSession() {
  const session = await getSessionUser();
  if (!session) throw new Error("Devi effettuare l'accesso.");
  if (!session.member) throw new Error("La tua scheda socio non Ã¨ ancora collegata all'account.");
  return { session, member: session.member };
}

export async function saveProfileAction(fd: FormData) {
  let error = "";
  try {
    const { session, member } = await requireMemberSession();
    const patch: Record<string, any> = {
      first_name: str(fd, "first_name") || member.first_name || "",
      last_name: str(fd, "last_name") || member.last_name || "",
      fiscal_code: normalizeFiscalCode(fd.get("fiscal_code")),
      birth_date: parseDateFlexible(fd.get("birth_date")),
      gender: str(fd, "gender"),
      phone: str(fd, "phone"),
      address: str(fd, "address"),
      city: str(fd, "city"),
      province: str(fd, "province").toUpperCase(),
      postal_code: str(fd, "postal_code"),
      country: str(fd, "country") || "Italia",
      guardian_name: str(fd, "guardian_name"),
      guardian_phone: str(fd, "guardian_phone"),
      guardian_email: normalizeEmail(fd.get("guardian_email")),
      emergency_name: str(fd, "emergency_name"),
      emergency_phone: str(fd, "emergency_phone"),
      jersey_size: str(fd, "jersey_size"),
      updated_at: new Date().toISOString(),
    };
    if (!patch.first_name || !patch.last_name) throw new Error("Nome e cognome sono obbligatori.");
    if (patch.guardian_email && !emailOk(patch.guardian_email)) throw new Error("Email del tutore non valida.");
    await updateRow("members", member.$id, patch);
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "socio.profilo",
      entityType: "member",
      entityId: member.$id,
      summary: "Aggiornamento anagrafica dal portale socio",
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/area/profilo");
  redirect(error ? withQuery("/area/profilo", { errore: error }) : "/area/profilo?ok=salvato");
}

export async function savePreferencesAction(fd: FormData) {
  let error = "";
  try {
    const { session, member } = await requireMemberSession();
    const prefs = {
      email_service: bool(fd, "email_service"),
      email_marketing: bool(fd, "email_marketing"),
      telegram: bool(fd, "telegram"),
      push: bool(fd, "push"),
      inapp: bool(fd, "inapp"),
    };
    await updateRow("members", member.$id, { prefs: JSON.stringify(prefs), updated_at: new Date().toISOString() });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "socio.preferenze",
      entityType: "member",
      entityId: member.$id,
      summary: "Aggiornamento preferenze di comunicazione",
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/area/preferenze");
  redirect(error ? withQuery("/area/preferenze", { errore: error }) : "/area/preferenze?ok=salvato");
}

export async function uploadCertificateAction(fd: FormData) {
  let error = "";
  try {
    const { session, member } = await requireMemberSession();
    const file = getFile(fd, "file");
    const certType = str(fd, "cert_type") || "agonistico";
    const issuedOn = parseDateFlexible(fd.get("issued_on"));
    const expiresOn = parseDateFlexible(fd.get("expires_on"));
    const doctorName = str(fd, "doctor_name");
    if (!file) throw new Error("Seleziona il file del certificato (PDF o immagine).");
    if (file.size > 10 * 1024 * 1024) throw new Error("Il file supera il limite di 10 MB.");
    const mimeOk = ["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type || "");
    const extOk = /\.(pdf|jpe?g|png|webp)$/i.test(file.name);
    if (!mimeOk && !extOk) {
      throw new Error("Formato non supportato: carica un PDF o un'immagine JPG/PNG/WebP.");
    }
    if (!expiresOn) throw new Error("Inserisci la data di scadenza del certificato.");
    if (issuedOn && expiresOn < issuedOn) throw new Error("La scadenza non puÃ² precedere la data di emissione.");
    await ensureAppReady();
    const uploaded = await uploadPrivateDocument(Buffer.from(await file.arrayBuffer()), file.name);
    const { guessMime } = await import("@/lib/import");
    await createRow("medical_certificates", {
      member_id: member.$id,
      cert_type: certType,
      issued_on: issuedOn,
      expires_on: expiresOn,
      doctor_name: doctorName,
      file_id: uploaded.fileId,
      file_name: uploaded.name,
      mime_type: guessMime(uploaded.name),
      review_status: "in_attesa",
      notes: "",
      uploaded_by: session.user.$id,
      uploaded_at: new Date().toISOString(),
    });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "certificato.carica",
      entityType: "certificate",
      entityId: uploaded.fileId,
      summary: `Caricato certificato ${certType} con scadenza ${expiresOn}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/area/certificati");
  redirect(error ? withQuery("/area/certificati", { errore: error }) : "/area/certificati?ok=caricato");
}

export async function uploadMemberDocumentAction(fd: FormData) {
  let error = "";
  try {
    const { session, member } = await requireMemberSession();
    const file = getFile(fd, "file");
    if (!file) throw new Error("Seleziona un file.");
    if (file.size > 10 * 1024 * 1024) throw new Error("Il file supera il limite di 10 MB.");
    const uploaded = await uploadPrivateDocument(Buffer.from(await file.arrayBuffer()), file.name);
    const { guessMime } = await import("@/lib/import");
    await createRow("member_documents", {
      member_id: member.$id,
      doc_type: str(fd, "doc_type") || "documento",
      title: str(fd, "title") || file.name,
      file_id: uploaded.fileId,
      file_name: uploaded.name,
      mime_type: guessMime(uploaded.name),
      expires_on: parseDateFlexible(fd.get("expires_on")),
      notes: "",
      uploaded_by: session.user.$id,
      uploaded_at: new Date().toISOString(),
    });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "documento.carica",
      entityType: "document",
      entityId: uploaded.fileId,
      summary: "Caricato documento personale",
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/area/certificati");
  redirect(error ? withQuery("/area/certificati", { errore: error }) : "/area/certificati?ok=documento");
}

export async function submitOrderAction(fd: FormData) {
  const campaignId = str(fd, "campaign_id");
  const back = `/area/vestiario/${campaignId}`;
  let error = "";
  try {
    const { session, member } = await requireMemberSession();
    if (member.status !== "attivo") throw new Error("La tua iscrizione non Ã¨ ancora attiva: contatta la segreteria.");
    await ensureAppReady();
    const campaign = await getRowSafe("order_campaigns", campaignId);
    if (!campaign) throw new Error("Campagna ordini non trovata.");
    if (campaignEffectiveStatus(campaign) !== "open") throw new Error("La campagna ordini non Ã¨ aperta in questo momento.");
    const items = (await listAllRows("campaign_items", [Query.equal("campaign_id", [campaignId])], 200)).filter((i) => i.active !== false);
    // QuantitÃ  esistenti per questo socio (ordini non annullati)
    const existingOrders = (await listAllRows("clothing_orders", [Query.equal("campaign_id", [campaignId]), Query.equal("member_id", [member.$id])], 500)).filter(
      (o) => o.status !== "annullata",
    );
    const existingQty: Record<string, number> = {};
    for (const order of existingOrders) {
      const rows = await listAllRows("order_items", [Query.equal("order_id", [order.$id])], 500);
      for (const r of rows) {
        const key = `${r.campaign_item_id}|${r.variant_id}`;
        existingQty[key] = (existingQty[key] || 0) + Number(r.quantity || 0);
      }
    }
    const lines: Array<Record<string, any>> = [];
    let total = 0;
    for (const ci of items) {
      const garment = await getRowSafe("garments", ci.garment_id);
      if (!garment) continue;
      const variants = (await listAllRows("garment_variants", [Query.equal("garment_id", [ci.garment_id])], 200)).filter((v) => v.active !== false);
      for (const variant of variants) {
        const raw = fd.get(`qty_${ci.$id}_${variant.$id}`);
        const qty = Math.max(0, Math.min(99, Number.parseInt(String(raw || "0"), 10) || 0));
        if (qty <= 0) continue;
        if (ci.max_per_member && ci.max_per_member > 0) {
          const key = `${ci.$id}|${variant.$id}`;
          const already = existingQty[key] || 0;
          if (already + qty > ci.max_per_member) {
            throw new Error(`Massimo ${ci.max_per_member} pezzi per ${garment.name} (${variant.label || variant.size || ""}).`);
          }
        }
        const unit = Number(variant.price_cents || 0) > 0 ? Number(variant.price_cents) : Number(ci.price_cents || 0) > 0 ? Number(ci.price_cents) : Number(garment.base_price_cents || 0);
        lines.push({
          campaign_item_id: ci.$id,
          garment_id: garment.$id,
          variant_id: variant.$id,
          name_snapshot: garment.name || "Capo",
          variant_label: variant.label || [variant.size, variant.color].filter(Boolean).join(" Â· "),
          unit_price_cents: unit,
          quantity: qty,
          line_total_cents: unit * qty,
        });
        total += unit * qty;
      }
    }
    if (!lines.length) throw new Error("Seleziona almeno un capo e una quantitÃ .");
    const order = await createRow("clothing_orders", {
      campaign_id: campaignId,
      member_id: member.$id,
      order_number: makeOrderNumber(),
      status: "inviata",
      payment_status: total > 0 ? "da_pagare" : "esente",
      total_cents: total,
      notes: str(fd, "notes"),
      submitted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    for (const line of lines) {
      await createRow("order_items", { order_id: order.$id, ...line });
    }
    // Verifica dopo la scrittura (doppio invio o schede parallele): conta solo gli ordini precedenti e questo.
    const limits: Record<string, number> = {};
    for (const ci of items) {
      if (ci.max_per_member && ci.max_per_member > 0) limits[ci.$id] = Number(ci.max_per_member);
    }
    if (Object.keys(limits).length) {
      const orderKey = (o: any) => `${o.submitted_at || o.$createdAt || ""}|${o.$id}`;
      const currentKey = orderKey(order);
      const peers = (await listAllRows("clothing_orders", [Query.equal("campaign_id", [campaignId]), Query.equal("member_id", [member.$id])], 500)).filter(
        (o) => o.status !== "annullata" && orderKey(o) <= currentKey,
      );
      const qtyByKey: Record<string, number> = {};
      for (const peer of peers) {
        const rows = await listAllRows("order_items", [Query.equal("order_id", [peer.$id])], 500);
        for (const r of rows) {
          const key = `${r.campaign_item_id}|${r.variant_id}`;
          qtyByKey[key] = (qtyByKey[key] || 0) + Number(r.quantity || 0);
        }
      }
      const exceeded = lines.find((l) => limits[l.campaign_item_id] && (qtyByKey[`${l.campaign_item_id}|${l.variant_id}`] || 0) > limits[l.campaign_item_id]);
      if (exceeded) {
        await updateRow("clothing_orders", order.$id, { status: "annullata", updated_at: new Date().toISOString() });
        throw new Error(`Massimo ${limits[exceeded.campaign_item_id]} pezzi per ${exceeded.name_snapshot} (${exceeded.variant_label}): ordine non registrato.`);
      }
    }
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "ordine.crea",
      entityType: "clothing_order",
      entityId: order.$id,
      summary: `Ordine ${order.order_number} inviato (${lines.length} righe, totale ${(total / 100).toFixed(2)} â‚¬)`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/area/vestiario");
  redirect(error ? withQuery(back, { errore: error }) : withQuery("/area/vestiario", { ok: "ordine-inviato" }));
}

export async function registerEventAction(fd: FormData) {
  const eventId = str(fd, "event_id");
  let error = "";
  try {
    const { session, member } = await requireMemberSession();
    if (member.status !== "attivo") throw new Error("La tua iscrizione non Ã¨ ancora attiva: contatta la segreteria.");
    await ensureAppReady();
    const event = await getRowSafe("events", eventId);
    if (!event) throw new Error("Evento non trovato.");
    const state = eventRegistrationState(event);
    if (!state.open) throw new Error(state.reason || "Iscrizioni chiuse.");
    const mine = await listRows("event_registrations", [Query.equal("event_id", [eventId]), Query.equal("member_id", [member.$id])], 10);
    if (mine.some((r) => r.status !== "annullata")) throw new Error("Sei giÃ  iscritto a questo evento.");
    let status = "confermata";
    const max = Number(event.max_participants || 0);
    if (max > 0) {
      const confirmed = await listAllRows("event_registrations", [Query.equal("event_id", [eventId]), Query.equal("status", ["confermata"])], 5000);
      if (confirmed.length >= max) {
        if (event.waitlist_enabled) status = "lista_attesa";
        else throw new Error("Posti esauriti per questo evento.");
      }
    }
    const reg = await createRow("event_registrations", {
      event_id: eventId,
      member_id: member.$id,
      status,
      answers: JSON.stringify({}),
      bib_number: "",
      notes: "",
      registered_at: new Date().toISOString(),
      payment_status: Number(event.fee_cents || 0) > 0 ? "da_pagare" : "esente",
    });
    if (status === "confermata" && max > 0) {
      // Verifica dopo la scrittura: con richieste concorrenti vince chi si Ã¨ registrato prima (ordine deterministico).
      const confirmed = await listAllRows("event_registrations", [Query.equal("event_id", [eventId]), Query.equal("status", ["confermata"])], 5000);
      confirmed.sort(
        (a, b) => String(a.registered_at || a.$createdAt || "").localeCompare(String(b.registered_at || b.$createdAt || "")) || a.$id.localeCompare(b.$id),
      );
      const position = confirmed.findIndex((r) => r.$id === reg.$id);
      if (position < 0 || position >= max) {
        if (event.waitlist_enabled) {
          await updateRow("event_registrations", reg.$id, { status: "lista_attesa" });
          status = "lista_attesa";
        } else {
          await updateRow("event_registrations", reg.$id, { status: "annullata", cancelled_at: new Date().toISOString() });
          throw new Error("Posti esauriti per questo evento.");
        }
      }
    }
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "evento.iscrizione",
      entityType: "event_registration",
      entityId: reg.$id,
      summary: `Iscrizione a ${event.title} (${status})`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/area/eventi");
  redirect(error ? withQuery("/area/eventi", { errore: error }) : "/area/eventi?ok=iscritto");
}

export async function cancelRegistrationAction(fd: FormData) {
  const regId = str(fd, "registration_id");
  let error = "";
  let okMsg = "annullata";
  try {
    const { session, member } = await requireMemberSession();
    const reg = await getRowSafe("event_registrations", regId);
    if (!reg) throw new Error("Iscrizione non trovata.");
    if (reg.member_id !== member.$id && !hasPermission(session, "events.manage")) throw new Error("Non autorizzato.");
    if (reg.status === "annullata") throw new Error("Iscrizione giÃ  annullata.");
    const wasConfirmed = reg.status === "confermata";
    await updateRow("event_registrations", regId, { status: "annullata", cancelled_at: new Date().toISOString() });
    if (wasConfirmed) {
      const wait = await listAllRows("event_registrations", [Query.equal("event_id", [reg.event_id]), Query.equal("status", ["lista_attesa"])], 5000);
      wait.sort((a, b) => String(a.registered_at || "").localeCompare(String(b.registered_at || "")));
      const promoted = wait[0];
      if (promoted) {
        await updateRow("event_registrations", promoted.$id, { status: "confermata" });
        const pm = await getRowSafe("members", promoted.member_id);
        if (pm?.user_id) {
          const event = await getRowSafe("events", reg.event_id);
          await createNotification({
            userId: pm.user_id,
            title: "Sei stato ammesso dall'elenco d'attesa",
            body: `Il tuo posto per ${event?.title || "l'evento"} Ã¨ stato confermato.`,
            link: "/area/eventi",
          });
        }
        okMsg = "annullata-promosso";
      }
    }
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "evento.annulla",
      entityType: "event_registration",
      entityId: regId,
      summary: `Annullata iscrizione ${regId}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/area/eventi");
  revalidatePath("/gestione/eventi");
  const back = safeBack(fd.get("back"), "/area/eventi");
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: okMsg }));
}

export async function markNotificationsReadAction(fd: FormData) {
  const session = await getSessionUser();
  if (!session) redirect("/login");
  try {
    const unread = await listAllRows("notifications", [Query.equal("user_id", [session.user.$id])], 500);
    for (const n of unread.filter((x) => !x.read_at)) {
      await updateRow("notifications", n.$id, { read_at: new Date().toISOString() }).catch(() => undefined);
    }
  } catch (e) {
    console.warn("[notify] read:", getErrorMessage(e));
  }
  revalidatePath("/area/comunicazioni");
  redirect(safeBack(fd.get("back"), "/area/comunicazioni"));
}

export async function saveTelegramLinkCodeAction() {
  let error = "";
  try {
    const session = await getSessionUser();
    if (!session) throw new Error("Devi effettuare l'accesso.");
    const existing = await getRowSafe("telegram_links", session.user.$id);
    const code = randomToken(8).toUpperCase();
    await upsertRow("telegram_links", session.user.$id, {
      user_id: session.user.$id,
      link_code: code,
      code_expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      active: existing?.active && existing?.chat_id ? true : false,
      chat_id: existing?.chat_id || "",
      telegram_username: existing?.telegram_username || "",
      created_at: existing?.created_at || new Date().toISOString(),
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/area/preferenze");
  redirect(error ? withQuery("/area/preferenze", { errore: error }) : "/area/preferenze?telegram=1");
}

export async function unlinkTelegramAction() {
  try {
    const session = await getSessionUser();
    if (!session) throw new Error("Devi effettuare l'accesso.");
    await upsertRow("telegram_links", session.user.$id, {
      user_id: session.user.$id,
      chat_id: "",
      telegram_username: "",
      active: false,
      link_code: "",
      code_expires_at: null,
      created_at: new Date().toISOString(),
    });
  } catch (e) {
    console.warn("[telegram] unlink:", getErrorMessage(e));
  }
  revalidatePath("/area/preferenze");
  redirect("/area/preferenze?ok=telegram-scollegato");
}

/* --------------------------------- Admin soci ------------------------------- */

export async function adminCreateMemberAction(fd: FormData) {
  let error = "";
  let newId = "";
  try {
    const session = await requirePermission("members.write");
    await ensureAppReady();
    const first = str(fd, "first_name");
    const last = str(fd, "last_name");
    const email = normalizeEmail(fd.get("email"));
    if (!first || !last) throw new Error("Nome e cognome sono obbligatori.");
    if (email && !emailOk(email)) throw new Error("Email non valida.");
    const created = await createRow("members", {
      status: str(fd, "status") || "attivo",
      first_name: first,
      last_name: last,
      email,
      phone: str(fd, "phone"),
      fiscal_code: normalizeFiscalCode(fd.get("fiscal_code")),
      birth_date: parseDateFlexible(fd.get("birth_date")),
      gender: str(fd, "gender"),
      address: str(fd, "address"),
      city: str(fd, "city"),
      province: str(fd, "province").toUpperCase(),
      postal_code: str(fd, "postal_code"),
      country: str(fd, "country") || "Italia",
      jersey_size: str(fd, "jersey_size"),
      joined_on: parseDateFlexible(fd.get("joined_on")) || todayInRome(),
      prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
      notes: str(fd, "notes"),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    newId = created.$id;
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "socio.crea",
      entityType: "member",
      entityId: created.$id,
      summary: `Creato socio ${first} ${last}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/soci");
  redirect(error ? withQuery("/gestione/soci", { errore: error }) : `/gestione/soci/${newId}?ok=creato`);
}

export async function adminSaveMemberAction(fd: FormData) {
  const memberId = str(fd, "member_id");
  const back = `/gestione/soci/${memberId}`;
  let error = "";
  try {
    const session = await requirePermission("members.write");
    if (!memberId) throw new Error("Socio mancante.");
    const email = normalizeEmail(fd.get("email"));
    if (email && !emailOk(email)) throw new Error("Email non valida.");
    const tags = str(fd, "tags").split(/[;,]/).map((t) => t.trim()).filter(Boolean);
    await updateRow("members", memberId, {
      first_name: str(fd, "first_name"),
      last_name: str(fd, "last_name"),
      status: str(fd, "status") || "attivo",
      fiscal_code: normalizeFiscalCode(fd.get("fiscal_code")),
      birth_date: parseDateFlexible(fd.get("birth_date")),
      gender: str(fd, "gender"),
      email,
      phone: str(fd, "phone"),
      address: str(fd, "address"),
      city: str(fd, "city"),
      province: str(fd, "province").toUpperCase(),
      postal_code: str(fd, "postal_code"),
      country: str(fd, "country") || "Italia",
      guardian_name: str(fd, "guardian_name"),
      guardian_phone: str(fd, "guardian_phone"),
      guardian_email: normalizeEmail(fd.get("guardian_email")),
      emergency_name: str(fd, "emergency_name"),
      emergency_phone: str(fd, "emergency_phone"),
      jersey_size: str(fd, "jersey_size"),
      tags,
      notes: str(fd, "notes"),
      joined_on: parseDateFlexible(fd.get("joined_on")),
      updated_at: new Date().toISOString(),
    });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "socio.modifica",
      entityType: "member",
      entityId: memberId,
      summary: `Modificata scheda socio ${str(fd, "first_name")} ${str(fd, "last_name")}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath(back);
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "salvato" }));
}

export async function adminSetMemberStatusAction(fd: FormData) {
  const memberId = str(fd, "member_id");
  const status = str(fd, "status");
  const back = `/gestione/soci/${memberId}`;
  let error = "";
  try {
    const session = await requirePermission("members.write");
    if (!["in_attesa", "attivo", "sospeso", "cessato"].includes(status)) throw new Error("Stato non valido.");
    const patch: Record<string, any> = { status, updated_at: new Date().toISOString() };
    if (status === "attivo") {
      const member = await getRowSafe("members", memberId);
      if (member && !member.joined_on) patch.joined_on = todayInRome();
    }
    await updateRow("members", memberId, patch);
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "socio.stato",
      entityType: "member",
      entityId: memberId,
      summary: `Stato socio impostato a ${status}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath(back);
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "stato-aggiornato" }));
}

export async function adminAddMembershipAction(fd: FormData) {
  const memberId = str(fd, "member_id");
  const back = `/gestione/soci/${memberId}`;
  let error = "";
  try {
    const session = await requirePermission("memberships.manage");
    const season = Number.parseInt(str(fd, "season_year"), 10) || Number(todayInRome().slice(0, 4));
    const typeId = str(fd, "membership_type_id");
    const type = typeId ? await getRowSafe("membership_types", typeId) : null;
    const fee = cents(fd, "fee");
    const status = str(fd, "status") || "attiva";
    const paymentStatus = str(fd, "payment_status") || "da_pagare";
    await createRow("memberships", {
      member_id: memberId,
      season_year: season,
      membership_type_id: typeId,
      membership_type_name: type?.name || str(fd, "membership_type_name") || "Ordinario",
      federation: str(fd, "federation"),
      card_number: str(fd, "card_number"),
      status,
      issued_on: parseDateFlexible(fd.get("issued_on")) || todayInRome(),
      valid_from: parseDateFlexible(fd.get("valid_from")) || todayInRome(),
      valid_until: parseDateFlexible(fd.get("valid_until")),
      fee_cents: fee,
      payment_status: paymentStatus,
      paid_on: paymentStatus === "pagato" ? parseDateFlexible(fd.get("paid_on")) || todayInRome() : "",
      payment_method: paymentStatus === "pagato" ? str(fd, "payment_method") : "",
      receipt_no: str(fd, "receipt_no"),
      notes: str(fd, "notes"),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "tesseramento.crea",
      entityType: "membership",
      entityId: memberId,
      summary: `Creato tesseramento ${season}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath(back);
  revalidatePath("/gestione/tesseramenti");
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "tesseramento" }));
}

export async function adminRecordPaymentAction(fd: FormData) {
  const back = safeBack(fd.get("back"), "/gestione/tesseramenti");
  let error = "";
  try {
    const session = await requirePermission("payments.manage");
    const memberId = str(fd, "member_id");
    const targetType = str(fd, "target_type");
    const targetId = str(fd, "target_id");
    const amount = cents(fd, "amount");
    if (!memberId || !targetType || !targetId) throw new Error("Dati pagamento incompleti.");
    if (amount <= 0) throw new Error("Inserisci un importo valido.");
    const paidOn = parseDateFlexible(fd.get("paid_on")) || todayInRome();
    const method = str(fd, "method") || "bonifico";
    await createRow("payments", {
      member_id: memberId,
      target_type: targetType,
      target_id: targetId,
      amount_cents: amount,
      method,
      paid_on: paidOn,
      reference: str(fd, "reference"),
      receipt_no: str(fd, "receipt_no"),
      notes: str(fd, "notes"),
      recorded_by: session.user.$id,
      created_at: new Date().toISOString(),
    });
    if (bool(fd, "mark_paid")) {
      if (targetType === "membership") {
        await updateRow("memberships", targetId, {
          payment_status: "pagato",
          paid_on: paidOn,
          payment_method: method,
          updated_at: new Date().toISOString(),
        });
      } else if (targetType === "clothing_order") {
        await updateRow("clothing_orders", targetId, { payment_status: "pagato", updated_at: new Date().toISOString() });
      } else if (targetType === "event_registration") {
        await updateRow("event_registrations", targetId, { payment_status: "pagato" });
      }
    }
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "pagamento.registra",
      entityType: targetType,
      entityId: targetId,
      summary: `Registrato pagamento ${(amount / 100).toFixed(2)} â‚¬ (${method})`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath(back);
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "pagamento" }));
}

export async function adminSaveMembershipTypeAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("memberships.manage");
    const name = str(fd, "name");
    if (!name) throw new Error("Nome tipo mancante.");
    await createRow("membership_types", {
      name,
      code: slugify(name),
      default_fee_cents: cents(fd, "default_fee"),
      active: true,
      sort_order: 50,
    });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "tesseramento.tipo",
      entityType: "membership_type",
      summary: `Aggiunto tipo tesseramento ${name}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/tesseramenti");
  redirect(error ? withQuery("/gestione/tesseramenti", { errore: error }) : "/gestione/tesseramenti?ok=tipo");
}

export async function adminUploadCertificateAction(fd: FormData) {
  const memberId = str(fd, "member_id");
  const back = safeBack(fd.get("back"), `/gestione/soci/${memberId}`);
  let error = "";
  try {
    const session = await requirePermission("certificates.verify");
    const file = getFile(fd, "file");
    if (!file) throw new Error("Seleziona un file.");
    if (file.size > 10 * 1024 * 1024) throw new Error("Il file supera 10 MB.");
    if (!/\.(pdf|jpe?g|png|webp)$/i.test(file.name)) throw new Error("Formato certificato non supportato (PDF, JPG, PNG, WebP).");
    const expiresOn = parseDateFlexible(fd.get("expires_on"));
    if (!expiresOn) throw new Error("Inserisci la scadenza.");
    const uploaded = await uploadPrivateDocument(Buffer.from(await file.arrayBuffer()), file.name);
    const { guessMime } = await import("@/lib/import");
    await createRow("medical_certificates", {
      member_id: memberId,
      cert_type: str(fd, "cert_type") || "agonistico",
      issued_on: parseDateFlexible(fd.get("issued_on")),
      expires_on: expiresOn,
      doctor_name: str(fd, "doctor_name"),
      file_id: uploaded.fileId,
      file_name: uploaded.name,
      mime_type: guessMime(uploaded.name),
      review_status: "in_attesa",
      notes: "Caricato da operatore",
      uploaded_by: session.user.$id,
      uploaded_at: new Date().toISOString(),
    });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "certificato.carica-operatore",
      entityType: "member",
      entityId: memberId,
      summary: "Caricato certificato per conto del socio",
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath(back);
  revalidatePath("/gestione/certificati");
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "certificato-caricato" }));
}

export async function reviewCertificateAction(fd: FormData) {
  const certId = str(fd, "cert_id");
  const decision = str(fd, "decision");
  const back = safeBack(fd.get("back"), "/gestione/certificati");
  let error = "";
  try {
    const session = await requirePermission("certificates.verify");
    const cert = await getRowSafe("medical_certificates", certId);
    if (!cert) throw new Error("Certificato non trovato.");
    if (!["approve", "reject"].includes(decision)) throw new Error("Decisione non valida.");
    const patch: Record<string, any> = {
      review_status: decision === "approve" ? "approvato" : "rifiutato",
      verified_by: session.user.$id,
      verified_at: new Date().toISOString(),
      rejection_reason: decision === "reject" ? str(fd, "rejection_reason") || "Certificato non valido o illeggibile" : "",
    };
    await updateRow("medical_certificates", certId, patch);
    const member = await getRowSafe("members", cert.member_id);
    if (member?.user_id) {
      await createNotification({
        userId: member.user_id,
        title: decision === "approve" ? "Certificato approvato" : "Certificato rifiutato",
        body:
          decision === "approve"
            ? `Il tuo certificato Ã¨ stato verificato. Scadenza: ${cert.expires_on || "â€”"}.`
            : `Il tuo certificato Ã¨ stato rifiutato: ${patch.rejection_reason}`,
        link: "/area/certificati",
        category: "servizio",
      });
    }
    if (decision === "approve" && member?.email) {
      await sendVerificationApprovedEmail({
        to: member.email,
        name: `${member.first_name || ""} ${member.last_name || ""}`.trim() || member.email,
        expiresOn: cert.expires_on || "",
      });
    }
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: decision === "approve" ? "certificato.approva" : "certificato.rifiuta",
      entityType: "certificate",
      entityId: certId,
      summary: `${decision === "approve" ? "Approvato" : "Rifiutato"} certificato di ${member ? `${member.first_name || ""} ${member.last_name || ""}` : cert.member_id}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/certificati");
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: decision === "approve" ? "approvato" : "rifiutato" }));
}

export async function adminAnonymizeMemberAction(fd: FormData) {
  const memberId = str(fd, "member_id");
  const back = `/gestione/soci/${memberId}`;
  let error = "";
  try {
    const session = await requirePermission("members.write");
    if (!memberId) throw new Error("Socio mancante.");
    if (str(fd, "confirm").toUpperCase() !== "ANONIMIZZA") throw new Error("Scrivi ANONIMIZZA per confermare l'operazione.");
    const member = await getRowSafe("members", memberId);
    if (!member) throw new Error("Socio non trovato.");
    if (member.user_id && member.user_id === session.user.$id) {
      throw new Error("Non puoi anonimizzare il tuo stesso account.");
    }
    await anonymizeMember(memberId, {
      userId: session.user.$id,
      name: session.user.name || session.user.email,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/soci");
  revalidatePath(back);
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "anonimizzato" }));
}

export async function adminUploadDocumentAction(fd: FormData) {
  const memberId = str(fd, "member_id");
  const back = safeBack(fd.get("back"), `/gestione/soci/${memberId}`);
  let error = "";
  try {
    const session = await requirePermission("members.write");
    const file = getFile(fd, "file");
    if (!file) throw new Error("Seleziona un file.");
    if (file.size > 10 * 1024 * 1024) throw new Error("Il file supera 10 MB.");
    const uploaded = await uploadPrivateDocument(Buffer.from(await file.arrayBuffer()), file.name);
    const { guessMime } = await import("@/lib/import");
    await createRow("member_documents", {
      member_id: memberId,
      doc_type: str(fd, "doc_type") || "documento",
      title: str(fd, "title") || file.name,
      file_id: uploaded.fileId,
      file_name: uploaded.name,
      mime_type: guessMime(uploaded.name),
      issued_on: parseDateFlexible(fd.get("issued_on")),
      expires_on: parseDateFlexible(fd.get("expires_on")),
      notes: str(fd, "notes"),
      uploaded_by: session.user.$id,
      uploaded_at: new Date().toISOString(),
    });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "documento.carica-operatore",
      entityType: "member",
      entityId: memberId,
      summary: "Caricato documento per conto del socio",
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath(back);
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "documento-caricato" }));
}

/* ------------------------------- Admin vestiario ---------------------------- */

export async function saveGarmentAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    const id = str(fd, "garment_id");
    const name = str(fd, "name");
    if (!name) throw new Error("Nome capo mancante.");
    const data: Record<string, any> = {
      name,
      slug: slugify(str(fd, "slug") || name),
      description: str(fd, "description"),
      category: str(fd, "category") || "Abbigliamento",
      base_price_cents: cents(fd, "base_price"),
      active: bool(fd, "active"),
      sort_order: Number(str(fd, "sort_order")) || 0,
    };
    const image = getFile(fd, "image");
    if (image) {
      const uploaded = await uploadMedia(Buffer.from(await image.arrayBuffer()), image.name);
      data.image_file_id = uploaded.fileId;
    }
    if (id) {
      await updateRow("garments", id, data);
    } else {
      await createRow("garments", { ...data, created_at: new Date().toISOString() });
    }
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "vestiario.capo",
      entityType: "garment",
      entityId: id || data.slug,
      summary: `${id ? "Modificato" : "Creato"} capo ${name}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : "/gestione/vestiario?ok=capo");
}

export async function saveVariantAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    const garmentId = str(fd, "garment_id");
    if (!garmentId) throw new Error("Capo mancante.");
    const label = str(fd, "label") || [str(fd, "size"), str(fd, "color")].filter(Boolean).join(" Â· ");
    if (!label) throw new Error("Inserisci almeno taglia o colore.");
    await createRow("garment_variants", {
      garment_id: garmentId,
      label,
      size: str(fd, "size"),
      color: str(fd, "color"),
      sku: str(fd, "sku"),
      price_cents: cents(fd, "price"),
      active: bool(fd, "active"),
      sort_order: Number(str(fd, "sort_order")) || 0,
    });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "vestiario.variante",
      entityType: "garment",
      entityId: garmentId,
      summary: `Aggiunta variante ${label}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : "/gestione/vestiario?ok=variante");
}

export async function saveCampaignAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    const id = str(fd, "campaign_id");
    const name = str(fd, "name");
    if (!name) throw new Error("Nome campagna mancante.");
    const opensAt = localInputToIso(fd.get("opens_at"));
    const closesAt = localInputToIso(fd.get("closes_at"));
    if (opensAt && closesAt && closesAt <= opensAt) throw new Error("La chiusura deve essere successiva all'apertura.");
    const data: Record<string, any> = {
      name,
      slug: slugify(str(fd, "slug") || name) || `campagna-${Date.now()}`,
      season: str(fd, "season"),
      description: str(fd, "description"),
      opens_at: opensAt || null,
      closes_at: closesAt || null,
      status: str(fd, "status") || "draft",
      pickup_info: str(fd, "pickup_info"),
      terms_md: str(fd, "terms_md"),
      sort_order: Number(str(fd, "sort_order")) || 0,
    };
    if (id) await updateRow("order_campaigns", id, data);
    else await createRow("order_campaigns", { ...data, created_at: new Date().toISOString() });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "vestiario.campagna",
      entityType: "order_campaign",
      entityId: id || data.slug,
      summary: `${id ? "Modificata" : "Creata"} campagna ${name} (${data.status})`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : "/gestione/vestiario?ok=campagna");
}

export async function addCampaignItemAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    const campaignId = str(fd, "campaign_id");
    const garmentId = str(fd, "garment_id");
    if (!campaignId || !garmentId) throw new Error("Seleziona campagna e capo.");
    await createRow("campaign_items", {
      campaign_id: campaignId,
      garment_id: garmentId,
      price_cents: cents(fd, "price"),
      max_per_member: Number(str(fd, "max_per_member")) || 0,
      active: true,
      sort_order: Number(str(fd, "sort_order")) || 0,
    });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "vestiario.articolo",
      entityType: "order_campaign",
      entityId: campaignId,
      summary: "Aggiunto capo alla campagna",
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : "/gestione/vestiario?ok=articolo");
}

export async function updateOrderStatusAction(fd: FormData) {
  const orderId = str(fd, "order_id");
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    await updateRow("clothing_orders", orderId, {
      status: str(fd, "status") || "confermata",
      payment_status: str(fd, "payment_status") || "da_pagare",
      notes: str(fd, "notes"),
      updated_at: new Date().toISOString(),
      processed_by: session.user.$id,
    });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "vestiario.ordine",
      entityType: "clothing_order",
      entityId: orderId,
      summary: "Aggiornato stato ordine",
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : "/gestione/vestiario?ok=ordine");
}

/* --------------------------------- Admin eventi ----------------------------- */

function uniqueSlug(base: string): string {
  return `${slugify(base) || "evento"}-${Math.random().toString(36).slice(2, 6)}`;
}

export async function saveEventAction(fd: FormData) {
  let error = "";
  let id = str(fd, "event_id");
  try {
    const session = await requirePermission("events.manage");
    const title = str(fd, "title");
    if (!title) throw new Error("Titolo evento mancante.");
    const existing = id ? await getRowSafe("events", id) : null;
    let slug = slugify(str(fd, "slug") || existing?.slug || title) || uniqueSlug(title);
    if (!existing) {
      const duplicate = await listRows("events", [Query.equal("slug", [slug])], 1).catch(() => []);
      if (duplicate[0]) slug = uniqueSlug(slug);
    }
    const startAt = localInputToIso(fd.get("start_at"));
    const endAt = localInputToIso(fd.get("end_at"));
    if (endAt && startAt && endAt < startAt) throw new Error("La fine non puÃ² precedere l'inizio.");
    const status = str(fd, "status") || "draft";
    const data: Record<string, any> = {
      slug,
      title,
      type: str(fd, "type") || "evento",
      description: str(fd, "description"),
      location_name: str(fd, "location_name"),
      address: str(fd, "address"),
      start_at: startAt || null,
      end_at: endAt || null,
      reg_opens_at: localInputToIso(fd.get("reg_opens_at")) || null,
      reg_closes_at: localInputToIso(fd.get("reg_closes_at")) || null,
      max_participants: Number(str(fd, "max_participants")) || 0,
      waitlist_enabled: bool(fd, "waitlist_enabled"),
      fee_cents: cents(fd, "fee"),
      payment_note: str(fd, "payment_note"),
      status,
    };
    const cover = getFile(fd, "cover");
    if (cover) {
      const uploaded = await uploadMedia(Buffer.from(await cover.arrayBuffer()), cover.name);
      data.cover_file_id = uploaded.fileId;
    }
    if (status === "published") data.published_at = existing?.published_at || new Date().toISOString();
    if (id) {
      await updateRow("events", id, data);
    } else {
      const created = await createRow("events", { ...data, created_at: new Date().toISOString() });
      id = created.$id;
    }
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "evento.salva",
      entityType: "event",
      entityId: id,
      summary: `${existing ? "Modificato" : "Creato"} evento ${title}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/eventi");
  revalidatePath("/eventi");
  redirect(error ? withQuery("/gestione/eventi", { errore: error }) : withQuery("/gestione/eventi", { ok: "evento" }));
}

export async function updateRegistrationAdminAction(fd: FormData) {
  const regId = str(fd, "registration_id");
  const eventId = str(fd, "event_id");
  const back = `/gestione/eventi/${eventId}`;
  let error = "";
  try {
    const session = await requirePermission("events.manage");
    await updateRow("event_registrations", regId, {
      status: str(fd, "status") || "confermata",
      payment_status: str(fd, "payment_status") || "da_pagare",
      bib_number: str(fd, "bib_number"),
      notes: str(fd, "notes"),
    });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "evento.iscrizione-admin",
      entityType: "event_registration",
      entityId: regId,
      summary: "Aggiornata iscrizione evento",
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath(back);
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "iscrizione" }));
}

/* ------------------------------ Admin comunicazioni ------------------------- */

export async function sendCampaignAction(fd: FormData) {
  let error = "";
  let ok = "inviata";
  const mode = str(fd, "mode") || "send";
  try {
    const session = await requirePermission("communications.send");
    const title = str(fd, "title");
    const subject = str(fd, "subject") || title;
    const bodyMd = str(fd, "body_md");
    if (!title || !bodyMd) throw new Error("Titolo e testo sono obbligatori.");
    const category = (str(fd, "category") || "informativa") as "servizio" | "informativa" | "marketing";
    if (mode === "test") {
      const to = normalizeEmail(fd.get("test_email")) || session.user.email;
      if (!emailOk(to)) throw new Error("Email di prova non valida.");
      await sendTestEmail(to, session.user.name || to, subject, bodyMd);
      ok = "test-inviato";
    } else {
      const kind = str(fd, "audience_kind") || "members";
      const audience: Record<string, any> = { kind: kind === "members_mailing" ? "members" : kind };
      if (kind === "members" || kind === "members_mailing") {
        audience.status = str(fd, "audience_status") || "attivo";
        const filter = str(fd, "audience_filter") || "all";
        audience.filter = filter;
        if (filter === "tag") audience.tag = str(fd, "audience_tag");
        if (filter === "event") {
          audience.event_id = str(fd, "audience_event");
          const event = audience.event_id ? await getRowSafe("events", audience.event_id).catch(() => null) : null;
          audience.event_title = event?.title || "";
        }
        audience.includeSubscribers = kind === "members_mailing" ? true : bool(fd, "include_subscribers");
      }
      const channelsRaw = fd.getAll("channels").map(String).filter((c) => ["email", "inapp", "telegram", "push", "telegram_channel"].includes(c));
      const channels = (category === "marketing" ? ["email"] : channelsRaw.length ? channelsRaw : ["inapp"]) as any;
      const telegramChannel = category !== "marketing" && channels.includes("telegram_channel");
      const cleanChannels = channels.filter((c: string) => c !== "telegram_channel");
      let scheduledAt = "";
      if (mode === "schedule") {
        scheduledAt = localInputToIso(fd.get("scheduled_at"));
        if (!scheduledAt) throw new Error("Indica data e ora di invio.");
        ok = "programmata";
      }
      const res = await dispatchCampaign({
        title,
        subject,
        bodyMd,
        category,
        channels: cleanChannels,
        audience,
        scheduledAt,
        telegramChannel,
        createdBy: session.user.$id,
      });
      await logAudit({
        actorUserId: session.user.$id,
        actorName: session.user.name || session.user.email,
        action: "comunicazione.invia",
        entityType: "message",
        entityId: res.messageId || "",
        summary: `${scheduledAt ? "Programmata" : "Inviata"} comunicazione "${title}" a ${res.recipients} destinatari (${res.queued} consegne)`,
      });
    }
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/comunicazioni");
  redirect(error ? withQuery("/gestione/comunicazioni", { errore: error }) : withQuery("/gestione/comunicazioni", { ok }));
}

export async function saveCommunicationTemplateAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("communications.send");
    const id = str(fd, "template_id");
    const name = str(fd, "name");
    const subject = str(fd, "subject");
    const bodyMd = str(fd, "body_md");
    if (!name) throw new Error("Nome template mancante.");
    if (!bodyMd) throw new Error("Testo template mancante.");
    const channel = str(fd, "channel") || "email";
    const category = str(fd, "category") || "informativa";
    if (!["email", "inapp", "telegram", "push", "telegram_channel"].includes(channel)) {
      throw new Error("Canale template non valido.");
    }
    if (!["servizio", "informativa", "marketing"].includes(category)) {
      throw new Error("Categoria template non valida.");
    }
    const data: Record<string, any> = {
      name,
      channel,
      category,
      subject: subject || name,
      body_md: bodyMd,
      active: bool(fd, "active"),
    };
    if (id) await updateRow("communication_templates", id, data);
    else await createRow("communication_templates", data);
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "template.salva",
      entityType: "communication_template",
      entityId: id || name,
      summary: `${id ? "Modificato" : "Creato"} template "${name}" (${channel})`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/comunicazioni");
  redirect(error ? withQuery("/gestione/comunicazioni", { errore: error }) : "/gestione/comunicazioni?ok=template");
}

export async function deleteCommunicationTemplateAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("communications.send");
    const id = str(fd, "template_id");
    if (!id) throw new Error("Template mancante.");
    const template = await getRowSafe("communication_templates", id);
    await deleteRowSafe("communication_templates", id);
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "template.elimina",
      entityType: "communication_template",
      entityId: id,
      summary: `Eliminato template "${template?.name || id}"`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/comunicazioni");
  redirect(error ? withQuery("/gestione/comunicazioni", { errore: error }) : "/gestione/comunicazioni?ok=template-eliminato");
}

export async function setupTelegramAction() {
  let message = "";
  let ok = false;
  try {
    await requirePermission("settings.manage");
    const base = await getBaseUrl();
    const res = await setupTelegramWebhook(base);
    ok = res.ok;
    message = res.message;
  } catch (e) {
    message = getErrorMessage(e);
  }
  redirect(ok ? "/gestione/impostazioni?ok=telegram" : withQuery("/gestione/impostazioni", { errore: message }));
}

export async function runCronNowAction() {
  let message = "";
  let ok = false;
  try {
    const session = await requirePermission("settings.manage");
    const released = await releaseScheduledMessages();
    const reminders = await runReminders();
    const processed = await processQueue(60);
    const importCleanup = await cleanupStaleImportFiles(7).catch(() => ({ batches: 0, files: 0 }));
    message = `Rilasciati ${released} messaggi programmati; promemoria eseguiti (${reminders.certificates} certificati, ${reminders.memberships} tessere, ${reminders.campaigns} campagne, ${reminders.birthdays} compleanni); coda: ${processed.sent} inviati, ${processed.retry} in attesa, ${processed.failed} falliti; file import temporanei rimossi: ${importCleanup.files}.`;
    ok = true;
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "sistema.cron",
      entityType: "system",
      summary: message.slice(0, 250),
    });
  } catch (e) {
    message = getErrorMessage(e);
  }
  revalidatePath("/gestione/impostazioni");
  redirect(ok ? withQuery("/gestione/impostazioni", { ok: "cron", msg: message }) : withQuery("/gestione/impostazioni", { errore: message }));
}

export async function refreshTickFunctionAction() {
  let message = "";
  let ok = false;
  try {
    await requirePermission("settings.manage");
    const res = await refreshTickFunctionStatus();
    ok = res.ok;
    message = res.message;
  } catch (e) {
    message = getErrorMessage(e);
  }
  revalidatePath("/gestione/impostazioni");
  revalidatePath("/gestione/messa-in-esercizio");
  redirect(ok ? withQuery("/gestione/impostazioni", { ok: "function", msg: message }) : withQuery("/gestione/impostazioni", { errore: message }));
}

export async function deployFunctionAction() {
  let message = "";
  let ok = false;
  try {
    await requirePermission("settings.manage");
    const res = await deployTickFunction();
    ok = res.ok;
    message = res.message;
  } catch (e) {
    message = getErrorMessage(e);
  }
  revalidatePath("/gestione/impostazioni");
  redirect(ok ? withQuery("/gestione/impostazioni", { ok: "function", msg: message }) : withQuery("/gestione/impostazioni", { errore: message }));
}

/* --------------------------- Segreti di sistema ---------------------------- */

const ROTATE_CONFIRM = "RIGENERA";

function requireRotateConfirmation(fd: FormData): void {
  if (str(fd, "confirm").toUpperCase() !== ROTATE_CONFIRM) {
    throw new Error(`Scrivi ${ROTATE_CONFIRM} per confermare la rigenerazione.`);
  }
}

async function markSecretRotated(system: Record<string, any>, key: "cron" | "telegram_webhook" | "brevo_webhook") {
  system.secrets_rotated_at = { ...(system.secrets_rotated_at || {}), [key]: new Date().toISOString() };
}

/** Rigenera `cron_secret` e ridistribuisce la Function (il nuovo segreto finisce nelle variabili). */
export async function rotateCronSecretAction(fd: FormData) {
  let message = "";
  let ok = false;
  try {
    const session = await requirePermission("settings.manage");
    requireRotateConfirmation(fd);
    const system = await getSystemConfig();
    // I link firmati col vecchio cron restano validi: il segreto legacy viene conservato e accettato in verifica.
    if (system.cron_secret) system.unsubscribe_legacy_secret = `${system.cron_secret}::unsub`;
    system.cron_secret = generateSystemSecret("cron");
    await markSecretRotated(system, "cron");
    await setSetting("system", system);
    const deploy = await deployTickFunction({ force: true });
    const base = await getBaseUrl().catch(() => "");
    const telegram = isTelegramConfigured()
      ? await setupTelegramWebhook(base).catch((error) => ({ ok: false, message: getErrorMessage(error) }))
      : null;
    ok = deploy.ok && (!telegram || telegram.ok);
    message = deploy.ok
      ? `${deploy.message}${telegram ? ` Telegram: ${telegram.message}` : ""} I link di disiscrizione giÃ  inviati restano validi.`
      : `Segreto cron rigenerato, ma la Function non Ã¨ stata aggiornata: ${deploy.message}`;
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "sistema.segreto-ruotato",
      entityType: "settings",
      entityId: "system",
      summary: `Rigenerato il segreto cron (Function: ${deploy.ok ? "ridistribuita" : "non aggiornata"})`,
      metadata: { secret: "cron", deploy: deploy.ok },
    });
  } catch (e) {
    message = getErrorMessage(e);
  }
  revalidatePath("/gestione/impostazioni");
  redirect(ok ? withQuery("/gestione/impostazioni", { ok: "segreto", msg: message }) : withQuery("/gestione/impostazioni", { errore: message }));
}

/** Rigenera il segreto del webhook Telegram e, se il token bot Ã¨ presente, lo riconfigura. */
export async function rotateTelegramWebhookSecretAction(fd: FormData) {
  let message = "";
  let ok = false;
  try {
    const session = await requirePermission("settings.manage");
    requireRotateConfirmation(fd);
    const system = await getSystemConfig();
    system.telegram_webhook_secret = generateSystemSecret("telegram_webhook");
    await markSecretRotated(system, "telegram_webhook");
    await setSetting("system", system);
    if (isTelegramConfigured()) {
      const res = await setupTelegramWebhook(await getBaseUrl());
      ok = res.ok;
      message = res.ok
        ? `${res.message} Il vecchio segreto non Ã¨ piÃ¹ valido.`
        : `Segreto rigenerato, ma il webhook non Ã¨ stato aggiornato: ${res.message}`;
    } else {
      ok = true;
      message = "Segreto rigenerato. TELEGRAM_BOT_TOKEN non Ã¨ impostato: il webhook andrÃ  configurato a mano quando colleghi il bot.";
    }
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "sistema.segreto-ruotato",
      entityType: "settings",
      entityId: "system",
      summary: `Rigenerato il segreto del webhook Telegram${ok ? "" : " (webhook non aggiornato)"}`,
      metadata: { secret: "telegram_webhook", webhook: ok },
    });
  } catch (e) {
    message = getErrorMessage(e);
  }
  revalidatePath("/gestione/impostazioni");
  redirect(ok ? withQuery("/gestione/impostazioni", { ok: "segreto", msg: message }) : withQuery("/gestione/impostazioni", { errore: message }));
}

/** Rigenera il token del webhook Brevo: se la chiave API c'Ã¨, l'URL viene aggiornato su Brevo; altrimenti va incollato a mano. */
export async function rotateBrevoWebhookSecretAction(fd: FormData) {
  let message = "";
  let ok = false;
  try {
    const session = await requirePermission("settings.manage");
    requireRotateConfirmation(fd);
    const system = await getSystemConfig();
    system.brevo_webhook_secret = generateSystemSecret("brevo_webhook");
    await markSecretRotated(system, "brevo_webhook");
    await setSetting("system", system);
    const base = await getBaseUrl();
    const sync = await syncBrevoWebhook({ appUrl: base, secret: String(system.brevo_webhook_secret) }).catch((error) => ({
      ok: false,
      action: "failed" as const,
      message: getErrorMessage(error),
    }));
    const manualUrl = `${base}/api/webhooks/brevo?token=${system.brevo_webhook_secret}`;
    if (sync.ok) {
      ok = true;
      message = `${sync.message} Nessun intervento richiesto in Brevo.`;
    } else {
      ok = false;
      message = `${sync.message} Aggiorna a mano il webhook in Brevo â†’ Transactional â†’ Webhook: ${manualUrl}`;
    }
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "sistema.segreto-ruotato",
      entityType: "settings",
      entityId: "system",
      summary: `Rigenerato il segreto del webhook Brevo (Brevo: ${sync.action})`,
      metadata: { secret: "brevo_webhook", brevo: sync.action },
    });
  } catch (e) {
    message = getErrorMessage(e);
  }
  revalidatePath("/gestione/impostazioni");
  redirect(ok ? withQuery("/gestione/impostazioni", { ok: "segreto", msg: message }) : withQuery("/gestione/impostazioni", { errore: message }));
}

/** Allinea i servizi collegati: segreti mancanti, Function cron, webhook Telegram e webhook Brevo. */
export async function syncServicesAction(fd: FormData) {
  let message = "";
  let ok = false;
  try {
    const session = await requirePermission("settings.manage");
    if (str(fd, "confirm").toUpperCase() !== ROTATE_CONFIRM) {
      throw new Error(`Scrivi ${ROTATE_CONFIRM} per confermare l'allineamento.`);
    }
    const result = await syncAllServices();
    ok = result.summary.done;
    message = result.actions.join(" ");
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "sistema.servizi-allineati",
      entityType: "settings",
      entityId: "system",
      summary: `Allineamento servizi: ${result.summary.allineati} allineati, ${result.summary.daAllineare} da allineare, ${result.summary.errori} errori`,
      metadata: { actions: result.actions, summary: result.summary },
    });
  } catch (e) {
    message = getErrorMessage(e);
  }
  revalidatePath("/gestione/impostazioni");
  revalidatePath("/gestione/messa-in-esercizio");
  redirect(ok ? withQuery("/gestione/impostazioni", { ok: "servizi", msg: message }) : withQuery("/gestione/impostazioni", { errore: message }));
}

/* ------------------------------ Admin sponsor e messaggi --------------------- */

export async function saveSponsorAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("content.manage");
    const id = str(fd, "sponsor_id");
    const name = str(fd, "name");
    if (!name) throw new Error("Nome sponsor mancante.");
    const data: Record<string, any> = {
      name,
      url: str(fd, "url"),
      tier: str(fd, "tier"),
      sort_order: Number(str(fd, "sort_order")) || 0,
      active: bool(fd, "active"),
    };
    const logo = getFile(fd, "logo");
    if (logo) {
      const uploaded = await uploadMedia(Buffer.from(await logo.arrayBuffer()), logo.name);
      data.logo_file_id = uploaded.fileId;
    }
    if (id) {
      await updateRow("sponsors", id, data);
    } else {
      await createRow("sponsors", data);
    }
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "sponsor.salva",
      entityType: "sponsor",
      entityId: id || name,
      summary: `${id ? "Modificato" : "Creato"} sponsor ${name}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/sponsor");
  revalidatePath("/");
  redirect(error ? withQuery("/gestione/sponsor", { errore: error }) : "/gestione/sponsor?ok=sponsor");
}

export async function deleteSponsorAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("content.manage");
    const id = str(fd, "sponsor_id");
    if (!id) throw new Error("Sponsor mancante.");
    const sponsor = await getRowSafe("sponsors", id);
    await deleteRowSafe("sponsors", id);
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "sponsor.elimina",
      entityType: "sponsor",
      entityId: id,
      summary: `Eliminato sponsor ${sponsor?.name || id}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/sponsor");
  revalidatePath("/");
  redirect(error ? withQuery("/gestione/sponsor", { errore: error }) : "/gestione/sponsor?ok=sponsor-eliminato");
}

export async function adminUpdateContactMessageAction(fd: FormData) {
  const id = str(fd, "message_id");
  let error = "";
  try {
    const session = await requirePermission("content.manage");
    const status = str(fd, "status") || "letto";
    if (!["nuovo", "letto", "archiviato"].includes(status)) throw new Error("Stato messaggio non valido.");
    await updateRow("contact_messages", id, { status });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "messaggio.stato",
      entityType: "contact_message",
      entityId: id,
      summary: `Messaggio dal sito impostato a ${status}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/messaggi");
  redirect(error ? withQuery("/gestione/messaggi", { errore: error }) : "/gestione/messaggi?ok=messaggio");
}

export async function adminDeleteContactMessageAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("content.manage");
    const id = str(fd, "message_id");
    await deleteRowSafe("contact_messages", id);
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "messaggio.elimina",
      entityType: "contact_message",
      entityId: id,
      summary: "Eliminato messaggio dal modulo contatti",
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/messaggi");
  redirect(error ? withQuery("/gestione/messaggi", { errore: error }) : "/gestione/messaggi?ok=messaggio-eliminato");
}

/* --------------------------------- Admin contenuti -------------------------- */

export async function saveNewsAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("content.manage");
    const id = str(fd, "news_id");
    const title = str(fd, "title");
    if (!title) throw new Error("Titolo mancante.");
    const existing = id ? await getRowSafe("news_posts", id) : null;
    let slug = slugify(str(fd, "slug") || existing?.slug || title) || uniqueSlug(title);
    if (!existing) {
      const duplicate = await listRows("news_posts", [Query.equal("slug", [slug])], 1).catch(() => []);
      if (duplicate[0]) slug = uniqueSlug(slug);
    }
    const status = str(fd, "status") || "draft";
    const data: Record<string, any> = {
      slug,
      title,
      excerpt: str(fd, "excerpt"),
      body_md: str(fd, "body_md"),
      category: str(fd, "category") || "Club",
      status,
      published_at: status === "published" ? existing?.published_at || new Date().toISOString() : existing?.published_at || null,
      author_name: session.user.name || session.user.email || "Redazione",
      updated_at: new Date().toISOString(),
    };
    const cover = getFile(fd, "cover");
    if (cover) {
      const uploaded = await uploadMedia(Buffer.from(await cover.arrayBuffer()), cover.name);
      data.cover_file_id = uploaded.fileId;
    }
    if (id) await updateRow("news_posts", id, data);
    else await createRow("news_posts", { ...data, created_at: new Date().toISOString() });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "news.salva",
      entityType: "news",
      entityId: id || slug,
      summary: `${existing ? "Modificata" : "Creata"} news ${title}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/contenuti");
  revalidatePath("/news");
  redirect(error ? withQuery("/gestione/contenuti", { errore: error }) : withQuery("/gestione/contenuti", { ok: "news" }));
}

export async function deleteNewsAction(fd: FormData) {
  let error = "";
  try {
    await requirePermission("content.manage");
    const id = str(fd, "news_id");
    await deleteRowSafe("news_posts", id);
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/contenuti");
  revalidatePath("/news");
  redirect(error ? withQuery("/gestione/contenuti", { errore: error }) : withQuery("/gestione/contenuti", { ok: "news-eliminata" }));
}

export async function savePageAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("content.manage");
    const slug = slugify(str(fd, "slug"));
    if (!slug) throw new Error("Slug pagina mancante.");
    await upsertRow("site_pages", slug, {
      slug,
      title: str(fd, "title"),
      subtitle: str(fd, "subtitle"),
      body_md: str(fd, "body_md"),
      status: str(fd, "status") || "published",
      updated_at: new Date().toISOString(),
      updated_by: session.user.$id,
    });
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "pagina.salva",
      entityType: "site_page",
      entityId: slug,
      summary: `Aggiornata pagina ${slug}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/contenuti");
  redirect(error ? withQuery("/gestione/contenuti", { errore: error }) : withQuery("/gestione/contenuti", { ok: "pagina" }));
}

/* ------------------------------ Admin utenti e ruoli ------------------------ */

export async function saveRolePermissionsAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("users.manage");
    const roleId = str(fd, "role_id");
    const role = await getRowSafe("roles", roleId);
    if (!role) throw new Error("Ruolo non trovato.");
    const selected = roleId === "admin" ? [...ALL_PERMISSION_KEYS] : fd.getAll("permissions").map(String).filter((p) => (ALL_PERMISSION_KEYS as string[]).includes(p));
    const existing = await listAllRows("role_permissions", [Query.equal("role_id", [roleId])], 500);
    for (const row of existing) await deleteRowSafe("role_permissions", row.$id);
    for (const permission of selected) {
      await createRow("role_permissions", { role_id: roleId, permission });
    }
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "ruolo.permessi",
      entityType: "role",
      entityId: roleId,
      summary: `Aggiornati permessi del ruolo ${role.name || roleId} (${selected.length})`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/utenti");
  redirect(error ? withQuery("/gestione/utenti", { errore: error }) : "/gestione/utenti?ok=permessi");
}

export async function createRoleAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("users.manage");
    const name = str(fd, "name");
    if (!name) throw new Error("Nome ruolo mancante.");
    const slug = (slugify(str(fd, "slug") || name) || `ruolo-${Date.now()}`).slice(0, 36).replace(/-+$/g, "");
    if (await getRowSafe("roles", slug)) throw new Error("Esiste giÃ  un ruolo con questo nome.");
    await createRow(
      "roles",
      { name, slug, description: str(fd, "description"), is_system: false, sort_order: 50 },
      slug,
    );
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "ruolo.crea",
      entityType: "role",
      entityId: slug,
      summary: `Creato ruolo ${name}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/utenti");
  redirect(error ? withQuery("/gestione/utenti", { errore: error }) : "/gestione/utenti?ok=ruolo");
}

export async function addOperatorAction(fd: FormData) {
  let error = "";
  let emailSent = true;
  try {
    const session = await requirePermission("users.manage");
    const name = str(fd, "name");
    const email = normalizeEmail(fd.get("email"));
    const roleId = str(fd, "role_id");
    if (!name || !emailOk(email) || !roleId) throw new Error("Nome, email e ruolo sono obbligatori.");
    if (!(await getRowSafe("roles", roleId))) throw new Error("Ruolo non valido.");
    await ensureAppReady();
    const res = await createOperatorAccount({ name, email, roleId });
    emailSent = res.emailSent;
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "utente.operatore",
      entityType: "user",
      entityId: res.userId,
      summary: `Creato operatore ${name} (${email}) con ruolo ${roleId}`,
    });
  } catch (e) {
    error = friendlyAuthError(e);
  }
  revalidatePath("/gestione/utenti");
  redirect(
    error
      ? withQuery("/gestione/utenti", { errore: error })
      : withQuery("/gestione/utenti", { ok: "operatore", email: emailSent ? "inviata" : "non-inviata" }),
  );
}

export async function removeUserRoleAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("users.manage");
    const rowId = str(fd, "role_row_id");
    const row = await getRowSafe("user_roles", rowId);
    if (!row) throw new Error("Assegnazione non trovata.");
    if (row.role_id === "admin") {
      const admins = await listAllRows("user_roles", [Query.equal("role_id", ["admin"])], 100);
      if (admins.length <= 1) throw new Error("Non puoi rimuovere l'ultimo amministratore.");
    }
    await deleteRowSafe("user_roles", rowId);
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "utente.ruolo-rimosso",
      entityType: "user",
      entityId: row.user_id,
      summary: `Rimosso ruolo ${row.role_id} a ${row.user_email || row.user_id}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/utenti");
  redirect(error ? withQuery("/gestione/utenti", { errore: error }) : "/gestione/utenti?ok=ruolo-rimosso");
}

/* --------------------------------- Impostazioni ----------------------------- */

export async function saveSettingsAction(fd: FormData) {
  const section = str(fd, "section");
  let error = "";
  try {
    const session = await requirePermission("settings.manage");
    if (section === "site") {
      const current = await getSetting<any>("site", {});
      const keys = [
        "club_name",
        "city",
        "tagline",
        "hero_kicker",
        "hero_title",
        "hero_text",
        "about_short",
        "email",
        "phone",
        "address",
        "instagram",
        "facebook",
        "strava",
        "youtube",
        "iban",
        "iban_holder",
        "payment_instructions",
        "membership_note",
        "weekly_ride",
        "founded_year",
        "newsletter_text",
      ];
      const next = { ...current };
      for (const k of keys) next[k] = str(fd, k);
      await setSetting("site", next);
    } else if (section === "email") {
      const fromEmail = normalizeEmail(fd.get("from_email"));
      if (fromEmail && !emailOk(fromEmail)) throw new Error("Email mittente non valida.");
      await setSetting("email", {
        from_email: fromEmail,
        from_name: str(fd, "from_name") || "Pedale Bellariese",
        reply_to: normalizeEmail(fd.get("reply_to")),
      });
    } else if (section === "telegram") {
      await setSetting("telegram", {
        channel_id: str(fd, "channel_id"),
        channel_name: str(fd, "channel_name"),
      });
    } else if (section === "reminders") {
      await setSetting("reminders", {
        certificate_warning_days: Math.max(1, Math.min(365, Number(str(fd, "certificate_warning_days")) || 30)),
        cert_days_before: str(fd, "cert_days_before") || "60, 30, 15, 7, 1",
        membership_days_before: str(fd, "membership_days_before") || "30, 15, 7, 1",
        campaign_days_before: str(fd, "campaign_days_before") || "3, 1",
        birthday_digest: bool(fd, "birthday_digest"),
        birthday_digest_day: Math.max(1, Math.min(7, Number(str(fd, "birthday_digest_day")) || 1)),
      });
    } else {
      throw new Error("Sezione impostazioni non valida.");
    }
    await logAudit({
      actorUserId: session.user.$id,
      actorName: session.user.name || session.user.email,
      action: "impostazioni.salva",
      entityType: "settings",
      entityId: section,
      summary: `Aggiornate impostazioni ${section}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/impostazioni");
  redirect(error ? withQuery("/gestione/impostazioni", { errore: error }) : "/gestione/impostazioni?ok=salvato");
}

/* ------------------------------------ Import -------------------------------- */

export async function runImportAction(fd: FormData) {
  let error = "";
  let batchId = "";
  const batchIdInput = str(fd, "batch_id");
  try {
    const session = await requirePermission("import.manage");
    await ensureAppReady();
    const actor = { userId: session.user.$id, name: session.user.name || session.user.email || "Operatore" };
    if (batchIdInput) {
      const existingBatch = await getRowSafe("import_batches", batchIdInput);
      if (!existingBatch) throw new Error("Lotto di analisi non trovato.");
      const manifest = parseJson<any>(existingBatch.files, null);
      const sheet = manifest?.sheet;
      if (!sheet?.fileId) {
        throw new Error("I file di questa analisi non sono piÃ¹ disponibili: ricarica i file e rilancia l'analisi.");
      }
      const sheetBuffer = Buffer.from(await downloadFileFromBucket(BUCKETS.documents, sheet.fileId));
      let archiveBuffer: Buffer | null = null;
      let archiveName = "";
      if (manifest?.archive?.fileId) {
        archiveBuffer = Buffer.from(await downloadFileFromBucket(BUCKETS.documents, manifest.archive.fileId));
        archiveName = manifest.archive.name || "allegati.zip";
      }
      const result = await importMembersAndDocuments({
        fileBuffer: sheetBuffer,
        fileName: sheet.name || existingBatch.file_name || "soci.xlsx",
        archiveBuffer,
        archiveName,
        dryRun: false,
        updateExisting: manifest.updateExisting !== false,
        actor,
        batchId: existingBatch.$id,
      });
      await updateRow("import_batches", existingBatch.$id, {
        status: "completato",
        completed_at: new Date().toISOString(),
        stats: JSON.stringify(result),
        files: "",
      }).catch(() => undefined);
      for (const item of [manifest.sheet, manifest.archive].filter(Boolean)) {
        if (item?.fileId) await deleteFileFromBucket(BUCKETS.documents, item.fileId).catch(() => undefined);
      }
      batchId = existingBatch.$id;
    } else {
      const file = getFile(fd, "file");
      if (!file) throw new Error("Seleziona un file CSV o Excel.");
      if (file.size > 15 * 1024 * 1024) throw new Error("Il file soci supera 15 MB.");
      const archiveFile = getFile(fd, "archive");
      if (archiveFile && archiveFile.size > 25 * 1024 * 1024) throw new Error("L'archivio allegati supera 25 MB.");
      const dryRun = bool(fd, "dry_run");
      const updateExisting = bool(fd, "update_existing");
      const sheetBuffer = Buffer.from(await file.arrayBuffer());
      const archiveBuffer = archiveFile ? Buffer.from(await archiveFile.arrayBuffer()) : null;
      const result = await importMembersAndDocuments({
        fileBuffer: sheetBuffer,
        fileName: file.name,
        archiveBuffer,
        archiveName: archiveFile?.name,
        dryRun,
        updateExisting,
        actor,
      });
      let targetBatchId = result.batchId || "";
      if (dryRun) {
        let filesJson = "";
        let storedSheet: { fileId: string; name: string } | null = null;
        try {
          const uploadedSheet = await uploadPrivateDocument(sheetBuffer, file.name);
          storedSheet = { fileId: uploadedSheet.fileId, name: uploadedSheet.name };
          const manifest: Record<string, any> = {
            sheet: storedSheet,
            archive: null,
            updateExisting,
          };
          if (archiveBuffer && archiveFile) {
            try {
              const uploadedArchive = await uploadPrivateDocument(archiveBuffer, archiveFile.name);
              manifest.archive = { fileId: uploadedArchive.fileId, name: uploadedArchive.name };
            } catch (archiveError) {
              console.warn("[import] archivio temporaneo:", getErrorMessage(archiveError));
            }
          }
          filesJson = JSON.stringify(manifest);
        } catch (uploadError) {
          console.warn("[import] file temporanei:", getErrorMessage(uploadError));
          if (storedSheet?.fileId) {
            await deleteFileFromBucket(BUCKETS.documents, storedSheet.fileId).catch(() => undefined);
          }
          filesJson = "";
        }
        const batch = await createRow("import_batches", {
          kind: "analisi",
          file_name: file.name,
          status: "analisi",
          stats: JSON.stringify(result),
          files: filesJson,
          created_by: session.user.$id,
          created_at: new Date().toISOString(),
        });
        targetBatchId = batch.$id;
      } else if (targetBatchId) {
        await updateRow("import_batches", targetBatchId, {
          status: "completato",
          completed_at: new Date().toISOString(),
          stats: JSON.stringify(result),
        });
      }
      batchId = targetBatchId;
    }
  } catch (e) {
    error = getErrorMessage(e);
  }
  if (error) {
    redirect(withQuery("/gestione/importa", { errore: error, batch: batchIdInput || batchId || null }));
  }
  redirect(withQuery("/gestione/importa", { batch: batchId }));
}

export async function seedDemoDataAction(): Promise<{ ok: boolean; message: string; created: number; skipped: number }> {
  "use server";
  await requirePermission("settings.manage");
  await ensureAppReady();
  const { seedDemoData } = await import("@/lib/demo-seed");
  const result = await seedDemoData();
  return {
    ok: result.ok,
    message: result.message,
    created: result.created,
    skipped: result.skipped,
  };
}

