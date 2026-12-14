import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { RoleTag } from "@/components/founder-tag";

type Props = {
  /** Extra-small for chat; small for calendar lists */
  size?: "xs" | "sm";
  className?: string;
};

export function VerifiedTag({ size = "sm", className = "" }: Props) {
  const isXs = size === "xs";
  return (
    <span
      title="Verified email"
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-full font-semibold bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 ${
        isXs ? "px-1 py-0 text-[9px]" : "px-1.5 py-0.5 text-[10px]"
      } ${className}`}
    >
      <ShieldCheck
        size={isXs ? 9 : 11}
        strokeWidth={2.5}
        aria-hidden
        className="shrink-0"
      />
      <span>Verified</span>
    </span>
  );
}

type VerifiedNameProps = {
  name: ReactNode;
  verified?: boolean;
  isAdmin?: boolean;
  /** Used to show the Founder tag; username is a fallback when no id is at hand. */
  userId?: string | null;
  username?: string | null;
  className?: string;
  nameClassName?: string;
};

export function VerifiedName({
  name,
  verified,
  isAdmin,
  userId,
  username,
  className = "",
  nameClassName = "",
}: VerifiedNameProps) {
  return (
    <span
      className={`inline-flex max-w-full min-w-0 items-center gap-1 ${className}`}
    >
      <span className={`truncate ${nameClassName}`}>{name}</span>
      <RoleTag size="xs" userId={userId} username={username} isAdmin={isAdmin} />
      {verified ? <VerifiedTag size="xs" /> : null}
    </span>
  );
}
