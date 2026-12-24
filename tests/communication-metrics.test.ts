import { describe, expect, it } from "vitest";
import {
  deliveryEngagementPatch,
  emptyMessageStats,
  engagementEventKind,
  engagementPercent,
  messageStatsFromDeliveries,
} from "../src/lib/communication-metrics";

const NOW = "2026-12-24T10:00:00.000Z";

describe("eventi di apertura e click", () => {
  it("riconosce le varianti dei provider", () => {
    expect(engagementEventKind("open")).toBe("opened");
    expect(engagementEventKind("opened")).toBe("opened");
    expect(engagementEventKind("uniqueOpened")).toBe("opened");
    expect(engagementEventKind("click")).toBe("clicked");
    expect(engagementEventKind("clicked")).toBe("clicked");
    expect(engagementEventKind("delivered")).toBe("");
    expect(engagementEventKind("")).toBe("");
    expect(engagementEventKind(null)).toBe("");
  });

  it("registra la prima apertura e conta le successive senza cambiare data", () => {
    const first = deliveryEngagementPatch({}, "opened", NOW);
    expect(first).toEqual({ openedAt: NOW, openCount: 1 });
    const second = deliveryEngagementPatch({ openedAt: NOW, openCount: 1 }, "open", "2026-12-24T11:00:00.000Z");
    expect(second).toEqual({ openedAt: NOW, openCount: 2 });
  });

  it("registra click e contatori anche da campi legacy", () => {
    const first = deliveryEngagementPatch({ clicked_at: "2026-12-24T09:00:00.000Z", click_count: 2 }, "click", NOW);
    expect(first).toEqual({ clickedAt: "2026-12-24T09:00:00.000Z", clickCount: 3 });
    expect(deliveryEngagementPatch({}, "clicked", NOW)).toEqual({ clickedAt: NOW, clickCount: 1 });
  });

  it("ignora eventi che non sono aperture o click", () => {
    expect(deliveryEngagementPatch({}, "delivered", NOW)).toBeNull();
  });
});

describe("percentuali di engagement", () => {
  it("calcola la percentuale intera con protezione dallo zero", () => {
    expect(engagementPercent(0, 0)).toBe(0);
    expect(engagementPercent(3, 0)).toBe(0);
    expect(engagementPercent(1, 3)).toBe(33);
    expect(engagementPercent(2, 3)).toBe(67);
    expect(engagementPercent(12, 10)).toBe(100);
  });
});

describe("aggregazione nelle statistiche del messaggio", () => {
  it("conta stati, email inviate, aperture e click unici con le percentuali", () => {
    const rows = [
      { channel: "email", status: "inviata", openedAt: NOW, openCount: 2 },
      { channel: "email", status: "inviata", openedAt: NOW, clickedAt: NOW, openCount: 1, clickCount: 3 },
      { channel: "email", status: "inviata", openCount: 1 },
      { channel: "email", status: "inviata" },
      { channel: "inapp", status: "inviata", openedAt: NOW },
      { channel: "email", status: "in_coda" },
      { channel: "email", status: "in_corso" },
      { channel: "email", status: "fallita" },
      { channel: "telegram", status: "saltata" },
    ];
    const stats = messageStatsFromDeliveries(rows);
    expect(stats).toEqual({
      total: 9,
      queued: 2,
      sent: 5,
      failed: 1,
      skipped: 1,
      emailSent: 4,
      opened: 3,
      clicked: 1,
      openRate: 75,
      clickRate: 25,
    });
  });

  it("con liste vuote restituisce zeri", () => {
    expect(messageStatsFromDeliveries([])).toEqual(emptyMessageStats());
    expect(messageStatsFromDeliveries(null as any)).toEqual(emptyMessageStats());
  });
});
