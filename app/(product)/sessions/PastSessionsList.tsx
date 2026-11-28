/** Shared shapes for the Sessions page (also used by lib/mySessions). */

export interface PastParticipant {
  userId: string;
  email?: string;
  name?: string;
  firstname?: string;
  lastname?: string;
  username?: string;
  avatarUrl?: string | null;
  quiet?: boolean;
  attended?: boolean;
  completed?: boolean;
}

export interface PastSession {
  id: string;
  start: string;
  end: string;
  durationMin: number;
  sessionType: string;
  name: string | null;
  status: string | null;
  ownerId: string;
  isOwner: boolean;
  participants: PastParticipant[];
  ownerInfo?: {
    email?: string;
    name?: string;
    firstname?: string;
    lastname?: string;
    username?: string;
  };
}

export type Attendance = "missed" | "left-early" | "completed" | "unmatched";

/** Solo sessions cannot be joined — show Unmatched, not Missed. */
export function attendanceOf(
  me: PastParticipant | undefined,
  wasSolo: boolean,
): Attendance {
  if (wasSolo && !me?.attended) return "unmatched";
  if (!me?.attended) return "missed";
  if (me.completed) return "completed";
  return "left-early";
}
