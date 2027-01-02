import { describe, expect, it } from "vitest";
import { ADMIN_NAV, visibleAdminNav } from "../src/lib/admin-nav";
import { previewRole } from "../src/lib/role-preview";
import { ROLE_PRESETS } from "../src/lib/permissions";
import { joinLoadErrors, loadOrError } from "../src/lib/load-or-error";
import { pageParam, paginate } from "../src/lib/list-filters";
import {
  formatDeadlines,
  formatOwnOrders,
  formatUpcomingEvents,
  isSlashCommand,
  parseTelegramCommand,
  telegramHelpText,
} from "../src/lib/telegram-commands";

describe("anteprima cosa vede il ruolo", () => {
  it("menu condiviso: ogni permesso del menu esiste e le voci senza permesso sono Dashboard/Onboarding/MFA", () => {
    const senzaPermesso = ADMIN_NAV.filter((item) => !item.perm).map((item) => item.label);
    expect(senzaPermesso).toEqual(["Dashboard", "Onboarding guidato", "Sicurezza MFA"]);
    expect(new Set(ADMIN_NAV.map((item) => item.href)).size).toBe(ADMIN_NAV.length);
  });

  it("preset vestiario vede solo le sue sezioni", () => {
    const preset = ROLE_PRESETS.find((r) => r.slug === "vestiario")!;
    const preview = previewRole(preset.permissions);
    expect(preview.canEnterAdmin).toBe(true);
    expect(preview.visible.map((i) => i.label)).toEqual([
      "Dashboard",
      "Onboarding guidato",
      "Soci",
      "Pagamenti",
      "Vestiario",
      "Verbali",
      "Sicurezza MFA",
    ]);
    expect(preview.hidden.map((i) => i.label)).toContain("Utenti e ruoli");
    expect(preview.hidden.map((i) => i.label)).toContain("MyACSI");
    expect(preview.warnings.join(" ")).toContain("registrare pagamenti");
  });

  it("atleta senza permessi non entra in gestione", () => {
    const preview = previewRole([]);
    expect(preview.canEnterAdmin).toBe(false);
    expect(preview.visible).toEqual([]);
    expect(preview.warnings.join(" ")).toContain("area socio");
  });

  it("permessi senza admin.access restano inerti e vengono segnalati", () => {
    const preview = previewRole(["clothing.manage", "members.read"]);
    expect(preview.canEnterAdmin).toBe(false);
    expect(preview.visible).toEqual([]);
    expect(preview.warnings.join(" ")).toContain("Accesso alla gestione");
    expect(preview.warnings.join(" ")).toContain("si sommano");
  });

  it("admin vede tutto; permessi sconosciuti e duplicati ignorati", () => {
    const preview = previewRole(["users.manage", "users.manage", "permesso.inventato"], { slug: "admin" });
    expect(preview.visible).toHaveLength(ADMIN_NAV.length);
    expect(preview.hidden).toEqual([]);
    const custom = previewRole(["admin.access", "permesso.inventato", "admin.access"]);
    expect(custom.permissions).toEqual(["admin.access"]);
    expect(custom.visible.map((i) => i.label)).toEqual(["Dashboard", "Onboarding guidato", "Sicurezza MFA"]);
    expect(custom.warnings.join(" ")).toContain("solo Dashboard");
  });

  it("visibleAdminNav è fail-closed senza admin.access", () => {
    expect(visibleAdminNav(["members.read"])).toEqual([]);
    expect(visibleAdminNav(["admin.access", "members.read"]).map((i) => i.href)).toContain("/gestione/soci");
  });
});

describe("loadOrError", () => {
  it("restituisce i dati senza errore", async () => {
    await expect(loadOrError(async () => [1, 2], [] as number[])).resolves.toEqual({ data: [1, 2], error: "" });
  });
  it("in errore restituisce il ripiego e il messaggio, non un vuoto silenzioso", async () => {
    const result = await loadOrError(async () => {
      throw new Error("database irraggiungibile");
    }, [] as number[]);
    expect(result.data).toEqual([]);
    expect(result.error).toBe("database irraggiungibile");
  });
  it("unisce e deduplica gli errori", () => {
    expect(joinLoadErrors("", "a", "a", null, " b ")).toBe("a · b");
    expect(joinLoadErrors()).toBe("");
  });
});

