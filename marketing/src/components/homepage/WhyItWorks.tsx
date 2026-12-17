import type { CSSProperties } from "react";
import styles from "./Homepage.module.css";
import { APP_URL } from "../../lib/config";
import { homeDefaults, type WhyContent } from "./content";

export function WhyItWorks({ content }: { content?: WhyContent }) {
  const c = content ?? homeDefaults(APP_URL).why;
  return (
    <section className={`${styles.block} ${styles.center}`} id="community">
      <div className={styles.wrap}>
        {c.eyebrow && <span className={styles.whyEyebrow}>{c.eyebrow}</span>}
        <h2 className={`${styles.sectionTitle} ${styles.titleAfterEyebrow}`}>{c.title}</h2>
        <div className={styles.reasons}>
          {c.reasons.map((r) => (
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
