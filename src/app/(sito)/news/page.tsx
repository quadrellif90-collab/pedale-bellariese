import Link from "next/link";
import { NewsCard } from "@/components/site/Cards";
import { EmptyState, SectionHead } from "@/components/ui";
import { getPublishedNews } from "@/lib/content";
import { ListToolbar } from "@/components/ListToolbar";
import { matches, param, sortRows } from "@/lib/list-filters";


export const dynamic = "force-dynamic";

export const metadata = { title: "News" };

export default async function NewsPage({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const sp=await searchParams; const q=param(sp,"q"),categoria=param(sp,"categoria"),sort=param(sp,"sort")||"data",dir=param(sp,"dir")||"desc";
  const allNews = await getPublishedNews(100);
  const cats=[...new Set(allNews.map(n=>n.category).filter(Boolean))];
  const news=sortRows(allNews.filter(n=>matches(q,n.title,n.excerpt,n.category,n.bodyMd)&&(!categoria||n.category===categoria)),sort,dir,(n,k)=>k==="titolo"?n.title:k==="categoria"?n.category:n.publishedAt||n.createdAt||"",["data","titolo","categoria"],"data");
  const [featured, ...rest] = news;
  return (
    <div className="container-pb py-14 sm:py-20">
      <SectionHead kicker="Diario di bordo" title="News dal club." intro="Storie di strada, avvisi, trasferte e appuntamenti del Pedale Bellariese." />
      <ListToolbar action="/news" q={q} placeholder="Cerca news…" fields={[{name:"categoria",label:"Categoria",value:categoria,options:cats.map(c=>({value:c,label:c}))}]} sort={sort} dir={dir} sortOptions={[{value:"data",label:"Data"},{value:"titolo",label:"Titolo"},{value:"categoria",label:"Categoria"}]} total={allNews.length} shown={news.length}/>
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

