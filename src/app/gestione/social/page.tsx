import { Badge, Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { deleteSocialPostAction, saveSocialPostAction } from "@/app/actions";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, listAllDocs } from "@/lib/data";
import { socialApiStatus } from "@/lib/social-feed";
import { formatDateTime, getErrorMessage } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Social gallery" };

function SocialForm({ post }: { post?: any }) {
  const prefix = post?.id || "new";
  return (
    <form action={saveSocialPostAction} className="grid gap-4 sm:grid-cols-2">
      {post ? <input type="hidden" name="social_post_id" value={post.id} /> : null}
      <div className="sm:col-span-2">
        <label htmlFor={`${prefix}-url`} className="label">Link diretto Instagram/Facebook *</label>
        <input id={`${prefix}-url`} name="url" type="url" required defaultValue={post?.url || ""} className="input" placeholder="https://www.instagram.com/p/… oppure https://www.facebook.com/…/posts/…" />
        <p className="hint">Niente scraping e niente password. I post di gruppo Facebook restano link cliccabili: Meta non offre embed ufficiali per i gruppi.</p>
      </div>
      <div>
        <label htmlFor={`${prefix}-title`} className="label">Titolo</label>
        <input id={`${prefix}-title`} name="title" defaultValue={post?.title || ""} className="input" placeholder="Es. Uscita in collina" />
      </div>
      <div>
        <label htmlFor={`${prefix}-status`} className="label">Stato / moderazione</label>
        <select id={`${prefix}-status`} name="status" defaultValue={post?.status || "draft"} className="select">
          <option value="draft">Bozza da approvare</option>
          <option value="published">Pubblicato in area soci</option>
          <option value="hidden">Nascosto</option>
        </select>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor={`${prefix}-caption`} className="label">Testo breve</label>
        <textarea id={`${prefix}-caption`} name="caption" defaultValue={post?.caption || ""} className="textarea min-h-[80px]" placeholder="Descrizione approvata dallo staff, senza dati personali non necessari." />
      </div>
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="consent_confirmed" defaultChecked={Boolean(post?.consentConfirmed)} className="checkbox mt-0.5" />
        <span>Confermo: contenuto ufficiale del club oppure consenso delle persone riconoscibili. Obbligatorio per pubblicare.</span>
      </label>
      <div className="sm:col-span-2">
        <SubmitButton variant="primary">{post ? "Salva modifiche" : "Aggiungi alla gallery"} <Icon name="arrow" /></SubmitButton>
      </div>
    </form>
  );
}

export default async function AdminSocialPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  await requireStaffPage("content.manage");
  let posts: any[] = [];
  let loadError = "";
  try {
    posts = await listAllDocs(COLLECTIONS.socialPosts, [], null, 200);
  } catch (error) {
    loadError = getErrorMessage(error);
  }
  posts.sort((a, b) => String(b.publishedAt || b.createdAt || "").localeCompare(String(a.publishedAt || a.createdAt || "")));
  const api = socialApiStatus();

  return (
    <div>
      <PageHeader
        kicker="Area soci"
        title="Social gallery."
        intro="Foto e contenuti Instagram/Facebook approvati dallo staff, visibili solo dopo accesso. Il sito pubblico mostra solo pulsanti Follow e invito ad accedere."
      />
      {loadError ? <Notice tone="error" className="mb-6">{loadError}</Notice> : null}
      {typeof sp.errore === "string" ? <Notice tone="error" className="mb-6">{sp.errore}</Notice> : null}
      {typeof sp.ok === "string" ? <Notice tone="ok" className="mb-6">Gallery social aggiornata.</Notice> : null}

      <section className="card mb-6">
        <h2 className="panel-title">Collegamento ufficiale Meta</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-nero/10 bg-paper/60 p-4">
            <Badge tone={api.instagram ? "ok" : "warn"}>{api.instagram ? "Instagram API configurata" : "Instagram API da configurare"}</Badge>
            <p className="mt-3 text-sm leading-relaxed text-nero/70">Serve account Instagram professionale, Meta app e token server-only nelle env Render <code>META_INSTAGRAM_USER_ID</code> e <code>META_INSTAGRAM_ACCESS_TOKEN</code>. Filippo inserisce il token lui stesso; mai in chat o nel repo.</p>
          </div>
          <div className="rounded-xl border border-nero/10 bg-paper/60 p-4">
            <Badge tone={api.facebook ? "ok" : "warn"}>{api.facebook ? "Facebook Page API configurata" : "Facebook API da configurare"}</Badge>
            <p className="mt-3 text-sm leading-relaxed text-nero/70">Il feed automatico richiede una Pagina Facebook, non il gruppo attuale: env <code>META_FACEBOOK_PAGE_ID</code> e <code>META_FACEBOOK_PAGE_ACCESS_TOKEN</code>. Intanto usa link approvati qui sotto.</p>
          </div>
        </div>
        <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-nero/70">
          <li>Verifica account professionale Instagram e Pagina Facebook ufficiale.</li>
          <li>Crea Meta app del club e richiedi permessi/review necessari.</li>
          <li>Inserisci ID e token solo nelle Environment Variables Render.</li>
          <li>Controlla qui gli stati e in Area soci → Social e foto.</li>
        </ol>
      </section>

      <details className="card mb-6" open={posts.length === 0}>
        <summary className="cursor-pointer list-none"><span className="panel-title">Aggiungi contenuto approvato</span></summary>
        <div className="mt-6"><SocialForm /></div>
      </details>

      <section className="card">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="panel-title">Contenuti moderati</h2>
          <span className="text-xs font-bold uppercase tracking-[0.12em] text-nero/60">{posts.length} contenuti</span>
        </div>
        {posts.length ? (
          <div className="space-y-4">
            {posts.map((post) => (
              <details key={post.id} className="rounded-xl border border-nero/10 bg-paper/60 p-4">
                <summary className="cursor-pointer">
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge tone={post.status === "published" ? "ok" : post.status === "hidden" ? "danger" : "warn"}>{post.status}</Badge>
                    <strong>{post.title || post.url}</strong>
                    <span className="text-xs text-nero/60">{post.platform} · {formatDateTime(post.publishedAt || post.createdAt)}</span>
                  </span>
                </summary>
                <div className="mt-5"><SocialForm post={post} /></div>
                <form action={deleteSocialPostAction} className="mt-4">
                  <input type="hidden" name="social_post_id" value={post.id} />
                  <SubmitButton variant="ghost" className="btn-sm text-cyano-dark"><Icon name="trash" /> Elimina dalla gallery</SubmitButton>
                </form>
              </details>
            ))}
          </div>
        ) : <p className="text-sm text-nero/65">Nessun contenuto approvato. Aggiungi il primo link ufficiale qui sopra.</p>}
      </section>
    </div>
  );
}
