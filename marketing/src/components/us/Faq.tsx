import { useId, useState } from "react";
import styles from "./Homepage.module.css";
import { Reveal } from "./Reveal";
import { US_FAQ as FAQ_ITEMS } from "./usFaq";

export function Faq() {
  const [openIndexes, setOpenIndexes] = useState<number[]>([]);
  const baseId = useId();

  const toggle = (index: number) => {
    setOpenIndexes((prev) => (prev.includes(index) ? [] : [index]));
  };

  return (
    <section className={styles.block} id="faq">
      <div className={styles.wrap}>
        <Reveal className={styles.sectionHead}>
          <span className={styles.eyebrow}>questions</span>
          <h2 className={styles.sectionTitle}>
            things people ask before booking.
          </h2>
        </Reveal>

        <ul className={styles.faqList} role="list">
          {FAQ_ITEMS.map((item, index) => {
            const isOpen = openIndexes.includes(index);
            const buttonId = `${baseId}-button-${index}`;
            const panelId = `${baseId}-panel-${index}`;

            return (
              <Reveal
                key={item.question}
                delayMs={index * 40}
                as="li"
                className={styles.faqItem}
              >
                <button
                  id={buttonId}
                  type="button"
                  className={styles.faqButton}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => toggle(index)}
                >
                  <span>{item.question.toLowerCase()}</span>
                  <span aria-hidden className={styles.faqIcon}>
                    {isOpen ? "−" : "+"}
                  </span>
                </button>
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  className={`${styles.faqPanel} ${isOpen ? styles.faqPanelOpen : ""}`}
                >
                  <p className={styles.faqAnswer}>{item.answer}</p>
                </div>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
