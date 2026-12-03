import type { Metadata } from "next";
import { headers } from "next/headers";
import { SoftRedirectToMarketing } from "@/components/soft-redirect-to-marketing";
import { SITES, hostFromHeaders, siteKeyForHost } from "@/lib/domains";

/** Marketing home for the dashboard host serving this request. */
async function marketingHome(): Promise<string> {
  const key = siteKeyForHost(hostFromHeaders(await headers()));
  return `${SITES[key].marketing}/`;
}

/**
 * Dashboard host `/` must return HTML (with GA) so Google Tag verification
 * can see G-QLK6MHDM07. Browsers are then soft-redirected to the Astro
 * marketing site on the matching apex.
 */
export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Refocus",
    description: "Finding you an accountability partner.",
    robots: { index: false, follow: false },
    alternates: {
      canonical: await marketingHome(),
    },
  };
}

export default async function Home() {
  return <SoftRedirectToMarketing href={await marketingHome()} />;
}
