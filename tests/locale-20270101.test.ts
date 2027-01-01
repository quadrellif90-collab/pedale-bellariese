import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parseHistoricalClothingOrders } from "@/lib/historical-clothing-orders";
import { resolveRolePermissions, sessionHasPermission } from "@/lib/role-permissions";
import { cachedContent, resetContentCache } from "@/lib/content-cache";
import { __setSupabaseAdminForTest, sbApplyOps, sbCreateDoc } from "@/lib/supabase/documents";

describe("ordini storici vestiario (sintetici)", () => {
  it("oggetti, testo delimitato e libero con totali/articoli", () => {
    const p = parseHistoricalClothingOrders([
      { socio: "Mario Esempio", articolo: "Maglia Ufficiale Estiva Nera", taglia: "M", quantita: 2, prezzo: "45,00" },
      "Anna Esempio | Calzino Sartoria Bianco | L-XL | 3 | 10,00 |",
      "Socio: Mario Esempio Maglia Ufficiale Estiva Nera L x1 45,00 € variazione +2 cm",
      "riga rotta",
    ], ["Maglia Ufficiale Estiva Nera"]);
    expect(p.errors).toHaveLength(1);
    expect(p.totalItems).toBe(6);
    expect(p.totalCents).toBe(2*4500 + 3*1000 + 5000);
    expect(p.byArticleSize.find(a=>a.size==="M")?.qty).toBe(2);
    expect(p.members.find(m=>m.member==="Mario Esempio")?.items).toBe(3);
  });
});
describe("multi-ruolo", () => {
  it("unione permessi e negazioni", () => {
    const r = resolveRolePermissions({ roles: ["vestiario","eventi"], bootstrapExpected: true });
    expect(r.permissions).toContain("clothing.manage");
    expect(r.permissions).toContain("events.manage");
    expect(r.permissions).not.toContain("myacsi.manage");
    expect(sessionHasPermission({ permissions: r.permissions }, "settings.manage")).toBe(false);
    expect(sessionHasPermission({ permissions: r.permissions, permissionsError: "x" }, "clothing.manage")).toBe(false);
  });
});
describe("cache stale-if-error", () => {
  it("serve copia scaduta se backend giu", async () => {
    resetContentCache(); vi.useFakeTimers(); vi.setSystemTime(0);
    expect(await cachedContent("k",{ttlSeconds:1},async()=>"ok")).toBe("ok");
    vi.setSystemTime(5000);
    expect(await cachedContent("k",{ttlSeconds:1},async()=>{throw new Error("quota")})).toBe("ok");
    vi.useRealTimers(); resetContentCache();
  });
});
describe("RPC transazioni Supabase (mock)", () => {
  it("una sola rpc con guard versione", async () => {
    const rows:any[]=[]; const rpcCalls:any[]=[];
    const builder=()=>{let eqs:any[]=[];let mode="select";let payload:any;
      const b:any={select:()=>b,eq:(k:string,v:any)=>{eqs.push([k,v]);return b;},
      upsert:(r:any)=>{mode="upsert";payload=r;return b;},
      maybeSingle:async()=>({data:rows.find(r=>eqs.every(([k,v])=>r[k]===v))||null,error:null}),
      then:(res:any)=>{if(mode==="upsert"){rows.push(payload);}return res({data:null,error:null});}};return b;};
    __setSupabaseAdminForTest({from:()=>builder(),rpc:async(name:string,args:any)=>{rpcCalls.push([name,args]);return{data:args.ops.length,error:null};}} as any);
    await sbCreateDoc("payments",{amount:10},"p1");
    const n=await sbApplyOps([{op:"update",collection:"payments",id:"p1",data:{amount:{_methodName:"increment",_operand:5}}},{op:"create",collection:"receipts",id:"r1",data:{n:1}}]);
    expect(n).toBe(2); expect(rpcCalls).toHaveLength(1); expect(rpcCalls[0][0]).toBe("documents_apply_ops");
    expect(rpcCalls[0][1].ops[0].data.amount).toBe(15);
    expect(rpcCalls[0][1].ops[0].guardUpdatedAt).toBeTruthy();
    __setSupabaseAdminForTest(null);
  });
});
