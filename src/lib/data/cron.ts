import "server-only";
import { getSetting } from "./db";
import { cronRunFresh } from "@/lib/setup-check";
/** Stato onesto del cron GitHub Actions basato sull'ultimo ciclo registrato da /api/cron/run. */
export async function getCronFunctionStatus():Promise<string>{ const s=await getSetting<any>("system",{}).catch(()=>({})); const at=String(s.github_cron_at||""); return cronRunFresh(at)?"active":at?"stale":"never"; }
export async function deployCronFunction(_opts:any={}):Promise<{ok:boolean;message:string}>{ return {ok:true,message:"Cron GitHub Actions: workflow cron.yml chiama /api/cron/run, nessuna distribuzione necessaria."}; }
