import { useEffect, useRef, useState } from "react";
import { msUntilLabelChange } from "../format";

/**
 * Re-render when `labelAt(Date.now())` would change, then drop the timer on unmount.
 * Pass `enabled: false` for values that are already absolute and will not move.
 */
export function useLiveLabel(labelAt: (now: number) => string, deps: readonly unknown[], enabled = true): string {
  const labelAtRef = useRef(labelAt);
  labelAtRef.current = labelAt;
  const [, bump] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let timer = 0;
    let stopped = false;

    const arm = () => {
      const delay = msUntilLabelChange((at) => labelAtRef.current(at), Date.now());
      timer = window.setTimeout(() => {
        if (stopped) return;
        bump((n) => n + 1);
        arm();
      }, delay);
    };

    const onVisible = () => {
      if (stopped || document.visibilityState !== "visible") return;
      window.clearTimeout(timer);
      bump((n) => n + 1);
      arm();
    };

    document.addEventListener("visibilitychange", onVisible);
    arm();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [...deps, enabled]);

  return labelAt(Date.now());
}
