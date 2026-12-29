import Link from "next/link";
import { PageTitle, SitePage } from "@/components/SitePage";

export default function NotFound() {
  return (
    <SitePage>
      <PageTitle title="Page not found" intro="This page does not exist or has moved." />
      <Link href="/" className="mt-6 inline-block text-blue-700 dark:text-blue-400 hover:underline">Go to the scanner</Link>
    </SitePage>
  );
}
