import { broadcastEvent } from "@/lib/broadcaster";
import { userChannel } from "@/lib/realtimeChannels";

/**
 * Live update on each user's own channel (`user:<id>:chat`), so their open apps
 * refresh without polling. Best-effort: a failed publish never fails the request.
 */
export async function publishUserEvent(
  userIds: string[],
  type: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const unique = Array.from(new Set(userIds.filter(Boolean)));
  await Promise.all(
    unique.map((id) =>
      broadcastEvent(userChannel(id), { type, payload }).catch((err) => {
        console.error(`[realtime] ${type} failed:`, err);
      }),
    ),
  );
}
