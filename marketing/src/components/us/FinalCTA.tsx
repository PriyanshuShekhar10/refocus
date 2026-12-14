import styles from "./Homepage.module.css";
import { Reveal } from "./Reveal";
import { ArrowIcon } from "./ArrowIcon";
import { url } from "../../lib/config";

export function FinalCTA() {
  return (
    <section className={styles.finalCta}>
      <div className={styles.wrap}>
        <Reveal as="h2">that thing you&apos;ve been avoiding? bring it.</Reveal>
        <Reveal as="p">someone will be there. free while we&apos;re early.</Reveal>
        <Reveal className={styles.finalCtaRow}>
          <a
            href={url("/auth/sign-up")}
            className={`${styles.btn} ${styles.btnBrand} ${styles.btnLg}`}
          >
            book a session
            <ArrowIcon />
          </a>
          <a
            href="/pricing"
            className={`${styles.btn} ${styles.btnGhost} ${styles.btnLg}`}
          >
            see pricing
          </a>
        </Reveal>
      </div>
    </section>
  );
}
