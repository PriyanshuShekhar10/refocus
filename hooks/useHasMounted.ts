"use client";

import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/**
 * False during SSR and the client's hydration render, true afterwards.
 *
 * Use it to gate text that depends on the visitor's clock, time zone or
 * locale (dates, weekdays, "today"): the server renders in UTC with its own
 * locale, so formatting those during hydration causes React error #418.
 */
export function useHasMounted(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
