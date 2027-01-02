import { Notice, SubmitButton } from "@/components/ui";
import { COLLECTIONS, getDoc, getSetting, listAllDocs } from "@/lib/data";
import { normalizeIdentitySettings, smsProviderConfigured } from "@/lib/identity-validation";
import { MemberActivationWizard } from "@/components/client/MemberActivationWizard";
import { PERMISSIONS } from "@/lib/permissions";
import { verifyAccountToken } from "@/lib/data/auth";
import { completeMemberWizardAction } from "@/app/actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Attiva la tua area socio" };

export default async function MemberWizardPage({
  params,
  searchParams,
}: {
  params: Promise<{ memberId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { memberId } = await params;
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token : "";
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const identity = normalizeIdentitySettings(await getSetting<any>("identity", {}).catch(() => ({})));
  const valid = token ? await verifyAccountToken(memberId, token, "attivazione-socio").catch(() => false) : false;
  const member: any = valid ? await getDoc(COLLECTIONS.members, memberId).catch(() => null) : null;
  const roleIds:string[] = member?.inviteRoleIds?.length ? member.inviteRoleIds : ["atleta"];
  const roles:any[] = member ? await listAllDocs(COLLECTIONS.roles, [], null, 100).catch(()=>[]) : [];
  const roleNames=roleIds.map(id=>roles.find(r=>r.id===id)?.name||id);
  const permissionLabels=(member?.inviteEffectivePermissions||[]).map((k:string)=>PERMISSIONS.find(p=>p.key===k)?.label||k);

  if (!valid || !member) {
    return (
      <main className="container-pb py-16">
        <h1 className="display text-4xl">Link non valido o scaduto.</h1>
        <p className="mt-4 text-nero/70">Chiedi alla segreteria un nuovo invito di attivazione.</p>
      </main>
    );
  }

  const field = (name: string, label: string, value: any, type = "text", required = false) => (
    <div>
      <label htmlFor={`w-${name}`} className="label">{label}{required ? " *" : ""}</label>
      <input id={`w-${name}`} name={name} type={type} required={required} defaultValue={value || ""} className="input" />
    </div>
  );

  return (
    <main className="container-pb py-12">
      <p className="eyebrow">Pedale Bellariese</p>
      <h1 className="display mt-3 text-4xl">Attiva la tua area socio</h1>
      <p className="mt-3 max-w-2xl text-nero/70">
        Wizard guidato: ruoli, dati, consensi, certificato, tesseramento/vestiario, notifiche, sicurezza e riepilogo. Progressi riprendibili su questo dispositivo.
        I dati restano sul server protetto del club.
      </p>
      {errore ? <Notice tone="error" className="mt-6">{errore}</Notice> : null}
      {ok ? <Notice tone="ok" className="mt-6">{ok}</Notice> : null}
      <MemberActivationWizard memberId={memberId} token={token} member={{maskedInviteEmail:(()=>{const e=String(member.inviteEmail||member.email||"");const [u,d]=e.split("@");return u&&d?`${u.slice(0,1)}***@${d}`:"email invito";})()}} roleNames={roleNames} permissionLabels={permissionLabels} phoneMode={identity.phone_verification_mode} smsConfigured={smsProviderConfigured()} />
    </main>
  );
}
