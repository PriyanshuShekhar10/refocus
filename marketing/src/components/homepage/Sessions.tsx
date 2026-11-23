import { useRef, useState, type KeyboardEvent } from "react";
import styles from "./Homepage.module.css";
import { Mascot } from "./Mascot";
import { url } from "../../lib/config";

type Length = { minutes: 25 | 50 | 75; name: string; recommended?: boolean };

const LENGTHS: Length[] = [
  { minutes: 25, name: "sprint" },
  { minutes: 50, name: "deep work", recommended: true },
  { minutes: 75, name: "marathon" },
];

export function Sessions() {
  const [selected, setSelected] = useState<25 | 50 | 75>(50);
  const cards = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const idx = LENGTHS.findIndex((l) => l.minutes === selected);
    const next = (idx + step + LENGTHS.length) % LENGTHS.length;
    setSelected(LENGTHS[next].minutes);
    cards.current[next]?.focus();
  };

  return (
    <section className={`${styles.block} ${styles.center}`} id="sessions">
      <div className={styles.sessionsWrap}>
        <h2 className={styles.sectionTitle}>choose your focus time.</h2>
        <div
          className={styles.lengths}
          role="radiogroup"
          aria-label="Session length"
          onKeyDown={onKeyDown}
        >
          {LENGTHS.map((l, i) => {
            const isSelected = selected === l.minutes;
            return (
              <button
                key={l.minutes}
                ref={(el) => {
                  cards.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={isSelected}
                tabIndex={isSelected ? 0 : -1}
                className={`${styles.lengthCard} ${
                  isSelected ? styles.lengthCardSelected : ""
                }`}
                onClick={() => setSelected(l.minutes)}
              >
                <span className={styles.lcHead}>
                  {l.recommended ? (
                    <span className={styles.lcBadge}>recommended</span>
                  ) : (
                    <span />
                  )}
                  {isSelected && (
                    <Mascot className={styles.lcMascot} mood={1} cycle={false} />
                  )}
                </span>
                <span className={styles.lcTime}>
                  {l.minutes}
                  <span className={styles.lcUnit}>min</span>
                </span>
                <span className={styles.lcName}>{l.name}</span>
              </button>
            );
          })}
        </div>
        <div className={styles.sessionAction}>
          <a
            href={url(`/auth/sign-up?duration=${selected}`)}
            className={styles.btn}
          >
            start a {selected} min session
          </a>
        </div>
      </div>
    </section>
  );
}
