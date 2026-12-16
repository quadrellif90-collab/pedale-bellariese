import { describe, expect, it } from "vitest";
import {
  BREVO_TRANSACTIONAL_EVENTS,
  brevoWebhookUrl,
  isBrevoEmptyWebhookList,
  isOurBrevoWebhook,
  mergeBrevoEvents,
  normalizeBrevoEvent,
  tokenFromWebhookUrl,
} from "../src/lib/webhook-sync";

describe("isBrevoEmptyWebhookList", () => {
  it("tratta il 400 document_not_found come lista vuota", () => {
    expect(isBrevoEmptyWebhookList(400, "document_not_found")).toBe(true);
    expect(isBrevoEmptyWebhookList(400, "Document_Not_Found")).toBe(true);
  });

  it("non nasconde altri errori di Brevo", () => {
    expect(isBrevoEmptyWebhookList(400, "invalid_parameter")).toBe(false);
    expect(isBrevoEmptyWebhookList(401, "document_not_found")).toBe(false);
    expect(isBrevoEmptyWebhookList(200, undefined)).toBe(false);
  });
});

describe("normalizeBrevoEvent", () => {
  it("porta le varianti camelCase di Brevo allo stesso identificativo", () => {
    expect(normalizeBrevoEvent("hardBounce")).toBe("hard_bounce");
    expect(normalizeBrevoEvent("softBounce")).toBe("soft_bounce");
    expect(normalizeBrevoEvent("invalid")).toBe("invalid_email");
  });

  it("accetta già le forme snake_case (msg_status)", () => {
    expect(normalizeBrevoEvent("hard_bounce")).toBe("hard_bounce");
    expect(normalizeBrevoEvent("soft_bounce")).toBe("soft_bounce");
    expect(normalizeBrevoEvent("invalid_email")).toBe("invalid_email");
    expect(normalizeBrevoEvent("unsubscribed")).toBe("unsubscribed");
  });

  it("normalizza spazi, maiuscole e sinonimi", () => {
    expect(normalizeBrevoEvent("Hard Bounce")).toBe("hard_bounce");
    expect(normalizeBrevoEvent("Unsubscribe")).toBe("unsubscribed");
    expect(normalizeBrevoEvent("uniqueOpened")).toBe("opened");
    expect(normalizeBrevoEvent("request")).toBe("sent");
  });

  it("lascia intatti gli eventi sconosciuti e i valori vuoti", () => {
    expect(normalizeBrevoEvent("evento-strano")).toBe("evento-strano");
    expect(normalizeBrevoEvent("")).toBe("");
    expect(normalizeBrevoEvent(null)).toBe("");
    expect(normalizeBrevoEvent(undefined)).toBe("");
  });
});

describe("mergeBrevoEvents", () => {
  it("unice esistenti e richiesti senza duplicati", () => {
    const merged = mergeBrevoEvents(["delivered", "hardBounce"], ["hardBounce", "spam"]);
    expect(merged).toEqual(["delivered", "hardBounce", "spam"]);
  });

  it("non perde gli eventi già presenti", () => {
    expect(mergeBrevoEvents(["opened", "click"], [])).toEqual(["opened", "click"]);
  });

  it("gestisce liste mancanti e valori vuoti", () => {
    expect(mergeBrevoEvents(null, BREVO_TRANSACTIONAL_EVENTS)).toEqual(BREVO_TRANSACTIONAL_EVENTS);
    expect(mergeBrevoEvents(undefined, ["", "  ", "spam"])).toEqual(["spam"]);
  });
});

describe("URL del webhook", () => {
  const appUrl = "https://pedale.example.it";

  it("costruisce l'URL con il segreto e toglie gli slash finali", () => {
    expect(brevoWebhookUrl(`${appUrl}/`, "abc123")).toBe(`${appUrl}/api/webhooks/brevo?token=abc123`);
    expect(brevoWebhookUrl(appUrl, "abc123")).toBe(`${appUrl}/api/webhooks/brevo?token=abc123`);
  });

  it("estrae il token dall'URL", () => {
    expect(tokenFromWebhookUrl(`${appUrl}/api/webhooks/brevo?token=abc123`)).toBe("abc123");
    expect(tokenFromWebhookUrl(brevoWebhookUrl(appUrl, "xyz"))).toBe("xyz");
    expect(tokenFromWebhookUrl(`${appUrl}/api/webhooks/brevo`)).toBe("");
    expect(tokenFromWebhookUrl("non un url")).toBe("");
  });

  it("riconosce solo i webhook di questo sito", () => {
    expect(isOurBrevoWebhook(`${appUrl}/api/webhooks/brevo?token=abc`, appUrl)).toBe(true);
    expect(isOurBrevoWebhook(`${appUrl}/api/webhooks/brevo/`, appUrl)).toBe(true);
    expect(isOurBrevoWebhook("https://altro.example.it/api/webhooks/brevo?token=abc", appUrl)).toBe(false);
    expect(isOurBrevoWebhook(`${appUrl}/api/altro`, appUrl)).toBe(false);
    expect(isOurBrevoWebhook("", appUrl)).toBe(false);
    expect(isOurBrevoWebhook(`${appUrl}/api/webhooks/brevo`, "")).toBe(false);
  });
});
