import { Badge, Icon, Notice, PageHeader } from "@/components/ui";
import { requireMemberPage } from "@/lib/auth";
import { saveProfileAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export const metadata = { title: "Profilo" };

export default async function ProfilePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireMemberPage();
  const m = session.member;
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  return (
    <div>
      <PageHeader
        kicker="Anagrafica"
        title="Il tuo profilo."
        intro="Tieni aggiornati i tuoi dati: servono alla segreteria per tesseramento, comunicazioni ed emergenze."
        actions={<Badge tone={m.status === "attivo" ? "ok" : "warn"}>{m.status}</Badge>}
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {sp.ok === "salvato" ? <Notice tone="ok" className="mb-6">Profilo aggiornato correttamente.</Notice> : null}

      <form action={saveProfileAction} className="space-y-6">
        <section className="card">
          <h2 className="panel-title mb-5">Dati personali</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="p-first">Nome *</label>
              <input id="p-first" name="first_name" required defaultValue={m.firstName || ""} className="input" autoComplete="given-name" />
            </div>
            <div>
              <label className="label" htmlFor="p-last">Cognome *</label>
              <input id="p-last" name="last_name" required defaultValue={m.lastName || ""} className="input" autoComplete="family-name" />
            </div>
            <div>
              <label className="label" htmlFor="p-email">Email di accesso</label>
              <input id="p-email" value={session.email || m.email || ""} readOnly className="input bg-nero/[0.04] text-nero/60" />
              <p className="hint">Per cambiare l'email di accesso contatta la segreteria.</p>
            </div>
            <div>
              <label className="label" htmlFor="p-phone">Telefono</label>
              <input id="p-phone" name="phone" defaultValue={m.phone || ""} className="input" autoComplete="tel" />
            </div>
            <div>
              <label className="label" htmlFor="p-cf">Codice fiscale</label>
              <input id="p-cf" name="fiscal_code" defaultValue={m.fiscalCode || ""} className="input uppercase" />
            </div>
            <div>
              <label className="label" htmlFor="p-birth">Data di nascita</label>
              <input id="p-birth" name="birth_date" type="date" defaultValue={m.birthDate || ""} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="p-gender">Genere</label>
              <select id="p-gender" name="gender" defaultValue={m.gender || ""} className="select">
                <option value="">Non specificato</option>
                <option value="M">Uomo</option>
                <option value="F">Donna</option>
                <option value="Altro">Altro</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="p-size">Taglia vestiario</label>
              <select id="p-size" name="jersey_size" defaultValue={m.jerseySize || ""} className="select">
                <option value="">Non indicata</option>
                {["XS", "S", "M", "L", "XL", "XXL", "3XL"].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>
        </section>

        <section className="card">
          <h2 className="panel-title mb-5">Residenza</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label" htmlFor="p-address">Indirizzo</label>
              <input id="p-address" name="address" defaultValue={m.address || ""} className="input" autoComplete="street-address" />
            </div>
            <div>
              <label className="label" htmlFor="p-city">Città </label>
              <input id="p-city" name="city" defaultValue={m.city || ""} className="input" autoComplete="address-level2" />
            </div>
            <div>
              <label className="label" htmlFor="p-prov">Provincia</label>
              <input id="p-prov" name="province" defaultValue={m.province || ""} maxLength={4} className="input uppercase" />
            </div>
            <div>
              <label className="label" htmlFor="p-cap">CAP</label>
              <input id="p-cap" name="postal_code" defaultValue={m.postalCode || ""} className="input" autoComplete="postal-code" />
            </div>
            <div>
              <label className="label" htmlFor="p-country">Nazione</label>
              <input id="p-country" name="country" defaultValue={m.country || "Italia"} className="input" autoComplete="country-name" />
            </div>
          </div>
        </section>

        <section className="card">
          <h2 className="panel-title mb-5">Contatti e tutore</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="p-em-name">Contatto di emergenza</label>
              <input id="p-em-name" name="emergency_name" defaultValue={m.emergencyName || ""} className="input" placeholder="Nome e cognome" />
            </div>
            <div>
              <label className="label" htmlFor="p-em-phone">Telefono emergenza</label>
              <input id="p-em-phone" name="emergency_phone" defaultValue={m.emergencyPhone || ""} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="p-guardian">Tutore (se minorenne)</label>
              <input id="p-guardian" name="guardian_name" defaultValue={m.guardianName || ""} className="input" />
            </div>
            <div>
              <label className="label" htmlFor="p-g-cf">Codice fiscale tutore</label>
              <input id="p-g-cf" name="guardian_fiscal_code" defaultValue={m.guardianFiscalCode || ""} className="input uppercase" />
            </div>
            <div>
              <label className="label" htmlFor="p-guardian-phone">Telefono tutore</label>
              <input id="p-g-phone" name="guardian_phone" defaultValue={m.guardianPhone || ""} className="input" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="p-g-email">Email tutore</label>
              <input id="p-g-email" name="guardian_email" type="email" defaultValue={m.guardianEmail || ""} className="input" />
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn-primary">Salva il profilo <Icon name="check" /></button>
          <span className="text-xs text-nero/65">Le modifiche vengono registrate nel log attività.</span>
        </div>
      </form>

      <section className="card mt-6">
        <h2 className="panel-title mb-2">I tuoi dati</h2>
        <p className="text-sm leading-relaxed text-nero/60">Puoi scaricare una copia in formato JSON di tutti i dati collegati alla tua scheda socio: anagrafica, tesseramenti, certificati, documenti, ordini di vestiario, iscrizioni a eventi, pagamenti e notifiche. Per correzioni o cancellazione scrivi alla segreteria.</p>
        <div className="mt-4">
          <a href="/api/export/socio" className="btn-outline btn-sm"><Icon name="download" /> Scarica i miei dati</a>
        </div>
      </section>
    </div>
  );
}

