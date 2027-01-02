"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createSessionCookie,
  setSessionCookieCookie,
  getSessionUser,
  hasPermission,
  requirePermission,
  loginWithPassword,
  registerWithPassword,
  createAccountToken,
  verifyAccountToken,
  markEmailVerified,
  createOperatorInviteToken,
  acceptOperatorInvite,
  resetPassword,
  verifyCurrentPassword,
  activateMemberWizard,
  logOutCurrent,
  verifySessionCookie,
  findUserByEmail,
} from "@/lib/data/auth";
import { logAudit } from "@/lib/audit";
import { DEFAULT_MEMBER_PREFS, mergePrefs } from "@/lib/defaults";
import { anonymizeMember } from "@/lib/gdpr";
import {
  clearMfaRecoveryCodes,
  clearMfaSetup,
  clearPendingMfa,
  generateTotpSetup,
  getMfaRecord,
  getMfaSetup,
  getPendingMfa,
  newRecoveryCodes,
  saveMfaRecord,
  saveMfaRecoveryCodes,
  saveMfaSetup,
  savePendingMfa,
  verifyAndConsumeRecoveryCode,
  verifyTotpCode,
} from "@/lib/mfa";
import { RATE_LIMITS, clientIp, clientKey, rateLimit, rateLimitMessage } from "@/lib/rate-limit";
import {
  campaignEffectiveStatus,
  eventRegistrationState,
  makeOrderNumber,
  orderStage,
  orderStatusLabel,
} from "@/lib/domain";
import {
  applyDeliveryToItems,
  applyDeliveryToStock,
  planDelivery,
  variantStock,
} from "@/lib/clothing";
import {
  EMAIL_IMAGE_UPLOAD_MAX_BYTES,
  cleanImageAlt,
  orphanCommunicationImages,
} from "@/lib/communication-images";
import {
  COMMUNICATION_ATTACHMENT_MAX_BYTES,
  COMMUNICATION_ATTACHMENT_MAX_COUNT,
  normalizeCommunicationAttachmentIds,
  normalizeCommunicationAttachmentRefs,
  orphanCommunicationAttachments,
  validateCommunicationAttachmentFile,
  type CommunicationAttachmentRef,
} from "@/lib/communication-attachments";
import { buildAudienceSegment } from "@/lib/audience-segments";
import { canCancelScheduledMessage } from "@/lib/campaign-status";
import { queuePublishNoticeDraft } from "@/lib/publish-notify-server";
import {
  cleanInviteRoleIds, cleanPermissionOverrides, effectiveInvitePermissions, inviteGrantAllowed,
  operatorInviteDisplayStatus, parseOperatorInviteToken, validateOperatorInviteExpiry,
} from "@/lib/operator-invites";
import { canApproveMemberLink, duplicateIdentityConflicts, identityMatch, identityMismatch } from "@/lib/member-linking";
import { cleanOnboardingProgress, onboardingProgress, visibleOnboardingFlows } from "@/lib/onboarding";
import { friendlyMemberInviteError } from "@/lib/member-invite";
import {
  createPhoneChallenge, maskEmail, maskPhone, normalizeIdentitySettings, normalizePhone,
  phoneIsVerified, smsProviderConfigured, validateFiscalCode, verifyPhoneChallenge,
  type PhoneVerificationChannel,
} from "@/lib/identity-validation";
import { unlinkSocialFollow, updateSocialFollow, type SocialPlatform } from "@/lib/social-follow";
import { getRolePermissionsMap } from "@/lib/auth";
import { parseCustomFields, serializeCustomFields, validateEventAnswers } from "@/lib/event-custom-fields";
import {
  guardianEmails,
  isMinorOn,
  legacyGuardianFields,
  parseGuardiansInput,
  validateGuardiansForMinor,
} from "@/lib/guardians";
import {
  buildConsentLogRows,
  buildEnrollmentForm,
  enrollmentRequestNumber,
  normalizeEnrollmentSlug,
  parseEnrollmentConsents,
  uniqueEnrollmentSlug,
  validateEnrollmentSubmission,
} from "@/lib/enrollment-forms";
import { ICS_IMPORT_MAX_BYTES, markIcsDuplicates, parseIcsEvents } from "@/lib/ics-import";
import { invalidateContent } from "@/lib/content-cache";
import { importMembersAndDocuments } from "@/lib/import";
import { normalizeImportPreset } from "@/lib/import-presets";
import { buildMembershipReminder } from "@/lib/membership-reminder";
import { buildMembershipRenewal } from "@/lib/membership-renewal";
import {
  buildInstallmentPlan,
  installmentPaymentReason,
  markInstallmentPaid,
  membershipHasUnpaidBalance,
  membershipInstallments,
  summarizeMembershipInstallments,
} from "@/lib/membership-installments";
import {
  buildStripeCheckoutParams,
  parseStripePaymentToken,
  resolveStripePaymentTarget,
  stripeCheckoutReturnUrls,
  stripePaymentToken,
  type StripeTargetType,
} from "@/lib/stripe";
import { createPaymentWithReceiptNumber, recordAdminPaymentWithReceiptNumber } from "@/lib/payment-recording";
import { createStripeCheckoutSession, loadStripePaymentState } from "@/lib/stripe-server";
import { normalizeSeasonSettings, planSeasonTypeCopies } from "@/lib/seasons";
import { getSeasonSettings } from "@/lib/seasons-server";
import {
  applySeasonClosure,
  seasonClosureSummary,
  validateSeasonCloseConfirmation,
} from "@/lib/season-closure";
import { loadSeasonClosureSources } from "@/lib/season-closure-server";
import { buildEventDuplicate } from "@/lib/event-duplicate";
import { notifyEventCancellation, notifyEventChanges } from "@/lib/event-change-server";
import { notifyExpenseBudgetOverrun } from "@/lib/expense-budget-alert-server";
import {
  buildWaitlistPromotionEmail,
  isWaitlistRegistration,
  selectFirstWaitlisted,
  selectWaitlistPromotionTarget,
} from "@/lib/waitlist-promotion";
import { EXPENSE_CATEGORIES, EXPENSE_PAYMENT_METHODS, normalizeExpenseCategory } from "@/lib/expenses";
import {
  buildReimbursementExpenseDescription,
  isReimbursementPaid,
  normalizeReimbursement,
} from "@/lib/reimbursements";
import { buildExpenseReceiptFileName, validateExpenseReceiptFile } from "@/lib/expense-receipt";
import { validateMyAcsiPdf, myAcsiDocPatch } from "@/lib/myacsi-documents";
import { normalizeExpenseBudgets } from "@/lib/expense-budget";
import {
  EXPENSE_IMPORT_MAX_BYTES,
  EXPENSE_IMPORT_MAX_ROWS,
  buildExpenseImportPreview,
  countExpenseImportDuplicates,
  emptyExpenseImportPreview,
  parseExpenseImportFile,
  validateExpenseImportDrafts,
  type ExpenseImportPreview,
} from "@/lib/expense-import";
import { normalizeSupplier, supplierKey } from "@/lib/suppliers";
import {
  SUPPLIER_IMPORT_MAX_BYTES,
  SUPPLIER_IMPORT_MAX_ROWS,
  buildSupplierImportPreview,
  countSupplierImportDuplicates,
  emptySupplierImportPreview,
  parseSupplierImportFile,
  validateSupplierImportDrafts,
  type SupplierImportPreview,
} from "@/lib/supplier-import";
import {
  MEMBERSHIP_IMPORT_MAX_BYTES,
  MEMBERSHIP_IMPORT_MAX_ROWS,
  buildMembershipImportPreview,
  countMembershipImportDuplicates,
  emptyMembershipImportPreview,
  parseMembershipImportFile,
  validateMembershipImportDrafts,
  type MembershipImportPreview,
} from "@/lib/membership-import";
import { buildMeetingMinutes, meetingMinutesTypeLabel } from "@/lib/meeting-minutes";
import { saveGuideMarkdown } from "@/lib/guide-server";
import {
  buildRecurringOccurrences,
  buildSeriesOccurrenceData,
  shiftSeriesOccurrenceDates,
  validateEventRecurrence,
  type EventRecurrence,
} from "@/lib/event-recurrence";
import {
  MEMBERSHIP_REMINDER_RULE,
  buildBulkReminderSummary,
  planBulkMembershipReminders,
} from "@/lib/membership-reminder-bulk";
import {
  PUBLIC_BALANCE_SEND_RULE,
  buildPublicBalanceReportMessage,
  buildPublicBalanceSendSummary,
  planPublicBalanceReportRecipients,
} from "@/lib/public-balance-send";
import { buildPublicBalanceReport, normalizePublicBalanceSettings } from "@/lib/public-balance";
import { loadPrimaNota } from "@/lib/prima-nota-server";
import {
  dispatchCampaign,
  emailLayout,
  getEmailConfig,
  getSystemConfig,
  getVapidKeys,
  isTelegramConfigured,
  queueBulkMessage,
  processQueue,
  memberRecipients,
  sendEmailNow,
  sendTelegramMessage,
  sendMailingConfirmation,
  sendTestEmail,
  sendVerificationApprovedEmail,
  setupTelegramWebhook,
  verifyUnsubscribeToken,
  createNotification,
} from "@/lib/notifications";
import { syncAllServices } from "@/lib/services-sync";
import {
  cancelClothingOrder,
  createOrderSnapshot,
  emailOrderDocuments,
  loadOrderCatalog,
  notifyClothingOrder,
  parseOrderForm,
  retryClothingOrderNotification,
  sendClothingOrderConfirmation,
  safeOrderSnapshot,
  saveClothingOrder,
} from "@/lib/order-flow-server";
import type { OrderDocumentKind } from "@/lib/order-flow";
import type { OrderDocumentFormat } from "@/lib/order-flow-server";
import { syncBrevoWebhook } from "@/lib/brevo";
import { generateSystemSecret } from "@/lib/utils";
import { ALL_PERMISSION_KEYS } from "@/lib/permissions";
import { canRemoveUserRole, canSaveRolePermissions } from "@/lib/privacy-rbac";
import {
  getBaseUrl,
  getErrorMessage,
  formatDate,
  fullName,
  isValidEmail,
  euro,
  localInputToIso,
  markdownToText,
  normalizeEmail,
  normalizeFiscalCode,
  parseDateFlexible,
  parseEuroToCents,
  parseJson,
  randomToken,
  slugify,
  todayInRome,
  truncate,
} from "@/lib/utils";
import {
  createDoc,
  docRef,
  updateDoc,
  deleteDoc,
  getDoc,
  upsertDoc,
  listDocs,
  listAllDocs,
  countDocs,
  where,
  orderBy,
  getSetting,
  setSetting,
  getBatch,
  runTransaction,
  FieldValue,
  Timestamp,
  COLLECTIONS,
} from "@/lib/data/db";
import {
  uploadMedia,
  uploadPrivateDocument,
  uploadPrivateFile,
  downloadPrivateFile,
  deleteStoredFile,
} from "@/lib/storage";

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
function parseInviteGrant(fd:FormData,fallbackRole=""){
 const roleIds=cleanInviteRoleIds({roleIds:fd.getAll("role_ids").map(String),roleId:str(fd,"role_id")||fallbackRole});
 const grant:string[]=[],deny:string[]=[];
 for(const key of ALL_PERMISSION_KEYS){const v=str(fd,`override_${key}`);if(v==="grant")grant.push(key);if(v==="deny")deny.push(key);}
 return{roleIds,permissionOverrides:roleIds.includes("admin")?{grant:[],deny:[]}:cleanPermissionOverrides({grant,deny},ALL_PERMISSION_KEYS)};
}
async function validateInviteGrant(session:any,grant:{roleIds:string[];permissionOverrides:any}){
 if(!grant.roleIds.length)throw new Error("Seleziona almeno un ruolo.");
 const roles=await Promise.all(grant.roleIds.map(id=>getDoc(COLLECTIONS.roles,id)));
 if(roles.some(r=>!r))throw new Error("Uno dei ruoli selezionati non è valido.");
 const effective=effectiveInvitePermissions(await getRolePermissionsMap(),grant.roleIds,grant.permissionOverrides,[...ALL_PERMISSION_KEYS]);
 if(!inviteGrantAllowed({inviterIsAdmin:session.isAdmin,inviterPermissions:session.permissions||[],roleIds:grant.roleIds,effectivePermissions:effective}))throw new Error("Non puoi concedere ruoli o permessi superiori ai tuoi.");
 return{roles,effectivePermissions:effective,roleNames:roles.map((r:any,i:number)=>String(r.name||grant.roleIds[i]))};
}

async function loadCampaignAttachments(fd: FormData): Promise<CommunicationAttachmentRef[]> {
  const ids = normalizeCommunicationAttachmentIds(fd.getAll("attachment_ids"));
  if (!ids.length) return [];
  if (ids.length > COMMUNICATION_ATTACHMENT_MAX_COUNT) {
    throw new Error(`Puoi allegare al massimo ${COMMUNICATION_ATTACHMENT_MAX_COUNT} documenti PDF a una comunicazione.`);
  }
  const rows = await Promise.all(ids.map((id) => getDoc(COLLECTIONS.communicationAttachments, id)));
  if (rows.some((row) => !row)) throw new Error("Un allegato selezionato non è più disponibile: ricaricalo.");
  return normalizeCommunicationAttachmentRefs(rows.filter(Boolean));
}

function friendlyAuthError(error: any): string {
  const type = error?.code || error?.type || "";
  if (type === "auth/invalid-credential" || type === "auth/wrong-password" || type === "auth/user-not-found") return "Email o password non corretti.";
  if (type === "auth/email-already-in-use") return "Esiste già un account con questa email.";
  if (type === "auth/weak-password") return "La password non rispetta i requisiti (almeno 8 caratteri).";
  if (type === "auth/operation-not-allowed") return "Operazione non consentita.";
  if (type === "auth/invalid-email") return "Email non valida.";
  if (type === "EMAIL_NOT_FOUND" || type === "INVALID_PASSWORD" || type === "INVALID_LOGIN_CREDENTIALS") return "Email o password non corretti.";
  if (type === "EMAIL_EXISTS") return "Esiste già un account con questa email.";
  if (type === "WEAK_PASSWORD") return "La password non rispetta i requisiti (almeno 8 caratteri).";
  if (type === "USER_DISABLED") return "Account disattivato: contatta la segreteria.";
  if (type === "TOO_MANY_ATTEMPTS_TRY_LATER") return "Troppi tentativi ravvicinati: riprova più tardi.";
  if (type === "OPERATION_NOT_ALLOWED" || type === "PASSWORD_LOGIN_DISABLED") return "Accesso con email e password non abilitato nel progetto Supabase.";
  if (type === "CONFIGURATION_NOT_FOUND") return "Configurazione Supabase mancante: imposta SUPABASE_URL e chiavi Supabase.";
  return getErrorMessage(error) || "Operazione non riuscita.";
}
function emailOk(email: string): boolean {
  return isValidEmail(email);
}
/** Legge i tutori dal modulo (JSON o campi legacy), li valida e allinea i campi legacy del tutore principale. */
function memberGuardianPatchFromForm(fd: FormData, birthDate: unknown) {
  const legacy = {
    guardianName: fd.get("guardian_name"),
    guardianFiscalCode: fd.get("guardian_fiscal_code"),
    guardianPhone: fd.get("guardian_phone"),
    guardianEmail: fd.get("guardian_email"),
  };
  const result = parseGuardiansInput(fd.get("guardians_json"), legacy);
  if (result.ok === false) throw new Error(result.error);
  const minorCheck = validateGuardiansForMinor(result.guardians, isMinorOn(birthDate, todayInRome()));
  if (minorCheck.ok === false) throw new Error(minorCheck.error);
  const primaryFields = legacyGuardianFields(result.guardians);
  return {
    guardians: result.guardians,
    guardianName: primaryFields.guardianName,
    guardianFiscalCode: primaryFields.guardianFiscalCode,
    guardianPhone: primaryFields.guardianPhone,
    guardianEmail: primaryFields.guardianEmail,
  };
}
function friendlyMfaError(error: any): string {
  const type = error?.code || error?.type || "";
  if (type === "auth/invalid-verification-code" || type === "auth/invalid-verification-id") {
    return "Codice non valido o scaduto. Riprova.";
  }
  if (type === "auth/missing-multi-factor-info") return "Autenticatore non trovato.";
  if (type === "auth/multi-factor-auth-required") return "Completa la verifica a due fattori per accedere.";
  return getErrorMessage(error) || "Verifica non riuscita.";
}

/* ---------------- Email account: verifica, reset password e invito operatore ---------------- */

async function sendVerificationEmailMessage(userId: string, email: string, name: string): Promise<void> {
  const token = await createAccountToken(userId, 7, "verifica-email");
  const base = await getBaseUrl();
  const link = `${base}/verifica-email?userId=${encodeURIComponent(userId)}&token=${encodeURIComponent(token)}`;
  const bodyMd = `Ciao${name ? ` ${name}` : ""},

benvenuto nel Pedale Bellariese. Conferma il tuo indirizzo email con un clic:

[Verifica la tua email](${link})

Se non sei stato tu, ignora questa email.`;
  await sendEmailNow({
    to: email,
    name: name || email,
    subject: "Verifica la tua email · Pedale Bellariese",
    html: emailLayout({ title: "Conferma la tua email", bodyMd }),
    text: markdownToText(bodyMd),
  });
}

async function sendPasswordResetEmailMessage(userId: string, email: string): Promise<void> {
  const token = await createAccountToken(userId, 2);
  const base = await getBaseUrl();
  const link = `${base}/reimposta-password?userId=${encodeURIComponent(userId)}&secret=${encodeURIComponent(token)}&email=${encodeURIComponent(email)}`;
  const bodyMd = `Hai chiesto di reimpostare la password dell'area soci del Pedale Bellariese.

[Scegli una nuova password](${link})

Il link è valido per 2 giorni. Se non sei stato tu, ignora questa email: la password attuale resta valida.`;
  await sendEmailNow({
    to: email,
    name: email,
    subject: "Reimposta la tua password · Pedale Bellariese",
    html: emailLayout({ title: "Reimposta la password", bodyMd }),
    text: markdownToText(bodyMd),
  });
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
      if ("idToken" in res) {
        await savePendingMfa({ sessionSecret: res.idToken, challengeId: res.uid, factor: "totp" });
        target = withQuery("/mfa", { next: next || null });
      } else {
        target = res.staff ? "/gestione" : next || "/area";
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
    const decoded = await verifySessionCookie(pending.sessionSecret).catch(() => null);
    if (!decoded) throw new Error("Verifica scaduta: accedi di nuovo.");
    const uid = decoded.uid;
    const record = await getMfaRecord(uid);
    if (!record?.enabled || !record.secret) throw new Error("La MFA non è più attiva: accedi di nuovo.");
    if (pending.factor === "recoveryCode") {
      const consumed = await verifyAndConsumeRecoveryCode(uid, code);
      if (!consumed) throw new Error("Codice di recupero non valido.");
    } else if (!verifyTotpCode(record.secret, code)) {
      throw new Error("Codice non valido o scaduto. Riprova.");
    }
    const sessionCookie = await createSessionCookie(pending.sessionSecret);
    await setSessionCookieCookie(sessionCookie);
    await clearPendingMfa();
    const user = decoded;
    const roles = await listDocs(COLLECTIONS.userRoles, [where("userId", "==", uid)], null, 20);
    const staff = roles.length > 0;
    await logAudit({
      actorUserId: uid,
      actorName: user?.name || user?.email || "",
      action: "auth.mfa",
      entityType: "user",
      entityId: uid,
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
    await savePendingMfa({ sessionSecret: pending.sessionSecret, challengeId: pending.challengeId, factor: "recoveryCode" });
    const decoded = await verifySessionCookie(pending.sessionSecret).catch(() => null);
    if (decoded) {
      await logAudit({
        actorUserId: decoded.uid,
        actorName: decoded.name || decoded.email || "",
        action: "auth.mfa-recupero",
        entityType: "user",
        entityId: decoded.uid,
        summary: "Richiesto accesso con codice di recupero MFA (telefono non disponibile)",
      });
    }
  } catch (e) {
    error = friendlyMfaError(e);
  }
  if (error) redirect(withQuery("/mfa", { errore: error, next: next || null }));
  redirect(withQuery("/mfa", { next: next || null, ok: "codice-recupero" }));
}

export async function mfaStartSetupAction(fd: FormData) {
  let error = "";
  try {
    const session = await getSessionUser();
    if (!session) throw new Error("Devi effettuare l'accesso.");
    if (!(await verifyCurrentPassword(session.email || "", str(fd, "password")))) {
      throw new Error("Password non corretta: configurazione MFA non avviata.");
    }
    const setup = await generateTotpSetup(session.uid);
    await saveMfaRecord(session.uid, { secret: setup.secret, enabled: false });
    await saveMfaSetup(setup);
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
    const setup = await getMfaSetup();
    if (!setup) throw new Error("Configurazione scaduta: ricomincia dalla pagina Sicurezza.");
    if (!/^\d{6}$/.test(otp)) throw new Error("Inserisci il codice a 6 cifre.");
    if (!verifyTotpCode(setup.secret, otp)) throw new Error("Codice non valido: controlla l'app di autenticazione e riprova.");
    const codes = newRecoveryCodes();
    await saveMfaRecord(session.uid, { secret: setup.secret, enabled: true, recoveryCodes: codes });
    await saveMfaRecoveryCodes(codes);
    await clearMfaSetup();
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "utente.mfa-configura",
      entityType: "user",
      entityId: session.uid,
      summary: "Attivata MFA TOTP con codici di recupero",
    });
  } catch (e) {
    error = friendlyMfaError(e);
  }
  revalidatePath("/gestione/sicurezza");
  redirect(error ? withQuery("/gestione/sicurezza", { errore: error }) : withQuery("/gestione/sicurezza", { ok: outcome }));
}

async function generateRecoveryCodes(): Promise<string[]> {
  return newRecoveryCodes();
}

export async function mfaEnableAction() {
  let error = "";
  try {
    const session = await getSessionUser();
    if (!session) throw new Error("Devi effettuare l'accesso.");
    const record = await getMfaRecord(session.uid);
    if (!record?.secret) throw new Error("Configura prima l'autenticatore TOTP.");
    const codes = newRecoveryCodes();
    await saveMfaRecord(session.uid, { enabled: true, recoveryCodes: codes });
    await saveMfaRecoveryCodes(codes);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "utente.mfa-attiva",
      entityType: "user",
      entityId: session.uid,
      summary: "Attivata MFA con autenticatore TOTP già verificato",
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
    if (!session) throw new Error("Devi effettuare l'accesso.")
    if (str(fd, "confirm").toUpperCase() !== "DISATTIVA") {
      throw new Error("Scrivi DISATTIVA per confermare.");
    }
    if (!(await verifyCurrentPassword(session.email || "", str(fd, "password")))) {
      throw new Error("Password non corretta: la MFA resta attiva.");
    }
    await saveMfaRecord(session.uid, { enabled: false, recoveryCodes: [] });
    await clearMfaRecoveryCodes();
    await clearMfaSetup();
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "utente.mfa-disattiva",
      entityType: "user",
      entityId: session.uid,
      summary: "Disattivata MFA TOTP",
    });
  } catch (e) {
    error = friendlyMfaError(e);
  }
  revalidatePath("/gestione/sicurezza");
  redirect(error ? withQuery("/gestione/sicurezza", { errore: error }) : "/gestione/sicurezza?ok=mfa-disattiva");
}

export async function mfaRegenerateRecoveryCodesAction(fd: FormData) {
  let error = "";
  try {
    const session = await getSessionUser();
    if (!session) throw new Error("Devi effettuare l'accesso.")
    if (!(await verifyCurrentPassword(session.email || "", str(fd, "password")))) {
      throw new Error("Password non corretta: codici non rigenerati.");
    }
    const record = await getMfaRecord(session.uid);
    if (!record?.enabled) throw new Error("Attiva prima la MFA.")
    const codes = newRecoveryCodes();
    if (!codes.length) throw new Error("Codici di recupero non generati.")
    await saveMfaRecord(session.uid, { recoveryCodes: codes });
    await saveMfaRecoveryCodes(codes);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "utente.mfa-codici",
      entityType: "user",
      entityId: session.uid,
      summary: "Rigenerati i codici di recupero MFA",
    });
  } catch (e) {
    error = friendlyMfaError(e);
  }
  revalidatePath("/gestione/sicurezza")
  redirect(error ? withQuery("/gestione/sicurezza", { errore: error }) : "/gestione/sicurezza?ok=codici")
}

export async function mfaDismissRecoveryCodesAction() {
  await clearMfaRecoveryCodes()
  revalidatePath("/gestione/sicurezza")
  redirect("/gestione/sicurezza")
}

export async function registerAction(fd: FormData) {
  const limit = await rateLimit(await clientKey("registrati"), RATE_LIMITS.register.limit, RATE_LIMITS.register.windowMs)
  if (!limit.allowed) redirect(withQuery("/registrati", { errore: rateLimitMessage(limit) }))
  const firstName = str(fd, "first_name")
  const lastName = str(fd, "last_name")
  const email = normalizeEmail(fd.get("email"))
  const password = str(fd, "password")
  const phone = str(fd, "phone")
  const fiscalCode = normalizeFiscalCode(fd.get("fiscal_code"))
  const birthDate = parseDateFlexible(fd.get("birth_date"))
  const cardNumber = str(fd, "card_number")
  let error = ""
  if (!firstName || !lastName) error = "Inserisci nome e cognome."
  else if (!emailOk(email)) error = "Inserisci un indirizzo email valido."
  else if (password.length < 8) error = "La password deve avere almeno 8 caratteri."
  else if (phone && !normalizePhone(phone)) error = "Numero di cellulare non valido."
  else if (fiscalCode && !validateFiscalCode(fiscalCode, birthDate).ok) error = "Codice fiscale non valido o non coerente con la data di nascita."
  else if (fd.get("privacy") !== "on") error = "Devi accettare l'informativa privacy per registrarti."
  if (error) redirect(withQuery("/registrati", { errore: error }))
  let target = "/verifica-email"
  try {
    const displayName = `${firstName} ${lastName}`.trim()
    const res = await registerWithPassword({ email, password, displayName, phone: normalizePhone(phone), fiscalCode, birthDate, cardNumber })
    try {
      await sendVerificationEmailMessage(res.user.uid, res.user.email, displayName)
    } catch (mailError) {
      console.warn("[auth] email di verifica:", getErrorMessage(mailError))
    }
    // Accesso automatico: dopo la registrazione si entra subito (il primo admin va in /gestione).
    try {
      const access = await loginWithPassword(email, password)
      if ("idToken" in access) target = withQuery("/mfa", { next: null })
      else target = access.staff ? "/gestione" : "/area"
    } catch (loginError) {
      console.warn("[auth] accesso automatico dopo la registrazione:", getErrorMessage(loginError))
      target = "/verifica-email"
    }
  } catch (e) {
    // Anti-enumerazione: non confermare se email/account/scheda esistono già.
    redirect(withQuery("/registrati", { errore: "Registrazione non completata. Se hai già un account usa Accedi o Recupera password; altrimenti riprova o contatta la segreteria." }))
  }
  redirect(target)
}

export async function logoutAction() {
  await logOutCurrent()
  redirect("/")
}

export async function forgotPasswordAction(fd: FormData) {
  const limit = await rateLimit(await clientKey("recupera-password"), RATE_LIMITS.forgot.limit, RATE_LIMITS.forgot.windowMs)
  if (!limit.allowed) redirect(withQuery("/recupera-password", { errore: rateLimitMessage(limit) }))
  const email = normalizeEmail(fd.get("email"))
  if (!emailOk(email)) redirect(withQuery("/recupera-password", { errore: "Inserisci un indirizzo email valido." }))
  try {
    const user = await findUserByEmail(email)
    if (user) await sendPasswordResetEmailMessage(user.uid, email)
  } catch (error) {
    console.warn("[auth] recupero password:", getErrorMessage(error))
  }
  redirect("/recupera-password?ok=inviato")
}

export async function resetPasswordAction(fd: FormData) {
  const userId = str(fd, "userId")
  const secret = str(fd, "secret")
  const email = normalizeEmail(fd.get("email"))
  const password = str(fd, "password")
  const confirm = str(fd, "confirm")
  const back = `/reimposta-password?userId=${encodeURIComponent(userId)}&secret=${encodeURIComponent(secret)}&email=${encodeURIComponent(email)}`
  if (!userId || !secret) redirect(withQuery("/reimposta-password", { errore: "Link di recupero non valido." }))
  if (password.length < 8) redirect(withQuery(back, { errore: "La password deve avere almeno 8 caratteri." }))
  if (password !== confirm) redirect(withQuery(back, { errore: "Le due password non coincidono." }))
  let ok = false
  try {
    if (!(await verifyAccountToken(userId, secret))) throw new Error("LINK_SCADUTO")
    await resetPassword(userId, password)
    ok = true
  } catch (e) {
    const msg = (e as any)?.message === "LINK_SCADUTO"
      ? "Il link di recupero è scaduto o non è valido: richiedine uno nuovo."
      : friendlyAuthError(e)
    redirect(withQuery("/reimposta-password", { errore: msg }))
  }
  if (ok) redirect("/login?ok=password-aggiornata")
}

export async function resendVerificationAction(fd: FormData) {
  const back = safeBack(fd.get("back"), "/area")
  const session = await getSessionUser()
  if (!session) redirect("/login")
  let error = ""
  try {
    const email = session.email || ""
    if (!email) throw new Error("Email dell'account mancante.")
    await sendVerificationEmailMessage(session.uid, email, session.displayName || "")
  } catch (e) {
    error = getErrorMessage(e)
  }
  redirect(withQuery(back, error ? { errore: "Invio email non riuscito: " + error } : { ok: "verifica-inviata" }))
}

/* --------------------------------- Pubblico -------------------------------- */

export async function subscribeMailingAction(fd: FormData) {
  const back = safeBack(fd.get("redirect_to"), "/")
  if (str(fd, "website")) redirect(withQuery(back, { mailing: "conferma-inviata" }))
  const limit = await rateLimit(await clientKey("mailing"), RATE_LIMITS.mailing.limit, RATE_LIMITS.mailing.windowMs)
  if (!limit.allowed) redirect(withQuery(back, { mailing: "errore-tentativi" }))
  const email = normalizeEmail(fd.get("email"))
  const firstName = str(fd, "first_name")
  const source = str(fd, "source") || "sito"
  if (!emailOk(email)) redirect(withQuery(back, { mailing: "errore-email" }))
  if (fd.get("consent") !== "on") redirect(withQuery(back, { mailing: "errore-consenso" }))
  let outcome = "conferma-inviata"
  try {
    const existing = await listDocs(COLLECTIONS.mailingSubscribers, [where("email", "==", email)], null, 5)
    let token = ""
    if (existing[0]?.status === "confermato") {
      outcome = "gia-iscritto"
    } else {
      token = randomToken(20)
      if (existing[0]) {
        await updateDoc(COLLECTIONS.mailingSubscribers, existing[0].id, {
          status: "in_attesa",
          token,
          firstName: firstName || existing[0].firstName || "",
          consent: true,
          unsubscribedAt: null,
        })
      } else {
        await createDoc(COLLECTIONS.mailingSubscribers, {
          email,
          firstName,
          status: "in_attesa",
          token,
          source,
          consent: true,
        })
      }
      try {
        await sendMailingConfirmation({ email, first_name: firstName, token })
      } catch (e) {
        console.warn("[mailing] conferma:", getErrorMessage(e))
        outcome = "conferma-non-inviata"
      }
    }
  } catch (e) {
    console.warn("[mailing] iscrizione:", getErrorMessage(e))
    outcome = "errore"
  }
  redirect(withQuery(back, { mailing: outcome }))
}

export async function contactAction(fd: FormData) {
  if (str(fd, "website")) redirect("/contatti?ok=messaggio-inviato")
  const limit = await rateLimit(await clientKey("contatti"), RATE_LIMITS.contact.limit, RATE_LIMITS.contact.windowMs)
  if (!limit.allowed) redirect(withQuery("/contatti", { errore: rateLimitMessage(limit) }))
  const name = str(fd, "name")
  const email = normalizeEmail(fd.get("email"))
  const phone = str(fd, "phone")
  const subject = str(fd, "subject")
  const message = str(fd, "message")
  let error = ""
  if (!name) error = "Inserisci il tuo nome."
  else if (!emailOk(email)) error = "Inserisci un indirizzo email valido."
  else if (message.length < 10) error = "Scrivi un messaggio di almeno 10 caratteri."
  if (error) redirect(withQuery("/contatti", { errore: error }))
  try {
    await createDoc(COLLECTIONS.contactMessages, {
      name,
      email,
      phone,
      subject: subject || "Messaggio dal sito",
      message,
      status: "nuovo",
    })
  } catch (e) {
    redirect(withQuery("/contatti", { errore: getErrorMessage(e) }))
  }
  redirect("/contatti?ok=messaggio-inviato")
}

