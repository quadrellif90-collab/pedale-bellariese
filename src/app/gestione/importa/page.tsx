import Link from "next/link";
import { Badge, Icon, Notice, PageHeader } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { getRowSafe, listAllRows } from "@/lib/appwrite/server";
import { runImportAction } from "@/app/actions";
import { formatDate, formatDateTime, getErrorMessage, parseJson } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Importa dati" };

export default async function ImportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("import.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const batchId = typeof sp.batch === "string" ? sp.batch : "";
  let batches: any[] = [];
  let loadError = "";
  try {
    batches = await listAllRows("import_batches", [], 200);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  batches.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
  const batch = batchId ? await getRowSafe("import_batches", batchId).catch(() => null) : null;
  const result = batch ? parseJson<any>(batch.stats, null) : null;

  return (
    <div>
      <PageHeader
        kicker="Migrazione dati"
        title="Importa soci e documenti."
        intro="Carica anagrafiche da CSV o Excel e, se vuoi, i certificati e i documenti PDF in un archivio ZIP. Prima dell'import definitivo puoi eseguire l'analisi di anteprima."
        actions={
          <>
            <a href="/api/import/template" className="btn-outline btn-sm"><Icon name="download" /> Scarica template Excel</a>
            <Link href="/gestione/soci" className="btn-ghost btn-sm">Vai ai soci</Link>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <form action={runImportAction} className="card space-y-5">
          <div>
            <h2 className="panel-title">Nuovo lotto</h2>
            <p className="mt-2 text-sm leading-relaxed text-nero/60">Scarica il template, compila i dati dei soci e salva il file come XLSX o CSV. Metti i file PDF/immagine in uno ZIP con gli stessi nomi indicati nelle colonne <code className="rounded bg-nero/[0.06] px-1.5 py-0.5">certificato_file</code> e <code className="rounded bg-nero/[0.06] px-1.5 py-0.5">documento_file</code>.</p>
          </div>
          <div>
            <label className="label" htmlFor="imp-file">File soci (CSV o XLSX) *</label>
            <input id="imp-file" name="file" type="file" required accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="input py-2" />
          </div>
          <div>
            <label className="label" htmlFor="imp-archive">Archivio certificati e documenti (ZIP o singolo PDF, facoltativo)</label>
            <input id="imp-archive" name="archive" type="file" accept=".zip,.pdf,.jpg,.jpeg,.png,.webp,application/zip,application/pdf,image/*" className="input py-2" />
            <p className="hint">Limiti: 15 MB per il foglio, 25 MB per l&apos;archivio, massimo 500 soci per lotto. I certificati importati restano Â«in attesaÂ» finchÃ© la segreteria non li verifica.</p>
          </div>
          <div className="space-y-2.5">
            <label className="flex items-start gap-2.5 rounded-xl border border-nero/10 bg-paper/60 p-3.5 text-sm">
              <input type="checkbox" name="dry_run" defaultChecked className="checkbox mt-0.5" />
              <span><strong>Solo analisi di anteprima</strong><span className="mt-0.5 block text-xs text-nero/55">Controlla righe, errori, avvisi e file mancanti senza scrivere nulla. Dopo l&apos;analisi puoi confermare dalla pagina del lotto (i file restano temporaneamente nel bucket privato) oppure ricaricarli togliendo la spunta.</span></span>
            </label>
            <label className="flex items-start gap-2.5 rounded-xl border border-nero/10 bg-paper/60 p-3.5 text-sm">
              <input type="checkbox" name="update_existing" defaultChecked className="checkbox mt-0.5" />
              <span><strong>Aggiorna soci giÃ  esistenti</strong><span className="mt-0.5 block text-xs text-nero/55">Riconoscimento per codice fiscale o email. Se disattivato, i soci giÃ  presenti vengono saltati.</span></span>
            </label>
          </div>
          <button type="submit" className="btn-primary w-full"><Icon name="upload" /> Elabora file</button>
        </form>

        <div className="space-y-6">
          <section className="card">
            <h2 className="panel-title mb-3">Come preparare i file</h2>
            <ol className="space-y-3 text-sm leading-relaxed text-nero/65">
              <li><strong>1.</strong> Scarica il template Excel e compila una riga per socio: nome e cognome sono obbligatori; gli altri campi sono facoltativi ma utili.</li>
              <li><strong>2.</strong> Per i certificati compila tipo, date e il nome del file PDF (es. <code className="rounded bg-nero/[0.06] px-1.5 py-0.5 text-xs">RSSMRA85M01H294X_certificato.pdf</code>).</li>
              <li><strong>3.</strong> Metti tutti i PDF e le immagini in uno ZIP con gli stessi nomi di file. Puoi caricare anche solo un PDF senza ZIP, se il foglio lo referenzia.</li>
              <li><strong>4.</strong> Esegui prima l&apos;analisi, correggi eventuali errori, poi rilancia senza la spunta Â«Solo analisiÂ».</li>
            </ol>
            <div className="mt-4 rounded-xl border border-cyano-dark/20 bg-cyano-dark/[0.06] px-4 py-3 text-xs leading-relaxed text-nero">
              I certificati importati vengono salvati nel bucket privato e marcati <strong>in attesa</strong>: la verifica resta sempre a un operatore. Le date vengono prese dal foglio; non estraiamo dati sanitari automaticamente dai PDF.
            </div>
          </section>

          {batch && result ? (
            <section className="card">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="eyebrow">Esito lotto</div>
                  <h2 className="mt-1 font-display text-3xl font-bold uppercase tracking-tight">{batch.file_name}</h2>
                  <div className="mt-1 text-xs text-nero/45">{formatDateTime(batch.created_at)} Â· {batch.status}</div>
                </div>
                <Badge tone={result.dryRun ? "info" : "ok"}>{result.dryRun ? "Analisi" : "Import completato"}</Badge>
              </div>
              {result.dryRun ? (
                batch.files ? (
                  <div className="mb-4 rounded-xl border border-cyano/25 bg-cyano/[0.06] p-4">
                    <p className="text-sm leading-relaxed text-nero/65">
                      I file di questa analisi sono conservati temporaneamente nel bucket privato: puoi confermare l&apos;import senza ricaricarli. Al termine i file temporanei vengono rimossi.
                    </p>
                    <form action={runImportAction} className="mt-3">
                      <input type="hidden" name="batch_id" value={batch.$id} />
                      <button type="submit" className="btn-primary btn-sm"><Icon name="upload" /> Conferma import da questa analisi</button>
                    </form>
                  </div>
                ) : (
                  <Notice tone="info" className="mb-4">Questa Ã¨ solo un&apos;anteprima: nessun dato Ã¨ stato scritto. Per confermare, ricarica gli stessi file e togli la spunta Â«Solo analisiÂ» (oppure rilancia l&apos;analisi per conservare i file temporanei).</Notice>
                )
              ) : null}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ["Righe", result.totalRows],
                  ["Valide", result.validRows],
                  ["Soci creati", result.importedMembers],
                  ["Aggiornati", result.updatedMembers],
                  ["Saltati", result.skippedMembers],
                  ["Certificati", result.certificates],
                  ["Documenti", result.documents],
                  ["Errori", result.errors?.length || 0],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-nero/10 bg-paper/60 px-3 py-2.5">
                    <div className="font-display text-2xl font-bold leading-none">{value as any}</div>
                    <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.1em] text-nero/45">{label}</div>
                  </div>
                ))}
              </div>
              {result.errors?.length ? (
                <div className="mt-4">
                  <div className="eyebrow mb-2 text-cyano">Errori ({result.errors.length})</div>
                  <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-cyano">
                    {result.errors.slice(0, 50).map((e: any, i: number) => <li key={i}>Riga {e.row}: {e.message}</li>)}
                  </ul>
                </div>
              ) : null}
              {result.warnings?.length ? (
                <details className="mt-4">
                  <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-amber-800">Avvisi ({result.warnings.length})</summary>
                  <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-amber-900">
                    {result.warnings.slice(0, 60).map((w: any, i: number) => <li key={i}>Riga {w.row}: {w.message}</li>)}
                  </ul>
                </details>
              ) : null}
              {result.preview?.length ? (
                <div className="table-wrap mt-4">
                  <table className="table-pb min-w-[560px]">
                    <thead>
                      <tr><th>Riga</th><th>Socio</th><th>Email</th><th>Certificato</th><th>Esito</th></tr>
                    </thead>
                    <tbody>
                      {result.preview.slice(0, 12).map((r: any, i: number) => (
                        <tr key={i}>
                          <td className="text-xs text-nero/45">{r.row}</td>
                          <td className="font-semibold">{r.name}</td>
                          <td className="text-xs">{r.email || "â€”"}</td>
                          <td className="text-xs">{r.cert_expires ? formatDate(r.cert_expires) : "â€”"}</td>
                          <td>{r.errors?.length ? <Badge tone="danger">Errore</Badge> : r.warnings?.length ? <Badge tone="warn">Avviso</Badge> : <Badge tone="ok">OK</Badge>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
      </div>

      <section className="card mt-8">
        <h2 className="panel-title mb-4">Lotti recenti</h2>
        {batches.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr><th>File</th><th>Tipo</th><th>Stato</th><th>Quando</th><th>Esito</th><th /></tr>
              </thead>
              <tbody>
                {batches.slice(0, 30).map((b) => {
                  const st = parseJson<any>(b.stats, {});
                  return (
                    <tr key={b.$id}>
                      <td className="font-semibold">{b.file_name}</td>
                      <td className="text-xs">{b.kind}</td>
                      <td><Badge tone={b.status === "completato" ? "ok" : b.status === "analisi" ? "info" : "warn"}>{b.status}</Badge></td>
                      <td className="whitespace-nowrap text-xs text-nero/55">{formatDate(b.created_at)}</td>
                      <td className="text-xs text-nero/60">{st.importedMembers != null ? `${st.importedMembers} creati Â· ${st.updatedMembers} agg. Â· ${st.certificates} cert.` : st.totalRows != null ? `${st.totalRows} righe Â· ${st.validRows} valide` : "â€”"}</td>
                      <td><a href={`/gestione/importa?batch=${b.$id}`} className="btn-ghost btn-sm">Dettagli <Icon name="arrow" /></a></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-nero/55">Nessun lotto importato finora.</p>}
      </section>
    </div>
  );
}

