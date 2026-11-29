"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useHasMounted } from "@/hooks/useHasMounted";
import { formatClock, formatMinutes, initialsOf, tintFor } from "@/app/(product)/sessions/sessionDisplay";
import type { SessionTimeline, TimelineMember, TimelineStatus } from "@/lib/sessionTimeline";

export const TIMELINE_STATUS: Record<TimelineStatus, { label: string; pill: string; bar: string }> = {
  completed: { label: "Completed", pill: "bg-rf-sess-done-bg text-rf-sess-done-ink", bar: "bg-rf-primary" },
  "left-early": { label: "Left early", pill: "bg-rf-amber-bg text-rf-amber-ink", bar: "bg-rf-amber-ink/70" },
  missed: { label: "Didn't join", pill: "bg-rf-sess-miss-bg text-rf-sess-miss-ink", bar: "" },
};

function pct(iso: string, startMs: number, spanMs: number): number {
  return Math.min(100, Math.max(0, ((new Date(iso).getTime() - startMs) / spanMs) * 100));
}

/** The span where every member who joined was in the call at once, as % of the session. */
function overlap(t: SessionTimeline): { left: number; width: number } | null {
  if (t.togetherMin <= 0) return null;
  const joined = t.members.filter((m) => m.joinedAt && m.leftAt);
  if (joined.length < 2) return null;
  const startMs = new Date(t.start).getTime();
  const spanMs = Math.max(1, new Date(t.end).getTime() - startMs);
  const from = Math.max(...joined.map((m) => pct(m.joinedAt!, startMs, spanMs)));
  const to = Math.min(...joined.map((m) => pct(m.leftAt!, startMs, spanMs)));
  return to > from ? { left: from, width: to - from } : null;
}

function MemberAvatar({ m, size = "h-8 w-8" }: { m: TimelineMember; size?: string }) {
  return (
    <Avatar className={`${size} shrink-0`}>
      {m.avatarUrl ? <AvatarImage src={m.avatarUrl} alt={m.name} /> : null}
      <AvatarFallback className={`${tintFor(m.userId)} text-[11px] font-extrabold text-rf-ink`}>
        {initialsOf(m.name)}
      </AvatarFallback>
    </Avatar>
  );
}

/**
 * Who was in the call and when, one bar per member on a shared time axis.
 * Members come in a fixed order (host first), so everyone in the session
 * sees the same chart. `compact` drops the axis labels and per-row details
 * for use inside lists.
 */
