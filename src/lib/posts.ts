export interface Section {
  heading: string;
  paragraphs: string[];
  list?: string[];
  code?: string;
}

export interface Post {
  slug: string;
  title: string;
  description: string;
  published: string;
  intro: string;
  sections: Section[];
}

export const posts: Post[] = [
  {
    slug: "http-security-headers",
    title: "HTTP security headers: what to set and why",
    description: "The response headers that protect visitors, sensible starting values, and how to roll out a Content-Security-Policy without breaking your site.",
    published: "2026-12-22",
    intro: "Security headers are instructions your server sends with each page. Browsers follow them, so a few lines of configuration can stop whole classes of attack. Start with the safe ones today and treat the content policy as a small project.",
    sections: [
      {
        heading: "Set these four right away",
        paragraphs: ["These rarely break anything. The exception is framing: if a partner embeds your pages, list that partner in frame-ancestors instead of 'self' alone."],
        code: "Strict-Transport-Security: max-age=31536000; includeSubDomains\nX-Content-Type-Options: nosniff\nContent-Security-Policy: frame-ancestors 'self'\nReferrer-Policy: strict-origin-when-cross-origin",
      },
      {
        heading: "Check your subdomains before enabling HSTS",
        paragraphs: [
          "Strict-Transport-Security tells browsers to refuse plain HTTP for your domain. With includeSubDomains, that covers every subdomain, including internal tools that may still run on HTTP.",
          "Browsers remember the setting for as long as max-age says. Begin with a short value such as 300 seconds, confirm everything works, then raise it to a year.",
        ],
      },
      {
        heading: "Roll out Content-Security-Policy in stages",
        paragraphs: ["A content policy limits where scripts may come from, which makes injected scripts much harder to run. It is also the header most likely to break a site, so test it first."],
        list: [
          "Send the policy as Content-Security-Policy-Report-Only and collect the violations.",
          "Remove or allow each script the reports mention.",
          "Replace 'unsafe-inline' with nonces or hashes. A policy that allows inline scripts gives little protection against injection.",
          "Switch to the enforcing header once the reports are quiet.",
        ],
      },
      {
        heading: "Turn off features you do not use",
        paragraphs: ["Permissions-Policy blocks browser features for your pages and anything embedded in them. If you never use the camera, microphone or location, say so."],
        code: "Permissions-Policy: camera=(), microphone=(), geolocation=()",
      },
    ],
  },
  {
    slug: "spf-dkim-dmarc",
    title: "SPF, DKIM and DMARC: stop others sending mail as you",
    description: "How the three email authentication records work together, the mistakes that leave a domain open to spoofing, and a safe order for turning on enforcement.",
    published: "2026-12-22",
    intro: "Anyone can put your domain in the From line of an email. SPF, DKIM and DMARC let receiving servers tell the difference between your mail and a forgery. You need all three, and DMARC is the one that acts on the result.",
    sections: [
      {
        heading: "What each record does",
        paragraphs: [],
        list: [
          "SPF lists the servers allowed to send mail for your domain.",
          "DKIM adds a signature to each message, which receivers check against a public key in your DNS.",
          "DMARC checks that SPF or DKIM passed for the same domain people see in the From line, and says what to do when neither did.",
        ],
      },
      {
        heading: "Common SPF mistakes",
        paragraphs: ["A domain must have exactly one SPF record. Two records cause an error for receivers, which often happens when a new mail tool is added. SPF is also limited to 10 DNS lookups, so remove services you no longer use."],
        code: "v=spf1 include:_spf.example.com -all",
      },
      {
        heading: "A DMARC policy of none does not block anything",
        paragraphs: ["The value p=none only asks for reports. It is the right place to start, but a domain left there can still be spoofed. Many domains never move past this step."],
        code: "v=DMARC1; p=none; rua=mailto:dmarc@example.com",
      },
      {
        heading: "A safe order for enforcement",
        paragraphs: [],
        list: [
          "Publish SPF and turn on DKIM for every service that sends mail as you.",
          "Publish DMARC with p=none and read the reports for a few weeks.",
          "Fix any legitimate sender that fails.",
          "Move to p=quarantine, then to p=reject.",
        ],
      },
      {
        heading: "Protect domains that never send mail",
        paragraphs: ["Unused domains are easy targets because nobody is watching them. Publish an SPF record that allows no servers and a DMARC policy of reject."],
        code: "example.com         TXT  \"v=spf1 -all\"\n_dmarc.example.com  TXT  \"v=DMARC1; p=reject\"",
      },
    ],
  },
  {
    slug: "blog-seo-checklist",
    title: "A technical SEO checklist for every blog post",
    description: "The on-page basics to confirm before publishing: titles, descriptions, headings, structured data, dates, feeds and internal links.",
    published: "2026-12-22",
    intro: "Good writing still needs to be found. These checks take a few minutes per post, and most can be built into your blog template so you only do them once.",
    sections: [
      {
        heading: "Title, description and heading",
        paragraphs: ["Give each post its own title and meta description. Search engines shorten long titles, so keep the important words in the first 60 characters. Use one H1 that matches what the post is about."],
      },
      {
        heading: "Say who wrote it and when",
        paragraphs: ["Show the author and the publish date on the page, then repeat them as structured data so machines can read them too. If you make a real update, change dateModified as well."],
        code: '<script type="application/ld+json">\n{\n  "@context": "https://schema.org",\n  "@type": "BlogPosting",\n  "headline": "Your title",\n  "author": { "@type": "Person", "name": "Author name" },\n  "datePublished": "2026-01-15"\n}\n</script>',
      },
      {
        heading: "Make posts easy to discover",
        paragraphs: [],
        list: [
          "Include every post in your XML sitemap, and list the sitemap in robots.txt.",
          "Publish an RSS or Atom feed and link it from the page head.",
          "Link to new posts from older related ones. A post with no internal links is hard to find.",
          "Set a canonical URL, especially if the post is republished elsewhere.",
        ],
      },
      {
        heading: "Look for accidental blocks",
        paragraphs: ["A noindex tag left over from a staging site hides a page completely. After publishing, confirm that the live page has no noindex directive in its HTML or in the X-Robots-Tag header, and that robots.txt allows it."],
      },
      {
        heading: "Describe your images",
        paragraphs: ["Write alt text that says what an image shows. For purely decorative images use an empty alt attribute, so screen readers skip them. Leaving the attribute out is the case to avoid."],
      },
    ],
  },
];

export const getPost = (slug: string) => posts.find((p) => p.slug === slug);
export const formatDate = (iso: string) => new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso));
