import Link from "next/link";
import type { ReactNode } from "react";
import { Shell } from "@/components/design";
import { RefocusLogo } from "@/components/brand/RefocusLogo";

type AuthShellProps = {
  children: ReactNode;
  /** Right-side header link, e.g. { label: "Create account", href: "/auth/sign-up" } */
  headerLink?: { label: string; href: string };
};

/** Shared chrome for all /auth/* pages: logo top-left, optional link top-right,
 *  the page content in a centered card, quiet footer. Uses the app's look. */
export function AuthShell({ children, headerLink }: AuthShellProps) {
  return (
    <Shell tone="rf">
      <div className="flex min-h-dvh flex-col">
        <header className="mx-auto flex h-[72px] w-full max-w-[1080px] items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="Refocus home" className="no-underline">
            <RefocusLogo size={36} title="" />
          </Link>
          {headerLink && (
            <Link href={headerLink.href} className="rf-btn h-9 px-4 text-[13px] no-underline hover:no-underline">
              {headerLink.label}
            </Link>
          )}
        </header>

        <main className="flex flex-1 items-center justify-center px-4 pb-16 pt-6 sm:px-6">
          <div className="w-full max-w-[460px] rounded-[22px] border-2 border-b-4 border-rf-chunk bg-rf-card px-5 py-7 sm:px-8 sm:py-9">
            {children}
          </div>
        </main>

        <footer className="px-4 pb-6 pt-4 text-center text-xs text-rf-ink-mute">
          © {new Date().getFullYear()} Refocus · made for deep work
        </footer>
      </div>
    </Shell>
  );
}
