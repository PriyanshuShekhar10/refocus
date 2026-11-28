"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { PageRefreshButton } from "@/components/page-refresh";
import { SessionsTabs } from "./SessionsTabs";
import { BOOK_SESSION_HREF } from "./UpcomingSessions";
import type { PastSession } from "./PastSessionsList";

interface MySessionsViewProps {
  upcoming: PastSession[];
  past: PastSession[];
  currentUserId: string;
  onRefresh?: () => void;
}

export function MySessionsView({ upcoming, past, currentUserId, onRefresh }: MySessionsViewProps) {
  return (
    <div className="flex flex-col gap-7">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[clamp(24px,4vw,32px)] font-semibold leading-[1.05] tracking-[-0.04em] text-rf-ink">
            Sessions
          </h1>
          <p className="text-sm text-rf-ink-soft">Upcoming bookings and everything you’ve completed.</p>
        </div>
        <div className="flex items-center gap-2.5">
          <PageRefreshButton compact onRefresh={onRefresh} />
          <Link href={BOOK_SESSION_HREF} className="rf-btn-primary h-10 px-[18px] text-sm no-underline">
            <Plus className="h-4 w-4" strokeWidth={2.5} />
            Book a session
          </Link>
        </div>
      </header>

      <SessionsTabs upcoming={upcoming} past={past} currentUserId={currentUserId} />
    </div>
  );
}
