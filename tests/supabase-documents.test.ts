import { describe, expect, it, vi } from "vitest";

// server-only non disponibile in test: neutralizzato.
vi.mock("server-only", () => ({}));

import {
  __setSupabaseAdminForTest,
  applyFilters,
  normalizeValue,
  sbCreateDoc,
  sbGetDoc,
  sbListDocs,
  sbUpdateDoc,
  sortRows,
} from "../src/lib/supabase/documents";
import { dataBackend, authBackend } from "../src/lib/backend";

/** Mock minimale PostgREST: tabella in memoria. */
function mockClient() {
  const rows: Array<{ collection: string; id: string; data: any }> = [];
  const builder = () => {
    let mode = "select";
    let payload: any = null;
    const eqs: Array<[string, any]> = [];
    const b: any = {
      select: () => b,
      eq: (k: string, v: any) => { eqs.push([k, v]); return b; },
      upsert: (row: any) => { mode = "upsert"; payload = row; return b; },
      delete: () => { mode = "delete"; return b; },
      maybeSingle: async () => {
        const found = rows.find((r) => eqs.every(([k, v]) => (r as any)[k] === v));
        return { data: found || null, error: null };
      },
      then: (resolve: any) => {
        if (mode === "upsert") {
          const i = rows.findIndex((r) => r.collection === payload.collection && r.id === payload.id);
          if (i >= 0) rows[i] = payload; else rows.push(payload);
          return resolve({ data: null, error: null });
        }
        if (mode === "delete") {
          for (let i = rows.length - 1; i >= 0; i--) if (eqs.every(([k, v]) => (rows[i] as any)[k] === v)) rows.splice(i, 1);
          return resolve({ data: null, error: null });
        }
        return resolve({ data: rows.filter((r) => eqs.every(([k, v]) => (r as any)[k] === v)), error: null });
      },
    };
    return b;
  };
  return { client: { from: () => builder() } as any, rows };
}

describe("adapter documenti Supabase (mock)", () => {
  it("create/get/list con filtri e update merge", async () => {
    const { client } = mockClient();
    __setSupabaseAdminForTest(client);
    const id = await sbCreateDoc("members", { firstName: "Mario", status: "attivo", tags: ["a"] });
    await sbCreateDoc("members", { firstName: "Anna", status: "in_attesa" }, "m2");
    expect((await sbGetDoc("members", id))?.firstName).toBe("Mario");
    expect(await sbListDocs("members", [["status", "==", "attivo"]])).toHaveLength(1);
    expect(await sbListDocs("members", [["tags", "array-contains", "a"]])).toHaveLength(1);
    await sbUpdateDoc("members", id, { status: "sospeso", extra: { _methodName: "delete" } });
    const after = await sbGetDoc("members", id);
    expect(after?.status).toBe("sospeso");
    expect(after?.firstName).toBe("Mario");
    __setSupabaseAdminForTest(null);
  });
  it("normalizeValue: timestamp, increment, delete", () => {
    expect(normalizeValue({ _seconds: 0 })).toBe("1970-01-01T00:00:00.000Z");
    expect(normalizeValue({ _methodName: "increment", _operand: 2 }, 3)).toBe(5);
    expect(normalizeValue({ a: 1, b: { _methodName: "delete" } })).toEqual({ a: 1 });
  });
  it("filtri in/not-in e ordinamento", () => {
    const rows = [{ id: "1", n: 2 }, { id: "2", n: 5 }];
    expect(applyFilters(rows, [["n", "in", [5]]])).toHaveLength(1);
    expect(sortRows(rows, ["n", "desc"])[0].id).toBe("2");
  });
  it("flag default firestore/firebase", () => {
    expect(dataBackend()).toBe("firestore");
    expect(authBackend()).toBe("firebase");
  });
});
