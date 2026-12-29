# Dark Scan

Scans a public website or IP address for security, email authentication, privacy, SEO and blog health. Every result is measured or marked as not checked.

## Run it

```bash
pnpm install
cp .env.example .env.local   # every value is optional
pnpm dev
```

`pnpm test`, `pnpm lint` and `pnpm build` check the project.

## Layout

- `src/lib/scanner/`: the scan engine. `index.ts` runs the stages, `score.ts` turns checks into grades, and `net.ts` and `target.ts` keep requests on the public internet.
- `src/app/api/scan/route.ts`: streams progress and the report as one JSON object per line.
- `src/lib/workspace.ts`: browser state. Reports are saved in local storage only.
- `src/lib/posts.ts`: guides shown at `/blog`. Add an entry here to publish one.

## Deploy

Use a host that runs Node.js, allows requests of 60 seconds, and allows outbound DNS (port 53).

- Set `NEXT_PUBLIC_SITE_URL` before building.
- Set `SCANNER_USER_AGENT` to a name with a contact URL, so site owners can reach you.
- Set `PAGESPEED_API_KEY` for Lighthouse and `VIRUSTOTAL_API_KEY` for VirusTotal.
- Run behind a proxy that appends the visitor's address to `X-Forwarded-For`. The rate limit uses the last entry, and counts separately in each server instance.
- Check the terms of each data source before commercial use, Shodan InternetDB and VirusTotal's public API in particular.

### Hostinger (Business plan)

1. In hPanel open Websites, Create site, Web App, and pick the domain.
2. Choose Upload your files and select the zip.
3. In Build settings use the Next.js preset, Node 24.x and pnpm.
4. Under Environment variables drop in the `.env` file. Do not add `NODE_ENV`.
5. Deploy. After changing `NEXT_PUBLIC_SITE_URL`, redeploy, because it is fixed at build time.
