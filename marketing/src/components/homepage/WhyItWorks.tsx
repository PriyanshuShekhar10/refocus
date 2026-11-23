import type { CSSProperties } from "react";
import styles from "./Homepage.module.css";

type Reason = {
  num: string;
  title: string;
  text: string;
  href?: string;
  bg: string;
  shadow: string;
};

const REASONS: Reason[] = [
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
];

export function WhyItWorks() {
  return (
    <section className={`${styles.block} ${styles.center}`} id="community">
      <div className={styles.wrap}>
        <span className={styles.whyEyebrow}>why it works</span>
        <h2 className={`${styles.sectionTitle} ${styles.titleAfterEyebrow}`}>
          showing up is the hard part. refocus makes it easy.
        </h2>
        <div className={styles.reasons}>
          {REASONS.map((r) => (
            <div key={r.num} className={styles.reason}>
              <span
                className={styles.reasonNum}
                style={
                  { background: r.bg, "--shadow": r.shadow } as CSSProperties
                }
              >
                {r.num}
              </span>
              <h3 className={styles.reasonTitle}>
                {r.href ? <a href={r.href}>{r.title}</a> : r.title}
              </h3>
              <p className={styles.reasonText}>{r.text}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
