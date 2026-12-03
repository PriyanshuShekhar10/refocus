import type { APIRoute } from "astro";
import { SITE_URL } from "../lib/site";
import { APP_URL } from "../lib/config";

/** /llms.txt — short site map for AI assistants, on this build's own domain. */
export const GET: APIRoute = () =>
  new Response(
    `# Refocus

> Virtual co-working, focus rooms, and body doubling for deep work — timed focus sessions with an accountability partner.

Refocus pairs you with another person for 25, 50, or 75-minute focus sessions. Share your goal, work side by side with synced timers, and check in at the end. Built for students, remote workers, ADHD-friendly workflows, and anyone who struggles to show up alone.

## Product

- [Home](${SITE_URL}/)
- [Features](${SITE_URL}/features)
- [Pricing](${SITE_URL}/pricing) — free to start, no credit card
- [Free focus sessions](${SITE_URL}/free)
- [Sign up (free)](${APP_URL}/auth/sign-up)

## Topic guides

- [Body doubling](${SITE_URL}/body-doubling)
- [Virtual coworking](${SITE_URL}/virtual-coworking)
- [Study with me](${SITE_URL}/study-with-me)
- [Online focus room](${SITE_URL}/focus-room)
- [Study partner](${SITE_URL}/study-partner)

## Comparisons

- [Focusmate alternative](${SITE_URL}/focusmate-alternative)
- [FLOWN alternative](${SITE_URL}/flown-alternative)
- [Cofocus alternative](${SITE_URL}/cofocus-alternative)
- [StudyStream alternative](${SITE_URL}/studystream-alternative)

## Blog

- [Blog index](${SITE_URL}/blog)
- [Full content index for LLMs](${SITE_URL}/llms-full.txt) — every page and post with a summary
- [Productivity](${SITE_URL}/blog/category/productivity)
- [ADHD & mental health](${SITE_URL}/blog/category/adhd)
- [Study & focus (JEE/NEET/UPSC/CA)](${SITE_URL}/blog/category/exams)
- [Loneliness & studying alone](${SITE_URL}/blog/category/loneliness)
- [Remote work & freelancing](${SITE_URL}/blog/category/remote)
- [Med school & residency](${SITE_URL}/blog/category/med-school)
- [PhD & dissertation](${SITE_URL}/blog/category/phd)
- [Software engineers](${SITE_URL}/blog/category/engineers)
- [Working parents](${SITE_URL}/blog/category/parents)
- [Career switchers](${SITE_URL}/blog/category/career-switch)
- [Writers & long-form](${SITE_URL}/blog/category/writers)
- [Law school & articling](${SITE_URL}/blog/category/law)
- [Nursing & shift work](${SITE_URL}/blog/category/nurses)
- [Founders & indie makers](${SITE_URL}/blog/category/founders)
- [Teachers & educators](${SITE_URL}/blog/category/teachers)

## Company

- [About](${SITE_URL}/about)
- [Contact](${SITE_URL}/contact) — hello@refocus.co.in
- [Help and Support](${SITE_URL}/support)
- [Community Guidelines](${SITE_URL}/community-guidelines)
- [Delete your account](${SITE_URL}/delete-account)
- [Careers](${APP_URL}/career)

## Optional

- [Privacy](${SITE_URL}/privacy)
- [Terms](${SITE_URL}/terms)
- [RSS](${SITE_URL}/rss.xml)
`,
    { headers: { "Content-Type": "text/plain; charset=utf-8" } },
  );
