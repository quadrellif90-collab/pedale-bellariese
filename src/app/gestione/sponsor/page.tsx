import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { listAllDocs, COLLECTIONS, orderBy } from "@/lib/data";
import { mediaUrl } from "@/lib/storage";
import { deleteSponsorAction, saveSponsorAction } from "@/app/actions";
import { getErrorMessage } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Sponsor" };

export default async function AdminSponsorsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("content.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  let sponsors: any[] = [];
  let loadError = "";
  try {
    sponsors = await listAllDocs(COLLECTIONS.sponsors, [], orderBy("sortOrder", "asc"), 200);
  } catch (error) {
    loadError = getErrorMessage(error);
  }

  const q=param(sp,"q"),stato=param(sp,"stato"),livello=param(sp,"livello"),sort=param(sp,"sort")||"ordine",dir=param(sp,"dir")||"asc";
  const tiers=[...new Set(sponsors.map(s=>s.tier).filter(Boolean))];
  const visibleSponsors=sortRows(sponsors.filter(s=>matches(q,s.name,s.tier,s.url)&&(!stato||(stato==="attivo"?s.active:!s.active))&&(!livello||s.tier===livello)),sort,dir,(s,k)=>k==="nome"?s.name:k==="livello"?s.tier:Number(s.sort_order??s.sortOrder??0),["ordine","nome","livello"],"ordine");
  return (
    <div>
      <PageHeader
        kicker="Sito pubblico"
        title="Sponsor."
        intro="Gestisci gli sponsor mostrati nella home del sito: nome, link, livello, logo e ordine di comparsa."
        actions={<a href="#nuovo-sponsor" className="btn-primary btn-sm"><Icon name="plus" /> Nuovo sponsor</a>}
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok ? <Notice tone="ok" className="mb-6">Operazione completata ({ok}).</Notice> : null}

      <ListToolbar action="/gestione/sponsor" q={q} placeholder="Cerca sponsor…" fields={[{name:"stato",label:"Stato",value:stato,options:[{value:"attivo",label:"Attivo"},{value:"disattivo",label:"Disattivo"}]},{name:"livello",label:"Livello",value:livello,options:tiers.map(t=>({value:t,label:t}))}]} sort={sort} dir={dir} sortOptions={[{value:"ordine",label:"Ordine vetrina"},{value:"nome",label:"Nome"},{value:"livello",label:"Livello"}]} total={sponsors.length} shown={visibleSponsors.length}/>
      <section className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Sponsor registrati</h2>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{visibleSponsors.length} di {sponsors.length} sponsor</span>
        </div>
        {visibleSponsors.length ? (
          <div className="space-y-4">
            {visibleSponsors.map((s) => {
              const logo = mediaUrl(s.logoFileId);
              return (
                <article key={s.id} className="rounded-xl border border-nero/10 bg-paper/60 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {logo ? (
                        <img src={logo} alt={s.name || "Sponsor"} className="h-12 w-12 rounded-lg border border-nero/10 bg-white object-contain p-1" />
                      ) : null}
                      <div>
                        <div className="font-display text-2xl font-bold uppercase leading-none tracking-tight">{s.name}</div>
                        <div className="mt-1 text-xs text-nero/65">{s.tier || "Sponsor"}{s.url ? ` · ${s.url}` : ""}</div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={s.active ? "ok" : "neutral"}>{s.active ? "Attivo" : "Disattivo"}</Badge>
                      <Badge tone="neutral">Ordine {Number(s.sort_order || 0)}</Badge>
                    </div>
                  </div>
                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.08em] text-nero">Modifica sponsor</summary>
                    <form action={saveSponsorAction} className="mt-3 grid gap-3 sm:grid-cols-2">
                      <input type="hidden" name="sponsor_id" value={s.id} />
                      <div>
                        <label htmlFor="f-name" className="label">Nome *</label>
                        <input id="f-name" name="name" defaultValue={s.name || ""} required className="input" />
                      </div>
                      <div>
                        <label htmlFor="f-url" className="label">Link</label>
                        <input id="f-url" name="url" defaultValue={s.url || ""} className="input" placeholder="https://..." />
                      </div>
                      <div>
                        <label htmlFor="f-tier" className="label">Livello / categoria</label>
                        <input id="f-tier" name="tier" defaultValue={s.tier || ""} className="input" placeholder="Es. Main sponsor" />
                      </div>
                      <div>
                        <label htmlFor="f-sort-order" className="label">Ordine</label>
                        <input id="f-sort-order" name="sort_order" type="number" defaultValue={Number(s.sort_order || 0)} className="input" />
                      </div>
                      <div>
                        <label htmlFor="f-logo" className="label">Nuovo logo</label>
                        <input id="f-logo" name="logo" type="file" accept="image/*" className="input py-2" />
                      </div>
                      <div className="flex items-end">
                        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked={s.active !== false} className="checkbox" /> Attivo nella home</label>
                      </div>
                      <div className="flex flex-wrap gap-2 sm:col-span-2">
                        <SubmitButton variant="primary" className="btn-sm">Salva sponsor</SubmitButton>
                      </div>
                    </form>
                    <form action={deleteSponsorAction} className="mt-2">
                      <input type="hidden" name="sponsor_id" value={s.id} />
                      <SubmitButton variant="ghost" className="btn-sm text-cyano-dark"><Icon name="trash" /> Elimina sponsor</SubmitButton>
                    </form>
                  </details>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-nero/65">Nessuno sponsor inserito. Aggiungi il primo dal modulo qui sotto.</p>
        )}
      </section>

      <details id="nuovo-sponsor" className="card mt-8" open={sponsors.length === 0}>
        <summary className="cursor-pointer list-none">
          <span className="panel-title">Nuovo sponsor</span>
          <span className="mt-1 block text-sm text-nero/65">Nella home compare con il nome e, se caricato, il logo. I link si aprono in una nuova scheda.</span>
        </summary>
        <form action={saveSponsorAction} className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="f-name-2" className="label">Nome *</label>
            <input id="f-name-2" name="name" required className="input" placeholder="Es. Cicli Riviera" />
          </div>
          <div>
            <label htmlFor="f-url-2" className="label">Link</label>
            <input id="f-url-2" name="url" className="input" placeholder="https://..." />
          </div>
          <div>
            <label htmlFor="f-tier-2" className="label">Livello / categoria</label>
            <input id="f-tier-2" name="tier" className="input" placeholder="Es. Gold, Fornitore" />
          </div>
          <div>
            <label htmlFor="f-sort-order-2" className="label">Ordine</label>
            <input id="f-sort-order-2" name="sort_order" type="number" defaultValue={0} className="input" />
          </div>
          <div>
            <label htmlFor="f-logo-2" className="label">Logo</label>
            <input id="f-logo-2" name="logo" type="file" accept="image/*" className="input py-2" />
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked className="checkbox" /> Attivo nella home</label>
          </div>
          <div className="sm:col-span-2">
            <SubmitButton variant="primary">Crea sponsor <Icon name="arrow" /></SubmitButton>
          </div>
        </form>
      </details>
    </div>
  );
}

