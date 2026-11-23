import { useEffect, useId, useRef, useState } from "react";
import styles from "./Homepage.module.css";

type Shape =
  | ["dome", cx: number, cy: number, r: number, rotate: number]
  | ["circ", cx: number, cy: number, r: number]
  | ["rect", x: number, y: number, w: number, h: number, rotate: number];

type Mood = {
  whites: Shape[];
  pupils: [cx: number, cy: number, r: number][];
  /** Closed (winking) lid. */
  lids?: [cx: number, cy: number, r: number][];
};

const MOODS: Mood[] = [
  {
    whites: [["dome", 34, 56, 16, 0], ["dome", 66, 56, 16, 0]],
    pupils: [[35, 55, 9], [65, 55, 9]],
  },
  {
    whites: [["circ", 35, 50, 14], ["circ", 65, 50, 14]],
    pupils: [[37, 46, 8], [67, 46, 8]],
  },
  {
    whites: [["dome", 34, 56, 16, 0]],
    pupils: [[35, 55, 9]],
    lids: [[66, 54, 11]],
  },
  {
    whites: [["circ", 34, 50, 15], ["dome", 66, 56, 15, 0]],
    pupils: [[36, 48, 9], [66, 54, 8]],
  },
  {
    whites: [["rect", 14, 42, 36, 16, 0], ["dome", 66, 58, 16, 0]],
    pupils: [[32, 50, 8], [66, 57, 8.5]],
  },
  {
    whites: [["dome", 34, 56, 16, -8], ["dome", 66, 56, 16, 8]],
    pupils: [[34, 55, 8.5], [66, 55, 8.5]],
  },
];

function EyeShape({ shape }: { shape: Shape }) {
  switch (shape[0]) {
    case "circ":
      return <circle cx={shape[1]} cy={shape[2]} r={shape[3]} fill="#fff" />;
    case "rect": {
      const [, x, y, w, h, rot] = shape;
      return (
        <path
          d={`M${x} ${y}h${w}v${h}h${-w}Z`}
          transform={`rotate(${rot} ${x + w / 2} ${y + h / 2})`}
          fill="#fff"
        />
      );
    }
    case "dome": {
      const [, cx, cy, r, rot] = shape;
      return (
        <path
          d={`M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}Z`}
          transform={`rotate(${rot} ${cx} ${cy})`}
          fill="#fff"
        />
      );
    }
  }
}

type MascotProps = {
  /** Sets --size. */
  className?: string;
  mood?: number;
  /** Change mood at random every ~10s. */
  cycle?: boolean;
  /** Increment to step to the next mood. */
  bump?: number;
  ring?: boolean;
  float?: boolean;
};

/** The refocus eyes: blink, follow the cursor, and change mood. Decorative. */
export function Mascot({
  className = "",
  mood: initialMood = 0,
  cycle = true,
  bump = 0,
  ring = false,
  float = false,
}: MascotProps) {
  const ref = useRef<SVGSVGElement>(null);
  const clipId = `rfm${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [mood, setMood] = useState(initialMood);
  const [blink, setBlink] = useState(false);
  const [look, setLook] = useState([0, 0]);

  useEffect(() => {
    if (bump) setMood((m) => (m + 1) % MOODS.length);
  }, [bump]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let blinkTimer: ReturnType<typeof setTimeout>;
    const scheduleBlink = () => {
      blinkTimer = setTimeout(() => {
        setBlink(true);
        blinkTimer = setTimeout(() => {
          setBlink(false);
          scheduleBlink();
        }, 140);
      }, 2600 + Math.random() * 3600);
    };
    scheduleBlink();

    const moodTimer = cycle
      ? setInterval(
          () =>
            setMood(
              (m) =>
                (m + 1 + Math.floor(Math.random() * (MOODS.length - 1))) %
                MOODS.length,
            ),
          9000 + Math.random() * 3000,
        )
      : undefined;

    let raf = 0;
    const onMove = (e: MouseEvent) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (!ref.current) return;
        const r = ref.current.getBoundingClientRect();
        // Skip work for mascots that are scrolled out of view.
        if (r.bottom < 0 || r.top > window.innerHeight) return;
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const d = Math.hypot(dx, dy) || 1;
        const k = Math.min(d / 260, 1) * 3.2;
        setLook([(dx / d) * k, (dy / d) * k]);
      });
    };
    window.addEventListener("mousemove", onMove);

    return () => {
      clearTimeout(blinkTimer);
      clearInterval(moodTimer);
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(raf);
    };
  }, [cycle]);

  const { whites, pupils, lids = [] } = MOODS[mood];

  return (
    <svg
      ref={ref}
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={`${styles.mascot} ${float ? styles.mascotFloat : ""} ${className}`}
    >
      <rect
        width="100"
        height="100"
        rx="22.5"
        fill="#2A5FA8"
        stroke={ring ? "#fff" : "none"}
        strokeWidth={ring ? 5 : 0}
      />
      <rect width="100" height="94" rx="22.5" fill="#3B7DD8" />
      <defs>
        <clipPath id={clipId}>
          {whites.map((s, i) => (
            <EyeShape key={i} shape={s} />
          ))}
        </clipPath>
      </defs>
      <g
        className={styles.mascotEyes}
        style={{ transform: blink ? "scaleY(0.1)" : "scaleY(1)" }}
      >
        {whites.map((s, i) => (
          <EyeShape key={i} shape={s} />
        ))}
        <g clipPath={`url(#${clipId})`}>
          <g
            className={styles.mascotPupils}
            style={{ transform: `translate(${look[0]}px, ${look[1]}px)` }}
          >
            {pupils.map(([cx, cy, r], i) => (
              <circle key={`p${i}`} cx={cx} cy={cy} r={r} fill="#1d1d1f" />
            ))}
            {pupils.map(([cx, cy], i) => (
              <circle key={`g${i}`} cx={cx + 3} cy={cy - 4} r="2.4" fill="#fff" />
            ))}
          </g>
        </g>
        {lids.map(([cx, cy, r], i) => (
          <path
            key={i}
            d={`M${cx - r} ${cy}Q${cx} ${cy - r * 1.3} ${cx + r} ${cy}`}
            fill="none"
            stroke="#fff"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
        ))}
      </g>
    </svg>
  );
}
