export type FriendData = {
  user_id: string;
  email?: string;
  name?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
  isAdmin?: boolean;
  since?: string;
};

export type FriendRequestData = {
  id: string;
  from_user_id: string;
  to_user_id: string;
  status: "pending" | "accepted" | "declined";
  created_at: string;
  from_user_name?: string | null;
  to_user_name?: string | null;
  from_user_avatar_url?: string | null;
  to_user_avatar_url?: string | null;
};

export type SessionRequestData = {
  id: string;
  from_user_id: string;
  to_user_id: string;
  from_user_name?: string | null;
  to_user_name?: string | null;
  from_user_avatar_url?: string | null;
  to_user_avatar_url?: string | null;
  start: string;
  durationMin: 25 | 50 | 75;
  message?: string | null;
  responseMessage?: string | null;
  status: "pending" | "accepted" | "declined";
  created_at?: string;
  responded_at?: string | null;
};
