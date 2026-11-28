"use client";

import { useMemo, useState } from "react";
import useSWR from "swr";
import { Loader2, UserCheck, UserPlus } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import ReportDialog from "@/app/(product)/components/ReportDialog";
import { useEmailVerified } from "@/hooks/useEmailVerified";
import { profileHref } from "@/lib/dashboardTabs";
import type { PastSession } from "./PastSessionsList";
import { RowMenu, type RowMenuItem } from "./RowMenu";
import { initialsOf, tintFor } from "./sessionDisplay";

type Partner = {
  userId: string;
  name: string | null;
  username: string | null;
  avatarUrl: string | null;
  lastSessionId: string;
  lastSessionAt: string;
  isFriend: boolean;
  friendRequestPending: "none" | "outgoing" | "incoming";
  isBlockedByMe: boolean;
  reportable: boolean;
};

const RECENT_PARTNERS_KEY = "/api/users/me/recent-partners?limit=5";

function lastSeen(iso: string): string {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function RecentPartners({
  past,
  onNotify,
}: {
  /** Past sessions, used to count how many sessions you've had with each partner. */
  past: PastSession[];
  onNotify: (message: string) => void;
}) {
  const { data, isLoading, mutate } = useSWR<{ partners?: Partner[] }>(RECENT_PARTNERS_KEY);
  const partners = data?.partners ?? [];
  const { canInteract } = useEmailVerified();
  const [busy, setBusy] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<Partner | null>(null);
  const [confirmBlock, setConfirmBlock] = useState<Partner | null>(null);

  const countByPartner = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of past) {
      for (const p of s.participants) counts.set(p.userId, (counts.get(p.userId) ?? 0) + 1);
    }
    return counts;
  }, [past]);

  const patch = (userId: string, change: Partial<Partner>) =>
    void mutate(
      (cur) => ({
        partners: (cur?.partners ?? []).map((p) => (p.userId === userId ? { ...p, ...change } : p)),
      }),
      { revalidate: false },
    );

  const run = async (partner: Partner, url: string, init: RequestInit, fallback: string) => {
    setBusy(partner.userId);
    try {
      const res = await fetch(url, init);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || fallback);
      }
      return true;
    } catch (e) {
      onNotify((e as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const addFriend = async (partner: Partner) => {
    const ok = await run(
      partner,
      "/api/friends/requests",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to_user_id: partner.userId }),
      },
      "Failed to send request",
    );
    if (ok) patch(partner.userId, { friendRequestPending: "outgoing" });
  };

  const block = async (partner: Partner) => {
    const ok = await run(
      partner,
      "/api/users/blocks",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ blocked_user_id: partner.userId }),
      },
      "Failed to block user",
    );
    if (ok) {
      patch(partner.userId, { isBlockedByMe: true });
      setConfirmBlock(null);
    }
  };

  const unblock = async (partner: Partner) => {
    const ok = await run(partner, `/api/users/blocks/${partner.userId}`, { method: "DELETE" }, "Failed to unblock user");
    if (ok) patch(partner.userId, { isBlockedByMe: false });
  };

  if (isLoading && !data) {
    return (
      <div className="flex justify-center py-6 text-rf-ink-mute">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }
  if (partners.length === 0) return null;

  return (
    <section className="mt-2 flex flex-col gap-2.5">
      <div className="flex flex-wrap items-baseline gap-2.5 px-1">
        <h2 className="text-[15px] font-extrabold tracking-[-0.01em] text-rf-ink">Recent partners</h2>
        <span className="text-[13px] text-rf-ink-mute">People you’ve focused with lately</span>
      </div>
      <div className="rounded-[18px] border-2 border-b-4 border-rf-chunk bg-rf-card">
        {partners.map((p, i) => {
          const name = p.name || (p.username ? `@${p.username}` : "Partner");
          const count = countByPartner.get(p.userId) ?? 0;
          const isBusy = busy === p.userId;
          const menu: RowMenuItem[] = [];
          if (p.username) menu.push({ label: "View profile", href: profileHref(p.username) });
          menu.push({ label: "Report", onSelect: () => setReportTarget(p) });
          menu.push({ kind: "divider" });
          menu.push(
            p.isBlockedByMe
              ? { label: "Unblock", onSelect: () => void unblock(p), disabled: isBusy }
              : { label: "Block from matching", tone: "danger", onSelect: () => setConfirmBlock(p), disabled: isBusy },
          );

          return (
            <div
              key={p.userId}
              className={`flex flex-wrap items-center gap-x-3 gap-y-2.5 px-4 py-3 ${
                i > 0 ? "border-t-2 border-rf-divider" : ""
              }`}
            >
              <div className="flex min-w-0 flex-[1_1_240px] items-center gap-3">
                <Avatar className="h-9 w-9 shrink-0">
                  {p.avatarUrl ? <AvatarImage src={p.avatarUrl} alt={name} /> : null}
                  <AvatarFallback className={`${tintFor(p.userId)} text-xs font-extrabold text-rf-ink`}>
                    {initialsOf(name)}
                  </AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-bold text-rf-ink">{name}</span>
                  <span className="text-xs text-rf-ink-mute">
                    Last session {lastSeen(p.lastSessionAt)}
                    {count > 0 ? ` · ${count} session${count === 1 ? "" : "s"}` : ""}
                  </span>
                </div>
              </div>
              <div className="ml-auto flex items-center gap-2">
                {p.isBlockedByMe ? (
                  <StatusChip>Blocked</StatusChip>
                ) : p.isFriend ? (
                  <StatusChip>
                    <UserCheck className="h-3.5 w-3.5" />
                    Friends
                  </StatusChip>
                ) : p.friendRequestPending === "outgoing" ? (
                  <StatusChip>Request sent</StatusChip>
                ) : p.friendRequestPending === "incoming" ? (
                  <StatusChip>Wants to connect</StatusChip>
                ) : (
                  <button
                    type="button"
                    onClick={() => void addFriend(p)}
                    disabled={!canInteract || isBusy}
                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[10px] border-2 border-b-4 border-rf-next-soft bg-rf-card px-3 text-[12.5px] font-bold text-rf-plum-ink transition-colors hover:bg-rf-next-bg disabled:opacity-55"
                  >
                    {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
                    Add friend
                  </button>
                )}
                <RowMenu items={menu} label="Partner options" />
              </div>
            </div>
          );
        })}
      </div>

      {reportTarget ? (
        <ReportDialog
          open
          onClose={() => setReportTarget(null)}
          targetType={reportTarget.reportable ? "session_call" : "user"}
          targetId={reportTarget.reportable ? reportTarget.lastSessionId : reportTarget.userId}
          reportedUserId={reportTarget.userId}
          reportedLabel={reportTarget.name || reportTarget.username || undefined}
          contentPreview={`Session partner — last session ${lastSeen(reportTarget.lastSessionAt)}`}
        />
      ) : null}

      {confirmBlock ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div
            role="dialog"
            aria-labelledby="block-partner-title"
            className="w-full max-w-sm rounded-[18px] border-2 border-b-4 border-rf-chunk bg-rf-card p-5"
          >
            <h3 id="block-partner-title" className="text-base font-bold text-rf-ink">
              Block {confirmBlock.name || confirmBlock.username || "this user"}?
            </h3>
            <p className="mt-2 text-sm text-rf-ink-soft">
              They won&apos;t appear in your calendar matching or AI match results. You can unblock them
              later.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmBlock(null)}
                disabled={busy === confirmBlock.userId}
                className="rf-btn h-9 px-3.5 text-[13px]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void block(confirmBlock)}
                disabled={busy === confirmBlock.userId}
                className="inline-flex h-9 items-center rounded-xl bg-rf-danger px-3.5 text-[13px] font-bold text-white disabled:opacity-60"
              >
                {busy === confirmBlock.userId ? "Blocking…" : "Block"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function StatusChip({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[10px] bg-rf-chunk-hover px-3 text-[12.5px] font-bold text-rf-ink-mute">
      {children}
    </span>
  );
}
