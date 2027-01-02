import Link from "next/link";
import { Notice } from "@/components/ui";
import { COLLECTIONS, getDoc, listAllDocs } from "@/lib/data";
import { MemberActivationWizard } from "@/components/client/MemberActivationWizard";
import { PERMISSIONS } from "@/lib/permissions";
import { verifyAccountToken } from "@/lib/data/auth";
import { memberActivationState } from "@/lib/member-activation";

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
  const member: any = await getDoc(COLLECTIONS.members, memberId).catch(() => null);
  const valid = token ? await verifyAccountToken(memberId, token, "attivazione-socio").catch(() => false) : false;
  const state = memberActivationState(member, valid);

  if (state === "completed") {
    return (
      <main className="container-pb py-16">
        <p className="eyebrow">Pedale Bellariese</p>
        <h1 className="display mt-3 text-4xl">Attivazione completata.</h1>
        <p className="mt-4 max-w-2xl text-nero/70">
          Il tuo account è già attivo e il link personale è stato consumato correttamente.
          Accedi con l&apos;email dell&apos;invito e la password che hai scelto.
        </p>
        <Link href="/login?ok=attivazione-completata" className="btn-primary mt-7 inline-flex">Accedi alla tua area socio</Link>
      </main>
    );
  }

  if (state === "processing") {
    return (
      <main className="container-pb py-16">
        <p className="eyebrow">Pedale Bellariese</p>
        <h1 className="display mt-3 text-4xl">Attivazione in elaborazione.</h1>
        <p className="mt-4 max-w-2xl text-nero/70">
          Abbiamo ricevuto la richiesta e la stiamo completando. Attendi qualche secondo,
          poi ricarica questa pagina: non reinviare il modulo e non chiedere un nuovo link.
        </p>
        <Link href={`/attivazione/${encodeURIComponent(memberId)}?token=${encodeURIComponent(token)}`} className="btn-primary mt-7 inline-flex">Ricarica stato attivazione</Link>
      </main>
    );
  }

  if (state !== "pending" || !member) {
    return (
      <main className="container-pb py-16">
        <p className="eyebrow">Pedale Bellariese</p>
        <h1 className="display mt-3 text-4xl">Link non più utilizzabile.</h1>
        <p className="mt-4 max-w-2xl text-nero/70">
          Se hai appena completato i passi di attivazione, l&apos;account potrebbe essere già pronto:
          prova ad accedere con l&apos;email dell&apos;invito e la password scelta.
          Se non hai completato l&apos;attivazione, il link è scaduto o revocato e serve un nuovo invito della segreteria.
        </p>
        {errore ? <Notice tone="error" className="mt-6">{errore}</Notice> : null}
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/login?ok=attivazione-completata" className="btn-primary inline-flex">Prova ad accedere</Link>
          <Link href="/contatti" className="btn-outline inline-flex">Contatta la segreteria</Link>
        </div>
      </main>
    );
  }

  const roleIds: string[] = member.inviteRoleIds?.length ? member.inviteRoleIds : ["atleta"];
  const roles: any[] = await listAllDocs(COLLECTIONS.roles, [], null, 100).catch(() => []);
  const roleNames = roleIds.map((id) => roles.find((r) => r.id === id)?.name || id);
  const permissionLabels = (member.inviteEffectivePermissions || []).map(
    (k: string) => PERMISSIONS.find((p) => p.key === k)?.label || k,
  );
  const maskedInviteEmail = (() => {
    const email = String(member.inviteEmail || member.email || "");
    const [user, domain] = email.split("@");
    return user && domain ? `${user.slice(0, 1)}***@${domain}` : "email invito";
  })();

  return (
    <main className="container-pb py-12">
      <p className="eyebrow">Pedale Bellariese</p>
      <h1 className="display mt-3 text-4xl">Attiva la tua area socio</h1>
      <p className="mt-3 max-w-2xl text-nero/70">
        Wizard guidato: ruoli, dati, consensi, certificato, tesseramento/vestiario, notifiche, sicurezza e riepilogo. Progressi riprendibili su questo dispositivo.
        I dati restano sul server protetto del club.
      </p>
      {errore ? <Notice tone="error" className="mt-6">{errore}</Notice> : null}
      <MemberActivationWizard
        memberId={memberId}
        token={token}
        member={{ maskedInviteEmail }}
        roleNames={roleNames}
        permissionLabels={permissionLabels}
      />
    </main>
  );
}
