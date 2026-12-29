export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://bluescan.in").replace(/\/$/, "");
export const SITE_NAME = "Dark Scan";
export const SITE_DESCRIPTION =
  "Scan any website for security, email authentication, privacy, SEO and blog health. Free, with no account, and every result is measured.";

/** Escapes "<" so content can never close the script element. */
export const jsonLd = (data: object) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });
