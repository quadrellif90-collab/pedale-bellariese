import { Badge, Icon, Notice, PageHeader } from "@/components/ui";
import { requireMemberPage } from "@/lib/auth";
import { getMemberCertificates, getMemberDocuments } from "@/lib/content";
import { getSetting } from "@/lib/appwrite/server";
import { certificateStatus } from "@/lib/domain";
import { uploadCertificateAction, uploadMemberDocumentAction } from "@/app/actions";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Certificati e documenti" };

export default async function CertificatesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireMemberPage();
  const [certs, docs, reminders] = await Promise.all([
    getMemberCertificates(session.member.$id),
    getMemberDocuments(session.member.$id),
    getSetting<any>("reminders", {}),
  ]);
  const warningDays = Number(reminders?.certificate_warning_days || 30);
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  return (
    <div>
      <PageHeader
        kicker="Salute e sicurezza"
        title="Certificati e documenti."
        intro="Carica qui il certificato medico per l'attivitÃ  sportiva. La segreteria lo verifica e ti avvisa appena Ã¨ approvato."
      />
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {sp.ok === "caricato" ? <Notice tone="ok" className="mb-6">Certificato caricato: ora Ã¨ in attesa di verifica da parte della segreteria.</Notice> : null}
      {sp.ok === "documento" ? <Notice tone="ok" className="mb-6">Documento caricato correttamente.</Notice> : null}

      <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="space-y-6">
          <div className="card">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="panel-title">I miei certificati</h2>
              <Icon name="file" className="text-cyano" />
            </div>
            {certs.length ? (
              <div className="table-wrap">
                <table className="table-pb">
                  <thead>
                    <tr>
                      <th>Tipo</th>
                      <th>Scadenza</th>
                      <th>Stato</th>
                      <th>File</th>
                    </tr>
                  </thead>
                  <tbody>
                    {certs.map((c) => {
                      const st = certificateStatus(c, warningDays);
                      return (
                        <tr key={c.$id}>
                          <td>
                            <div className="font-semibold capitalize">{c.cert_type || "â€”"}</div>
                            <div className="text-xs text-nero/45">Caricato il {formatDate(c.uploaded_at)}</div>
                            {c.review_status === "rifiutato" && c.rejection_reason ? <div className="mt-1 text-xs font-semibold text-cyano">{c.rejection_reason}</div> : null}
                          </td>
                          <td className="whitespace-nowrap font-semibold">{formatDate(c.expires_on)}</td>
                          <td><Badge tone={st.tone}>{st.label}</Badge></td>
                          <td>
                            {c.file_id ? (
                              <a href={`/api/documenti?tipo=certificato&id=${c.$id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-nero underline decoration-cyano underline-offset-4">
                                Apri <Icon name="external" />
                              </a>
                            ) : (
                              <span className="text-xs text-nero/40">Nessun file</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-nero/20 bg-paper/60 px-4 py-6 text-center text-sm text-nero/55">
                Non hai ancora caricato nessun certificato medico. Puoi farlo con il modulo qui a fianco.
              </p>
            )}
          </div>

          <div className="card">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="panel-title">Altri documenti</h2>
              <Icon name="bookmark" className="text-cyano" />
            </div>
            {docs.length ? (
              <div className="space-y-2.5">
                {docs.map((d) => (
                  <div key={d.$id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                    <div>
                      <div className="text-sm font-semibold">{d.title || d.file_name || "Documento"}</div>
                      <div className="text-xs text-nero/45">{d.doc_type || "documento"}{d.expires_on ? ` Â· scade il ${formatDate(d.expires_on)}` : ""}</div>
                    </div>
                    {d.file_id ? (
                      <a href={`/api/documenti?tipo=documento&id=${d.$id}`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">Apri <Icon name="external" /></a>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-nero/55">Nessun documento aggiuntivo caricato.</p>
            )}
            <form action={uploadMemberDocumentAction} className="mt-5 grid gap-3 border-t border-nero/10 pt-5 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="doc-type">Tipo</label>
                <select id="doc-type" name="doc_type" className="select">
                  <option value="identita">Documento di identitÃ </option>
                  <option value="modulistica">Modulistica firmata</option>
                  <option value="liberatoria">Liberatoria / consenso</option>
                  <option value="documento">Altro documento</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="doc-title">Titolo</label>
                <input id="doc-title" name="title" className="input" placeholder="Es. Carta d'identitÃ " />
              </div>
              <div>
                <label className="label" htmlFor="doc-expires">Scadenza (facoltativa)</label>
                <input id="doc-expires" name="expires_on" type="date" className="input" />
              </div>
              <div>
                <label className="label" htmlFor="doc-file">File (PDF o immagine)</label>
                <input id="doc-file" name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*" className="input py-2" />
              </div>
              <div className="sm:col-span-2">
                <button type="submit" className="btn-dark btn-sm"><Icon name="upload" /> Carica documento</button>
              </div>
            </form>
          </div>
        </section>

        <aside>
          <form action={uploadCertificateAction} className="card space-y-4">
            <div>
              <div className="kicker mb-2">Nuovo certificato</div>
              <h2 className="panel-title">Carica il certificato medico.</h2>
              <p className="mt-2 text-sm leading-relaxed text-nero/60">Sono accettati PDF e immagini JPG, PNG o WebP fino a 10 MB. Il certificato resta privato: lo vedi tu e gli operatori autorizzati.</p>
            </div>
            <div>
              <label className="label" htmlFor="cert-type">Tipo di certificato *</label>
              <select id="cert-type" name="cert_type" required className="select">
                <option value="agonistico">Agonistico</option>
                <option value="non_agonistico">Non agonistico</option>
                <option value="altro">Altro</option>
              </select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="cert-issued">Data emissione</label>
                <input id="cert-issued" name="issued_on" type="date" className="input" />
              </div>
              <div>
                <label className="label" htmlFor="cert-expires">Data scadenza *</label>
                <input id="cert-expires" name="expires_on" type="date" required className="input" />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="cert-doctor">Medico certificatore (facoltativo)</label>
              <input id="cert-doctor" name="doctor_name" className="input" placeholder="Dott. â€¦" />
            </div>
            <div>
              <label className="label" htmlFor="cert-file">File del certificato *</label>
              <input id="cert-file" name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*" className="input py-2" />
              <p className="hint">Carica una scansione leggibile e completa.</p>
            </div>
            <button type="submit" className="btn-primary w-full"><Icon name="upload" /> Invia certificato</button>
          </form>
        </aside>
      </div>
    </div>
  );
}

