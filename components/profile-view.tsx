"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import {
  Camera,
  Check,
  Copy,
  ExternalLink,
  Flame,
  Globe,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { profileHref } from "@/lib/dashboardTabs";
import { EmailVerificationBanner } from "@/components/email-verification-banner";
import { AvatarCropModal } from "@/components/avatar-crop-modal";
import { useSessionStats } from "@/hooks/useSessionStats";
import { ActivityHeatmap, formatPercent } from "@/components/session-stats/shared";
import { RoleTag } from "@/components/founder-tag";

const ABOUT_ME_PROMPTS = [
  "My most important project today",
  "My goal for my next session is",
  "Where I am working",
  "Music I'm listening to",
  "My headline or tagline",
  "Book I'm currently reading",
  "Book I want to read next",
  "Book that's had the biggest impact on my life",
  "Influencers with biggest impact on my life",
  "Favorite podcast",
  "My most productive time of day is",
  "My least productive time of day is",
  "The task or type of work I dislike most",
  "Productivity app I couldn't live without",
  "Favorite method of procrastination",
  "My best sessions have this in common",
  "I love it when my Refocus partner does this",
  "My biggest pet peeve is when my Refocus partner does this",
  "Top 1-2 tasks I use Refocus for most often",
  "If I could add or change one thing about Refocus, it would be",
] as const;

type AboutMeKey = (typeof ABOUT_ME_PROMPTS)[number];

const ABOUT_MAX = 280;
const PROMPT_SUGGESTIONS = 6;

function emptyAboutMe(): Record<AboutMeKey, string> {
  return ABOUT_ME_PROMPTS.reduce(
    (acc, prompt) => {
      acc[prompt] = "";
      return acc;
    },
    {} as Record<AboutMeKey, string>,
  );
}

type UserInfo = {
  email?: string;
  emailVerified?: boolean;
  username?: string | null;
  firstname?: string | null;
  lastname?: string | null;
  name?: string | null;
  about?: string | null;
  interests?: string[];
  location?: string | null;
  website?: string | null;
  aboutMe?: Partial<Record<AboutMeKey, string>> | null;
  avatarUrl?: string | null;
};

type EditableFields = {
  username: string;
  firstname: string;
  lastname: string;
  about: string;
  interests: string[];
  location: string;
  website: string;
  aboutMe: Record<AboutMeKey, string>;
};

function toEditable(u: UserInfo | null): EditableFields {
  return {
    username: u?.username || "",
    firstname: u?.firstname || "",
    lastname: u?.lastname || "",
    about: u?.about || "",
    interests: u?.interests || [],
    location: u?.location || "",
    website: u?.website || "",
    aboutMe: { ...emptyAboutMe(), ...(u?.aboutMe || {}) },
  };
}

type Props = {
  /** True inside the dashboard (links stay in the dashboard shell). */
  embedded?: boolean;
};

const card = "rounded-[18px] border-2 border-b-4 border-rf-chunk bg-rf-card";
const eyebrow = "text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-rf-ink-mute";
const sectionTitle = "text-[15px] font-extrabold tracking-[-0.01em] text-rf-ink";
const inputCls =
  "h-[42px] w-full rounded-xl border-2 border-rf-chunk bg-rf-card px-3 text-sm text-rf-ink outline-none focus:border-rf-primary/50";
const textareaCls =
  "w-full resize-y rounded-xl border-2 border-rf-chunk bg-rf-card px-3 py-2.5 text-sm leading-[1.55] text-rf-ink outline-none focus:border-rf-primary/50";
const dashedBtn =
  "inline-flex items-center gap-1.5 rounded-full border-2 border-dashed border-rf-primary/35 bg-rf-primary/[.06] font-bold text-rf-primary transition-colors hover:bg-rf-primary/10";

