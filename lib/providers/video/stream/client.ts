import { StreamClient } from "@stream-io/node-sdk";

let client: StreamClient | null = null;

/** Server-side Stream client, built from STREAM_API_KEY/STREAM_API_SECRET. */
export function getStreamServerClient(): StreamClient {
  if (client) return client;
  const apiKey = process.env.STREAM_API_KEY;
  const apiSecret = process.env.STREAM_API_SECRET;
  if (!apiKey || !apiSecret) {
    throw new Error(
      "STREAM_API_KEY and STREAM_API_SECRET must be set to use the stream video provider",
    );
  }
  // The SDK default is 3s, which Stream occasionally exceeds; a timeout here
  // means the user can't get a call token, so allow more headroom.
  client = new StreamClient(apiKey, apiSecret, { timeout: 10_000 });
  return client;
}
