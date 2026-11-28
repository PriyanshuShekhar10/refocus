/**
 * Next.js instrumentation: server logs → PostHog Logs, and unhandled server
 * errors → PostHog Error tracking (linked to the visitor's session replay).
 * Node.js runtime only; the edge middleware is left alone.
 */
import type { Instrumentation } from "next";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  silenceKnownExperimentalWarning();
  const { installServerLogging } = await import("./lib/observability/logs");
  installServerLogging();
}

/**
 * Node prints "ExperimentalWarning: vm.USE_MAIN_CONTEXT_DEFAULT_LOADER …" to
 * stderr from inside the framework on every cold start. Vercel records stderr
 * as error-level logs, so it drowned out real errors in PostHog. Drop only
 * that warning; every other warning still goes through.
 */
function silenceKnownExperimentalWarning() {
  const original = process.emitWarning.bind(process) as (...args: unknown[]) => void;
  process.emitWarning = ((warning: unknown, ...rest: unknown[]) => {
    const text = typeof warning === "string" ? warning : (warning as Error | undefined)?.message ?? "";
    if (text.includes("USE_MAIN_CONTEXT_DEFAULT_LOADER")) return;
    original(warning, ...rest);
  }) as typeof process.emitWarning;
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { getPostHogServer, posthogIdentityFromCookie } = await import("./lib/observability/posthog-server");
    const posthog = getPostHogServer();
    if (!posthog) return;
    const cookie = request.headers.cookie;
    const { distinctId, sessionId } = posthogIdentityFromCookie(Array.isArray(cookie) ? cookie.join("; ") : cookie);
    await posthog.captureExceptionImmediate(err, distinctId, {
      $exception_source: "server",
      ...(sessionId ? { $session_id: sessionId } : {}),
      $pathname: request.path.split("?")[0],
      http_method: request.method,
      route_path: context.routePath,
      route_type: context.routeType,
      router_kind: context.routerKind,
      render_source: (context as { renderSource?: string }).renderSource,
      error_digest: (err as { digest?: string }).digest,
    });
  } catch {
    // Reporting must never mask the original error.
  }
};