export function SessionTimelineChart({
  timeline: t,
  viewerId,
  compact = false,
}: {
  timeline: SessionTimeline;
  viewerId?: string | null;
  compact?: boolean;
}) {
  const mounted = useHasMounted();
  const startMs = new Date(t.start).getTime();
  const spanMs = Math.max(1, new Date(t.end).getTime() - startMs);
  const band = overlap(t);
  const clock = (iso: string) => (mounted ? formatClock(iso) : "");
  const quarter = (n: number) => new Date(startMs + (spanMs * n) / 4).toISOString();

  const track = compact ? "h-2.5" : "h-4";
  const nameCol = compact ? "w-[92px]" : "w-[150px] sm:w-[190px]";

  return (
    <div className="flex flex-col gap-2">
      <div className="relative flex flex-col gap-2">
        {t.members.map((m) => {
          const s = TIMELINE_STATUS[m.status];
          const left = m.joinedAt ? pct(m.joinedAt, startMs, spanMs) : 0;
          const right = m.leftAt ? pct(m.leftAt, startMs, spanMs) : 0;
          const isYou = viewerId != null && m.userId === viewerId;
          const tip = m.joinedAt
            ? `${m.name}: ${clock(m.joinedAt)} – ${m.leftKnown ? clock(m.leftAt!) : "end (leave time not recorded)"} · ${formatMinutes(m.minutes)}`
            : `${m.name} didn't join`;
          return (
            <div key={m.userId} className="flex items-center gap-3">
              <div className={`flex ${nameCol} shrink-0 items-center gap-2`}>
                {compact ? null : <MemberAvatar m={m} />}
                <div className="flex min-w-0 flex-col">
                  <span className={`truncate font-bold text-rf-ink ${compact ? "text-[12px]" : "text-[13.5px]"}`}>
                    {compact ? m.name.split(" ")[0] : m.name}
                  </span>
                  {compact ? null : (
                    <span className="flex items-center gap-1 text-[11.5px] text-rf-ink-mute">
                      {m.isHost ? "Host" : "Partner"}
                      {isYou ? <span className="font-bold text-rf-primary">· You</span> : null}
                    </span>
                  )}
                </div>
              </div>
              <div className={`relative ${track} min-w-0 flex-1 overflow-hidden rounded-full bg-rf-line-soft`} title={tip}>
                {band ? (
                  <span
                    aria-hidden
                    className="absolute inset-y-0 bg-rf-online/15"
                    style={{ left: `${band.left}%`, width: `${band.width}%` }}
                  />
                ) : null}
                {m.joinedAt ? (
                  <span
                    className={`absolute inset-y-0 rounded-full ${s.bar} ${m.leftKnown ? "" : "opacity-60 [mask-image:linear-gradient(to_right,black_70%,transparent)]"}`}
                    style={{ left: `${left}%`, width: `${Math.max(1.5, right - left)}%` }}
                  />
                ) : (
                  <span className="absolute inset-0 grid place-items-center text-[10.5px] font-bold text-rf-ink-mute">
                    {compact ? "" : "Didn't join"}
                  </span>
                )}
              </div>
              <span
                className={`shrink-0 text-right font-rf-mono text-rf-ink ${compact ? "w-[52px] text-[11.5px]" : "w-[64px] text-[13px]"}`}
              >
                {m.joinedAt ? formatMinutes(m.minutes) : "—"}
              </span>
            </div>
          );
        })}
      </div>

      {compact ? null : (
        <div className="flex items-center gap-3">
          <div className={`${nameCol} shrink-0`} />
          <div className="flex min-w-0 flex-1 justify-between font-rf-mono text-[11px] text-rf-ink-mute">
            {[0, 1, 2, 3, 4].map((n) => (
              <span key={n} className={n === 1 || n === 3 ? "hidden sm:inline" : ""}>
                {clock(quarter(n))}
              </span>
            ))}
          </div>
          <div className="w-[64px] shrink-0" />
        </div>
      )}
    </div>
  );
}

/** Per-member detail rows: joined/left times and status. Same order as the chart. */
export function SessionTimelineDetails({ timeline: t, viewerId }: { timeline: SessionTimeline; viewerId?: string | null }) {
  const mounted = useHasMounted();
  const clock = (iso: string) => (mounted ? formatClock(iso) : "");
  return (
    <div className="flex flex-col">
      {t.members.map((m, i) => {
        const s = TIMELINE_STATUS[m.status];
        const pctOf = t.durationMin > 0 ? Math.round((m.minutes / t.durationMin) * 100) : 0;
        return (
          <div
            key={m.userId}
            className={`flex flex-wrap items-center gap-x-4 gap-y-2 py-3 ${i > 0 ? "border-t-2 border-rf-line-soft" : ""}`}
          >
            <div className="flex min-w-0 flex-[1_1_200px] items-center gap-3">
              <MemberAvatar m={m} size="h-9 w-9" />
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-bold text-rf-ink">
                  {m.name}
                  {viewerId && m.userId === viewerId ? (
                    <span className="ml-1.5 text-xs font-bold text-rf-primary">You</span>
                  ) : null}
                </span>
                <span className="text-[12.5px] text-rf-ink-mute">
                  {m.isHost ? "Host" : "Partner"}
                  {m.username ? ` · @${m.username}` : ""}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-4 text-[12.5px] text-rf-ink-soft">
              {m.joinedAt ? (
                <>
                  <span>
                    <span className="text-rf-ink-mute">Joined </span>
                    <span className="font-rf-mono">{clock(m.joinedAt)}</span>
                  </span>
                  <span>
                    <span className="text-rf-ink-mute">Left </span>
                    <span className="font-rf-mono">{m.leftKnown ? clock(m.leftAt!) : "—"}</span>
                  </span>
                  <span className="font-rf-mono font-medium text-rf-ink">
                    {formatMinutes(m.minutes)}
                    <span className="ml-1 text-rf-ink-mute">({pctOf}%)</span>
                  </span>
                </>
              ) : null}
              <span className={`whitespace-nowrap rounded-full px-2.5 py-[3px] text-[11.5px] font-bold ${s.pill}`}>
                {s.label}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
