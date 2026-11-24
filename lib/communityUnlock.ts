/** Client-safe constants (no mongodb import). */

/**
 * Attended sessions required before posting in / reading the community feed.
 */
export const COMMUNITY_REQUIRED_SESSIONS = 5;

export const COMMUNITY_LOCKED_CODE = "COMMUNITY_SESSIONS_REQUIRED";

export const COMMUNITY_LOCKED_MESSAGE = `Complete ${COMMUNITY_REQUIRED_SESSIONS} sessions to unlock community.`;
