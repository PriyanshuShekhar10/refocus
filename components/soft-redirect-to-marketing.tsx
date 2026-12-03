"use client";

import { useEffect } from "react";

/**
 * Keeps dashboard `/` as a real HTML document (so GA is detectable), then
 * sends browsers to the marketing apex that pairs with this dashboard host
 * (dashboard.refocus.co.in → refocus.co.in, dashboard.joinrefocus.com →
 * joinrefocus.com).
 */
export function SoftRedirectToMarketing({ href }: { href: string }) {
  useEffect(() => {
    window.location.replace(href);
  }, [href]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-neutral-50 px-4 text-neutral-800">
      <p className="text-sm text-neutral-600">
        Taking you to{" "}
        <a className="underline underline-offset-2" href={href}>
          Refocus
        </a>
        …
      </p>
    </main>
  );
}
