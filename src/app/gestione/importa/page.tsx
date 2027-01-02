import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, getDoc, listAllDocs } from "@/lib/data";
import { runImportAction } from "@/app/actions";
import { IMPORT_PRESET_OPTIONS } from "@/lib/import-presets";
import { formatDate, formatDateTime, fullName, getErrorMessage, parseJson } from "@/lib/utils";
import { duplicateGroups } from "@/lib/duplicate-members";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Importa dati" };

export default async function ImportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("import.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const batchId = typeof sp.batch === "string" ? sp.batch : "";
  let batches: any[] = []; let members: any[] = [];
  let loadError = "";
  try {
    batches = await listAllDocs(COLLECTIONS.importBatches, [], null, 200);
    members = await listAllDocs(COLLECTIONS.members, [], null, 5000);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  batches.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  const batch = batchId ? await getDoc(COLLECTIONS.importBatches, batchId).catch(() => null) : null;
  const result = batch ? parseJson<any>(batch.stats, null) : null;
  const duplicates = duplicateGroups(members);
  const q=param(sp,"q"),stato=param(sp,"stato"),tipo=param(sp,"tipo"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const visibleBatches=sortRows(batches.filter(b=>matches(q,b.fileName,b.kind,b.status)&&(!stato||b.status===stato)&&(!tipo||b.kind===tipo)),sort,dir,(b,k)=>k==="file"?b.fileName:k==="stato"?b.status:b.createdAt||"",["data","file","stato"],"data");
  const visibleDuplicates=duplicates.filter(g=>matches(q,...g.members.map(m=>fullName(m))));

  return (
    <div>
      <PageHeader
        kicker="Migrazione dati"
        title="Importa soci e documenti."
        intro="Carica anagrafiche da CSV o Excel (anche esportate da Golee, AssoFacile o TeamSystem) e, se vuoi, i certificati e i documenti PDF in un archivio ZIP. Prima dell'import definitivo puoi eseguire l'analisi di anteprima."
        actions={
          <>
            <a href="/api/import/template" className="btn-outline btn-sm"><Icon name="download" /> Scarica template Excel</a>
            <Link href="/gestione/soci" className="btn-ghost btn-sm">Vai ai soci</Link>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}

      <ListToolbar action="/gestione/importa" q={q} placeholder="Cerca lotto, file, duplicato…" extra={batchId?{batch:batchId}:{}} fields={[{name:"stato",label:"Stato lotto",value:stato,options:[...new Set(batches.map(b=>b.status).filter(Boolean))].map(v=>({value:v,label:v}))},{name:"tipo",label:"Tipo lotto",value:tipo,options:[...new Set(batches.map(b=>b.kind).filter(Boolean))].map(v=>({value:v,label:v}))}]} sort={sort} dir={dir} sortOptions={[{value:"data",label:"Data"},{value:"file",label:"File"},{value:"stato",label:"Stato"}]} total={batches.length+duplicates.length} shown={visibleBatches.length+visibleDuplicates.length}/>
      {visibleDuplicates.length?<section className="card mb-6 border-amber-300"><h2 className="panel-title">Possibili duplicati soci ({visibleDuplicates.length} di {duplicates.length})</h2><p className="mt-2 text-sm text-nero/65">Anteprima sola lettura prima di importare: nessuna fusione automatica.</p><div className="mt-3 space-y-2">{visibleDuplicates.slice(0,20).map(g=><div key={g.key} className="flex flex-wrap gap-2 rounded-xl bg-paper/60 px-4 py-3 text-sm">{g.members.map(m=><Link key={m.id} href={`/gestione/soci/${m.id}`} className="font-semibold underline">{fullName(m)} · {m.status||""}</Link>)}</div>)}</div></section>:<Notice tone="ok" className="mb-6">Nessun possibile duplicato socio rilevato.</Notice>}<div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <form action={runImportAction} className="card space-y-5">
          <div>
            <h2 className="panel-title">Nuovo lotto</h2>
            <p className="mt-2 text-sm leading-relaxed text-nero/60">Scegli il formato di provenienza e carica il file CSV o XLSX dei soci. Con «Riconoscimento automatico» le intestazioni vengono abbinate da sole a nome, cognome, codice fiscale, data di nascita, email, telefono, tutore, scadenza certificato, numero tessera, gruppo o stagione. Per i documenti puoi allegare un archivio ZIP con i nomi indicati nelle colonne <code className="rounded bg-nero/[0.06] px-1.5 py-0.5">certificato_file</code> e <code className="rounded bg-nero/[0.06] px-1.5 py-0.5">documento_file</code>.</p>
          </div>
          <div>
            <label className="label" htmlFor="imp-preset">Formato di provenienza *</label>
            <select id="imp-preset" name="preset" defaultValue="auto" className="select">
              {IMPORT_PRESET_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>
            <p className="hint">Se il file non viene riconosciuto automaticamente, scegli il formato di origine (Golee, AssoFacile, TeamSystem) oppure CSV/XLSX generico.</p>
          </div>
          <div>
            <label className="label" htmlFor="imp-file">File soci (CSV o XLSX) *</label>
            <input id="imp-file" name="file" type="file" required accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="input py-2" />
          </div>
          <div>
            <label className="label" htmlFor="imp-archive">Archivio certificati e documenti (ZIP o singolo PDF, facoltativo)</label>
            <input id="imp-archive" name="archive" type="file" accept=".zip,.pdf,.jpg,.jpeg,.png,.webp,application/zip,application/pdf,image/*" className="input py-2" />
            <p className="hint">Limiti: 15 MB per il foglio, 25 MB per l'archivio, massimo 500 soci per lotto. I certificati importati restano «in attesa» finché la segreteria non li verifica.</p>
          </div>
          <div className="space-y-2.5">
            <label className="flex items-start gap-2.5 rounded-xl border border-nero/10 bg-paper/60 p-3.5 text-sm">
              <input type="checkbox" name="dry_run" defaultChecked className="checkbox mt-0.5" />
              <span><strong>Solo analisi di anteprima</strong><span className="mt-0.5 block text-xs text-nero/65">Controlla righe, errori, avvisi e file mancanti senza scrivere nulla. Dopo l'analisi puoi confermare dalla pagina del lotto (i file restano temporaneamente nel bucket privato) oppure ricaricarli togliendo la spunta.</span></span>
            </label>
            <label className="flex items-start gap-2.5 rounded-xl border border-nero/10 bg-paper/60 p-3.5 text-sm">
              <input type="checkbox" name="update_existing" defaultChecked className="checkbox mt-0.5" />
              <span><strong>Aggiorna soci già esistenti</strong><span className="mt-0.5 block text-xs text-nero/65">Riconoscimento per codice fiscale o email. Se disattivato, i soci già presenti vengono saltati.</span></span>
            </label>
          </div>
          <SubmitButton variant="primary" className="w-full"><Icon name="upload" /> Elabora file</SubmitButton>
        </form>

        <div className="space-y-6">
          <section className="card">
            <h2 className="panel-title mb-3">Come preparare i file</h2>
            <ol className="space-y-3 text-sm leading-relaxed text-nero/65">
              <li><strong>1.</strong> Scegli il formato di provenienza: Golee, AssoFacile, TeamSystem, CSV/XLSX generico oppure «Riconoscimento automatico» dalle intestazioni.</li>
              <li><strong>2.</strong> Carica il file dei soci: nome e cognome sono obbligatori; le altre colonne riconosciute (codice fiscale, data di nascita, email, telefono, tutore, scadenza certificato, numero tessera, gruppo o stagione) vengono importate o riportate negli avvisi.</li>
              <li><strong>3.</strong> Per i certificati compila tipo, date e il nome del file PDF (es. <code className="rounded bg-nero/[0.06] px-1.5 py-0.5 text-xs">RSSMRA85M01H294X_certificato.pdf</code>) e metti i PDF o le immagini in uno ZIP con gli stessi nomi di file. Puoi caricare anche solo un PDF senza ZIP, se il foglio lo referenzia.</li>
              <li><strong>4.</strong> Esegui prima l&apos;analisi: l&apos;anteprima mostra quanti soci verrebbero creati, aggiornati o saltati, gli avvisi e le colonne riconosciute. Poi conferma dalla pagina del lotto o rilancia senza la spunta «Solo analisi».</li>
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
                  <h2 className="mt-1 font-display text-3xl font-bold uppercase tracking-tight">{batch.fileName}</h2>
                  <div className="mt-1 text-xs text-nero/65">{formatDateTime(batch.createdAt)} · {batch.status}</div>
                </div>
                <Badge tone={result.dryRun ? "info" : "ok"}>{result.dryRun ? "Analisi" : "Import completato"}</Badge>
              </div>
              {result.presetLabel ? (
                <div className="mb-4 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3 text-xs leading-relaxed text-nero/70">
                  <div className="font-bold uppercase tracking-[0.08em] text-nero/80">
                    Formato: {result.presetLabel}
                    {result.presetDetected ? " · riconosciuto automaticamente" : result.presetRequested === "auto" ? " · generico" : " · scelto manualmente"}
                  </div>
                  {result.mappedColumns?.length ? (
                    <div className="mt-1">
                      Colonne riconosciute:{" "}
                      {result.mappedColumns.map((column: any) => `${column.header} → ${column.label}`).join(", ")}
                    </div>
                  ) : null}
                  {result.unmappedColumns?.length ? (
                    <div className="mt-1 text-amber-800">Colonne non riconosciute: {result.unmappedColumns.join(", ")}</div>
                  ) : null}
                </div>
              ) : null}
              {result.dryRun ? (
                batch.files ? (
                  <div className="mb-4 rounded-xl border border-cyano/25 bg-cyano/[0.06] p-4">
                    <p className="text-sm leading-relaxed text-nero/65">
                      I file di questa analisi sono conservati temporaneamente nel bucket privato: puoi confermare l'import senza ricaricarli. Al termine i file temporanei vengono rimossi.
                    </p>
                    <form action={runImportAction} className="mt-3">
                      <input type="hidden" name="batch_id" value={batch.id} />
                      <SubmitButton variant="primary" className="btn-sm"><Icon name="upload" /> Conferma import da questa analisi</SubmitButton>
                    </form>
                  </div>
                ) : (
                  <Notice tone="info" className="mb-4">Questa è solo un'anteprima: nessun dato è stato scritto. Per confermare, ricarica gli stessi file e togli la spunta «Solo analisi» (oppure rilancia l'analisi per conservare i file temporanei).</Notice>
                )
              ) : null}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[
                  ["Righe", result.totalRows],
                  ["Valide", result.validRows],
                  [result.dryRun ? "Soci da creare" : "Soci creati", result.importedMembers],
                  [result.dryRun ? "Da aggiornare" : "Aggiornati", result.updatedMembers],
                  [result.dryRun ? "Da saltare" : "Saltati", result.skippedMembers],
                  ["Certificati", result.certificates],
                  ["Documenti", result.documents],
                  ["Errori", result.errors?.length || 0],
                  ["Avvisi", result.warnings?.length || 0],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-nero/10 bg-paper/60 px-3 py-2.5">
                    <div className="font-display text-2xl font-bold leading-none">{value as any}</div>
                    <div className="mt-1 text-[11px] font-bold uppercase tracking-[0.1em] text-nero/65">{label}</div>
                  </div>
                ))}
              </div>
              {result.errors?.length ? (
                <div className="mt-4">
                  <div className="eyebrow mb-2 text-cyano-dark">Errori ({result.errors.length})</div>
                  <ul className="max-h-40 space-y-1 overflow-y-auto text-xs text-cyano-dark">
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
                  <table className="table-pb min-w-[640px]">
                    <thead>
                      <tr><th>Riga</th><th>Socio</th><th>Email</th><th>Certificato</th><th>Tessera / Gruppo</th><th>Esito</th></tr>
                    </thead>
                    <tbody>
                      {result.preview.slice(0, 12).map((r: any, i: number) => (
                        <tr key={i}>
                          <td className="text-xs text-nero/65">{r.row}</td>
                          <td>
                            <div className="font-semibold">{r.name}</div>
                            {r.guardianName ? <div className="text-[11px] text-nero/60">Tutore: {r.guardianName}</div> : null}
                          </td>
                          <td className="text-xs">{r.email || "—"}</td>
                          <td className="text-xs">{r.certExpires ? formatDate(r.certExpires) : "—"}</td>
                          <td className="text-xs">{[r.cardNumber, r.group, r.season].filter(Boolean).join(" · ") || "—"}</td>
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
        <h2 className="panel-title mb-4">Lotti recenti ({visibleBatches.length} di {batches.length})</h2>
        {visibleBatches.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr><th>File</th><th>Tipo</th><th>Stato</th><th>Quando</th><th>Esito</th><th /></tr>
              </thead>
              <tbody>
                {visibleBatches.slice(0, 30).map((b) => {
                  const st = parseJson<any>(b.stats, {});
                  return (
                    <tr key={b.id}>
                      <td className="font-semibold">{b.fileName}</td>
                      <td className="text-xs">{b.kind}</td>
                      <td><Badge tone={b.status === "completato" ? "ok" : b.status === "analisi" ? "info" : "warn"}>{b.status}</Badge></td>
                      <td className="whitespace-nowrap text-xs text-nero/65">{formatDate(b.createdAt)}</td>
                      <td className="text-xs text-nero/60">{st.importedMembers != null ? `${st.importedMembers} creati · ${st.updatedMembers} agg. · ${st.certificates} cert.` : st.totalRows != null ? `${st.totalRows} righe · ${st.validRows} valide` : "—"}</td>
                      <td><a href={`/gestione/importa?batch=${b.id}`} className="btn-ghost btn-sm">Dettagli <Icon name="arrow" /></a></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-nero/65">Nessun lotto importato finora.</p>}
      </section>
    </div>
  );
}

