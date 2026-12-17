import { useEffect, useState } from "react";
import styles from "./Homepage.module.css";
import { ArrowIcon } from "./ArrowIcon";
import { Mascot } from "./Mascot";
import { fmt, useLiveTimer } from "./liveTimer";
import { APP_URL } from "../../lib/config";
import { homeDefaults, relFor, type HeroContent, type HomeButton } from "./content";

export type HeroImage = {
  avifSrcset: string;
  webpSrcset: string;
  fallbackSrc: string;
  fallbackSrcset?: string;
  sizes: string;
  width: number;
  height: number;
};

type Task = { who: string; label: string; position: string };

const TASK_POSITIONS = [styles.taskLin, styles.taskMaya];
const SHOT_POSITIONS = [styles.heroShotLin, styles.heroShotMaya];

export function buttonClass(b: Pick<HomeButton, "variant">): string {
  return b.variant === "white" ? `${styles.btn} ${styles.btnWhite}` : styles.btn;
}

function TaskCard({ who, label, position }: Task) {
  const [done, setDone] = useState(false);
  return (
    <>
      <div className={`${styles.taskCard} ${position}`}>
        <div className={styles.taskCardHead}>
          <span className={styles.taskCardWho}>{who} is working on…</span>
          <span className={styles.taskCardCount}>{done ? 1 : 0} of 1</span>
        </div>
        <button
          type="button"
          aria-pressed={done}
          onClick={() => setDone((d) => !d)}
          className={`${styles.taskRow} ${done ? styles.taskRowDone : ""}`}
        >
          <span
            aria-hidden="true"
            className={`${styles.taskBox} ${done ? styles.taskBoxDone : ""}`}
          >
            {done ? "✓" : ""}
          </span>
          {label}
        </button>
      </div>
      <div className={`${styles.mobileTask} ${position}`}>
        <span className={styles.mobileTaskBox} />
        <span>{label}</span>
      </div>
    </>
  );
}

function Shot({ who, src, alt, className }: { who: string; src: string; alt: string; className: string }) {
  return (
    <div className={`${styles.heroShot} ${className}`}>
      <img
        src={src}
        alt={alt}
        className={styles.heroShotImg}
      />
      <span className={styles.heroShotTag}>{who}</span>
    </div>
  );
}

function DashboardPreview({
  image,
  alt,
  label,
}: {
  image?: HeroImage;
  alt: string;
  label: string;
}) {
  const [up, setUp] = useState(false);
  const [bump, setBump] = useState(0);

  useEffect(() => {
    const id = setTimeout(() => setUp(true), 1100);
    return () => clearTimeout(id);
  }, []);

  return (
    <section className={styles.dashboardBlock}>
      <div className={styles.dashboardWrap}>
        <div
          aria-hidden="true"
          className={`${styles.peek} ${up ? styles.peekUp : ""}`}
          onClick={() => setBump((b) => b + 1)}
        >
          <Mascot className={styles.peekMascot} bump={bump} />
        </div>
        <div className={styles.dashboardCard}>
          <div className={styles.dashboardBar}>
            <span className={styles.dashboardDot} />
            <span className={styles.dashboardDot} />
            <span className={styles.dashboardLabel}>{label}</span>
          </div>
          {image ? (
            <picture>
              <source
                type="image/avif"
                srcSet={image.avifSrcset}
                sizes={image.sizes}
              />
              <source
                type="image/webp"
                srcSet={image.webpSrcset}
                sizes={image.sizes}
              />
              <img
                src={image.fallbackSrc}
                srcSet={image.fallbackSrcset}
                sizes={image.sizes}
                alt={alt}
                className={styles.dashboardImg}
                width={image.width}
                height={image.height}
                loading="eager"
                decoding="async"
                fetchPriority="high"
              />
            </picture>
          ) : (
            <img
              src="/dashboard-real.png"
              alt={alt}
              className={styles.dashboardImg}
              loading="eager"
              decoding="async"
            />
          )}
        </div>
      </div>
    </section>
  );
}

export function Hero({ image, content }: { image?: HeroImage; content?: HeroContent }) {
  const c = content ?? homeDefaults(APP_URL).hero;
  const live = useLiveTimer();
  const [logoBump, setLogoBump] = useState(0);
  const [shotBump, setShotBump] = useState(0);
  const bumpLogo = () => setLogoBump((b) => b + 1);

  return (
    <>
      <section className={styles.hero}>
        <div className={styles.heroGrid}>
          <div>
            <div className={styles.heroBrand}>
              <div
                className={styles.mascotTap}
                title={c.mascotTitle}
                onMouseEnter={bumpLogo}
                onClick={bumpLogo}
              >
                <Mascot className={styles.heroMascot} bump={logoBump} />
              </div>
              <span className={styles.heroWordmark}>{c.wordmark}</span>
            </div>
            <h1 className={styles.heroTitle}>{c.title}</h1>
            <p className={styles.heroSub}>{c.sub}</p>
            <div className={styles.heroCtaRow}>
              <a
                href={c.primary.href}
                className={buttonClass(c.primary)}
                target={c.primary.newTab ? "_blank" : undefined}
                rel={relFor(c.primary)}
                aria-label={c.primary.ariaLabel}
              >
                {c.primary.label}
                {c.primary.arrow && <ArrowIcon />}
              </a>
              {c.sticker && <span className={styles.freeSticker}>{c.sticker}</span>}
            </div>
            {c.signIn && (
              <p className={styles.heroFoot}>
                <a
                  href={c.signIn.href}
                  className={styles.signIn}
                  target={c.signIn.newTab ? "_blank" : undefined}
                  rel={relFor(c.signIn)}
                >
                  {c.signIn.label}
                </a>
              </p>
            )}
          </div>

          <div className={styles.heroVisual}>
            <div
              aria-hidden="true"
              className={styles.shotPeek}
              onClick={() => setShotBump((b) => b + 1)}
            >
              <Mascot
                className={styles.shotMascot}
                mood={1}
                cycle={false}
                bump={shotBump}
              />
            </div>
            {c.people.slice(0, 2).map((p, i) => (
              <Shot
                key={`shot-${i}`}
                who={p.name}
                src={p.image}
                alt={p.alt ?? `${p.name} studying on a video call`}
                className={SHOT_POSITIONS[i]}
              />
            ))}
            <span className={styles.heroLivePill}>{fmt(live)}</span>
            {c.people.slice(0, 2).map((p, i) => (
              <TaskCard key={`task-${i}`} who={p.taskName} label={p.task} position={TASK_POSITIONS[i]} />
            ))}
          </div>
        </div>
      </section>
      <DashboardPreview image={image} alt={c.dashboard.alt} label={c.dashboard.label} />
    </>
  );
}
