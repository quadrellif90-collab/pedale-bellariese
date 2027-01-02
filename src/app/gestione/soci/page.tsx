import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { ActionsMenu } from "@/components/client/ActionsMenu";
import { requireStaffPage, hasPermission, getRolePermissionsMap } from "@/lib/auth";
import { InviteGrantFields } from "@/components/client/InviteGrantFields";
import { PERMISSIONS } from "@/lib/permissions";
import { certificateStatus, latestCertificateByMember } from "@/lib/domain";
import { adminCreateMemberAction, adminSetMemberStatusAction, sendMemberInviteAction, revokeMemberInviteAction, adminApproveMemberLinkAction, adminRejectMemberLinkAction, adminDecideEmailChangeAction } from "@/app/actions";
import { formatDate, fullName, getErrorMessage } from "@/lib/utils";
import { listAllDocs, COLLECTIONS, orderBy } from "@/lib/data";
import { exportUrl, filterMembersForList } from "@/lib/exports";
import { duplicateGroups } from "@/lib/duplicate-members";
import { canShowMemberInvite } from "@/lib/member-invite";
import { ListToolbar } from "@/components/ListToolbar";
import { pageParam, paginate, param, sortRows } from "@/lib/list-filters";
import { Pagination } from "@/components/Pagination";
import { joinLoadErrors, loadOrError } from "@/lib/load-or-error";
import { MEMBER_QUEUE_LABELS, isMemberAwaitingActivation, matchesMemberQueueFilter, memberQueueCounts, memberQueueKinds } from "@/lib/member-approval-queue";

export const dynamic = "force-dynamic";

export const metadata = { title: "Soci" };

