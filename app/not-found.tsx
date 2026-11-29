import Link from "next/link";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { MascotEyes } from "@/components/brand/MascotEyes";
import { RefocusLogo } from "@/components/brand/RefocusLogo";

export default async function NotFound() {
  const session = await getServerSession(authOptions);
  const isAuthed = !!session?.user;

  return (
    <div className="flex min-h-dvh flex-col bg-rf-bg font-rf text-rf-ink">
      <header className="mx-auto flex h-[72px] w-full max-w-[1080px] items-center px-4 sm:px-6">
        <Link href="/" aria-label="Refocus home" className="no-underline">
          <RefocusLogo size={36} title="" />
        </Link>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-20">
        <div className="flex w-full max-w-[460px] flex-col items-center rounded-[22px] border-2 border-b-4 border-rf-chunk bg-rf-card px-6 py-10 text-center">
          <div className="grid h-20 w-20 place-items-center rounded-[22px] bg-rf-side-bg">
            <MascotEyes size={52} />
          </div>
          <span className="mt-6 text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-rf-primary">
            Error 404
          </span>
          <h1 className="mt-2 text-[28px] font-extrabold leading-tight tracking-[-0.025em]">
            We looked everywhere.
          </h1>
          <p className="mt-2 max-w-[34ch] text-[14.5px] leading-relaxed text-rf-ink-mute">
            This page doesn&apos;t exist or has moved. Let&apos;s get you back to focusing.
          </p>
          <div className="mt-7 flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row">
            <Link
              href={isAuthed ? "/dashboard" : "/"}
              className="rf-btn-primary h-11 px-5 text-[14px] no-underline hover:no-underline"
            >
              {isAuthed ? "Back to dashboard" : "Go home"}
            </Link>
            {!isAuthed && (
              <Link href="/auth/login" className="rf-btn h-11 px-5 text-[14px] no-underline hover:no-underline">
                Sign in
              </Link>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
