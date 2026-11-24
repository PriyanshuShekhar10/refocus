"use client";

import { useEffect, useId, useRef, useState } from "react";

/**
 * Refocus eye mascot: blinks, glances toward the cursor and occasionally
 * swaps expression. Shapes mirror the rounded refocus-icon set.
 */
type Shape =
  | ["dome", number, number, number, number]
  | ["circ", number, number, number]
  | ["rect", number, number, number, number, number];

type Mood = {
  w: Shape[];
  p: [number, number, number][];
  l?: [number, number, number][];
};

const MOODS: Mood[] = [
  // beaming
  { w: [["dome", 34, 56, 16, 0], ["dome", 66, 56, 16, 0]], p: [[35, 55, 9], [65, 55, 9]] },
  // bright
  { w: [["circ", 35, 50, 14], ["circ", 65, 50, 14]], p: [[37, 46, 8], [67, 46, 8]] },
  // wink
  { w: [["dome", 34, 56, 16, 0]], p: [[35, 55, 9]], l: [[66, 54, 11]] },
  // curious
  { w: [["circ", 34, 50, 15], ["dome", 66, 56, 15, 0]], p: [[36, 48, 9], [66, 54, 8]] },
  // cheerful
  { w: [["rect", 14, 42, 36, 16, 0], ["dome", 66, 58, 16, 0]], p: [[32, 50, 8], [66, 57, 8.5]] },
  // delighted
  { w: [["dome", 34, 56, 16, -8], ["dome", 66, 56, 16, 8]], p: [[34, 55, 8.5], [66, 55, 8.5]] },
];

function ShapeEl({ s, fill }: { s: Shape; fill: string }) {
  if (s[0] === "circ") return <circle cx={s[1]} cy={s[2]} r={s[3]} fill={fill} />;
  if (s[0] === "rect") {
    const [, x, y, w, h, rot] = s;
    return (
      <path
        d={`M${x} ${y}h${w}v${h}h${-w}Z`}
        transform={`rotate(${rot} ${x + w / 2} ${y + h / 2})`}
        fill={fill}
      />
    );
  }
  const [, cx, cy, r, rot] = s;
  return (
    <path
      d={`M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}Z`}
      transform={`rotate(${rot} ${cx} ${cy})`}
      fill={fill}
    />
  );
}

export function MascotEyes({ size = 44 }: { size?: number }) {
  const ref = useRef<HTMLButtonElement>(null);
  const clipId = `rfm-${useId().replace(/:/g, "")}`;
  const [mood, setMood] = useState(0);
  const [blink, setBlink] = useState(false);
  const [look, setLook] = useState<[number, number]>([0, 0]);

  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let alive = true;
    let t1: ReturnType<typeof setTimeout> | undefined;
    let t2: ReturnType<typeof setTimeout> | undefined;
    const loop = () => {
      t1 = setTimeout(() => {
        if (!alive) return;
        setBlink(true);
        t2 = setTimeout(() => {
          setBlink(false);
          loop();
        }, 140);
      }, 2800 + Math.random() * 3200);
    };
    if (!reduced) loop();

    const moodT = reduced
      ? undefined
      : setInterval(
          () =>
            setMood((m) => {
              let n = m;
              while (n === m) n = Math.floor(Math.random() * MOODS.length);
              return n;
            }),
          9000,
        );

    let raf = 0;
    const onMove = (e: MouseEvent) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const d = Math.hypot(dx, dy) || 1;
        const k = Math.min(d / 240, 1) * 3.2;
        setLook([(dx / d) * k, (dy / d) * k]);
      });
    };
    if (!reduced) window.addEventListener("mousemove", onMove);

    return () => {
      alive = false;
      clearTimeout(t1);
      clearTimeout(t2);
      if (moodT) clearInterval(moodT);
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  const M = MOODS[mood];

  return (
    <button
      ref={ref}
      type="button"
      aria-label="Refocus"
      title="Refocus"
      onClick={() => setMood((m) => (m + 1) % MOODS.length)}
      className="grid h-12 w-12 place-items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
      style={{ width: Math.max(48, size), height: Math.max(48, size) }}
    >
      <svg
        viewBox="14 30 72 40"
        width={size}
        height={(size * 40) / 72}
        className="block overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            {M.w.map((s, i) => (
              <ShapeEl key={i} s={s} fill="#fff" />
            ))}
          </clipPath>
        </defs>
        <g
          style={{
            transformOrigin: "50px 52px",
            transform: blink ? "scaleY(0.1)" : "scaleY(1)",
            transition: "transform 90ms ease-in-out",
          }}
        >
          {M.w.map((s, i) => (
            <ShapeEl key={i} s={s} fill="#fff" />
          ))}
          <g clipPath={`url(#${clipId})`}>
            <g
              style={{
                transform: `translate(${look[0]}px, ${look[1]}px)`,
                transition: "transform 160ms ease-out",
              }}
            >
              {M.p.map((p, i) => (
                <circle key={`p${i}`} cx={p[0]} cy={p[1]} r={p[2]} fill="#0a0a0a" />
              ))}
              {M.p.map((p, i) => (
                <circle key={`g${i}`} cx={p[0] + 3} cy={p[1] - 4} r={2.4} fill="#fff" />
              ))}
            </g>
          </g>
          {(M.l ?? []).map((l, i) => (
            <path
              key={`l${i}`}
              d={`M${l[0] - l[2]} ${l[1]}Q${l[0]} ${l[1] - l[2] * 1.3} ${l[0] + l[2]} ${l[1]}`}
              fill="none"
              stroke="#fff"
              strokeWidth={5.5}
              strokeLinecap="round"
            />
          ))}
        </g>
      </svg>
    </button>
  );
}
