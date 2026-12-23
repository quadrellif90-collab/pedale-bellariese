import type { Metadata } from "next";
import { ShareButtons } from "@/components/site/ShareButtons";
import { siteUrl } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CoverFrame } from "@/components/site/Cards";
import { Icon, Markdown } from "@/components/ui";
import { getNewsBySlug } from "@/lib/content";
import { formatDateLong } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const post = await getNewsBySlug(slug).catch(() => null);
  if (!post) return { title: "News" };
  const description = String(post.excerpt || post.bodyMd || "News del Pedale Bellariese.")
    .replace(/[#>*_`\[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  return {
    title: post.title,
    description,
    alternates: { canonical: `/news/${slug}` },
    openGraph: {
      type: "article",
      locale: "it_IT",
      title: `${post.title} · Pedale Bellariese`,
      description,
      url: `/news/${slug}`,
      publishedTime: post.publishedAt || post.createdAt || undefined,
      images: [{ url: "/opengraph-image", width: 1200, height: 630 }],
    },
    twitter: { card: "summary_large_image", title: post.title, description, images: ["/twitter-image"] },
  };
}

export default async function NewsDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const post = await getNewsBySlug(slug);
  if (!post) notFound();
  return (
    <article>
      <header className="border-b border-nero/10 bg-cream">
        <div className="container-pb max-w-4xl py-12 sm:py-16">
          <Link href="/news" className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-nero/65 hover:text-nero">
            <Icon name="arrow" className="rotate-180" /> Tutte le news
          </Link>
          <div className="mt-6 flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-nero/65">
            <span className="text-cyano-dark">{post.category || "Club"}</span>
            <span>·</span>
            <span>{formatDateLong(post.publishedAt || post.createdAt)}</span>
            {post.authorName ? (
              <>
                <span>·</span>
                <span>{post.authorName}</span>
              </>
            ) : null}
          </div>
          <h1 className="display mt-3 text-5xl sm:text-6xl">{post.title}</h1>
            <ShareButtons title={post.title} url={`${siteUrl()}/news/${slug}`} />
          {post.excerpt ? <p className="mt-5 text-lg leading-relaxed text-nero/65">{post.excerpt}</p> : null}
        </div>
      </header>
      <div className="container-pb max-w-4xl py-10">
        <CoverFrame fileId={post.coverFileId} label={post.category || "News"} className="mb-10 h-64 w-full rounded-2xl border border-nero/10 sm:h-96" />
        <Markdown content={post.bodyMd || ""} />
        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-nero/10 pt-6">
          <Link href="/news" className="btn-outline btn-sm"><Icon name="arrow" className="rotate-180" /> Torna alle news</Link>
          <Link href="/registrati" className="text-sm font-bold text-nero underline decoration-cyano decoration-2 underline-offset-4">Entra nel club <Icon name="arrow" className="ml-1 inline" /></Link>
        </div>
      </div>
    </article>
  );
}

