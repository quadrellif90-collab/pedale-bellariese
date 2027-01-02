import { NextResponse } from "next/server";
import { getStorageConfiguration } from "@/lib/storage-config";
import { dataBackend } from "@/lib/backend";
import { getDoc } from "@/lib/data/db";
export const dynamic="force-dynamic";
export async function GET(){ const storage=getStorageConfiguration(); const backend=dataBackend(); const backendConfigured=backend==="demo"||Boolean(process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY); const database=backend==="demo"?"demo":backendConfigured?await Promise.race([getDoc("settings","system").then(()=>"ok" as const),new Promise<"errore">(r=>setTimeout(()=>r("errore"),3000))]).catch(()=>"errore" as const):"non-configurato"; return NextResponse.json({ok:true,backendConfigured,storageConfigured:Boolean(storage.config),storageMissing:storage.missing,components:{dataBackend:backend,database,storage:storage.config?"ok":"non-configurato"},service:"pedale-bellariese",at:new Date().toISOString()}); }
