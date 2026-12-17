// Every word, link and image of the homepage sections. The site content API
// stores these per section (blocks homeHero, homeSessions, …); the values
// below are the defaults the components fall back to, and the content the
// homepage was migrated from.

import { FAQ_ITEMS, type FaqItem } from "../../lib/faq";

export type HomeButton = {
  label: string;
  href: string;
  variant?: "primary" | "white" | "secondary" | "link";
  newTab?: boolean;
  rel?: string[];
  ariaLabel?: string;
  arrow?: boolean;
};

export type HomeLink = { label: string; href: string; newTab?: boolean; rel?: string[] };

export type HeroContent = {
  wordmark: string;
  mascotTitle?: string;
  title: string;
  sub: string;
  primary: HomeButton;
  sticker?: string;
  signIn?: HomeLink;
  /** The two people in the hero collage. */
  people: { name: string; image: string; alt?: string; taskName: string; task: string }[];
  dashboard: { image?: string; alt: string; label: string };
};

export type SessionsContent = {
  title: string;
  lengths: { minutes: number; name: string; recommended?: boolean }[];
  defaultMinutes: number;
  badge: string;
  unit: string;
  /** `{minutes}` is replaced with the selected length. */
  ctaLabel: string;
  /** `{minutes}` is replaced with the selected length. */
  ctaHref: string;
  radioLabel: string;
};

export type ModesContent = {
  title: string;
  sub?: string;
  timers: { title: string; body: string };
  friends: {
    title: string;
    body: string;
    people: { name: string; status: string; bg: string; ink: string; canInvite?: boolean }[];
    inviteLabel: string;
  };
  chat: { title: string; body: string; messages: { who: string; text: string }[] };
};

export type WhyContent = {
  eyebrow?: string;
  title: string;
  reasons: { num: string; title: string; text: string; href?: string; bg: string; shadow: string }[];
};

export type FaqContent = { eyebrow?: string; title: string; items: FaqItem[] };

export type FinalCtaContent = { title: string; button: HomeButton; mascotTitle?: string };

export type FooterColumn = { head: string; links: HomeLink[] };
export type FooterContent = { columns: FooterColumn[]; meta?: string };

/** The site footer's link columns (shared by the homepage and every other page). */
export function footerDefaults(appUrl: string): FooterContent {
  const l = (label: string, href: string): HomeLink => ({ label, href });
  return {
    columns: [
      {
        head: "product",
        links: [
          l("features", "/features"),
          l("free", "/free"),
          l("pricing", "/pricing"),
          l("log in", `${appUrl}/auth/login`),
          l("sign up", `${appUrl}/auth/sign-up`),
        ],
      },
      {
        head: "resources",
        links: [
          l("blog", "/blog"),
          l("body doubling", "/body-doubling"),
          l("virtual coworking", "/virtual-coworking"),
          l("focus room", "/focus-room"),
          l("study partner", "/study-partner"),
          l("study with me", "/study-with-me"),
          l("developers", "/developers"),
        ],
      },
      {
        head: "compare",
        links: [
          l("vs focusmate", "/focusmate-alternative"),
          l("vs cofocus", "/cofocus-alternative"),
          l("vs studystream", "/studystream-alternative"),
        ],
      },
      {
        head: "company",
        links: [
          l("about", "/about"),
          l("contact", "/contact"),
          l("help and support", "/support"),
          l("privacy", "/privacy"),
          l("terms", "/terms"),
          l("community guidelines", "/community-guidelines"),
          l("delete account", "/delete-account"),
        ],
      },
    ],
    meta: "v0.4.2 · made for deep work",
  };
}

