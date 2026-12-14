import { useState, type KeyboardEvent } from "react";
import styles from "./Homepage.module.css";
import { Reveal } from "./Reveal";
import { ArrowIcon } from "./ArrowIcon";
import { url } from "../../lib/config";

type Length = {
  minutes: 25 | 50 | 75;
  name: string;
  desc: string;
  recommended?: boolean;
};

const LENGTHS: Length[] = [
  {
    minutes: 25,
    name: "warm-up",
    desc: "inbox zero, admin, the task you keep dodging.",
  },
  {
    minutes: 50,
    name: "the classic",
    desc: "long enough to get into it, short enough to say yes to.",
    recommended: true,
  },
  {
    minutes: 75,
    name: "the long haul",
    desc: "a chapter, a feature, a deck that needs your whole brain.",
  },
];

export function Sessions() {
  const [selected, setSelected] = useState<25 | 50 | 75>(50);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = LENGTHS.findIndex((l) => l.minutes === selected);
    if (idx < 0) return;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      setSelected(LENGTHS[(idx + 1) % LENGTHS.length].minutes);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      setSelected(LENGTHS[(idx - 1 + LENGTHS.length) % LENGTHS.length].minutes);
    }
  };

  return (
    <section className={styles.block} id="sessions">
      <div className={styles.wrap}>
        <Reveal className={styles.sectionHead}>
          <span className={styles.eyebrow}>pick a block</span>
          <h2 className={styles.sectionTitle}>25, 50 or 75 minutes. you choose.</h2>
          <p className={styles.sectionSub}>
            every session has a start time and an end time. that boundary is what gets you going.
          </p>
        </Reveal>

        <div className={styles.sessionsInner}>
          <div className={styles.winCard}>
            <div className={styles.winTitlebar}>
              <span className={styles.winDot} />
              <span className={styles.winDot} />
              <span className={styles.winLabel}>choose-session</span>
            </div>
            <div className={styles.winBody}>
              <div
                className={styles.lengths}
                role="radiogroup"
                aria-label="Session length"
                onKeyDown={onKeyDown}
              >
                {LENGTHS.map((l, i) => {
                  const isSelected = selected === l.minutes;
                  return (
                    <Reveal key={l.minutes} delayMs={i * 70}>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        tabIndex={isSelected ? 0 : -1}
                        className={`${styles.lengthCard} ${
                          isSelected ? styles.lengthCardSelected : ""
                        }`}
                        onClick={() => setSelected(l.minutes)}
                      >
                        <span className={styles.lcBadge}>
                          {l.recommended ? "recommended" : ""}
                        </span>
                        <span className={styles.lcTime}>
                          {l.minutes}
                          <span className={styles.lcUnit}>min</span>
                        </span>
                        <span className={styles.lcName}>{l.name}</span>
                        <span className={styles.lcDesc}>{l.desc}</span>
                      </button>
                    </Reveal>
                  );
                })}
              </div>

              <Reveal className={styles.sessionAction} delayMs={180}>
                <div className={styles.sessionActionCopy}>
                  <p className={styles.sessionActionStatus}>
                    {selected} min selected
                  </p>
                  <p className={styles.sessionActionHint}>
                    you and your partner share one clock, start to finish.
                  </p>
                </div>
                <a
                  href={url(`/auth/sign-up?duration=${selected}`)}
                  className={`${styles.btn} ${styles.btnBrand} ${styles.btnLg}`}
                >
                  book a {selected} min block
                  <ArrowIcon />
                </a>
              </Reveal>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
