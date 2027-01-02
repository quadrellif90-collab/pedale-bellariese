import {describe,it,expect} from "vitest";import {duplicateGroups} from "@/lib/duplicate-members";
describe("duplicati",()=>{it("raggruppa email/nome",()=>{expect(duplicateGroups([{id:"1",firstName:"Mario",lastName:"Rossi",email:"a@b.it"},{id:"2",firstName:"Mario",lastName:"Rossi",email:"a@b.it"},{id:"3",firstName:"Sara",lastName:"Bianchi"}]).length).toBe(1)})});
