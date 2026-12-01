import { extrapolatedUptimeMs, formatRelative, formatUptime, relativeTimeTicks } from "../format";
import { useLiveLabel } from "../hooks/useLiveLabel";

export function RelativeTime({ ts }: { ts?: number | null }) {
  const live = relativeTimeTicks(ts);
  const text = useLiveLabel((now) => formatRelative(ts, now), [ts], live);
  return <>{text}</>;
}

export function LiveUptime({
  uptimeMs,
  sampledAt,
}: {
  uptimeMs: number;
  sampledAt?: number | null;
}) {
  const text = useLiveLabel(
    (now) => formatUptime(extrapolatedUptimeMs(uptimeMs, sampledAt, now)),
    [uptimeMs, sampledAt ?? null],
    Number.isFinite(uptimeMs),
  );
  return <>{text}</>;
}
