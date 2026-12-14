/**
 * The Refocus founder's account. Everyone is auto-friended with this account
 * (see lib/founderFriendship.ts) and it shows a "Founder" tag next to its name.
 */
export const FOUNDER_USER_ID =
  process.env.NEXT_PUBLIC_FOUNDER_USER_ID || "68d1972a687532f1f421d2c4";
export const FOUNDER_USERNAME = "priyanshu";

/** True when the given user id (or, where no id is at hand, username) is the founder. */
export function isFounder(
  user: { id?: string | null; username?: string | null } | null | undefined,
): boolean {
  if (!user) return false;
  if (user.id) return user.id === FOUNDER_USER_ID;
  return !!user.username && user.username.toLowerCase() === FOUNDER_USERNAME;
}
