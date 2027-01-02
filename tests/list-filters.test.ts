import {describe,it,expect} from "vitest";
import {matches,sortRows,param} from "@/lib/list-filters";
describe("list filters",()=>{
 it("ricerca accent-insensitive",()=>{expect(matches("citta","Città")).toBe(true);expect(matches("x","abc")).toBe(false)});
 it("sort numerico asc/desc",()=>{const r=[{n:2},{n:10},{n:1}];expect(sortRows(r,"n","asc",(x:any)=>x.n,["n"],"n").map((x:any)=>x.n)).toEqual([1,2,10]);expect(sortRows(r,"n","desc",(x:any)=>x.n,["n"],"n").map((x:any)=>x.n)).toEqual([10,2,1])});
 it("param",()=>{expect(param({q:" a "},"q")).toBe("a")});
});
