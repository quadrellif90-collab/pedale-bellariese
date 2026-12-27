import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { paymentMethodLabel } from "../src/lib/payment-receipt";
import { isTraceablePaymentMethod } from "../src/lib/tax-certificate";
import {
  buildStripeCheckoutParams,
  normalizeStripeSettings,
  parseStripePaymentToken,
  parseStripeSessionPayment,
  resolveStripePaymentTarget,
  stripeAvailability,
  stripeCheckoutReturnUrls,
  stripeEnvConfig,
  stripeLinkSecret,
  stripePaymentAlreadyRecorded,
  stripePaymentId,
  stripePaymentLink,
  stripePaymentToken,
  stripeWebhookOutcome,
  verifyStripeWebhookSignature,
} from "../src/lib/stripe";

const MEMBER = { id: "m1", firstName: "Mario", lastName: "Rossi", email: "mario@example.it" };

const MEMBERSHIP = {
  id: "ms1",
  memberId: "m1",
  seasonYear: 2026,
  feeCents: 5000,
  paymentStatus: "da_pagare",
};

const ORDER = {
  id: "o1",
  memberId: "m1",
  orderNumber: "PB-2026-ABC",
  status: "ordinato",
  paymentStatus: "da_pagare",
  totalCents: 7000,
};

