"use client";

import useSWR from "swr";
import { swrKeys } from "@/lib/swr/keys";
import type { LeaderboardMember } from "@/app/api/community/leaderboard/route";

export type { LeaderboardMember };

type LeaderboardResponse = { members?: LeaderboardMember[] };

export function useCommunityLeaderboard() {
  const { data, error, isLoading, mutate } = useSWR<LeaderboardResponse>(
    swrKeys.communityLeaderboard,
    { dedupingInterval: 60_000 },
  );

  return {
    members: data?.members ?? null,
    loading: isLoading && !data,
    error: error ? (error as Error).message : null,
    refresh: mutate,
  };
}
