import Link from "next/link";
import { Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { PrintButton } from "@/components/client/PrintButton";
import { requireStaffPage } from "@/lib/auth";
import { getSiteSettings } from "@/lib/content";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { exportUrl } from "@/lib/exports";
import { availablePaymentYears } from "@/lib/payment-summary";
import { buildTaxCertificate } from "@/lib/tax-certificate";
import { euro, getErrorMessage, todayInRome } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Certificazione 730" };

export default async function TaxCertificatePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("payments.manage");
  const currentYear = todayInRome().slice(0, 4);
  const annoRaw = typeof sp.anno === "string" ? sp.anno.trim() : "";
  const requestedYear = /^\d{4}$/.test(annoRaw) ? annoRaw : "";
  let payments: any[] = [];
  let members: any[] = [];
  let loadError = "";
  try {
    [payments, members] = await Promise.all([
      listAllDocs(COLLECTIONS.payments, [], null, 5000),
      listAllDocs(COLLECTIONS.members, [], null, 5000),
    ]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  const settings = await getSiteSettings();
  const years = availablePaymentYears(payments, currentYear, requestedYear);
  const year = requestedYear || currentYear;
  const certificate = buildTaxCertificate({
    payments,
    members,
    year,
    clubName: settings.club_name || "Pedale Bellariese",
    today: todayInRome(),
  });
  const filters = { anno: year };

  return (
    <div>
      <div className="no-print">
        <Link
          href="/gestione/pagamenti"
          className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
        >
          <Icon name="arrow" className="rotate-180" /> Pagamenti
        </Link>
        <PageHeader
          kicker="Certificazione 730"
          title="Certificazione delle quote versate."
          intro="Per ogni socio i pagamenti tracciati dell'anno scelto (bonifico, POS, carta, assegno; esclusi i contanti), pronti da stampare o esportare. Un foglio A4 per socio, in bianco e nero."
          actions={
            <>
              <form method="get" className="flex items-end gap-2">
                <div>
                  <label htmlFor="cert-year" className="label">Anno</label>
                  <select id="cert-year" name="anno" defaultValue={year} className="select">
                    {years.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                </div>
                <SubmitButton variant="dark" className="btn-sm">Mostra</SubmitButton>
              </form>
              <a href={exportUrl("certificazione730", "csv", filters)} className="btn-outline btn-sm"><Icon name="download" /> CSV</a>
              <a href={exportUrl("certificazione730", "xlsx", filters)} className="btn-outline btn-sm"><Icon name="download" /> XLSX</a>
              <PrintButton className="btn-primary btn-sm">
                <Icon name="download" /> Stampa certificazione
              </PrintButton>
            </>
          }
        />
        {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
        {!loadError && !certificate.members.length ? (
          <Notice tone="info" className="mb-6">
            Nessun pagamento tracciabile registrato nel {certificate.year}.
          </Notice>
        ) : null}
      </div>

      {certificate.members.map((member) => (
        <article key={member.memberId || member.memberName} className="tax-certificate" aria-label={`Certificazione delle quote versate di ${member.memberName}`}>
          <header className="tax-certificate-header">
            <div className="tax-certificate-club">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/loghi/pb-pixel.svg" alt="" aria-hidden="true" className="tax-certificate-logo" />
              <div>
                <div className="tax-certificate-club-name">{certificate.clubName}</div>
                <div className="tax-certificate-club-kicker">Certificazione delle quote versate</div>
              </div>
            </div>
            <div className="tax-certificate-year">Anno {certificate.year}</div>
          </header>

          <h1 className="tax-certificate-title">Certificazione delle quote versate – anno {certificate.year}</h1>

          <section className="tax-certificate-member" aria-label="Dati del socio">
            <div className="tax-certificate-detail">
              <span className="tax-certificate-detail-label">Socio</span>
              <span>{member.memberName}</span>
            </div>
            <div className="tax-certificate-detail">
              <span className="tax-certificate-detail-label">Codice fiscale</span>
              <span>{member.fiscalCode || "—"}</span>
            </div>
            {member.isMinor ? (
              <>
                <div className="tax-certificate-detail">
                  <span className="tax-certificate-detail-label">Tutore</span>
                  <span>{member.guardianName || "—"}</span>
                </div>
                <div className="tax-certificate-detail">
                  <span className="tax-certificate-detail-label">Codice fiscale tutore</span>
                  <span>{member.guardianFiscalCode || "—"}</span>
                </div>
              </>
            ) : null}
          </section>

          <table className="tax-certificate-table">
            <thead>
              <tr>
                <th>Data</th>
                <th>Ricevuta</th>
                <th>Causale</th>
                <th>Importo</th>
                <th>Metodo</th>
              </tr>
            </thead>
            <tbody>
              {member.payments.map((row) => (
                <tr key={row.paymentId || `${row.date}-${row.receiptNo}`}>
                  <td className="whitespace-nowrap">{row.dateLabel}</td>
                  <td>{row.receiptNo || "—"}</td>
                  <td>{row.reason}</td>
                  <td className="whitespace-nowrap font-semibold">{euro(row.amountCents)}</td>
                  <td>{row.methodLabel}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>Totale complessivo</td>
                <td className="whitespace-nowrap">{euro(member.totalCents)}</td>
                <td />
              </tr>
            </tfoot>
          </table>

          <p className="tax-certificate-note">
            Documento riepilogativo per la dichiarazione dei redditi, non sostitutivo della ricevuta.
          </p>
        </article>
      ))}
    </div>
  );
}
