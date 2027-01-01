import Link from "next/link";
import { Icon, Notice, PageHeader, SubmitButton } from "@/components/ui";
import { saveGuideAction } from "@/app/actions";
import { requireStaffPage } from "@/lib/auth";
import { readGuideMarkdown } from "@/lib/guide-server";

export const dynamic = "force-dynamic";

export const metadata = { title: "Guida del gestionale" };

export default async function AdminGuidePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  await requireStaffPage("content.manage");
  const markdown = await readGuideMarkdown();
  const ok = typeof sp.ok === "string" ? sp.ok : "";
  const errore = typeof sp.errore === "string" ? sp.errore : "";

  return (
    <div>
      <Link
        href="/gestione/contenuti"
        className="mb-5 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero"
      >
        <Icon name="arrow" className="rotate-180" /> Contenuti
      </Link>
      <PageHeader
        kicker="Contenuti"
        title="Guida del gestionale."
        intro="La pagina pubblica /guida e l'elenco di /llms.txt vengono dallo stesso file Markdown del repository (content/guida.md), letto lato server. I titoli con ## diventano le sezioni dell'indice."
        actions={
          <>
            <Link href="/guida" className="btn-outline btn-sm">
              <Icon name="external" /> Apri guida
            </Link>
            <a href="/llms.txt" target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">
              <Icon name="external" /> llms.txt
            </a>
          </>
        }
      />
      {ok === "salvato" ? <Notice tone="ok" className="mb-6">Guida salvata.</Notice> : null}
      {errore ? <Notice tone="error" className="mb-6">{errore}</Notice> : null}

      <form action={saveGuideAction} className="card grid gap-4">
        <div>
          <label htmlFor="guide-markdown" className="label">Testo della guida (Markdown semplice)</label>
          <textarea
            id="guide-markdown"
            name="markdown"
            rows={30}
            defaultValue={markdown}
            required
            className="textarea font-mono text-[13px]"
          />
          <p className="hint">
            Usa ## per le sezioni dell&apos;indice (per esempio ## Soci), ### per i sottotitoli, - per gli elenchi,
            **grassetto** e [testo](url) per i link. Niente HTML.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <SubmitButton variant="primary">
            Salva guida <Icon name="check" />
          </SubmitButton>
          <Link href="/gestione/contenuti" className="btn-outline">Annulla</Link>
        </div>
      </form>
    </div>
  );
}
