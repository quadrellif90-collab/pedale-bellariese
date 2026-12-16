import { Badge, Icon, Notice, PageHeader } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { listAllRows, mediaUrl } from "@/lib/appwrite/server";
import { deleteSponsorAction, saveSponsorAction } from "@/app/actions";
import { getErrorMessage } from "@/lib/utils";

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
    sponsors = await listAllRows("sponsors", [], 200);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  sponsors.sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0));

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

      <section className="card">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="panel-title">Sponsor registrati</h2>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/40">{sponsors.length} sponsor</span>
        </div>
        {sponsors.length ? (
          <div className="space-y-4">
            {sponsors.map((s) => {
              const logo = mediaUrl(s.logo_file_id);
              return (
                <article key={s.$id} className="rounded-xl border border-nero/10 bg-paper/60 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      {logo ? (
                        <img src={logo} alt={s.name || "Sponsor"} className="h-12 w-12 rounded-lg border border-nero/10 bg-white object-contain p-1" />
                      ) : null}
                      <div>
                        <div className="font-display text-2xl font-bold uppercase leading-none tracking-tight">{s.name}</div>
                        <div className="mt-1 text-xs text-nero/50">{s.tier || "Sponsor"}{s.url ? ` Â· ${s.url}` : ""}</div>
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
                      <input type="hidden" name="sponsor_id" value={s.$id} />
                      <div>
                        <label className="label">Nome *</label>
                        <input name="name" defaultValue={s.name || ""} required className="input" />
                      </div>
                      <div>
                        <label className="label">Link</label>
                        <input name="url" defaultValue={s.url || ""} className="input" placeholder="https://..." />
                      </div>
                      <div>
                        <label className="label">Livello / categoria</label>
                        <input name="tier" defaultValue={s.tier || ""} className="input" placeholder="Es. Main sponsor" />
                      </div>
                      <div>
                        <label className="label">Ordine</label>
                        <input name="sort_order" type="number" defaultValue={Number(s.sort_order || 0)} className="input" />
                      </div>
                      <div>
                        <label className="label">Nuovo logo</label>
                        <input name="logo" type="file" accept="image/*" className="input py-2" />
                      </div>
                      <div className="flex items-end">
                        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked={s.active !== false} className="checkbox" /> Attivo nella home</label>
                      </div>
                      <div className="flex flex-wrap gap-2 sm:col-span-2">
                        <button type="submit" className="btn-primary btn-sm">Salva sponsor</button>
                      </div>
                    </form>
                    <form action={deleteSponsorAction} className="mt-2">
                      <input type="hidden" name="sponsor_id" value={s.$id} />
                      <button type="submit" className="btn-ghost btn-sm text-cyano"><Icon name="trash" /> Elimina sponsor</button>
                    </form>
                  </details>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-nero/55">Nessuno sponsor inserito. Aggiungi il primo dal modulo qui sotto.</p>
        )}
      </section>

      <details id="nuovo-sponsor" className="card mt-8" open={sponsors.length === 0}>
        <summary className="cursor-pointer list-none">
          <span className="panel-title">Nuovo sponsor</span>
          <span className="mt-1 block text-sm text-nero/55">Nella home compare con il nome e, se caricato, il logo. I link si aprono in una nuova scheda.</span>
        </summary>
        <form action={saveSponsorAction} className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Nome *</label>
            <input name="name" required className="input" placeholder="Es. Cicli Riviera" />
          </div>
          <div>
            <label className="label">Link</label>
            <input name="url" className="input" placeholder="https://..." />
          </div>
          <div>
            <label className="label">Livello / categoria</label>
            <input name="tier" className="input" placeholder="Es. Gold, Fornitore" />
          </div>
          <div>
            <label className="label">Ordine</label>
            <input name="sort_order" type="number" defaultValue={0} className="input" />
          </div>
          <div>
            <label className="label">Logo</label>
            <input name="logo" type="file" accept="image/*" className="input py-2" />
          </div>
          <div className="flex items-end">
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="active" defaultChecked className="checkbox" /> Attivo nella home</label>
          </div>
          <div className="sm:col-span-2">
            <button type="submit" className="btn-primary">Crea sponsor <Icon name="arrow" /></button>
          </div>
        </form>
      </details>
    </div>
  );
}

