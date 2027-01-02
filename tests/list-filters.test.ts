import {describe,it,expect} from "vitest";
import {matches,sortRows,param} from "@/lib/list-filters";
describe("list filters",()=>{
 it("ricerca accent-insensitive",()=>{expect(matches("citta","Città")).toBe(true);expect(matches("x","abc")).toBe(false)});
 it("sort numerico asc/desc",()=>{const r=[{n:2},{n:10},{n:1}];expect(sortRows(r,"n","asc",(x:any)=>x.n,["n"],"n").map((x:any)=>x.n)).toEqual([1,2,10]);expect(sortRows(r,"n","desc",(x:any)=>x.n,["n"],"n").map((x:any)=>x.n)).toEqual([10,2,1])});
 it("param",()=>{expect(param({q:" a "},"q")).toBe("a")});
});
import {readFileSync} from "node:fs";
describe("copertura filtri liste",()=>{
 it("toolbar/sort nelle liste principali",()=>{
  const pages=["src/app/(sito)/eventi/page.tsx","src/app/(sito)/news/page.tsx","src/app/(sito)/vestiario/page.tsx","src/app/(sito)/mappa/page.tsx","src/app/area/vestiario/page.tsx","src/app/area/eventi/page.tsx","src/app/area/comunicazioni/page.tsx","src/app/gestione/utenti/page.tsx","src/app/gestione/audit/page.tsx","src/app/gestione/importa/page.tsx","src/app/gestione/verbali/page.tsx","src/app/gestione/messaggi/page.tsx","src/app/gestione/sponsor/page.tsx","src/app/gestione/vestiario/page.tsx"];
  for(const p of pages){const s=readFileSync(p,"utf8");expect(s,p).toMatch(/ListToolbar|name="sort"/);expect(s,p).toContain("sortRows");}
 });
});
