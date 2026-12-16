import { Notice, PageHeader } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { listAllRows } from "@/lib/appwrite/server";
import { formatDateTime, getErrorMessage, parseJson, truncate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Registro attivitÃ " };

export default async function AuditPage() {
  await requireStaffPage("audit.read");
  let rows: any[] = [];
  let loadError = "";
  try {
    rows = await listAllRows("audit_log", [], 1000);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  rows.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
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
                  <tr key={r.$id}>
                    <td className="whitespace-nowrap text-xs text-nero/55">{formatDateTime(r.created_at)}</td>
                    <td className="text-sm font-semibold">{r.actor_name || "Sistema"}</td>
                    <td className="text-xs font-mono text-nero/65">{r.action || "â€”"}</td>
                    <td className="text-xs text-nero/55">{r.entity_type || "â€”"}{r.entity_id ? ` Â· ${truncate(r.entity_id, 14)}` : ""}</td>
                    <td className="max-w-[420px] text-sm text-nero/70">{r.summary || "â€”"}</td>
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

