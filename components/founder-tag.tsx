import { AdminTag } from "@/components/admin-tag";
import { isFounder } from "@/constants/founder";

type Props = {
  size?: "xs" | "sm";
  className?: string;
};

export function FounderTag({ size = "sm", className = "" }: Props) {
  const isXs = size === "xs";
  return (
    <span
      title="Refocus founder"
      className={`inline-flex shrink-0 items-center rounded-full font-semibold bg-[#E5B93C]/20 text-[#8A5A00] dark:bg-[#E8C765]/15 dark:text-[#E8C765] ${
        isXs ? "px-1 py-0 text-[9px]" : "px-1.5 py-0.5 text-[10px]"
      } ${className}`}
    >
      Founder
    </span>
  );
}

/** Founder tag for the founder, Admin tag for other admins, nothing otherwise. */
export function RoleTag({
  userId,
  username,
  isAdmin,
  size = "sm",
  className = "",
}: Props & { userId?: string | null; username?: string | null; isAdmin?: boolean }) {
  if (isFounder({ id: userId, username })) return <FounderTag size={size} className={className} />;
  if (isAdmin) return <AdminTag size={size} className={className} />;
  return null;
}
