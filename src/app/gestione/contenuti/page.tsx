import Link from "next/link";
import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { DEFAULT_PAGES } from "@/lib/defaults";
import { deleteNewsAction, saveNewsAction } from "@/app/actions";
import { formatDate, formatDateTime, getErrorMessage } from "@/lib/utils";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "Contenuti" };

export default async function AdminContentPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("content.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  let news: any[] = [], pages: any[] = [];
  let loadError = "";
  try {
    [news, pages] = await Promise.all([listAllDocs(COLLECTIONS.newsPosts, [], null, 1000), listAllDocs(COLLECTIONS.sitePages, [], null, 100)]);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  news.sort((a, b) => String(b.publishedAt || b.createdAt || "").localeCompare(String(a.publishedAt || a.createdAt || "")));
  const pageBySlug: Record<string, any> = {};
  for (const p of pages) pageBySlug[p.slug || p.id] = p;
  for (const p of DEFAULT_PAGES) {
    if (!pageBySlug[p.slug]) pageBySlug[p.slug] = { slug: p.slug, title: p.title, status: "published", bodyMd: p.body_md, subtitle: p.subtitle };
  }
  const allPages = Object.values(pageBySlug);
  const q=param(sp,"q"),stato=param(sp,"stato"),categoria=param(sp,"categoria"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const cats=[...new Set(news.map(n=>n.category).filter(Boolean))];
  const visibleNews=sortRows(news.filter(n=>matches(q,n.title,n.slug,n.category)&&(!stato||n.status===stato)&&(!categoria||n.category===categoria)),sort,dir,(n,k)=>k==="titolo"?n.title:k==="categoria"?n.category:n.publishedAt||n.createdAt||"",["data","titolo","categoria"],"data");
  const visiblePages=sortRows(allPages.filter(p=>matches(q,p.title,p.slug)&&(!stato||p.status===stato)),sort,dir,(p,k)=>p.title,["data","titolo","categoria"],"titolo");

  return (
    <div>
      <PageHeader
        kicker="Sito pubblico"
        title="Contenuti."
        intro="Gestisci news, pagine istituzionali e testi del sito. Le modifiche sono visibili subito dopo la pubblicazione."
        actions={
          <>
            <Link href="/gestione/guida" className="btn-outline btn-sm"><Icon name="file" /> Guida del gestionale</Link>
            <a href="#nuova-news" className="btn-primary btn-sm"><Icon name="plus" /> Nuova news</a>
          </>
        }
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
      {ok ? <Notice tone="ok" className="mb-6">Contenuto aggiornato ({ok}).</Notice> : null}

      <ListToolbar action="/gestione/contenuti" q={q} placeholder="Cerca news o pagina…" fields={[{name:"stato",label:"Stato",value:stato,options:[{value:"published",label:"Pubblicata"},{value:"draft",label:"Bozza"}]},{name:"categoria",label:"Categoria news",value:categoria,options:cats.map(c=>({value:c,label:c}))}]} sort={sort} dir={dir} sortOptions={[{value:"data",label:"Data"},{value:"titolo",label:"Titolo"},{value:"categoria",label:"Categoria"}]} total={news.length+allPages.length} shown={visibleNews.length+visiblePages.length}/>
      <section className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">News</h2>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{visibleNews.length} di {news.length} articoli</span>
        </div>
        {visibleNews.length ? (
          <div className="table-wrap">
            <table className="table-pb">
              <thead>
                <tr>
                  <th>Titolo</th>
                  <th>Categoria</th>
                  <th>Stato</th>
                  <th>Data</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visibleNews.map((n) => (
                  <tr key={n.id}>
                    <td>
                      <div className="font-semibold">{n.title}</div>
                      <div className="text-xs text-nero/65">/{n.slug}</div>
                    </td>
                    <td className="text-sm">{n.category || "Club"}</td>
                    <td><Badge tone={n.status === "published" ? "ok" : "warn"}>{n.status === "published" ? "Pubblicata" : "Bozza"}</Badge></td>
                    <td className="whitespace-nowrap text-xs text-nero/65">{formatDateTime(n.publishedAt || n.createdAt)}</td>
                    <td>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/gestione/contenuti/news/${n.id}`} className="btn-outline btn-sm">Modifica</Link>
                        {n.status === "published" ? <Link href={`/news/${n.slug}`} className="btn-ghost btn-sm">Apri <Icon name="external" /></Link> : null}
                        <form action={deleteNewsAction}>
                          <input type="hidden" name="news_id" value={n.id} />
                          <SubmitButton variant="ghost" className="btn-sm text-cyano-dark"><Icon name="trash" /></SubmitButton>
                        </form>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-nero/65">Nessuna news pubblicata. Crea il primo articolo dal modulo qui sotto.</p>}
      </section>

      <section className="card mt-6">
        <h2 className="panel-title mb-4">Pagine del sito</h2>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visiblePages.map((p) => (
            <div key={p.slug} className="flex items-center justify-between gap-3 rounded-xl border border-nero/10 bg-paper/60 px-4 py-3">
              <div>
                <div className="font-semibold">{p.title}</div>
                <div className="text-xs text-nero/65">/{p.slug} · {p.status === "draft" ? "bozza" : "pubblicata"}</div>
              </div>
              <Link href={`/gestione/contenuti/pagina/${p.slug}`} className="btn-outline btn-sm">Modifica</Link>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-nero/65">Le pagine disponibili sono Chi siamo (/club), Diventa socio (/diventa-socio) e Privacy (/privacy). I testi di contatti, home e footer si modificano da Impostazioni → Sito.</p>
      </section>

      <details id="nuova-news" className="card mt-8" open={news.length === 0}>
        <summary className="cursor-pointer list-none">
          <span className="panel-title">Nuova news</span>
          <span className="mt-1 block text-sm text-nero/65">Racconta una uscita, una gara o un avviso per il club. Puoi salvarla come bozza e pubblicarla dopo.</span>
        </summary>
        <form action={saveNewsAction} className="mt-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="f-title" className="label">Titolo *</label>
            <input id="f-title" name="title" required className="input" placeholder="Es. La prima uscita in collina" />
          </div>
          <div>
            <label htmlFor="f-category" className="label">Categoria</label>
            <input id="f-category" name="category" className="input" placeholder="Es. Club, Gare, Diario" />
          </div>
          <div>
            <label htmlFor="f-status" className="label">Stato</label>
            <select id="f-status" name="status" className="select">
              <option value="published">Pubblicata</option>
              <option value="draft">Bozza</option>
            </select>
          </div>
          <div>
            <label htmlFor="f-cover" className="label">Copertina (immagine)</label>
            <input id="f-cover" name="cover" type="file" accept="image/*" className="input py-2" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-excerpt" className="label">Sommario</label>
            <textarea id="f-excerpt" name="excerpt" className="textarea min-h-[70px]" placeholder="Una o due righe di introduzione." />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-body-md" className="label">Testo (Markdown semplice) *</label>
            <textarea id="f-body-md" name="body_md" required rows={10} className="textarea" placeholder={"Scrivi qui il racconto...\n\n## Un titolo di sezione\n\n- punto uno\n- punto due"} />
            <p className="hint">Supporta paragrafi, **grassetto**, titoli con ##, elenchi con - e link [testo](url). Niente HTML.</p>
          </div>
          <div className="sm:col-span-2">
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="notify_members" className="h-4 w-4" /> Avvisa i soci alla pubblicazione (bozza email + Telegram da approvare in Comunicazioni)</label>
            <SubmitButton variant="primary">Salva news <Icon name="arrow" /></SubmitButton>
          </div>
        </form>
      </details>
    </div>
  );
}

