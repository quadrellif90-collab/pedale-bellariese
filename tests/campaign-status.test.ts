import { describe, expect, it } from "vitest";
import {
  canCancelScheduledMessage,
  isCancelledMessage,
  isScheduledMessage,
  isScheduledMessageDue,
} from "../src/lib/campaign-status";

const DUE_ISO = "2026-12-28T10:00:00.000Z";

describe("stato comunicazioni programmate", () => {
  it("riconosce lo stato programmata e annullata", () => {
    expect(isScheduledMessage({ status: "programmata" })).toBe(true);
    expect(isScheduledMessage({ status: " Programmata " })).toBe(true);
    expect(isScheduledMessage({ status: "inviata" })).toBe(false);
    expect(isScheduledMessage({ status: "in_invio" })).toBe(false);
    expect(isScheduledMessage({ status: "annullata" })).toBe(false);
    expect(isScheduledMessage(null)).toBe(false);
    expect(isCancelledMessage({ status: "annullata" })).toBe(true);
    expect(isCancelledMessage({ status: " ANNULLATA " })).toBe(true);
    expect(isCancelledMessage({ status: "programmata" })).toBe(false);
    expect(isCancelledMessage({})).toBe(false);
  });

  it("permette di annullare solo le comunicazioni programmate", () => {
    expect(canCancelScheduledMessage({ status: "programmata", scheduledAt: DUE_ISO })).toBe(true);
    expect(canCancelScheduledMessage({ status: "programmata" })).toBe(true);
    expect(canCancelScheduledMessage({ status: "inviata" })).toBe(false);
    expect(canCancelScheduledMessage({ status: "in_invio" })).toBe(false);
    expect(canCancelScheduledMessage({ status: "bozza" })).toBe(false);
    expect(canCancelScheduledMessage({ status: "annullata", cancelledAt: DUE_ISO })).toBe(false);
    expect(canCancelScheduledMessage(null)).toBe(false);
  });

  it("rilascia solo le programmate alla data prevista e non annullate", () => {
    const now = Date.parse("2026-12-28T10:05:00.000Z");
    expect(isScheduledMessageDue({ status: "programmata", scheduledAt: DUE_ISO }, now)).toBe(true);
    expect(isScheduledMessageDue({ status: "programmata", scheduledAt: DUE_ISO }, Date.parse(DUE_ISO))).toBe(true);
    expect(isScheduledMessageDue({ status: "programmata", scheduledAt: DUE_ISO }, new Date("2026-12-28T09:59:00.000Z"))).toBe(false);
    expect(isScheduledMessageDue({ status: "programmata", scheduledAt: DUE_ISO }, "2026-12-28T10:05:00.000Z")).toBe(true);
    expect(isScheduledMessageDue({ status: "annullata", scheduledAt: DUE_ISO }, now)).toBe(false);
    expect(isScheduledMessageDue({ status: "inviata", scheduledAt: DUE_ISO }, now)).toBe(false);
    expect(isScheduledMessageDue({ status: "programmata" }, now)).toBe(false);
    expect(isScheduledMessageDue({ status: "programmata", scheduledAt: "non-valida" }, now)).toBe(false);
    expect(isScheduledMessageDue(null, now)).toBe(false);
  });
});
