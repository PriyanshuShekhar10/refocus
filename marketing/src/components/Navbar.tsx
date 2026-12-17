import { useState, useEffect } from "react";
import styles from "./Navbar.module.css";
import { url } from "../lib/config";

function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

export type NavLink = { label: string; href: string; newTab?: boolean; rel?: string[] };

/** Default top navigation; the site content API's settings override it. */
export const DEFAULT_NAV_LINKS: NavLink[] = [
  { label: "features", href: "/features" },
  { label: "free", href: "/free" },
  { label: "pricing", href: "/pricing" },
  { label: "blog", href: "/blog" },
  { label: "about", href: "/about" },
];

function isActive(link: string, path: string) {
  return path === link || path.startsWith(`${link}/`);
}

function LogoMark() {
  return (
    <svg width="40" height="40" viewBox="0 0 100 100" aria-hidden="true" className={styles.logoMark}>
      <rect width="100" height="100" rx="22.5" fill="#2A5FA8" />
      <rect width="100" height="94" rx="22.5" fill="#3B7DD8" />
      <path d="M18 56A16 16 0 0 1 50 56Z" fill="#fff" />
      <path d="M50 56A16 16 0 0 1 82 56Z" fill="#fff" />
      <circle cx="35" cy="49" r="7" fill="#1d1d1f" />
      <circle cx="65" cy="49" r="7" fill="#1d1d1f" />
      <circle cx="38" cy="46" r="2.2" fill="#fff" />
      <circle cx="68" cy="46" r="2.2" fill="#fff" />
    </svg>
  );
}

export default function Navbar({ links: linkProp }: { links?: NavLink[] } = {}) {
  const navItems = (linkProp ?? DEFAULT_NAV_LINKS).map((l) => ({
    name: l.label,
    link: l.href,
    target: l.newTab ? "_blank" : undefined,
    rel: [...new Set([...(l.rel ?? []), ...(l.newTab ? ["noopener"] : [])])].join(" ") || undefined,
  }));
  const [menuOpen, setMenuOpen] = useState(false);
  const [path, setPath] = useState("");

  useEffect(() => {
    setPath(window.location.pathname.replace(/\/$/, "") || "/");
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  const close = () => setMenuOpen(false);

  const links = (className: string) =>
    navItems.map((item) => {
      const on = isActive(item.link, path);
      return (
        <a
          key={item.name}
          href={item.link}
          target={item.target}
          rel={item.rel}
          className={cn(className, on && styles.active)}
          aria-current={on ? "page" : undefined}
          onClick={close}
        >
          {item.name}
        </a>
      );
    });

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <a href="/" className={styles.logo} onClick={close} aria-label="Refocus home">
          <LogoMark />
          <span>refocus</span>
        </a>

        <nav className={styles.links} aria-label="Primary">
          {links(styles.link)}
        </nav>

        <div className={styles.auth}>
          <a href={url("/auth/login")} className={styles.signIn}>
            sign in
          </a>
          <a href={url("/auth/sign-up")} className={styles.signUp}>
            sign up
          </a>
        </div>

        <button
          type="button"
          className={styles.menuBtn}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <span className={cn(styles.menuIcon, menuOpen && styles.menuIconOpen)} />
        </button>
      </div>

      <div className={cn(styles.mobile, menuOpen && styles.mobileOpen)}>
        <nav className={styles.mobileLinks} aria-label="Mobile">
          {links(styles.mobileLink)}
        </nav>
        <div className={styles.mobileAuth}>
          <a href={url("/auth/login")} className={styles.mobileSignIn} onClick={close}>
            sign in
          </a>
          <a href={url("/auth/sign-up")} className={styles.signUp} onClick={close}>
            sign up
          </a>
        </div>
      </div>
    </header>
  );
}
