import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageTitle, Prose, SitePage } from "@/components/SitePage";
import { formatDate, getPost, posts } from "@/lib/posts";
import { jsonLd, SITE_NAME, SITE_URL } from "@/lib/site";

// Unknown slugs must finish rendering before the response starts, so they return a real 404 status.
export const ensureStatic = "navigation";
export const generateStaticParams = () => posts.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: PageProps<"/blog/[slug]">): Promise<Metadata> {
  const post = getPost((await params).slug);
  if (!post) return { title: "Not found" };
  return {
    title: { absolute: post.title },
    description: post.description,
    alternates: { canonical: `/blog/${post.slug}` },
    openGraph: { type: "article", title: post.title, description: post.description, publishedTime: post.published, url: `/blog/${post.slug}`, siteName: SITE_NAME },
  };
}

export default async function PostPage({ params }: PageProps<"/blog/[slug]">) {
  const post = getPost((await params).slug);
  if (!post) notFound();
  const publisher = { "@type": "Organization", name: SITE_NAME, url: SITE_URL };
  return (
    <SitePage>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={jsonLd({
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: post.title,
          description: post.description,
          datePublished: post.published,
          mainEntityOfPage: `${SITE_URL}/blog/${post.slug}`,
          author: publisher,
          publisher,
        })}
      />
      <article>
        <PageTitle title={post.title} intro={post.intro} />
        <p className="mt-4 text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
          By {SITE_NAME}, <time dateTime={post.published}>{formatDate(post.published)}</time>
        </p>
        {post.sections.map((s) => (
          <Prose key={s.heading} heading={s.heading}>
            {s.paragraphs.map((p) => <p key={p}>{p}</p>)}
            {s.list && <ul>{s.list.map((item) => <li key={item}>{item}</li>)}</ul>}
            {s.code && (
              <pre className="overflow-x-auto rounded-xl bg-light-surface-container dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-4 text-[13px] font-mono"><code>{s.code}</code></pre>
            )}
          </Prose>
        ))}
      </article>
    </SitePage>
  );
}
