import type { CSSProperties, ReactNode } from "react";
import styles from "./Homepage.module.css";
import { Mascot } from "./Mascot";
import { TIMER_TOTAL, fmt, useLiveTimer } from "./liveTimer";

const FRIENDS = [
  { name: "Priya K.", status: "in session · 12m left", bg: "#FBE6F0", ink: "#B8457F" },
  { name: "Tomás", status: "free now", bg: "#E8F1FC", ink: "#2A5FA8", canInvite: true },
  { name: "Lin", status: "offline", bg: "#FFEDE3", ink: "#C2531F" },
];

const CHAT = [
  { who: "maya", text: "anyone up for a 50?" },
  { who: "you", text: "in. 5 min?" },
  { who: "maya", text: "done." },
];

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

export function Modes() {
  return (
    <section className={styles.block} id="how">
      <div className={styles.wrap}>
        <div className={styles.center}>
          <h2 className={styles.sectionTitle}>
            focus together. without meetings or noise.
          </h2>
          <p className={styles.sectionSub}>
            work quietly with someone, no forced conversations.
          </p>
        </div>

        <div className={styles.modes}>
          <Mode
            title="synced timers"
            body="two clocks, one rhythm. start together, break together, finish together."
            mood={1}
            panelClass={styles.timersPanel}
          >
            <SyncedTimers />
          </Mode>

          <Mode
            title="focus with friends"
            body="save the people you work well with and invite them directly to your next session."
            mood={5}
            visualRight
            panelClass={styles.friendsPanel}
          >
            {FRIENDS.map((f) => (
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
                {f.canInvite && <span className={styles.friendInvite}>invite</span>}
              </div>
            ))}
          </Mode>

          <Mode
            title="find someone to focus with"
            body="drop into the lounge, see who's around, and find a partner for your next session."
            mood={3}
            panelClass={styles.chatPanel}
          >
            {CHAT.map((m) => (
              <div
                key={m.text}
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
