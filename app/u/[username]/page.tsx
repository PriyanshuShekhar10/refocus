import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/mongodb";
import { getServerSession } from "next-auth";
import { BadgeCheck, Calendar, Globe, MapPin } from "lucide-react";
import type { Metadata } from "next";
import { RefocusLogo } from "@/components/brand/RefocusLogo";
import { authOptions } from "@/lib/auth";
import { isEmailVerified } from "@/lib/emailVerification";
import { MascotEyes } from "@/components/brand/MascotEyes";
import ProfileSessionHistory from "@/app/(product)/components/ProfileSessionHistory";
import { getSiteUrl } from "@/lib/site";
import { resolveAvatarUrl } from "@/lib/userAvatar";
import { resolvePublicAttendanceForUser } from "@/lib/sessionAttendanceQuery";
import { RoleTag } from "@/components/founder-tag";

type Props = { params: Promise<{ username: string }> };
const siteUrl = getSiteUrl();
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

type ProfileUser = Awaited<ReturnType<typeof getUser>>;

async function getUser(username: string) {
  const db = await getDb();
  // Remove leading @ if present and decode URL encoded characters
  const cleanUsername = decodeURIComponent(username)
    .replace(/^@/, "")
    .toLowerCase();
  return db.collection("users").findOne(
    { username: cleanUsername },
    {
      projection: {
        username: 1,
        name: 1,
        firstname: 1,
        lastname: 1,
        about: 1,
        aboutMe: 1,
        interests: 1,
        location: 1,
        website: 1,
        createdAt: 1,
        avatar_url: 1,
        image: 1,
        publicAttendance: 1,
        publicAttendanceAt: 1,
        emailVerified: 1,
      },
    }
  );
}

/** Every profile is public. */
async function getViewableUser(username: string): Promise<{
  user: NonNullable<ProfileUser>;
} | null> {
  const user = await getUser(username);
  return user ? { user } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const viewed = await getViewableUser(username);
  if (!viewed) {
    return {
      title: "User not found — Refocus",
      robots: { index: false, follow: false },
    };
  }
  const { user } = viewed;
  const name = user.name || user.username || username;
  const canonicalPath = `/u/${user.username}`;
  const description = user.about || `${name}'s profile on Refocus`;
  return {
    title: `${name} (@${user.username}) — Refocus`,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      title: `${name} (@${user.username}) — Refocus`,
      description,
      url: `${siteUrl}${canonicalPath}`,
      siteName: "Refocus",
      images: [
        {
          url: "/opengraph-image.png",
          width: 1200,
          height: 630,
          alt: `${name} profile on Refocus`,
        },
      ],
      type: "profile",
    },
    twitter: {
      card: "summary_large_image",
      title: `${name} (@${user.username}) — Refocus`,
      description,
      images: ["/twitter-image.png"],
    },
  };
}

const card = "rounded-[18px] border-2 border-b-4 border-rf-chunk bg-rf-card";
const sectionTitle = "text-[15px] font-extrabold tracking-[-0.01em] text-rf-ink";
const eyebrow = "text-[11.5px] font-extrabold uppercase tracking-[0.06em] text-rf-ink-mute";
const TINTS = ["bg-rf-tint-sage", "bg-rf-tint-blush", "bg-rf-tint-butter", "bg-rf-tint-lavender", "bg-rf-tint-clay", "bg-rf-tint-sky"];

function tintFor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

