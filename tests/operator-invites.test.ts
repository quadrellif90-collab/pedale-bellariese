import { describe, expect, it } from "vitest";
import {
  checkOperatorInvite,
  defaultOperatorInviteExpiry,
  isOperatorInviteExpired,
  operatorInviteDisplayStatus,
  operatorInviteDisplayStatusLabel,
  operatorInviteErrorMessage,
  parseOperatorInviteToken,
  signOperatorInviteToken,
  validateOperatorInviteExpiry,
  verifyOperatorInviteToken,
} from "../src/lib/operator-invites";
import { hmacToken } from "../src/lib/utils";

const SECRET = "email_test_secret";
const INVITE = {
  id: "inv123",
  email: "operatore@example.it",
  roleId: "segreteria",
  expiresOn: "2026-12-31",
};

describe("inviti operatori da link firmato monouso", () => {
  it("calcola la scadenza predefinita e valida le date", () => {
    expect(defaultOperatorInviteExpiry("2026-12-28")).toBe("2027-01-04");
    expect(validateOperatorInviteExpiry("2026-12-28", "2026-12-28")).toEqual({
      ok: true,
      expiresOn: "2026-12-28",
    });
    expect(validateOperatorInviteExpiry("2026-12-31", "2026-12-28")).toEqual({
      ok: true,
      expiresOn: "2026-12-31",
    });
    expect(validateOperatorInviteExpiry("2026-12-27", "2026-12-28")).toEqual({
      ok: false,
      error: "La scadenza dell'invito non può essere nel passato.",
    });
    expect(validateOperatorInviteExpiry("2026-02-30", "2026-12-28")).toEqual({
      ok: false,
      error: "Inserisci una scadenza valida per l'invito.",
    });
    expect(validateOperatorInviteExpiry("", "2026-12-28").ok).toBe(false);
  });

  it("firma il token con id, scadenza e MAC e lo verifica", () => {
    const token = signOperatorInviteToken(INVITE, SECRET);
    expect(token).toMatch(/^inv123\.2026-12-31\.[a-f0-9]{64}$/);
    const parsed = parseOperatorInviteToken(token);
    expect(parsed).toMatchObject({ id: "inv123", expiresOn: "2026-12-31" });
    expect(verifyOperatorInviteToken(token, INVITE, SECRET)).toBe(true);
    expect(verifyOperatorInviteToken(token, INVITE, "altro_segreto")).toBe(false);
    expect(verifyOperatorInviteToken(token, { ...INVITE, email: "altro@example.it" }, SECRET)).toBe(false);
    expect(verifyOperatorInviteToken(token, { ...INVITE, roleId: "admin" }, SECRET)).toBe(false);
    expect(verifyOperatorInviteToken(token, { ...INVITE, expiresOn: "2027-01-01" }, SECRET)).toBe(false);
    const tamperedMac = token.slice(0, -1) + (token.endsWith("0") ? "1" : "0");
    expect(verifyOperatorInviteToken(tamperedMac, INVITE, SECRET)).toBe(false);
  });

  it("rifiuta token malformati o con parti manomesse", () => {
    expect(parseOperatorInviteToken("")).toBeNull();
    expect(parseOperatorInviteToken("solo-id")).toBeNull();
    expect(parseOperatorInviteToken("inv123.non-data." + "a".repeat(64))).toBeNull();
    expect(parseOperatorInviteToken("inv123.2026-12-31.corto")).toBeNull();
    expect(parseOperatorInviteToken("../inv123.2026-12-31." + "a".repeat(64))).toBeNull();
    const token = signOperatorInviteToken(INVITE, SECRET);
    expect(verifyOperatorInviteToken(token.replace("inv123", "inv999"), INVITE, SECRET)).toBe(false);
    expect(verifyOperatorInviteToken(token.replace("2026-12-31", "2027-12-31"), INVITE, SECRET)).toBe(false);
  });

  it("controlla lo stato dell'invito: valido, scaduto, usato o non valido", () => {
    const token = signOperatorInviteToken(INVITE, SECRET);
    const pending = { ...INVITE, status: "in_attesa" };
    expect(checkOperatorInvite({ invite: pending, token, secret: SECRET, today: "2026-12-28" })).toBe("valid");
    expect(checkOperatorInvite({ invite: pending, token, secret: SECRET, today: "2026-12-31" })).toBe("valid");
    expect(checkOperatorInvite({ invite: pending, token, secret: SECRET, today: "2027-01-01" })).toBe("expired");
    expect(
      checkOperatorInvite({ invite: { ...pending, status: "usato" }, token, secret: SECRET, today: "2026-12-28" }),
    ).toBe("used");
    expect(
      checkOperatorInvite({ invite: { ...pending, status: "usato" }, token, secret: SECRET, today: "2027-01-01" }),
    ).toBe("used");
    expect(checkOperatorInvite({ invite: null, token, secret: SECRET, today: "2026-12-28" })).toBe("invalid");
    expect(checkOperatorInvite({ invite: pending, token: "manomesso", secret: SECRET, today: "2026-12-28" })).toBe("invalid");
    expect(checkOperatorInvite({ invite: pending, token, secret: "altro", today: "2026-12-28" })).toBe("invalid");
    expect(
      checkOperatorInvite({ invite: { ...pending, status: "sconosciuto" }, token, secret: SECRET, today: "2026-12-28" }),
    ).toBe("invalid");
    expect(
      checkOperatorInvite({ invite: { ...pending, status: "annullato" }, token, secret: SECRET, today: "2026-12-28" }),
    ).toBe("invalid");
  });

  it("calcola lo stato mostrato nell'elenco e la scadenza", () => {
    expect(isOperatorInviteExpired("2026-12-31", "2026-12-31")).toBe(false);
    expect(isOperatorInviteExpired("2026-12-31", "2027-01-01")).toBe(true);
    expect(isOperatorInviteExpired("2026-12-30", "2026-12-31")).toBe(true);
    expect(isOperatorInviteExpired("non-valida", "2026-12-31")).toBe(true);
    expect(isOperatorInviteExpired("", "2026-12-31")).toBe(true);

    expect(operatorInviteDisplayStatus({ status: "in_attesa", expiresOn: "2026-12-31" }, "2026-12-28")).toBe("in_attesa");
    expect(operatorInviteDisplayStatus({ status: "in_attesa", expiresOn: "2026-12-28" }, "2026-12-28")).toBe("in_attesa");
    expect(operatorInviteDisplayStatus({ status: "in_attesa", expiresOn: "2026-12-27" }, "2026-12-28")).toBe("scaduto");
    expect(operatorInviteDisplayStatus({ status: "usato", expiresOn: "2026-12-31" }, "2026-12-28")).toBe("usato");
    expect(operatorInviteDisplayStatus({ status: "usato", expiresOn: "2026-12-27" }, "2026-12-28")).toBe("usato");
    expect(operatorInviteDisplayStatus({ status: "annullato", expiresOn: "2026-12-31" }, "2026-12-28")).toBe("annullato");
    expect(operatorInviteDisplayStatus({ status: "", expiresOn: "2026-12-31" }, "2026-12-28")).toBe("scaduto");
    expect(operatorInviteDisplayStatus(null, "2026-12-28")).toBe("scaduto");

    expect(operatorInviteDisplayStatusLabel("in_attesa")).toBe("In attesa");
    expect(operatorInviteDisplayStatusLabel("usato")).toBe("Usato");
    expect(operatorInviteDisplayStatusLabel("scaduto")).toBe("Scaduto");
    expect(operatorInviteDisplayStatusLabel("annullato")).toBe("Annullato");
  });

  it("compone messaggi chiari per scaduto, usato e non valido", () => {
    expect(operatorInviteErrorMessage("expired")).toMatch(/scaduto/i);
    expect(operatorInviteErrorMessage("used")).toMatch(/utilizzato/i);
    expect(operatorInviteErrorMessage("invalid")).toMatch(/non è valido/i);
  });
});

