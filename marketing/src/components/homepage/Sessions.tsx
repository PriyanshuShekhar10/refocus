import { useRef, useState, type KeyboardEvent } from "react";
import styles from "./Homepage.module.css";
import { Mascot } from "./Mascot";
import { APP_URL } from "../../lib/config";
import { homeDefaults, type SessionsContent } from "./content";

export function Sessions({ content }: { content?: SessionsContent }) {
  const c = content ?? homeDefaults(APP_URL).sessions;
  const LENGTHS = c.lengths;
  const [selected, setSelected] = useState<number>(c.defaultMinutes);
  const fill = (s: string) => s.replaceAll("{minutes}", String(selected));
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
        <h2 className={styles.sectionTitle}>{c.title}</h2>
        <div
          className={styles.lengths}
          role="radiogroup"
          aria-label={c.radioLabel}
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
                    <span className={styles.lcBadge}>{c.badge}</span>
                  ) : (
                    <span />
                  )}
                  {isSelected && (
                    <Mascot className={styles.lcMascot} mood={1} cycle={false} />
                  )}
                </span>
                <span className={styles.lcTime}>
                  {l.minutes}
                  <span className={styles.lcUnit}>{c.unit}</span>
                </span>
                <span className={styles.lcName}>{l.name}</span>
              </button>
            );
          })}
        </div>
        <div className={styles.sessionAction}>
          <a href={fill(c.ctaHref)} className={styles.btn}>
            {fill(c.ctaLabel)}
          </a>
        </div>
      </div>
    </section>
  );
}
