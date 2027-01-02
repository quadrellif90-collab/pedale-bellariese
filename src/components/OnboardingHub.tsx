import Link from "next/link";
import { Badge, Notice, PageHeader } from "@/components/ui";
import { onboardingProgress, visibleOnboardingFlows } from "@/lib/onboarding";
import { saveOnboardingProgressAction } from "@/app/actions";
import { COLLECTIONS, getDoc } from "@/lib/data";
import { SocialFollowCard } from "@/components/SocialFollowCard";
import { getSiteSettings } from "@/lib/content";
import { allSocialFollowsComplete } from "@/lib/social-follow";
export async function OnboardingHub({session,audience,back}:{session:any;audience:"staff"|"member";back:string}){
 const user:any=await getDoc(COLLECTIONS.users,session.uid).catch(()=>null);
 const progress=user?.onboardingProgress||{};
 const flows=visibleOnboardingFlows(audience,session.permissions||[],session.isAdmin); const settings=audience==="member"?await getSiteSettings():null; const socialComplete=audience==="member"&&allSocialFollowsComplete(session.member?.socialFollows);
 return <div><PageHeader kicker="Onboarding guidato" title="Impara facendo, un passo alla volta." intro="Wizard per ogni flusso principale: apri un percorso, segui i passi collegati alle pagine reali e segna completato. Progressi salvati sul tuo account e riprendibili."/>
 {flows.some(f=>onboardingProgress(f,progress[f.id]||[]).percent<100)?<Notice tone="info" className="mb-6">Hai percorsi da completare: parti dal primo passo non segnato.</Notice>:<Notice tone="ok" className="mb-6">Onboarding completato.</Notice>}
 {audience==="member"&&settings&&!socialComplete?<div className="mb-6"><SocialFollowCard member={session.member} facebook={settings.facebook} instagram={settings.instagram} back="/area/onboarding#social" compact/></div>:null}
 <div className="grid gap-4">{flows.map((flow,index)=>{const done=progress[flow.id]||[];const p=onboardingProgress(flow,done);return <details key={flow.id} className="card" open={index===0&&p.percent<100}><summary className="cursor-pointer list-none"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="panel-title">{flow.title}</h2><p className="mt-1 text-sm text-nero/65">{flow.description}</p></div><Badge tone={p.percent===100?"ok":"info"}>{p.completed}/{p.total} · {p.percent}%</Badge></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-nero/10"><div className="h-full bg-cyano" style={{width:`${p.percent}%`}}/></div></summary>
 <ol className="mt-5 grid gap-3">{flow.steps.map((step,i)=>{const isDone=done.includes(step.id);return <li key={step.id} className="flex flex-col gap-3 rounded-xl border border-nero/10 bg-paper/60 p-4 sm:flex-row sm:items-center sm:justify-between"><div><div className="font-semibold">{i+1}. {step.title} {isDone?"✓":""}</div><p className="mt-1 text-sm text-nero/65">{step.description}</p></div><div className="flex shrink-0 flex-wrap gap-2"><Link href={step.href} className="btn-outline btn-sm">Apri passo</Link><form action={saveOnboardingProgressAction}><input type="hidden" name="flow_id" value={flow.id}/><input type="hidden" name="step_id" value={step.id}/><input type="hidden" name="back" value={back}/><input type="hidden" name="done" value={isDone?"":"1"}/><button className="btn-primary btn-sm" type="submit">{isDone?"Riapri":"Segna fatto"}</button></form></div></li>;})}</ol></details>;})}</div></div>;
}
