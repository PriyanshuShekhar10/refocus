"use client";

import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";

export type PickedUser = {
  id: string;
  email: string | null;
  username: string | null;
  name: string | null;
};

function labelOf(u: PickedUser): string {
  return u.name || (u.username ? `@${u.username}` : null) || u.email || u.id;
}

/**
 * Admin user search box: type a name, email, or @username and pick from the
 * matches. Calls onChange with the picked user, or null when cleared.
 */
export default function AdminUserPicker({
  value,
  onChange,
  placeholder,
  excludeId,
}: {
  value: PickedUser | null;
  onChange: (user: PickedUser | null) => void;
  placeholder: string;
  excludeId?: string | null;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PickedUser[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    const q = query.trim().replace(/^@/, "");
    if (value || q.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q, limit: "8" });
        const res = await fetch(`/api/admin/users?${params}`, { signal: ctrl.signal });
        const data = await res.json();
        if (!res.ok) throw new Error();
        const users = ((data.users ?? []) as PickedUser[])
          .map((u) => ({ id: u.id, email: u.email, username: u.username, name: u.name }))
          .filter((u) => u.id !== excludeId);
        setResults(users);
        setActive(0);
      } catch {
        if (!ctrl.signal.aborted) setResults([]);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, value, excludeId]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  const pick = (u: PickedUser) => {
    onChange(u);
    setQuery("");
    setOpen(false);
  };

  if (value) {
    return (
      <div className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg border border-rf-line bg-rf-card px-3 py-2 text-[13.5px]">
        <span className="min-w-0 truncate">
          <span className="font-medium text-rf-ink">{labelOf(value)}</span>
          {value.email && labelOf(value) !== value.email ? (
            <span className="ml-2 text-rf-ink-mute">{value.email}</span>
          ) : null}
        </span>
        <button
          type="button"
          onClick={() => onChange(null)}
          aria-label="Clear"
          className="shrink-0 rounded p-0.5 text-rf-ink-mute hover:bg-rf-bg hover:text-rf-ink"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  const q = query.trim().replace(/^@/, "");
  return (
    <div ref={boxRef} className="relative min-w-0 flex-1">
      <input
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (!open || results.length === 0) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((i) => (i + 1) % results.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((i) => (i - 1 + results.length) % results.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(results[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        className="w-full rounded-lg border border-rf-line bg-rf-card px-3 py-2 text-[13.5px]"
      />
      {open && q.length >= 2 ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-rf-line bg-rf-card py-1 shadow-lg"
        >
          {loading && results.length === 0 ? (
            <li className="px-3 py-2 text-xs text-rf-ink-mute">Searching…</li>
          ) : results.length === 0 ? (
            <li className="px-3 py-2 text-xs text-rf-ink-mute">No users found</li>
          ) : (
            results.map((u, i) => (
              <li key={u.id} role="option" aria-selected={i === active}>
                <button
                  type="button"
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(u)}
                  className={`flex w-full flex-col items-start px-3 py-1.5 text-left ${
                    i === active ? "bg-rf-bg" : ""
                  }`}
                >
                  <span className="text-[13px] font-medium text-rf-ink">
                    {u.name || (u.username ? `@${u.username}` : u.email)}
                  </span>
                  <span className="text-[11.5px] text-rf-ink-mute">
                    {[u.username ? `@${u.username}` : null, u.email].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}
