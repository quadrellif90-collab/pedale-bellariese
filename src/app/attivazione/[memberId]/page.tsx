import { Notice, SubmitButton } from "@/components/ui";
import { COLLECTIONS, getDoc } from "@/lib/firebase";
import { verifyAccountToken } from "@/lib/firebase/auth";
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
  const valid = token ? await verifyAccountToken(memberId, token, "attivazione-socio").catch(() => false) : false;
  const member: any = valid ? await getDoc(COLLECTIONS.members, memberId).catch(() => null) : null;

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
        Controlla i tuoi dati, correggili o completali, spunta i consensi obbligatori e scegli la password.
        I dati restano sul server protetto del club.
      </p>
      {errore ? <Notice tone="error" className="mt-6">{errore}</Notice> : null}
      <form action={completeMemberWizardAction} className="card mt-8 grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="member_id" value={memberId} />
        <input type="hidden" name="token" value={token} />
        {field("first_name", "Nome", member.firstName, "text", true)}
        {field("last_name", "Cognome", member.lastName, "text", true)}
        <div>
          <label className="label">Email (dal tuo invito)</label>
          <input value={member.email || ""} disabled className="input opacity-60" />
        </div>
        {field("phone", "Telefono", member.phone, "tel", true)}
        {field("birth_date", "Data di nascita", member.birthDate, "date")}
        {field("fiscal_code", "Codice fiscale", member.fiscalCode)}
        {field("address", "Indirizzo", member.address)}
        {field("city", "Città", member.city)}
        {field("postal_code", "CAP", member.postalCode)}
        {field("clothing_size", "Taglia vestiario abituale", member.clothingSize)}
        {field("certificate_expires_on", "Scadenza certificato medico (se già lo hai)", "", "date")}
        {field("emergency_name", "Contatto emergenza (nome)", member.emergencyName)}
        {field("emergency_phone", "Contatto emergenza (telefono)", member.emergencyPhone, "tel")}
        {field("password", "Scegli la password (min. 8)", "", "password", true)}
        {field("password_confirm", "Ripeti la password", "", "password", true)}
        <fieldset className="grid gap-3 sm:col-span-2">
          <legend className="label">Consensi obbligatori *</legend>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent_privacy" required className="checkbox mt-1" /> Ho letto l'informativa privacy e acconsento al trattamento dei miei dati per le finalità del club.</label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent_regolamento" required className="checkbox mt-1" /> Accetto statuto e regolamento dell'ASD Pedale Bellariese.</label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent_certificato" required className="checkbox mt-1" /> Mi impegno a consegnare il certificato medico in corso di validità (puoi caricarlo dopo dall'area socio: ti ricorderemo noi se manca) e acconsento alla sua gestione per l'attività sportiva.</label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent_marketing" className="checkbox mt-1" /> (Facoltativo) Voglio ricevere comunicazioni promozionali e sponsor.</label>
        </fieldset>
        <div className="sm:col-span-2">
          <SubmitButton variant="primary" className="w-full" pendingLabel="Attivazione…">Completa attivazione</SubmitButton>
        </div>
      </form>
    </main>
  );
}
