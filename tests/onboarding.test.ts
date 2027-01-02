import {describe,expect,it} from "vitest";
import {cleanOnboardingProgress,onboardingProgress,visibleOnboardingFlows} from "../src/lib/onboarding";
describe("onboarding guidato",()=>{
 it("filtra flussi/passi per permessi",()=>{const f=visibleOnboardingFlows("staff",["members.read"]);expect(f.some(x=>x.id==="ruoli-permessi")).toBe(false);expect(f.find(x=>x.id==="soci-import-myacsi")?.steps.map(x=>x.id)).toEqual(["soci"]);});
 it("progresso e pulizia",()=>{const f=visibleOnboardingFlows("member")[0];expect(onboardingProgress(f,[f.steps[0].id,"x"]).completed).toBe(1);expect(cleanOnboardingProgress({socio:["profilo","x","profilo"],bad:["x"]}).socio).toEqual(["profilo"]);});
});
