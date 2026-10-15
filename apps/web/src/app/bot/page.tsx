import { CRAWLER_BOT } from "@svp/core";
import type { Metadata } from "next";
import { PublicShell } from "@/components/shell/public-shell";
import { PageHeader, Sheet } from "@/components/ui/sheet";
import { appOrigin } from "@/server/request";
import { getSession } from "@/server/session";

export const metadata: Metadata = { title: "About our crawler", description: "What SVPBot fetches, how often, and how to block it." };

export default async function BotPage() {
  const signedIn = Boolean(await getSession());
  const botUrl = `${await appOrigin()}/bot`;
  return (
    <PublicShell signedIn={signedIn}>
      <PageHeader title={`About ${CRAWLER_BOT}`}>Our crawler reads public web pages when someone asks us to check a site&apos;s search readiness.</PageHeader>
      <Sheet title="What it fetches" titleId="fetches-heading">
        <ul className="-m-5 flex flex-col text-sm">
          <li className="border-b border-rule px-5 py-3">The homepage, robots.txt, the XML sitemap, and /llms.txt.</li>
          <li className="border-b border-rule px-5 py-3">Up to 10 pages for a free check, found through the homepage&apos;s links and the sitemap.</li>
          <li className="border-b border-rule px-5 py-3">At most 2 pages at a time, with a pause between batches. Only public pages; never forms or logins.</li>
          <li className="px-5 py-3">It follows the robots.txt rules for {CRAWLER_BOT} and for all crawlers (*).</li>
        </ul>
      </Sheet>
      <Sheet title="How to allow it" titleId="allow-heading">
        <div id="allow" className="flex scroll-mt-24 flex-col gap-3 text-sm">
          <p>Some firewalls and security plugins block crawlers they don&apos;t know. To let our scan through, allow requests whose user agent contains {CRAWLER_BOT}. It sends:</p>
          <pre className="overflow-x-auto rounded-md border border-rule bg-sunken px-4 py-3 font-mono text-[13px] whitespace-pre-wrap break-all">{`Mozilla/5.0 (compatible; ${CRAWLER_BOT}/1.0; +${botUrl})`}</pre>
          <p className="text-muted">In Cloudflare, add a WAF custom rule that skips bot protection when the user agent contains &quot;{CRAWLER_BOT}&quot;. In a WordPress security plugin, add it to the allowed bots or user agents.</p>
          <p className="text-muted">Anyone can send this user agent, so a rule like this also lets through anything pretending to be {CRAWLER_BOT}. Keep it temporary: add it, run your check, then remove it.</p>
        </div>
      </Sheet>
      <Sheet title="How to block it" titleId="block-heading">
        <p className="text-sm">Add this to your site&apos;s robots.txt:</p>
        <pre className="mt-3 overflow-x-auto rounded-md border border-rule bg-sunken px-4 py-3 font-mono text-[13px]">{`User-agent: ${CRAWLER_BOT}\nDisallow: /`}</pre>
      </Sheet>
    </PublicShell>
  );
}
