import { Query } from "node-appwrite";
import { Badge, Icon, Notice, PageHeader } from "@/components/ui";
import { requireStaffPage, getRolePermissionsMap } from "@/lib/auth";
import { listAllRows } from "@/lib/appwrite/server";
import { PERMISSIONS } from "@/lib/permissions";
import { addOperatorAction, createRoleAction, removeUserRoleAction, saveRolePermissionsAction } from "@/app/actions";
import { formatDate, getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";

export const metadata = { title: "Utenti e ruoli" };

export default async function UsersAdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireStaffPage("users.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const emailSent = typeof sp.email === "string" ? sp.email : "";
  let roles: any[] = [], userRoles: any[] = [];
  let loadError = "";
  try {
    [roles, userRoles] = await Promise.all([listAllRows("roles", [], 100), listAllRows("user_roles", [], 1000)]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  roles.sort((a, b) => Number(a.sort_order || 50) - Number(b.sort_order || 50));
  const permsMap = await getRolePermissionsMap();
  const rolesById: Record<string, any> = {};
  for (const r of roles) rolesById[r.$id] = r;
  const groups: Record<string, Array<{ key: string; label: string; group: string }>> = {};
  for (const p of PERMISSIONS) {
    if (!groups[p.group]) groups[p.group] = [];
    groups[p.group].push({ key: p.key, label: p.label, group: p.group });
  }
  const operatorRoles = roles.filter((r) => r.slug !== "atleta");

  return (
    <div>
      <PageHeader
        kicker="Persone e permessi"
        title="Utenti e ruoli."
        intro="Invita gli operatori, assegna i ruoli e decidi con precisione cosa puÃ² fare ciascuno. Il ruolo Amministratore ha sempre tutti i permessi; gli atleti accedono ai propri dati tramite la scheda socio."
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "permessi" ? <Notice tone="ok" className="mb-6">Permessi del ruolo aggiornati.</Notice> : null}
      {ok === "ruolo" ? <Notice tone="ok" className="mb-6">Nuovo ruolo creato.</Notice> : null}
      {ok === "operatore" ? <Notice tone="ok" className="mb-6">Operatore creato.{emailSent === "inviata" ? " Gli abbiamo inviato l'email per impostare la password." : " L'email di invito non Ã¨ partita: l'operatore puÃ² usare Â«Password dimenticataÂ» con la sua email."}</Notice> : null}
      {ok === "ruolo-rimosso" ? <Notice tone="ok" className="mb-6">Ruolo rimosso dall&apos;utente.</Notice> : null}

      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <section className="space-y-4">
          <h2 className="panel-title">Ruoli e permessi</h2>
          {roles.map((role) => {
            const current = new Set<string>(role.$id === "admin" ? PERMISSIONS.map((p) => p.key) : permsMap[role.$id] || []);
            return (
              <details key={role.$id} className="card">
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-display text-2xl font-bold uppercase leading-none tracking-tight">{role.name}</div>
                    <div className="mt-1 text-xs text-nero/50">{role.description || "â€”"}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={role.slug === "admin" ? "dark" : "neutral"}>{role.$id === "admin" ? "Tutti i permessi" : `${current.size} permessi`}</Badge>
                    <Icon name="arrow" className="rotate-90 text-nero/40" />
                  </div>
                </summary>
                <form action={saveRolePermissionsAction} className="mt-5 space-y-4 border-t border-nero/10 pt-4">
                  <input type="hidden" name="role_id" value={role.$id} />
                  {role.slug === "admin" ? (
                    <Notice tone="info">Il ruolo Amministratore mantiene sempre tutti i permessi, compresa la gestione di utenti e ruoli.</Notice>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      {Object.entries(groups).map(([group, perms]) => (
                        <div key={group} className="rounded-xl border border-nero/10 bg-paper/60 p-3.5">
                          <div className="eyebrow mb-2">{group}</div>
                          <div className="space-y-2">
                            {perms.map((p) => (
                              <label key={p.key} className="flex items-start gap-2 text-sm">
                                <input type="checkbox" name="permissions" value={p.key} defaultChecked={current.has(p.key)} className="checkbox mt-0.5" />
                                <span>{p.label}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <button type="submit" className="btn-primary btn-sm">Salva permessi <Icon name="check" /></button>
                </form>
              </details>
            );
          })}

          <details className="card">
            <summary className="cursor-pointer list-none">
              <span className="panel-title">Nuovo ruolo personalizzato</span>
              <span className="mt-1 block text-sm text-nero/55">Crea un ruolo su misura (es. Â«AllenatoreÂ» o Â«Revisore certificatiÂ») e assegna i permessi dopo averlo creato.</span>
            </summary>
            <form action={createRoleAction} className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Nome *</label>
                <input name="name" required className="input" placeholder="Es. Revisore certificati" />
              </div>
              <div>
                <label className="label">Descrizione</label>
                <input name="description" className="input" />
              </div>
              <div className="sm:col-span-2">
                <button type="submit" className="btn-primary btn-sm">Crea ruolo <Icon name="plus" /></button>
              </div>
            </form>
          </details>
        </section>

        <section className="space-y-6">
          <div className="card">
            <h2 className="panel-title mb-4">Operatori e accessi</h2>
            {userRoles.length ? (
              <div className="space-y-2.5">
                {userRoles.map((r) => (
                  <div key={r.$id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                    <div>
                      <div className="text-sm font-semibold">{r.user_name || r.user_email || r.user_id}{r.user_id === session.user.$id ? " (tu)" : ""}</div>
                      <div className="text-xs text-nero/45">{r.user_email || "â€”"} Â· dal {formatDate(r.created_at)}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={r.role_id === "admin" ? "dark" : "info"}>{rolesById[r.role_id]?.name || r.role_id}</Badge>
                      <form action={removeUserRoleAction}>
                        <input type="hidden" name="role_row_id" value={r.$id} />
                        <button type="submit" className="btn-ghost btn-sm text-cyano" title="Rimuovi ruolo"><Icon name="trash" /></button>
                      </form>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-nero/55">Nessun operatore aggiunto. Il primo amministratore Ã¨ quello configurato con l&apos;email di bootstrap.</p>
            )}
            <p className="mt-3 text-xs leading-relaxed text-nero/45">La rimozione di un ruolo toglie l&apos;accesso alla gestione ma non cancella l&apos;account nÃ© la scheda socio. L&apos;ultimo amministratore non puÃ² essere rimosso.</p>
          </div>

          <div className="card">
            <h2 className="panel-title mb-2">Aggiungi operatore</h2>
            <p className="mb-4 text-sm leading-relaxed text-nero/60">Creiamo l&apos;account e inviamo un&apos;email per impostare la password. L&apos;operatore potrÃ  accedere subito dopo.</p>
            <form action={addOperatorAction} className="grid gap-4">
              <div>
                <label className="label">Nome e cognome *</label>
                <input name="name" required className="input" />
              </div>
              <div>
                <label className="label">Email *</label>
                <input name="email" type="email" required className="input" />
              </div>
              <div>
                <label className="label">Ruolo *</label>
                <select name="role_id" required className="select" defaultValue="segreteria">
                  {operatorRoles.map((r) => <option key={r.$id} value={r.$id}>{r.name}</option>)}
                </select>
              </div>
              <button type="submit" className="btn-primary">Crea operatore <Icon name="arrow" /></button>
            </form>
            <p className="mt-3 text-xs leading-relaxed text-nero/45">L&apos;invio dell&apos;email di invito usa il servizio email di Appwrite: verifica che il dominio del sito sia tra le Web platform del progetto e che l&apos;email sia configurata.</p>
          </div>
        </section>
      </div>
    </div>
  );
}

