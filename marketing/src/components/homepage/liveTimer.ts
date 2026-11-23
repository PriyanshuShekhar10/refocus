import { useEffect, useState } from "react";

const START = 1934;
export const TIMER_TOTAL = 3000;

// Module-level epoch so every island on the page shows the same time.
let epoch: number | null = null;

/** Demo session countdown, in seconds. Renders START on the server. */
export function useLiveTimer() {
  const [live, setLive] = useState(START);

  useEffect(() => {
    epoch ??= Date.now();
    const start = epoch;
    const tick = () => {
      const elapsed = Math.floor((Date.now() - start) / 1000);
      const period = TIMER_TOTAL + 1;
      setLive((((START - elapsed) % period) + period) % period);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  return live;
}

export function fmt(sec: number) {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}
