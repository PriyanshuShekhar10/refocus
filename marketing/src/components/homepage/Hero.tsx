import { useEffect, useState } from "react";
import styles from "./Homepage.module.css";
import { ArrowIcon } from "./ArrowIcon";
import { Mascot } from "./Mascot";
import { fmt, useLiveTimer } from "./liveTimer";
import { url } from "../../lib/config";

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

const LIN: Task = {
  who: "lin",
  label: "read chapter 4",
  position: styles.taskLin,
};
const MAYA: Task = {
  who: "maya",
  label: "outline the essay",
  position: styles.taskMaya,
};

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

function Shot({ who, src, className }: { who: string; src: string; className: string }) {
  return (
    <div className={`${styles.heroShot} ${className}`}>
      <img
        src={src}
        alt={`${who} studying on a video call`}
        className={styles.heroShotImg}
      />
      <span className={styles.heroShotTag}>{who}</span>
    </div>
  );
}

function DashboardPreview({ image }: { image?: HeroImage }) {
  const [up, setUp] = useState(false);
  const [bump, setBump] = useState(0);

  useEffect(() => {
    const id = setTimeout(() => setUp(true), 1100);
    return () => clearTimeout(id);
  }, []);

  const alt =
    "Refocus dashboard showing the session calendar, attendance and next session";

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
            <span className={styles.dashboardLabel}>refocus · dashboard</span>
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

export function Hero({ image }: { image?: HeroImage }) {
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
                title="hi, i'm refocus"
                onMouseEnter={bumpLogo}
                onClick={bumpLogo}
              >
                <Mascot className={styles.heroMascot} bump={logoBump} />
              </div>
              <span className={styles.heroWordmark}>refocus</span>
            </div>
            <h1 className={styles.heroTitle}>work alongside someone.</h1>
            <p className={styles.heroSub}>
              refocus pairs you with a real person for a quiet, focused work
              session.
            </p>
            <div className={styles.heroCtaRow}>
              <a href={url("/auth/sign-up")} className={styles.btn}>
                start
                <ArrowIcon />
              </a>
              <span className={styles.freeSticker}>free for early members</span>
            </div>
            <p className={styles.heroFoot}>
              <a href={url("/auth/login")} className={styles.signIn}>
                sign in
              </a>
            </p>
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
            <Shot who="Lin" src="/study-lin.gif" className={styles.heroShotLin} />
            <Shot who="Maya" src="/study-maya.gif" className={styles.heroShotMaya} />
            <span className={styles.heroLivePill}>{fmt(live)}</span>
            <TaskCard {...LIN} />
            <TaskCard {...MAYA} />
          </div>
        </div>
      </section>
      <DashboardPreview image={image} />
    </>
  );
}
