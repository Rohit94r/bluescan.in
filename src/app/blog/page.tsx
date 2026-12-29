import type { Metadata } from "next";
import Link from "next/link";
import { PageTitle, SitePage } from "@/components/SitePage";
import { formatDate, posts } from "@/lib/posts";

const description = "Practical guides to website security, email authentication and technical SEO, written to help you fix what a scan finds.";
export const metadata: Metadata = {
  title: "Website Security and SEO Guides",
  description,
  alternates: { canonical: "/blog", types: { "application/rss+xml": "/blog/feed.xml" } },
};

export default function BlogPage() {
  return (
    <SitePage>
      <PageTitle title="Guides" intro="How to fix what a scan finds." />
      <ul className="mt-8 divide-y divide-light-outline-variant dark:divide-dark-outline-variant/60">
        {posts.map((p) => (
          <li key={p.slug} className="py-6">
            <h2 className="font-headline text-xl font-semibold"><Link href={`/blog/${p.slug}`} className="hover:underline">{p.title}</Link></h2>
            <p className="mt-2 text-light-on-surface-variant dark:text-dark-on-surface-variant">{p.description}</p>
            <time dateTime={p.published} className="mt-2 block text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">{formatDate(p.published)}</time>
          </li>
        ))}
      </ul>
    </SitePage>
  );
}
