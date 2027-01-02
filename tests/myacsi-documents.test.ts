import {describe,it,expect} from "vitest";
import {validateMyAcsiPdf,myAcsiDocPatch} from "@/lib/myacsi-documents";
describe("documenti MyACSI",()=>{
 it("accetta PDF valido",()=>expect(validateMyAcsiPdf({name:"a.pdf",type:"application/pdf",size:10,bytes:new Uint8Array([0x25,0x50,0x44,0x46])}).ok).toBe(true));
 it("rifiuta non PDF e troppo grande",()=>{expect(validateMyAcsiPdf({name:"a.txt",size:10}).ok).toBe(false);expect(validateMyAcsiPdf({name:"a.pdf",size:31*1024*1024}).error).toContain("limite è 30 MB");expect(validateMyAcsiPdf({name:"a.pdf",type:"application/pdf",size:20*1024*1024}).ok).toBe(true)});
 it("patch archiviato",()=>expect(myAcsiDocPatch("f","a.pdf",10,"u","2027-01-02").status).toBe("archiviato"));
});
