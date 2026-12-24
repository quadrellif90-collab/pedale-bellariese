import { describe, expect, it } from "vitest";
import {
  addDays,
  ageFromBirthDate,
  diffDays,
  normalizeFiscalCode,
  parseDateFlexible,
  parseEuroToCents,
  renderMarkdown,
  slugify,
  todayInRome,
} from "../src/lib/utils";

describe("date", () => {
  it("addDays e diffDays", () => {
    expect(addDays("2026-02-27", 2)).toBe("2026-03-01");
    expect(diffDays("2026-06-01", "2026-06-15")).toBe(14);
  });
  it("parseDateFlexible accetta formati italiani e ISO", () => {
    expect(parseDateFlexible("15/06/1985")).toBe("1985-06-15");
    expect(parseDateFlexible("1985-06-15")).toBe("1985-06-15");
    expect(parseDateFlexible("non una data")).toBe("");
  });
  it("età corretta prima e dopo il compleanno", () => {
    expect(ageFromBirthDate("1990-06-15", "2026-06-14")).toBe(35);
    expect(ageFromBirthDate("1990-06-15", "2026-06-15")).toBe(36);
  });
  it("todayInRome restituisce YYYY-MM-DD", () => {
    expect(todayInRome(new Date("2026-01-01T00:30:00Z"))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("importi e testi", () => {
  it("parseEuroToCents", () => {
    expect(parseEuroToCents("12,50")).toBe(1250);
    expect(parseEuroToCents("1.234,56")).toBe(123456);
    expect(parseEuroToCents("0")).toBe(0);
  });
  it("slugify e codice fiscale", () => {
    expect(slugify("Giro delle Colline 2026!")).toBe("giro-delle-colline-2026");
    expect(normalizeFiscalCode(" rssmra85m01h294x ")).toBe("RSSMRA85M01H294X");
  });
});

describe("renderMarkdown sicuro", () => {
  it("esegue l'escape dell'HTML", () => {
    const html = renderMarkdown("<script>alert(1)</script>");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
  it("rende grassetto, elenchi e link sicuri", () => {
    const html = renderMarkdown("Ciao **soci**\n\n- uno\n- due\n\n[ sito ](https://example.com)");
    expect(html).toContain("<strong>soci</strong>");
    expect(html).toContain("<li>uno</li>");
    expect(html).toContain('href="https://example.com"');
  });
  it("scarta link javascript:", () => {
    const html = renderMarkdown("[clic](javascript:alert(1))");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("clic");
  });
});

describe("endpoint push pubblico", () => {
  it("accetta gli endpoint https dei servizi push", async () => {
    const { isPublicHttpsUrl } = await import("../src/lib/utils");
    expect(isPublicHttpsUrl("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isPublicHttpsUrl("https://web.push.apple.com/QFabc")).toBe(true);
    expect(isPublicHttpsUrl("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
  });

  it("rifiuta http, localhost, domini locali e indirizzi IP", async () => {
    const { isPublicHttpsUrl } = await import("../src/lib/utils");
    expect(isPublicHttpsUrl("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isPublicHttpsUrl("https://localhost/push")).toBe(false);
    expect(isPublicHttpsUrl("https://server.local/push")).toBe(false);
    expect(isPublicHttpsUrl("https://127.0.0.1/push")).toBe(false);
    expect(isPublicHttpsUrl("https://[::1]/push")).toBe(false);
    expect(isPublicHttpsUrl("non-un-url")).toBe(false);
    expect(isPublicHttpsUrl("")).toBe(false);
  });
});
