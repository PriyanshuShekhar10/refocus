import styles from "./Homepage.module.css";
import { Reveal } from "./Reveal";

type Step = {
  title: string;
  body: string;
  window: string;
};

const STEPS: Step[] = [
  {
    title: "1. book a time",
    body: "grab an open slot on the calendar or post your own. someone who's also trying to focus takes the other seat.",
    window: "calendar.app",
  },
  {
    title: "2. say the plan out loud",
    body: "thirty seconds at the start: here's what i'm doing. it turns a vague intention into a promise to a person.",
    window: "check-in.app",
  },
  {
    title: "3. work in quiet company",
    body: "cameras on, mics muted. no small talk, no screen share. just two people getting through their lists.",
    window: "session.app",
  },
  {
    title: "4. wrap up and rebook",
    body: "quick check-out when the timer ends. liked working with them? add them as a friend and book the next one together.",
    window: "wrap-up.app",
  },
];

export function Modes() {
  return (
    <section className={styles.block} id="how">
      <div className={styles.wrap}>
        <Reveal className={styles.sectionHead}>
          <span className={styles.eyebrow}>how a session goes</span>
          <h2 className={styles.sectionTitle}>
            four steps. none of them are a meeting.
          </h2>
          <p className={styles.sectionSub}>
            it&apos;s closer to sitting across from a friend at the library
            than to another video call.
          </p>
        </Reveal>

        <div className={styles.modesGrid}>
          {STEPS.map((m, i) => (
            <Reveal key={m.title} delayMs={i * 60} className={styles.winCard}>
              <div className={styles.winTitlebar}>
                <span className={styles.winDot} />
                <span className={styles.winDot} />
                <span className={styles.winLabel}>{m.window}</span>
              </div>
              <div className={`${styles.winBody} ${styles.modeCardBody}`}>
                <h3>{m.title}</h3>
                <p>{m.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