export default async function PublicProfilePage({ params }: Props) {
  const { username } = await params;
  const viewed = await getViewableUser(username);
  if (!viewed) notFound();
  const { user } = viewed;
  const userId = String(user._id);

  const session = await getServerSession(authOptions);
  const viewerId = (session?.user as { id?: string } | undefined)?.id ?? null;
  const isMe = viewerId === userId;

  const firstname = user.firstname ?? "";
  const lastname = user.lastname ?? "";
  const displayName =
    [firstname, lastname].filter(Boolean).join(" ") ||
    user.name ||
    user.username;
  const first = String(firstname || displayName).replace(/^@/, "").split(/\s+/)[0];
  const initials = `${(firstname?.[0] || user.username?.[0] || "U").toUpperCase()}${(
    lastname?.[0] || ""
  ).toUpperCase()}`;
  const profileUser = user as typeof user & {
    avatar_url?: string | null;
    image?: string | null;
  };
  const avatarUrl = resolveAvatarUrl(profileUser);
  const verified = isEmailVerified(user.emailVerified);
  const joinedDate = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      })
    : null;
  const aboutMeEntries = ABOUT_ME_PROMPTS.map((prompt) => {
    const value =
      typeof (user.aboutMe as Record<string, unknown> | undefined)?.[prompt] ===
      "string"
        ? ((user.aboutMe as Record<string, string>)[prompt] || "").trim()
        : "";
    return { prompt, value };
  }).filter((entry) => entry.value.length > 0);
  const interests: string[] = Array.isArray(user.interests) ? user.interests : [];
  const attendance = await resolvePublicAttendanceForUser(
    await getDb(),
    userId,
    user,
  );
  const website = user.website
    ? String(user.website).startsWith("http")
      ? String(user.website)
      : `https://${user.website}`
    : null;
  const profilePath = `/u/${user.username}`;
  const profileUrl = `${siteUrl}${profilePath}`;
  const profileDescription = user.about || `${displayName}'s profile on Refocus`;
  const profileJsonLd = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url: profileUrl,
    name: `${displayName} (@${user.username})`,
    description: profileDescription,
    mainEntity: {
      "@type": "Person",
      name: displayName,
      alternateName: `@${user.username}`,
      description: user.about ?? undefined,
      url: profileUrl,
      sameAs: website ? [website] : undefined,
    },
  };

  const primary = isMe
    ? { label: "Edit profile", href: "/dashboard?tab=profile" }
    : viewerId
      ? { label: "Open in Refocus", href: `/dashboard?tab=user&u=${encodeURIComponent(String(user.username))}` }
      : { label: `Focus with ${first}`, href: "/auth/sign-up" };

  return (
    <div className="min-h-dvh bg-rf-bg font-rf text-rf-ink">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(profileJsonLd).replace(/</g, "\\u003c") }}
      />

      <nav className="sticky top-0 z-30 border-b-2 border-rf-line-soft bg-rf-bg/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[980px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" aria-label="Refocus home" className="no-underline">
            <RefocusLogo size={36} title="" />
          </Link>
          <div className="flex items-center gap-2">
            {viewerId ? (
              <Link href="/dashboard" className="rf-btn h-9 px-3.5 text-[13px] no-underline hover:no-underline">
                Dashboard
              </Link>
            ) : (
              <>
                <Link
                  href="/auth/login"
                  className="hidden h-9 items-center px-3 text-[13px] font-bold text-rf-ink-soft no-underline hover:text-rf-ink sm:inline-flex"
                >
                  Sign in
                </Link>
                <Link href="/auth/sign-up" className="rf-btn rf-btn-primary h-9 px-3.5 text-[13px] no-underline hover:no-underline">
                  Start focusing
                </Link>
              </>
            )}
          </div>
        </div>
      </nav>

      <main className="mx-auto flex max-w-[980px] flex-col gap-5 px-4 pb-20 pt-8 sm:px-6 sm:pt-10">
        <header className={`${card} p-[22px]`}>
          <div className="flex flex-wrap items-center gap-5">
            <div
              className={`grid h-24 w-24 flex-none place-items-center overflow-hidden rounded-full border-4 border-rf-card text-[32px] font-extrabold text-rf-ink shadow-[0_0_0_2px_var(--rf-chunk)] ${avatarUrl ? "" : tintFor(userId)}`}
            >
              {avatarUrl ? (
                // User avatars come from Google or Vercel Blob. next/image
                // rejects hosts that are not in remotePatterns (Google
                // photos 400), so use a plain img like the dashboard.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={displayName}
                  width={96}
                  height={96}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                initials
              )}
            </div>

            <div className="flex min-w-[220px] flex-1 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-[clamp(22px,4vw,28px)] font-extrabold leading-tight tracking-[-0.02em] text-rf-ink">
                  {displayName}
                </h1>
                <RoleTag userId={userId} />
                {verified ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-rf-success-soft px-2 py-[2px] text-[11.5px] font-bold text-rf-success">
                    <BadgeCheck className="h-3.5 w-3.5" strokeWidth={2.4} />
                    Verified
                  </span>
                ) : null}
              </div>
              <p className="text-[14px] font-semibold text-rf-ink-mute">@{user.username}</p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-rf-ink-soft">
                {user.location ? (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" strokeWidth={2.2} />
                    {user.location}
                  </span>
                ) : null}
                {website ? (
                  <a
                    href={website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-rf-primary no-underline hover:underline"
                  >
                    <Globe className="h-3.5 w-3.5" strokeWidth={2.2} />
                    {String(user.website).replace(/^https?:\/\//, "")}
                  </a>
                ) : null}
                {joinedDate ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5" strokeWidth={2.2} />
                    Joined {joinedDate}
                  </span>
                ) : null}
              </div>
            </div>

            <Link
              href={primary.href}
              className="rf-btn rf-btn-primary h-10 px-4 text-[13.5px] no-underline hover:no-underline"
            >
              {primary.label}
            </Link>
          </div>

          {attendance ? (
            <div className="mt-[18px] grid gap-4 border-t-2 border-rf-line-soft pt-4 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">
              <div className="flex flex-col gap-1.5">
                <span className={eyebrow}>Attendance</span>
                <div className="flex items-center gap-2.5">
                  <span className="text-[22px] font-extrabold leading-none tracking-[-0.03em] text-rf-ink">
                    {attendance.percent}%
                  </span>
                  <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-rf-line-soft">
                    <span
                      className="absolute inset-y-0 left-0 rounded-full bg-rf-primary"
                      style={{ width: `${Math.min(100, Math.max(0, attendance.percent))}%` }}
                    />
                  </span>
                </div>
                <span className="text-xs text-rf-ink-mute">
                  Showed up to {attendance.attended} of {attendance.booked} booked
                </span>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className={eyebrow}>Sessions</span>
                <span className="text-[22px] font-extrabold leading-none tracking-[-0.03em] text-rf-ink">
                  {attendance.attended}
                </span>
                <span className="text-xs text-rf-ink-mute">attended with a partner</span>
              </div>
            </div>
          ) : null}
        </header>

        {viewerId ? (
          <ProfileSessionHistory
            username={String(user.username)}
            targetId={userId}
            viewerId={viewerId}
            firstName={first}
          />
        ) : null}

        {user.about || interests.length || aboutMeEntries.length ? (
          <div className="grid items-start gap-5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
            {user.about || interests.length ? (
              <section className={`${card} flex flex-col gap-3 px-[22px] py-5`}>
                {user.about ? (
                  <>
                    <h2 className={sectionTitle}>About</h2>
                    <p className="whitespace-pre-wrap text-[14.5px] leading-[1.6] text-rf-ink [text-wrap:pretty]">
                      {user.about}
                    </p>
                  </>
                ) : null}
                {user.about && interests.length ? <div className="my-1 h-0.5 bg-rf-line-soft" /> : null}
                {interests.length ? (
                  <>
                    <h2 className={sectionTitle}>Interests</h2>
                    <div className="flex flex-wrap gap-1.5">
                      {interests.map((interest) => (
                        <span
                          key={interest}
                          className="inline-flex items-center rounded-full border-2 border-transparent bg-rf-bg px-2.5 py-[3px] text-[12.5px] font-bold text-rf-ink-soft"
                        >
                          {interest}
                        </span>
                      ))}
                    </div>
                  </>
                ) : null}
              </section>
            ) : null}

            {aboutMeEntries.length ? (
              <section className={`${card} flex flex-col gap-3 px-[22px] py-5`}>
                <div>
                  <h2 className={sectionTitle}>About me</h2>
                  <p className="mt-0.5 text-[13px] text-rf-ink-mute">How {first} works, focuses, and partners.</p>
                </div>
                {aboutMeEntries.map((entry) => (
                  <div key={entry.prompt} className="rounded-xl bg-rf-bg px-3.5 py-3">
                    <div className="text-xs font-bold text-rf-ink-mute">{entry.prompt}</div>
                    <div className="mt-1 whitespace-pre-wrap text-sm leading-normal text-rf-ink">{entry.value}</div>
                  </div>
                ))}
              </section>
            ) : null}
          </div>
        ) : null}

        {!viewerId ? (
          <section className={`${card} flex flex-wrap items-center justify-between gap-4 px-[22px] py-5`}>
            <div className="flex items-center gap-3">
              <MascotEyes size={44} />
              <div>
                <h2 className={sectionTitle}>Focus alongside {first}</h2>
                <p className="mt-0.5 text-[13px] text-rf-ink-mute">
                  Book live, camera-on work sessions with a partner on Refocus.
                </p>
              </div>
            </div>
            <Link href="/auth/sign-up" className="rf-btn rf-btn-primary h-10 px-4 text-[13.5px] no-underline hover:no-underline">
              Start focusing
            </Link>
          </section>
        ) : null}
      </main>

      <footer className="border-t-2 border-rf-line-soft">
        <div className="mx-auto flex max-w-[980px] items-center justify-between gap-3 px-4 py-6 sm:px-6">
          <Link href="/" aria-label="Refocus home" className="no-underline">
            <RefocusLogo size={28} title="" />
          </Link>
          <span className="text-[12.5px] text-rf-ink-mute">made for deep work</span>
        </div>
      </footer>
    </div>
  );
}