export default async function MembersAdminPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const session = await requireStaffPage("members.read");
  const q = param(sp,"q").toLowerCase(); const coda=param(sp,"coda"); const stato=param(sp,"stato"); const email=param(sp,"email"); const certificato=param(sp,"certificato"); const tessera=param(sp,"tessera"); const ordine=param(sp,"ordine"); const sort=param(sp,"sort")||"nome"; const dir=param(sp,"dir")||"asc";
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const [membersLoad, certsLoad, membershipsLoad, ordersLoad] = await Promise.all([
    loadOrError(() => listAllDocs(COLLECTIONS.members, [], orderBy("lastName", "asc"), 5000), [] as any[]),
    loadOrError(() => listAllDocs(COLLECTIONS.medicalCertificates, [], null, 5000), [] as any[]),
    loadOrError(() => listAllDocs(COLLECTIONS.memberships, [], null, 5000), [] as any[]),
    loadOrError(() => listAllDocs(COLLECTIONS.clothingOrders, [], null, 5000), [] as any[]),
  ]);
  const members: any[] = membersLoad.data;
  const certs: any[] = certsLoad.data;
  const memberships: any[] = membershipsLoad.data;
  const orders: any[] = ordersLoad.data;
  const loadError = joinLoadErrors(membersLoad.error, certsLoad.error, membershipsLoad.error, ordersLoad.error);
  const latest = latestCertificateByMember(certs);
  const cardMembers=new Set(memberships.filter((x:any)=>x.status==="attivo"||x.seasonYear===new Date().getFullYear()).map((x:any)=>x.memberId));
  const orderMembers=new Set(orders.filter((x:any)=>x.status!=="annullato").map((x:any)=>x.memberId));
  const canWrite = hasPermission(session, "members.write");
  const queueVisible = (m:any) => canWrite
    ? matchesMemberQueueFilter(m,coda)
    : coda === "da-approvare"
      ? memberQueueKinds(m).includes("iscrizione")
      : ["collegamento","cambio-email"].includes(coda)
        ? false
        : matchesMemberQueueFilter(m,coda);
  const filtered = sortRows(filterMembersForList(members,{q,stato}).filter((m:any)=>queueVisible(m)&&(!email||(email==="si"?!!m.email:!m.email))&&(!certificato||certificateStatus(latest[m.id]||null).code===certificato)&&(!tessera||(tessera==="si"?cardMembers.has(m.id):!cardMembers.has(m.id)))&&(!ordine||(ordine==="si"?orderMembers.has(m.id):!orderMembers.has(m.id)))),sort,dir,(m:any,k:string)=>k==="stato"?m.status:k==="scadenza"?latest[m.id]?.expiresOn||"9999":k==="iscrizione"?m.joinedOn||"":k==="email"?m.email||"":fullName(m),["nome","stato","scadenza","iscrizione","email"],"nome");
  const page = paginate(filtered, pageParam(sp), 50);
  const canInviteRoles = hasPermission(session, "users.manage");
  const inviteRoles = canInviteRoles ? await listAllDocs(COLLECTIONS.roles, [], null, 100).catch(()=>[]) : [];
  const invitePerms = canInviteRoles ? await getRolePermissionsMap().catch(()=>({})) : {};
  const duplicates = duplicateGroups(members);
  const queueCounts = memberQueueCounts(members);
  const membersById = new Map(members.map((m:any)=>[m.id,m]));
  const queueHref = (value:string) => {
    const params = new URLSearchParams();
    for (const [key,raw] of Object.entries(sp)) {
      if (key === "coda" || key === "page") continue;
      if (typeof raw === "string" && raw) params.set(key,raw);
    }
    if (value) params.set("coda",value);
    const query = params.toString();
    return query ? `/gestione/soci?${query}` : "/gestione/soci";
  };

  return (
    <div>
      <PageHeader
        kicker="Anagrafiche"
        title="Soci."
        intro="Unico elenco per schede, richieste da approvare e soci in attesa di attivazione: usa il filtro Coda, senza sezioni duplicate."
        actions={
          <>
            <Link href="/gestione/famiglie" className="btn-outline btn-sm"><Icon name="users" /> Famiglie</Link>
            <Link href="/gestione/libro-soci" className="btn-outline btn-sm"><Icon name="file" /> Libro soci</Link>
            <a href="#nuovo-socio" className="btn-primary btn-sm"><Icon name="plus" /> Nuovo socio</a>
            <ActionsMenu label="Altro">
              <a href="/gestione/importa" className="actions-menu-item"><Icon name="upload" /> Importa</a>
            </ActionsMenu>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok === "invito-socio" ? <Notice tone="ok" className="mb-6">Invito socio inviato: link personale in attesa di attivazione.</Notice> : null}
      {ok === "invito-socio-revocato" ? <Notice tone="ok" className="mb-6">Invito socio revocato: il link non è più valido.</Notice> : null}

      {duplicates.length ? <section className="card mb-6 border-amber-300"><h2 className="panel-title">Possibili duplicati da verificare ({duplicates.length})</h2><p className="mt-2 text-sm text-nero/65">Anteprima sola lettura: nessuna fusione automatica. Apri le schede e decidi quale tenere.</p><div className="mt-3 space-y-2">{duplicates.slice(0,20).map(g=><div key={g.key} className="flex flex-wrap gap-2 rounded-xl bg-paper/60 px-4 py-3 text-sm">{g.members.map(m=><Link key={m.id} href={`/gestione/soci/${m.id}`} className="font-semibold underline">{fullName(m)} · {m.status||""}</Link>)}</div>)}</div></section> : null}
      {canWrite ? <details className="card mb-6" id="invito-guidato"><summary className="cursor-pointer list-none"><span className="panel-title">Invito socio guidato con ruoli e permessi</span><span className="mt-1 block text-sm text-nero/65">Scegli socio da dropdown, più ruoli e override; anteprima permessi effettivi prima invio. Permessi solo dopo wizard attivazione.</span></summary>
      <form action={sendMemberInviteAction} className="mt-5 grid gap-4">
        <div><label htmlFor="invite-member" className="label">Socio *</label><select id="invite-member" name="member_id" required className="select"><option value="">Scegli socio…</option>{members.filter((m:any)=>canShowMemberInvite(m)).map((m:any)=><option key={m.id} value={m.id}>{fullName(m)} · {m.email} · {m.status||""}</option>)}</select></div>
        {canInviteRoles ? <InviteGrantFields roles={inviteRoles.map((r:any)=>({id:r.id,name:r.name,description:r.description,permissions:r.id==="admin"?PERMISSIONS.map(p=>p.key):invitePerms[r.id]||[]}))} permissions={[...PERMISSIONS]} defaultRoleIds={["atleta"]} /> : <><input type="hidden" name="role_ids" value="atleta"/><p className="text-sm text-nero/65">Ruolo Atleta. Per ruoli staff serve permesso Utenti e ruoli: usa Gestione → Utenti e ruoli.</p></>}
        <div><label htmlFor="invite-days" className="label">Scadenza link</label><select id="invite-days" name="expires_days" className="select" defaultValue="14"><option value="7">7 giorni</option><option value="14">14 giorni</option><option value="30">30 giorni</option></select></div>
        <SubmitButton variant="primary" pendingLabel="Invio…">Invia invito guidato</SubmitButton>
      </form>
      <form action={revokeMemberInviteAction} className="mt-4 grid gap-3 border-t border-nero/10 pt-4 sm:grid-cols-[1fr_auto]"><div><label htmlFor="revoke-member" className="label">Revoca invito socio</label><select id="revoke-member" name="member_id" required className="select"><option value="">Scegli socio…</option>{members.filter((m:any)=>m.inviteStatus==="in_attesa").map((m:any)=><option key={m.id} value={m.id}>{fullName(m)} · invito in attesa</option>)}</select></div><SubmitButton variant="outline" className="self-end">Revoca link</SubmitButton></form>
      </details> : null}
      <ListToolbar action="/gestione/soci" q={q} placeholder="Nome, email, tessera, città…" total={members.length} shown={filtered.length} sort={sort} dir={dir} sortOptions={[{value:"nome",label:"Nome"},{value:"stato",label:"Stato"},{value:"scadenza",label:"Scadenza certificato"},{value:"iscrizione",label:"Iscrizione"},{value:"email",label:"Email"}]} fields={[{name:"coda",label:"Coda",value:coda,options:[{value:"da-approvare",label:"Da approvare"},{value:"iscrizione",label:"Richieste di iscrizione"},...(canWrite?[{value:"collegamento",label:"Collegamenti account"},{value:"cambio-email",label:"Cambi email invito"}]:[]),{value:"attivazione",label:"In attesa di attivazione"}]},{name:"stato",label:"Stato",value:stato,options:[{value:"in_attesa",label:"In attesa"},{value:"attivo",label:"Attivo"},{value:"sospeso",label:"Sospeso"},{value:"cessato",label:"Cessato"}]},{name:"email",label:"Email",value:email,options:[{value:"si",label:"Con email"},{value:"no",label:"Senza email"}]},{name:"certificato",label:"Certificato",value:certificato,options:[{value:"valido",label:"Valido"},{value:"in_scadenza",label:"In scadenza"},{value:"scaduto",label:"Scaduto"},{value:"assente",label:"Assente"},{value:"in_attesa",label:"In verifica"}]},{name:"tessera",label:"Tessera",value:tessera,options:[{value:"si",label:"Con tessera"},{value:"no",label:"Senza tessera"}]},{name:"ordine",label:"Ordine vestiario",value:ordine,options:[{value:"si",label:"Con ordine"},{value:"no",label:"Senza ordine"}]}]} />

      <div className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="panel-title">Elenco soci e richieste</h2>
            <p className="mt-1 text-sm text-nero/65">Le azioni di approvazione sono nelle righe qui sotto. Le schede già caricate in attesa di invito non sono richieste di iscrizione.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{filtered.length} risultati</span>
            <ActionsMenu label="Esporta">
              <a href={exportUrl("soci", "csv", { q, stato })} className="actions-menu-item"><Icon name="download" /> CSV</a>
              <a href={exportUrl("soci", "xlsx", { q, stato })} className="actions-menu-item"><Icon name="download" /> XLSX</a>
              <a href={exportUrl("miaasd", "csv", { q, stato })} className="actions-menu-item"><Icon name="download" /> CSV per MiaASD</a>
            </ActionsMenu>
          </div>
        </div>
        <div className="mb-4 flex flex-wrap gap-2" aria-label="Filtri rapidi coda soci">
          <Link href={queueHref("")} className={!coda ? "btn-dark btn-sm" : "btn-outline btn-sm"}>Tutte le schede ({members.length})</Link>
          <Link href={queueHref("da-approvare")} className={coda==="da-approvare" ? "btn-dark btn-sm" : "btn-outline btn-sm"}>Da approvare ({canWrite ? queueCounts.daApprovare : queueCounts.iscrizione})</Link>
          <Link href={queueHref("iscrizione")} className={coda==="iscrizione" ? "btn-dark btn-sm" : "btn-outline btn-sm"}>Iscrizioni ({queueCounts.iscrizione})</Link>
          {canWrite ? <Link href={queueHref("collegamento")} className={coda==="collegamento" ? "btn-dark btn-sm" : "btn-outline btn-sm"}>Collegamenti account ({queueCounts.collegamento})</Link> : null}
          {canWrite ? <Link href={queueHref("cambio-email")} className={coda==="cambio-email" ? "btn-dark btn-sm" : "btn-outline btn-sm"}>Cambi email ({queueCounts.cambioEmail})</Link> : null}
          <Link href={queueHref("attivazione")} className={coda==="attivazione" ? "btn-dark btn-sm" : "btn-outline btn-sm"}>In attesa di attivazione ({queueCounts.attivazione})</Link>
        </div>
        {filtered.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Socio</th>
                  <th>Contatti</th>
                  <th>Stato</th>
                  <th>Certificato</th>
                  <th>Iscritto dal</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {page.rows.map((m) => {
                  const st = certificateStatus(latest[m.id] || null);
                  const kinds = memberQueueKinds(m).filter((kind) => canWrite || kind === "iscrizione");
                  const linkTarget = m.linkSuggestedMemberId ? membersById.get(m.linkSuggestedMemberId) : null;
                  return (
                    <tr key={m.id}>
                      <td>
                        <div className="font-semibold">{fullName(m)}{m.enrollmentRequestNumber ? <span className="ml-2 font-mono text-xs font-semibold text-nero/60">{m.enrollmentRequestNumber}</span> : null}</div>
                        <div className="text-xs text-nero/65">{m.fiscalCode || "—"}{m.city ? ` · ${m.city}` : ""}</div>
                        {kinds.length ? <div className="mt-2 flex flex-wrap gap-1.5">{kinds.map((kind)=><Badge key={kind} tone="warn">{MEMBER_QUEUE_LABELS[kind]}</Badge>)}</div> : null}
                        {kinds.includes("iscrizione") ? <div className="mt-1 text-xs text-nero/65">Richiesta{m.joinedOn ? ` del ${formatDate(m.joinedOn)}` : ""}{m.enrollmentFormTitle ? ` · modulo «${m.enrollmentFormTitle}»` : ""}</div> : null}
                        {canWrite && kinds.includes("collegamento") ? <div className="mt-1 text-xs text-nero/65">Account separato → scheda {linkTarget ? fullName(linkTarget) : "originale"} · match {(m.linkMatchReasons||[]).join(", ") || "da verificare"}. Tessere/certificati restano sulla scheda originale finché approvi.</div> : null}
                        {canWrite && kinds.includes("cambio-email") ? <div className="mt-1 text-xs text-nero/65">Nuova email verificata: {m.emailChangeRequest.email}. Approvando, il vecchio invito viene revocato e va reinviato.</div> : null}
                        {!kinds.length && isMemberAwaitingActivation(m) ? <div className="mt-1 text-xs text-nero/65">Scheda già caricata: in attesa di invito/attivazione, non una richiesta da approvare.</div> : null}
                      </td>
                      <td>
                        <div className="text-sm">{m.email || "—"}</div>
                        <div className="text-xs text-nero/65">{m.phone || "—"}</div>
                      </td>
                      <td><Badge tone={m.status === "attivo" ? "ok" : m.status === "in_attesa" ? "warn" : "neutral"}>{m.status || "—"}</Badge></td>
                      <td><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td className="whitespace-nowrap text-nero/60">{m.joinedOn ? formatDate(m.joinedOn) : "—"}</td>
                      <td>
                        <div className="flex flex-wrap gap-2">
                          {canWrite && kinds.includes("iscrizione") ? <form action={adminSetMemberStatusAction}><input type="hidden" name="member_id" value={m.id} /><input type="hidden" name="status" value="attivo" /><SubmitButton variant="primary" className="btn-sm"><Icon name="check" /> Approva e attiva</SubmitButton></form> : null}
                          {canWrite && kinds.includes("collegamento") ? <><form action={adminApproveMemberLinkAction}><input type="hidden" name="request_id" value={m.id}/><input type="hidden" name="target_id" value={m.linkSuggestedMemberId}/><SubmitButton variant="primary" className="btn-sm">Approva collegamento</SubmitButton></form><form action={adminRejectMemberLinkAction}><input type="hidden" name="request_id" value={m.id}/><SubmitButton variant="outline" className="btn-sm">Rifiuta</SubmitButton></form></> : null}
                          {canWrite && kinds.includes("cambio-email") ? <><form action={adminDecideEmailChangeAction}><input type="hidden" name="member_id" value={m.id}/><input type="hidden" name="decision" value="approva"/><SubmitButton variant="primary" className="btn-sm">Approva email</SubmitButton></form><form action={adminDecideEmailChangeAction}><input type="hidden" name="member_id" value={m.id}/><input type="hidden" name="decision" value="rifiuta"/><SubmitButton variant="outline" className="btn-sm">Rifiuta</SubmitButton></form></> : null}
                          <Link href={`/gestione/soci/${m.id}`} className="btn-outline btn-sm">Scheda <Icon name="arrow" /></Link>
                          {canWrite && !kinds.length && canShowMemberInvite(m) ? (
                            <form action={sendMemberInviteAction}>
                              <input type="hidden" name="member_id" value={m.id} />
                              <SubmitButton variant="dark" className="btn-sm" pendingLabel="Invio…">{m.inviteSentAt ? "Reinvia invito" : "Invita ad attivare"}</SubmitButton>
                            </form>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Pagination basePath="/gestione/soci" params={sp} page={page} label="Pagine elenco soci" />
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-nero/20 bg-paper/60 px-5 py-10 text-center text-sm text-nero/65">
            {coda ? "Nessuna richiesta in questa coda." : members.length ? "Nessun socio corrisponde ai filtri." : "Nessun socio ancora inserito. Crea la prima scheda o importa l'elenco dal file Excel."}
          </div>
        )}
      </div>

      {canWrite ? (
        <details id="nuovo-socio" className="card mt-8" open={members.length === 0}>
          <summary className="cursor-pointer list-none">
            <span className="panel-title">Nuovo socio</span>
            <span className="mt-1 block text-sm text-nero/65">Crea manualmente una scheda anagrafica. Per import in blocco usa Importa dati.</span>
          </summary>
          <form action={adminCreateMemberAction} className="mt-6 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="nm-first">Nome *</label>
              <input id="nm-first" name="first_name" required className="input" />
            </div>
            <div>
              <label className="label" htmlFor="nm-last">Cognome *</label>
              <input id="nm-last" name="last_name" required className="input" />
            </div>
            <div>
              <label className="label" htmlFor="nm-email">Email</label>
              <input id="nm-email" name="email" type="email" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="nm-phone">Telefono</label>
              <input id="nm-phone" name="phone" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="nm-cf">Codice fiscale</label>
              <input id="nm-cf" name="fiscal_code" className="input uppercase" />
            </div>
            <div>
              <label className="label" htmlFor="nm-birth">Data di nascita</label>
              <input id="nm-birth" name="birth_date" type="date" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="nm-status">Stato</label>
              <select id="nm-status" name="status" className="select">
                <option value="attivo">Attivo</option>
                <option value="in_attesa">In attesa</option>
                <option value="sospeso">Sospeso</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="nm-joined">Iscritto dal</label>
              <input id="nm-joined" name="joined_on" type="date" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="nm-city">Città </label>
              <input id="nm-city" name="city" className="input" />
            </div>
            <div>
              <label className="label" htmlFor="nm-size">Taglia</label>
              <input id="nm-size" name="jersey_size" className="input" />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor="nm-notes">Note</label>
              <textarea id="nm-notes" name="notes" className="textarea" />
            </div>
            <div className="sm:col-span-2">
              <SubmitButton variant="primary">Crea scheda socio <Icon name="arrow" /></SubmitButton>
            </div>
          </form>
        </details>
      ) : null}
    </div>
  );
}

