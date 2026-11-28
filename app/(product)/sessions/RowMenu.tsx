"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";

export type RowMenuItem =
  | { kind: "divider" }
  | {
      kind?: "item";
      label: string;
      href?: string;
      onSelect?: () => void;
      tone?: "default" | "warn" | "danger";
      disabled?: boolean;
    };

const TONE: Record<"default" | "warn" | "danger", string> = {
  default: "font-semibold text-rf-ink hover:bg-rf-chunk-hover",
  warn: "font-bold text-rf-warn hover:bg-rf-warn-soft",
  danger: "font-bold text-rf-danger hover:bg-rf-danger-soft",
};

/** "More" button with a small chunky popover; closes on outside click or Escape. */
export function RowMenu({ items, label = "More" }: { items: RowMenuItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-[10px] text-rf-ink-mute transition-colors hover:bg-rf-line-soft hover:text-rf-ink"
      >
        <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={2.2} />
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-10 z-20 flex min-w-[180px] flex-col rounded-[14px] border-2 border-b-4 border-rf-chunk bg-rf-card p-1.5 shadow-[0_10px_24px_rgba(0,0,0,.08)]"
        >
          {items.map((item, i) => {
            if (item.kind === "divider") {
              return <div key={`d${i}`} className="mx-1.5 my-1 h-px bg-rf-divider" />;
            }
            const cls = `rounded-lg px-2.5 py-2 text-left text-[13px] no-underline transition-colors disabled:opacity-50 ${TONE[item.tone ?? "default"]}`;
            const content: ReactNode = item.label;
            if (item.href) {
              return (
                <Link key={item.label} href={item.href} role="menuitem" className={cls} onClick={() => setOpen(false)}>
                  {content}
                </Link>
              );
            }
            return (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                className={cls}
                onClick={() => {
                  setOpen(false);
                  item.onSelect?.();
                }}
              >
                {content}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
