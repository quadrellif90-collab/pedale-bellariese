import { Notice, PageHeader } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/firebase";
import { formatDateTime, getErrorMessage, parseJson, truncate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Registro attivitÃ " };

export default async function AuditPage() {
  await requireStaffPage("audit.read");
  let rows: any[] = [];
  let loadError = "";
  try {
    rows = await listAllDocs(COLLECTIONS.auditLog, [], null, 1000);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  rows.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  return (
    <div>
      <PageHeader
        kicker="Trasparenza"
        title="Registro attivitÃ ."
        intro="Le operazioni sensibili del gestionale: accessi ai file, verifiche dei certificati, modifiche a ruoli, pagamenti, importazioni e comunicazioni."
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      <div className="card">
        {rows.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th>Operatore</th>
                  <th>Azione</th>
                  <th>Oggetto</th>
                  <th>Dettaglio</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, 300).map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap text-xs text-nero/55">{formatDateTime(r.createdAt)}</td>
                    <td className="text-sm font-semibold">{r.actorName || "Sistema"}</td>
                    <td className="text-xs font-mono text-nero/65">{r.action || "—"}</td>
                    <td className="text-xs text-nero/55">{r.entityType || "—"}{r.entityId ? ` · ${truncate(r.entityId, 14)}` : ""}</td>
                    <td className="max-w-[420px] text-sm text-nero/70">{r.summary || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 300 ? <p className="mt-3 text-xs text-nero/45">Mostrati gli ultimi 300 eventi.</p> : null}
          </div>
        ) : (
          <p className="text-sm text-nero/55">Nessuna attivitÃ  registrata finora.</p>
        )}
      </div>
    </div>
  );
}

