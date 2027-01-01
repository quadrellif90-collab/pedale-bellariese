import Link from "next/link";
import { NewsCard } from "@/components/site/Cards";
import { EmptyState, SectionHead } from "@/components/ui";
import { getPublishedNews } from "@/lib/content";

export const dynamic = "force-dynamic";

export const metadata = { title: "News" };

export default async function NewsPage() {
  const news = await getPublishedNews(40);
  const [featured, ...rest] = news;
  return (
    <div className="container-pb py-14 sm:py-20">
      <SectionHead kicker="Diario di bordo" title="News dal club." intro="Storie di strada, avvisi, trasferte e appuntamenti del Pedale Bellariese." />
      {featured ? (
        <div className="space-y-12">
          <NewsCard post={featured} featured />
          {rest.length ? (
            <div className="grid gap-10 border-t border-nero/10 pt-12 sm:grid-cols-2 lg:grid-cols-3">
              {rest.map((post) => (
                <NewsCard key={post.id} post={post} />
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <EmptyState title="Ancora nessuna news pubblicata" text="La redazione del club sta preparando i primi racconti. Iscriviti alla mailing list o seguici sui social per non perdere gli aggiornamenti.">
          <Link href="/contatti" className="btn-primary btn-sm">Iscriviti agli aggiornamenti</Link>
          <Link href="/eventi" className="btn-outline btn-sm">Vedi gli eventi</Link>
        </EmptyState>
      )}
    </div>
  );
}

