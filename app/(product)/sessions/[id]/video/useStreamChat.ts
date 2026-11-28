"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Channel as StreamChannel, StreamChat } from "stream-chat";
import { playChatMessageSound } from "@/lib/chatMessageSound";
import { CALL_JOIN_GRACE_MINUTES } from "@/lib/sessionWindow";

/** stream-chat defaults to 3s, which times out (e.g. markRead) on slow mobile networks. */
const CHAT_REQUEST_TIMEOUT_MS = 10_000;

/** Owns the chat connection for the call, plays a sound on incoming messages, and tracks unread/connect state. */
export function useStreamChat({
  apiKey,
  userId,
  tokenProvider,
  channelType,
  channelId,
  chatOpen,
  sessionEndIso,
}: {
  apiKey: string | undefined;
  userId: string;
  tokenProvider: () => Promise<string>;
  channelType: string | undefined;
  channelId: string | undefined;
  chatOpen: boolean;
  /** When the call window closes (end + grace) the chat disconnects, since the token route stops issuing tokens then. */
  sessionEndIso?: string;
}): { client: StreamChat | null; channel: StreamChannel | null; hasUnread: boolean; connectError: boolean; retry(): void } {
  const [channel, setChannel] = useState<StreamChannel | null>(null);
  const [hasUnread, setHasUnread] = useState(false);
  const [connectError, setConnectError] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const clientRef = useRef<StreamChat | null>(null);
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;

  useEffect(() => {
    if (chatOpen) setHasUnread(false);
  }, [chatOpen]);

  const retry = useCallback(() => setRetryNonce((n) => n + 1), []);

  useEffect(() => {
    if (!apiKey || !channelType || !channelId) return;

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    setConnectError(false);

    const setup = async () => {
      const { StreamChat: StreamChatCtor } = await import("stream-chat");
      if (cancelled) return;

      const client = StreamChatCtor.getInstance(apiKey, { timeout: CHAT_REQUEST_TIMEOUT_MS });
      clientRef.current = client;
      try {
        await client.connectUser({ id: userId }, tokenProvider);
        if (cancelled) return;

        const ch = client.channel(channelType, channelId);
        await ch.watch();
        if (cancelled) return;

        setChannel(ch);
        unsubscribe = ch.on("message.new", (event) => {
          if (event.user?.id === userId) return;
          playChatMessageSound();
          if (!chatOpenRef.current) setHasUnread(true);
        }).unsubscribe;
      } catch (err) {
        console.error("[Stream Chat] failed to connect", err);
        if (!cancelled) setConnectError(true);
      }
    };

    void setup();

    // The token route refuses tokens after the call window, so a chat client
    // left open on this page would keep failing to refresh. Disconnect then.
    const closeAt = sessionEndIso
      ? new Date(sessionEndIso).getTime() + CALL_JOIN_GRACE_MINUTES * 60_000
      : NaN;
    const closeTimer = Number.isFinite(closeAt)
      ? setTimeout(() => {
          const client = clientRef.current;
          if (client) void client.disconnectUser().catch(() => {});
        }, Math.max(0, Math.min(closeAt - Date.now(), 2_147_000_000)))
      : null;

    return () => {
      cancelled = true;
      if (closeTimer) clearTimeout(closeTimer);
      unsubscribe?.();
      setChannel(null);
      const client = clientRef.current;
      clientRef.current = null;
      if (client) void client.disconnectUser().catch(() => {});
    };
  }, [apiKey, userId, tokenProvider, channelType, channelId, retryNonce, sessionEndIso]);

  return { client: clientRef.current, channel, hasUnread, connectError, retry };
}