export function homeDefaults(appUrl: string) {
  const hero: HeroContent = {
    wordmark: "refocus",
    mascotTitle: "hi, i'm refocus",
    title: "work alongside someone.",
    sub: "refocus pairs you with a real person for a quiet, focused work session.",
    primary: { label: "start", href: `${appUrl}/auth/sign-up`, variant: "primary", arrow: true },
    sticker: "free for early members",
    signIn: { label: "sign in", href: `${appUrl}/auth/login` },
    people: [
      { name: "Lin", image: "/study-lin.gif", alt: "Lin studying on a video call", taskName: "lin", task: "read chapter 4" },
      { name: "Maya", image: "/study-maya.gif", alt: "Maya studying on a video call", taskName: "maya", task: "outline the essay" },
    ],
    dashboard: {
      alt: "Refocus dashboard showing the session calendar, attendance and next session",
      label: "refocus · dashboard",
    },
  };
  const sessions: SessionsContent = {
    title: "choose your focus time.",
    lengths: [
      { minutes: 25, name: "sprint" },
      { minutes: 50, name: "deep work", recommended: true },
      { minutes: 75, name: "marathon" },
    ],
    defaultMinutes: 50,
    badge: "recommended",
    unit: "min",
    ctaLabel: "start a {minutes} min session",
    ctaHref: `${appUrl}/auth/sign-up?duration={minutes}`,
    radioLabel: "Session length",
  };
  const modes: ModesContent = {
    title: "focus together. without meetings or noise.",
    sub: "work quietly with someone, no forced conversations.",
    timers: {
      title: "synced timers",
      body: "two clocks, one rhythm. start together, break together, finish together.",
    },
    friends: {
      title: "focus with friends",
      body: "save the people you work well with and invite them directly to your next session.",
      people: [
        { name: "Priya K.", status: "in session · 12m left", bg: "#FBE6F0", ink: "#B8457F" },
        { name: "Tomás", status: "free now", bg: "#E8F1FC", ink: "#2A5FA8", canInvite: true },
        { name: "Lin", status: "offline", bg: "#FFEDE3", ink: "#C2531F" },
      ],
      inviteLabel: "invite",
    },
    chat: {
      title: "find someone to focus with",
      body: "drop into the lounge, see who's around, and find a partner for your next session.",
      messages: [
        { who: "maya", text: "anyone up for a 50?" },
        { who: "you", text: "in. 5 min?" },
        { who: "maya", text: "done." },
      ],
    },
  };
  const why: WhyContent = {
    eyebrow: "why it works",
    title: "showing up is the hard part. refocus makes it easy.",
    reasons: [
      {
        num: "01",
        title: "body doubling",
        href: "/body-doubling",
        text: "the presence of another working human reliably keeps you on task. there's research and there's your own experience.",
        bg: "#3B7DD8",
        shadow: "#2A5FA8",
      },
      {
        num: "02",
        title: "stated intent",
        text: "saying out loud what you'll do in the next 50 minutes to one other person makes the commitment real.",
        bg: "#FF8A4C",
        shadow: "#C2531F",
      },
      {
        num: "03",
        title: "a hard stop",
        text: "the timer ends. so does the session. that's the magic: the work has a shape.",
        bg: "#E0609F",
        shadow: "#B8457F",
      },
    ],
  };
  const faq: FaqContent = {
    eyebrow: "faq",
    title: "answers before your first session.",
    items: FAQ_ITEMS.map((f) => ({ question: f.question, answer: f.answer })),
  };
  const finalCta: FinalCtaContent = {
    title: "sit down. start the timer. get the thing done.",
    button: { label: "start focusing", href: `${appUrl}/auth/sign-up`, variant: "white" },
    mascotTitle: "hi, i'm refocus",
  };
  return { hero, sessions, modes, why, faq, finalCta, footer: footerDefaults(appUrl) };
}

export type HomeContent = ReturnType<typeof homeDefaults>;

/** rel attribute for a link or button. */
export function relFor(item: { newTab?: boolean; rel?: string[] }): string | undefined {
  const rel = new Set(item.rel ?? []);
  if (item.newTab) rel.add("noopener");
  return rel.size ? [...rel].join(" ") : undefined;
}
