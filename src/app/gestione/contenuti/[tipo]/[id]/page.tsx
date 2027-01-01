import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { requireStaffPage } from "@/lib/auth";
import { COLLECTIONS, getDoc } from "@/lib/firebase";
import { DEFAULT_PAGES } from "@/lib/defaults";
import { saveNewsAction, savePageAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export default async function EditContentPage({
  params,
  searchParams,
}: {
  params: Promise<{ tipo: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { tipo, id } = await params;
  const sp = await searchParams;
  await requireStaffPage("content.manage");
  const errore = typeof sp.errore === "string" ? sp.errore : "";
  const back = "/gestione/contenuti";

  if (tipo === "news") {
    const news = await getDoc(COLLECTIONS.newsPosts, id).catch(() => null);
    if (!news) notFound();
    return (
      <div>
        <Link href={back} className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero">
          <Icon name="arrow" className="rotate-180" /> Contenuti
        </Link>
        <PageHeader kicker="News" title="Modifica articolo" intro={news.title} actions={news.status === "published" ? <Link href={`/news/${news.slug}`} className="btn-outline btn-sm">Apri sul sito <Icon name="external" /></Link> : null} />
        {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
        <form action={saveNewsAction} className="card grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="news_id" value={news.id} />
          <div>
            <label htmlFor="f-title" className="label">Titolo *</label>
            <input id="f-title" name="title" required defaultValue={news.title || ""} className="input" />
          </div>
          <div>
            <label htmlFor="f-slug" className="label">Slug (URL)</label>
            <input id="f-slug" name="slug" defaultValue={news.slug || ""} className="input" />
          </div>
          <div>
            <label htmlFor="f-category" className="label">Categoria</label>
            <input id="f-category" name="category" defaultValue={news.category || ""} className="input" />
          </div>
          <div>
            <label htmlFor="f-status" className="label">Stato</label>
            <select id="f-status" name="status" defaultValue={news.status || "draft"} className="select">
              <option value="published">Pubblicata</option>
              <option value="draft">Bozza</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-excerpt" className="label">Sommario</label>
            <textarea id="f-excerpt" name="excerpt" defaultValue={news.excerpt || ""} className="textarea min-h-[70px]" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-body-md" className="label">Testo (Markdown semplice)</label>
            <textarea id="f-body-md" name="body_md" rows={14} defaultValue={news.bodyMd || ""} className="textarea" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-cover" className="label">Sostituisci copertina</label>
            <input id="f-cover" name="cover" type="file" accept="image/*" className="input py-2" />
          </div>
          <div className="sm:col-span-2 flex flex-wrap gap-3">
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="notify_members" className="h-4 w-4" /> Avvisa i soci alla pubblicazione (bozza email + Telegram da approvare in Comunicazioni)</label>
            <SubmitButton variant="primary">Salva modifiche <Icon name="check" /></SubmitButton>
            <Link href={back} className="btn-outline">Annulla</Link>
          </div>
        </form>
      </div>
    );
  }

  if (tipo === "pagina") {
    const slug = id;
    const stored = await getDoc(COLLECTIONS.sitePages, slug).catch(() => null);
    const fallback = DEFAULT_PAGES.find((p) => p.slug === slug);
    const page = stored || (fallback ? { slug, title: fallback.title, subtitle: fallback.subtitle, bodyMd: fallback.body_md, status: "published" } : null);
    if (!page) notFound();
    const publicPath = slug === "chi-siamo" ? "/club" : `/${slug}`;
    return (
      <div>
        <Link href={back} className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero">
          <Icon name="arrow" className="rotate-180" /> Contenuti
        </Link>
        <PageHeader kicker="Pagina del sito" title="Modifica pagina" intro={`/${slug}`} actions={<Link href={publicPath} className="btn-outline btn-sm">Apri sul sito <Icon name="external" /></Link>} />
        {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}
        <form action={savePageAction} className="card grid gap-4">
          <input type="hidden" name="slug" value={slug} />
          <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
            <div>
              <label htmlFor="f-title-2" className="label">Titolo *</label>
              <input id="f-title-2" name="title" required defaultValue={page.title || ""} className="input" />
            </div>
            <div>
              <label htmlFor="f-status-2" className="label">Stato</label>
              <select id="f-status-2" name="status" defaultValue={page.status || "published"} className="select">
                <option value="published">Pubblicata</option>
                <option value="draft">Bozza</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="f-subtitle" className="label">Sottotitolo</label>
            <input id="f-subtitle" name="subtitle" defaultValue={page.subtitle || ""} className="input" />
          </div>
          <div>
            <label htmlFor="f-body-md-2" className="label">Testo (Markdown semplice)</label>
            <textarea id="f-body-md-2" name="body_md" rows={18} defaultValue={page.bodyMd || ""} className="textarea" />
            <p className="hint">Nella privacy puoi usare il segnaposto {"{email}"}: verrà sostituito con l'email del club.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <SubmitButton variant="primary">Salva pagina <Icon name="check" /></SubmitButton>
            <Link href={back} className="btn-outline">Annulla</Link>
          </div>
        </form>
      </div>
    );
  }

  notFound();
}

