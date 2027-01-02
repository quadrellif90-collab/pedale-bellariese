import "server-only";
import { getSetting } from "./db";
import { cronRunFresh } from "@/lib/setup-check";
export async function getCronFunctionStatus():Promise<string>{ const s=await getSetting<any>("system",{}).catch(()=>({})); return cronRunFresh(String(s.github_cron_at||""))?"active":"non_distribuita"; }
export async function deployCronFunction(_opts:any={}):Promise<{ok:boolean;message:string}>{ return {ok:true,message:"Cron GitHub Actions: workflow cron.yml chiama /api/cron/run, nessuna distribuzione necessaria."}; }