export function ProfileView({ embedded = false }: Props) {
  const { update: updateSession } = useSession();
  const { stats } = useSessionStats();
  const [user, setUser] = useState<UserInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [newInterest, setNewInterest] = useState("");
  const [addedPrompts, setAddedPrompts] = useState<AboutMeKey[]>([]);
  const [showAllPrompts, setShowAllPrompts] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<
    "idle" | "checking" | "available" | "taken"
  >("idle");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [cropImageUrl, setCropImageUrl] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [editFields, setEditFields] = useState<EditableFields>(() => toEditable(null));

  const loadUser = useCallback(async () => {
    try {
      const res = await fetch("/api/users/me");
      if (!res.ok) return;
      const data = await res.json();
      setUser(data?.user || null);
      if (data?.user) setEditFields(toEditable(data.user));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUser();
  }, [loadUser]);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const flash = (msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  };

  const startEdit = () => {
    setEditFields(toEditable(user));
    setAddedPrompts([]);
    setSaveError(null);
    setIsEditing(true);
  };

  const handleCancel = () => {
    setEditFields(toEditable(user));
    setUsernameStatus("idle");
    setIsEditing(false);
    setAddedPrompts([]);
    setNewInterest("");
    setSaveError(null);
  };

  const dirty =
    isEditing && JSON.stringify(editFields) !== JSON.stringify(toEditable(user));
  const usernameBlocked = usernameStatus === "taken" || usernameStatus === "checking";
  const canSave = dirty && !usernameBlocked && !saving;

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await fetch("/api/users/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editFields),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setSaveError(data.error || "Couldn't save your profile");
        return;
      }
      setUsernameStatus("idle");
      await loadUser();
      const nextName = [editFields.firstname, editFields.lastname].filter(Boolean).join(" ");
      await updateSession({ name: nextName || null });
      setIsEditing(false);
      setAddedPrompts([]);
      setNewInterest("");
      flash("Profile saved");
    } finally {
      setSaving(false);
    }
  };

  // Debounced username availability check
  useEffect(() => {
    if (!isEditing) return;
    const trimmed = editFields.username.trim().toLowerCase();
    if (!trimmed || trimmed === (user?.username || "")) {
      setUsernameStatus("idle");
      return;
    }
    if (!/^[a-z0-9_-]{3,20}$/.test(trimmed)) {
      setUsernameStatus("taken");
      return;
    }
    setUsernameStatus("checking");
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/users/username?q=${encodeURIComponent(trimmed)}`);
        const data = await res.json();
        setUsernameStatus(data.available ? "available" : "taken");
      } catch {
        setUsernameStatus("idle");
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [editFields.username, isEditing, user?.username]);

  const setField = <K extends keyof EditableFields>(key: K, value: EditableFields[K]) =>
    setEditFields((prev) => ({ ...prev, [key]: value }));

  const addInterest = () => {
    const trimmed = newInterest.trim();
    if (trimmed && !editFields.interests.includes(trimmed)) {
      setField("interests", [...editFields.interests, trimmed]);
    }
    setNewInterest("");
  };

  const removeInterest = (interest: string) =>
    setField(
      "interests",
      editFields.interests.filter((i) => i !== interest),
    );

  const copyProfileLink = () => {
    if (!user?.username) return;
    void navigator.clipboard?.writeText(`${window.location.origin}/u/${user.username}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const uploadAvatarFile = async (file: File) => {
    setAvatarUploading(true);
    setAvatarError(null);
    try {
      const form = new FormData();
      form.append("avatar", file);
      const res = await fetch("/api/users/me/avatar", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAvatarError(data.error || "Upload failed");
        return;
      }
      setUser((prev) => (prev ? { ...prev, avatarUrl: data.avatarUrl ?? prev.avatarUrl } : prev));
      await updateSession({ image: data.avatarUrl ?? null });
    } catch {
      setAvatarError("Upload failed");
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAvatarError(null);
    setCropImageUrl(URL.createObjectURL(file));
  };

  const closeCropModal = () => {
    if (cropImageUrl) URL.revokeObjectURL(cropImageUrl);
    setCropImageUrl(null);
  };

  const handleCropComplete = async (file: File) => {
    closeCropModal();
    await uploadAvatarFile(file);
  };

  const handleAvatarRemove = async () => {
    setAvatarUploading(true);
    setAvatarError(null);
    try {
      const res = await fetch("/api/users/me/avatar", { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAvatarError(data.error || "Could not remove photo");
        return;
      }
      setUser((prev) => (prev ? { ...prev, avatarUrl: data.avatarUrl ?? null } : prev));
      await updateSession({ image: data.avatarUrl ?? null });
    } catch {
      setAvatarError("Could not remove photo");
    } finally {
      setAvatarUploading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex w-full flex-col gap-5">
        <div className={`${card} h-[180px] animate-pulse`} />
        <div className={`${card} h-[140px] animate-pulse`} />
        <div className={`${card} h-[200px] animate-pulse`} />
      </div>
    );
  }

  const shown = isEditing ? editFields : toEditable(user);
  const firstname = shown.firstname;
  const lastname = shown.lastname;
  const displayName =
    [firstname, lastname].filter(Boolean).join(" ") || user?.name || user?.email || "User";
  const initials = `${(firstname?.[0] || user?.name?.[0] || user?.email?.[0] || "U").toUpperCase()}${(
    lastname?.[0] || ""
  ).toUpperCase()}`;

  const answeredPrompts = ABOUT_ME_PROMPTS.filter(
    (prompt) => (user?.aboutMe?.[prompt] || "").trim().length > 0,
  );
  const draftPrompts = ABOUT_ME_PROMPTS.filter(
    (prompt) => addedPrompts.includes(prompt) || (editFields.aboutMe[prompt] || "").trim().length > 0,
  );
  const unansweredPrompts = ABOUT_ME_PROMPTS.filter((prompt) => !draftPrompts.includes(prompt));
  const suggestedPrompts = showAllPrompts
    ? unansweredPrompts
    : unansweredPrompts.slice(0, PROMPT_SUGGESTIONS);

  const websiteHref = user?.website
    ? user.website.startsWith("http")
      ? user.website
      : `https://${user.website}`
    : undefined;
  const websiteLabel = user?.website?.replace(/^https?:\/\//, "");
  const publicHref = user?.username
    ? embedded
      ? profileHref(user.username)
      : `/u/${user.username}`
    : null;

  // Profile completeness: what the design counts toward a "full" profile.
  const checks = [
    !!user?.about,
    (user?.interests?.length ?? 0) >= 3,
    !!user?.location,
    !!user?.website,
    answeredPrompts.length >= 3,
    true,
  ];
  const completion = Math.round((checks.filter(Boolean).length / checks.length) * 100);
  const todo: string[] = [];
  if (!user?.website) todo.push("Add website");
  if (answeredPrompts.length < 5) {
    const n = 5 - answeredPrompts.length;
    todo.push(`Answer ${n} more prompt${n === 1 ? "" : "s"}`);
  }
  if (!user?.location) todo.push("Add location");

  const streak = stats?.currentStreak ?? 0;

  let unameMsg = "3–20 characters: letters, numbers, - and _";
  let unameTone: "mute" | "bad" | "ok" = "mute";
  if (isEditing) {
    const u = editFields.username;
    if (u === (user?.username || "")) unameMsg = "This is your current username";
    else if (usernameStatus === "checking") unameMsg = "Checking availability…";
    else if (usernameStatus === "taken") {
      unameTone = "bad";
      unameMsg = u.length < 3 ? "Username must be at least 3 characters" : "Username is already taken";
    } else if (usernameStatus === "available") {
      unameTone = "ok";
      unameMsg = "Username is available";
    }
  }

  const hours = Math.floor((stats?.totalMinutes ?? 0) / 60);
  const mins = (stats?.totalMinutes ?? 0) % 60;
  const statTiles = stats
    ? [
        { label: "Completed", value: String(stats.completed), unit: "" },
        { label: "Focused", value: String(hours), unit: mins ? `h ${mins}m` : "h" },
        { label: "Attendance", value: formatPercent(stats.attendanceRate).replace("%", ""), unit: "%" },
        { label: "Streak", value: String(stats.currentStreak), unit: stats.currentStreak === 1 ? "day" : "days" },
      ]
    : [];

  return (
    <div
      className="flex w-full max-w-[980px] flex-col gap-5"
      style={{ marginInline: embedded ? 0 : "auto", paddingBottom: isEditing ? 88 : 0 }}
    >
      {user && user.emailVerified === false ? <EmailVerificationBanner email={user.email} /> : null}

      <header className={`${card} p-[22px]`}>
        <div className="flex flex-wrap items-center gap-5">
          <div className="flex flex-none flex-col items-center gap-2">
            <div className="relative">
              <span
                className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-4 border-rf-card bg-rf-tint-blush text-[32px] font-extrabold text-rf-pink-ink shadow-[0_0_0_2px_var(--rf-chunk)] transition-opacity"
                style={{ opacity: avatarUploading ? 0.65 : 1 }}
              >
                {user?.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  initials
                )}
              </span>
              <button
                type="button"
                onClick={() => {
                  setAvatarError(null);
                  avatarInputRef.current?.click();
                }}
                disabled={avatarUploading}
                aria-label="Change profile photo"
                title="Change photo"
                className="absolute -bottom-0.5 -right-0.5 grid h-[34px] w-[34px] place-items-center rounded-full border-[3px] border-rf-card bg-rf-primary text-white shadow-[0_2px_0_var(--rf-primary-shadow)] disabled:cursor-wait"
              >
                <Camera className="h-[15px] w-[15px]" />
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleAvatarChange}
                className="hidden"
                aria-hidden
                tabIndex={-1}
              />
            </div>
            {user?.avatarUrl ? (
              <button
                type="button"
                onClick={handleAvatarRemove}
                disabled={avatarUploading}
                className="inline-flex items-center gap-1 text-xs text-rf-ink-mute hover:text-rf-ink disabled:cursor-wait"
              >
                <Trash2 className="h-3 w-3" /> Remove photo
              </button>
            ) : null}
            {avatarError ? (
              <p className="max-w-[120px] text-center text-xs text-rf-danger">{avatarError}</p>
            ) : null}
          </div>

          <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[clamp(24px,4vw,32px)] font-semibold leading-[1.05] tracking-[-0.04em] text-rf-ink">
                {displayName}
              </h1>
              <RoleTag username={user?.username} />
              {streak > 0 ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-rf-streak-bg py-0.5 pl-[7px] pr-[9px] text-xs font-bold text-rf-streak-ink">
                  <Flame className="h-3 w-3 text-rf-streak" fill="currentColor" strokeWidth={0} />
                  {streak}-day streak
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[13.5px] text-rf-ink-soft">
              {user?.username ? (
                <button
                  type="button"
                  onClick={copyProfileLink}
                  title="Copy profile link"
                  className="inline-flex items-center gap-1.5 py-0.5 pr-2 font-bold text-rf-ink-soft"
                >
                  @{user.username}
                  {copied ? (
                    <span className="inline-flex items-center gap-0.5 text-[11.5px] text-rf-success">
                      <Check className="h-3 w-3" strokeWidth={3} />
                      Copied
                    </span>
                  ) : (
                    <Copy className="h-3 w-3 text-rf-ink-mute" />
                  )}
                </button>
              ) : null}
              {user?.location ? (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-[13px] w-[13px]" />
                  {user.location}
                </span>
              ) : null}
              {websiteHref ? (
                <a
                  href={websiteHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-rf-primary"
                >
                  <Globe className="h-[13px] w-[13px]" />
                  {websiteLabel}
                </a>
              ) : null}
            </div>
            {user?.email ? (
              <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-rf-ink-mute">
                <span>{user.email}</span>
                {user.emailVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rf-success-soft px-2 py-px text-[11px] font-bold text-rf-success">
                    <Check className="h-[11px] w-[11px]" strokeWidth={3} />
                    Verified
                  </span>
                ) : (
                  <span className="rounded-full bg-rf-amber-bg px-2 py-px text-[11px] font-bold text-rf-amber-ink">
                    Unverified
                  </span>
                )}
              </div>
            ) : null}
          </div>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {publicHref ? (
              <Link
                href={publicHref}
                className="rf-btn h-[38px] rounded-xl px-3.5 text-[13px] no-underline hover:no-underline"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Public view
              </Link>
            ) : null}
            {!isEditing ? (
              <button
                type="button"
                onClick={startEdit}
                className="rf-btn-primary h-[38px] rounded-xl px-4 text-[13px]"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit profile
              </button>
            ) : null}
          </div>
        </div>

        {!isEditing && completion < 100 ? (
          <div className="mt-[18px] flex flex-wrap items-center gap-x-[18px] gap-y-2.5 border-t-2 border-rf-line-soft pt-4">
            <div className="flex min-w-0 flex-[1_1_220px] flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13px] font-extrabold text-rf-ink">Profile {completion}% complete</span>
                <span className="text-xs text-rf-ink-mute">Fuller profiles get better matches</span>
              </div>
              <span className="relative h-2 overflow-hidden rounded-full bg-rf-line-soft">
                <span
                  className="absolute inset-y-0 left-0 rounded-full bg-rf-primary"
                  style={{ width: `${completion}%` }}
                />
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {todo.map((label) => (
                <button key={label} type="button" onClick={startEdit} className={`${dashedBtn} h-[30px] px-2.5 text-xs`}>
                  <Plus className="h-3 w-3" strokeWidth={2.6} />
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </header>

      {!isEditing ? (
        <>
          <section className={`${card} flex flex-wrap items-stretch gap-x-8 gap-y-6 px-[22px] py-5`}>
            <div className="flex flex-[1_1_400px] flex-col gap-3.5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className={sectionTitle}>Session stats</h2>
                <Link href="/dashboard?tab=sessions" className="text-[12.5px] font-semibold text-rf-primary">
                  Full history →
                </Link>
              </div>
              {stats && stats.booked > 0 ? (
                <div className="grid grid-cols-[repeat(auto-fit,minmax(110px,1fr))] gap-4">
                  {statTiles.map((t) => (
                    <div key={t.label} className="flex flex-col gap-0.5">
                      <span className={eyebrow}>{t.label}</span>
                      <span className="font-rf-mono text-[26px] font-medium leading-[1.15] tracking-[-0.03em] text-rf-ink">
                        {t.value}
                        {t.unit ? <span className="ml-[3px] text-[13px] text-rf-ink-mute">{t.unit}</span> : null}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[13.5px] text-rf-ink-mute">
                  {stats ? "Complete your first session to start tracking focus history." : "Loading your stats…"}
                </p>
              )}
            </div>
            {stats && stats.booked > 0 ? (
              <div className="flex flex-none flex-col gap-2 sm:border-l-2 sm:border-rf-line-soft sm:pl-6">
                <span className={eyebrow}>Last 8 weeks</span>
                <ActivityHeatmap stats={stats} bare />
              </div>
            ) : null}
          </section>

          <div className="grid items-start gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
            <section className={`${card} flex flex-col gap-3 px-[22px] py-5`}>
              <h2 className={sectionTitle}>About</h2>
              <p
                className={`whitespace-pre-wrap text-[14.5px] leading-[1.6] [text-wrap:pretty] ${
                  user?.about ? "text-rf-ink" : "text-rf-ink-mute"
                }`}
              >
                {user?.about || "No bio added yet."}
              </p>
              <div className="my-1 h-0.5 bg-rf-line-soft" />
              <div className="flex items-baseline justify-between gap-2">
                <h2 className={sectionTitle}>Interests</h2>
                <span className="text-xs text-rf-ink-mute">Used for smart matching</span>
              </div>
              {(user?.interests?.length ?? 0) > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {user?.interests?.map((interest) => (
                    <span
                      key={interest}
                      className="rounded-full bg-rf-primary/10 px-[11px] py-1 text-[12.5px] font-bold text-rf-primary"
                    >
                      {interest}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-rf-ink-mute">No interests added yet.</p>
              )}
            </section>

            <section className={`${card} flex flex-col gap-3.5 px-[22px] py-5`}>
              <div className="flex items-baseline justify-between gap-2">
                <h2 className={sectionTitle}>About me</h2>
                <span className="text-xs text-rf-ink-mute">
                  {answeredPrompts.length} of {ABOUT_ME_PROMPTS.length} answered
                </span>
              </div>
              {answeredPrompts.length > 0 ? (
                <div className="flex flex-col gap-2.5">
                  {answeredPrompts.map((prompt) => (
                    <div key={prompt} className="rounded-xl bg-rf-bg px-3.5 py-3">
                      <div className="text-xs font-bold text-rf-ink-mute">{prompt}</div>
                      <div className="mt-1 whitespace-pre-wrap text-sm leading-normal text-rf-ink">
                        {user?.aboutMe?.[prompt]}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-rf-ink-mute">No prompt answers added yet.</p>
              )}
              {answeredPrompts.length < ABOUT_ME_PROMPTS.length ? (
                <button type="button" onClick={startEdit} className={`${dashedBtn} h-8 self-start rounded-[10px] px-3 text-[12.5px]`}>
                  <Plus className="h-3 w-3" strokeWidth={2.6} />
                  Answer another prompt
                </button>
              ) : null}
            </section>
          </div>
        </>
      ) : (
        <>
          <section className={`${card} flex flex-col gap-4 px-[22px] py-5`}>
            <div>
              <h2 className={sectionTitle}>Basic info</h2>
              <p className="mt-0.5 text-[13px] text-rf-ink-mute">Name, handle, and how partners find you.</p>
            </div>
            <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr))]">
              <label className="col-span-full flex flex-col gap-1.5">
                <span className={eyebrow}>Username</span>
                <span
                  className={`flex h-[42px] items-center gap-1.5 rounded-xl border-2 bg-rf-card px-3 text-rf-ink-mute ${
                    unameTone === "bad"
                      ? "border-rf-danger/50"
                      : unameTone === "ok"
                        ? "border-rf-success/50"
                        : "border-rf-chunk"
                  }`}
                >
                  @
                  <input
                    value={editFields.username}
                    onChange={(e) =>
                      setField("username", e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""))
                    }
                    maxLength={20}
                    placeholder="yourname"
                    className="min-w-0 flex-1 border-0 bg-transparent text-sm text-rf-ink outline-none"
                  />
                </span>
                <span
                  className={`text-xs font-semibold ${
                    unameTone === "bad" ? "text-rf-danger" : unameTone === "ok" ? "text-rf-success" : "text-rf-ink-mute"
                  }`}
                >
                  {unameMsg}
                </span>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={eyebrow}>First name</span>
                <input value={editFields.firstname} onChange={(e) => setField("firstname", e.target.value)} className={inputCls} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={eyebrow}>Last name</span>
                <input value={editFields.lastname} onChange={(e) => setField("lastname", e.target.value)} className={inputCls} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={eyebrow}>Location</span>
                <input
                  value={editFields.location}
                  onChange={(e) => setField("location", e.target.value)}
                  placeholder="City, Country"
                  className={inputCls}
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={eyebrow}>Website</span>
                <input
                  value={editFields.website}
                  onChange={(e) => setField("website", e.target.value)}
                  placeholder="yourwebsite.com"
                  className={inputCls}
                />
              </label>
            </div>
          </section>

          <section className={`${card} flex flex-col gap-3.5 px-[22px] py-5`}>
            <div className="flex items-baseline justify-between gap-2">
              <h2 className={sectionTitle}>About</h2>
              <span className="font-rf-mono text-[11.5px] text-rf-ink-mute">
                {editFields.about.length}/{ABOUT_MAX}
              </span>
            </div>
            <textarea
              value={editFields.about}
              onChange={(e) => setField("about", e.target.value.slice(0, ABOUT_MAX))}
              rows={4}
              placeholder="What do you do — and what's a session with you like?"
              className={textareaCls}
            />
            <div className="h-0.5 bg-rf-line-soft" />
            <h2 className={sectionTitle}>Interests</h2>
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border-2 border-rf-chunk p-2 focus-within:border-rf-primary/50">
              {editFields.interests.map((interest) => (
                <button
                  key={interest}
                  type="button"
                  onClick={() => removeInterest(interest)}
                  title="Remove"
                  className="inline-flex h-7 items-center gap-1.5 rounded-full bg-rf-primary/10 pl-[11px] pr-2 text-[12.5px] font-bold text-rf-primary transition-colors hover:bg-rf-warn-soft hover:text-rf-warn"
                >
                  {interest}
                  <X className="h-[11px] w-[11px]" strokeWidth={2.6} />
                </button>
              ))}
              <input
                value={newInterest}
                onChange={(e) => setNewInterest(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    addInterest();
                  } else if (e.key === "Backspace" && !newInterest && editFields.interests.length) {
                    setField("interests", editFields.interests.slice(0, -1));
                  }
                }}
                onBlur={() => newInterest.trim() && addInterest()}
                placeholder="Add an interest, press Enter"
                className="h-7 min-w-[120px] flex-[1_1_160px] border-0 bg-transparent text-[13px] text-rf-ink outline-none"
              />
            </div>
          </section>

          <section className={`${card} flex flex-col gap-3.5 px-[22px] py-5`}>
            <div>
              <h2 className={sectionTitle}>About me prompts</h2>
              <p className="mt-0.5 text-[13px] text-rf-ink-mute">Answer the ones you like; empty prompts stay hidden.</p>
            </div>
            {draftPrompts.map((prompt) => {
              const idx = ABOUT_ME_PROMPTS.indexOf(prompt);
              return (
                <div key={prompt} className="flex flex-col gap-1.5">
                  <div className="flex justify-between gap-3">
                    <label htmlFor={`aboutme-${idx}`} className="text-[12.5px] font-bold text-rf-ink-soft">
                      {prompt}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setAddedPrompts((prev) => prev.filter((p) => p !== prompt));
                        setEditFields((prev) => ({ ...prev, aboutMe: { ...prev.aboutMe, [prompt]: "" } }));
                      }}
                      className="flex-none text-xs font-bold text-rf-ink-mute hover:text-rf-warn"
                    >
                      Remove
                    </button>
                  </div>
                  <textarea
                    id={`aboutme-${idx}`}
                    value={editFields.aboutMe[prompt]}
                    onChange={(e) =>
                      setEditFields((prev) => ({ ...prev, aboutMe: { ...prev.aboutMe, [prompt]: e.target.value } }))
                    }
                    rows={2}
                    placeholder="Optional"
                    className={textareaCls}
                  />
                </div>
              );
            })}
            {unansweredPrompts.length > 0 ? (
              <div className="flex flex-col gap-2">
                <span className={eyebrow}>Add a prompt</span>
                <div className="flex flex-wrap gap-1.5">
                  {suggestedPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setAddedPrompts((prev) => [...prev, prompt])}
                      className="inline-flex h-[30px] items-center gap-1.5 rounded-full border-2 border-rf-chunk bg-rf-card px-[11px] text-[12.5px] font-bold text-rf-ink-soft transition-colors hover:border-rf-primary/50 hover:text-rf-primary"
                    >
                      <Plus className="h-[11px] w-[11px]" strokeWidth={2.6} />
                      {prompt}
                    </button>
                  ))}
                  {unansweredPrompts.length > PROMPT_SUGGESTIONS ? (
                    <button
                      type="button"
                      onClick={() => setShowAllPrompts((v) => !v)}
                      className="h-[30px] px-[11px] text-[12.5px] font-bold text-rf-primary"
                    >
                      {showAllPrompts ? "Show fewer" : `Show all ${unansweredPrompts.length}`}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>
        </>
      )}

      {isEditing ? (
        <div className="fixed bottom-20 left-1/2 z-[70] flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-3.5 rounded-2xl bg-[#0a0a0a] py-2 pl-[18px] pr-2 text-white shadow-[0_12px_30px_rgba(0,0,0,.25)] lg:bottom-5">
          <span className="whitespace-nowrap text-[13px]">
            {saveError ?? (dirty ? "Unsaved changes" : "Editing profile")}
          </span>
          <button
            type="button"
            onClick={handleCancel}
            disabled={saving}
            className="h-9 rounded-[10px] bg-white/[.12] px-3.5 text-[13px] font-bold text-white hover:bg-white/20"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-rf-primary px-4 text-[13px] font-extrabold text-white disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2.6} />
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      ) : null}

      {toast ? (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-[95] -translate-x-1/2 rounded-[14px] bg-[#0a0a0a] px-4 py-2.5 text-[13px] text-white shadow-[0_10px_30px_rgba(0,0,0,.2)] lg:bottom-6"
        >
          {toast}
        </div>
      ) : null}

      {cropImageUrl ? (
        <AvatarCropModal imageUrl={cropImageUrl} onCancel={closeCropModal} onComplete={handleCropComplete} />
      ) : null}
    </div>
  );
}
