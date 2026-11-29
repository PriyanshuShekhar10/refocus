"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Clock, Users } from "lucide-react";
import { useHasMounted } from "@/hooks/useHasMounted";
import { formatLocalDate } from "@/lib/localTime";
import { SessionTimelineChart, SessionTimelineDetails } from "@/components/session-timeline";
import type { SessionTimeline } from "@/lib/sessionTimeline";
import { formatClock, formatMinutes, sessionTypeLabel } from "../sessionDisplay";

const card = "rounded-[18px] border-2 border-b-4 border-rf-chunk bg-rf-card";
const eyebrow = "text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-rf-ink-mute";

/**
 * A finished session: when each member was in the call and for how long.
 * Every member sees the same page; only the "You" marker differs.
 */
export default function SessionRecap({ timeline: t, viewerId }: { timeline: SessionTimeline; viewerId: string }) {
  const router = useRouter();
  const mounted = useHasMounted();
  const joined = t.members.filter((m) => m.joinedAt);
  const title =
    t.name ||
    (t.members.length > 1 ? `Focus with ${t.members.map((m) => m.name.split(" ")[0]).join(" & ")}` : "Solo focus");
  const outcome =
    joined.length === 0
      ? "Nobody joined"
      : t.members.every((m) => m.status === "completed")
        ? "Everyone finished"
        : joined.length < t.members.length
          ? `${t.members.length - joined.length} didn't join`
          : "Someone left early";

  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push("/dashboard?tab=sessions");
  };

  const stats = [
    { label: "Booked", value: formatMinutes(t.durationMin), hint: sessionTypeLabel(t.sessionType) },
    {
      label: "Together",
      value: formatMinutes(t.togetherMin),
      hint: t.durationMin > 0 ? `${Math.round((t.togetherMin / t.durationMin) * 100)}% of the session` : "",
    },
    { label: "Outcome", value: `${joined.length}/${t.members.length}`, hint: outcome },
  ];

  return (
    <div className="min-h-dvh bg-rf-bg">
      <div className="mx-auto flex max-w-[860px] flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10">
        <button
          type="button"
          onClick={goBack}
          className="inline-flex w-fit items-center gap-1.5 text-[13px] font-bold text-rf-ink-soft hover:text-rf-ink"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={2.4} />
          Back
        </button>

        <header className={`${card} flex flex-col gap-4 px-[22px] py-5`}>
          <div className="flex flex-col gap-1">
            <span className={eyebrow}>Session recap</span>
            <h1 className="text-[24px] font-extrabold leading-tight tracking-[-0.02em] text-rf-ink">{title}</h1>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-rf-ink-mute">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" strokeWidth={2.2} />
                {mounted
                  ? `${formatLocalDate(t.start, { weekday: "short", month: "short", day: "numeric", year: "numeric" })} · ${formatClock(t.start)} – ${formatClock(t.end)}`
                  : " "}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" strokeWidth={2.2} />
                {t.members.length} {t.members.length === 1 ? "member" : "members"}
              </span>
            </p>
          </div>
          <div className="grid gap-4 border-t-2 border-rf-line-soft pt-4 [grid-template-columns:repeat(auto-fit,minmax(140px,1fr))]">
            {stats.map((s) => (
              <div key={s.label} className="flex flex-col gap-1">
                <span className={eyebrow}>{s.label}</span>
                <span className="font-rf-mono text-[24px] font-medium leading-[1.1] tracking-[-0.03em] text-rf-ink">
                  {s.value}
                </span>
                <span className="text-xs text-rf-ink-mute">{s.hint}</span>
              </div>
            ))}
          </div>
        </header>

        <section className={`${card} flex flex-col gap-4 px-[22px] py-5`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[15px] font-extrabold tracking-[-0.01em] text-rf-ink">Timeline</h2>
            <Legend />
          </div>
          <SessionTimelineChart timeline={t} viewerId={viewerId} />
        </section>

        <section className={`${card} flex flex-col px-[22px] py-3`}>
          <SessionTimelineDetails timeline={t} viewerId={viewerId} />
        </section>

        {t.members.some((m) => m.username && m.userId !== viewerId) ? (
          <div className="flex flex-wrap gap-2">
            {t.members
              .filter((m) => m.username && m.userId !== viewerId)
              .map((m) => (
                <Link
                  key={m.userId}
                  href={`/dashboard?tab=user&u=${encodeURIComponent(m.username!)}`}
                  className="rf-btn h-9 px-3.5 text-[13px] no-underline hover:no-underline"
                >
                  View {m.name.split(" ")[0]}&rsquo;s profile
                </Link>
              ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-rf-ink-mute">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2 w-4 rounded-full bg-rf-primary" /> Completed
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2 w-4 rounded-full bg-rf-amber-ink/70" /> Left early
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2 w-4 rounded-sm bg-rf-online/25" /> Together
      </span>
    </div>
  );
}
