import styles from "./Homepage.module.css";
import { Reveal } from "./Reveal";

type Reason = { num: string; title: string; text: string };

const REASONS: Reason[] = [
  {
    num: "01",
    title: "someone is watching (kindly)",
    text: "it's a lot harder to open a new tab when another person can see you working. that's the whole trick behind body doubling, and it works on ADHD brains and tired brains alike.",
  },
  {
    num: "02",
    title: "you said it out loud",
    text: "\"i'll finish the draft\" said to a real person sticks in a way a to-do app never does.",
  },
  {
    num: "03",
    title: "there's a finish line",
    text: "the session ends when the timer does. knowing it's only 50 minutes makes starting feel small enough to do.",
  },
  {
    num: "04",
    title: "it becomes a habit",
    text: "book the same slot with the same people each week and focus stops being a mood. it's just tuesday at 9.",
  },
];

export function WhyItWorks() {
  return (
    <section className={styles.block} id="why">
      <div className={styles.wrap}>
        <Reveal className={styles.sectionHead}>
          <span className={styles.eyebrow}>why it works</span>
          <h2 className={styles.sectionTitle}>
            willpower is unreliable. company isn&apos;t.
          </h2>
        </Reveal>

        <div className={styles.whyInner}>
          <div className={styles.winCard}>
            <div className={styles.winTitlebar}>
              <span className={styles.winDot} />
              <span className={styles.winDot} />
              <span className={styles.winLabel}>why.txt</span>
            </div>
            <div className={styles.whyBody}>
              {REASONS.map((r, i) => (
                <Reveal key={r.num} delayMs={i * 60} className={styles.whyRow}>
                  <span className={styles.whyNum}>{r.num}</span>
                  <div>
                    <h3 className={styles.whyTitle}>{r.title}</h3>
                    <p className={styles.whyText}>{r.text}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
