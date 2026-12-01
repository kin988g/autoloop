import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  extrapolatedUptimeMs,
  formatRelative,
  formatUptime,
  msUntilLabelChange,
  relativeTimeTicks,
} from "../apps/web/src/format.ts";

const TS = 1_700_000_000_000;

describe("relative time ticking", () => {
  it("keeps recent phrases live and leaves week-old dates static", () => {
    assert.equal(relativeTimeTicks(TS, TS + 3_000), true);
    assert.equal(relativeTimeTicks(TS, TS + 90_000), true);
    assert.equal(relativeTimeTicks(TS, TS + 3 * 86400_000), true);
    assert.equal(relativeTimeTicks(TS, TS + 8 * 86400_000), false);
    assert.equal(relativeTimeTicks(TS, TS - 30_000), true);
    assert.equal(relativeTimeTicks(TS, TS - 2 * 3600_000), false);
    assert.equal(relativeTimeTicks(null, TS), false);
  });

  it("schedules the next second boundary for 秒前", () => {
    const now = TS + 12_000;
    assert.equal(formatRelative(TS, now), "12 秒前");
    const delay = msUntilLabelChange((at) => formatRelative(TS, at), now);
    assert.ok(delay >= 500 && delay < 800, `delay ${delay}`);
    assert.equal(formatRelative(TS, now + delay - 300), "12 秒前");
    assert.equal(formatRelative(TS, now + delay), "13 秒前");
  });

  it("holds 分钟前 until the next minute instead of ticking every second", () => {
    const now = TS + 90_000;
    assert.equal(formatRelative(TS, now), "1 分钟前");
    const delay = msUntilLabelChange((at) => formatRelative(TS, at), now);
    assert.ok(delay >= 29_000 && delay < 31_000, `delay ${delay}`);
    assert.equal(formatRelative(TS, now + delay - 400), "1 分钟前");
    assert.equal(formatRelative(TS, now + delay), "2 分钟前");
  });

  it("leaves an absolute timestamp on the slow path", () => {
    const now = TS + 8 * 86400_000;
    assert.equal(formatRelative(TS, now), formatRelative(TS, now + 60_000));
    const delay = msUntilLabelChange((at) => formatRelative(TS, at), now);
    assert.equal(delay, 60 * 60 * 1000);
  });

  it("projects hub uptime forward from the sample and changes on the next second", () => {
    const now = 5_000_000;
    const sampledAt = now;
    const label = (at: number) => formatUptime(extrapolatedUptimeMs(1_500, sampledAt, at));
    assert.equal(label(now), "1 秒");
    const delay = msUntilLabelChange(label, now);
    assert.ok(delay >= 500 && delay < 800, `delay ${delay}`);
    assert.equal(label(now + delay), "2 秒");
  });
});