export async function unsubscribeAction(fd: FormData) {
  const kind = str(fd, "k")
  const token = str(fd, "t")
  const id = str(fd, "id")
  let ok = false
  try {
    if (kind === "s" && token) {
      const subs = await listDocs(COLLECTIONS.mailingSubscribers, [where("token", "==", token)], null, 1)
      if (subs[0]) {
        await updateDoc(COLLECTIONS.mailingSubscribers, subs[0].id, {
          status: "disiscritto",
          consent: false,
          unsubscribedAt: FieldValue.serverTimestamp(),
        })
        ok = true
      }
    } else if (kind === "m" && token && id) {
      if (await verifyUnsubscribeToken(id, token)) {
        const member = await getDoc(COLLECTIONS.members, id)
        if (member) {
          const prefs = mergePrefs(member.prefs)
          prefs.email_marketing = false
          await updateDoc(COLLECTIONS.members, id, { prefs: JSON.stringify(prefs) })
          ok = true
        }
      }
    }
  } catch (e) {
    console.warn("[unsubscribe]", getErrorMessage(e))
  }
  redirect(ok ? "/disiscrizione?ok=1" : "/disiscrizione?errore=1")
}

/* ------------------------------- Area atleta ------------------------------- */

async function requireMemberSession() {
  const session = await getSessionUser()
  if (!session) throw new Error("Devi effettuare l'accesso.")
  const member = await listDocs(COLLECTIONS.members, [where("userId", "==", session.uid)], null, 1)
  if (!member[0]) throw new Error("La tua scheda socio non è ancora collegata all'account.")
  return { session, member: member[0] }
}

export async function saveProfileAction(fd: FormData) {
  let error = ""
  try {
    const { session, member } = await requireMemberSession()
    const birthDate = parseDateFlexible(fd.get("birth_date"))
    const guardianFields = memberGuardianPatchFromForm(fd, birthDate)
    const patch: Record<string, any> = {
      firstName: str(fd, "first_name") || member.firstName || "",
      lastName: str(fd, "last_name") || member.lastName || "",
      fiscalCode: normalizeFiscalCode(fd.get("fiscal_code")),
      birthDate,
      gender: str(fd, "gender"),
      phone: normalizePhone(str(fd, "phone")) || str(fd, "phone"),
      address: str(fd, "address"),
      city: str(fd, "city"),
      province: str(fd, "province").toUpperCase(),
      postalCode: str(fd, "postal_code"),
      country: str(fd, "country") || "Italia",
      ...guardianFields,
      emergencyName: str(fd, "emergency_name"),
      emergencyPhone: str(fd, "emergency_phone"),
      jerseySize: str(fd, "jersey_size"),
      updatedAt: FieldValue.serverTimestamp(),
    }
    if (!patch.firstName || !patch.lastName) throw new Error("Nome e cognome sono obbligatori.")
    if (patch.phone && !normalizePhone(patch.phone)) throw new Error("Numero di cellulare non valido.")
    if (patch.fiscalCode && !validateFiscalCode(patch.fiscalCode, patch.birthDate, patch.gender).ok) throw new Error("Codice fiscale non valido o non coerente con nascita/sesso.")
    if (normalizePhone(patch.phone) !== normalizePhone(member.phone)) {
      patch.phoneVerifiedAt = ""; patch.phoneVerifiedNumber = ""; patch.phoneVerifiedChannel = ""; patch.phoneVerification = FieldValue.delete();
    }
    await updateDoc(COLLECTIONS.members, member.id, patch)
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "socio.profilo",
      entityType: "member",
      entityId: member.id,
      summary: "Aggiornamento anagrafica dal portale socio",
    })
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/area/profilo")
  redirect(error ? withQuery("/area/profilo", { errore: error }) : "/area/profilo?ok=salvato")
}

export async function savePreferencesAction(fd: FormData) {
  let error = ""
  try {
    const { session, member } = await requireMemberSession()
    const prefs = {
      email_service: bool(fd, "email_service"),
      email_marketing: bool(fd, "email_marketing"),
      telegram: bool(fd, "telegram"),
      push: bool(fd, "push"),
      inapp: bool(fd, "inapp"),
    }
    await updateDoc(COLLECTIONS.members, member.id, { prefs: JSON.stringify(prefs) })
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "socio.preferenze",
      entityType: "member",
      entityId: member.id,
      summary: "Aggiornamento preferenze di comunicazione",
    })
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/area/preferenze")
  redirect(error ? withQuery("/area/preferenze", { errore: error }) : "/area/preferenze?ok=salvato")
}


function socialFollowBack(fd: FormData): string {
  const back = str(fd, "back");
  return back === "/area/onboarding#social" ? back : "/area/preferenze#social";
}

export async function saveSocialFollowAction(fd: FormData) {
  const back = socialFollowBack(fd);
  let error = "";
  try {
    const { session, member } = await requireMemberSession();
    const platform = str(fd, "platform") as SocialPlatform;
    const socialFollows = updateSocialFollow(member.socialFollows, platform, {
      profile: str(fd, "profile"),
      visibility: bool(fd, "visibility_staff") ? "staff" : "private",
    });
    await updateDoc(COLLECTIONS.members, member.id, {
      socialFollows,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "socio.social-collega",
      entityType: "member",
      entityId: member.id,
      summary: `Conferma manuale follow ${platform}`,
      metadata: { platform, visibility: socialFollows[platform].visibility, profileLinked: Boolean(socialFollows[platform].profileUrl) },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/area/preferenze");
  revalidatePath("/area/onboarding");
  redirect(error ? withQuery(back.split("#")[0], { errore: error }) + "#social" : back.split("#")[0] + "?ok=social#social");
}

export async function unlinkSocialFollowAction(fd: FormData) {
  const back = socialFollowBack(fd);
  let error = "";
  try {
    const { session, member } = await requireMemberSession();
    const platform = str(fd, "platform") as SocialPlatform;
    const socialFollows = unlinkSocialFollow(member.socialFollows, platform);
    await updateDoc(COLLECTIONS.members, member.id, {
      socialFollows,
      updatedAt: FieldValue.serverTimestamp(),
    });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "socio.social-scollega",
      entityType: "member",
      entityId: member.id,
      summary: `Scollegamento follow ${platform}`,
      metadata: { platform },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/area/preferenze");
  revalidatePath("/area/onboarding");
  redirect(error ? withQuery(back.split("#")[0], { errore: error }) + "#social" : back.split("#")[0] + "?ok=social-scollegato#social");
}

export async function uploadCertificateAction(fd: FormData) {
  let error = ""
  try {
    const { session, member } = await requireMemberSession()
    const file = getFile(fd, "file")
    const certType = str(fd, "cert_type") || "agonistico"
    const issuedOn = parseDateFlexible(fd.get("issued_on"))
    const expiresOn = parseDateFlexible(fd.get("expires_on"))
    const doctorName = str(fd, "doctor_name")
    if (!file) throw new Error("Seleziona il file del certificato (PDF o immagine).")
    if (file.size > 10 * 1024 * 1024) throw new Error("Il file supera il limite di 10 MB.")
    const mimeOk = ["application/pdf", "image/jpeg", "image/png", "image/webp"].includes(file.type || "")
    const extOk = /\.(pdf|jpe?g|png|webp)$/i.test(file.name)
    if (!mimeOk && !extOk) {
      throw new Error("Formato non supportato: carica un PDF o un'immagine JPG/PNG/WebP.")
    }
    if (!expiresOn) throw new Error("Inserisci la data di scadenza del certificato.")
    if (issuedOn && expiresOn < issuedOn) throw new Error("La scadenza non può precedere la data di emissione.")
    const uploaded = await uploadPrivateDocument(Buffer.from(await file.arrayBuffer()), file.name)
    const { guessMime } = await import("@/lib/import")
    await createDoc(COLLECTIONS.medicalCertificates, {
      memberId: member.id,
      certType,
      issuedOn,
      expiresOn,
      doctorName,
      fileId: uploaded.fileId,
      fileName: uploaded.name,
      mimeType: guessMime(uploaded.name),
      reviewStatus: "in_attesa",
      notes: "",
      uploadedBy: session.uid,
    })
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "certificato.carica",
      entityType: "certificate",
      entityId: uploaded.fileId,
      summary: `Caricato certificato ${certType} con scadenza ${expiresOn}`,
    })
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/area/certificati")
  redirect(error ? withQuery("/area/certificati", { errore: error }) : "/area/certificati?ok=caricato")
}

export async function uploadMemberDocumentAction(fd: FormData) {
  let error = ""
  try {
    const { session, member } = await requireMemberSession()
    const file = getFile(fd, "file")
    if (!file) throw new Error("Seleziona un file.")
    if (file.size > 10 * 1024 * 1024) throw new Error("Il file supera il limite di 10 MB.")
    const uploaded = await uploadPrivateDocument(Buffer.from(await file.arrayBuffer()), file.name)
    const { guessMime } = await import("@/lib/import")
    await createDoc(COLLECTIONS.memberDocuments, {
      memberId: member.id,
      docType: str(fd, "doc_type") || "documento",
      title: str(fd, "title") || file.name,
      fileId: uploaded.fileId,
      fileName: uploaded.name,
      mimeType: guessMime(uploaded.name),
      expiresOn: parseDateFlexible(fd.get("expires_on")),
      notes: "",
      uploadedBy: session.uid,
    })
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "documento.carica",
      entityType: "document",
      entityId: uploaded.fileId,
      summary: "Caricato documento personale",
    })
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/area/certificati")
  redirect(error ? withQuery("/area/certificati", { errore: error }) : "/area/certificati?ok=documento")
}

export async function submitOrderAction(fd: FormData) {
  const campaignId = str(fd, "campaign_id")
  const back = `/area/vestiario/${campaignId}`
  const mode = str(fd, "mode") === "bozza" ? "bozza" : "inviato"
  let error = ""
  let ok = mode === "bozza" ? "bozza-salvata" : "ordine-inviato"
  try {
    const { session, member } = await requireMemberSession()
    const campaign = await getDoc(COLLECTIONS.orderCampaigns, campaignId)
    if (!campaign) throw new Error("Campagna ordini non trovata.")
    const orderId = str(fd, "order_id")
    const existingOrder = orderId ? await getDoc(COLLECTIONS.clothingOrders, orderId) : null
    if (orderId && !existingOrder) throw new Error("Ordine non trovato.")
    const catalog = await loadOrderCatalog(campaignId)
    const saved = await saveClothingOrder({
      actor: session,
      actorKind: "socio",
      member,
      campaign,
      existingOrder,
      mode,
      notes: str(fd, "notes"),
      inputs: parseOrderForm(fd, catalog),
      confirmDiff: bool(fd, "confirm_diff"),
      confirmZero: bool(fd, "confirm_zero"),
      reason: str(fd, "reason"),
      expectedVersion: Number(str(fd, "expected_version")) || undefined,
    })
    const notification = await notifyClothingOrder({
      actor: session,
      actorKind: "socio",
      member,
      campaign,
      order: saved.order,
      items: saved.items,
      actionLabel: mode === "bozza" ? "Bozza ordine salvata" : saved.created ? "Ordine ricevuto" : "Ordine aggiornato",
      notifyStaff: mode !== "bozza",
    })
    if (notification.status === "fallita" || notification.status === "parziale") ok = "ordine-salvato-notifica-da-controllare"
    if (mode === "inviato") {
      await safeOrderSnapshot({ actor: session, campaignId, reason: `ordine socio ${saved.order.orderNumber} v${saved.order.version}` })
    }
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/area/vestiario")
  revalidatePath(back)
  revalidatePath("/gestione/vestiario")
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok }))
}

export async function registerEventAction(fd: FormData) {
  const eventId = str(fd, "event_id")
  let error = ""
  try {
    const { session, member } = await requireMemberSession()
    if (member.status !== "attivo") throw new Error("La tua iscrizione non è ancora attiva: contatta la segreteria.")
    const event = await getDoc(COLLECTIONS.events, eventId)
    if (!event) throw new Error("Evento non trovato.")
    const state = eventRegistrationState(event)
    if (!state.open) throw new Error(state.reason || "Iscrizioni chiuse.")
    const customFields = parseCustomFields(event.customFields)
    const rawAnswers: Record<string, unknown> = {}
    for (const field of customFields) rawAnswers[field.id] = fd.get(`cf_${field.id}`)
    const answersCheck = validateEventAnswers(customFields, rawAnswers)
    if (!answersCheck.ok) throw new Error((answersCheck as { error?: string }).error || "Risposte non valide.")
    const mine = await listDocs(COLLECTIONS.eventRegistrations, [where("eventId", "==", eventId), where("memberId", "==", member.id)], null, 10)
    if (mine.some((r) => r.status !== "annullata")) throw new Error("Sei già iscritto a questo evento.")
    let status = "confermata"
    const max = Number(event.maxParticipants || 0)
    if (max > 0) {
      const confirmed = await listAllDocs(COLLECTIONS.eventRegistrations, [where("eventId", "==", eventId), where("status", "==", "confermata")], null, 5000)
      if (confirmed.length >= max) {
        if (event.waitlistEnabled) status = "lista_attesa"
        else throw new Error("Posti esauriti per questo evento.")
      }
    }
    const regId = await createDoc(COLLECTIONS.eventRegistrations, {
      eventId,
      memberId: member.id,
      status,
      answers: JSON.stringify(answersCheck.answers),
      bibNumber: "",
      notes: "",
      paymentStatus: Number(event.feeCents || 0) > 0 ? "da_pagare" : "esente",
    })
    if (status === "confermata" && max > 0) {
      const confirmed = await listAllDocs(COLLECTIONS.eventRegistrations, [where("eventId", "==", eventId), where("status", "==", "confermata")], null, 5000)
      confirmed.sort(
        (a, b) => String(a.registeredAt || a.createdAt || "").localeCompare(String(b.registeredAt || b.createdAt || "")) || a.id.localeCompare(b.id),
      )
      const position = confirmed.findIndex((r) => r.id === regId)
      if (position < 0 || position >= max) {
        if (event.waitlistEnabled) {
          await updateDoc(COLLECTIONS.eventRegistrations, regId, { status: "lista_attesa" })
          status = "lista_attesa"
        } else {
          await updateDoc(COLLECTIONS.eventRegistrations, regId, { status: "annullata", cancelledAt: FieldValue.serverTimestamp() })
          throw new Error("Posti esauriti per questo evento.")
        }
      }
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "evento.iscrizione",
      entityType: "event_registration",
      entityId: regId,
      summary: `Iscrizione a ${event.title} (${status})`,
    })
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/area/eventi")
  redirect(error ? withQuery("/area/eventi", { errore: error }) : "/area/eventi?ok=iscritto")
}

export async function cancelRegistrationAction(fd: FormData) {
  const regId = str(fd, "registration_id")
  let error = ""
  let okMsg = "annullata"
  try {
    const { session, member } = await requireMemberSession()
    const reg = await getDoc(COLLECTIONS.eventRegistrations, regId)
    if (!reg) throw new Error("Iscrizione non trovata.")
    if (reg.memberId !== member.id && !hasPermission(session, "events.manage")) throw new Error("Non autorizzato.")
    if (reg.status === "annullata") throw new Error("Iscrizione già annullata.")
    const wasConfirmed = reg.status === "confermata"
    await updateDoc(COLLECTIONS.eventRegistrations, regId, { status: "annullata", cancelledAt: FieldValue.serverTimestamp() })
    if (wasConfirmed) {
      const wait = await listAllDocs(COLLECTIONS.eventRegistrations, [where("eventId", "==", reg.eventId), where("status", "==", "lista_attesa")], orderBy("registeredAt", "asc"), 5000)
      const promoted = selectFirstWaitlisted(wait)
      if (promoted) {
        await updateDoc(COLLECTIONS.eventRegistrations, promoted.id, { status: "confermata" })
        const [pm, event] = await Promise.all([
          getDoc(COLLECTIONS.members, promoted.memberId),
          getDoc(COLLECTIONS.events, reg.eventId),
        ])
        if (pm?.userId) {
          await createNotification({
            userId: pm.userId,
            title: "Sei stato ammesso dall'elenco d'attesa",
            body: `Il tuo posto per ${event?.title || "l'evento"} è stato confermato.`,
            link: "/area/eventi",
          })
        }
        const emailMessage = buildWaitlistPromotionEmail({
          event,
          member: pm,
          baseUrl: await getBaseUrl().catch(() => ""),
        })
        let emailMessageId = ""
        let emailError = ""
        if (emailMessage) {
          try {
            const res = await queueBulkMessage({
              title: emailMessage.title,
              subject: emailMessage.subject,
              bodyMd: emailMessage.bodyMd,
              category: "servizio",
              channels: ["email"],
              recipients: [
                {
                  type: "member",
                  id: String(pm?.id || promoted.memberId || ""),
                  name: emailMessage.name,
                  email: emailMessage.email,
                  userId: pm?.userId || undefined,
                  prefs: mergePrefs(pm?.prefs),
                },
              ],
              audience: { kind: "event_waitlist", eventId: String(reg.eventId || "") },
              createdBy: session.uid,
              processNow: false,
            })
            emailMessageId = res.messageId
          } catch (e) {
            emailError = getErrorMessage(e)
            console.warn("[lista attesa] email:", emailError)
          }
        }
        await logAudit({
          actorUserId: session.uid,
          actorName: session.displayName || session.email || "",
          action: "evento.lista-attesa-promosso",
          entityType: "event_registration",
          entityId: promoted.id,
          summary: `Promosso dalla lista d'attesa ${pm ? fullName(pm) : promoted.memberId} per l'evento «${event?.title || "Evento"}»`,
          metadata: {
            eventId: String(reg.eventId || ""),
            registrationId: String(promoted.id || ""),
            memberId: String(promoted.memberId || ""),
            emailQueued: Boolean(emailMessageId),
            messageId: emailMessageId,
            ...(emailError ? { emailError } : {}),
          },
        })
        okMsg = "annullata-promosso"
      }
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "evento.annulla",
      entityType: "event_registration",
      entityId: regId,
      summary: `Annullata iscrizione ${regId}`,
    })
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/area/eventi")
  revalidatePath("/gestione/eventi")
  const back = safeBack(fd.get("back"), "/area/eventi")
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: okMsg }))
}

export async function markNotificationsReadAction(fd: FormData) {
  const session = await getSessionUser()
  if (!session) redirect("/login")
  try {
    const unread = await listAllDocs(COLLECTIONS.notifications, [where("userId", "==", session.uid)], orderBy("createdAt", "desc"), 500)
    for (const n of unread.filter((x) => !x.readAt)) {
      await updateDoc(COLLECTIONS.notifications, n.id, { readAt: FieldValue.serverTimestamp() }).catch(() => undefined)
    }
  } catch (e) {
    console.warn("[notify] read:", getErrorMessage(e))
  }
  revalidatePath("/area/comunicazioni")
  redirect(safeBack(fd.get("back"), "/area/comunicazioni"))
}

export async function saveTelegramLinkCodeAction() {
  let error = ""
  try {
    const session = await getSessionUser()
    if (!session) throw new Error("Devi effettuare l'accesso.")
    const existing = await getDoc(COLLECTIONS.telegramLinks, session.uid)
    const code = randomToken(8).toUpperCase()
    await upsertDoc(COLLECTIONS.telegramLinks, session.uid, {
      userId: session.uid,
      linkCode: code,
      codeExpiresAt: Timestamp.fromDate(new Date(Date.now() + 15 * 60 * 1000)),
      active: existing?.active && existing?.chatId ? true : false,
      chatId: existing?.chatId || "",
      telegramUsername: existing?.telegramUsername || "",
    })
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/area/preferenze")
  redirect(error ? withQuery("/area/preferenze", { errore: error }) : "/area/preferenze?telegram=1")
}

export async function unlinkTelegramAction() {
  try {
    const session = await getSessionUser()
    if (!session) throw new Error("Devi effettuare l'accesso.")
    await upsertDoc(COLLECTIONS.telegramLinks, session.uid, {
      userId: session.uid,
      chatId: "",
      telegramUsername: "",
      active: false,
      linkCode: "",
      codeExpiresAt: null,
    })
  } catch (e) {
    console.warn("[telegram] unlink:", getErrorMessage(e))
  }
  revalidatePath("/area/preferenze")
  redirect("/area/preferenze?ok=telegram-scollegato")
}

/* --------------------------------- Admin soci ------------------------------- */

export async function adminCreateMemberAction(fd: FormData) {
  let error = ""
  let newId = ""
  try {
    const session = await requirePermission("members.write")
    const first = str(fd, "first_name")
    const last = str(fd, "last_name")
    const email = normalizeEmail(fd.get("email"))
    if (!first || !last) throw new Error("Nome e cognome sono obbligatori.")
    if (email && !emailOk(email)) throw new Error("Email non valida.")
    const created = await createDoc(COLLECTIONS.members, {
      status: str(fd, "status") || "attivo",
      firstName: first,
      lastName: last,
      email,
      phone: str(fd, "phone"),
      fiscalCode: normalizeFiscalCode(fd.get("fiscal_code")),
      birthDate: parseDateFlexible(fd.get("birth_date")),
      gender: str(fd, "gender"),
      address: str(fd, "address"),
      city: str(fd, "city"),
      province: str(fd, "province").toUpperCase(),
      postalCode: str(fd, "postal_code"),
      country: str(fd, "country") || "Italia",
      jerseySize: str(fd, "jersey_size"),
      joinedOn: parseDateFlexible(fd.get("joined_on")) || todayInRome(),
      prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
      notes: str(fd, "notes"),
    })
    newId = created
    invalidateContent(["members"])
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "socio.crea",
      entityType: "member",
      entityId: newId,
      summary: `Creato socio ${first} ${last}`,
    })
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/gestione/soci")
  redirect(error ? withQuery("/gestione/soci", { errore: error }) : `/gestione/soci/${newId}?ok=creato`)
}

export async function adminSaveMemberAction(fd: FormData) {
  const memberId = str(fd, "member_id")
  const back = `/gestione/soci/${memberId}`
  let error = ""
  try {
    const session = await requirePermission("members.write")
    if (!memberId) throw new Error("Socio mancante.")
    const email = normalizeEmail(fd.get("email"))
    if (email && !emailOk(email)) throw new Error("Email non valida.")
    const birthDate = parseDateFlexible(fd.get("birth_date"))
    const guardianFields = memberGuardianPatchFromForm(fd, birthDate)
    const tags = str(fd, "tags").split(/[;,]/).map((t) => t.trim()).filter(Boolean)
    const current:any = await getDoc(COLLECTIONS.members, memberId);
    const phone = normalizePhone(str(fd, "phone")) || str(fd, "phone");
    if (phone && !normalizePhone(phone)) throw new Error("Numero di cellulare non valido.")
    const fiscalCode = normalizeFiscalCode(fd.get("fiscal_code"));
    const identityChanged = fiscalCode !== normalizeFiscalCode(current?.fiscalCode) || birthDate !== String(current?.birthDate || "") || str(fd,"gender") !== String(current?.gender || "");
    if (identityChanged && fiscalCode && !validateFiscalCode(fiscalCode, birthDate, str(fd,"gender")).ok) throw new Error("Codice fiscale non valido o non coerente con nascita/sesso.")
    await updateDoc(COLLECTIONS.members, memberId, {
      firstName: str(fd, "first_name"),
      lastName: str(fd, "last_name"),
      status: str(fd, "status") || "attivo",
      fiscalCode,
      birthDate,
      gender: str(fd, "gender"),
      email,
      phone,
      ...(normalizePhone(phone) !== normalizePhone(current?.phone) ? { phoneVerifiedAt:"", phoneVerifiedNumber:"", phoneVerifiedChannel:"", phoneVerification:FieldValue.delete() } : {}),
      ...(email !== normalizeEmail(current?.email) ? { emailVerifiedAt:"" } : {}),
      address: str(fd, "address"),
      city: str(fd, "city"),
      province: str(fd, "province").toUpperCase(),
      postalCode: str(fd, "postal_code"),
      country: str(fd, "country") || "Italia",
      ...guardianFields,
      emergencyName: str(fd, "emergency_name"),
      emergencyPhone: str(fd, "emergency_phone"),
      jerseySize: str(fd, "jersey_size"),
      tags,
      notes: str(fd, "notes"),
      joinedOn: parseDateFlexible(fd.get("joined_on")),
    })
    invalidateContent(["members"])
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "socio.modifica",
      entityType: "member",
      entityId: memberId,
      summary: `Modificata scheda socio ${str(fd, "first_name")} ${str(fd, "last_name")}`,
    })
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath(back)
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "salvato" }))
}

export async function adminSetMemberStatusAction(fd: FormData) {
  const memberId = str(fd, "member_id")
  const status = str(fd, "status")
  const back = `/gestione/soci/${memberId}`
  let error = ""
  try {
    const session = await requirePermission("members.write")
    if (!["in_attesa", "attivo", "sospeso", "cessato"].includes(status)) throw new Error("Stato non valido.")
    const patch: Record<string, any> = { status }
    if (status === "attivo") {
      const member = await getDoc(COLLECTIONS.members, memberId)
      if (member && !member.joinedOn) patch.joinedOn = todayInRome()
    }
    await updateDoc(COLLECTIONS.members, memberId, patch)
    invalidateContent(["members"])
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "socio.stato",
      entityType: "member",
      entityId: memberId,
      summary: `Stato socio impostato a ${status}`,
    })
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath(back)
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "stato-aggiornato" }))
}

export async function adminAddMembershipAction(fd: FormData) {
  const memberId = str(fd, "member_id")
  const back = `/gestione/soci/${memberId}`
  let error = ""
  try {
    const session = await requirePermission("memberships.manage")
    const parsedSeason = Number.parseInt(str(fd, "season_year"), 10)
    const season =
      Number.isInteger(parsedSeason) && parsedSeason >= 2000 && parsedSeason <= 2100
        ? parsedSeason
        : (await getSeasonSettings()).activeYear
    const typeId = str(fd, "membership_type_id")
    const type = typeId ? await getDoc(COLLECTIONS.membershipTypes, typeId) : null
    const fee = cents(fd, "fee")
    const status = str(fd, "status") || "attiva"
    const paymentStatus = str(fd, "payment_status") || "da_pagare"
    await createDoc(COLLECTIONS.memberships, {
      memberId,
      seasonYear: season,
      membershipTypeId: typeId,
      membershipTypeName: type?.name || str(fd, "membership_type_name") || "Ordinario",
      federation: str(fd, "federation"),
      cardNumber: str(fd, "card_number"),
      status,
      issuedOn: parseDateFlexible(fd.get("issued_on")) || todayInRome(),
      validFrom: parseDateFlexible(fd.get("valid_from")) || todayInRome(),
      validUntil: parseDateFlexible(fd.get("valid_until")),
      feeCents: fee,
      paymentStatus,
      paidOn: paymentStatus === "pagato" ? parseDateFlexible(fd.get("paid_on")) || todayInRome() : "",
      paymentMethod: paymentStatus === "pagato" ? str(fd, "payment_method") : "",
      receiptNo: str(fd, "receipt_no"),
      notes: str(fd, "notes"),
    })
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email,
      action: "tesseramento.crea",
      entityType: "membership",
      entityId: memberId,
      summary: `Creato tesseramento ${season}`,
    })
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath(back)
  revalidatePath("/gestione/tesseramenti")
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "tesseramento" }))
}

/**
 * Rinnova il tesseramento del socio: crea la stagione successiva all'ultimo
 * tesseramento copiando tipo, federazione e quota, senza duplicati.
 */
export async function adminRenewMembershipAction(fd: FormData) {
  const memberId = str(fd, "member_id")
  const back = `/gestione/soci/${memberId}`
  let error = ""
  let msg = ""
  try {
    const session = await requirePermission("memberships.manage")
    if (!memberId) throw new Error("Socio mancante.")
    const member = await getDoc(COLLECTIONS.members, memberId)
    if (!member) throw new Error("Socio non trovato.")
    const memberships = await listAllDocs(COLLECTIONS.memberships, [where("memberId", "==", memberId)], null, 500)
    const requestedSeason = Number.parseInt(str(fd, "season_year"), 10)
    const plan = buildMembershipRenewal({
      memberId,
      memberships,
      seasonYear: Number.isFinite(requestedSeason) && requestedSeason > 0 ? requestedSeason : undefined,
      today: todayInRome(),
    })
    if (plan.status === "no_memberships") throw new Error("Il socio non ha tesseramenti da rinnovare.")
    if (plan.status === "duplicate") throw new Error(`Esiste già un tesseramento per la stagione ${plan.seasonYear}.`)
    if (!plan.data) throw new Error("Impossibile comporre il rinnovo.")
    const membershipId = await createDoc(COLLECTIONS.memberships, plan.data)
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "tesseramento.rinnovo",
      entityType: "membership",
      entityId: membershipId,
      summary: `Rinnovato il tesseramento ${plan.seasonYear} per ${fullName(member)} (da stagione ${plan.sourceSeasonYear})`,
    })
    msg = `Tesseramento ${plan.seasonYear} rinnovato: ${plan.data.membershipTypeName}${plan.data.federation ? ` · ${plan.data.federation}` : ""}, quota ${euro(plan.data.feeCents)} da pagare.`
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath(back)
  revalidatePath("/gestione/tesseramenti")
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "rinnovo", msg }))
}

export async function adminRecordPaymentAction(fd: FormData) {
  const back = safeBack(fd.get("back"), "/gestione/tesseramenti")
  let error = ""
  try {
    const session = await requirePermission("payments.manage")
    const targetType = str(fd, "target_type")
    const targetId = str(fd, "target_id")
    if (!targetType || !targetId) throw new Error("Dati pagamento incompleti.")
    const paidOn = parseDateFlexible(fd.get("paid_on")) || todayInRome()
    const result = await recordAdminPaymentWithReceiptNumber({
      targetType,
      targetId,
      amountCents: cents(fd, "amount"),
      memberId: str(fd, "member_id"),
      idempotencyKey: str(fd, "payment_request_id"),
      paidOn,
      method: str(fd, "method"),
      reference: str(fd, "reference"),
      receiptNo: str(fd, "receipt_no"),
      notes: str(fd, "notes"),
      recordedBy: session.uid,
    })
    if (!result.duplicate) {
      await logAudit({
        actorUserId: session.uid,
        actorName: session.displayName || session.email || "",
        action: "pagamento.registra",
        entityType: "payment",
        entityId: result.paymentId,
        summary: `Pagamento €${(result.amountCents / 100).toFixed(2)} per ${result.targetType} ${result.targetId}`,
      })
      if (result.assigned) {
        await logAudit({
          actorUserId: session.uid,
          actorName: session.displayName || session.email || "",
          action: "pagamento.ricevuta-numero",
          entityType: "payment",
          entityId: result.paymentId,
          summary: `Numero ricevuta ${result.receiptNo} assegnato automaticamente (€${(result.amountCents / 100).toFixed(2)})`,
        })
      }
    }
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/gestione/tesseramenti")
  revalidatePath("/gestione/vestiario")
  revalidatePath("/gestione/eventi")
  revalidatePath(back)
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "pagamento" }))
}

/**
 * Divide la quota del tesseramento in rate mensili (numero rate e prima
 * scadenza): il piano si può creare o ricalcolare finché nessuna rata è pagata.
 */
export async function saveMembershipInstallmentsAction(fd: FormData) {
  const membershipId = str(fd, "membership_id")
  const memberId = str(fd, "member_id")
  const back = safeBack(fd.get("back"), memberId ? `/gestione/soci/${memberId}` : "/gestione/tesseramenti")
  let error = ""
  let msg = ""
  try {
    const session = await requirePermission("memberships.manage")
    if (!membershipId) throw new Error("Tesseramento mancante.")
    const membership = await getDoc(COLLECTIONS.memberships, membershipId)
    if (!membership) throw new Error("Tesseramento non trovato.")
    if (!String(membership.memberId || memberId || "").trim()) throw new Error("Socio mancante.")
    const existing = membershipInstallments(membership)
    if (existing.some((row) => row.paidOn || row.paymentId)) {
      throw new Error("Ci sono già rate pagate: il piano rate non si può ricalcolare.")
    }
    if (String(membership.paymentStatus || "").trim().toLowerCase() === "esente") {
      throw new Error("Il tesseramento è esente: non ci sono rate da dividere.")
    }
    if (existing.length === 0 && String(membership.paymentStatus || "").trim().toLowerCase() === "pagato") {
      throw new Error("Il tesseramento risulta già pagato: non ci sono rate da creare.")
    }
    const plan = buildInstallmentPlan({
      totalCents: Number(membership.feeCents || 0),
      count: Number.parseInt(str(fd, "installment_count"), 10),
      firstDueDate: parseDateFlexible(fd.get("first_due_date")),
    })
    if (plan.ok === false) throw new Error(plan.error)
    await updateDoc(COLLECTIONS.memberships, membershipId, {
      installments: plan.installments,
      paymentStatus: "da_pagare",
      paidOn: "",
      paymentMethod: "",
      receiptNo: "",
    })
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "tesseramento.rate",
      entityType: "membership",
      entityId: membershipId,
      summary: `Piano rate ${membership.seasonYear || ""}: ${plan.count} rate da ${euro(plan.totalCents)}`,
    })
    msg = `Piano rate creato: ${plan.count} rate mensili per ${euro(plan.totalCents)}.`
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath(back)
  revalidatePath("/gestione/tesseramenti")
  revalidatePath("/area")
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "rate", msg }))
}

