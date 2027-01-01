import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, StatCard } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { certificateStatus, latestCertificateByMember } from "@/lib/domain";
import { fullName, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "MyACSI" };

const LINKS = [
  { label: "MyACSI · Squadre e tesserati", href: "https://www.myacsiciclismo.it/index.php?mac=list_teams" },
  { label: "MyACSI · Lista tesserati", href: "https://www.myacsiciclismo.it/index.php?mac=list_license_team" },
  { label: "MyACSI · Area download / export", href: "https://www.myacsiciclismo.it/index.php?mac=area_download" },
];

export default async function MyAcsiPage() {
  await requireStaffPage("myacsi.manage");
  const [members, certs, memberships] = await Promise.all([
    listAllDocs(COLLECTIONS.members, [], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.medicalCertificates, [], null, 5000).catch(() => []),
    listAllDocs(COLLECTIONS.memberships, [], null, 5000).catch(() => []),
  ]);
  const today = todayInRome();
  const latest = latestCertificateByMember(certs as any[]);
  const active = (members as any[]).filter((m) => m.status === "attivo");
  const noCard = active.filter((m) => !m.cardNumber && !m.membershipNumber && !m.tessera);
  const certMissing = active.filter((m) => certificateStatus(latest[m.id] || null).tone !== "ok");
  const certExpiring = active.filter((m) => {
    const exp = String(latest[m.id]?.expiresOn || "");
    return exp >= today && exp <= new Date(Date.parse(today) + 30 * 86400000).toISOString().slice(0, 10);
  });
  const activeMemberships = (memberships as any[]).filter((m) => m.status === "attiva" && String(m.validUntil || "9999") >= today);

  return (
    <div>
      <PageHeader
        kicker="Incaricati MyACSI"
        title="MyACSI."
        intro="Lavoro parallelo controllato: su MyACSI si opera col proprio login, qui si sincronizza con export e anteprima approvata. Nessuna credenziale MyACSI salvata, nessuna modifica automatica sul loro sito."
      />
      <Notice tone="warn" className="mb-6">
        Regole: su MyACSI non modificare/eliminare nulla senza approvazione del responsabile. I file export contengono dati sensibili: importali subito da Importa dati, verifica l'anteprima e cancella il file dal computer.
      </Notice>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Soci attivi" value={String(active.length)} hint={`${members.length} schede totali`} />
        <StatCard label="Senza numero tessera" value={String(noCard.length)} hint="Da verificare su MyACSI" />
        <StatCard label="Certificato non valido" value={String(certMissing.length)} hint="Mancante, scaduto o da verificare" />
        <StatCard label="Certificati in scadenza 30gg" value={String(certExpiring.length)} hint={`${activeMemberships.length} tesseramenti attivi qui`} />
      </div>

      <section className="card mt-8">
        <h2 className="panel-title">Apri MyACSI (login tuo)</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} target="_blank" rel="noreferrer" className="btn-primary btn-sm">
              {l.label} <Icon name="arrow" />
            </a>
          ))}
          <Link href="/gestione/importa" className="btn-outline btn-sm">Importa export con anteprima</Link>
          <Link href="/gestione/certificati" className="btn-outline btn-sm">Certificati nel gestionale</Link>
          <Link href="/gestione/tesseramenti" className="btn-outline btn-sm">Tesseramenti nel gestionale</Link>
        </div>
        <ol className="mt-5 list-decimal space-y-2 pl-5 text-sm text-nero/70">
          <li>Su MyACSI: Squadre → Lista tesserati → <strong>Esporta tesserati</strong> (sola lettura).</li>
          <li>Qui: Importa dati → carica export → controlla anteprima differenze.</li>
          <li>Approva solo se conteggi e nomi tornano; poi cancella il file scaricato.</li>
          <li>Correzioni su MyACSI: solo incaricato, una alla volta, mai eliminazioni senza approvazione.</li>
        </ol>
      </section>

      <section className="card mt-6">
        <h2 className="panel-title">Checklist da allineare</h2>
        <p className="mt-3 text-sm text-nero/65">
          Senza tessera: {noCard.slice(0, 30).map((m) => fullName(m)).join(", ") || "nessuno"}{noCard.length > 30 ? "…" : ""}
        </p>
        <p className="mt-3 text-sm text-nero/65">
          Certificato da sistemare: {certMissing.slice(0, 30).map((m) => fullName(m)).join(", ") || "nessuno"}{certMissing.length > 30 ? "…" : ""}
        </p>
        {certExpiring.length ? (
          <p className="mt-3 text-sm text-nero/65">
            In scadenza entro 30 giorni: {certExpiring.map((m) => `${fullName(m)} (${latest[m.id]?.expiresOn})`).join(", ")}
          </p>
        ) : null}
      </section>
    </div>
  );
}
