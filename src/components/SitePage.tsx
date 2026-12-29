import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

const links = [["/how-it-works", "How it works"], ["/blog", "Guides"], ["/privacy", "Privacy"]] as const;

/** Frame for the public reading pages. */
export function SitePage({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-light-outline-variant dark:border-dark-outline-variant/60">
        <div className="max-w-3xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 font-headline text-lg font-medium tracking-tight">
            DARK SCAN
            <Image src="/bluscan-star-logo.webp" alt="" width={28} height={28} className="h-7 w-7 object-contain dark:invert dark:hue-rotate-180" />
          </Link>
          <nav aria-label="Site" className="flex items-center gap-4 text-sm">
            {links.map(([href, label]) => <Link key={href} href={href} className="hover:underline">{label}</Link>)}
          </nav>
        </div>
      </header>
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 py-10">{children}</main>
      <footer className="border-t border-light-outline-variant dark:border-dark-outline-variant/60">
        <div className="max-w-3xl mx-auto px-4 py-6 text-sm">
          <Link href="/" className="text-blue-700 dark:text-blue-400 hover:underline">Scan a website</Link>
        </div>
      </footer>
    </div>
  );
}

export function PageTitle({ title, intro }: { title: string; intro: string }) {
  return (
    <>
      <h1 className="font-headline text-3xl md:text-4xl font-semibold tracking-tight text-balance">{title}</h1>
      <p className="mt-4 text-lg leading-relaxed text-light-on-surface-variant dark:text-dark-on-surface-variant">{intro}</p>
    </>
  );
}

export function Prose({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <section className="mt-9 space-y-3 leading-relaxed [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5">
      <h2 className="font-headline text-xl font-semibold">{heading}</h2>
      {children}
    </section>
  );
}
