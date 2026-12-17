import type { CSSProperties, ReactNode } from "react";
import styles from "./Homepage.module.css";
import { Mascot } from "./Mascot";
import { TIMER_TOTAL, fmt, useLiveTimer } from "./liveTimer";
import { APP_URL } from "../../lib/config";
import { homeDefaults, type ModesContent } from "./content";

function Mode({
  title,
  body,
  mood,
  visualRight = false,
  panelClass,
  children,
}: {
  title: string;
  body: string;
  mood: number;
  visualRight?: boolean;
  panelClass: string;
  children: ReactNode;
}) {
  const visual = (
    <div className={styles.modeVisual}>
      <div
        aria-hidden="true"
        className={`${styles.modePeek} ${visualRight ? styles.modePeekRight : ""}`}
      >
        <Mascot className={styles.modeMascot} mood={mood} cycle={false} />
      </div>
      <div className={`${styles.modePanel} ${panelClass}`}>{children}</div>
    </div>
  );
  const copy = (
    <div className={styles.modeCopy}>
      <h3 className={styles.modeTitle}>{title}</h3>
      <p className={styles.modeText}>{body}</p>
    </div>
  );
  // wrap-reverse keeps the copy above the visual once the row stacks.
  return visualRight ? (
    <div className={styles.mode}>
      {copy}
      {visual}
    </div>
  ) : (
    <div className={`${styles.mode} ${styles.modeReverse}`}>
      {visual}
      {copy}
    </div>
  );
}

function SyncedTimers() {
  const live = useLiveTimer();
  const ring = { "--deg": `${Math.round((live / TIMER_TOTAL) * 360)}deg` } as CSSProperties;
  const dial = (
    <div className={styles.dial} style={ring}>
      <div className={styles.dialFace}>{fmt(live)}</div>
    </div>
  );
  return (
    <>
      {dial}
      <div aria-hidden="true" className={styles.dialDots}>
        <span />
        <span />
        <span />
      </div>
      {dial}
    </>
  );
}

export function Modes({ content }: { content?: ModesContent }) {
  const c = content ?? homeDefaults(APP_URL).modes;
  return (
    <section className={styles.block} id="how">
      <div className={styles.wrap}>
        <div className={styles.center}>
          <h2 className={styles.sectionTitle}>{c.title}</h2>
          {c.sub && <p className={styles.sectionSub}>{c.sub}</p>}
        </div>

        <div className={styles.modes}>
          <Mode
            title={c.timers.title}
            body={c.timers.body}
            mood={1}
            panelClass={styles.timersPanel}
          >
            <SyncedTimers />
          </Mode>

          <Mode
            title={c.friends.title}
            body={c.friends.body}
            mood={5}
            visualRight
            panelClass={styles.friendsPanel}
          >
            {c.friends.people.map((f) => (
              <div key={f.name} className={styles.friend}>
                <span
                  aria-hidden="true"
                  className={styles.friendAvatar}
                  style={{ background: f.bg, color: f.ink }}
                >
                  {f.name[0]}
                </span>
                <span className={styles.friendInfo}>
                  <span className={styles.friendName}>{f.name}</span>
                  <span className={styles.friendStatus}>{f.status}</span>
                </span>
                {f.canInvite && <span className={styles.friendInvite}>{c.friends.inviteLabel}</span>}
              </div>
            ))}
          </Mode>

          <Mode
            title={c.chat.title}
            body={c.chat.body}
            mood={3}
            panelClass={styles.chatPanel}
          >
            {c.chat.messages.map((m, i) => (
              <div
                key={`${i}-${m.text}`}
                className={`${styles.bubble} ${m.who === "you" ? styles.bubbleYou : ""}`}
              >
                <span className={styles.bubbleWho}>{m.who}</span>
                {m.text}
              </div>
            ))}
          </Mode>
        </div>
      </div>
    </section>
  );
}