/**
 * Incassa una rata del piano: crea il pagamento in payments con causale
 * «Quota <stagione> – rata <n>», segna la rata come pagata e aggiorna
 * paymentStatus del tesseramento (parziale o pagato).
 */
export async function recordMembershipInstallmentAction(fd: FormData) {
  const membershipId = str(fd, "membership_id")
  const memberId = str(fd, "member_id")
  const number = Number.parseInt(str(fd, "installment_number"), 10)
  const back = safeBack(fd.get("back"), memberId ? `/gestione/soci/${memberId}` : "/gestione/tesseramenti")
  let error = ""
  let msg = ""
  try {
    const session = await requirePermission("payments.manage")
    if (!membershipId || !memberId) throw new Error("Dati pagamento incompleti.")
    const membership = await getDoc(COLLECTIONS.memberships, membershipId)
    if (!membership) throw new Error("Tesseramento non trovato.")
    if (String(membership.memberId || "") !== memberId) throw new Error("Il tesseramento non appartiene al socio indicato.")
    const rows = membershipInstallments(membership)
    const target = rows.find((row) => row.number === number)
    if (!target) throw new Error("Rata non trovata nel piano rate.")
    if (target.paidOn || target.paymentId) throw new Error(`La rata ${number} risulta già pagata.`)
    if (target.amountCents <= 0) throw new Error("Importo della rata non valido.")
    const paidOn = parseDateFlexible(fd.get("paid_on")) || todayInRome()
    const method = str(fd, "method")
    const reason = installmentPaymentReason(membership.seasonYear, number)
    const created = await createPaymentWithReceiptNumber({
      memberId,
      targetType: "membership",
      targetId: membershipId,
      amountCents: target.amountCents,
      method,
      paidOn,
      reference: str(fd, "reference"),
      receiptNo: str(fd, "receipt_no"),
      notes: str(fd, "notes"),
      reason,
      installmentNumber: number,
      recordedBy: session.uid,
    })
    const paymentId = created.id
    const receiptNo = created.receiptNo
    const updated = markInstallmentPaid(rows, number, { paidOn, paymentId, method, receiptNo })
    const summary = summarizeMembershipInstallments({ ...membership, installments: updated }, paidOn)
    const patch: Record<string, any> = {
      installments: updated,
      paymentStatus: summary.paymentStatus,
    }
    if (summary.paymentStatus === "pagato") {
      patch.paidOn = paidOn
      patch.paymentMethod = method
      patch.receiptNo = receiptNo || String(membership.receiptNo || "")
    }
    await updateDoc(COLLECTIONS.memberships, membershipId, patch)
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "pagamento.registra",
      entityType: "payment",
      entityId: paymentId,
      summary: `Incasso rata ${number} (${reason}) €${(target.amountCents / 100).toFixed(2)} per tesseramento ${membershipId}`,
    })
    if (created.assigned) {
      await logAudit({
        actorUserId: session.uid,
        actorName: session.displayName || session.email || "",
        action: "pagamento.ricevuta-numero",
        entityType: "payment",
        entityId: paymentId,
        summary: `Numero ricevuta ${receiptNo} assegnato automaticamente (€${(target.amountCents / 100).toFixed(2)})`,
      })
    }
    msg = summary.paymentStatus === "pagato"
      ? `Rata ${number} incassata: quota completamente saldata.`
      : `Rata ${number} incassata: saldo residuo ${euro(summary.remainingCents)}.`
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath(back)
  revalidatePath("/gestione/tesseramenti")
  revalidatePath("/gestione/pagamenti")
  revalidatePath("/area")
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "rata", msg }))
}

/**
 * Avvia il pagamento online con Stripe Checkout di una quota o di un ordine.
 * Con il token firmato (link pubblico condivisibile) non serve l'accesso;
 * dall'area soci il socio può pagare solo proprie quote e propri ordini.
 */
export async function startStripeCheckoutAction(fd: FormData) {
  const token = str(fd, "token")
  let back = safeBack(fd.get("back"), "/area/tesseramento")
  let error = ""
  let checkoutUrl = ""
  try {
    const stripeState = await loadStripePaymentState()
    let targetType = str(fd, "target_type")
    let targetId = str(fd, "target_id")
    let member: any = null
    let actorUserId = ""
    let actorName = "Link di pagamento"
    if (token) {
      back = `/pagamento?token=${encodeURIComponent(token)}`
      const parsed = parseStripePaymentToken(token, stripeState.secret)
      if (!parsed) throw new Error("Link di pagamento non valido o non più disponibile.")
      targetType = parsed.targetType
      targetId = parsed.targetId
    } else {
      const memberSession = await requireMemberSession()
      member = memberSession.member
      actorUserId = memberSession.session.uid
      actorName = memberSession.session.displayName || memberSession.session.email || ""
    }
    if (targetType !== "membership" && targetType !== "clothing_order") throw new Error("Pagamento non disponibile.")
    if (!targetId) throw new Error("Pagamento mancante.")
    const target =
      targetType === "membership"
        ? await getDoc(COLLECTIONS.memberships, targetId)
        : await getDoc(COLLECTIONS.clothingOrders, targetId)
    if (!target) throw new Error(targetType === "membership" ? "Tesseramento non trovato." : "Ordine non trovato.")
    const ownerId = String(target.memberId || "")
    if (!token && ownerId !== String(member?.id || "")) {
      throw new Error("Questo pagamento non è collegato alla tua scheda socio.")
    }
    const targetMember = member && ownerId === String(member.id || "") ? member : await getDoc(COLLECTIONS.members, ownerId).catch(() => null)
    if (!targetMember) throw new Error("Socio non trovato.")
    const availability = stripeState.availability
    if (!availability.ready) throw new Error(availability.memberMessage || availability.adminMessage)
    const payable = resolveStripePaymentTarget({
      targetType: targetType as StripeTargetType,
      targetId,
      membership: targetType === "membership" ? target : null,
      order: targetType === "clothing_order" ? target : null,
      member: targetMember,
    })
    if (payable.ok === false) throw new Error(payable.error || "Pagamento non disponibile.")
    const paymentToken = token || stripePaymentToken(payable.targetType as StripeTargetType, String(payable.targetId || targetId), stripeState.secret)
    if (!paymentToken) throw new Error("Impossibile creare il link di pagamento.")
    const { successUrl, cancelUrl } = stripeCheckoutReturnUrls(stripeState.baseUrl, paymentToken)
    const params = buildStripeCheckoutParams({
      payable,
      memberEmail: String(targetMember.email || ""),
      successUrl,
      cancelUrl,
      source: token ? "link" : "area",
    })
    const session = await createStripeCheckoutSession({ secretKey: stripeState.env.secretKey, params })
    checkoutUrl = session.url
    await logAudit({
      actorUserId,
      actorName,
      action: "pagamento.stripe-sessione",
      entityType: "payment_session",
      entityId: session.id,
      summary: `Sessione Stripe Checkout per ${payable.targetType} ${payable.targetId} (${payable.reason})`,
      metadata: { targetType: payable.targetType, targetId: payable.targetId, amountCents: payable.amountCents, source: token ? "link" : "area" },
    })
  } catch (e) {
    error = getErrorMessage(e)
  }
  if (error) redirect(withQuery(back, { errore: error }))
  redirect(checkoutUrl)
}

/** Accoda il sollecito di pagamento per un socio dalla coda notifiche (email e notifica in-app). */
async function queueMembershipReminder(input: {
  membership: any
  member: any
  session: any
  processNow?: boolean
}) {
  const { membership, member, session } = input
  const reminder = buildMembershipReminder({ member, membership })
  return queueBulkMessage({
    title: reminder.title,
    subject: reminder.subject,
    bodyMd: reminder.bodyMd,
    category: "servizio",
    channels: ["inapp", "email"],
    recipients: memberRecipients(member, todayInRome()),
    audience: { kind: "member", memberId: member.id, membershipId: membership.id },
    createdBy: session.uid,
    processNow: input.processNow,
  })
}

/**
 * Sollecito di pagamento per una quota non incassata: accoda email e notifica
 * in-app dalla coda notifiche, registra l'invio in reminder_dispatches per non
 * ripeterlo nello stesso giorno e scrive la voce di audit.
 */
export async function sendMembershipReminderAction(fd: FormData) {
  const back = safeBack(fd.get("back"), "/gestione/tesseramenti")
  let error = ""
  let msg = ""
  try {
    const session = await requirePermission("memberships.manage")
    const membershipId = str(fd, "membership_id")
    if (!membershipId) throw new Error("Tesseramento mancante.")
    const ms = await getDoc(COLLECTIONS.memberships, membershipId)
    if (!ms) throw new Error("Tesseramento non trovato.")
    if (!membershipHasUnpaidBalance(ms)) {
      throw new Error("Il tesseramento risulta già pagato o esente.")
    }
    const member = await getDoc(COLLECTIONS.members, String(ms.memberId || ""))
    if (!member) throw new Error("Socio non trovato.")
    const ruleKey = MEMBERSHIP_REMINDER_RULE
    const today = todayInRome()
    const dispatches = await listDocs(
      COLLECTIONS.reminderDispatches,
      [where("entityId", "==", membershipId)],
      null,
      50,
    ).catch(() => [])
    if (dispatches.some((r) => r.ruleKey === ruleKey && r.entityType === "membership" && r.dueKey === today)) {
      throw new Error("Sollecito già inviato oggi per questo tesseramento.")
    }
    if (!member.email && !member.userId && guardianEmails(member, today).length === 0) {
      throw new Error("Il socio non ha né email né account collegato né un tutore con email: impossibile inviare il sollecito.")
    }
    const res = await queueMembershipReminder({ membership: ms, member, session, processNow: true })
    if (!res.queued) {
      throw new Error("Nessun canale disponibile per il sollecito: controlla email, account collegato e preferenze del socio.")
    }
    await createDoc(COLLECTIONS.reminderDispatches, {
      ruleKey,
      entityType: "membership",
      entityId: membershipId,
      dueKey: today,
      sentAt: new Date().toISOString(),
    })
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "tesseramento.sollecito",
      entityType: "membership",
      entityId: membershipId,
      summary: `Sollecito quota ${ms.seasonYear || ""} inviato a ${fullName(member)}`,
    })
    msg = res.queued >= 2
      ? `Sollecito accodato per ${fullName(member)}: email e notifica in-app.`
      : `Sollecito accodato per ${fullName(member)}: 1 consegna in coda.`
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/gestione/tesseramenti")
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "sollecito", msg }))
}

/**
 * Solleciti in blocco per le quote non incassate della stagione corrente:
 * salta chi ha già ricevuto il sollecito oggi e chi non ha né email né account,
 * registra ogni invio in reminder_dispatches, mostra il riepilogo e scrive la
 * voce di audit dell'operazione.
 */
export async function sendBulkMembershipRemindersAction(fd: FormData) {
  const back = safeBack(fd.get("back"), "/gestione/tesseramenti")
  let error = ""
  let msg = ""
  try {
    const session = await requirePermission("memberships.manage")
    const today = todayInRome()
    const year = Number(today.slice(0, 4))
    const [memberships, members, dispatches] = await Promise.all([
      listAllDocs(COLLECTIONS.memberships, [], null, 5000),
      listAllDocs(COLLECTIONS.members, [], null, 5000),
      listAllDocs(COLLECTIONS.reminderDispatches, [where("ruleKey", "==", MEMBERSHIP_REMINDER_RULE)], null, 5000).catch(() => []),
    ])
    const plan = planBulkMembershipReminders({ memberships, members, dispatches, today, year })
    let sent = 0
    let skipped = plan.skipped.length
    for (const item of plan.toSend) {
      try {
        const res = await queueMembershipReminder({
          membership: item.membership,
          member: item.member,
          session,
          processNow: false,
        })
        if (!res.queued) {
          skipped++
          continue
        }
        await createDoc(COLLECTIONS.reminderDispatches, {
          ruleKey: MEMBERSHIP_REMINDER_RULE,
          entityType: "membership",
          entityId: String(item.membership.id),
          dueKey: today,
          sentAt: new Date().toISOString(),
        })
        sent++
      } catch (e) {
        console.warn("[solleciti] invio:", getErrorMessage(e))
        skipped++
      }
    }
    if (sent > 0) {
      await processQueue(500).catch((e) => console.warn("[solleciti] coda:", getErrorMessage(e)))
    }
    const summary = buildBulkReminderSummary({
      year,
      sent,
      alreadySent: plan.alreadySent.length,
      skipped,
    })
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "tesseramento.solleciti",
      entityType: "membership",
      entityId: String(year),
      summary: summary.message,
    })
    msg = summary.message
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/gestione/tesseramenti")
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "solleciti", msg }))
}

/**
 * Invia il rendiconto annuale pubblico ai soci attivi con email valida tramite
 * la coda notifiche (email e notifica in-app), deduplicando per socio e anno
 * in reminder_dispatches e mostrando l'esito con inviati, già inviati e saltati.
 */
export async function sendPublicBalanceReportAction(fd: FormData) {
  const back = "/gestione/pagamenti/bilancio"
  let error = ""
  let msg = ""
  let year = ""
  try {
    const session = await requirePermission("finance.manage")
    year = str(fd, "anno")
    if (!/^\d{4}$/.test(year) || Number(year) < 2000 || Number(year) > 2100) {
      throw new Error("Anno non valido.")
    }
    const site = await getSetting<any>("site", {})
    const publicBalance = normalizePublicBalanceSettings(site)
    if (!publicBalance.enabled) {
      throw new Error("Il rendiconto pubblico non è attivo: attivalo in Impostazioni → Sito pubblico.")
    }
    const [primaNotaResult, expenses, members, dispatches, baseUrl] = await Promise.all([
      loadPrimaNota({}),
      listAllDocs(COLLECTIONS.expenses, [], null, 5000),
      listAllDocs(COLLECTIONS.members, [], null, 5000),
      listAllDocs(COLLECTIONS.reminderDispatches, [where("ruleKey", "==", PUBLIC_BALANCE_SEND_RULE)], null, 5000).catch(() => []),
      getBaseUrl(),
    ])
    const report = buildPublicBalanceReport({
      enabled: true,
      note: publicBalance.note,
      year,
      primaNotaRows: primaNotaResult?.primaNota?.rows || [],
      expenses: expenses || [],
      clubName: site.club_name,
    })
    if (!report.available || report.year !== year) {
      throw new Error(`Nessun rendiconto pubblico disponibile per l'anno ${year}.`)
    }
    const plan = planPublicBalanceReportRecipients({ year, members, dispatches })
    let sent = 0
    let queued = 0
    let messageId = ""
    if (plan.toSend.length) {
      const message = buildPublicBalanceReportMessage({
        year,
        incomeCents: report.incomeCents,
        expenseCents: report.expenseCents,
        balanceCents: report.balanceCents,
        note: report.note,
        clubName: report.clubName,
        baseUrl,
      })
      const recipients = plan.toSend.map((item) => ({
        type: "member" as const,
        id: String(item.member.id || ""),
        name: item.name,
        email: item.email,
        userId: item.member.userId || undefined,
        prefs: mergePrefs(item.member.prefs),
      }))
      const res = await queueBulkMessage({
        title: message.title,
        subject: message.subject,
        bodyMd: message.bodyMd,
        category: "servizio",
        channels: ["inapp", "email"],
        recipients,
        audience: { kind: "public_balance_report", year },
        link: `/trasparenza?anno=${encodeURIComponent(year)}`,
        createdBy: session.uid,
        processNow: false,
      })
      if (!res.queued) {
        throw new Error("Nessun canale disponibile per inviare il rendiconto ai soci selezionati.")
      }
      sent = plan.toSend.length
      queued = res.queued
      messageId = res.messageId || ""
      const sentAt = new Date().toISOString()
      for (const item of plan.toSend) {
        await createDoc(COLLECTIONS.reminderDispatches, {
          ruleKey: PUBLIC_BALANCE_SEND_RULE,
          entityType: "member",
          entityId: String(item.member.id),
          dueKey: year,
          sentAt,
        })
      }
      await processQueue(500).catch((e) => console.warn("[rendiconto] coda:", getErrorMessage(e)))
    }
    const summary = buildPublicBalanceSendSummary({
      year,
      sent,
      alreadySent: plan.alreadySent.length,
      skipped: plan.skipped.length,
    })
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "rendiconto.invio-soci",
      entityType: "message",
      entityId: messageId || year,
      summary: summary.message,
      metadata: {
        year,
        sent,
        alreadySent: plan.alreadySent.length,
        skipped: plan.skipped.length,
        queued,
        messageId,
        incomeCents: report.incomeCents,
        expenseCents: report.expenseCents,
        balanceCents: report.balanceCents,
      },
    })
    msg = summary.message
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/gestione/pagamenti/bilancio")
  const base = year ? withQuery(back, { anno: year }) : back
  redirect(error ? withQuery(base, { errore: error }) : withQuery(base, { ok: "rendiconto", msg }))
}

/* ---------------------- Azioni ripristinate (Supabase) ---------------------- */

export async function saveNewsAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("content.manage");
    const id = str(fd, "news_id");
    const title = str(fd, "title");
    if (!title) throw new Error("Titolo mancante.");
    const existing = id ? await getDoc(COLLECTIONS.newsPosts, id) : null;
    let slug = slugify(str(fd, "slug") || existing?.slug || title) || `news-${Date.now()}`;
    if (!existing) {
      const dup = await listDocs(COLLECTIONS.newsPosts, [where("slug", "==", slug)], null, 1).catch(() => []);
      if (dup[0]) slug = `${slug}-${randomToken(2)}`;
    }
    const status = str(fd, "status") || "draft";
    const data: Record<string, any> = {
      slug,
      title,
      excerpt: str(fd, "excerpt"),
      bodyMd: str(fd, "body_md"),
      category: str(fd, "category") || "Club",
      status,
      publishedAt: status === "published" ? existing?.publishedAt || new Date().toISOString() : existing?.publishedAt || null,
      authorName: session.displayName || session.email || "Redazione",
    };
    const cover = getFile(fd, "cover");
    if (cover) {
      const uploaded = await uploadMedia(Buffer.from(await cover.arrayBuffer()), cover.name);
      data.coverFileId = uploaded.fileId;
    }
    let newsId = id;
    if (id) await updateDoc(COLLECTIONS.newsPosts, id, data);
    else newsId = await createDoc(COLLECTIONS.newsPosts, data);
    if (bool(fd, "notify_members") && status === "published" && existing?.status !== "published") {
      await queuePublishNoticeDraft({ kind: "news", sourceId: newsId, title, body: data.excerpt || data.bodyMd || title, link: `/news/${slug}`, createdBy: session.uid }).catch((e) => console.warn("[news] bozza avviso:", getErrorMessage(e)));
    }
    invalidateContent(["news"]);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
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
    if (!id) throw new Error("News mancante.");
    await deleteDoc(COLLECTIONS.newsPosts, id);
    invalidateContent(["news"]);
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/contenuti");
  revalidatePath("/news");
  redirect(error ? withQuery("/gestione/contenuti", { errore: error }) : withQuery("/gestione/contenuti", { ok: "news-eliminata" }));
}

/**
 * Registra o modifica una spesa del club in `expenses`: data, categoria,
 * descrizione, fornitore, importo in centesimi, metodo di pagamento e numero
 * documento facoltativo; scrive l'audit `spesa.crea` o `spesa.modifica`.
 */
export async function saveExpenseAction(fd: FormData) {
  let error = "";
  let created = false;
  try {
    const session = await requirePermission("finance.manage");
    const id = str(fd, "expense_id");
    const date = parseDateFlexible(fd.get("date"));
    if (!date) throw new Error("Indica una data valida per la spesa.");
    const category = normalizeExpenseCategory(str(fd, "category"));
    if (!category) throw new Error("Scegli una categoria valida per la spesa.");
    const description = str(fd, "description");
    if (!description) throw new Error("Descrizione della spesa mancante.");
    const amountCents = cents(fd, "amount");
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      throw new Error("Indica un importo valido maggiore di zero.");
    }
    const methodRaw = str(fd, "method").toLowerCase();
    const method = (EXPENSE_PAYMENT_METHODS as readonly string[]).includes(methodRaw) ? methodRaw : "altro";
    const supplier = str(fd, "supplier");
    const documentNumber = str(fd, "document_number");
    const existing = id ? await getDoc(COLLECTIONS.expenses, id) : null;
    if (id && !existing) throw new Error("Spesa non trovata.");
    const data: Record<string, any> = {
      date,
      category,
      description,
      supplier,
      amountCents,
      method,
      documentNumber,
      updatedBy: session.uid,
      updatedByName: session.displayName || session.email || "",
    };
    let expenseId = id;
    if (id) {
      await updateDoc(COLLECTIONS.expenses, id, data);
    } else {
      data.createdBy = session.uid;
      data.createdByName = session.displayName || session.email || "";
      expenseId = await createDoc(COLLECTIONS.expenses, data);
      created = true;
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: created ? "spesa.crea" : "spesa.modifica",
      entityType: "expense",
      entityId: expenseId,
      summary: `${created ? "Registrata" : "Modificata"} spesa: ${description} · ${euro(amountCents)}`,
      metadata: { date, category, amountCents, method, supplier, documentNumber },
    });
    if (expenseId) {
      await notifyExpenseBudgetOverrun({
        expenseId,
        date,
        category,
        actorUserId: session.uid,
        actorName: session.displayName || session.email || "",
      }).catch((alertError) => console.warn("[spese] avviso budget:", getErrorMessage(alertError)));
    }
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/spese");
  revalidatePath("/gestione/pagamenti");
  redirect(
    error
      ? withQuery("/gestione/spese", { errore: error })
      : withQuery("/gestione/spese", { ok: created ? "spesa-creata" : "spesa-modificata" }),
  );
}

/** Elimina una spesa del club e scrive l'audit `spesa.elimina`. */
export async function deleteExpenseAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("finance.manage");
    const id = str(fd, "expense_id");
    if (!id) throw new Error("Spesa mancante.");
    const existing = await getDoc(COLLECTIONS.expenses, id);
    if (!existing) throw new Error("Spesa non trovata.");
    const receiptFileId = String(existing.receiptFileId || "");
    await deleteDoc(COLLECTIONS.expenses, id);
    if (receiptFileId) {
      await deleteStoredFile(receiptFileId).catch((fileError) =>
        console.warn("[spese] ricevuta eliminata:", getErrorMessage(fileError)),
      );
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "spesa.elimina",
      entityType: "expense",
      entityId: id,
      summary: `Eliminata spesa: ${existing.description || "spesa"} · ${euro(existing.amountCents)}`,
      metadata: {
        date: existing.date || "",
        category: existing.category || "",
        amountCents: Number(existing.amountCents || 0),
      },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/spese");
  revalidatePath("/gestione/pagamenti");
  redirect(error ? withQuery("/gestione/spese", { errore: error }) : withQuery("/gestione/spese", { ok: "spesa-eliminata" }));
}

/**
 * Registra o modifica un rimborso spese a un socio in `reimbursements`: data,
 * socio, causale, importo in centesimi, metodo di pagamento e note; scrive
 * l'audit `rimborso.crea` o `rimborso.modifica`.
 */
export async function saveReimbursementAction(fd: FormData) {
  let error = "";
  let created = false;
  try {
    const session = await requirePermission("finance.manage");
    const id = str(fd, "reimbursement_id");
    const date = parseDateFlexible(fd.get("date"));
    if (!date) throw new Error("Indica una data valida per il rimborso.");
    const memberId = str(fd, "member_id");
    if (!memberId) throw new Error("Scegli il socio da rimborsare.");
    const member = await getDoc(COLLECTIONS.members, memberId);
    if (!member) throw new Error("Socio selezionato non trovato.");
    const amountCents = cents(fd, "amount");
    if (!Number.isFinite(amountCents) || amountCents <= 0) {
      throw new Error("Indica un importo valido maggiore di zero.");
    }
    const normalized = normalizeReimbursement({
      date,
      memberId,
      memberName: fullName(member),
      description: fd.get("description"),
      amountCents,
      method: fd.get("method"),
      notes: fd.get("notes"),
    });
    if (!normalized.description) throw new Error("Indica la causale del rimborso.");
    const existing = id ? await getDoc(COLLECTIONS.reimbursements, id) : null;
    if (id && !existing) throw new Error("Rimborso non trovato.");
    const data: Record<string, any> = {
      date: normalized.date,
      memberId: normalized.memberId,
      memberName: normalized.memberName,
      description: normalized.description,
      amountCents: normalized.amountCents,
      method: normalized.method,
      notes: normalized.notes,
      updatedBy: session.uid,
      updatedByName: session.displayName || session.email || "",
    };
    let reimbursementId = id;
    if (id) {
      await updateDoc(COLLECTIONS.reimbursements, id, data);
    } else {
      data.status = "da_rimborsare";
      data.createdBy = session.uid;
      data.createdByName = session.displayName || session.email || "";
      reimbursementId = await createDoc(COLLECTIONS.reimbursements, data);
      created = true;
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: created ? "rimborso.crea" : "rimborso.modifica",
      entityType: "reimbursement",
      entityId: reimbursementId,
      summary: `${created ? "Registrato" : "Modificato"} rimborso: ${normalized.memberName} · ${normalized.description} · ${euro(normalized.amountCents)}`,
      metadata: {
        date: normalized.date,
        memberId: normalized.memberId,
        memberName: normalized.memberName,
        description: normalized.description,
        amountCents: normalized.amountCents,
        method: normalized.method,
      },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/rimborsi");
  revalidatePath("/gestione/spese");
  redirect(
    error
      ? withQuery("/gestione/rimborsi", { errore: error })
      : withQuery("/gestione/rimborsi", { ok: created ? "rimborso-creato" : "rimborso-modificato" }),
  );
}

/** Elimina un rimborso spese ai soci e scrive l'audit `rimborso.elimina`. */
export async function deleteReimbursementAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("finance.manage");
    const id = str(fd, "reimbursement_id");
    if (!id) throw new Error("Rimborso mancante.");
    const existing = await getDoc(COLLECTIONS.reimbursements, id);
    if (!existing) throw new Error("Rimborso non trovato.");
    await deleteDoc(COLLECTIONS.reimbursements, id);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "rimborso.elimina",
      entityType: "reimbursement",
      entityId: id,
      summary: `Eliminato rimborso: ${existing.memberName || "socio"} · ${existing.description || "rimborso"} · ${euro(existing.amountCents)}`,
      metadata: {
        date: existing.date || "",
        memberId: existing.memberId || "",
        memberName: existing.memberName || "",
        amountCents: Number(existing.amountCents || 0),
        status: existing.status || "",
        expenseId: existing.expenseId || "",
      },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/rimborsi");
  revalidatePath("/gestione/spese");
  redirect(
    error
      ? withQuery("/gestione/rimborsi", { errore: error })
      : withQuery("/gestione/rimborsi", { ok: "rimborso-eliminato" }),
  );
}

/**
 * Segna rimborsato un rimborso in transazione: salva data e autore, crea una
 * sola spesa collegata in `expenses` (`category: "altro"`, descrizione
 * «Rimborso a <socio>: <causale>», `reimbursementId`) e impedisce di
 * rimborsare due volte lo stesso rimborso; scrive l'audit `rimborso.rimborsato`.
 */
export async function markReimbursementPaidAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("finance.manage");
    const id = str(fd, "reimbursement_id");
    if (!id) throw new Error("Rimborso mancante.");
    const today = todayInRome();
    const actorName = session.displayName || session.email || "";
    const reimbursementRef = docRef(COLLECTIONS.reimbursements, id);
    const expenseRef = docRef(COLLECTIONS.expenses);
    let outcome = {
      expenseId: "",
      memberId: "",
      memberName: "",
      description: "",
      amountCents: 0,
      method: "altro",
      date: today,
    };
    await runTransaction(async (tx) => {
      const snap = await tx.get(reimbursementRef);
      if (!snap.exists) throw new Error("Rimborso non trovato.");
      const current = { id: snap.id, ...(snap.data() || {}) };
      if (isReimbursementPaid(current)) throw new Error("Questo rimborso è già stato segnato come rimborsato.");
      const normalized = normalizeReimbursement(current);
      if (!Number.isFinite(normalized.amountCents) || normalized.amountCents <= 0) {
        throw new Error("Importo del rimborso non valido.");
      }
      const description = buildReimbursementExpenseDescription(normalized.memberName, normalized.description);
      const date = normalized.date || today;
      const expenseId = expenseRef.id;
      tx.set(expenseRef, {
        date,
        category: "altro",
        description,
        supplier: "",
        amountCents: normalized.amountCents,
        method: normalized.method,
        documentNumber: "",
        reimbursementId: id,
        createdBy: session.uid,
        createdByName: actorName,
        updatedBy: session.uid,
        updatedByName: actorName,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(reimbursementRef, {
        status: "rimborsato",
        reimbursedAt: today,
        reimbursedBy: session.uid,
        reimbursedByName: actorName,
        expenseId,
        updatedBy: session.uid,
        updatedByName: actorName,
        updatedAt: FieldValue.serverTimestamp(),
      });
      outcome = {
        expenseId,
        memberId: normalized.memberId,
        memberName: normalized.memberName,
        description,
        amountCents: normalized.amountCents,
        method: normalized.method,
        date,
      };
    });
    await logAudit({
      actorUserId: session.uid,
      actorName,
      action: "rimborso.rimborsato",
      entityType: "reimbursement",
      entityId: id,
      summary: `Segnato rimborsato: ${outcome.description} · ${euro(outcome.amountCents)}`,
      metadata: {
        reimbursementId: id,
        expenseId: outcome.expenseId,
        memberId: outcome.memberId,
        memberName: outcome.memberName,
        date: outcome.date,
        amountCents: outcome.amountCents,
        method: outcome.method,
      },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/rimborsi");
  revalidatePath("/gestione/spese");
  revalidatePath("/gestione/pagamenti");
  redirect(
    error
      ? withQuery("/gestione/rimborsi", { errore: error })
      : withQuery("/gestione/rimborsi", { ok: "rimborso-rimborsato" }),
  );
}

/**
 * Carica o sostituisce la ricevuta di una spesa nel namespace privato
 * `documents/`: valida tipo e dimensione, compone il nome file, aggiorna i
 * riferimenti sulla spesa e scrive l'audit `spesa.ricevuta`.
 */
export async function uploadExpenseReceiptAction(fd: FormData) {
  const back = safeBack(fd.get("back"), "/gestione/spese");
  let error = "";
  let uploadedFileId = "";
  try {
    const session = await requirePermission("finance.manage");
    const id = str(fd, "expense_id");
    if (!id) throw new Error("Spesa mancante.");
    const existing = await getDoc(COLLECTIONS.expenses, id);
    if (!existing) throw new Error("Spesa non trovata.");
    const file = getFile(fd, "file");
    if (!file) throw new Error("Seleziona il file della ricevuta (PDF, JPG o PNG).");
    const validation = validateExpenseReceiptFile({ name: file.name, type: file.type, size: file.size });
    if (validation.ok === false) throw new Error(validation.error);
    const receiptName = buildExpenseReceiptFileName({
      date: existing.date,
      description: existing.description,
      originalName: file.name,
    });
    if (!receiptName) throw new Error("Formato non supportato: carica un PDF, JPG o PNG.");
    const uploaded = await uploadPrivateFile(Buffer.from(await file.arrayBuffer()), receiptName, validation.mime);
    uploadedFileId = uploaded.fileId;
    const previousFileId = String(existing.receiptFileId || "");
    await updateDoc(COLLECTIONS.expenses, id, {
      receiptFileId: uploaded.fileId,
      receiptName: uploaded.name,
      receiptMime: validation.mime,
      receiptSize: Number(file.size || 0),
      updatedBy: session.uid,
      updatedByName: session.displayName || session.email || "",
    });
    uploadedFileId = "";
    if (previousFileId && previousFileId !== uploaded.fileId) {
      await deleteStoredFile(previousFileId).catch((fileError) =>
        console.warn("[spese] vecchia ricevuta:", getErrorMessage(fileError)),
      );
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "spesa.ricevuta",
      entityType: "expense",
      entityId: id,
      summary: `${previousFileId ? "Sostituita" : "Caricata"} ricevuta della spesa: ${existing.description || "spesa"} · ${uploaded.name}`,
      metadata: {
        expenseId: id,
        receiptName: uploaded.name,
        receiptMime: validation.mime,
        receiptSize: Number(file.size || 0),
        replaced: Boolean(previousFileId),
      },
    });
  } catch (e) {
    if (uploadedFileId) await deleteStoredFile(uploadedFileId).catch(() => undefined);
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/spese");
  revalidatePath("/gestione/pagamenti");
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "ricevuta" }));
}

/** Rimuove la ricevuta di una spesa dal documento e dall'archivio privato. */
export async function removeExpenseReceiptAction(fd: FormData) {
  const back = safeBack(fd.get("back"), "/gestione/spese");
  let error = "";
  try {
    const session = await requirePermission("finance.manage");
    const id = str(fd, "expense_id");
    if (!id) throw new Error("Spesa mancante.");
    const existing = await getDoc(COLLECTIONS.expenses, id);
    if (!existing) throw new Error("Spesa non trovata.");
    const receiptFileId = String(existing.receiptFileId || "");
    if (!receiptFileId) throw new Error("Nessuna ricevuta da rimuovere.");
    await updateDoc(COLLECTIONS.expenses, id, {
      receiptFileId: FieldValue.delete(),
      receiptName: FieldValue.delete(),
      receiptMime: FieldValue.delete(),
      receiptSize: FieldValue.delete(),
      updatedBy: session.uid,
      updatedByName: session.displayName || session.email || "",
    });
    await deleteStoredFile(receiptFileId).catch((fileError) =>
      console.warn("[spese] rimozione ricevuta:", getErrorMessage(fileError)),
    );
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "spesa.ricevuta",
      entityType: "expense",
      entityId: id,
      summary: `Rimossa ricevuta della spesa: ${existing.description || "spesa"} · ${existing.receiptName || "file"}`,
      metadata: {
        expenseId: id,
        receiptName: existing.receiptName || "",
        removed: true,
      },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/spese");
  revalidatePath("/gestione/pagamenti");
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "ricevuta-rimossa" }));
}

