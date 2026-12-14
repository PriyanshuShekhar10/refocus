import styles from "./Homepage.module.css";
import { url } from "../../lib/config";
import { PRIMARY_ORIGIN } from "../../lib/site";
import { Logo } from "./Logo";

/** Legal pages live once, on refocus.co.in. */
const legal = (path: string) => `${PRIMARY_ORIGIN}${path}`;

export function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.wrap}>
        <div className={styles.footGrid}>
          <div className={styles.footCol}>
            <a href="/" aria-label="Refocus home" className={styles.footLogo}>
              <Logo size={36} title="" />
              <span>refocus</span>
            </a>
          </div>
          <div className={styles.footCol}>
            <span className={styles.footColHead}>product</span>
            <a href="/#how">how it works</a>
            <a href="/pricing">pricing</a>
            <a href={url("/auth/login")}>log in</a>
            <a href={url("/auth/sign-up")}>sign up</a>
          </div>
          <div className={styles.footCol}>
            <span className={styles.footColHead}>company</span>
            <a href="/about">about</a>
            <a href="/contact">contact</a>
          </div>
          <div className={styles.footCol}>
            <span className={styles.footColHead}>legal</span>
            <a href={legal("/privacy")}>privacy</a>
            <a href={legal("/terms")}>terms</a>
            <a href={legal("/community-guidelines")}>community guidelines</a>
            <a href={legal("/delete-account")}>delete account</a>
          </div>
        </div>
        <div className={styles.footMeta}>© {new Date().getFullYear()} refocus · made for people who&apos;d rather not focus alone</div>
      </div>
    </footer>
  );
}