import { cleanInviteRoleIds, cleanPermissionOverrides, effectiveInvitePermissions, inviteGrantAllowed } from "../src/lib/operator-invites";
describe("inviti multi-ruolo e override",()=>{
 it("token legato a ruoli, override e socio",()=>{
  const invite={id:"inv9",email:"a@example.it",roleIds:["vestiario","eventi"],permissionOverrides:{grant:["audit.read"],deny:["payments.manage"]},memberId:"m1",expiresOn:"2027-01-31",status:"in_attesa"};
  const token=signOperatorInviteToken(invite,SECRET);
  expect(checkOperatorInvite({invite,token,secret:SECRET,today:"2027-01-02"})).toBe("valid");
  expect(checkOperatorInvite({invite:{...invite,roleIds:["admin"]},token,secret:SECRET,today:"2027-01-02"})).toBe("invalid");
  expect(checkOperatorInvite({invite:{...invite,permissionOverrides:{grant:["users.manage"],deny:[]}},token,secret:SECRET,today:"2027-01-02"})).toBe("invalid");
  expect(checkOperatorInvite({invite:{...invite,status:"annullato"},token,secret:SECRET,today:"2027-01-02"})).toBe("invalid");
 });
 it("permessi effettivi deny vince e anti-escalation",()=>{
  expect(cleanInviteRoleIds({roleId:"eventi",roleIds:["vestiario","eventi","eventi"]})).toEqual(["eventi","vestiario"]);
  expect(cleanPermissionOverrides({grant:["audit.read","x"],deny:["audit.read"]},["audit.read"])).toEqual({grant:[],deny:["audit.read"]});
  const eff=effectiveInvitePermissions({vestiario:["admin.access","clothing.manage","payments.manage"]},["vestiario"],{grant:["audit.read"],deny:["payments.manage"]},["admin.access","clothing.manage","payments.manage","audit.read","users.manage"]);
  expect(eff).toEqual(["admin.access","audit.read","clothing.manage"]);
  expect(inviteGrantAllowed({inviterIsAdmin:false,inviterPermissions:eff,roleIds:["vestiario"],effectivePermissions:eff})).toBe(true);
  expect(inviteGrantAllowed({inviterIsAdmin:false,inviterPermissions:eff,roleIds:["admin"],effectivePermissions:eff})).toBe(false);
  expect(inviteGrantAllowed({inviterIsAdmin:false,inviterPermissions:eff,roleIds:["vestiario"],effectivePermissions:[...eff,"users.manage"]})).toBe(false);
  expect(inviteGrantAllowed({inviterIsAdmin:true,inviterPermissions:[],roleIds:["admin"],effectivePermissions:eff})).toBe(true);
 });
});

describe("compatibilità inviti legacy",()=>{it("accetta token singolo ruolo precedente senza indebolire manomissioni",()=>{const invite={id:"legacy1",email:"legacy@example.it",roleId:"segreteria",expiresOn:"2027-01-31",status:"in_attesa"};const token=`legacy1.2027-01-31.${hmacToken("invito|legacy1|legacy@example.it|segreteria|2027-01-31",SECRET)}`;expect(checkOperatorInvite({invite,token,secret:SECRET,today:"2027-01-02"})).toBe("valid");expect(checkOperatorInvite({invite:{...invite,roleId:"admin"},token,secret:SECRET,today:"2027-01-02"})).toBe("invalid");});});
