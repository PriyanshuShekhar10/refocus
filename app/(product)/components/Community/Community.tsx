"use client";

import { useState, useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import MentionComposer from "@/components/community/MentionComposer";
import { Loader2, MessageCircle, MessageSquare, PartyPopper, Trophy } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { MascotEyes } from "@/components/brand/MascotEyes";
import PostCard, { Comment } from "./PostCard";
import WelcomeBoard from "./WelcomeBoard";
import { Leaderboard } from "../Leaderboard";
import type { Metric } from "../Leaderboard/Leaderboard";
import { COMMUNITY_VIEWS, communityHref, type CommunityView } from "@/lib/dashboardTabs";
import { useHasMounted } from "@/hooks/useHasMounted";
import type { WelcomeAnnouncement } from "@/lib/welcomeAnnouncements";
import { useEmailVerified } from "@/hooks/useEmailVerified";
import { useIsMobileShell } from "@/hooks/useIsMobileShell";
import { useCommunityPosts } from "@/hooks/useCommunityPosts";
import { useAdminMe } from "@/hooks/useAdminMe";
import useSWR from "swr";
import { swrKeys } from "@/lib/swr/keys";
import {
  COMMUNITY_REQUIRED_SESSIONS,
  COMMUNITY_LOCKED_MESSAGE,
} from "@/lib/communityUnlock";

type ProfilePreviewPayload = {
  username: string;
  name: string;
  about?: string | null;
  avatarUrl?: string | null;
};

const MAX_POST_LENGTH = 2000;

interface CommunityProps {
  onPreviewProfile?: (profile: ProfilePreviewPayload) => void;
}


export default function Community({ onPreviewProfile }: CommunityProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const viewFromUrl = (): CommunityView => {
    const v = searchParams.get("view");
    if (v && (COMMUNITY_VIEWS as readonly string[]).includes(v)) return v as CommunityView;
    // Old `?tab=leaderboard` links land on the leaderboard view.
    if (searchParams.get("tab") === "leaderboard") return "leaderboard";
    return "leaderboard";
  };
  const [view, setView] = useState<CommunityView>(viewFromUrl);
  const [boardMetric, setBoardMetric] = useState<Metric>("sessions");
  useEffect(() => {
    setView(viewFromUrl());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);
  const selectView = (next: CommunityView) => {
    setView(next);
    router.replace(communityHref(next), { scroll: false });
  };

  // Count of people who joined today, for the "Recently joined" tab badge.
  // Same SWR key as WelcomeBoard, so it's one request. Client-only (time zone).
  const mounted = useHasMounted();
  const { data: welcomeData } = useSWR<{ announcements?: WelcomeAnnouncement[] }>(
    swrKeys.communityWelcome(8),
  );
  const joinedToday = mounted
    ? (welcomeData?.announcements ?? []).filter(
        (a) => new Date(a.createdAt).toDateString() === new Date().toDateString(),
      ).length
    : 0;
  const { data: session } = useSession();
  const currentUserId = (session?.user as { id?: string } | undefined)?.id;
  const currentUserName =
    (session?.user as { name?: string } | undefined)?.name || "User";
  const currentUserInitials = currentUserName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
  const [currentUserAvatarUrl, setCurrentUserAvatarUrl] = useState<string | null>(
    session?.user?.image ?? null,
  );

  const { data: access, isLoading: accessLoading } = useSWR<{
    attended: number;
    required: number;
    unlocked: boolean;
  }>(swrKeys.communityAccess);
  const unlocked = access?.unlocked === true;
  const attendedSessions = Math.min(
    access?.attended ?? 0,
    access?.required ?? COMMUNITY_REQUIRED_SESSIONS,
  );
  const requiredSessions = access?.required ?? COMMUNITY_REQUIRED_SESSIONS;
  const locked = !accessLoading && !!access && !access.unlocked;

  const {
    posts,
    nextCursor,
    loading: postsLoading,
    loadMore,
    prependPost,
    updatePosts,
    refresh: refreshPosts,
  } = useCommunityPosts(20, unlocked && view === "community");
  const loading = accessLoading || postsLoading;
  const [loadingMore, setLoadingMore] = useState(false);
  const [newPostContent, setNewPostContent] = useState("");
  const [posting, setPosting] = useState(false);
  const { isMobile } = useIsMobileShell();
  const { isAdmin } = useAdminMe();
  const { data: meData } = useSWR<{
    user?: {
      communityBanned?: boolean;
      communityMuted?: boolean;
      avatarUrl?: string | null;
    };
  }>(swrKeys.userMe);
  const communityBanned = meData?.user?.communityBanned === true;
  const communityMuted = meData?.user?.communityMuted === true;
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const { canInteract, message: verifyMessage } = useEmailVerified();

  const canParticipate =
    canInteract && !communityBanned && !communityMuted && !locked;
  const participationMessage = locked
    ? COMMUNITY_LOCKED_MESSAGE
    : communityBanned
    ? "You are banned from the community."
    : communityMuted
      ? "You are muted in the community."
      : !canInteract
        ? verifyMessage
        : undefined;

  useEffect(() => {
    const fromSession = session?.user?.image?.trim();
    if (fromSession) {
      setCurrentUserAvatarUrl(fromSession);
      return;
    }
    if (meData?.user?.avatarUrl) {
      setCurrentUserAvatarUrl(meData.user.avatarUrl);
    }
  }, [session?.user?.image, meData?.user?.avatarUrl]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && nextCursor && !loadingMore) {
          setLoadingMore(true);
          void loadMore(nextCursor).finally(() => setLoadingMore(false));
        }
      },
      { rootMargin: "100px" },
    );

    const ref = loadMoreRef.current;
    if (ref) observer.observe(ref);

    return () => {
      if (ref) observer.unobserve(ref);
    };
  }, [nextCursor, loadingMore, loadMore, view]);

  const collapseComposer = () => {
    setNewPostContent("");
  };

  const handlePost = async () => {
    if (!canParticipate || !newPostContent.trim() || posting) return;
    setPosting(true);

    try {
      const res = await fetch("/api/community/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: newPostContent.trim() }),
      });

      if (res.ok) {
        const data = await res.json();
        prependPost(data.post);
        collapseComposer();
      }
    } finally {
      setPosting(false);
    }
  };

  const handleLike = async (postId: string) => {
    if (!canParticipate) return;
    try {
      const res = await fetch(`/api/community/posts/${postId}/like`, {
        method: "POST",
      });
      if (res.ok) {
        const data = await res.json();
        updatePosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? { ...p, isLiked: data.liked, likesCount: data.likesCount }
              : p,
          ),
        );
      }
    } catch {
      // ignore
    }
  };

  const handleDelete = async (postId: string) => {
    if (!canInteract) return;
    updatePosts((prev) => prev.filter((p) => p.id !== postId));

    try {
      const res = await fetch(`/api/community/posts/${postId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        void refreshPosts();
      }
    } catch {
      void refreshPosts();
    }
  };

  const handleComment = async (
    postId: string,
    content: string,
  ): Promise<Comment | null> => {
    if (!canParticipate) return null;
    try {
      const res = await fetch(`/api/community/posts/${postId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (res.ok) {
        const data = await res.json();
        return data.comment;
      }
    } catch {
      // ignore
    }
    return null;
  };

  const moderateUser = async (
    userId: string,
    action: "ban" | "unban" | "mute" | "unmute",
    muteDays?: number,
  ) => {
    const res = await fetch(`/api/admin/community/users/${userId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, muteDays }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(data.error || "Moderation action failed");
      throw new Error(data.error || "Moderation action failed");
    }
  };

  const handleAdminDeletePost = async (postId: string) => {
    updatePosts((prev) => prev.filter((p) => p.id !== postId));
    const res = await fetch(`/api/admin/posts/${postId}`, { method: "DELETE" });
    if (!res.ok) {
      void refreshPosts();
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Failed to delete post");
    }
  };

  const handleAdminDeleteComment = async (commentId: string) => {
    const res = await fetch(`/api/admin/community/comments/${commentId}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Failed to delete comment");
      throw new Error(data.error || "Failed to delete comment");
    }
  };

  const avatarNode = (
    <Avatar className="h-10 w-10 shrink-0">
      {currentUserAvatarUrl ? (
        <AvatarImage src={currentUserAvatarUrl} alt={currentUserName} />
      ) : null}
      <AvatarFallback className="bg-rf-cream-bg text-sm font-medium text-rf-plum-ink">
        {currentUserInitials}
      </AvatarFallback>
    </Avatar>
  );
  const tabs: Array<{ key: CommunityView; label: string; shortLabel?: string; icon: React.ReactNode; count?: number }> = [
    { key: "leaderboard", label: "Leaderboard", icon: <Trophy className="h-[15px] w-[15px]" /> },
    { key: "community", label: "Community", icon: <MessageCircle className="h-[15px] w-[15px]" /> },
    { key: "joined", label: "Recently joined", shortLabel: "Joined", icon: <PartyPopper className="h-[15px] w-[15px]" />, count: joinedToday },
  ];
  const subtitle =
    view === "joined"
      ? "Say hi to people who just joined"
      : view === "leaderboard"
        ? boardMetric === "sessions"
          ? "See who's showing up most"
          : boardMetric === "hours"
            ? "Total time spent focusing in sessions"
            : "Who's kept their focus streak alive"
        : "Share updates and connect with others";

  return (
    // Desktop: the dashboard's section box scrolls this page (like every other
    // section), so its bottom padding ends the content instead of framing it.
    <div className={isMobile ? "h-full overflow-y-auto" : undefined}>
      <div
        className={`mx-auto flex max-w-[980px] flex-col gap-6 ${
          isMobile ? "px-3 pb-24 pt-4" : ""
        } box-content`}
      >
        <header className="flex flex-col gap-1.5">
          <h1 className="text-[clamp(24px,4vw,32px)] font-semibold leading-[1.05] tracking-[-0.04em] text-rf-ink">
            Community
          </h1>
          <p className="text-sm text-rf-ink-soft">{subtitle}</p>
        </header>

        <div
          role="tablist"
          aria-label="Community sections"
          className="flex w-full max-w-full gap-0.5 rounded-xl border border-rf-line bg-rf-line-soft p-[3px] sm:inline-flex sm:w-fit"
        >
          {tabs.map((t) => {
            const on = view === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => selectView(t.key)}
                className={`inline-flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[9px] px-2 text-[12.5px] font-bold transition-colors sm:flex-none sm:gap-2 sm:px-4 sm:text-[13px] ${
                  on ? "bg-rf-card text-rf-ink shadow-[0_2px_0_var(--rf-chunk)]" : "text-rf-ink-soft hover:text-rf-ink"
                }`}
              >
                <span className="hidden sm:inline-flex">{t.icon}</span>
                {t.shortLabel ? (
                  <>
                    <span className="sm:hidden">{t.shortLabel}</span>
                    <span className="hidden sm:inline">{t.label}</span>
                  </>
                ) : (
                  t.label
                )}
                {t.count ? (
                  <span className="font-rf-mono text-[11px] text-rf-ink-mute">{t.count}</span>
                ) : null}
              </button>
            );
          })}
        </div>

        {view === "leaderboard" ? (
          <Leaderboard embedded onMetricChange={setBoardMetric} />
        ) : null}

        {view === "joined" ? (
          <section className="overflow-clip rounded-[20px] border-2 border-b-[5px] border-rf-line bg-rf-card">
            <WelcomeBoard onPreviewProfile={onPreviewProfile} autoHeight />
          </section>
        ) : null}

        {view === "community" ? (
          <section
            className={`relative flex min-w-0 flex-col gap-4 ${locked ? "min-h-[460px]" : ""}`}
          >
            {locked ? (
              <CommunityLockedOverlay
                attended={attendedSessions}
                required={requiredSessions}
              />
            ) : null}

            {/* Composer */}
            <div className="rounded-[14px] border border-rf-line bg-rf-card px-[18px] py-4">
              <div className="flex gap-3">
                {avatarNode}
                <div className="min-w-0 flex-1 pt-2">
                  <MentionComposer
                    multiline
                    inputRef={composerTextareaRef}
                    value={newPostContent}
                    onChange={(v) => setNewPostContent(v.slice(0, MAX_POST_LENGTH))}
                    placeholder={
                      canParticipate
                        ? "What's on your mind? Type @name to tag someone"
                        : participationMessage
                    }
                    disabled={!canParticipate || posting}
                    className="min-h-[72px] resize-none border-0 bg-transparent p-0 text-[15px] leading-normal shadow-none focus-visible:ring-0"
                  />
                </div>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-rf-line-soft pt-2.5">
                <span className="font-rf-mono text-[11px] text-rf-ink-mute">
                  {newPostContent.length}/{MAX_POST_LENGTH}
                </span>
                <div className="flex items-center gap-2">
                  {newPostContent ? (
                    <button
                      type="button"
                      onClick={collapseComposer}
                      disabled={posting}
                      className="h-8 rounded-full px-3 text-[13px] font-medium text-rf-ink-soft hover:text-rf-ink"
                    >
                      Clear
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => void handlePost()}
                    disabled={!canParticipate || !newPostContent.trim() || posting}
                    className="rf-btn-primary h-8 px-[18px] text-[13px]"
                  >
                    {posting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Posting…
                      </>
                    ) : (
                      "Post"
                    )}
                  </button>
                </div>
              </div>
            </div>

            {locked ? (
              <div
                aria-hidden
                className="divide-y divide-rf-line rounded-[14px] border border-rf-line bg-rf-card px-[18px]"
              >
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex gap-3 py-4">
                    <div className="h-10 w-10 shrink-0 rounded-full bg-rf-line-soft" />
                    <div className="flex-1 space-y-2 pt-1">
                      <div className="h-3 w-1/3 rounded bg-rf-line-soft" />
                      <div className="h-3 w-full rounded bg-rf-line-soft" />
                      <div className="h-3 w-4/5 rounded bg-rf-line-soft" />
                    </div>
                  </div>
                ))}
              </div>
            ) : loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-rf-ink-mute" />
              </div>
            ) : posts.length === 0 ? (
              <div className="rounded-[14px] border border-rf-line bg-rf-card py-12 text-center">
                <MessageSquare className="mx-auto mb-3 h-10 w-10 text-rf-ink-mute/50" />
                <p className="text-rf-ink-soft">No community posts yet</p>
                <p className="text-sm text-rf-ink-mute">
                  Be the first member to share an update.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-rf-line rounded-[14px] border border-rf-line bg-rf-card px-[18px]">
                {posts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    currentUserId={currentUserId || ""}
                    isAdmin={isAdmin}
                    onLike={handleLike}
                    onDelete={handleDelete}
                    onComment={handleComment}
                    onAdminDeletePost={isAdmin ? handleAdminDeletePost : undefined}
                    onAdminDeleteComment={
                      isAdmin ? handleAdminDeleteComment : undefined
                    }
                    onModerateUser={isAdmin ? moderateUser : undefined}
                    onPreviewProfile={onPreviewProfile}
                  />
                ))}
              </div>
            )}

            <div ref={loadMoreRef} className="h-4" />
            {loadingMore && (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="h-5 w-5 animate-spin text-rf-ink-mute" />
              </div>
            )}
          </section>
        ) : null}
      </div>
    </div>
  );
}