/**
 * Salva il budget mensile per categoria di spesa in `settings/expense_budgets`
 * (importi in centesimi) e scrive l'audit `spesa.budget`.
 */
export async function saveExpenseBudgetsAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("finance.manage");
    const budgets: Record<string, number> = {};
    for (const category of EXPENSE_CATEGORIES) {
      const amountCents = cents(fd, `budget_${category.value}`);
      if (!Number.isFinite(amountCents) || amountCents < 0) {
        throw new Error(`Indica un budget valido per ${category.label}.`);
      }
      if (amountCents > 0) budgets[category.value] = amountCents;
    }
    const normalized = normalizeExpenseBudgets(budgets);
    await setSetting("expense_budgets", normalized);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "spesa.budget",
      entityType: "settings",
      entityId: "expense_budgets",
      summary: "Aggiornato il budget mensile per categoria delle spese",
      metadata: { budgets: normalized },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/spese");
  redirect(error ? withQuery("/gestione/spese", { errore: error }) : withQuery("/gestione/spese", { ok: "budget" }));
}

/**
 * Analizza un file CSV/XLSX di spese e restituisce l'anteprima con righe
 * valide, avvisi, scarti e possibili duplicati, senza scrivere nulla.
 */
export async function previewExpenseImportAction(fd: FormData): Promise<ExpenseImportPreview> {
  try {
    await requirePermission("finance.manage");
    const file = getFile(fd, "file");
    if (!file) throw new Error("Scegli un file CSV o XLSX da importare.");
    if (Number(file.size || 0) > EXPENSE_IMPORT_MAX_BYTES) {
      throw new Error("Il file supera il limite di 15 MB.");
    }
    const fileName = String(file.name || "");
    if (!/\.(csv|xlsx)$/i.test(fileName)) {
      throw new Error("Formato non supportato: carica un file CSV o XLSX.");
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    if (!buffer.length) throw new Error("Il file scelto è vuoto.");
    const table = await parseExpenseImportFile(buffer, fileName);
    const existing = await listAllDocs(COLLECTIONS.expenses, [], null, 5000);
    return buildExpenseImportPreview({ table, existingExpenses: existing, fileName });
  } catch (e) {
    return emptyExpenseImportPreview("", getErrorMessage(e));
  }
}

/**
 * Crea le spese confermate dall'anteprima in `expenses` e scrive l'audit
 * `spesa.importa`; rivalida le righe ricevute prima di scrivere.
 */
export async function importExpensesAction(fd: FormData) {
  let error = "";
  let imported = 0;
  let duplicates = 0;
  let totalCents = 0;
  const fileName = str(fd, "file_name") || "file";
  try {
    const session = await requirePermission("finance.manage");
    let parsed: any = [];
    try {
      parsed = JSON.parse(String(fd.get("rows_json") || "[]"));
    } catch {
      throw new Error("Anteprima non valida: ripeti l'analisi del file.");
    }
    if (!Array.isArray(parsed)) throw new Error("Anteprima non valida: ripeti l'analisi del file.");
    if (!parsed.length) throw new Error("Nessuna spesa valida da importare.");
    if (parsed.length > EXPENSE_IMPORT_MAX_ROWS) {
      throw new Error(`Massimo ${EXPENSE_IMPORT_MAX_ROWS} righe per importazione.`);
    }
    const { drafts, discarded } = validateExpenseImportDrafts(parsed);
    if (!drafts.length) throw new Error("Nessuna spesa valida da importare.");
    const existing = await listAllDocs(COLLECTIONS.expenses, [], null, 5000);
    duplicates = countExpenseImportDuplicates(drafts, existing);
    totalCents = drafts.reduce((sum, row) => sum + row.amountCents, 0);
    const actorName = session.displayName || session.email || "";
    const batchSize = 400;
    for (let i = 0; i < drafts.length; i += batchSize) {
      const batch = getBatch();
      for (const draft of drafts.slice(i, i + batchSize)) {
        const ref = docRef(COLLECTIONS.expenses);
        batch.set(ref, {
          ...draft,
          createdBy: session.uid,
          createdByName: actorName,
          updatedBy: session.uid,
          updatedByName: actorName,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
    }
    imported = drafts.length;
    await logAudit({
      actorUserId: session.uid,
      actorName,
      action: "spesa.importa",
      entityType: "expense",
      entityId: "import",
      summary: `Importate ${imported} spese da ${fileName}${duplicates ? ` (${duplicates} possibili duplicati)` : ""}`,
      metadata: {
        fileName,
        imported,
        duplicates,
        skipped: discarded.length,
        totalCents,
      },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/spese");
  revalidatePath("/gestione/pagamenti");
  redirect(
    error
      ? withQuery("/gestione/spese", { errore: error })
      : withQuery("/gestione/spese", {
          ok: "spese-importate",
          importate: String(imported),
          duplicati: duplicates ? String(duplicates) : "",
        }),
  );
}

/**
 * Analizza un file CSV/XLSX di fornitori e restituisce l'anteprima con righe
 * valide, avvisi, scarti e possibili duplicati, senza scrivere nulla.
 */
export async function previewSupplierImportAction(fd: FormData): Promise<SupplierImportPreview> {
  try {
    await requirePermission("finance.manage");
    const file = getFile(fd, "file");
    if (!file) throw new Error("Scegli un file CSV o XLSX da importare.");
    if (Number(file.size || 0) > SUPPLIER_IMPORT_MAX_BYTES) {
      throw new Error("Il file supera il limite di 15 MB.");
    }
    const fileName = String(file.name || "");
    if (!/\.(csv|xlsx)$/i.test(fileName)) {
      throw new Error("Formato non supportato: carica un file CSV o XLSX.");
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    if (!buffer.length) throw new Error("Il file scelto è vuoto.");
    const table = await parseSupplierImportFile(buffer, fileName);
    const existing = await listAllDocs(COLLECTIONS.suppliers, [], null, 1000);
    return buildSupplierImportPreview({ table, existingSuppliers: existing, fileName });
  } catch (e) {
    return emptySupplierImportPreview("", getErrorMessage(e));
  }
}

/**
 * Crea i fornitori confermati dall'anteprima in `suppliers` e scrive l'audit
 * `fornitore.importa`; rivalida le righe ricevute prima di scrivere.
 */
export async function importSuppliersAction(fd: FormData) {
  let error = "";
  let imported = 0;
  let duplicates = 0;
  const fileName = str(fd, "file_name") || "file";
  try {
    const session = await requirePermission("finance.manage");
    let parsed: any = [];
    try {
      parsed = JSON.parse(String(fd.get("rows_json") || "[]"));
    } catch {
      throw new Error("Anteprima non valida: ripeti l'analisi del file.");
    }
    if (!Array.isArray(parsed)) throw new Error("Anteprima non valida: ripeti l'analisi del file.");
    if (!parsed.length) throw new Error("Nessun fornitore valido da importare.");
    if (parsed.length > SUPPLIER_IMPORT_MAX_ROWS) {
      throw new Error(`Massimo ${SUPPLIER_IMPORT_MAX_ROWS} righe per importazione.`);
    }
    const { drafts, discarded } = validateSupplierImportDrafts(parsed);
    if (!drafts.length) throw new Error("Nessun fornitore valido da importare.");
    const existing = await listAllDocs(COLLECTIONS.suppliers, [], null, 1000);
    duplicates = countSupplierImportDuplicates(drafts, existing);
    const actorName = session.displayName || session.email || "";
    const batchSize = 400;
    for (let i = 0; i < drafts.length; i += batchSize) {
      const batch = getBatch();
      for (const draft of drafts.slice(i, i + batchSize)) {
        const ref = docRef(COLLECTIONS.suppliers);
        batch.set(ref, {
          name: draft.name,
          contactName: draft.contactName,
          email: draft.email,
          phone: draft.phone,
          taxId: draft.taxId,
          iban: draft.iban,
          notes: draft.notes,
          active: draft.active,
          createdBy: session.uid,
          createdByName: actorName,
          updatedBy: session.uid,
          updatedByName: actorName,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
    }
    imported = drafts.length;
    await logAudit({
      actorUserId: session.uid,
      actorName,
      action: "fornitore.importa",
      entityType: "supplier",
      entityId: "import",
      summary: `Importati ${imported} fornitori da ${fileName}${duplicates ? ` (${duplicates} possibili duplicati)` : ""}`,
      metadata: {
        fileName,
        imported,
        duplicates,
        skipped: discarded.length,
      },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/fornitori");
  revalidatePath("/gestione/spese");
  redirect(
    error
      ? withQuery("/gestione/fornitori", { errore: error })
      : withQuery("/gestione/fornitori", {
          ok: "fornitori-importati",
          importate: String(imported),
          duplicati: duplicates ? String(duplicates) : "",
        }),
  );
}

/**
 * Analizza un file CSV/XLSX di tesseramenti e restituisce l'anteprima con
 * righe valide, avvisi, scarti e possibili duplicati per socio e stagione,
 * senza scrivere nulla.
 */
export async function previewMembershipImportAction(fd: FormData): Promise<MembershipImportPreview> {
  try {
    await requirePermission("memberships.manage");
    const file = getFile(fd, "file");
    if (!file) throw new Error("Scegli un file CSV o XLSX da importare.");
    if (Number(file.size || 0) > MEMBERSHIP_IMPORT_MAX_BYTES) {
      throw new Error("Il file supera il limite di 15 MB.");
    }
    const fileName = String(file.name || "");
    if (!/\.(csv|xlsx)$/i.test(fileName)) {
      throw new Error("Formato non supportato: carica un file CSV o XLSX.");
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    if (!buffer.length) throw new Error("Il file scelto è vuoto.");
    const table = await parseMembershipImportFile(buffer, fileName);
    const [existing, members] = await Promise.all([
      listAllDocs(COLLECTIONS.memberships, [], null, 5000),
      listAllDocs(COLLECTIONS.members, [], null, 5000),
    ]);
    return buildMembershipImportPreview({
      table,
      existingMemberships: existing,
      members,
      fileName,
    });
  } catch (e) {
    return emptyMembershipImportPreview("", getErrorMessage(e));
  }
}

/**
 * Crea i tesseramenti confermati dall'anteprima in `memberships` e scrive
 * l'audit `tesseramento.importa`; rivalida le righe e riabbina i soci prima
 * di scrivere.
 */
export async function importMembershipsAction(fd: FormData) {
  let error = "";
  let imported = 0;
  let duplicates = 0;
  let totalCents = 0;
  const fileName = str(fd, "file_name") || "file";
  try {
    const session = await requirePermission("memberships.manage");
    let parsed: any = [];
    try {
      parsed = JSON.parse(String(fd.get("rows_json") || "[]"));
    } catch {
      throw new Error("Anteprima non valida: ripeti l'analisi del file.");
    }
    if (!Array.isArray(parsed)) throw new Error("Anteprima non valida: ripeti l'analisi del file.");
    if (!parsed.length) throw new Error("Nessun tesseramento valido da importare.");
    if (parsed.length > MEMBERSHIP_IMPORT_MAX_ROWS) {
      throw new Error(`Massimo ${MEMBERSHIP_IMPORT_MAX_ROWS} righe per importazione.`);
    }
    const [existing, members] = await Promise.all([
      listAllDocs(COLLECTIONS.memberships, [], null, 5000),
      listAllDocs(COLLECTIONS.members, [], null, 5000),
    ]);
    const { drafts, discarded } = validateMembershipImportDrafts(parsed, members);
    if (!drafts.length) throw new Error("Nessun tesseramento valido da importare.");
    duplicates = countMembershipImportDuplicates(drafts, existing);
    totalCents = drafts.reduce((sum, row) => sum + row.feeCents, 0);
    const actorName = session.displayName || session.email || "";
    const today = todayInRome();
    const batchSize = 400;
    for (let i = 0; i < drafts.length; i += batchSize) {
      const batch = getBatch();
      for (const draft of drafts.slice(i, i + batchSize)) {
        const ref = docRef(COLLECTIONS.memberships);
        batch.set(ref, {
          memberId: draft.memberId,
          seasonYear: draft.seasonYear,
          membershipTypeId: "",
          membershipTypeName: draft.membershipTypeName,
          federation: "",
          cardNumber: draft.cardNumber,
          status: "attiva",
          issuedOn: today,
          validFrom: `${draft.seasonYear}-01-01`,
          validUntil: `${draft.seasonYear}-12-31`,
          feeCents: draft.feeCents,
          paymentStatus: draft.paymentStatus,
          paidOn: "",
          paymentMethod: "",
          receiptNo: "",
          notes: draft.notes,
          createdBy: session.uid,
          createdByName: actorName,
          updatedBy: session.uid,
          updatedByName: actorName,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
    }
    imported = drafts.length;
    await logAudit({
      actorUserId: session.uid,
      actorName,
      action: "tesseramento.importa",
      entityType: "membership",
      entityId: "import",
      summary: `Importati ${imported} tesseramenti da ${fileName}${duplicates ? ` (${duplicates} possibili duplicati)` : ""}`,
      metadata: {
        fileName,
        imported,
        duplicates,
        skipped: discarded.length,
        totalCents,
      },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/tesseramenti");
  revalidatePath("/gestione/soci");
  redirect(
    error
      ? withQuery("/gestione/tesseramenti", { errore: error })
      : withQuery("/gestione/tesseramenti", {
          ok: "tesseramenti-importati",
          importate: String(imported),
          duplicati: duplicates ? String(duplicates) : "",
        }),
  );
}

/**
 * Registra o modifica un fornitore dell'anagrafica in `suppliers`: ragione
 * sociale univoca, referente, contatti, P.IVA/CF, IBAN, note e stato attivo;
 * scrive l'audit `fornitore.crea` o `fornitore.modifica`.
 */
export async function saveSupplierAction(fd: FormData) {
  let error = "";
  let created = false;
  try {
    const session = await requirePermission("finance.manage");
    const id = str(fd, "supplier_id");
    const normalized = normalizeSupplier({
      name: fd.get("name"),
      contactName: fd.get("contact_name"),
      email: fd.get("email"),
      phone: fd.get("phone"),
      taxId: fd.get("tax_id"),
      iban: fd.get("iban"),
      notes: fd.get("notes"),
      active: bool(fd, "active"),
    });
    if (!normalized.name) throw new Error("Indica la ragione sociale del fornitore.");
    if (normalized.email && !isValidEmail(normalized.email)) {
      throw new Error("Indica un indirizzo email valido per il fornitore.");
    }
    const existing = id ? await getDoc(COLLECTIONS.suppliers, id) : null;
    if (id && !existing) throw new Error("Fornitore non trovato.");
    const rows = await listAllDocs(COLLECTIONS.suppliers, [], null, 1000);
    const key = supplierKey(normalized.name);
    const duplicate = rows.find((row) => row.id !== id && supplierKey(row.name) === key);
    if (duplicate) throw new Error("Esiste già un fornitore con questa ragione sociale.");
    const data: Record<string, any> = {
      name: normalized.name,
      contactName: normalized.contactName,
      email: normalized.email,
      phone: normalized.phone,
      taxId: normalized.taxId,
      iban: normalized.iban,
      notes: normalized.notes,
      active: normalized.active,
      updatedBy: session.uid,
      updatedByName: session.displayName || session.email || "",
    };
    let supplierId = id;
    if (id) {
      await updateDoc(COLLECTIONS.suppliers, id, data);
    } else {
      data.createdBy = session.uid;
      data.createdByName = session.displayName || session.email || "";
      supplierId = await createDoc(COLLECTIONS.suppliers, data);
      created = true;
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: created ? "fornitore.crea" : "fornitore.modifica",
      entityType: "supplier",
      entityId: supplierId,
      summary: `${created ? "Registrato" : "Modificato"} fornitore: ${normalized.name}`,
      metadata: {
        name: normalized.name,
        email: normalized.email,
        taxId: normalized.taxId,
        iban: normalized.iban,
        active: normalized.active,
      },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/fornitori");
  revalidatePath("/gestione/spese");
  redirect(
    error
      ? withQuery("/gestione/fornitori", { errore: error })
      : withQuery("/gestione/fornitori", { ok: created ? "fornitore-creato" : "fornitore-modificato" }),
  );
}

/** Elimina un fornitore dall'anagrafica senza toccare le spese collegate e scrive l'audit `fornitore.elimina`. */
export async function deleteSupplierAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("finance.manage");
    const id = str(fd, "supplier_id");
    if (!id) throw new Error("Fornitore mancante.");
    const existing = await getDoc(COLLECTIONS.suppliers, id);
    if (!existing) throw new Error("Fornitore non trovato.");
    await deleteDoc(COLLECTIONS.suppliers, id);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "fornitore.elimina",
      entityType: "supplier",
      entityId: id,
      summary: `Eliminato fornitore: ${existing.name || "fornitore"}`,
      metadata: {
        name: existing.name || "",
        taxId: existing.taxId || "",
      },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/fornitori");
  revalidatePath("/gestione/spese");
  redirect(
    error
      ? withQuery("/gestione/fornitori", { errore: error })
      : withQuery("/gestione/fornitori", { ok: "fornitore-eliminato" }),
  );
}

export async function savePageAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("content.manage");
    const slug = slugify(str(fd, "slug"));
    if (!slug) throw new Error("Slug pagina mancante.");
    await upsertDoc(COLLECTIONS.sitePages, slug, {
      slug,
      title: str(fd, "title"),
      subtitle: str(fd, "subtitle"),
      bodyMd: str(fd, "body_md"),
      status: str(fd, "status") || "published",
      updatedBy: session.uid,
    });
    invalidateContent(["pages"]);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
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

export async function reviewCertificateAction(fd: FormData) {
  const certId = str(fd, "cert_id");
  const decision = str(fd, "decision");
  const back = safeBack(fd.get("back"), "/gestione/certificati");
  let error = "";
  try {
    const session = await requirePermission("certificates.verify");
    const cert = await getDoc(COLLECTIONS.medicalCertificates, certId);
    if (!cert) throw new Error("Certificato non trovato.");
    if (!["approve", "reject"].includes(decision)) throw new Error("Decisione non valida.");
    const reason = decision === "reject" ? str(fd, "rejection_reason") || "Certificato non valido o illeggibile" : "";
    await updateDoc(COLLECTIONS.medicalCertificates, certId, {
      reviewStatus: decision === "approve" ? "approvato" : "rifiutato",
      verifiedBy: session.uid,
      verifiedAt: new Date().toISOString(),
      rejectionReason: reason,
    });
    const member = await getDoc(COLLECTIONS.members, cert.memberId).catch(() => null);
    if (member?.userId) {
      await createNotification({
        userId: member.userId,
        title: decision === "approve" ? "Certificato approvato" : "Certificato rifiutato",
        body:
          decision === "approve"
            ? `Il tuo certificato è stato verificato. Scadenza: ${cert.expiresOn || "—"}.`
            : `Il tuo certificato è stato rifiutato: ${reason}`,
        link: "/area/certificati",
      });
    }
    if (decision === "approve" && member) {
      for (const recipient of memberRecipients(member, todayInRome())) {
        if (!recipient.email) continue;
        if (recipient.type !== "member" && recipient.type !== "guardian") continue;
        await sendVerificationApprovedEmail({
          to: recipient.email,
          name: recipient.name || recipient.email,
          expiresOn: cert.expiresOn || "",
        });
      }
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: decision === "approve" ? "certificato.approva" : "certificato.rifiuta",
      entityType: "certificate",
      entityId: certId,
      summary: `${decision === "approve" ? "Approvato" : "Rifiutato"} certificato ${certId}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/certificati");
  revalidatePath(back);
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: decision === "approve" ? "approvato" : "rifiutato" }));
}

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
      sortOrder: Number(str(fd, "sort_order")) || 0,
      active: bool(fd, "active"),
    };
    const logo = getFile(fd, "logo");
    if (logo) {
      const uploaded = await uploadMedia(Buffer.from(await logo.arrayBuffer()), logo.name);
      data.logoFileId = uploaded.fileId;
    }
    if (id) await updateDoc(COLLECTIONS.sponsors, id, data);
    else await createDoc(COLLECTIONS.sponsors, data);
    invalidateContent(["sponsors"]);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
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
  redirect(error ? withQuery("/gestione/sponsor", { errore: error }) : withQuery("/gestione/sponsor", { ok: "sponsor" }));
}

export async function deleteSponsorAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("content.manage");
    const id = str(fd, "sponsor_id");
    if (!id) throw new Error("Sponsor mancante.");
    const sponsor = await getDoc(COLLECTIONS.sponsors, id);
    await deleteDoc(COLLECTIONS.sponsors, id);
    invalidateContent(["sponsors"]);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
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
  redirect(error ? withQuery("/gestione/sponsor", { errore: error }) : withQuery("/gestione/sponsor", { ok: "sponsor-eliminato" }));
}

export async function adminUpdateContactMessageAction(fd: FormData) {
  const id = str(fd, "message_id");
  let error = "";
  try {
    const session = await requirePermission("content.manage");
    const status = str(fd, "status") || "letto";
    if (!["nuovo", "letto", "archiviato"].includes(status)) throw new Error("Stato messaggio non valido.");
    await updateDoc(COLLECTIONS.contactMessages, id, { status });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "messaggio.stato",
      entityType: "contact_message",
      entityId: id,
      summary: `Messaggio dal sito impostato a ${status}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/messaggi");
  redirect(error ? withQuery("/gestione/messaggi", { errore: error }) : withQuery("/gestione/messaggi", { ok: "messaggio" }));
}

export async function adminDeleteContactMessageAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("content.manage");
    const id = str(fd, "message_id");
    if (!id) throw new Error("Messaggio mancante.");
    await deleteDoc(COLLECTIONS.contactMessages, id);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "messaggio.elimina",
      entityType: "contact_message",
      entityId: id,
      summary: "Eliminato messaggio dal modulo contatti",
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/messaggi");
  redirect(error ? withQuery("/gestione/messaggi", { errore: error }) : withQuery("/gestione/messaggi", { ok: "messaggio-eliminato" }));
}

export async function adminAnonymizeMemberAction(fd: FormData) {
  const memberId = str(fd, "member_id");
  const back = `/gestione/soci/${memberId}`;
  let error = "";
  try {
    const session = await requirePermission("system.manage");
    if (!memberId) throw new Error("Socio mancante.");
    if (str(fd, "confirm").toUpperCase() !== "ANONIMIZZA") throw new Error("Scrivi ANONIMIZZA per confermare l'operazione.");
    const member = await getDoc(COLLECTIONS.members, memberId);
    if (!member) throw new Error("Socio non trovato.");
    if (member.userId && member.userId === session.uid) throw new Error("Non puoi anonimizzare il tuo stesso account.");
    await anonymizeMember(memberId, { userId: session.uid, name: session.displayName || session.email || "" });
    invalidateContent(["members"]);
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/soci");
  revalidatePath(back);
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "anonimizzato" }));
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
    await createDoc(COLLECTIONS.medicalCertificates, {
      memberId,
      certType: str(fd, "cert_type") || "agonistico",
      issuedOn: parseDateFlexible(fd.get("issued_on")),
      expiresOn,
      doctorName: str(fd, "doctor_name"),
      fileId: uploaded.fileId,
      fileName: uploaded.name,
      mimeType: guessMime(uploaded.name),
      reviewStatus: "in_attesa",
      notes: "Caricato da operatore",
      uploadedBy: session.uid,
      uploadedAt: new Date().toISOString(),
    });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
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
    await createDoc(COLLECTIONS.memberDocuments, {
      memberId,
      docType: str(fd, "doc_type") || "documento",
      title: str(fd, "title") || file.name,
      fileId: uploaded.fileId,
      fileName: uploaded.name,
      mimeType: guessMime(uploaded.name),
      expiresOn: parseDateFlexible(fd.get("expires_on")),
      notes: "",
      uploadedBy: session.uid,
      uploadedAt: new Date().toISOString(),
    });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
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


export async function uploadMyAcsiDocumentAction(fd: FormData) {
  const id = str(fd, "document_id"); let error = "";
  try {
    const session = await requirePermission("myacsi.manage");
    const doc = await getDoc(COLLECTIONS.memberDocuments, id);
    if (!doc) throw new Error("Documento non trovato.");
    const file = getFile(fd, "file");
    if (!file) throw new Error("Seleziona un file PDF.");
    const v0 = validateMyAcsiPdf({name:file.name,type:file.type,size:file.size});
    if (!v0.ok) throw new Error(v0.error);
    const buffer = new Uint8Array(await file.arrayBuffer());
    const v = validateMyAcsiPdf({name:file.name,type:file.type,size:file.size,bytes:buffer});
    if (!v.ok) throw new Error(v.error);
    const uploaded = await uploadPrivateDocument(buffer, file.name, "application/pdf");
    const previous = String(doc.fileId || "");
    await updateDoc(COLLECTIONS.memberDocuments, id, myAcsiDocPatch(uploaded.fileId, uploaded.name, file.size, session.uid, new Date().toISOString()));
    if (previous && previous !== uploaded.fileId) await deleteStoredFile(previous).catch(()=>undefined);
    await logAudit({actorUserId:session.uid,actorName:session.displayName||session.email||"",action:previous?"myacsi.documento.sostituisci":"myacsi.documento.carica",entityType:"member_document",entityId:id,summary:"PDF documento MyACSI archiviato nel bucket privato"});
  } catch(e){ error=getErrorMessage(e); }
  revalidatePath("/gestione/myacsi");
  redirect(error?withQuery("/gestione/myacsi",{errore:error}):"/gestione/myacsi?ok=documento-caricato");
}
export async function deleteMyAcsiDocumentFileAction(fd: FormData) {
  const id = str(fd, "document_id"); let error = "";
  try {
    const session = await requirePermission("myacsi.manage");
    if (str(fd,"confirm")!=="ELIMINA") throw new Error("Scrivi ELIMINA per confermare.");
    const doc = await getDoc(COLLECTIONS.memberDocuments, id);
    if (!doc?.fileId) throw new Error("Nessun file da eliminare.");
    await deleteStoredFile(String(doc.fileId));
    await updateDoc(COLLECTIONS.memberDocuments, id, {fileId:"",fileName:"",mimeType:"",fileSize:0,status:"archiviato-da-caricare",updatedAt:new Date().toISOString()});
    await logAudit({actorUserId:session.uid,actorName:session.displayName||session.email||"",action:"myacsi.documento.elimina-file",entityType:"member_document",entityId:id,summary:"PDF documento MyACSI eliminato dal bucket privato"});
  } catch(e){ error=getErrorMessage(e); }
  revalidatePath("/gestione/myacsi");
  redirect(error?withQuery("/gestione/myacsi",{errore:error}):"/gestione/myacsi?ok=documento-eliminato");
}
export async function adminSaveMembershipTypeAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("memberships.manage");
    const name = str(fd, "name");
    if (!name) throw new Error("Nome tipo mancante.");
    const season = await getSeasonSettings();
    await createDoc(COLLECTIONS.membershipTypes, {
      name,
      code: slugify(name) || `tipo-${Date.now()}`,
      defaultFeeCents: cents(fd, "default_fee"),
      active: true,
      sortOrder: 50,
      seasonYear: season.activeYear,
    });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "tesseramento.tipo",
      entityType: "membership_type",
      summary: `Aggiunto tipo tesseramento ${name}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/tesseramenti");
  redirect(error ? withQuery("/gestione/tesseramenti", { errore: error }) : withQuery("/gestione/tesseramenti", { ok: "tipo" }));
}

export async function saveGarmentAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    const id = str(fd, "garment_id");
    const name = str(fd, "name");
    if (!name) throw new Error("Nome capo mancante.");
    const data: Record<string, any> = {
      name,
      slug: slugify(str(fd, "slug") || name) || `capo-${Date.now()}`,
      description: str(fd, "description"),
      category: str(fd, "category") || "Abbigliamento",
      basePriceCents: cents(fd, "base_price"),
      active: bool(fd, "active"),
      sortOrder: Number(str(fd, "sort_order")) || 0,
    };
    const image = getFile(fd, "image");
    if (image) {
      const uploaded = await uploadMedia(Buffer.from(await image.arrayBuffer()), image.name);
      data.imageFileId = uploaded.fileId;
    }
    if (id) await updateDoc(COLLECTIONS.garments, id, data);
    else await createDoc(COLLECTIONS.garments, data);
    invalidateContent(["campaigns"]);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "vestiario.capo",
      entityType: "garment",
      entityId: id || data.slug,
      summary: `${id ? "Modificato" : "Creato"} capo ${name}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : withQuery("/gestione/vestiario", { ok: "capo" }));
}

export async function saveVariantAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    const garmentId = str(fd, "garment_id");
    if (!garmentId) throw new Error("Capo mancante.");
    // Taglie in blocco: "XS,S,M,L,XL" crea una variante per taglia, saltando
    // quelle gia presenti. Senza virgole resta la variante singola.
    const sizes = str(fd, "size").split(",").map((s) => s.trim()).filter(Boolean);
    const color = str(fd, "color");
    const baseLabel = str(fd, "label");
    if (!sizes.length && !color && !baseLabel) throw new Error("Inserisci almeno taglia o colore.");
    const existing = await listAllDocs(COLLECTIONS.garmentVariants, [where("garmentId", "==", garmentId)], null, 500).catch(() => []);
    const existingLabels = new Set(existing.map((v: any) => String(v.label || "").toLowerCase()));
    const toCreate = (sizes.length ? sizes : [""]).map((size, i) => ({
      garmentId,
      label: sizes.length > 1 || !baseLabel ? [size, color].filter(Boolean).join(" · ") : baseLabel,
      size,
      color,
      sku: str(fd, "sku"),
      priceCents: cents(fd, "price"),
      stockQty: Math.max(0, Math.floor(Number(str(fd, "stock_qty")) || 0)),
      active: bool(fd, "active"),
      sortOrder: (Number(str(fd, "sort_order")) || 0) + i,
    })).filter((v) => v.label && !existingLabels.has(v.label.toLowerCase()));
    if (!toCreate.length) throw new Error("Varianti gia presenti: nessuna aggiunta.");
    for (const variant of toCreate) await createDoc(COLLECTIONS.garmentVariants, variant);
    const label = toCreate.map((v) => v.label).join(", ");
    invalidateContent(["campaigns"]);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "vestiario.variante",
      entityType: "garment",
      entityId: garmentId,
      summary: `Aggiunta variante ${label}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : withQuery("/gestione/vestiario", { ok: "variante" }));
}

export async function updateVariantStockAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    const variantId = str(fd, "variant_id");
    if (!variantId) throw new Error("Variante mancante.");
    const variant = await getDoc(COLLECTIONS.garmentVariants, variantId);
    if (!variant) throw new Error("Variante non trovata.");
    const stockQty = Math.max(0, Math.floor(Number(str(fd, "stock_qty")) || 0));
    await updateDoc(COLLECTIONS.garmentVariants, variantId, { stockQty });
    invalidateContent(["campaigns"]);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "vestiario.giacenza",
      entityType: "garment",
      entityId: variant.garmentId || variantId,
      summary: `Giacenza variante ${variant.label || variant.sku || variantId}: ${stockQty} pezzi`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : withQuery("/gestione/vestiario", { ok: "giacenza" }));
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
    const season = str(fd, "season") || String((await getSeasonSettings()).activeYear);
    const previousCampaign = id ? await getDoc(COLLECTIONS.orderCampaigns, id) : null;
    const data: Record<string, any> = {
      name,
      slug: slugify(str(fd, "slug") || name) || `campagna-${Date.now()}`,
      season,
      description: str(fd, "description"),
      opensAt: opensAt || null,
      closesAt: closesAt || null,
      status: str(fd, "status") || "draft",
      pickupInfo: str(fd, "pickup_info"),
      termsMd: str(fd, "terms_md"),
      sortOrder: Number(str(fd, "sort_order")) || 0,
      variationFeeCents: Math.max(0, cents(fd, "variation_fee")),
    };
    let campaignId = id;
    if (id) await updateDoc(COLLECTIONS.orderCampaigns, id, data);
    else campaignId = await createDoc(COLLECTIONS.orderCampaigns, data);
    if (campaignId && ["closed", "completed"].includes(data.status) && !["closed", "completed"].includes(previousCampaign?.status || "")) {
      const snapshot = await safeOrderSnapshot({ actor: session, campaignId, reason: "chiusura campagna" });
      if (snapshot) await updateDoc(COLLECTIONS.orderCampaigns, campaignId, { closedSnapshotId: snapshot.id, closedSnapshotAt: snapshot.generatedAt });
    }
    invalidateContent(["campaigns"]);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "vestiario.campagna",
      entityType: "order_campaign",
      entityId: id || data.slug,
      summary: `${id ? "Modificata" : "Creata"} campagna ${name} (${data.status})`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : withQuery("/gestione/vestiario", { ok: "campagna" }));
}

export async function addCampaignItemAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    const campaignId = str(fd, "campaign_id");
    const garmentId = str(fd, "garment_id");
    if (!campaignId || !garmentId) throw new Error("Seleziona campagna e capo.");
    await createDoc(COLLECTIONS.campaignItems, {
      campaignId,
      garmentId,
      priceCents: cents(fd, "price"),
      maxPerMember: Number(str(fd, "max_per_member")) || 0,
      active: true,
      sortOrder: Number(str(fd, "sort_order")) || 0,
    });
    invalidateContent(["campaigns"]);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "vestiario.articolo",
      entityType: "order_campaign",
      entityId: campaignId,
      summary: "Aggiunto capo alla campagna",
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : withQuery("/gestione/vestiario", { ok: "articolo" }));
}

export async function updateOrderStatusAction(fd: FormData) {
  const orderId = str(fd, "order_id");
  const back = safeBack(fd.get("back"), "/gestione/vestiario");
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    if (!orderId) throw new Error("Ordine mancante.");
    const existing = await getDoc(COLLECTIONS.clothingOrders, orderId);
    if (!existing) throw new Error("Ordine non trovato.");
    const current = orderStage(existing.status);
    const requested = str(fd, "status");
    const target = requested ? orderStage(requested) : current;
    if (target === "annullato" && current !== "annullato") {
      const [member, campaign] = await Promise.all([
        getDoc(COLLECTIONS.members, existing.memberId),
        getDoc(COLLECTIONS.orderCampaigns, existing.campaignId),
      ]);
      const cancelled = await cancelClothingOrder({ actor: session, order: existing, reason: str(fd, "reason") || str(fd, "notes") });
      if (member && campaign) {
        await notifyClothingOrder({ actor: session, actorKind: "staff", member, campaign, order: cancelled.order, items: cancelled.items, actionLabel: "Ordine annullato dalla segreteria" });
        await safeOrderSnapshot({ actor: session, campaignId: campaign.id, reason: `annullamento ${cancelled.order.orderNumber} v${cancelled.order.version}` });
      }
    } else {
      if (target === "consegnato" && current !== "consegnato") {
        throw new Error("Per consegnare un ordine indica chi ritira nel riepilogo ritiri.");
      }
      if (current === "annullato" && target !== "annullato") throw new Error("Ordine annullato: crea un nuovo ordine se serve.");
      const version = Number(existing.version || 1) + 1;
      const data: Record<string, any> = {
        processedBy: session.uid,
        status: target,
        version,
        lastModifiedBy: session.uid,
        lastModifiedByName: session.displayName || session.email || "",
        lastModifiedByKind: "staff",
      };
      if (fd.has("payment_status")) data.paymentStatus = str(fd, "payment_status") || "da_pagare";
      if (fd.has("notes")) data.notes = str(fd, "notes");
      if (target === "ordinato" && current === "bozza") data.submittedAt = existing.submittedAt || new Date().toISOString();
      await updateDoc(COLLECTIONS.clothingOrders, orderId, data);
      const [member, campaign, items] = await Promise.all([
        getDoc(COLLECTIONS.members, existing.memberId),
        getDoc(COLLECTIONS.orderCampaigns, existing.campaignId),
        listAllDocs(COLLECTIONS.orderItems, [where("orderId", "==", orderId)], null, 1000),
      ]);
      await createDoc(COLLECTIONS.orderVersions, {
        orderId,
        campaignId: existing.campaignId,
        memberId: existing.memberId,
        version,
        actorUserId: session.uid,
        actorName: session.displayName || session.email || "",
        actorKind: "staff",
        mode: "stato",
        reason: str(fd, "reason"),
        summary: `Stato/pagamento aggiornati: ${orderStatusLabel(target)}`,
        before: { status: existing.status, paymentStatus: existing.paymentStatus, totalCents: existing.totalCents, notes: existing.notes || "" },
        after: { status: target, paymentStatus: data.paymentStatus || existing.paymentStatus, totalCents: existing.totalCents, notes: data.notes ?? existing.notes ?? "" },
        createdAt: new Date().toISOString(),
      });
      await logAudit({
        actorUserId: session.uid,
        actorName: session.displayName || session.email || "",
        action: "vestiario.ordine",
        entityType: "clothing_order",
        entityId: orderId,
        summary: `Stato ordine ${existing.orderNumber || orderId}: ${orderStatusLabel(target)} (v${version})`,
      });
      if (member && campaign && target !== "bozza") {
        await notifyClothingOrder({
          actor: session,
          actorKind: "staff",
          member,
          campaign,
          order: { ...existing, ...data },
          items,
          actionLabel: target === "pronto_ritiro" ? "Ordine pronto per il ritiro" : "Ordine aggiornato dalla segreteria",
        });
        await safeOrderSnapshot({ actor: session, campaignId: campaign.id, reason: `stato ordine ${existing.orderNumber || orderId} v${version}` });
      }
    }
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/vestiario");
  revalidatePath("/area/vestiario");
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "ordine" }));
}

export async function deliverOrderAction(fd: FormData) {
  const orderId = str(fd, "order_id");
  const existing = orderId ? await getDoc(COLLECTIONS.clothingOrders, orderId).catch(() => null) : null;
  const back = existing?.memberId ? `/gestione/vestiario/ritiri/${existing.memberId}` : safeBack(fd.get("back"), "/gestione/vestiario");
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    if (!orderId) throw new Error("Ordine mancante.");
    if (!existing) throw new Error("Ordine non trovato.");
    const stage = orderStage(existing.status);
    if (stage === "annullato") throw new Error("L'ordine è annullato.");
    if (stage === "consegnato") throw new Error("L'ordine è già consegnato.");
    if (stage === "ordinato") throw new Error("Segna prima l'ordine come «Pronto per il ritiro».");
    const pickedUpBy = str(fd, "picked_up_by");
    if (!pickedUpBy) throw new Error("Indica chi ritira i capi.");
    const items = await listAllDocs(COLLECTIONS.orderItems, [where("orderId", "==", orderId)], null, 500);
    const requested: Record<string, any> = {};
    for (const [key, value] of fd.entries()) {
      if (key.startsWith("qty_")) requested[key.slice(4)] = value;
    }
    const plan = planDelivery(items, requested);
    if (!plan.ok) throw new Error(plan.error);
    const updatedItems = applyDeliveryToItems(items, plan.lines);
    const nextDelivered: Record<string, number> = {};
    for (const item of updatedItems) nextDelivered[item.id] = Number(item.deliveredQty || 0);
    const variantIds = Array.from(new Set(plan.lines.map((line) => line.variantId).filter(Boolean)));
    const stockByVariant: Record<string, number> = {};
    for (const variantId of variantIds) {
      const variant = await getDoc(COLLECTIONS.garmentVariants, variantId).catch(() => null);
      if (variant) stockByVariant[variantId] = variantStock(variant);
    }
    const nextStock = applyDeliveryToStock(stockByVariant, plan.lines);
    for (const variantId of Object.keys(stockByVariant)) {
      await updateDoc(COLLECTIONS.garmentVariants, variantId, { stockQty: nextStock[variantId] });
    }
    invalidateContent(["campaigns"]);
    for (const line of plan.lines) {
      await updateDoc(COLLECTIONS.orderItems, line.itemId, { deliveredQty: nextDelivered[line.itemId] || 0 });
    }
    const complete = plan.complete;
    await updateDoc(COLLECTIONS.clothingOrders, orderId, {
      deliveredAt: new Date().toISOString(),
      pickedUpBy,
      ...(complete ? { status: "consegnato" } : {}),
      processedBy: session.uid,
    });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "vestiario.consegna",
      entityType: "clothing_order",
      entityId: orderId,
      summary: `Consegna ${existing.orderNumber || orderId}: ${plan.lines.reduce((n, line) => n + line.quantity, 0)} capi a ${pickedUpBy}${complete ? "" : " (parziale)"}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/vestiario");
  revalidatePath("/area/vestiario");
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "consegnato" }));
}

export async function importIcsEventsAction(fd: FormData) {
  let error = "";
  let created = 0;
  let duplicates = 0;
  let found = 0;
  try {
    const session = await requirePermission("events.manage");
    const file = getFile(fd, "file");
    if (!file) throw new Error("Scegli un file .ics da importare.");
    if (Number(file.size || 0) > ICS_IMPORT_MAX_BYTES) throw new Error("Il file .ics supera 1 MB.");
    const content = await file.text();
    const drafts = parseIcsEvents(content);
    if (!drafts.length) throw new Error("Nessun evento trovato nel file .ics nei prossimi 12 mesi.");
    const existing = await listAllDocs(COLLECTIONS.events, [], null, 5000);
    const marked = markIcsDuplicates(drafts, existing);
    found = marked.length;
    duplicates = marked.filter((d) => d.duplicate).length;
    const usedSlugs = new Set(existing.map((e) => String(e.slug || "")).filter(Boolean));
    for (const draft of marked) {
      if (draft.duplicate) continue;
      const baseSlug = slugify(draft.title) || "evento";
      let slug = baseSlug;
      while (usedSlugs.has(slug)) slug = `${baseSlug}-${randomToken(2)}`;
      usedSlugs.add(slug);
      await createDoc(COLLECTIONS.events, {
        slug,
        title: draft.title,
        type: "evento",
        description: draft.description,
        locationName: draft.locationName,
        address: "",
        startAt: draft.startAt,
        endAt: draft.endAt || null,
        allDay: draft.allDay,
        regOpensAt: null,
        regClosesAt: null,
        maxParticipants: 0,
        waitlistEnabled: true,
        feeCents: 0,
        paymentNote: "",
        status: "draft",
        publishedAt: null,
      });
      created++;
    }
    invalidateContent(["events"]);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "evento.import-ics",
      entityType: "event",
      entityId: "ics",
      summary: `Importazione ICS: ${found} occorrenze nei prossimi 12 mesi, ${created} bozze create, ${duplicates} duplicati saltati`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/eventi");
  revalidatePath("/eventi");
  redirect(
    error
      ? withQuery("/gestione/eventi", { errore: error })
      : withQuery("/gestione/eventi", {
          ok: "ics-importati",
          creati: String(created),
          duplicati: String(duplicates),
          trovati: String(found),
        }),
  );
}

export async function saveEventAction(fd: FormData) {
  let error = "";
  let id = str(fd, "event_id");
  let createdOccurrences = 0;
  let updatedSeriesCount = 0;
  let notifiedRegistrants = 0;
  let notifiedKind = "";
  let recurrence: EventRecurrence | null = null;
  try {
    const session = await requirePermission("events.manage");
    const title = str(fd, "title");
    if (!title) throw new Error("Titolo evento mancante.");
    const existing = id ? await getDoc(COLLECTIONS.events, id) : null;
    if (id && !existing) throw new Error("Evento non trovato.");
    let slug = slugify(str(fd, "slug") || existing?.slug || title) || `evento-${Date.now()}`;
    if (!existing) {
      const dup = await listDocs(COLLECTIONS.events, [where("slug", "==", slug)], null, 1).catch(() => []);
      if (dup[0]) slug = `${slug}-${randomToken(2)}`;
    }
    const startAt = localInputToIso(fd.get("start_at"));
    const endAt = localInputToIso(fd.get("end_at"));
    if (startAt && endAt && endAt < startAt) throw new Error("La fine non può precedere l'inizio.");
    const status = str(fd, "status") || "draft";
    const editScope = str(fd, "edit_scope") === "series" && existing?.seriesId ? "series" : "single";
    let clearRecurrence = false;
    if (!existing?.seriesId) {
      const hasRecurrenceFields = ["recurrence_frequency", "recurrence_weekday", "recurrence_interval", "recurrence_until"].some(
        (key) => fd.has(key),
      );
      if (hasRecurrenceFields) {
        const validated = validateEventRecurrence({
          startAt,
          frequency: str(fd, "recurrence_frequency"),
          weekday: str(fd, "recurrence_weekday"),
          interval: str(fd, "recurrence_interval"),
          until: str(fd, "recurrence_until"),
        });
        if (validated.ok === false) throw new Error(validated.error);
        recurrence = validated.recurrence;
        clearRecurrence =
          !recurrence &&
          Boolean(
            existing &&
              ("recurrenceFrequency" in existing ||
                "recurrenceWeekday" in existing ||
                "recurrenceInterval" in existing ||
                "recurrenceUntil" in existing),
          );
      }
    }
    const data: Record<string, any> = {
      slug,
      title,
      type: str(fd, "type") || "evento",
      description: str(fd, "description"),
      locationName: str(fd, "location_name"),
      address: str(fd, "address"),
      startAt: startAt || null,
      endAt: endAt || null,
      regOpensAt: localInputToIso(fd.get("reg_opens_at")) || null,
      regClosesAt: localInputToIso(fd.get("reg_closes_at")) || null,
      maxParticipants: Number(str(fd, "max_participants")) || 0,
      waitlistEnabled: bool(fd, "waitlist_enabled"),
      feeCents: cents(fd, "fee"),
      paymentNote: str(fd, "payment_note"),
      status,
      publishedAt: status === "published" ? existing?.publishedAt || new Date().toISOString() : existing?.publishedAt || null,
    };
    if (status !== "cancelled" && existing?.cancellationNotifiedAt) {
      data.cancellationNotifiedAt = FieldValue.delete();
    }
    if (fd.has("custom_fields_json")) {
      data.customFields = serializeCustomFields(fd.get("custom_fields_json"));
    }
    if (recurrence) {
      data.recurrenceFrequency = recurrence.frequency;
      data.recurrenceWeekday = recurrence.weekday;
      data.recurrenceInterval = recurrence.interval;
      data.recurrenceUntil = recurrence.until;
    } else if (clearRecurrence) {
      data.recurrenceFrequency = FieldValue.delete();
      data.recurrenceWeekday = FieldValue.delete();
      data.recurrenceInterval = FieldValue.delete();
      data.recurrenceUntil = FieldValue.delete();
    }
    const cover = getFile(fd, "cover");
    if (cover) {
      const uploaded = await uploadMedia(Buffer.from(await cover.arrayBuffer()), cover.name);
      data.coverFileId = uploaded.fileId;
    }
    if (editScope === "series" && existing?.seriesId) {
      const siblings = await listAllDocs(COLLECTIONS.events, [where("seriesId", "==", existing.seriesId)], null, 5000);
      const changeEntries: Array<{ previous: any; event: any }> = [];
      if (existing) changeEntries.push({ previous: existing, event: { ...existing, ...data, id } });
      await updateDoc(COLLECTIONS.events, id, data);
      updatedSeriesCount = 1;
      const shared: Record<string, any> = { ...data };
      delete shared.slug;
      delete shared.startAt;
      delete shared.endAt;
      delete shared.regOpensAt;
      delete shared.regClosesAt;
      delete shared.publishedAt;
      delete shared.status;
      delete shared.cancellationNotifiedAt;
      const dateReference = {
        startAt,
        endAt: data.endAt,
        regOpensAt: data.regOpensAt,
        regClosesAt: data.regClosesAt,
      };
      for (const sibling of siblings) {
        if (sibling.id === id) continue;
        const datePatch = shiftSeriesOccurrenceDates(sibling, existing, dateReference);
        const patch = { ...shared, ...datePatch };
        await updateDoc(COLLECTIONS.events, sibling.id, patch);
        changeEntries.push({ previous: sibling, event: { ...sibling, ...patch } });
        updatedSeriesCount += 1;
      }
      await logAudit({
        actorUserId: session.uid,
        actorName: session.displayName || session.email || "",
        action: "evento.serie-modifica",
        entityType: "event",
        entityId: id,
        summary: `Modificata la serie di ${title}: ${updatedSeriesCount} occorrenze aggiornate`,
      });
      if (existing) {
        try {
          const cancellation = await notifyEventCancellation(
            { previous: existing, event: { ...existing, ...data, id } },
            {
              actorUserId: session.uid,
              actorName: session.displayName || session.email || "",
            },
          );
          if (cancellation.notified > 0) {
            notifiedRegistrants += cancellation.notified;
            notifiedKind = "annullamento";
          }
        } catch (noticeError) {
          console.warn("[evento] avviso annullamento:", getErrorMessage(noticeError));
        }
      }
      try {
        const notice = await notifyEventChanges(changeEntries, {
          actorUserId: session.uid,
          actorName: session.displayName || session.email || "",
        });
        notifiedRegistrants += notice.notified;
      } catch (noticeError) {
        console.warn("[evento] avviso modifiche:", getErrorMessage(noticeError));
      }
    } else {
      if (id) await updateDoc(COLLECTIONS.events, id, data);
      else id = await createDoc(COLLECTIONS.events, data);
      if (recurrence) {
        const existingEvents = await listAllDocs(COLLECTIONS.events, [], null, 5000).catch(() => []);
        const built = buildRecurringOccurrences({ startAt, endAt, recurrence, existingEvents });
        if (built.ok === false) throw new Error(built.error);
        if (built.occurrences.length) {
          const seriesId = randomToken(8);
          await updateDoc(COLLECTIONS.events, id, { seriesId, seriesMasterId: id });
          const usedSlugs = new Set(existingEvents.map((row) => String(row.slug || "")).filter(Boolean));
          const master = { ...data, id, seriesId, seriesMasterId: id };
          for (const occurrence of built.occurrences) {
            const baseSlug = slugify(`${title}-${occurrence.dateKey}`) || "evento";
            let occurrenceSlug = baseSlug;
            let index = 2;
            while (usedSlugs.has(occurrenceSlug)) {
              occurrenceSlug = `${baseSlug}-${index}`;
              index += 1;
            }
            usedSlugs.add(occurrenceSlug);
            await createDoc(
              COLLECTIONS.events,
              buildSeriesOccurrenceData(master, occurrence, { seriesId, seriesMasterId: id, slug: occurrenceSlug }),
            );
            createdOccurrences += 1;
          }
        }
      }
      await logAudit({
        actorUserId: session.uid,
        actorName: session.displayName || session.email || "",
        action: "evento.salva",
        entityType: "event",
        entityId: id,
        summary: `${existing ? "Modificato" : "Creato"} evento ${title}${createdOccurrences ? ` (${createdOccurrences} occorrenze create come bozze)` : ""}`,
      });
      if (existing) {
        const nextEvent = { ...existing, ...data, id };
        try {
          const cancellation = await notifyEventCancellation(
            { previous: existing, event: nextEvent },
            {
              actorUserId: session.uid,
              actorName: session.displayName || session.email || "",
            },
          );
          if (cancellation.notified > 0) {
            notifiedRegistrants += cancellation.notified;
            notifiedKind = "annullamento";
          }
        } catch (noticeError) {
          console.warn("[evento] avviso annullamento:", getErrorMessage(noticeError));
        }
        try {
          const notice = await notifyEventChanges(
            [{ previous: existing, event: nextEvent }],
            {
              actorUserId: session.uid,
              actorName: session.displayName || session.email || "",
            },
          );
          notifiedRegistrants += notice.notified;
        } catch (noticeError) {
          console.warn("[evento] avviso modifiche:", getErrorMessage(noticeError));
        }
      }
    }
    if (bool(fd, "notify_members") && status === "published" && existing?.status !== "published" && id) {
      await queuePublishNoticeDraft({ kind: "evento", sourceId: id, title, body: data.description || title, link: `/eventi/${slug}`, createdBy: session.uid }).catch((e) => console.warn("[evento] bozza avviso:", getErrorMessage(e)));
    }
    invalidateContent(["events"]);
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/eventi");
  revalidatePath("/eventi");
  const notifiedQuery = notifiedRegistrants > 0 ? String(notifiedRegistrants) : "";
  const notifiedReason = notifiedKind || "";
  if (error) redirect(withQuery("/gestione/eventi", { errore: error }));
  if (updatedSeriesCount > 0) redirect(withQuery("/gestione/eventi", { ok: "serie", aggiornati: String(updatedSeriesCount), avvisati: notifiedQuery, avviso: notifiedReason }));
  if (createdOccurrences > 0) redirect(withQuery("/gestione/eventi", { ok: "serie", creati: String(createdOccurrences), avvisati: notifiedQuery, avviso: notifiedReason }));
  if (recurrence) redirect(withQuery("/gestione/eventi", { ok: "serie", avvisati: notifiedQuery, avviso: notifiedReason }));
  redirect(withQuery("/gestione/eventi", { ok: "evento", avvisati: notifiedQuery, avviso: notifiedReason }));
}

/**
 * Duplica un evento in una bozza: copia descrizione, luogo, quota, lista
 * d'attesa, campi personalizzati e copertina, con titolo «(copia)» e slug
 * univoco; non copia le iscrizioni.
 */
export async function duplicateEventAction(fd: FormData) {
  const eventId = str(fd, "event_id")
  let error = ""
  let newEventId = ""
  try {
    const session = await requirePermission("events.manage")
    if (!eventId) throw new Error("Evento mancante.")
    const event = await getDoc(COLLECTIONS.events, eventId)
    if (!event) throw new Error("Evento non trovato.")
    const existing = await listAllDocs(COLLECTIONS.events, [], null, 5000)
    const duplicate = buildEventDuplicate({
      event,
      existingSlugs: existing.map((row) => String(row.slug || "")).filter(Boolean),
    })
    newEventId = await createDoc(COLLECTIONS.events, duplicate.data)
    invalidateContent(["events"])
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "evento.duplica",
      entityType: "event",
      entityId: newEventId,
      summary: `Duplicato l'evento ${event.title || eventId}: ${duplicate.title} (${duplicate.slug})`,
    })
  } catch (e) {
    error = getErrorMessage(e)
  }
  revalidatePath("/gestione/eventi")
  revalidatePath("/eventi")
  if (error) {
    revalidatePath(`/gestione/eventi/${eventId}`)
    redirect(withQuery(`/gestione/eventi/${eventId}`, { errore: error }))
  }
  revalidatePath(`/gestione/eventi/${newEventId}`)
  redirect(withQuery(`/gestione/eventi/${newEventId}`, { ok: "duplicato" }))
}

export async function updateRegistrationAdminAction(fd: FormData) {
  const regId = str(fd, "registration_id");
  const eventId = str(fd, "event_id");
  const back = `/gestione/eventi/${eventId}`;
  let error = "";
  try {
    const session = await requirePermission("events.manage");
    if (!regId) throw new Error("Iscrizione mancante.");
    await updateDoc(COLLECTIONS.eventRegistrations, regId, {
      status: str(fd, "status") || "confermata",
      paymentStatus: str(fd, "payment_status") || "da_pagare",
      bibNumber: str(fd, "bib_number"),
      notes: str(fd, "notes"),
    });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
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

/**
 * Promuove manualmente un iscritto dalla lista d'attesa: in transazione verifica
 * che sia ancora in `lista_attesa`, lo porta a `confermata` con `promotedAt`,
 * accoda via coda notifiche email e notifica in-app con
 * `buildWaitlistPromotionEmail` e scrive l'audit `evento.lista-attesa-promosso`;
 * chi non è più in lista d'attesa viene saltato.
 */
export async function promoteWaitlistedRegistrationAction(fd: FormData) {
  const eventId = str(fd, "event_id");
  const regId = str(fd, "registration_id");
  const back = safeBack(fd.get("back"), eventId ? `/gestione/eventi/${eventId}` : "/gestione/eventi");
  let error = "";
  let okCode = "promosso";
  let msg = "";
  try {
    const session = await requirePermission("events.manage");
    if (!regId) throw new Error("Iscrizione mancante.");
    const ref = docRef(COLLECTIONS.eventRegistrations, regId);
    let promoted: any = null;
    await runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error("Iscrizione non trovata.");
      const current = { id: snap.id, ...(snap.data() || {}) };
      if (!isWaitlistRegistration(current)) return;
      tx.update(ref, {
        status: "confermata",
        promotedAt: new Date().toISOString(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      promoted = current;
    });
    if (!promoted) {
      okCode = "promozione-saltata";
      msg = "L'iscrizione non è più in lista d'attesa: nessuna promozione eseguita.";
    } else {
      const promotedEventId = String(promoted.eventId || eventId || "");
      const memberId = String(promoted.memberId || "");
      const [member, event] = await Promise.all([
        memberId ? getDoc(COLLECTIONS.members, memberId) : Promise.resolve(null),
        promotedEventId ? getDoc(COLLECTIONS.events, promotedEventId) : Promise.resolve(null),
      ]);
      const target = selectWaitlistPromotionTarget(promoted, member);
      const displayName = target?.memberName || (member ? fullName(member) : "") || memberId || "socio";
      const emailMessage = buildWaitlistPromotionEmail({
        event,
        member,
        baseUrl: await getBaseUrl().catch(() => ""),
      });
      let emailMessageId = "";
      let emailError = "";
      let inappFallback = false;
      if (emailMessage && target) {
        try {
          const res = await queueBulkMessage({
            title: emailMessage.title,
            subject: emailMessage.subject,
            bodyMd: emailMessage.bodyMd,
            category: "servizio",
            channels: ["email", "inapp"],
            recipients: [
              {
                type: "member",
                id: target.memberId,
                name: emailMessage.name,
                email: emailMessage.email,
                userId: target.userId || member?.userId || undefined,
                prefs: mergePrefs(member?.prefs),
              },
            ],
            audience: { kind: "event_waitlist", eventId: promotedEventId },
            link: "/area/eventi",
            createdBy: session.uid,
            processNow: false,
          });
          emailMessageId = res.messageId;
        } catch (e) {
          emailError = getErrorMessage(e);
          console.warn("[lista attesa] notifica:", emailError);
        }
      }
      if (!emailMessageId) {
        const userId = target?.userId || String(member?.userId || "");
        if (userId) {
          await createNotification({
            userId,
            title: "Sei stato ammesso dall'elenco d'attesa",
            body: `Il tuo posto per ${event?.title || "l'evento"} è stato confermato.`,
            link: "/area/eventi",
          });
          inappFallback = true;
        }
      }
      await logAudit({
        actorUserId: session.uid,
        actorName: session.displayName || session.email || "",
        action: "evento.lista-attesa-promosso",
        entityType: "event_registration",
        entityId: regId,
        summary: `Promosso manualmente dalla lista d'attesa ${displayName} per l'evento «${event?.title || "Evento"}»`,
        metadata: {
          eventId: promotedEventId,
          registrationId: regId,
          memberId,
          emailQueued: Boolean(emailMessageId),
          messageId: emailMessageId,
          inappQueued: Boolean(emailMessageId || inappFallback),
          ...(emailError ? { emailError } : {}),
        },
      });
      if (emailMessageId) {
        msg = `Promosso dalla lista d'attesa: ${displayName}. Email e notifica in-app accodate.`;
      } else if (inappFallback) {
        msg = `Promosso dalla lista d'attesa: ${displayName}. Notifica in-app inviata; email non accodata.`;
      } else {
        msg = `Promosso dalla lista d'attesa: ${displayName}.`;
      }
      if (promotedEventId) revalidatePath(`/gestione/eventi/${promotedEventId}`);
    }
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath(back);
  revalidatePath("/gestione/eventi");
  revalidatePath("/area/eventi");
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: okCode, msg }));
}

/**
 * Check-in del socio all'evento dalla pagina operatore: salva l'ora di presenza
 * sul tesseramento dell'evento. Se il socio non è iscritto (o è in lista d'attesa)
 * lo aggiunge a mano; certificato e quota non bloccano la presenza.
 */
export async function checkInMemberAction(fd: FormData) {
  const eventId = str(fd, "event_id");
  let okName = "";
  let error = "";
  try {
    const session = await requirePermission("events.manage");
    if (!eventId) throw new Error("Evento mancante.");
    const memberId = str(fd, "member_id");
    if (!memberId) throw new Error("Socio mancante.");
    const event = await getDoc(COLLECTIONS.events, eventId);
    if (!event) throw new Error("Evento non trovato.");
    const member = await getDoc(COLLECTIONS.members, memberId);
    if (!member) throw new Error("Socio non trovato.");
    const now = new Date().toISOString();
    const existing = (
      await listAllDocs(COLLECTIONS.eventRegistrations, [where("eventId", "==", eventId)], null, 5000)
    ).filter((r) => r.memberId === memberId);
    const active =
      existing.find((r) => r.status === "confermata") || existing.find((r) => r.status === "lista_attesa") || null;
    let registrationId = active?.id || "";
    if (active) {
      const patch: Record<string, any> = {};
      if (!active.checkedInAt) patch.checkedInAt = now;
      if (active.status === "lista_attesa") patch.status = "confermata";
      if (Object.keys(patch).length) await updateDoc(COLLECTIONS.eventRegistrations, active.id, patch);
    } else {
      registrationId = await createDoc(COLLECTIONS.eventRegistrations, {
        eventId,
        memberId,
        status: "confermata",
        answers: "{}",
        bibNumber: "",
        notes: "",
        paymentStatus: Number(event.feeCents || 0) > 0 ? "da_pagare" : "esente",
        registeredAt: now,
        addedManually: true,
        checkedInAt: now,
      });
    }
    okName = fullName(member);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "evento.checkin",
      entityType: "event_registration",
      entityId: registrationId,
      summary: `Check-in di ${okName} per ${event.title || "l'evento"}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/check-in");
  revalidatePath(`/gestione/eventi/${eventId}`);
  const back = `/gestione/check-in?evento=${encodeURIComponent(eventId)}`;
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: okName }));
}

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
    const attachments = await loadCampaignAttachments(fd);
    if (mode === "test") {
      const to = normalizeEmail(fd.get("test_email")) || session.email || "";
      if (!emailOk(to)) throw new Error("Email di prova non valida.");
      await sendTestEmail(to, session.displayName || to, subject, bodyMd, attachments);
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
          const event = audience.event_id ? await getDoc(COLLECTIONS.events, audience.event_id).catch(() => null) : null;
          audience.event_title = event?.title || "";
        }
        audience.includeSubscribers = kind === "members_mailing" ? true : bool(fd, "include_subscribers");
      }
      const channelsRaw = fd.getAll("channels").map(String).filter((c) => ["email", "inapp", "telegram", "push", "telegram_channel"].includes(c));
      const channels = (category === "marketing" ? ["email"] : channelsRaw.length ? channelsRaw : ["inapp"]) as any;
      const telegramChannel = category !== "marketing" && channelsRaw.includes("telegram_channel");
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
        createdBy: session.uid,
        attachments,
      });
      await logAudit({
        actorUserId: session.uid,
        actorName: session.displayName || session.email || "",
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

/**
 * Annulla una comunicazione programmata: in transazione verifica che sia
 * ancora in stato `programmata`, la imposta ad `annullata` con `cancelledAt` e
 * `cancelledBy` e scrive l'audit `comunicazione.annulla`.
 */
export async function approvePublishNoticeAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("communications.send");
    const id = str(fd, "message_id");
    const draft = id ? await getDoc(COLLECTIONS.messages, id) : null;
    if (!draft || draft.status !== "bozza_da_approvare") throw new Error("Bozza avviso non trovata o gia approvata.");
    const audience = parseJson<any>(draft.audience, { kind: "members", status: "attivo", filter: "all" });
    const res = await dispatchCampaign({
      title: draft.title, subject: draft.subject || draft.title, bodyMd: draft.bodyMd,
      category: "informativa", channels: (draft.channels || ["email", "telegram", "inapp"]) as any,
      audience, telegramChannel: Boolean(draft.telegramChannel), createdBy: session.uid,
    });
    await updateDoc(COLLECTIONS.messages, id, { status: "approvata", approvedBy: session.uid, approvedAt: new Date().toISOString(), dispatchedMessageId: res.messageId });
    await logAudit({ actorUserId: session.uid, actorName: session.displayName || session.email || "", action: "comunicazione.approva-avviso", entityType: "message", entityId: id, summary: `Approvato avviso pubblicazione "${draft.title}" (${res.recipients} destinatari)` });
  } catch (e) { error = getErrorMessage(e); }
  revalidatePath("/gestione/comunicazioni");
  redirect(error ? withQuery("/gestione/comunicazioni", { errore: error }) : withQuery("/gestione/comunicazioni", { ok: "avviso-approvato" }));
}

export async function cancelScheduledMessageAction(fd: FormData) {
  let error = "";
  let title = "";
  try {
    const session = await requirePermission("communications.send");
    const id = str(fd, "message_id");
    if (!id) throw new Error("Comunicazione mancante.");
    const ref = docRef(COLLECTIONS.messages, id);
    await runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error("Comunicazione non trovata.");
      const data = snap.data() || {};
      if (!canCancelScheduledMessage(data)) {
        throw new Error("La comunicazione non è più programmata e non può essere annullata.");
      }
      title = String(data.title || "comunicazione");
      tx.update(ref, {
        status: "annullata",
        cancelledAt: new Date().toISOString(),
        cancelledBy: session.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "comunicazione.annulla",
      entityType: "message",
      entityId: id,
      summary: `Annullata comunicazione programmata "${title}"`,
      metadata: { messageId: id, title },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/comunicazioni");
  redirect(
    error
      ? withQuery("/gestione/comunicazioni", { errore: error })
      : withQuery("/gestione/comunicazioni", { ok: "annullata" }),
  );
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
    if (!["email", "inapp", "telegram", "push", "telegram_channel"].includes(channel)) throw new Error("Canale template non valido.");
    if (!["servizio", "informativa", "marketing"].includes(category)) throw new Error("Categoria template non valida.");
    const data: Record<string, any> = {
      name,
      channel,
      category,
      subject: subject || name,
      bodyMd,
      active: bool(fd, "active"),
    };
    if (id) await updateDoc(COLLECTIONS.communicationTemplates, id, data);
    else await createDoc(COLLECTIONS.communicationTemplates, data);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "template.salva",
      entityType: "communication_template",
      entityId: id || name,
      summary: `${id ? "Modificato" : "Creato"} template "${name}" (${channel})`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/comunicazioni");
  redirect(error ? withQuery("/gestione/comunicazioni", { errore: error }) : withQuery("/gestione/comunicazioni", { ok: "template" }));
}

export async function deleteCommunicationTemplateAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("communications.send");
    const id = str(fd, "template_id");
    if (!id) throw new Error("Template mancante.");
    const template = await getDoc(COLLECTIONS.communicationTemplates, id);
    await deleteDoc(COLLECTIONS.communicationTemplates, id);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "template.elimina",
      entityType: "communication_template",
      entityId: id,
      summary: `Eliminato template "${template?.name || id}"`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/comunicazioni");
  redirect(error ? withQuery("/gestione/comunicazioni", { errore: error }) : withQuery("/gestione/comunicazioni", { ok: "template-eliminato" }));
}

export async function saveAudienceSegmentAction(fd: FormData): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requirePermission("communications.send");
    const parsed = buildAudienceSegment({
      name: str(fd, "segment_name"),
      audienceKind: str(fd, "audience_kind"),
      audienceStatus: str(fd, "audience_status"),
      audienceFilter: str(fd, "audience_filter"),
      audienceTag: str(fd, "audience_tag"),
      audienceEvent: str(fd, "audience_event"),
      includeSubscribers: bool(fd, "include_subscribers"),
    });
    if (!parsed.ok) throw new Error((parsed as { error?: string }).error || "Segmento non valido.");
    let eventTitle = "";
    if (parsed.segment.audienceFilter === "event") {
      const event = await getDoc(COLLECTIONS.events, parsed.segment.audienceEvent).catch(() => null);
      eventTitle = String(event?.title || "");
    }
    const id = await createDoc(COLLECTIONS.audienceSegments, {
      ...parsed.segment,
      audienceEventTitle: eventTitle,
      createdBy: session.uid,
      createdByName: session.displayName || session.email || "",
    });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "comunicazione.segmento-salvato",
      entityType: "audience_segment",
      entityId: id,
      summary: `Salvato segmento di pubblico "${parsed.segment.name}"`,
    });
    revalidatePath("/gestione/comunicazioni");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: getErrorMessage(e) };
  }
}

export async function deleteAudienceSegmentAction(segmentId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requirePermission("communications.send");
    const id = String(segmentId || "").trim();
    if (!id) throw new Error("Segmento mancante.");
    const segment = await getDoc(COLLECTIONS.audienceSegments, id);
    await deleteDoc(COLLECTIONS.audienceSegments, id);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "comunicazione.segmento-eliminato",
      entityType: "audience_segment",
      entityId: id,
      summary: `Eliminato segmento di pubblico "${segment?.name || id}"`,
    });
    revalidatePath("/gestione/comunicazioni");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: getErrorMessage(e) };
  }
}

export async function uploadCommunicationImageAction(fd: FormData): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requirePermission("communications.send");
    const file = getFile(fd, "image");
    if (!file) throw new Error("Scegli un'immagine da caricare.");
    const altRaw = str(fd, "alt");
    if (!altRaw) throw new Error("Scrivi un testo alternativo per l'immagine.");
    if (Number(file.size || 0) > EMAIL_IMAGE_UPLOAD_MAX_BYTES) {
      throw new Error("Immagine troppo grande: scegline una sotto gli 8 MB.");
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    // Stessi controlli dei contenuti del sito: estensione, tipo e firma binaria.
    const uploaded = await uploadMedia(buffer, file.name, file.type || undefined);
    const width = Math.max(0, Math.floor(Number(str(fd, "width")) || 0));
    const height = Math.max(0, Math.floor(Number(str(fd, "height")) || 0));
    const alt = cleanImageAlt(altRaw);
    await createDoc(COLLECTIONS.communicationImages, {
      fileId: uploaded.fileId,
      name: uploaded.name,
      alt,
      width,
      height,
      sizeBytes: buffer.length,
      uploadedBy: session.uid,
      uploadedByName: session.displayName || session.email || "",
      uploadedAt: new Date().toISOString(),
    });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "comunicazione.immagine",
      entityType: "communication_image",
      entityId: uploaded.fileId,
      summary: `Caricata immagine per le comunicazioni: ${alt}`,
    });
    revalidatePath("/gestione/comunicazioni");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: getErrorMessage(e) };
  }
}

export async function deleteCommunicationImageAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("communications.send");
    const imageId = str(fd, "image_id");
    if (!imageId) throw new Error("Immagine mancante.");
    const image = await getDoc(COLLECTIONS.communicationImages, imageId);
    if (!image) throw new Error("Immagine non trovata.");
    const [messages, templates] = await Promise.all([
      listAllDocs(COLLECTIONS.messages, [], null, 2000),
      listAllDocs(COLLECTIONS.communicationTemplates, [], null, 500),
    ]);
    const contents = [...messages, ...templates].map((row) => String(row?.bodyMd || ""));
    if (!orphanCommunicationImages([image], contents).length) {
      throw new Error("L'immagine è usata in una comunicazione o in un template: non è orfana.");
    }
    if (image.fileId) await deleteStoredFile(image.fileId).catch(() => undefined);
    await deleteDoc(COLLECTIONS.communicationImages, imageId);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "comunicazione.immagine-eliminata",
      entityType: "communication_image",
      entityId: image.fileId || imageId,
      summary: `Eliminata immagine orfana delle comunicazioni: ${image.alt || image.fileId || imageId}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/comunicazioni");
  redirect(error ? withQuery("/gestione/comunicazioni", { errore: error }) : withQuery("/gestione/comunicazioni", { ok: "immagine-eliminata" }));
}

export async function uploadCommunicationAttachmentAction(fd: FormData): Promise<{
  ok: boolean;
  error?: string;
  attachment?: { id: string; fileId: string; name: string; sizeBytes: number };
}> {
  try {
    const session = await requirePermission("communications.send");
    const file = getFile(fd, "attachment");
    if (!file) throw new Error("Scegli un documento PDF da caricare.");
    const initial = validateCommunicationAttachmentFile({ name: file.name, type: file.type, size: file.size });
    if (!initial.ok) throw new Error(initial.error);
    const [existing, messages] = await Promise.all([
      listAllDocs(COLLECTIONS.communicationAttachments, [], null, 500),
      listAllDocs(COLLECTIONS.messages, [], null, 2000),
    ]);
    const pending = orphanCommunicationAttachments(existing, messages);
    if (pending.length >= COMMUNICATION_ATTACHMENT_MAX_COUNT) {
      throw new Error(
        `Puoi tenere al massimo ${COMMUNICATION_ATTACHMENT_MAX_COUNT} documenti PDF in attesa: invia o elimina quelli già caricati.`,
      );
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const checked = validateCommunicationAttachmentFile({ name: file.name, type: file.type, size: buffer.length });
    if (!checked.ok) throw new Error(checked.error);
    if (buffer.length > COMMUNICATION_ATTACHMENT_MAX_BYTES) throw new Error("Il documento supera il limite di 10 MB.");
    // Stessi controlli dei contenuti del sito: estensione, tipo e firma binaria.
    const uploaded = await uploadPrivateDocument(buffer, checked.name, checked.mime);
    const id = await createDoc(COLLECTIONS.communicationAttachments, {
      fileId: uploaded.fileId,
      name: checked.name,
      sizeBytes: buffer.length,
      uploadedBy: session.uid,
      uploadedByName: session.displayName || session.email || "",
      uploadedAt: new Date().toISOString(),
    });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "comunicazione.allegato",
      entityType: "communication_attachment",
      entityId: uploaded.fileId,
      summary: `Caricato allegato PDF per le comunicazioni: ${checked.name}`,
    });
    revalidatePath("/gestione/comunicazioni");
    return { ok: true, attachment: { id, fileId: uploaded.fileId, name: checked.name, sizeBytes: buffer.length } };
  } catch (e) {
    return { ok: false, error: getErrorMessage(e) };
  }
}

export async function deleteCommunicationAttachmentAction(fd: FormData): Promise<{ ok: boolean; error?: string }> {
  try {
    const session = await requirePermission("communications.send");
    const attachmentId = str(fd, "attachment_id");
    if (!attachmentId) throw new Error("Allegato mancante.");
    const attachment = await getDoc(COLLECTIONS.communicationAttachments, attachmentId);
    if (!attachment) throw new Error("Allegato non trovato.");
    const messages = await listAllDocs(COLLECTIONS.messages, [], null, 2000);
    if (!orphanCommunicationAttachments([attachment], messages).length) {
      throw new Error("L'allegato è già stato inviato in una comunicazione: non si può eliminare.");
    }
    if (attachment.fileId) await deleteStoredFile(attachment.fileId).catch(() => undefined);
    await deleteDoc(COLLECTIONS.communicationAttachments, attachmentId);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "comunicazione.allegato-eliminato",
      entityType: "communication_attachment",
      entityId: attachment.fileId || attachmentId,
      summary: `Eliminato allegato PDF dalle comunicazioni: ${attachment.name || attachment.fileId || attachmentId}`,
    });
    revalidatePath("/gestione/comunicazioni");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: getErrorMessage(e) };
  }
}

export async function deleteOrphanCommunicationAttachmentsAction(): Promise<{ ok: boolean; error?: string; deleted?: number }> {
  try {
    const session = await requirePermission("communications.send");
    const [attachments, messages] = await Promise.all([
      listAllDocs(COLLECTIONS.communicationAttachments, [], null, 500),
      listAllDocs(COLLECTIONS.messages, [], null, 2000),
    ]);
    const orphans = orphanCommunicationAttachments(attachments, messages);
    for (const orphan of orphans) {
      if (orphan.fileId) await deleteStoredFile(String(orphan.fileId)).catch(() => undefined);
      if (orphan.id) await deleteDoc(COLLECTIONS.communicationAttachments, String(orphan.id));
    }
    if (orphans.length) {
      await logAudit({
        actorUserId: session.uid,
        actorName: session.displayName || session.email || "",
        action: "comunicazione.allegati-orfani",
        entityType: "communication_attachment",
        entityId: "orphans",
        summary: `Eliminati ${orphans.length} allegati PDF orfani dalle comunicazioni`,
      });
      revalidatePath("/gestione/comunicazioni");
    }
    return { ok: true, deleted: orphans.length };
  } catch (e) {
    return { ok: false, error: getErrorMessage(e) };
  }
}

export async function runImportAction(fd: FormData) {
  let error = "";
  let batchId = "";
  const batchIdInput = str(fd, "batch_id");
  try {
    const session = await requirePermission("import.manage");
    const actor = { userId: session.uid, name: session.displayName || session.email || "Operatore" };
    if (batchIdInput) {
      const existing = await getDoc(COLLECTIONS.importBatches, batchIdInput);
      if (!existing) throw new Error("Lotto di analisi non trovato.");
      const manifest = parseJson<any>(existing.files, null);
      if (!manifest?.sheet?.fileId) {
        throw new Error("I file di questa analisi non sono più disponibili: ricarica i file e rilancia l'analisi.");
      }
      const sheetBuffer = Buffer.from(await downloadPrivateFile(manifest.sheet.fileId));
      let archiveBuffer: Buffer | null = null;
      let archiveName = "";
      if (manifest?.archive?.fileId) {
        archiveBuffer = Buffer.from(await downloadPrivateFile(manifest.archive.fileId));
        archiveName = manifest.archive.name || "allegati.zip";
      }
      const result = await importMembersAndDocuments({
        fileBuffer: sheetBuffer,
        fileName: manifest.sheet.name || existing.fileName || "soci.xlsx",
        archiveBuffer,
        archiveName,
        dryRun: false,
        updateExisting: manifest.updateExisting !== false,
        preset: normalizeImportPreset(manifest.preset),
        actor,
        batchId: existing.id,
      });
      await updateDoc(COLLECTIONS.importBatches, existing.id, {
        status: "completato",
        completedAt: new Date().toISOString(),
        stats: JSON.stringify(result),
        files: "",
      }).catch(() => undefined);
      for (const item of [manifest.sheet, manifest.archive].filter(Boolean)) {
        if (item?.fileId) await deleteStoredFile(item.fileId).catch(() => undefined);
      }
      batchId = existing.id;
    } else {
      const file = getFile(fd, "file");
      if (!file) throw new Error("Seleziona un file CSV o Excel.");
      if (file.size > 15 * 1024 * 1024) throw new Error("Il file soci supera 15 MB.");
      const archiveFile = getFile(fd, "archive");
      if (archiveFile && archiveFile.size > 25 * 1024 * 1024) throw new Error("L'archivio allegati supera 25 MB.");
      const dryRun = bool(fd, "dry_run");
      const updateExisting = bool(fd, "update_existing");
      const preset = normalizeImportPreset(fd.get("preset"));
      const sheetBuffer = Buffer.from(await file.arrayBuffer());
      const archiveBuffer = archiveFile ? Buffer.from(await archiveFile.arrayBuffer()) : null;
      const result = await importMembersAndDocuments({
        fileBuffer: sheetBuffer,
        fileName: file.name,
        archiveBuffer,
        archiveName: archiveFile?.name,
        dryRun,
        updateExisting,
        preset,
        actor,
      });
      let targetBatchId = "";
      if (dryRun) {
        let filesJson = "";
        let storedSheet: { fileId: string; name: string } | null = null;
        try {
          const uploadedSheet = await uploadPrivateDocument(sheetBuffer, file.name);
          storedSheet = { fileId: uploadedSheet.fileId, name: uploadedSheet.name };
          const manifest: Record<string, any> = { sheet: storedSheet, archive: null, updateExisting, preset };
          if (archiveBuffer && archiveFile) {
            const uploadedArchive = await uploadPrivateDocument(archiveBuffer, archiveFile.name);
            manifest.archive = { fileId: uploadedArchive.fileId, name: uploadedArchive.name };
          }
          filesJson = JSON.stringify(manifest);
        } catch (uploadError) {
          console.warn("[import] file temporanei:", getErrorMessage(uploadError));
          if (storedSheet?.fileId) await deleteStoredFile(storedSheet.fileId).catch(() => undefined);
          filesJson = "";
        }
        targetBatchId = await createDoc(COLLECTIONS.importBatches, {
          kind: "analisi",
          fileName: file.name,
          status: "analisi",
          stats: JSON.stringify(result),
          files: filesJson,
          createdBy: session.uid,
        });
      } else {
        targetBatchId = result.batchId || "";
      }
      batchId = targetBatchId;
    }
  } catch (e) {
    error = getErrorMessage(e);
  }
  if (error) redirect(withQuery("/gestione/importa", { errore: error, batch: batchIdInput || batchId || null }));
  redirect(withQuery("/gestione/importa", { batch: batchId }));
}

async function queueOperatorInviteEmail(input: {
  inviteId: string;
  name: string;
  email: string;
  roleId: string; roleIds?: string[]; roleName: string; permissionOverrides?: any; memberId?: string;
  expiresOn: string; createdBy: string;
}): Promise<{ emailQueued: boolean; messageId: string }> {
  const { inviteId, name, email, roleId, roleName, expiresOn, createdBy } = input;
  const roleIds=input.roleIds?.length?input.roleIds:[roleId];
  const token = await createOperatorInviteToken({ id: inviteId, email, roleId, roleIds, permissionOverrides:input.permissionOverrides, memberId:input.memberId, expiresOn });
  const base = await getBaseUrl();
  const link = `${base}/invito/${encodeURIComponent(token)}`;
  const site = await getSetting<any>("site", {});
  const club = String(site?.club_name || "Pedale Bellariese");
  const bodyMd = `Ciao${name ? ` ${name}` : ""},

la segreteria di ${club} ti ha invitato come operatore con i ruoli **${roleName}**.

[Attiva il tuo account](${link})

Il link scade il **${formatDate(expiresOn)}** ed è utilizzabile una sola volta: imposta la password (almeno 8 caratteri) e accedi alla gestione.
Se non riconosci questo invito, ignora questa email.`;
  let emailQueued = false;
  let emailMessageId = "";
  try {
    const queued = await queueBulkMessage({
      title: `Invito operatore – ${name}`,
      subject: `Invito come operatore · ${club}`,
      bodyMd,
      category: "servizio",
      channels: ["email"],
      recipients: [{ type: "user", id: inviteId, name, email }],
      audience: { kind: "operator_invite", inviteId, roleId, roleIds },
      createdBy,
      processNow: true,
    });
    emailQueued = queued.queued > 0;
    emailMessageId = queued.messageId;
    if (emailMessageId) {
      await updateDoc(COLLECTIONS.operatorInvites, inviteId, { emailMessageId }).catch(() => undefined);
    }
  } catch (mailError) {
    console.warn("[utenti] invito operatore:", getErrorMessage(mailError));
  }
  return { emailQueued, messageId: emailMessageId };
}

export async function inviteOperatorAction(fd: FormData) {
  let error = "";
  let emailQueued = false;
  try {
    const session = await requirePermission("users.manage");
    const name = str(fd, "name");
    const email = normalizeEmail(fd.get("email"));
    if (!name || !emailOk(email)) throw new Error("Nome ed email sono obbligatori.");
    const grant=parseInviteGrant(fd,"segreteria"); const validated=await validateInviteGrant(session,grant);
    const roleIds=grant.roleIds, roleId=roleIds[0];
    const expiry = validateOperatorInviteExpiry(fd.get("expires_on"), todayInRome());
    if (expiry.ok === false) throw new Error(expiry.error);
    const expiresOn = expiry.expiresOn;
    const roleName = validated.roleNames.join(", ");
    const inviteId = await createDoc(COLLECTIONS.operatorInvites, {
      name,
      email,
      roleId, roleIds, roleName, permissionOverrides:grant.permissionOverrides, effectivePermissions:validated.effectivePermissions,
      expiresOn, status: "in_attesa", createdBy: session.uid,
      createdByName: session.displayName || session.email || "",
    });
    const mailing = await queueOperatorInviteEmail({
      inviteId, name, email, roleId, roleIds, roleName, permissionOverrides:grant.permissionOverrides,
      expiresOn,
      createdBy: session.uid,
    });
    emailQueued = mailing.emailQueued;
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "utente.invito",
      entityType: "operator_invite",
      entityId: inviteId,
      summary: `Invitato operatore ${name} con ruoli ${roleName}, scadenza ${expiresOn}`,
      metadata: { roleId, roleIds, permissionOverrides:grant.permissionOverrides, expiresOn, emailQueued, messageId: mailing.messageId },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/utenti");
  redirect(
    error
      ? withQuery("/gestione/utenti", { errore: error })
      : withQuery("/gestione/utenti", { ok: "invito", email: emailQueued ? "coda" : "non-inviata" }),
  );
}

export async function revokeOperatorInviteAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("users.manage");
    const inviteId = str(fd, "invite_id");
    if (!inviteId) throw new Error("Invito mancante.");
    const invite = await getDoc(COLLECTIONS.operatorInvites, inviteId);
    if (!invite) throw new Error("Invito non trovato.");
    const status = operatorInviteDisplayStatus(invite, todayInRome());
    if (status !== "in_attesa") throw new Error("Puoi revocare solo un invito in attesa.");
    const actorName = session.displayName || session.email || "";
    await updateDoc(COLLECTIONS.operatorInvites, inviteId, {
      status: "annullato",
      revokedAt: new Date().toISOString(),
      revokedBy: session.uid,
      revokedByName: actorName,
    });
    await logAudit({
      actorUserId: session.uid,
      actorName,
      action: "utente.invito-revocato",
      entityType: "operator_invite",
      entityId: inviteId,
      summary: `Revocato invito operatore ${invite.name || ""}`.trim(),
      metadata: { roleId: invite.roleId, roleIds: cleanInviteRoleIds(invite) },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/utenti");
  redirect(
    error
      ? withQuery("/gestione/utenti", { errore: error })
      : withQuery("/gestione/utenti", { ok: "invito-revocato" }),
  );
}

export async function renewOperatorInviteAction(fd: FormData) {
  let error = "";
  let emailQueued = false;
  try {
    const session = await requirePermission("users.manage");
    const inviteId = str(fd, "invite_id");
    if (!inviteId) throw new Error("Invito mancante.");
    const existing = await getDoc(COLLECTIONS.operatorInvites, inviteId);
    if (!existing) throw new Error("Invito non trovato.");
    const status = operatorInviteDisplayStatus(existing, todayInRome());
    if (status !== "in_attesa") throw new Error("Puoi generare un nuovo invito solo da un invito in attesa.");
    const grant={roleIds:cleanInviteRoleIds(existing),permissionOverrides:cleanPermissionOverrides(existing.permissionOverrides,ALL_PERMISSION_KEYS)};
    const validated=await validateInviteGrant(session,grant);
    const expiry = validateOperatorInviteExpiry(existing.expiresOn, todayInRome());
    if (expiry.ok === false) throw new Error(expiry.error);
    const name = String(existing.name || "").trim();
    const email = normalizeEmail(existing.email);
    const roleIds=grant.roleIds, roleId=roleIds[0]||"";
    if (!name || !emailOk(email) || !roleId) throw new Error("Dati dell'invito non validi.");
    const roleName = validated.roleNames.join(", ");
    const expiresOn = expiry.expiresOn;
    const actorName = session.displayName || session.email || "";
    const newInviteId = await createDoc(COLLECTIONS.operatorInvites, {
      name,
      email,
      roleId, roleIds, roleName, permissionOverrides:grant.permissionOverrides, effectivePermissions:validated.effectivePermissions, memberId:existing.memberId||"",
      expiresOn, status: "in_attesa", createdBy: session.uid, createdByName: actorName, replacesInviteId: inviteId,
    });
    await updateDoc(COLLECTIONS.operatorInvites, inviteId, {
      status: "annullato",
      revokedAt: new Date().toISOString(),
      revokedBy: session.uid,
      revokedByName: actorName,
      replacedByInviteId: newInviteId,
    });
    const mailing = await queueOperatorInviteEmail({
      inviteId: newInviteId, name, email, roleId, roleIds, roleName, permissionOverrides:grant.permissionOverrides, memberId:existing.memberId||"",
      expiresOn,
      createdBy: session.uid,
    });
    emailQueued = mailing.emailQueued;
    await logAudit({
      actorUserId: session.uid,
      actorName,
      action: "utente.invito-rigenerato",
      entityType: "operator_invite",
      entityId: newInviteId,
      summary: `Rigenerato invito operatore per ${name} con ruolo ${roleName}, scadenza ${expiresOn}`,
      metadata: {
        oldInviteId: inviteId,
        newInviteId,
        roleId,
        expiresOn,
        emailQueued,
        messageId: mailing.messageId,
      },
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/utenti");
  redirect(
    error
      ? withQuery("/gestione/utenti", { errore: error })
      : withQuery("/gestione/utenti", { ok: "invito", email: emailQueued ? "coda" : "non-inviata" }),
  );
}

export async function acceptOperatorInviteAction(fd: FormData) {
  const token = str(fd, "token");
  const password = str(fd, "password");
  const confirm = str(fd, "confirm");
  const parsed = parseOperatorInviteToken(token);
  if (!parsed) redirect("/invito/non-valido");
  const back = `/invito/${encodeURIComponent(token)}`;
  const limit = await rateLimit(await clientKey("invito"), RATE_LIMITS.invite.limit, RATE_LIMITS.invite.windowMs);
  if (!limit.allowed) redirect(withQuery(back, { errore: rateLimitMessage(limit) }));
  let error = "";
  let inviteClosed = false;
  try {
    if (password.length < 8) throw new Error("La password deve avere almeno 8 caratteri.");
    if (password !== confirm) throw new Error("Le due password non coincidono.");
    const result = await acceptOperatorInvite({ inviteId: parsed.id, token, password });
    await logAudit({
      actorUserId: result.userId,
      actorName: result.name || result.email,
      action: "utente.operatore",
      entityType: "user",
      entityId: result.userId,
      summary: `Attivato account operatore ${result.name || ""} con ruoli ${result.roleIds.join(", ")}`.trim(),
      metadata: { inviteId: result.inviteId, roleId: result.roleId, roleIds: result.roleIds, created: result.created },
    });
  } catch (e) {
    const message = getErrorMessage(e);
    if (message === "INVITO_SCADUTO" || message === "INVITO_USATO" || message === "INVITO_NON_VALIDO") {
      inviteClosed = true;
    } else if (message === "RUOLO_NON_VALIDO") {
      error = "Il ruolo dell'invito non è più disponibile: chiedi alla segreteria un nuovo invito.";
    } else {
      error = friendlyAuthError(e);
    }
  }
  if (inviteClosed) redirect(back);
  if (error) redirect(withQuery(back, { errore: error }));
  redirect("/login?ok=account-attivato");
}

export async function createRoleAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("users.manage");
    const name = str(fd, "name");
    if (!name) throw new Error("Nome ruolo mancante.");
    const slug = (slugify(str(fd, "slug") || name) || `ruolo-${Date.now()}`).slice(0, 36).replace(/-+$/g, "");
    if (!slug) throw new Error("Nome ruolo non valido.");
    if (await getDoc(COLLECTIONS.roles, slug)) throw new Error("Esiste già un ruolo con questo nome.");
    await createDoc(COLLECTIONS.roles, { name, slug, description: str(fd, "description"), isSystem: false, sortOrder: 50 }, slug);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "ruolo.crea",
      entityType: "role",
      entityId: slug,
      summary: `Creato ruolo ${name}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/utenti");
  redirect(error ? withQuery("/gestione/utenti", { errore: error }) : withQuery("/gestione/utenti", { ok: "ruolo" }));
}

export async function removeUserRoleAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("users.manage");
    const rowId = str(fd, "role_row_id");
    const row = await getDoc(COLLECTIONS.userRoles, rowId);
    if (!row) throw new Error("Assegnazione non trovata.");
    if (!canRemoveUserRole(session, row.roleId)) throw new Error("Solo un amministratore può rimuovere il ruolo amministratore.");
    if (row.roleId === "admin") {
      const admins = await listAllDocs(COLLECTIONS.userRoles, [where("roleId", "==", "admin")], null, 100);
      if (admins.length <= 1) throw new Error("Non puoi rimuovere l'ultimo amministratore.");
    }
    await deleteDoc(COLLECTIONS.userRoles, rowId);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "utente.ruolo-rimosso",
      entityType: "user",
      entityId: row.userId,
      summary: `Rimosso ruolo ${row.roleId} a ${row.userEmail || row.userId}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/utenti");
  redirect(error ? withQuery("/gestione/utenti", { errore: error }) : withQuery("/gestione/utenti", { ok: "ruolo-rimosso" }));
}

export async function saveRolePermissionsAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("users.manage");
    const roleId = str(fd, "role_id");
    const role = await getDoc(COLLECTIONS.roles, roleId);
    if (!role) throw new Error("Ruolo non trovato.");
    const allKeys: string[] = [...(ALL_PERMISSION_KEYS as readonly string[])];
    const selected = roleId === "admin" ? allKeys : fd.getAll("permissions").map(String).filter((p) => allKeys.includes(p));
    if (!canSaveRolePermissions(session, roleId, selected)) throw new Error("Non puoi concedere permessi superiori ai tuoi né modificare il ruolo amministratore.");
    const existing = await listAllDocs(COLLECTIONS.rolePermissions, [where("roleId", "==", roleId)], null, 500);
    for (const row of existing) await deleteDoc(COLLECTIONS.rolePermissions, row.id);
    for (const permission of selected) await createDoc(COLLECTIONS.rolePermissions, { roleId, permission });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "ruolo.permessi",
      entityType: "role",
      entityId: roleId,
      summary: `Aggiornati permessi del ruolo ${role.name || roleId} (${selected.length})`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/utenti");
  redirect(error ? withQuery("/gestione/utenti", { errore: error }) : withQuery("/gestione/utenti", { ok: "permessi" }));
}

export async function saveSettingsAction(fd: FormData) {
  const section = str(fd, "section");
  let error = "";
  try {
    const session = await requirePermission("settings.manage");
    const { getSetting, setSetting } = await import("@/lib/data/db");
    if (section === "site") {
      const current = await getSetting<any>("site", {});
      const keys = [
        "club_name", "city", "tagline", "hero_kicker", "hero_title", "hero_text", "about_short",
        "email", "phone", "address", "instagram", "facebook", "strava", "youtube", "iban",
        "iban_holder", "payment_instructions", "membership_note", "weekly_ride", "founded_year", "newsletter_text",
        "public_balance_note",
      ];
      const next: Record<string, any> = { ...current };
      for (const k of keys) next[k] = str(fd, k);
      next.public_balance_enabled = bool(fd, "public_balance_enabled");
      await setSetting("site", next);
      invalidateContent(["site"]);
    } else if (section === "email") {
      const fromEmail = normalizeEmail(fd.get("from_email"));
      if (fromEmail && !emailOk(fromEmail)) throw new Error("Email mittente non valida.");
      await setSetting("email", {
        from_email: fromEmail,
        from_name: str(fd, "from_name") || "Pedale Bellariese",
        reply_to: normalizeEmail(fd.get("reply_to")),
      });
    } else if (section === "telegram") {
      await setSetting("telegram", { channel_id: str(fd, "channel_id"), channel_name: str(fd, "channel_name") });
    } else if (section === "reminders") {
      const { normalizeStaffDigestSettings } = await import("@/lib/staff-digest");
      const { normalizeExpenseDigestSettings } = await import("@/lib/expense-digest");
      const { normalizeAnnualBalanceDigestSettings } = await import("@/lib/annual-balance-digest");
      const staffDigest = normalizeStaffDigestSettings({
        staff_digest_frequency: str(fd, "staff_digest_frequency"),
        staff_digest_day: str(fd, "staff_digest_day"),
      });
      const expenseDigest = normalizeExpenseDigestSettings({
        expense_monthly_digest: bool(fd, "expense_monthly_digest"),
      });
      const annualBalanceDigest = normalizeAnnualBalanceDigestSettings({
        annual_balance_digest: bool(fd, "annual_balance_digest"),
      });
      await setSetting("reminders", {
        certificate_warning_days: Math.max(1, Math.min(365, Number(str(fd, "certificate_warning_days")) || 30)),
        cert_days_before: str(fd, "cert_days_before") || "60, 30, 15, 7, 1",
        membership_days_before: str(fd, "membership_days_before") || "30, 15, 7, 1",
        campaign_days_before: str(fd, "campaign_days_before") || "3, 1",
        birthday_digest: bool(fd, "birthday_digest"),
        birthday_digest_day: Math.max(1, Math.min(7, Number(str(fd, "birthday_digest_day")) || 1)),
        staff_digest_frequency: staffDigest.frequency,
        staff_digest_day: staffDigest.day,
        expense_monthly_digest: expenseDigest.enabled,
        annual_balance_digest: annualBalanceDigest.enabled,
      });
    } else if (section === "backup") {
      if (!session.isAdmin && !session.permissions.includes("system.manage")) throw new Error("Permesso sistema richiesto per il backup.");
      const { normalizeBackupFrequency } = await import("@/lib/backup");
      await setSetting("backup", { frequency: normalizeBackupFrequency(str(fd, "frequency")) });
    } else if (section === "receipts") {
      const { normalizeReceiptNumbering } = await import("@/lib/receipt-numbering");
      await setSetting(
        "receipts",
        normalizeReceiptNumbering({
          prefix: str(fd, "prefix"),
          startNumber: str(fd, "start_number"),
          yearlyReset: bool(fd, "yearly_reset"),
        }),
      );
    } else if (section === "identity") {
      await setSetting("identity", normalizeIdentitySettings({
        phone_verification_mode: str(fd, "phone_verification_mode"),
        sms_cost_note: str(fd, "sms_cost_note"),
      }));
    } else if (section === "stripe") {
      const { normalizeStripeSettings } = await import("@/lib/stripe");
      await setSetting("stripe", normalizeStripeSettings({ enabled: bool(fd, "enabled") }));
    } else {
      throw new Error("Sezione impostazioni non valida.");
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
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

/**
 * Apre una nuova stagione: imposta l'anno attivo in `settings/seasons`, lo
 * aggiunge alla cronologia e, se richiesto, copia i tipi di tesseramento
 * dalla stagione precedente. I tesseramenti già esistenti restano invariati.
 */
export async function openNewSeasonAction(fd: FormData) {
  let error = "";
  let msg = "";
  try {
    const session = await requirePermission("settings.manage");
    const current = await getSeasonSettings();
    const year = Number.parseInt(str(fd, "season_year"), 10);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) {
      throw new Error("Indica un anno valido per la nuova stagione (2000-2100).");
    }
    if (year <= current.activeYear) {
      throw new Error(`La nuova stagione deve essere successiva alla stagione attiva ${current.activeYear}.`);
    }
    const copyTypes = bool(fd, "copy_types");
    let copied = 0;
    if (copyTypes) {
      const types = await listAllDocs(COLLECTIONS.membershipTypes, [], null, 500);
      const plan = planSeasonTypeCopies({ types, fromYear: current.activeYear, toYear: year });
      for (const copy of plan.copies) {
        await createDoc(COLLECTIONS.membershipTypes, copy);
        copied += 1;
      }
    }
    const now = new Date().toISOString();
    const existingEntry = current.seasons.find((entry) => entry.year === year);
    const seasons = [
      ...current.seasons.filter((entry) => entry.year !== year).map((entry) => ({ ...entry })),
      {
        year,
        openedAt: existingEntry?.openedAt || now,
        openedBy: existingEntry?.openedBy || session.uid,
        openedByName: existingEntry?.openedByName || session.displayName || session.email || "",
        ...(existingEntry?.closedAt
          ? {
              closedAt: existingEntry.closedAt,
              closedBy: existingEntry.closedBy || "",
              closedByName: existingEntry.closedByName || "",
              closureSummary: existingEntry.closureSummary || null,
            }
          : {}),
      },
    ];
    await setSetting("seasons", normalizeSeasonSettings({ activeYear: year, seasons }, year));
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "stagione.apri",
      entityType: "settings",
      entityId: "seasons",
      summary: `Aperta la stagione ${year} (da ${current.activeYear})${copied ? ` · ${copied} tipi di tesseramento copiati` : ""}`,
      metadata: { previousYear: current.activeYear, year, copiedTypes: copied },
    });
    if (copyTypes && copied === 0) {
      msg = `Stagione ${year} aperta. Nessun nuovo tipo di tesseramento da copiare.`;
    } else if (copied > 0) {
      msg = `Stagione ${year} aperta. Copiati ${copied} tipi di tesseramento dalla stagione ${current.activeYear}.`;
    } else {
      msg = `Stagione ${year} aperta. I tesseramenti esistenti restano invariati.`;
    }
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/stagioni");
  revalidatePath("/gestione/tesseramenti");
  revalidatePath("/gestione/soci");
  revalidatePath("/gestione");
  revalidatePath("/gestione/iscrizioni");
  revalidatePath("/gestione/vestiario");
  redirect(error ? withQuery("/gestione/stagioni", { errore: error }) : withQuery("/gestione/stagioni", { ok: "stagione", msg }));
}

/**
 * Chiude la stagione attiva: richiede la conferma digitata «CHIUDI», salva in
 * `settings/seasons` data, autore e riepilogo immutabile della stagione e
 * registra l'audit `stagione.chiusura`.
 */
export async function closeSeasonAction(fd: FormData) {
  let error = "";
  let msg = "";
  let closedYear = 0;
  try {
    const session = await requirePermission("settings.manage");
    const confirmation = validateSeasonCloseConfirmation(str(fd, "confirm"));
    if (confirmation.ok === false) throw new Error(confirmation.error);
    const current = await getSeasonSettings();
    const year = current.activeYear;
    const sources = await loadSeasonClosureSources();
    const today = todayInRome();
    const summary = seasonClosureSummary({ ...sources, year, today });
    const closedAt = new Date().toISOString();
    const closedBy = session.uid;
    const closedByName = session.displayName || session.email || "";
    const result = applySeasonClosure({ settings: current, year, summary, closedAt, closedBy, closedByName });
    if (result.ok === false) throw new Error(result.error);
    await setSetting("seasons", result.settings);
    closedYear = year;
    await logAudit({
      actorUserId: session.uid,
      actorName: closedByName,
      action: "stagione.chiusura",
      entityType: "settings",
      entityId: "seasons",
      summary: `Chiusa la stagione ${year}: ${summary.membersActive} soci attivi, ${summary.membershipsPaid} tesseramenti pagati, ${summary.membershipsUnpaid} da pagare, ${euro(summary.collectedCents)} incassati, ${summary.events} eventi, ${summary.orders} ordini`,
      metadata: { year, ...summary, closedAt },
    });
    msg = `Stagione ${year} chiusa e archiviata con il riepilogo di fine stagione.`;
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/stagioni");
  if (closedYear) revalidatePath(`/gestione/stagioni/${closedYear}`);
  redirect(
    error
      ? withQuery("/gestione/stagioni", { errore: error })
      : withQuery("/gestione/stagioni", { ok: "stagione-chiusa", msg }),
  );
}

export async function setupTelegramAction() {
  let ok = false;
  let message = "";
  try {
    await requirePermission("system.manage");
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
  let ok = false;
  let message = "";
  try {
    const session = await requirePermission("system.manage");
    const { ensureDataReady } = await import("@/lib/data/bootstrap");
    await ensureDataReady();
    const { runCronCycle } = await import("@/lib/cron-cycle");
    const { staffDigestOutcomeLabel } = await import("@/lib/staff-digest-server");
    const { expenseDigestOutcomeLabel } = await import("@/lib/expense-digest-server");
    const { annualBalanceDigestOutcomeLabel } = await import("@/lib/annual-balance-digest-server");
    const cycle = await runCronCycle();
    const { released, reminders, eventReminders, staffDigest, expenseDigest, annualBalanceDigest, processed, importCleanup, rateLimitPurge, backup } = cycle;
    const backupMessage = backup.ran
      ? backup.ok
        ? backup.message
        : `non riuscito (${backup.message})`
      : "non dovuto";
    message = `${cycle.ok ? "" : `Ciclo con errori (${cycle.errors.join("; ")}). `}Rilasciati ${released} messaggi programmati; promemoria eseguiti (${reminders.certificates} certificati, ${reminders.memberships} tessere, ${reminders.campaigns} campagne, ${reminders.birthdays} compleanni, ${eventReminders.events} eventi); digest staff: ${staffDigestOutcomeLabel(staffDigest)}; riepilogo spese: ${expenseDigestOutcomeLabel(expenseDigest)}; bilancio annuale: ${annualBalanceDigestOutcomeLabel(annualBalanceDigest)}; coda: ${processed.sent} inviati, ${processed.retry} in attesa, ${processed.failed} falliti; file import temporanei rimossi: ${importCleanup.files}; contatori scaduti rimossi: ${rateLimitPurge}; backup pianificato: ${backupMessage}.`;
    ok = cycle.ok;
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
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
  let ok = false;
  let message = "";
  try {
    await requirePermission("system.manage");
    const { getCronFunctionStatus } = await import("@/lib/data/cron");
    const { getSystemConfig } = await import("@/lib/notifications");
    const status = await getCronFunctionStatus().catch(() => "");
    const system = await getSystemConfig();
    system.cron_function_status = status;
    system.tick_function_status = status;
    system.cron_function_checked_at = new Date().toISOString();
    // Chiavi nella grafia vecchia: eliminate per non lasciare stati doppi.
    delete system.cronFunctionStatus;
    delete system.tickFunctionStatus;
    delete system.tickFunctionCheckedAt;
    const { setSetting } = await import("@/lib/data/db");
    await setSetting("system", system);
    ok = true;
    message = `Stato Function: ${status || "sconosciuto"}.`;
  } catch (e) {
    message = getErrorMessage(e);
  }
  revalidatePath("/gestione/impostazioni");
  revalidatePath("/gestione/messa-in-esercizio");
  redirect(ok ? withQuery("/gestione/impostazioni", { ok: "function", msg: message }) : withQuery("/gestione/impostazioni", { errore: message }));
}

export async function deployFunctionAction() {
  let ok = false;
  let message = "";
  try {
    await requirePermission("system.manage");
    const { deployCronFunction } = await import("@/lib/data/cron");
    // Senza APP_URL si usa l'host da cui si preme il pulsante: il job punta al sito reale.
    const res = await deployCronFunction({ force: true, baseUrl: await getBaseUrl() });
    ok = res.ok;
    message = res.message;
  } catch (e) {
    message = getErrorMessage(e);
  }
  try {
    // L'esito resta in settings/system: la scheda Scheduler mostra il motivo
    // dell'eventuale errore (per esempio API GitHub Actions cron non abilitata).
    const { getSetting, setSetting } = await import("@/lib/data/db");
    const system = await getSetting<any>("system", {});
    await setSetting("system", { ...system, cron_deploy_error: ok ? "" : String(message).slice(0, 240) });
  } catch (e) {
    console.warn("[cron] salvataggio esito deploy:", getErrorMessage(e));
  }
  revalidatePath("/gestione/impostazioni");
  redirect(ok ? withQuery("/gestione/impostazioni", { ok: "function", msg: message }) : withQuery("/gestione/impostazioni", { errore: message }));
}

export async function deployRulesAction() {
  let ok = false;
  let message = "";
  try {
    const session = await requirePermission("system.manage");
    const { deploySecurityRules } = await import("@/lib/data/rules");
    const report = await deploySecurityRules();
    ok = report.ok;
    message = [report.message, ...report.steps].filter(Boolean).join(" ");
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "sistema.regole-distribuite",
      entityType: "settings",
      entityId: "system",
      summary: truncate(message, 250),
      metadata: { ok: report.ok, steps: report.steps },
    });
  } catch (e) {
    message = getErrorMessage(e);
  }
  revalidatePath("/gestione/impostazioni");
  revalidatePath("/gestione/messa-in-esercizio");
  redirect(ok ? withQuery("/gestione/impostazioni", { ok: "regole", msg: message }) : withQuery("/gestione/impostazioni", { errore: message }));
}

export async function syncServicesAction(fd: FormData) {
  let ok = false;
  let message = "";
  try {
    const session = await requirePermission("system.manage");
    if (str(fd, "confirm").toUpperCase() !== "RIGENERA") throw new Error("Scrivi RIGENERA per confermare l'allineamento.");
    const result = await syncAllServices({ force: true });
    ok = result.summary.done;
    message = result.actions.join(" ") || "Nessuna azione necessaria.";
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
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

export async function rotateCronSecretAction(fd: FormData) {
  let ok = false;
  let message = "";
  try {
    const session = await requirePermission("system.manage");
    if (str(fd, "confirm").toUpperCase() !== "RIGENERA") throw new Error("Scrivi RIGENERA per confermare la rigenerazione.");
    const system: Record<string, any> = { ...(await getSystemConfig()) };
    if (system.cron_secret) system.unsubscribe_legacy_secret = `${system.cron_secret}::unsub`;
    if (system.cronSecret) system.unsubscribe_legacy_secret = `${system.cronSecret}::unsub`;
    system.cron_secret = generateSystemSecret("cron");
    system.secrets_rotated_at = { ...(system.secrets_rotated_at || system.secretsRotatedAt || {}), cron: new Date().toISOString() };
    delete system.cronSecret;
    delete system.secretsRotatedAt;
    delete system.unsubscribeLegacySecret;
    const { setSetting } = await import("@/lib/data/db");
    await setSetting("system", system);
    const { deployCronFunction } = await import("@/lib/data/cron");
    const deploy = await deployCronFunction({ force: true });
    ok = deploy.ok;
    message = deploy.ok ? `${deploy.message} Aggiorna CRON_SECRET nelle GitHub Actions secrets: il gestionale non mostra il nuovo valore.` : `Segreto cron rigenerato, ma il job non è stato aggiornato: ${deploy.message}`;
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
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

export async function rotateTelegramWebhookSecretAction(fd: FormData) {
  let ok = false;
  let message = "";
  try {
    const session = await requirePermission("system.manage");
    if (str(fd, "confirm").toUpperCase() !== "RIGENERA") throw new Error("Scrivi RIGENERA per confermare la rigenerazione.");
    const system: Record<string, any> = { ...(await getSystemConfig()) };
    system.telegram_webhook_secret = generateSystemSecret("tgwh");
    system.secrets_rotated_at = { ...(system.secrets_rotated_at || system.secretsRotatedAt || {}), telegram_webhook: new Date().toISOString() };
    delete system.telegramWebhookSecret;
    delete system.secretsRotatedAt;
    const { setSetting } = await import("@/lib/data/db");
    await setSetting("system", system);
    if (isTelegramConfigured()) {
      const res = await setupTelegramWebhook(await getBaseUrl());
      ok = res.ok;
      message = res.ok ? `${res.message} Il vecchio segreto non è più valido.` : `Segreto rigenerato, ma il webhook non è stato aggiornato: ${res.message}`;
    } else {
      ok = true;
      message = "Segreto rigenerato. TELEGRAM_BOT_TOKEN non è impostato: il webhook andrà configurato a mano quando colleghi il bot.";
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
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

export async function rotateBrevoWebhookSecretAction(fd: FormData) {
  let ok = false;
  let message = "";
  try {
    const session = await requirePermission("system.manage");
    if (str(fd, "confirm").toUpperCase() !== "RIGENERA") throw new Error("Scrivi RIGENERA per confermare la rigenerazione.");
    const system: Record<string, any> = { ...(await getSystemConfig()) };
    system.brevo_webhook_secret = generateSystemSecret("brevo");
    // La rotta webhook accetta anche il segreto SendGrid: va ruotato insieme,
    // altrimenti il vecchio valore resterebbe valido.
    system.sendgrid_webhook_secret = system.brevo_webhook_secret;
    system.secrets_rotated_at = { ...(system.secrets_rotated_at || system.secretsRotatedAt || {}), brevo_webhook: new Date().toISOString() };
    delete system.sendgridWebhookSecret;
    delete system.secretsRotatedAt;
    const { setSetting } = await import("@/lib/data/db");
    await setSetting("system", system);
    const base = await getBaseUrl();
    const sync = await syncBrevoWebhook({ appUrl: base, secret: String(system.brevo_webhook_secret) }).catch((error) => ({
      ok: false,
      action: "failed" as const,
      message: getErrorMessage(error),
    }));
    if (sync.ok) {
      ok = true;
      message = `${sync.message} Nessun intervento richiesto.`;
    } else {
      message = `${sync.message} Webhook Brevo da riallineare con «Allinea tutti i servizi»; token non mostrato.`;
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "sistema.segreto-ruotato",
      entityType: "settings",
      entityId: "system",
      summary: `Rigenerato il segreto del webhook email (Brevo: ${sync.action})`,
      metadata: { secret: "brevo_webhook", sync: sync.action },
    });
  } catch (e) {
    message = getErrorMessage(e);
  }
  revalidatePath("/gestione/impostazioni");
  redirect(ok ? withQuery("/gestione/impostazioni", { ok: "segreto", msg: message }) : withQuery("/gestione/impostazioni", { errore: message }));
}


export async function storageRuntimeTestAction() {
  let ok = false;
  let message = "";
  try {
    const session = await requirePermission("system.manage");
    const { runStorageRuntimeTest } = await import("@/lib/storage-selftest");
    const linked = await listDocs(COLLECTIONS.members, [where("userId", "==", session.uid)], null, 1);
    const report = await runStorageRuntimeTest({ memberId: linked[0]?.id || "", actorUserId: session.uid });
    ok = report.ok;
    const failed = report.steps.filter((step) => !step.ok);
    message = ok
      ? `Prova archivio riuscita: ${report.steps.length} passi verificati (i file di prova sono stati rimossi).`
      : `Prova archivio incompleta: ${failed.map((step) => `${step.title}: ${step.detail}`).join(" · ")}`;
    const system = await getSystemConfig();
    const { setSetting } = await import("@/lib/data/db");
    await setSetting("system", {
      ...system,
      storage_test_at: report.at,
      storage_test_ok: report.ok,
      storage_test_steps: report.steps,
    });
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "sistema.prova-archivio",
      entityType: "settings",
      entityId: "system",
      summary: truncate(message, 250),
      metadata: { ok: report.ok, steps: report.steps.map((step) => ({ id: step.id, ok: step.ok })) },
    });
  } catch (e) {
    message = getErrorMessage(e);
  }
  revalidatePath("/gestione/messa-in-esercizio");
  redirect(ok ? withQuery("/gestione/messa-in-esercizio", { ok: "prova", msg: message }) : withQuery("/gestione/messa-in-esercizio", { errore: message }));
}

/* --------------------------- Moduli iscrizione pubblica -------------------------- */

/** Alloca il prossimo numero di richiesta in transazione su settings/enrollment_counter. */
async function allocateEnrollmentRequestNumber(year: string): Promise<string> {
  const counterRef = docRef("settings", "enrollment_counter");
  let sequence = 1;
  await runTransaction(async (tx) => {
    const snap = await tx.get(counterRef);
    const current = snap.exists ? snap.data()?.value || {} : {};
    sequence = Math.max(0, Number(current.lastSeq || 0)) + 1;
    tx.set(counterRef, { value: { lastSeq: sequence, updatedAt: new Date().toISOString() } });
  });
  return enrollmentRequestNumber(year, sequence);
}

export async function saveEnrollmentFormAction(fd: FormData) {
  const id = str(fd, "form_id");
  const back = id ? `/gestione/iscrizioni/${id}` : "/gestione/iscrizioni/nuova";
  let error = "";
  let savedId = id;
  try {
    const session = await requirePermission("members.write");
    const existing = id ? await getDoc(COLLECTIONS.enrollmentForms, id) : null;
    const eventId = str(fd, "event_id");
    let eventTitle = "";
    if (eventId) {
      const event = await getDoc(COLLECTIONS.events, eventId);
      if (!event) throw new Error("Evento selezionato non trovato.");
      eventTitle = String(event.title || "");
    }
    const built = buildEnrollmentForm({
      title: fd.get("title"),
      slug: fd.get("slug") || existing?.slug || "",
      description: fd.get("description"),
      seasonYear: fd.get("season_year"),
      eventId,
      eventTitle,
      consents: fd.get("consents_json"),
      customFields: fd.get("custom_fields_json"),
      active: bool(fd, "active"),
      defaultSeasonYear: Number(existing?.seasonYear || 0) || (await getSeasonSettings()).activeYear,
    });
    if (built.ok === false) throw new Error(built.error);
    const forms = await listAllDocs(COLLECTIONS.enrollmentForms, [], null, 1000);
    const otherSlugs = forms
      .filter((row) => row.id !== id)
      .map((row) => String(row.slug || ""))
      .filter(Boolean);
    const slug = uniqueEnrollmentSlug(built.data.slug, otherSlugs);
    const now = new Date().toISOString();
    const record = {
      ...built.data,
      slug,
      createdBy: existing?.createdBy || session.uid,
      createdByName: existing?.createdByName || session.displayName || session.email || "",
      updatedBy: session.uid,
      updatedAt: now,
    };
    if (id) {
      await updateDoc(COLLECTIONS.enrollmentForms, id, record);
    } else {
      savedId = await createDoc(COLLECTIONS.enrollmentForms, { ...record, createdAt: now });
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "iscrizione.modulo-salva",
      entityType: "enrollment_form",
      entityId: savedId,
      summary: `${existing ? "Modificato" : "Creato"} modulo di iscrizione ${built.data.title} (/iscrizione/${slug})`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/iscrizioni");
  if (savedId) revalidatePath(`/gestione/iscrizioni/${savedId}`);
  redirect(error ? withQuery(back, { errore: error }) : withQuery(`/gestione/iscrizioni/${savedId}`, { ok: "salvato" }));
}

export async function deleteEnrollmentFormAction(fd: FormData) {
  const id = str(fd, "form_id");
  const back = `/gestione/iscrizioni/${id}`;
  let error = "";
  try {
    const session = await requirePermission("members.write");
    if (!id) throw new Error("Modulo mancante.");
    const form = await getDoc(COLLECTIONS.enrollmentForms, id);
    if (!form) throw new Error("Modulo non trovato.");
    await deleteDoc(COLLECTIONS.enrollmentForms, id);
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "iscrizione.modulo-elimina",
      entityType: "enrollment_form",
      entityId: id,
      summary: `Eliminato modulo di iscrizione ${form.title || id} (/iscrizione/${form.slug || ""})`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/iscrizioni");
  if (id) revalidatePath(`/gestione/iscrizioni/${id}`);
  redirect(error ? withQuery(back, { errore: error }) : withQuery("/gestione/iscrizioni", { ok: "eliminato" }));
}

/**
 * Invio pubblico del modulo di iscrizione: valida i dati e i consensi, salva la
 * firma in `documents/`, crea il socio in stato `in_attesa`, registra richiesta e
 * consensi con data, ora e IP e accoda l'email di conferma.
 */
export async function submitEnrollmentAction(fd: FormData) {
  const slug = normalizeEnrollmentSlug(fd.get("form_slug"));
  const back = `/iscrizione/${slug}`;
  if (str(fd, "website")) redirect(back);
  const limit = await rateLimit(await clientKey("iscrizione"), RATE_LIMITS.enrollment.limit, RATE_LIMITS.enrollment.windowMs);
  if (!limit.allowed) redirect(withQuery(back, { errore: rateLimitMessage(limit) }));
  let error = "";
  let requestNumber = "";
  let storedFileId = "";
  let createdMemberId = "";
  let createdSubmissionId = "";
  const createdConsentIds: string[] = [];
  try {
    const form = (await listDocs(COLLECTIONS.enrollmentForms, [where("slug", "==", slug)], null, 1))[0];
    if (!form) throw new Error("Modulo di iscrizione non trovato.");
    if (form.active === false) throw new Error("Le iscrizioni per questo modulo sono chiuse.");
    const consents = parseEnrollmentConsents(form.consents);
    const customFields = parseCustomFields(form.customFields);
    const collectedConsents: Record<string, string> = {};
    for (const consent of consents) {
      const value = fd.get(`consent_${consent.id}`);
      if (value != null) collectedConsents[consent.id] = String(value);
    }
    const rawAnswers: Record<string, unknown> = {};
    for (const field of customFields) rawAnswers[field.id] = fd.get(`cf_${field.id}`);
    const referenceDate = todayInRome();
    const check = validateEnrollmentSubmission({
      consents,
      customFields,
      referenceDate,
      data: {
        firstName: fd.get("first_name"),
        lastName: fd.get("last_name"),
        email: fd.get("email"),
        phone: fd.get("phone"),
        fiscalCode: fd.get("fiscal_code"),
        birthDate: fd.get("birth_date"),
        gender: fd.get("gender"),
        address: fd.get("address"),
        city: fd.get("city"),
        province: fd.get("province"),
        postalCode: fd.get("postal_code"),
        country: fd.get("country"),
        guardians: fd.get("guardians_json"),
        guardianName: fd.get("guardian_name"),
        guardianFiscalCode: fd.get("guardian_fiscal_code"),
        guardianPhone: fd.get("guardian_phone"),
        guardianEmail: fd.get("guardian_email"),
        emergencyName: fd.get("emergency_name"),
        emergencyPhone: fd.get("emergency_phone"),
        consents: collectedConsents,
        answers: rawAnswers,
        signature: fd.get("signature_png"),
      },
    });
    if (check.ok === false) throw new Error(check.error);
    const value = check.value;
    const dupFiscal = await listDocs(COLLECTIONS.members, [where("fiscalCode", "==", value.fiscalCode)], null, 1);
    if (dupFiscal[0]) throw new Error("Esiste già un socio o una richiesta con questo codice fiscale: scrivi alla segreteria.");
    const dupEmail = await listDocs(COLLECTIONS.members, [where("email", "==", value.email)], null, 1);
    if (dupEmail[0]) throw new Error("Esiste già un socio o una richiesta con questa email: scrivi alla segreteria.");
    const ip = await clientIp();
    const acceptedAt = new Date().toISOString();
    requestNumber = await allocateEnrollmentRequestNumber(referenceDate.slice(0, 4));
    const uploaded = await uploadPrivateFile(Buffer.from(value.signature.bytes), `firma-iscrizione-${requestNumber}.png`, "image/png");
    storedFileId = uploaded.fileId;
    const memberName = `${value.firstName} ${value.lastName}`;
    createdMemberId = await createDoc(COLLECTIONS.members, {
      status: "in_attesa",
      firstName: value.firstName,
      lastName: value.lastName,
      email: value.email,
      phone: value.phone,
      fiscalCode: value.fiscalCode,
      birthDate: value.birthDate,
      gender: value.gender,
      address: value.address,
      city: value.city,
      province: value.province,
      postalCode: value.postalCode,
      country: value.country,
      guardians: value.guardians,
      guardianName: value.guardianName,
      guardianFiscalCode: value.guardianFiscalCode,
      guardianPhone: value.guardianPhone,
      guardianEmail: value.guardianEmail,
      emergencyName: value.emergencyName,
      emergencyPhone: value.emergencyPhone,
      joinedOn: referenceDate,
      prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
      notes: `Richiesta di iscrizione dal modulo pubblico «${form.title || slug}» (${requestNumber})`,
      source: "modulo-iscrizione",
      enrollmentFormId: form.id,
      enrollmentFormSlug: form.slug || slug,
      enrollmentFormTitle: form.title || "",
      enrollmentSeasonYear: Number(form.seasonYear || 0),
      enrollmentEventId: form.eventId || "",
      enrollmentEventTitle: form.eventTitle || "",
      enrollmentRequestNumber: requestNumber,
    });
    createdSubmissionId = await createDoc(COLLECTIONS.enrollmentSubmissions, {
      requestNumber,
      formId: form.id,
      formSlug: form.slug || slug,
      formTitle: form.title || "",
      seasonYear: Number(form.seasonYear || 0),
      eventId: form.eventId || "",
      eventTitle: form.eventTitle || "",
      memberId: createdMemberId,
      memberName,
      email: value.email,
      isMinor: value.isMinor,
      answers: JSON.stringify(value.answers),
      signatureFileId: uploaded.fileId,
      signatureName: uploaded.name,
      consents: value.consents,
      ip,
      status: "in_attesa",
      createdAt: acceptedAt,
    });
    const consentRows = buildConsentLogRows({
      responses: value.consents,
      memberId: createdMemberId,
      submissionId: createdSubmissionId,
      formId: form.id,
      formSlug: form.slug || slug,
      ip,
      acceptedAt,
    });
    for (const row of consentRows) {
      const rowId = await createDoc(COLLECTIONS.consentLogs, row);
      createdConsentIds.push(rowId);
    }
    invalidateContent(["members"]);
    try {
      const site = await getSetting<any>("site", {});
      const club = String(site?.club_name || "Pedale Bellariese");
      const seasonText = Number(form.seasonYear || 0) ? ` per la stagione ${form.seasonYear}` : "";
      const bodyMd = `Ciao ${value.firstName},

abbiamo ricevuto la tua richiesta di iscrizione a ${club}${seasonText}.

**Numero richiesta: ${requestNumber}**

Conserva questo numero per qualsiasi comunicazione con la segreteria. La segreteria verificherà i dati e attiverà la tua iscrizione: riceverai un'altra email quando sarà attiva.`;
      await queueBulkMessage({
        title: `Richiesta di iscrizione ricevuta – ${requestNumber}`,
        subject: `Iscrizione ${club}: richiesta ${requestNumber} ricevuta`,
        bodyMd,
        category: "servizio",
        channels: ["email"],
        recipients: memberRecipients(
          {
            id: createdMemberId,
            firstName: value.firstName,
            lastName: value.lastName,
            email: value.email,
            birthDate: value.birthDate,
            guardians: value.guardians,
            prefs: JSON.stringify(DEFAULT_MEMBER_PREFS),
          },
          referenceDate,
        ).filter((recipient) => recipient.email),
        audience: { kind: "enrollment", formId: form.id, submissionId: createdSubmissionId, memberId: createdMemberId },
        createdBy: "modulo-iscrizione",
        processNow: true,
      });
    } catch (mailError) {
      console.warn("[iscrizione] email di conferma:", getErrorMessage(mailError));
    }
    await logAudit({
      actorName: memberName,
      action: "iscrizione.richiesta",
      entityType: "enrollment_submission",
      entityId: createdSubmissionId,
      summary: `Richiesta ${requestNumber} dal modulo ${form.title || slug}`,
      metadata: { formId: form.id, memberId: createdMemberId, ip },
    });
  } catch (e) {
    if (storedFileId) await deleteStoredFile(storedFileId).catch(() => undefined);
    for (const rowId of createdConsentIds) await deleteDoc(COLLECTIONS.consentLogs, rowId).catch(() => undefined);
    if (createdSubmissionId) await deleteDoc(COLLECTIONS.enrollmentSubmissions, createdSubmissionId).catch(() => undefined);
    if (createdMemberId) await deleteDoc(COLLECTIONS.members, createdMemberId).catch(() => undefined);
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/soci");
  revalidatePath("/gestione/iscrizioni");
  revalidatePath(back);
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { inviata: requestNumber }));
}

/** Salva un verbale di assemblea o consiglio direttivo: creazione se manca l'id, modifica se esiste. */
export async function saveMeetingMinutesAction(fd: FormData) {
  const id = str(fd, "minute_id");
  let back = id ? `/gestione/verbali/${id}/modifica` : "/gestione/verbali/nuova";
  let error = "";
  let savedId = id;
  try {
    const session = await requirePermission("members.write");
    const existing = id ? await getDoc(COLLECTIONS.meetingMinutes, id) : null;
    if (id && !existing) {
      back = "/gestione/verbali";
      throw new Error("Verbale non trovato.");
    }
    const built = buildMeetingMinutes({
      type: fd.get("type"),
      title: fd.get("title"),
      date: fd.get("date"),
      place: fd.get("place"),
      participants: fd.get("participants"),
      agenda: fd.get("agenda"),
      body: fd.get("body"),
    });
    if (built.ok === false) throw new Error(built.error);
    const record = {
      ...built.data,
      updatedBy: session.uid,
      updatedByName: session.displayName || session.email || "",
      createdBy: existing?.createdBy || session.uid,
      createdByName: existing?.createdByName || session.displayName || session.email || "",
    };
    if (id) {
      await updateDoc(COLLECTIONS.meetingMinutes, id, record);
    } else {
      savedId = await createDoc(COLLECTIONS.meetingMinutes, record);
    }
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "verbale.salva",
      entityType: "meeting_minute",
      entityId: savedId,
      summary: `${existing ? "Modificato" : "Creato"} ${meetingMinutesTypeLabel(built.data.type)} del ${built.data.date}: ${built.data.title}`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/gestione/verbali");
  if (savedId) revalidatePath(`/gestione/verbali/${savedId}`);
  redirect(error ? withQuery(back, { errore: error }) : withQuery(`/gestione/verbali/${savedId}`, { ok: "salvato" }));
}

/** Salva il Markdown della guida del gestionale: la pagina /guida e /llms.txt leggono lo stesso file. */
export async function saveGuideAction(fd: FormData) {
  let error = "";
  let sections = 0;
  try {
    const session = await requirePermission("content.manage");
    const saved = await saveGuideMarkdown(fd.get("markdown"));
    if (saved.ok === false) throw new Error(saved.error);
    sections = saved.document.sections.length;
    await logAudit({
      actorUserId: session.uid,
      actorName: session.displayName || session.email || "",
      action: "guida.salva",
      entityType: "guide",
      entityId: "guida",
      summary: `Aggiornata la guida del gestionale (${sections} sezioni)`,
    });
  } catch (e) {
    error = getErrorMessage(e);
  }
  revalidatePath("/guida");
  revalidatePath("/llms.txt");
  revalidatePath("/gestione/guida");
  redirect(error ? withQuery("/gestione/guida", { errore: error }) : withQuery("/gestione/guida", { ok: "salvato" }));
}


/* ---------------- Wizard attivazione socio da invito email ---------------- */

export async function sendMemberInviteAction(fd: FormData) {
  let error = "";
  let preparedMemberId = "";
  let emailSent = false;
  try {
    const session = await requirePermission("members.write");
    const memberId = str(fd, "member_id");
    if (!memberId) throw new Error("Seleziona un socio da invitare.");
    const member = await getDoc(COLLECTIONS.members, memberId);
    if (!member) throw new Error("Socio non trovato.");
    if (member.contactOnly || member.inviteDisabled) throw new Error("Questa scheda è solo contatto: invito disabilitato.");
    if (member.userId || member.wizardCompletedAt) throw new Error("Scheda già collegata/attivata: invito non necessario.");
    const allMembers = await listAllDocs(COLLECTIONS.members, [], null, 5000);
    if (duplicateIdentityConflicts(allMembers as any[], member).length) throw new Error("Possibile doppione email/CF: risolvi le schede prima di invitare.");
    const email = normalizeEmail(member.email || "");
    if (!emailOk(email)) throw new Error("Il socio non ha un'email valida in scheda.");
    const grant=parseInviteGrant(fd,"atleta");
    if(grant.roleIds.some(r=>r!=="atleta")||grant.permissionOverrides.grant.length||grant.permissionOverrides.deny.length){
      if(!hasPermission(session,"users.manage"))throw new Error("Per invitare con ruoli/permessi staff serve il permesso Utenti e ruoli.");
    }
    const validated=await validateInviteGrant(session,grant);
    const days=Math.min(30,Math.max(1,Number(str(fd,"expires_days"))||14));
    const nonce=`${Date.now()}-${Math.random().toString(36).slice(2,12)}`;
    await updateDoc(COLLECTIONS.members,memberId,{inviteStatus:"in_attesa",inviteEmail:email,inviteNonce:nonce,inviteRoleIds:grant.roleIds,invitePermissionOverrides:grant.permissionOverrides,inviteEffectivePermissions:validated.effectivePermissions,inviteExpiresDays:days,inviteSentAt:new Date().toISOString(),inviteCreatedBy:session.uid});
    preparedMemberId = memberId;
    const token = await createAccountToken(memberId, days, "attivazione-socio");
    const base = await getBaseUrl();
    const link = `${base}/attivazione/${encodeURIComponent(memberId)}?token=${encodeURIComponent(token)}`;
    const name = `${member.firstName || ""} ${member.lastName || ""}`.trim();
    const bodyMd = `Ciao${name ? ` ${name}` : ""},

il Pedale Bellariese ti invita ad attivare la tua area socio con ruoli **${validated.roleNames.join(", ")}**. Il wizard guidato ti mostrerà dati, consensi, certificato, tesseramento, vestiario e notifiche:

[Attiva la tua area socio](${link})

Il link è personale, monouso e valido ${days} giorni. Se non sei tu, ignora questa email.`;
    await sendEmailNow({to:email,name:name||email,subject:"Attiva la tua area socio · Pedale Bellariese",html:emailLayout({title:"Attiva la tua area socio",bodyMd}),text:markdownToText(bodyMd)});
    emailSent = true;
    await logAudit({actorUserId:session.uid,actorName:session.displayName||session.email||"",action:"socio.invito-attivazione",entityType:"member",entityId:memberId,summary:`Invito attivazione inviato a ${name||email} con ruoli ${validated.roleNames.join(", ")}`,metadata:{roleIds:grant.roleIds,permissionOverrides:grant.permissionOverrides,expiresDays:days}});
  } catch(e){
    error=friendlyMemberInviteError(e);
    console.warn("[invito-socio] invio non completato:", error);
    if(preparedMemberId && !emailSent){
      // Nessun falso pendente: se preparazione/email falliscono, il link preparato viene annullato.
      await updateDoc(COLLECTIONS.members,preparedMemberId,{inviteStatus:"annullato",inviteNonce:`revoked-${Date.now()}`,inviteSentAt:FieldValue.delete(),inviteRevokedAt:new Date().toISOString()}).catch(()=>undefined);
    }
  }
  revalidatePath("/gestione/soci"); revalidatePath("/gestione/utenti");
  redirect(error?withQuery("/gestione/soci",{errore:error}):withQuery("/gestione/soci",{ok:"invito-socio"}));
}
export async function revokeMemberInviteAction(fd:FormData){
 let error="";try{const session=await requirePermission("members.write");const memberId=str(fd,"member_id");const member=await getDoc(COLLECTIONS.members,memberId);if(!member)throw new Error("Socio non trovato.");await updateDoc(COLLECTIONS.members,memberId,{inviteStatus:"annullato",inviteNonce:`revoked-${Date.now()}`,inviteRevokedAt:new Date().toISOString(),inviteRevokedBy:session.uid});await logAudit({actorUserId:session.uid,actorName:session.displayName||session.email||"",action:"socio.invito-revocato",entityType:"member",entityId:memberId,summary:"Revocato invito attivazione socio"});}catch(e){error=getErrorMessage(e);}revalidatePath("/gestione/soci");redirect(error?withQuery("/gestione/soci",{errore:error}):withQuery("/gestione/soci",{ok:"invito-socio-revocato"}));
}
export async function saveOnboardingProgressAction(fd:FormData){
 const session=await getSessionUser();if(!session)redirect("/login");
 const flowId=str(fd,"flow_id"),stepId=str(fd,"step_id"),done=bool(fd,"done"),back=safeBack(str(fd,"back"),"/gestione/onboarding");
 const user:any=await getDoc(COLLECTIONS.users,session.uid).catch(()=>null);const progress=cleanOnboardingProgress(user?.onboardingProgress);
 if(progress[flowId]){progress[flowId]=done?[...new Set([...progress[flowId],stepId])]:progress[flowId].filter(x=>x!==stepId);}
 await upsertDoc(COLLECTIONS.users,session.uid,{onboardingProgress:progress,onboardingPending:visibleOnboardingFlows(session.permissions?.includes("admin.access")?"staff":"member",session.permissions||[],session.isAdmin).some(f=>onboardingProgress(f,progress[f.id]||[]).percent<100),updatedAt:FieldValue.serverTimestamp()});
 revalidatePath(back);redirect(back);
}


async function identitySettings() {
  return normalizeIdentitySettings(await getSetting<any>("identity", {}).catch(() => ({})));
}
async function sendPhoneVerificationCode(member:any, phone:string, code:string, preferredEmail="") {
  const text = `Codice Pedale Bellariese per confermare il cellulare ${maskPhone(phone)}: ${code}. Scade tra 10 minuti. Se non sei tu, ignora.`;
  if (smsProviderConfigured()) {
    const res = await fetch(String(process.env.SMS_WEBHOOK_URL), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.SMS_WEBHOOK_TOKEN}` },
      body: JSON.stringify({ to: phone, text }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error("Provider SMS ha rifiutato l'invio del codice.");
    return "sms" as PhoneVerificationChannel;
  }
  const telegramRows = member?.userId ? [await getDoc(COLLECTIONS.telegramLinks, member.userId).catch(() => null)] : [];
  const telegram:any = telegramRows.find((x:any) => x?.active && x?.chatId);
  if (telegram) {
    await sendTelegramMessage(String(telegram.chatId), text);
    return "telegram" as PhoneVerificationChannel;
  }
  const email = normalizeEmail(preferredEmail || member?.inviteEmail || member?.email || "");
  if (!emailOk(email)) throw new Error("Nessun canale disponibile per il codice: serve email verificata, Telegram collegato o provider SMS configurato.");
  await sendEmailNow({to:email,name:email,subject:"Codice conferma cellulare · Pedale Bellariese",html:emailLayout({title:"Codice conferma cellulare",bodyMd:`Codice per confermare il cellulare **${maskPhone(phone)}**: **${code}**\n\nScade tra 10 minuti. Questo codice conferma il canale email, non da solo la proprietà del numero: la segreteria resta responsabile dell'approvazione se i dati non combaciano.`}),text});
  return "email" as PhoneVerificationChannel;
}
async function issuePhoneChallenge(member:any, phoneValue:string, preferredEmail="") {
  const phone = normalizePhone(phoneValue);
  if (!phone) throw new Error("Numero di cellulare non valido.");
  // Crea prima con canale provvisorio, poi registra il canale realmente usato.
  const { code, record } = createPhoneChallenge(String(member.id), phone, "email");
  const channel = await sendPhoneVerificationCode(member, phone, code, preferredEmail);
  await updateDoc(COLLECTIONS.members, member.id, { phoneVerification: { ...record, channel } });
  return channel;
}
export async function requestActivationPhoneCodeAction(fd: FormData) {
  const memberId = str(fd, "member_id"), token = str(fd, "token");
  let error = "", channel = "";
  try {
    const limit = await rateLimit(await clientKey("codice-telefono-attivazione"), 5, 60 * 60 * 1000);
    if (!limit.allowed) throw new Error(rateLimitMessage(limit));
    if (!memberId || !(await verifyAccountToken(memberId, token, "attivazione-socio"))) throw new Error("Link non valido o scaduto.");
    const member:any = await getDoc(COLLECTIONS.members, memberId);
    if (!member || member.inviteStatus !== "in_attesa") throw new Error("Invito non più disponibile.");
    const settings = await identitySettings();
    if (settings.phone_verification_mode === "off") throw new Error("Verifica cellulare disattivata dal club.");
    const identityInput = { fiscalCode: str(fd,"fiscal_code"), birthDate: str(fd,"birth_date"), cardNumber: str(fd,"card_number") };
    const memberships = await listDocs(COLLECTIONS.memberships, [where("memberId","==",memberId)], null, 50).catch(()=>[]);
    if (!identityMatch(member, identityInput, memberships as any[]).ok || identityMismatch(member, identityInput, memberships as any[]).length) {
      throw new Error("Prima inserisci dati identità combacianti: CF oppure tessera+data nascita.");
    }
    channel = await issuePhoneChallenge(member, str(fd,"phone"), member.inviteEmail || member.email);
    await logAudit({actorUserId:memberId,actorName:"Verifica cellulare",action:"socio.codice-telefono-richiesto",entityType:"member",entityId:memberId,summary:`Codice conferma cellulare richiesto via ${channel}`});
  } catch(e){ error = getErrorMessage(e); }
  redirect(`/attivazione/${encodeURIComponent(memberId)}?token=${encodeURIComponent(token)}&${error ? `errore=${encodeURIComponent(error)}` : `ok=${encodeURIComponent(`Codice inviato via ${channel}. Inseriscilo nel wizard entro 10 minuti.`)}`}`);
}
export async function requestPhoneVerificationAction(fd: FormData) {
  let error = "", channel = "";
  try {
    const { session, member } = await requireMemberSession();
    const limit = await rateLimit(`${await clientKey("codice-telefono")}:${session.uid}`, 5, 60 * 60 * 1000);
    if (!limit.allowed) throw new Error(rateLimitMessage(limit));
    const settings = await identitySettings();
    if (settings.phone_verification_mode === "off") throw new Error("Verifica cellulare disattivata dal club.");
    if (!session.emailVerified && !smsProviderConfigured()) throw new Error("Verifica prima l'email: senza SMS configurato il codice usa email verificata o Telegram collegato.");
    channel = await issuePhoneChallenge(member, str(fd,"phone") || member.phone, session.email);
    await logAudit({actorUserId:session.uid,actorName:session.displayName||session.email,action:"socio.codice-telefono-richiesto",entityType:"member",entityId:member.id,summary:`Codice conferma cellulare richiesto via ${channel}`});
  } catch(e){ error = getErrorMessage(e); }
  revalidatePath("/area/preferenze");
  redirect(error ? withQuery("/area/preferenze",{errore:error}) : withQuery("/area/preferenze",{ok:`codice-telefono-${channel}`}));
}
export async function verifyPhoneCodeAction(fd: FormData) {
  let error = "";
  try {
    const { session, member } = await requireMemberSession();
    const limit = await rateLimit(`${await clientKey("verifica-telefono")}:${session.uid}`, 10, 60 * 60 * 1000);
    if (!limit.allowed) throw new Error(rateLimitMessage(limit));
    const phone = normalizePhone(str(fd,"phone") || member.phone);
    const result = verifyPhoneChallenge(String(member.id), member.phoneVerification, phone, str(fd,"phone_code"));
    if (!result.ok) {
      if (member.phoneVerification) await updateDoc(COLLECTIONS.members, member.id, { phoneVerification:{...member.phoneVerification,attempts:result.attempts} }).catch(()=>undefined);
      throw new Error(result.reason);
    }
    await updateDoc(COLLECTIONS.members, member.id, {
      phone, phoneVerifiedAt:new Date().toISOString(), phoneVerifiedNumber:phone,
      phoneVerifiedChannel:member.phoneVerification.channel, phoneVerification:FieldValue.delete(),
    });
    await logAudit({actorUserId:session.uid,actorName:session.displayName||session.email,action:"socio.telefono-verificato",entityType:"member",entityId:member.id,summary:`Cellulare confermato via ${member.phoneVerification.channel}`});
  } catch(e){ error = getErrorMessage(e); }
  revalidatePath("/area/preferenze"); revalidatePath("/area/profilo");
  redirect(error ? withQuery("/area/preferenze",{errore:error}) : withQuery("/area/preferenze",{ok:"telefono-verificato"}));
}

export async function completeMemberWizardAction(fd: FormData) {
  const limit = await rateLimit(await clientKey("attivazione-socio"), 10, 60 * 60 * 1000);
  if (!limit.allowed) redirect(withQuery("/login", { errore: rateLimitMessage(limit) }));
  const memberId = str(fd, "member_id");
  const token = str(fd, "token");
  let error = "";
  try {
    if (!memberId || !(await verifyAccountToken(memberId, token, "attivazione-socio"))) {
      throw new Error("Link non valido o scaduto: chiedi un nuovo invito alla segreteria.");
    }
    if (str(fd, "password") !== str(fd, "password_confirm")) throw new Error("Le password non coincidono.");
    const member:any = await getDoc(COLLECTIONS.members, memberId);
    if (!member) throw new Error("Scheda socio non trovata.");
    const identityInput = { fiscalCode: str(fd,"fiscal_code"), birthDate: str(fd,"birth_date"), cardNumber: str(fd,"card_number") };
    const memberships = await listDocs(COLLECTIONS.memberships, [where("memberId","==",memberId)], null, 50).catch(()=>[]);
    const requestedEmail = normalizeEmail(fd.get("new_email"));
    if (requestedEmail && requestedEmail !== normalizeEmail(member.inviteEmail || member.email)) {
      if (!isValidEmail(requestedEmail)) throw new Error("Nuova email non valida.");
      if (!identityMatch(member, identityInput, memberships as any[]).ok || identityMismatch(member, identityInput, memberships as any[]).length) {
        throw new Error("Per usare un'altra email servono dati identità combacianti: CF oppure tessera+data nascita. La segreteria deve verificare.");
      }
      const allMembers = await listAllDocs(COLLECTIONS.members, [], null, 5000).catch(() => []);
      if (duplicateIdentityConflicts(allMembers as any[], { ...member, email: requestedEmail }).length) {
        throw new Error("Richiesta non accettata: la segreteria deve verificare i dati.");
      }
      const nonce = randomToken(24);
      await updateDoc(COLLECTIONS.members, memberId, { emailChangeRequest:{email:requestedEmail,status:"in_attesa_verifica",nonce,requestedAt:new Date().toISOString(),identityReasons:identityMatch(member,identityInput,memberships as any[]).reasons} });
      const verifyToken = await createAccountToken(`${memberId}:email:${nonce}`, 2, "verifica-email");
      const base = await getBaseUrl();
      const link = `${base}/verifica-cambio-email?memberId=${encodeURIComponent(memberId)}&token=${encodeURIComponent(verifyToken)}`;
      await sendEmailNow({to:requestedEmail,name:requestedEmail,subject:"Verifica nuova email · Pedale Bellariese",html:emailLayout({title:"Verifica nuova email",bodyMd:`Conferma che questa è la tua email per la scheda Pedale Bellariese:\n\n[Verifica nuova email](${link})\n\nDopo la verifica la segreteria approverà il collegamento e ti reinvierà l'invito personale.`}),text:`Verifica nuova email: ${link}`});
      await logAudit({actorUserId:memberId,actorName:"Richiesta cambio email",action:"socio.cambio-email-richiesto",entityType:"member",entityId:memberId,summary:"Richiesto cambio email invito con identità verificata, attesa verifica email/admin"});
      redirect("/login?ok=cambio-email-verifica");
    }
    const phone = normalizePhone(str(fd,"phone"));
    if (!phone) throw new Error("Numero di cellulare non valido.");
    const cfCheck = validateFiscalCode(str(fd,"fiscal_code"), str(fd,"birth_date"));
    if (cfCheck.present && !cfCheck.ok) throw new Error("Codice fiscale non valido o non coerente con la data di nascita.");
    const identityCfg = await identitySettings();
    const phoneCode = str(fd,"phone_code");
    let phoneVerifiedChannel = "";
    if (identityCfg.phone_verification_mode === "required" || phoneCode) {
      const result = verifyPhoneChallenge(memberId, member.phoneVerification, phone, phoneCode);
      if (!result.ok) {
        if (member.phoneVerification) await updateDoc(COLLECTIONS.members, memberId, { phoneVerification:{...member.phoneVerification,attempts:result.attempts} }).catch(()=>undefined);
        throw new Error(identityCfg.phone_verification_mode === "required" ? `Verifica cellulare obbligatoria: ${result.reason}` : result.reason);
      }
      phoneVerifiedChannel = String(member.phoneVerification.channel || "");
    }
    const certFile=getFile(fd,"certificate_file"); const certExpiry=parseDateFlexible(fd.get("certificate_expires_on"));
    let uploadedCert:any=null;
    if(certFile){
      if(certFile.size>10*1024*1024)throw new Error("Certificato oltre 10 MB.");
      const mimeOk=["application/pdf","image/jpeg","image/png","image/webp"].includes(certFile.type||"");
      const extOk=/\.(pdf|jpe?g|png|webp)$/i.test(certFile.name);
      if(!mimeOk&&!extOk)throw new Error("Formato certificato non supportato: PDF o JPG/PNG/WebP.");
      if(!certExpiry)throw new Error("Inserisci scadenza certificato.");
      uploadedCert=await uploadPrivateDocument(Buffer.from(await certFile.arrayBuffer()),certFile.name);
    }
    await activateMemberWizard(memberId, {
      firstName: str(fd, "first_name"), lastName: str(fd, "last_name"),
      phone, phoneVerifiedChannel, birthDate: str(fd, "birth_date"),
      fiscalCode: str(fd, "fiscal_code"), address: str(fd, "address"),
      city: str(fd, "city"), postalCode: str(fd, "postal_code"),
      emergencyName: str(fd, "emergency_name"), emergencyPhone: str(fd, "emergency_phone"),
      clothingSize: str(fd, "clothing_size"), cardNumber: str(fd, "card_number"),
      consents: {
        privacy: bool(fd, "consent_privacy"),
        regolamento: bool(fd, "consent_regolamento"),
        certificato: bool(fd, "consent_certificato"),
        marketing: bool(fd, "consent_marketing"),
      },
    }, str(fd, "password"));
    if(uploadedCert){
      await createDoc(COLLECTIONS.medicalCertificates,{memberId,certType:"agonistico",issuedOn:"",expiresOn:certExpiry,doctorName:"",fileId:uploadedCert.fileId,fileName:uploadedCert.name,reviewStatus:"in_attesa",notes:"Caricato da wizard attivazione",uploadedBy:memberId});
      await updateDoc(COLLECTIONS.members,memberId,{certificateMissing:false});
    } else if(certExpiry){
      await createDoc(COLLECTIONS.medicalCertificates,{memberId,certType:"agonistico",issuedOn:"",expiresOn:certExpiry,doctorName:"",fileId:"",fileName:"",reviewStatus:"in_attesa",notes:"Scadenza dichiarata da wizard, file da caricare",uploadedBy:memberId});
      await updateDoc(COLLECTIONS.members,memberId,{certificateMissing:true});
    } else {
      await updateDoc(COLLECTIONS.members,memberId,{certificateMissing:true});
      await createDoc(COLLECTIONS.notifications,{type:"certificato-mancante",audience:"staff",memberId,title:"Certificato mancante",body:"Un socio ha completato attivazione senza certificato.",read:false,createdAt:new Date().toISOString()}).catch(()=>undefined);
    }
    await updateDoc(COLLECTIONS.members,memberId,{prefs:JSON.stringify({email_service:bool(fd,"notify_email"),email_marketing:bool(fd,"consent_marketing"),telegram:bool(fd,"notify_telegram"),push:bool(fd,"notify_push"),inapp:true})}).catch(()=>undefined);
    await logAudit({
      actorUserId: memberId, actorName: `${str(fd, "first_name")} ${str(fd, "last_name")}`.trim(),
      action: "socio.wizard-completato", entityType: "member", entityId: memberId,
      summary: "Wizard attivazione completato con consensi obbligatori",
    });
  } catch (e) { error = getErrorMessage(e); }
  redirect(error
    ? `/attivazione/${encodeURIComponent(memberId)}?token=${encodeURIComponent(token)}&errore=${encodeURIComponent(error)}`
    : "/login?ok=attivazione-completata");
}



export async function adminApproveMemberLinkAction(fd: FormData) {
  let error=""; const requestId=str(fd,"request_id"), targetId=str(fd,"target_id");
  try {
    const session=await requirePermission("members.write");
    const [request,target,memberships]:any[] = await Promise.all([
      getDoc(COLLECTIONS.members,requestId), getDoc(COLLECTIONS.members,targetId),
      listDocs(COLLECTIONS.memberships,[where("memberId","==",targetId)],null,50).catch(()=>[]),
    ]);
    if(!request||!target) throw new Error("Richiesta o scheda non trovata.");
    const user:any = await getDoc(COLLECTIONS.users, request.userId).catch(()=>null);
    const identityCfg = await identitySettings();
    const check=canApproveMemberLink({request,target,emailVerified:Boolean(user?.emailVerified),memberships,phoneRequired:identityCfg.phone_verification_mode==="required"});
    if(!check.ok) throw new Error(check.reason);
    const relatedCollections=[COLLECTIONS.memberships,COLLECTIONS.medicalCertificates,COLLECTIONS.memberDocuments,COLLECTIONS.payments,COLLECTIONS.clothingOrders,COLLECTIONS.eventRegistrations];
    const related=await Promise.all(relatedCollections.map(c=>listDocs(c,[where("memberId","==",requestId)],null,1).catch(()=>[])));
    if(related.some(rows=>rows.length)) throw new Error("La richiesta separata ha già dati collegati (ordini/certificati/pagamenti/iscrizioni): collegamento bloccato, staff deve decidere senza perdere dati.");
    const linked=await runTransaction(async(tx)=>{
      const reqRef=docRef(COLLECTIONS.members,requestId), targetRef=docRef(COLLECTIONS.members,targetId);
      const [reqSnap,targetSnap]=await Promise.all([tx.get(reqRef),tx.get(targetRef)]);
      const req:any=reqSnap.data(), tgt:any=targetSnap.data();
      if(!reqSnap.exists||!targetSnap.exists||!req.userId||(tgt.userId&&tgt.userId!==req.userId)) return false;
      tx.update(targetRef,{userId:req.userId,email:normalizeEmail(req.email),phone:req.phone||tgt.phone||"",emailVerifiedAt:req.emailVerifiedAt||new Date().toISOString(),phoneVerifiedAt:req.phoneVerifiedAt||"",phoneVerifiedNumber:req.phoneVerifiedNumber||"",phoneVerifiedChannel:req.phoneVerifiedChannel||"",identityVerifiedAt:new Date().toISOString(),identityVerifiedReasons:[check.reason],linkRequestStatus:"approvata",linkApprovedAt:new Date().toISOString(),linkApprovedBy:session.uid,updatedAt:FieldValue.serverTimestamp()});
      tx.delete(reqRef);
      return true;
    });
    if(!linked) throw new Error("Collegamento non più disponibile.");
    await logAudit({actorUserId:session.uid,actorName:session.displayName||session.email||"",action:"socio.collegamento-approvato",entityType:"member",entityId:targetId,summary:`Collegamento account approvato (${check.reason})`,metadata:{requestId}});
  } catch(e){error=getErrorMessage(e);}
  revalidatePath("/gestione/soci"); redirect(error?withQuery("/gestione/soci",{errore:error}):withQuery("/gestione/soci",{ok:"collegamento-approvato"}));
}
export async function adminRejectMemberLinkAction(fd: FormData) {
  let error=""; const requestId=str(fd,"request_id");
  try { const session=await requirePermission("members.write");
    await updateDoc(COLLECTIONS.members,requestId,{linkRequestStatus:"rifiutata",linkPendingMemberId:FieldValue.delete(),linkSuggestedMemberId:FieldValue.delete(),linkRejectedAt:new Date().toISOString(),linkRejectedBy:session.uid});
    await logAudit({actorUserId:session.uid,actorName:session.displayName||session.email||"",action:"socio.collegamento-rifiutato",entityType:"member",entityId:requestId,summary:"Collegamento a scheda esistente rifiutato; resta richiesta separata non attiva"});
  } catch(e){error=getErrorMessage(e);}
  revalidatePath("/gestione/soci"); redirect(error?withQuery("/gestione/soci",{errore:error}):withQuery("/gestione/soci",{ok:"collegamento-rifiutato"}));
}
export async function adminDecideEmailChangeAction(fd: FormData) {
  let error=""; const memberId=str(fd,"member_id"), approve=str(fd,"decision")==="approva";
  try { const session=await requirePermission("members.write"); const member:any=await getDoc(COLLECTIONS.members,memberId);
    const req=member?.emailChangeRequest; if(!req||req.status!=="in_attesa_admin") throw new Error("Richiesta cambio email non pronta: serve verifica nuova email.");
    if(approve){const allMembers=await listAllDocs(COLLECTIONS.members,[],null,5000).catch(()=>[]);if(duplicateIdentityConflicts(allMembers as any[],{...member,email:req.email}).length)throw new Error("Nuova email già presente su altra scheda: risolvi doppione prima di approvare.");}
    if(approve) await updateDoc(COLLECTIONS.members,memberId,{email:req.email,inviteStatus:"annullato",inviteNonce:`revoked-${Date.now()}`,emailChangeRequest:{...req,status:"approvata",decidedAt:new Date().toISOString(),decidedBy:session.uid}});
    else await updateDoc(COLLECTIONS.members,memberId,{emailChangeRequest:{...req,status:"rifiutata",decidedAt:new Date().toISOString(),decidedBy:session.uid}});
    await logAudit({actorUserId:session.uid,actorName:session.displayName||session.email||"",action:approve?"socio.cambio-email-approvato":"socio.cambio-email-rifiutato",entityType:"member",entityId:memberId,summary:approve?"Cambio email approvato; reinviare invito personale":"Cambio email rifiutato"});
  } catch(e){error=getErrorMessage(e);}
  revalidatePath("/gestione/soci"); redirect(error?withQuery("/gestione/soci",{errore:error}):withQuery("/gestione/soci",{ok:approve?"cambio-email-approvato":"cambio-email-rifiutato"}));
}

/** Ordine inserito/corretto dallo staff per un socio, anche non attivo online. */
export async function adminCreateOrderAction(fd: FormData) {
  let error = "";
  let ok = "ordine-staff";
  try {
    const session = await requirePermission("clothing.manage");
    const memberId = str(fd, "member_id");
    const campaignId = str(fd, "campaign_id");
    const orderId = str(fd, "order_id");
    const mode = str(fd, "mode") === "bozza" ? "bozza" : "inviato";
    const [member, campaign, existingOrder] = await Promise.all([
      getDoc(COLLECTIONS.members, memberId),
      getDoc(COLLECTIONS.orderCampaigns, campaignId),
      orderId ? getDoc(COLLECTIONS.clothingOrders, orderId) : Promise.resolve(null),
    ]);
    if (!member) throw new Error("Socio non trovato.");
    if (!campaign) throw new Error("Campagna non trovata.");
    if (orderId && !existingOrder) throw new Error("Ordine non trovato.");
    const catalog = await loadOrderCatalog(campaignId);
    const saved = await saveClothingOrder({
      actor: session,
      actorKind: "staff",
      member,
      campaign,
      existingOrder,
      mode,
      notes: str(fd, "notes"),
      inputs: parseOrderForm(fd, catalog),
      reason: str(fd, "reason"),
      confirmDiff: bool(fd, "confirm_diff"),
      confirmZero: bool(fd, "confirm_zero"),
      expectedVersion: Number(str(fd, "expected_version")) || undefined,
    });
    const notification = await notifyClothingOrder({
      actor: session,
      actorKind: "staff",
      member,
      campaign,
      order: saved.order,
      items: saved.items,
      actionLabel: mode === "bozza" ? "Bozza ordine salvata dalla segreteria" : saved.created ? "Ordine registrato dalla segreteria" : "Ordine corretto dalla segreteria",
      notifyStaff: mode !== "bozza",
    });
    if (notification.status === "fallita" || notification.status === "parziale") ok = "ordine-salvato-notifica-da-controllare";
    if (mode === "inviato") {
      await safeOrderSnapshot({ actor: session, campaignId, orderId: saved.order.id, reason: `ordine staff ${saved.order.orderNumber} v${saved.order.version}` });
    }
  } catch (e) { error = getErrorMessage(e); }
  revalidatePath("/gestione/vestiario");
  revalidatePath("/area/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : withQuery("/gestione/vestiario", { ok }));
}

export async function adminCancelOrderAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    const order = await getDoc(COLLECTIONS.clothingOrders, str(fd, "order_id"));
    if (!order) throw new Error("Ordine non trovato.");
    const [member, campaign] = await Promise.all([
      getDoc(COLLECTIONS.members, order.memberId),
      getDoc(COLLECTIONS.orderCampaigns, order.campaignId),
    ]);
    const cancelled = await cancelClothingOrder({ actor: session, order, reason: str(fd, "reason") });
    if (member && campaign) {
      await notifyClothingOrder({
        actor: session,
        actorKind: "staff",
        member,
        campaign,
        order: cancelled.order,
        items: cancelled.items,
        actionLabel: "Ordine annullato dalla segreteria",
      });
      await safeOrderSnapshot({ actor: session, campaignId: campaign.id, reason: `annullamento ${cancelled.order.orderNumber} v${cancelled.order.version}` });
    }
  } catch (e) { error = getErrorMessage(e); }
  revalidatePath("/gestione/vestiario");
  revalidatePath("/area/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : withQuery("/gestione/vestiario", { ok: "ordine-annullato" }));
}

export async function retryOrderNotificationAction(fd: FormData) {
  const back = safeBack(fd.get("back"), "/gestione/vestiario");
  let error = "";
  try {
    const order = await getDoc(COLLECTIONS.clothingOrders, str(fd, "order_id"));
    if (!order) throw new Error("Ordine non trovato.");
    const session = await getSessionUser();
    if (!session) throw new Error("Devi effettuare l'accesso.");
    const member = await listDocs(COLLECTIONS.members, [where("userId", "==", session.uid)], null, 1);
    const own = member[0]?.id === order.memberId;
    if (!own && !hasPermission(session, "clothing.manage")) throw new Error("Non hai i permessi per questa operazione.");
    await retryClothingOrderNotification(order);
  } catch (e) { error = getErrorMessage(e); }
  revalidatePath(back);
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok: "notifica-riprovata" }));
}


export async function sendOrderConfirmationAction(fd: FormData) {
  const back = safeBack(fd.get("back"), "/gestione/vestiario");
  let error = "";
  let ok = "conferma-ordine-inviata";
  try {
    const session = await requirePermission("clothing.manage");
    if (!bool(fd, "confirm_send")) throw new Error("Controlla destinatario e canali, poi conferma l'invio.");
    const order = await getDoc(COLLECTIONS.clothingOrders, str(fd, "order_id"));
    if (!order) throw new Error("Ordine non trovato.");
    const notification = await sendClothingOrderConfirmation({ actor: session, order });
    if (notification.status === "fallita" || notification.status === "parziale") ok = "conferma-ordine-da-controllare";
  } catch (e) { error = getErrorMessage(e); }
  revalidatePath(back);
  redirect(error ? withQuery(back, { errore: error }) : withQuery(back, { ok }));
}

export async function createOrderSnapshotAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    await createOrderSnapshot({
      actor: session,
      campaignId: str(fd, "campaign_id"),
      reason: str(fd, "reason") || "snapshot manuale",
    });
  } catch (e) { error = getErrorMessage(e); }
  revalidatePath("/gestione/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : withQuery("/gestione/vestiario", { ok: "snapshot-creato" }));
}

export async function emailOrderDocumentsAction(fd: FormData) {
  let error = "";
  try {
    const session = await requirePermission("clothing.manage");
    if (!bool(fd, "confirm_send")) throw new Error("Conferma l'invio dopo aver controllato destinatario, documenti e anteprima.");
    const kinds = ["completo"] as OrderDocumentKind[];
    const formats = ["xlsx", "pdf"] as OrderDocumentFormat[];
    await emailOrderDocuments({
      actor: session,
      campaignId: str(fd, "campaign_id"),
      to: str(fd, "recipient_email"),
      recipientName: str(fd, "recipient_name"),
      subject: str(fd, "subject"),
      bodyMd: str(fd, "body"),
      kinds,
      formats,
    });
  } catch (e) { error = getErrorMessage(e); }
  revalidatePath("/gestione/vestiario");
  redirect(error ? withQuery("/gestione/vestiario", { errore: error }) : withQuery("/gestione/vestiario", { ok: "documenti-inviati" }));
}
