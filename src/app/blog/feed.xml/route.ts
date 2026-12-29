import { posts } from "@/lib/posts";
import { SITE_NAME, SITE_URL } from "@/lib/site";

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function GET() {
  const items = posts.map((p) => {
    const url = `${SITE_URL}/blog/${p.slug}`;
    return `<item><title>${escape(p.title)}</title><link>${url}</link><guid>${url}</guid><pubDate>${new Date(p.published).toUTCString()}</pubDate><description>${escape(p.description)}</description></item>`;
  });
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${SITE_NAME} guides</title><link>${SITE_URL}/blog</link><description>Website security and SEO guides</description>${items.join("")}</channel></rss>`,
    { headers: { "Content-Type": "application/rss+xml; charset=utf-8" } }
  );
}
