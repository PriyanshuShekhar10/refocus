/** FAQ for joinrefocus.com. Written for this site; not shared with refocus.co.in. */
export type UsFaqItem = { question: string; answer: string };

export const US_FAQ: UsFaqItem[] = [
  {
    question: "Do I have to talk to a stranger?",
    answer:
      "Barely. You each say what you're working on at the start and how it went at the end. In between, mics stay muted and you just work. Cameras are on so you can see each other there.",
  },
  {
    question: "What if I've never tried body doubling?",
    answer:
      "Start with a 25-minute session on a task you've been putting off. Most people notice the difference in the first five minutes: it's surprisingly hard to procrastinate while someone is quietly working across from you.",
  },
  {
    question: "Is this good for ADHD?",
    answer:
      "Many of our members have ADHD and use Refocus for exactly the moment where starting feels impossible. It isn't treatment or coaching, just a structure that makes getting started easier.",
  },
  {
    question: "What do I need?",
    answer:
      "A laptop or phone with a camera and a browser. Sessions run inside Refocus, so there's nothing to install and no meeting link to paste around.",
  },
  {
    question: "Can I focus with people I already know?",
    answer:
      "Yes. Add friends, send them a session request, and keep a standing slot each week. Coworkers, classmates, and accountability buddies all use it this way.",
  },
  {
    question: "How much does it cost?",
    answer:
      "Nothing right now. Early members get every feature free, with no card and no cap on sessions. When paid plans come, the pricing page will say so first.",
  },
];

export function usFaqJsonLd() {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: US_FAQ.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  };
}
