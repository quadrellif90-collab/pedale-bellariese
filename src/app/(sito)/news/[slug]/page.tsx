import Link from "next/link";
import { notFound } from "next/navigation";
import { CoverFrame } from "@/components/site/Cards";
import { Icon, Markdown } from "@/components/ui";
import { getNewsBySlug } from "@/lib/content";
import { formatDateLong } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function NewsDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getNewsBySlug(slug);
  if (!post) notFound();
  return (
    <article>
      <header className="border-b border-nero/10 bg-cream">
        <div className="container-pb max-w-4xl py-12 sm:py-16">
          <Link href="/news" className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/50 hover:text-nero">
            <Icon name="arrow" className="rotate-180" /> Tutte le news
          </Link>
          <div className="mt-6 flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-nero/45">
            <span className="text-cyano">{post.category || "Club"}</span>
            <span>Â·</span>
            <span>{formatDateLong(post.published_at || post.created_at)}</span>
            {post.author_name ? (
              <>
                <span>Â·</span>
                <span>{post.author_name}</span>
              </>
            ) : null}
          </div>
          <h1 className="display mt-3 text-5xl sm:text-6xl">{post.title}</h1>
          {post.excerpt ? <p className="mt-5 text-lg leading-relaxed text-nero/65">{post.excerpt}</p> : null}
        </div>
      </header>
      <div className="container-pb max-w-4xl py-10">
        <CoverFrame fileId={post.cover_file_id} label={post.category || "News"} className="mb-10 h-64 w-full rounded-2xl border border-nero/10 sm:h-96" />
        <Markdown content={post.body_md || ""} />
        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-nero/10 pt-6">
          <Link href="/news" className="btn-outline btn-sm"><Icon name="arrow" className="rotate-180" /> Torna alle news</Link>
          <Link href="/registrati" className="text-sm font-bold text-nero underline decoration-cyano decoration-2 underline-offset-4">Entra nel club <Icon name="arrow" className="ml-1 inline" /></Link>
        </div>
      </div>
    </article>
  );
}

