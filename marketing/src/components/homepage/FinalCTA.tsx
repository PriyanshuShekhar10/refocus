import { useState } from "react";
import styles from "./Homepage.module.css";
import { Mascot } from "./Mascot";
import { APP_URL } from "../../lib/config";
import { homeDefaults, relFor, type FinalCtaContent } from "./content";
import { buttonClass } from "./Hero";

export function FinalCTA({ content }: { content?: FinalCtaContent }) {
  const c = content ?? homeDefaults(APP_URL).finalCta;
  const [bump, setBump] = useState(0);
  const onBump = () => setBump((b) => b + 1);

  return (
    <section className={styles.finalCta}>
      <div className={styles.finalCtaInner}>
        <div
          className={styles.mascotTap}
          title={c.mascotTitle}
          onMouseEnter={onBump}
          onClick={onBump}
        >
          <Mascot className={styles.ctaMascot} ring float bump={bump} />
        </div>
        <h2 className={styles.finalCtaTitle}>{c.title}</h2>
        <a
          href={c.button.href}
          className={buttonClass(c.button)}
          target={c.button.newTab ? "_blank" : undefined}
          rel={relFor(c.button)}
          aria-label={c.button.ariaLabel}
        >
          {c.button.label}
        </a>
      </div>
    </section>
  );
}
