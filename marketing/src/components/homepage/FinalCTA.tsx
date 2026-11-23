import { useState } from "react";
import styles from "./Homepage.module.css";
import { Mascot } from "./Mascot";
import { url } from "../../lib/config";

export function FinalCTA() {
  const [bump, setBump] = useState(0);
  const onBump = () => setBump((b) => b + 1);

  return (
    <section className={styles.finalCta}>
      <div className={styles.finalCtaInner}>
        <div
          className={styles.mascotTap}
          title="hi, i'm refocus"
          onMouseEnter={onBump}
          onClick={onBump}
        >
          <Mascot className={styles.ctaMascot} ring float bump={bump} />
        </div>
        <h2 className={styles.finalCtaTitle}>
          sit down. start the timer. get the thing done.
        </h2>
        <a
          href={url("/auth/sign-up")}
          className={`${styles.btn} ${styles.btnWhite}`}
        >
          start focusing
        </a>
      </div>
    </section>
  );
}
