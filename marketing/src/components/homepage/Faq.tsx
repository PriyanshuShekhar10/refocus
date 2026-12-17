import { useId, useState } from "react";
import styles from "./Homepage.module.css";
import { Mascot } from "./Mascot";
import { APP_URL } from "../../lib/config";
import { homeDefaults, type FaqContent } from "./content";

export function Faq({ content }: { content?: FaqContent }) {
  const c = content ?? homeDefaults(APP_URL).faq;
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const baseId = useId();

  return (
    <section className={styles.block} id="faq">
      <div className={styles.faqWrap}>
        <div className={styles.faqHead}>
          <Mascot className={styles.faqMascot} mood={3} cycle={false} />
          {c.eyebrow && <span className={styles.faqEyebrow}>{c.eyebrow}</span>}
          <h2 className={`${styles.sectionTitle} ${styles.titleAfterEyebrow}`}>{c.title}</h2>
        </div>

        <ul className={styles.faqList} role="list">
          {c.items.map((item, index) => {
            const isOpen = openIndex === index;
            const buttonId = `${baseId}-button-${index}`;
            const panelId = `${baseId}-panel-${index}`;

            return (
              <li
                key={item.question}
                className={`${styles.faqItem} ${isOpen ? styles.faqItemOpen : ""}`}
              >
                <button
                  id={buttonId}
                  type="button"
                  className={styles.faqButton}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenIndex(isOpen ? null : index)}
                >
                  <span>{item.question.toLowerCase()}</span>
                  <span aria-hidden="true" className={styles.faqIcon}>
                    {isOpen ? "−" : "+"}
                  </span>
                </button>
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  className={styles.faqPanel}
                >
                  <p className={styles.faqAnswer}>{item.answer}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
