import type { MetadataRoute } from "next";
import { posts } from "@/lib/posts";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...["", "/how-it-works", "/blog", "/privacy"].map((path) => ({ url: `${SITE_URL}${path || "/"}` })),
    ...posts.map((p) => ({ url: `${SITE_URL}/blog/${p.slug}`, lastModified: p.published })),
  ];
}
