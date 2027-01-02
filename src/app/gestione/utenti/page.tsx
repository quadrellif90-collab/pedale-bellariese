import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage, getRolePermissionsMap } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { PERMISSIONS } from "@/lib/permissions";
import {
  inviteOperatorAction,
  revokeOperatorInviteAction,
  renewOperatorInviteAction,
  createRoleAction,
  removeUserRoleAction,
  saveRolePermissionsAction,
} from "@/app/actions";
import {
  defaultOperatorInviteExpiry,
  operatorInviteDisplayStatus,
  operatorInviteDisplayStatusLabel,
} from "@/lib/operator-invites";
import { asDate, formatDate, getErrorMessage, todayInRome } from "@/lib/utils";
import { InviteGrantFields } from "@/components/client/InviteGrantFields";
import { cleanInviteRoleIds } from "@/lib/operator-invites";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Utenti e ruoli" };

export default async function UsersAdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireStaffPage("users.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const emailSent = typeof sp.email === "string" ? sp.email : "";
  let roles: any[] = [], userRoles: any[] = [], invites: any[] = [];
  let loadError = "";
  try {
    [roles, userRoles, invites] = await Promise.all([
      listAllDocs(COLLECTIONS.roles, [], null, 100),
      listAllDocs(COLLECTIONS.userRoles, [], null, 1000),
      listAllDocs(COLLECTIONS.operatorInvites, [], null, 500),
    ]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  invites.sort((a, b) => {
    const diff = (asDate(b.createdAt)?.getTime() ?? 0) - (asDate(a.createdAt)?.getTime() ?? 0);
    if (diff !== 0) return diff;
    return String(b.id || "").localeCompare(String(a.id || ""));
  });
  roles.sort((a, b) => Number(a.sortOrder || 50) - Number(b.sortOrder || 50));
  const permsMap = await getRolePermissionsMap();
  const rolesById: Record<string, any> = {};
  for (const r of roles) rolesById[r.id] = r;
  const groups: Record<string, Array<{ key: string; label: string; group: string }>> = {};
  for (const p of PERMISSIONS) {
    if (!groups[p.group]) groups[p.group] = [];
    groups[p.group].push({ key: p.key, label: p.label, group: p.group });
  }
  const operatorRoles = roles.filter((r) => r.slug !== "atleta");
  const q=param(sp,"q"),ruolo=param(sp,"ruolo"),statoInvito=param(sp,"statoInvito"),sort=param(sp,"sort")||"nome",dir=param(sp,"dir")||"asc";
  const visibleRoles=sortRows(roles.filter(r=>matches(q,r.name,r.description)&&(!ruolo||r.id===ruolo)),sort,dir,(r,k)=>k==="data"?r.createdAt||"":r.name,["nome","data"],"nome");
  const visibleUserRoles=sortRows(userRoles.filter(r=>matches(q,r.userName,r.userEmail,rolesById[r.roleId]?.name)&&(!ruolo||r.roleId===ruolo)),sort,dir,(r,k)=>k==="data"?r.createdAt||"":r.userName||r.userEmail,["nome","data"],"nome");
  const visibleInvites=sortRows(invites.filter(i=>matches(q,i.name,i.email,...cleanInviteRoleIds(i).map((r:string)=>rolesById[r]?.name))&&(!ruolo||cleanInviteRoleIds(i).includes(ruolo))&&(!statoInvito||operatorInviteDisplayStatus(i,todayInRome())===statoInvito)),sort,dir,(i,k)=>k==="data"?i.createdAt||i.expiresOn||"":i.name||i.email,["nome","data"],"nome");
  const today = todayInRome();
  const defaultInviteExpiry = defaultOperatorInviteExpiry(today);

  return (
    <div>
      <PageHeader
        kicker="Persone e permessi"
        title="Utenti e ruoli."
        intro="Invita gli operatori, assegna i ruoli e decidi con precisione cosa può fare ciascuno. Il ruolo Amministratore ha sempre tutti i permessi; gli atleti accedono ai propri dati tramite la scheda socio."
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "permessi" ? <Notice tone="ok" className="mb-6">Permessi del ruolo aggiornati.</Notice> : null}
      {ok === "ruolo" ? <Notice tone="ok" className="mb-6">Nuovo ruolo creato.</Notice> : null}
      {ok === "invito" ? <Notice tone="ok" className="mb-6">Invito creato.{emailSent === "coda" ? " L'email di invito è in coda per l'invio." : " L'email di invito non è stata messa in coda: controlla la coda notifiche o genera un nuovo invito."}</Notice> : null}
      {ok === "invito-revocato" ? <Notice tone="ok" className="mb-6">Invito revocato: il link non è più valido.</Notice> : null}
      {ok === "ruolo-rimosso" ? <Notice tone="ok" className="mb-6">Ruolo rimosso dall'utente.</Notice> : null}

      <ListToolbar action="/gestione/utenti" q={q} placeholder="Cerca utente, email, ruolo…" fields={[{name:"ruolo",label:"Ruolo",value:ruolo,options:roles.map(r=>({value:r.id,label:r.name}))},{name:"statoInvito",label:"Stato invito",value:statoInvito,options:[{value:"in_attesa",label:"In attesa"},{value:"usato",label:"Usato"},{value:"scaduto",label:"Scaduto"},{value:"annullato",label:"Annullato"}]}]} sort={sort} dir={dir} sortOptions={[{value:"nome",label:"Nome"},{value:"data",label:"Data"}]} total={roles.length+userRoles.length+invites.length} shown={visibleRoles.length+visibleUserRoles.length+visibleInvites.length}/>
      <div className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
        <section className="space-y-4">
          <h2 className="panel-title">Ruoli e permessi</h2>
          {visibleRoles.map((role) => {
            const current = new Set<string>(role.id === "admin" ? PERMISSIONS.map((p) => p.key) : permsMap[role.id] || []);
            return (
              <details key={role.id} className="card">
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-display text-2xl font-bold uppercase leading-none tracking-tight">{role.name}</div>
                    <div className="mt-1 text-xs text-nero/65">{role.description || "—"}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={role.slug === "admin" ? "dark" : "neutral"}>{role.id === "admin" ? "Tutti i permessi" : `${current.size} permessi`}</Badge>
                    <Icon name="arrow" className="rotate-90 text-nero/60" />
                  </div>
                </summary>
                <form action={saveRolePermissionsAction} className="mt-5 space-y-4 border-t border-nero/10 pt-4">
                  <input type="hidden" name="role_id" value={role.id} />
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
                  <SubmitButton variant="primary" className="btn-sm">Salva permessi <Icon name="check" /></SubmitButton>
                </form>
              </details>
            );
          })}

          <details className="card">
            <summary className="cursor-pointer list-none">
              <span className="panel-title">Nuovo ruolo personalizzato</span>
              <span className="mt-1 block text-sm text-nero/65">Crea un ruolo su misura (es. «Allenatore» o «Revisore certificati») e assegna i permessi dopo averlo creato.</span>
            </summary>
            <form action={createRoleAction} className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="f-name" className="label">Nome *</label>
                <input id="f-name" name="name" required className="input" placeholder="Es. Revisore certificati" />
              </div>
              <div>
                <label htmlFor="f-description" className="label">Descrizione</label>
                <input id="f-description" name="description" className="input" />
              </div>
              <div className="sm:col-span-2">
                <SubmitButton variant="primary" className="btn-sm">Crea ruolo <Icon name="plus" /></SubmitButton>
              </div>
            </form>
          </details>
        </section>

        <section className="space-y-6">
          <div className="card">
            <h2 className="panel-title mb-4">Operatori e accessi</h2>
            {visibleUserRoles.length ? (
              <div className="space-y-2.5">
                {visibleUserRoles.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                    <div>
                      <div className="text-sm font-semibold">{r.userName || r.userEmail || r.userId}{r.userId === session.uid ? " (tu)" : ""}</div>
                      <div className="text-xs text-nero/65">{r.userEmail || "—"} · dal {formatDate(r.createdAt)}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={r.roleId === "admin" ? "dark" : "info"}>{rolesById[r.roleId]?.name || r.roleId}</Badge>
                      <form action={removeUserRoleAction}>
                        <input type="hidden" name="role_row_id" value={r.id} />
                        <SubmitButton variant="ghost" className="btn-sm text-cyano-dark" title="Rimuovi ruolo"><Icon name="trash" /></SubmitButton>
                      </form>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-nero/65">Nessun operatore aggiunto. Il primo amministratore è quello configurato con l'email di bootstrap.</p>
            )}
            <p className="mt-3 text-xs leading-relaxed text-nero/65">La rimozione di un ruolo toglie l'accesso alla gestione ma non cancella l'account né la scheda socio. L'ultimo amministratore non può essere rimosso.</p>
          </div>

          <div className="card" id="invita-operatore">
            <h2 className="panel-title mb-2">Invita con ruoli e permessi</h2>
            <p className="mb-4 text-sm leading-relaxed text-nero/60">
              Wizard admin: scegli più ruoli, override e scadenza; controlla anteprima permessi effettivi. Link firmato monouso: permessi applicati solo dopo attivazione guidata e MFA consigliata.
            </p>
            <form action={inviteOperatorAction} className="grid gap-4">
              <div>
                <label htmlFor="f-name-2" className="label">Nome e cognome *</label>
                <input id="f-name-2" name="name" required className="input" />
              </div>
              <div>
                <label htmlFor="f-email" className="label">Email *</label>
                <input id="f-email" name="email" type="email" required className="input" />
              </div>
              <InviteGrantFields roles={roles.map((r:any)=>({id:r.id,name:r.name,description:r.description,permissions:r.id==="admin"?PERMISSIONS.map(p=>p.key):permsMap[r.id]||[]}))} permissions={[...PERMISSIONS]} defaultRoleIds={["segreteria"]} />
              <div>
                <label htmlFor="f-expires-on" className="label">Scadenza invito *</label>
                <input
                  id="f-expires-on"
                  name="expires_on"
                  type="date"
                  required
                  min={today}
                  defaultValue={defaultInviteExpiry}
                  className="input"
                />
                <p className="hint">Il link funziona una sola volta e fino a questa data.</p>
              </div>
              <SubmitButton variant="primary">Genera invito <Icon name="mail" /></SubmitButton>
            </form>
            <p className="mt-3 text-xs leading-relaxed text-nero/65">
              L&apos;email di invito passa dalla coda notifiche con il provider configurato (SENDGRID_API_KEY, BREVO_API_KEY o
              BREVO_API_KEY e mittente verificato in Impostazioni → Email): se l&apos;invio immediato non riesce, resta in coda per il
              ciclo successivo.
            </p>
          </div>

          <div className="card" id="inviti-operatori">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="panel-title">Inviti operatori</h2>
              <Badge tone="neutral">{visibleInvites.length} di {invites.length}</Badge>
            </div>
            {visibleInvites.length ? (
              <div className="space-y-2.5">
                {visibleInvites.map((invite) => {
                  const status = operatorInviteDisplayStatus(invite, today);
                  const tone = status === "in_attesa" ? "warn" : status === "usato" ? "ok" : status === "annullato" ? "danger" : "neutral";
                  const roleLabel = cleanInviteRoleIds(invite).map((r:string)=>rolesById[r]?.name||r).join(", ") || invite.roleName || "—";
                  return (
                    <div key={invite.id} className="rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold">{invite.name || invite.email || "—"}</div>
                          <div className="break-all text-xs text-nero/65">{invite.email || "—"}</div>
                          <div className="mt-1 text-xs text-nero/65">
                            {roleLabel} · scadenza {formatDate(invite.expiresOn)}
                          </div>
                        </div>
                        <Badge tone={tone}>{operatorInviteDisplayStatusLabel(status)}</Badge>
                      </div>
                      {status === "in_attesa" ? (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <form action={renewOperatorInviteAction}>
                            <input type="hidden" name="invite_id" value={invite.id} />
                            <SubmitButton variant="outline" className="btn-sm"><Icon name="mail" /> Nuovo invito</SubmitButton>
                          </form>
                          <form action={revokeOperatorInviteAction}>
                            <input type="hidden" name="invite_id" value={invite.id} />
                            <SubmitButton variant="ghost" className="btn-sm text-cyano-dark">Revoca</SubmitButton>
                          </form>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-nero/65">Nessun invito operatore inviato.</p>
            )}
            <p className="mt-3 text-xs leading-relaxed text-nero/65">
              Gli inviti in attesa si possono revocare (il link non è più valido) o rigenerare con un nuovo link inviato dalla coda
              notifiche. Gli inviti usati, scaduti o annullati restano visibili per lo storico.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

