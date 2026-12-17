import styles from "./Homepage.module.css";
import { Mascot } from "./Mascot";
import { APP_URL } from "../../lib/config";
import { footerDefaults, relFor, type FooterContent } from "./content";

export function Footer({ content }: { content?: FooterContent }) {
  const c = content ?? footerDefaults(APP_URL);
  return (
    <footer className={styles.footer}>
      <div className={styles.wrap}>
        <a href="#top" aria-label="Refocus home" className={styles.footBrand}>
          <Mascot className={styles.footMascot} ring />
          <span>refocus</span>
        </a>
        <div className={styles.footGrid}>
          {c.columns.map((col) => (
            <div key={col.head} className={styles.footCol}>
              <span className={styles.footColHead}>{col.head}</span>
              {col.links.map((l) => (
                <a
                  key={`${l.label}-${l.href}`}
                  href={l.href}
                  target={l.newTab ? "_blank" : undefined}
                  rel={relFor(l)}
                >
                  {l.label}
                </a>
              ))}
            </div>
          ))}
        </div>
        {c.meta && <div className={styles.footMeta}>{c.meta}</div>}
      </div>
    </footer>
  );
}