/** Share of the bar that is pre-filled at 0 sessions (same head start as a streak bar). */
const LOCK_BAR_MIN_PERCENT = 30;

/** Blurred overlay over the composer + feed until enough sessions are attended. */
function CommunityLockedOverlay({
  attended,
  required,
}: {
  attended: number;
  required: number;
}) {
  const fillPercent = Math.round(
    LOCK_BAR_MIN_PERCENT +
      (100 - LOCK_BAR_MIN_PERCENT) * Math.min(attended / required, 1),
  );
  return (
    <div className="absolute inset-0 z-10 flex items-start justify-center rounded-[14px] bg-rf-card/60 px-4 pt-14 backdrop-blur-[6px]">
      <div
        role="status"
        className="flex w-full max-w-[360px] flex-col items-center rounded-[18px] border border-rf-line bg-rf-card p-4 pb-6 text-center shadow-lg"
      >
        <div className="grid h-24 w-24 place-items-center rounded-2xl bg-rf-side-bg">
          <MascotEyes size={64} />
        </div>
        <div className="mt-4 text-[16px] font-medium tracking-[-0.01em] text-rf-ink">
          Complete {required} sessions to unlock community
        </div>

        <div className="mt-4 flex w-full items-center gap-3">
          <span className="relative h-3 flex-1 overflow-hidden rounded-full bg-rf-line-soft">
            <span
              className="absolute inset-y-0 left-0 rounded-full bg-rf-primary transition-[width] duration-500"
              style={{ width: `${fillPercent}%` }}
            />
          </span>
          <span className="font-rf-mono text-[12px] font-medium tabular-nums text-rf-ink">
            {attended}/{required}
          </span>
        </div>
      </div>
    </div>
  );
}
