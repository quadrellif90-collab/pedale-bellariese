import { Notice, PageHeader } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { listAllRows } from "@/lib/appwrite/server";
import { formatDateTime, getErrorMessage, parseJson, truncate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Registro attività" };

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
        title="Registro attività."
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
                    <td className="whitespace-nowrap text-xs text-ink/55">{formatDateTime(r.created_at)}</td>
                    <td className="text-sm font-semibold">{r.actor_name || "Sistema"}</td>
                    <td className="text-xs font-mono text-ink/65">{r.action || "—"}</td>
                    <td className="text-xs text-ink/55">{r.entity_type || "—"}{r.entity_id ? ` · ${truncate(r.entity_id, 14)}` : ""}</td>
                    <td className="max-w-[420px] text-sm text-ink/70">{r.summary || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 300 ? <p className="mt-3 text-xs text-ink/45">Mostrati gli ultimi 300 eventi.</p> : null}
          </div>
        ) : (
          <p className="text-sm text-ink/55">Nessuna attività registrata finora.</p>
        )}
      </div>
    </div>
  );
}