describe("pagamenti online con Stripe Checkout", () => {
  it("normalizza l'impostazione Stripe e riconosce le chiavi d'ambiente mancanti", () => {
    expect(normalizeStripeSettings({ enabled: true })).toEqual({ enabled: true });
    expect(normalizeStripeSettings({ enabled: "on" })).toEqual({ enabled: true });
    expect(normalizeStripeSettings({ enabled: "true" })).toEqual({ enabled: true });
    expect(normalizeStripeSettings({})).toEqual({ enabled: false });
    expect(normalizeStripeSettings(null)).toEqual({ enabled: false });

    const env = stripeEnvConfig({ STRIPE_SECRET_KEY: "  sk_test_123  ", STRIPE_WEBHOOK_SECRET: " whsec_456 " });
    expect(env).toEqual({ secretKey: "sk_test_123", webhookSecret: "whsec_456" });
    expect(stripeEnvConfig({})).toEqual({ secretKey: "", webhookSecret: "" });

    const ready = stripeAvailability({ enabled: true }, env);
    expect(ready.ready).toBe(true);
    expect(ready.missing).toEqual([]);
    expect(ready.adminMessage).toBe("");
    expect(ready.memberMessage).toBe("");

    const incomplete = stripeAvailability({ enabled: true }, { secretKey: "", webhookSecret: "" });
    expect(incomplete.ready).toBe(false);
    expect(incomplete.missing).toEqual(["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"]);
    expect(incomplete.adminMessage).toContain("STRIPE_SECRET_KEY");
    expect(incomplete.adminMessage).toContain("STRIPE_WEBHOOK_SECRET");
    expect(incomplete.memberMessage).toContain("non sono disponibili");

    const missingWebhook = stripeAvailability({ enabled: true }, { secretKey: "sk_test", webhookSecret: "" });
    expect(missingWebhook.ready).toBe(false);
    expect(missingWebhook.missing).toEqual(["STRIPE_WEBHOOK_SECRET"]);

    const disabled = stripeAvailability({ enabled: false }, env);
    expect(disabled.ready).toBe(false);
    expect(disabled.adminMessage).toContain("abilita Stripe");
    expect(disabled.memberMessage).toContain("non sono attivi");
  });

  it("calcola l'importo della quota, anche dalla prossima rata non pagata", () => {
    const full = resolveStripePaymentTarget({
      targetType: "membership",
      targetId: "ms1",
      membership: MEMBERSHIP,
      member: MEMBER,
      today: "2026-02-15",
    });
    expect(full).toEqual({
      ok: true,
      targetType: "membership",
      targetId: "ms1",
      memberId: "m1",
      amountCents: 5000,
      currency: "eur",
      reason: "Quota 2026",
      description: "Quota 2026",
    });

    const withPlan = resolveStripePaymentTarget({
      targetType: "membership",
      targetId: "ms1",
      membership: {
        ...MEMBERSHIP,
        feeCents: 9000,
        paymentStatus: "parziale",
        installments: [
          { number: 1, amountCents: 3000, dueDate: "2026-01-01", paidOn: "2026-01-02", paymentId: "p1", method: "bonifico", receiptNo: "PB-2026-0001" },
          { number: 2, amountCents: 3000, dueDate: "2026-02-01", paidOn: "", paymentId: "", method: "", receiptNo: "" },
          { number: 3, amountCents: 3000, dueDate: "2026-03-01", paidOn: "", paymentId: "", method: "", receiptNo: "" },
        ],
      },
      member: MEMBER,
      today: "2026-02-15",
    });
    expect(withPlan).toMatchObject({
      ok: true,
      amountCents: 3000,
      reason: "Quota 2026 – rata 2",
      description: "Quota 2026 – rata 2",
      installmentNumber: 2,
    });

    expect(
      resolveStripePaymentTarget({
        targetType: "membership",
        targetId: "ms1",
        membership: {
          ...MEMBERSHIP,
          paymentStatus: "pagato",
          installments: [{ number: 1, amountCents: 5000, paidOn: "2026-01-02", paymentId: "p1" }],
        },
        today: "2026-02-15",
      }),
    ).toEqual({ ok: false, error: "Questa quota risulta già saldata." });

    expect(
      resolveStripePaymentTarget({ targetType: "membership", targetId: "ms1", membership: { ...MEMBERSHIP, paymentStatus: "pagato" } }),
    ).toEqual({ ok: false, error: "Questa quota risulta già saldata." });
    expect(
      resolveStripePaymentTarget({ targetType: "membership", targetId: "ms1", membership: { ...MEMBERSHIP, paymentStatus: "esente" } }),
    ).toEqual({ ok: false, error: "Questo tesseramento è esente dal pagamento." });
    expect(
      resolveStripePaymentTarget({ targetType: "membership", targetId: "ms1", membership: { ...MEMBERSHIP, feeCents: 0 } }),
    ).toEqual({ ok: false, error: "La quota non ha un importo da pagare." });
    expect(resolveStripePaymentTarget({ targetType: "membership", targetId: "ms1" })).toEqual({
      ok: false,
      error: "Tesseramento non trovato.",
    });
  });

  it("calcola l'importo di un ordine e rifiuta ordini saldati, esenti o annullati", () => {
    const payable = resolveStripePaymentTarget({
      targetType: "clothing_order",
      targetId: "o1",
      order: ORDER,
      member: MEMBER,
    });
    expect(payable).toEqual({
      ok: true,
      targetType: "clothing_order",
      targetId: "o1",
      memberId: "m1",
      amountCents: 7000,
      currency: "eur",
      reason: "Ordine vestiario PB-2026-ABC",
      description: "Ordine vestiario PB-2026-ABC",
    });
    expect(
      resolveStripePaymentTarget({ targetType: "clothing_order", targetId: "o1", order: { ...ORDER, paymentStatus: "pagato" } }),
    ).toEqual({ ok: false, error: "Questo ordine risulta già saldato." });
    expect(
      resolveStripePaymentTarget({ targetType: "clothing_order", targetId: "o1", order: { ...ORDER, paymentStatus: "esente" } }),
    ).toEqual({ ok: false, error: "Questo ordine non richiede pagamento." });
    expect(
      resolveStripePaymentTarget({ targetType: "clothing_order", targetId: "o1", order: { ...ORDER, status: "annullato" } }),
    ).toEqual({ ok: false, error: "L'ordine è stato annullato." });
    expect(
      resolveStripePaymentTarget({ targetType: "clothing_order", targetId: "o1", order: { ...ORDER, totalCents: 0 } }),
    ).toEqual({ ok: false, error: "L'ordine non ha un importo da pagare." });
    expect(resolveStripePaymentTarget({ targetType: "clothing_order", targetId: "o1" })).toEqual({
      ok: false,
      error: "Ordine non trovato.",
    });
    expect(resolveStripePaymentTarget({ targetType: "event_registration", targetId: "r1" })).toEqual({
      ok: false,
      error: "Pagamento non disponibile.",
    });
  });

  it("compone i parametri della sessione Checkout con importo in euro e metadati", () => {
    const payable = resolveStripePaymentTarget({
      targetType: "membership",
      targetId: "ms1",
      membership: {
        ...MEMBERSHIP,
        feeCents: 6000,
        paymentStatus: "da_pagare",
        installments: [
          { number: 1, amountCents: 2000, dueDate: "2026-01-01", paidOn: "2026-01-02", paymentId: "p1" },
          { number: 2, amountCents: 2000, dueDate: "2026-02-01", paidOn: "", paymentId: "" },
          { number: 3, amountCents: 2000, dueDate: "2026-03-01", paidOn: "", paymentId: "" },
        ],
      },
      member: MEMBER,
      today: "2026-02-15",
    });
    if (payable.ok === false) throw new Error(payable.error);
    const params = buildStripeCheckoutParams({
      payable,
      memberEmail: "mario@example.it",
      successUrl: "https://club.test/pagamento?token=abc&esito=ok",
      cancelUrl: "https://club.test/pagamento?token=abc&esito=annullato",
      source: "area",
    });
    expect(params.mode).toBe("payment");
    expect(params.success_url).toBe("https://club.test/pagamento?token=abc&esito=ok");
    expect(params.cancel_url).toBe("https://club.test/pagamento?token=abc&esito=annullato");
    expect(params.locale).toBe("it");
    expect(params.customer_email).toBe("mario@example.it");
    expect(params["line_items[0][price_data][currency]"]).toBe("eur");
    expect(params["line_items[0][price_data][unit_amount]"]).toBe("2000");
    expect(params["line_items[0][quantity]"]).toBe("1");
    expect(params["line_items[0][price_data][product_data][name]"]).toBe("Pedale Bellariese · Quota 2026 – rata 2");
    expect(params["metadata[targetType]"]).toBe("membership");
    expect(params["metadata[targetId]"]).toBe("ms1");
    expect(params["metadata[memberId]"]).toBe("m1");
    expect(params["metadata[reason]"]).toBe("Quota 2026 – rata 2");
    expect(params["metadata[installmentNumber]"]).toBe("2");
    expect(params["metadata[source]"]).toBe("area");
    expect(params.client_reference_id).toBe("membership:ms1");

    expect(stripeCheckoutReturnUrls("https://club.test/", "tok:1")).toEqual({
      successUrl: "https://club.test/pagamento?token=tok%3A1&esito=ok",
      cancelUrl: "https://club.test/pagamento?token=tok%3A1&esito=annullato",
    });
  });

  it("firma e verifica il link di pagamento senza esporre altri pagamenti", () => {
    const secret = stripeLinkSecret({ checkin_secret: "checkin123" });
    expect(secret).toBe("checkin123::stripe-pay");
    expect(stripeLinkSecret({})).toBe("pedale-dev::stripe-pay");
    const token = stripePaymentToken("membership", "ms1", secret);
    expect(parseStripePaymentToken(token, secret)).toEqual({ targetType: "membership", targetId: "ms1" });
    expect(parseStripePaymentToken(stripePaymentToken("clothing_order", "o1", secret), secret)).toEqual({
      targetType: "clothing_order",
      targetId: "o1",
    });
    expect(parseStripePaymentToken(token.replace("ms1", "ms2"), secret)).toBeNull();
    expect(parseStripePaymentToken(token, "altro-segreto")).toBeNull();
    expect(parseStripePaymentToken("membership:ms1", secret)).toBeNull();
    expect(parseStripePaymentToken("", secret)).toBeNull();
    expect(stripePaymentToken("membership", "", secret)).toBe("");
    expect(stripePaymentToken("event_registration" as any, "r1", secret)).toBe("");
    expect(stripePaymentLink("https://club.test/", "membership", "ms1", secret)).toBe(
      `https://club.test/pagamento?token=${encodeURIComponent(token)}`,
    );
  });

  it("verifica la firma Stripe con tolleranza di tempo e più firme v1", () => {
    const payload = '{"id":"evt_1","type":"checkout.session.completed"}';
    const secret = "whsec_test";
    const timestamp = 1700000000;
    const signature = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
    expect(verifyStripeWebhookSignature(payload, `t=${timestamp},v1=${signature}`, secret, { nowSeconds: timestamp })).toEqual({
      ok: true,
    });
    expect(
      verifyStripeWebhookSignature(payload, `t=${timestamp},v1=deadbeef,v1=${signature}`, secret, { nowSeconds: timestamp }),
    ).toEqual({ ok: true });
    expect(
      verifyStripeWebhookSignature(payload, `t=${timestamp},v1=deadbeef`, secret, { nowSeconds: timestamp }),
    ).toEqual({ ok: false, error: "Firma Stripe non valida." });
    expect(
      verifyStripeWebhookSignature(payload, `t=${timestamp},v1=${signature}`, secret, { nowSeconds: timestamp + 301 }),
    ).toEqual({ ok: false, error: "Firma Stripe scaduta." });
    expect(verifyStripeWebhookSignature(payload, "", secret, { nowSeconds: timestamp })).toEqual({
      ok: false,
      error: "Firma Stripe mancante.",
    });
    expect(verifyStripeWebhookSignature(payload, `t=${timestamp},v1=${signature}`, "", { nowSeconds: timestamp })).toEqual({
      ok: false,
      error: "STRIPE_WEBHOOK_SECRET mancante.",
    });
  });

  it("riconosce gli eventi Checkout: pagamento confermato, in attesa, fallito e scaduto", () => {
    const base = { object: "checkout.session", id: "cs_test_1", payment_status: "paid" };
    expect(
      stripeWebhookOutcome({ id: "evt_1", type: "checkout.session.completed", data: { object: base } }),
    ).toMatchObject({ kind: "paid", eventId: "evt_1", eventType: "checkout.session.completed" });
    expect(
      stripeWebhookOutcome({ id: "evt_2", type: "checkout.session.completed", data: { object: { ...base, payment_status: "unpaid" } } }),
    ).toMatchObject({ kind: "ignored", reason: "payment_pending" });
    expect(
      stripeWebhookOutcome({ id: "evt_3", type: "checkout.session.async_payment_succeeded", data: { object: base } }),
    ).toMatchObject({ kind: "paid" });
    expect(
      stripeWebhookOutcome({ id: "evt_4", type: "checkout.session.async_payment_failed", data: { object: { ...base, payment_status: "unpaid" } } }),
    ).toMatchObject({ kind: "failed" });
    expect(
      stripeWebhookOutcome({ id: "evt_5", type: "checkout.session.expired", data: { object: { ...base, status: "expired" } } }),
    ).toMatchObject({ kind: "expired" });
    expect(
      stripeWebhookOutcome({ id: "evt_6", type: "payment_intent.succeeded", data: { object: base } }),
    ).toMatchObject({ kind: "ignored", reason: "event_ignored" });
    expect(
      stripeWebhookOutcome({ id: "evt_7", type: "customer.created", data: { object: { object: "customer", id: "cus_1" } } }),
    ).toMatchObject({ kind: "ignored", reason: "not_checkout_session" });
  });

  it("valida la sessione confermata e ricava socio, importo, causale e rata", () => {
    const session = {
      id: "cs_test_1",
      object: "checkout.session",
      amount_total: 5000,
      currency: "eur",
      payment_status: "paid",
      metadata: {
        targetType: "membership",
        targetId: "ms1",
        memberId: "m1",
        reason: "Quota 2026 – rata 2",
        installmentNumber: "2",
      },
    };
    expect(parseStripeSessionPayment(session)).toEqual({
      ok: true,
      sessionId: "cs_test_1",
      targetType: "membership",
      targetId: "ms1",
      memberId: "m1",
      amountCents: 5000,
      currency: "eur",
      reason: "Quota 2026 – rata 2",
      installmentNumber: 2,
    });
    expect(
      parseStripeSessionPayment({
        ...session,
        metadata: { targetType: "clothing_order", targetId: "o1", memberId: "m1" },
      }),
    ).toMatchObject({ ok: true, reason: "Ordine vestiario" });
    expect(parseStripeSessionPayment({ ...session, metadata: { targetId: "ms1", memberId: "m1" } })).toEqual({
      ok: false,
      error: "Tipo di pagamento Stripe non riconosciuto.",
    });
    expect(parseStripeSessionPayment({ ...session, metadata: { targetType: "membership", memberId: "m1" } })).toEqual({
      ok: false,
      error: "Riferimento del pagamento Stripe mancante.",
    });
    expect(parseStripeSessionPayment({ ...session, metadata: { targetType: "membership", targetId: "ms1" } })).toEqual({
      ok: false,
      error: "Socio del pagamento Stripe mancante.",
    });
    expect(parseStripeSessionPayment({ ...session, amount_total: 0 })).toEqual({
      ok: false,
      error: "Importo del pagamento Stripe non valido.",
    });
    expect(parseStripeSessionPayment({ ...session, currency: "usd" })).toEqual({
      ok: false,
      error: "Valuta del pagamento Stripe non supportata.",
    });
    expect(parseStripeSessionPayment({ ...session, metadata: { ...session.metadata, installmentNumber: "0" } })).toEqual({
      ok: false,
      error: "Numero rata Stripe non valido.",
    });
    expect(parseStripeSessionPayment(null)).toEqual({ ok: false, error: "Sessione Stripe non valida." });
  });

  it("rende idempotente la registrazione del pagamento per sessione Stripe", () => {
    expect(stripePaymentId("cs_test_1")).toBe("stripe_cs_test_1");
    expect(stripePaymentId("cs/test 1")).toBe("stripe_cs_test_1");
    expect(stripePaymentId("")).toBe("");
    expect(stripePaymentAlreadyRecorded([{ id: "stripe_cs_test_1" }], "cs_test_1")).toBe(true);
    expect(stripePaymentAlreadyRecorded([{ id: "p1", stripeSessionId: "cs_test_1" }], "cs_test_1")).toBe(true);
    expect(stripePaymentAlreadyRecorded([{ id: "p1" }], "cs_test_1")).toBe(false);
    expect(stripePaymentAlreadyRecorded([], "cs_test_1")).toBe(false);
    expect(stripePaymentAlreadyRecorded([{ id: "stripe_cs_test_1" }], "")).toBe(false);
  });

  it("etichetta il metodo Stripe anche nella ricevuta e nella certificazione 730", () => {
    expect(paymentMethodLabel("stripe")).toBe("Stripe");
    expect(paymentMethodLabel("carta")).toBe("Carta");
    expect(isTraceablePaymentMethod("stripe")).toBe(true);
  });
});