describe("paginazione liste", () => {
  const rows = Array.from({ length: 120 }, (_, i) => i + 1);
  it("pagina centrale e conteggi", () => {
    const page = paginate(rows, 2, 50);
    expect(page.rows[0]).toBe(51);
    expect(page.rows).toHaveLength(50);
    expect(page).toMatchObject({ page: 2, totalPages: 3, total: 120, from: 51, to: 100 });
  });
  it("ultima pagina parziale e pagina fuori range riportata indietro", () => {
    expect(paginate(rows, 3, 50).rows).toHaveLength(20);
    expect(paginate(rows, 99, 50).page).toBe(3);
    expect(paginate(rows, 0, 50).page).toBe(1);
    expect(paginate([], 5, 50)).toMatchObject({ page: 1, totalPages: 1, from: 0, to: 0, rows: [] });
  });
  it("nessuna riga persa tra le pagine", () => {
    const all = [1, 2, 3].flatMap((p) => paginate(rows, p, 50).rows);
    expect(all).toEqual(rows);
  });
  it("parametro pagina dai searchParams", () => {
    expect(pageParam({ pagina: "3" })).toBe(3);
    expect(pageParam({ pagina: "abc" })).toBe(1);
    expect(pageParam({})).toBe(1);
    expect(pageParam({ pagina: "-2" })).toBe(1);
  });
});

describe("comandi Telegram in sola lettura", () => {
  it("riconosce comandi, alias e suffisso bot; ignora testo libero", () => {
    expect(parseTelegramCommand("/uscite")).toBe("uscite");
    expect(parseTelegramCommand("/ordini@pedalebellariese_bot")).toBe("ordini");
    expect(parseTelegramCommand("/scadenze grazie")).toBe("scadenze");
    expect(parseTelegramCommand("/aiuto")).toBe("aiuto");
    expect(parseTelegramCommand("ciao")).toBeNull();
    expect(parseTelegramCommand("/cancella tutto")).toBeNull();
    expect(isSlashCommand("/cancella")).toBe(true);
    expect(isSlashCommand("ciao")).toBe(false);
  });

  it("/uscite mostra solo eventi pubblicati futuri, max 5 in ordine", () => {
    const events = [
      { title: "Bozza", status: "draft", startAt: "2027-01-10T08:00:00.000Z" },
      { title: "Passata", status: "published", startAt: "2026-12-20T08:00:00.000Z" },
      { title: "Giro lungo", status: "published", startAt: "2027-01-17T08:00:00.000Z", locationName: "Piazza" },
      { title: "Uscita sociale", status: "published", startAt: "2027-01-10T08:00:00.000Z" },
    ];
    const text = formatUpcomingEvents(events, "2027-01-02");
    expect(text).toContain("Uscita sociale");
    expect(text).toContain("Giro lungo");
    expect(text).not.toContain("Bozza");
    expect(text).not.toContain("Passata");
    expect(text.indexOf("Uscita sociale")).toBeLessThan(text.indexOf("Giro lungo"));
    expect(formatUpcomingEvents([], "2027-01-02")).toContain("Nessuna uscita");
  });

  it("/scadenze usa certificato più recente e tesseramento corrente", () => {
    const text = formatDeadlines({
      today: "2027-01-02",
      certificates: [
        { expiresOn: "2026-06-01", reviewStatus: "approvato" },
        { expiresOn: "2027-06-01", reviewStatus: "approvato" },
      ],
      memberships: [
        { seasonYear: 2026, status: "scaduta" },
        { seasonYear: 2027, status: "attiva" },
      ],
    });
    expect(text).toContain("Valido");
    expect(text).toContain("01/06/2027");
    expect(text).toContain("Tesseramento 2027: Attiva");
    const empty = formatDeadlines({ today: "2027-01-02", certificates: [], memberships: [] });
    expect(empty).toContain("nessun certificato");
    expect(empty).toContain("nessun tesseramento");
  });

  it("/ordini esclude annullati e mostra stato e totale propri", () => {
    const text = formatOwnOrders([
      { status: "annullato", totalCents: 5000, createdAt: "2027-01-01T10:00:00.000Z" },
      { status: "pronto_ritiro", totalCents: 12345, createdAt: "2026-12-01T10:00:00.000Z" },
    ]);
    expect(text).toContain("Pronto per il ritiro");
    expect(text).toContain("123,45 €");
    expect(text).not.toContain("Annullato");
    expect(formatOwnOrders([])).toContain("Non hai ordini");
  });

  it("/aiuto elenca i comandi e avvisa se non collegato", () => {
    expect(telegramHelpText(true)).toContain("/uscite");
    expect(telegramHelpText(false)).toContain("non è ancora collegato");
    expect(telegramHelpText(true)).not.toContain("non è ancora collegato");
  });
});
