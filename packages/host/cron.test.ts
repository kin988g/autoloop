import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, mock } from "node:test";
import type { Rule } from "../protocol/types.ts";
import { Runtime } from "./runtime.ts";

function cronRule(name: string, cron: string, extra: Partial<Rule> = {}): Rule {
  return {
    name,
    enabled: true,
    trigger: { type: "cron", cron, timezone: "UTC" },
    agent: {
      adapter: "command",
      cwd: "/tmp/work",
      access: "plan",
      prompt: "tick",
      command: ["echo", "{prompt}"],
      timeoutMinutes: 5,
    },
    channels: ["web"],
    ...extra,
  };
}

function cronEvents(runtime: Runtime, name: string) {
  return runtime.view.events.filter((event) => event.source === "cron" && event.ruleName === name);
}

describe("cron scheduler", () => {
  it("fires when the timer wakes a few milliseconds after the minute", () => {
    const start = Date.parse("2026-12-03T01:00:30.000Z");
    mock.timers.enable({ apis: ["setTimeout", "Date"], now: start });
    const dir = mkdtempSync(join(tmpdir(), "autoloop-cron-"));
    const runtime = new Runtime({
      dataDir: dir,
      clock: () => Date.now(),
    });
    try {
      runtime.setRules({
        rules: [
          cronRule("every-minute", "* * * * *"),
          cronRule("paused", "* * * * *", { paused: true }),
          cronRule("off", "* * * * *", { enabled: false }),
        ],
      });
      runtime.start();
      assert.equal(cronEvents(runtime, "every-minute").length, 0);

      mock.timers.tick(30_020);
      const first = cronEvents(runtime, "every-minute");
      assert.equal(first.length, 1);
      assert.equal((first[0]?.payload as { scheduledAt?: number }).scheduledAt, Date.parse("2026-12-03T01:01:00.000Z"));
      assert.equal(cronEvents(runtime, "paused").length, 0);
      assert.equal(cronEvents(runtime, "off").length, 0);

      mock.timers.tick(100);
      assert.equal(cronEvents(runtime, "every-minute").length, 1);

      mock.timers.tick(60_000);
      assert.equal(cronEvents(runtime, "every-minute").length, 2);
    } finally {
      runtime.close();
      rmSync(dir, { recursive: true, force: true });
      mock.timers.reset();
    }
  });

  it("fires the armed minute even when the timer is later than the grace window", () => {
    const start = Date.parse("2026-12-03T01:00:30.000Z");
    mock.timers.enable({ apis: ["setTimeout", "Date"], now: start });
    const dir = mkdtempSync(join(tmpdir(), "autoloop-cron-"));
    const runtime = new Runtime({ dataDir: dir, clock: () => Date.now() });
    try {
      runtime.setRules({ rules: [cronRule("every-minute", "* * * * *")] });
      runtime.start();
      mock.timers.tick(50_000);
      const first = cronEvents(runtime, "every-minute");
      assert.equal(first.length, 1);
      assert.equal((first[0]?.payload as { scheduledAt?: number }).scheduledAt, Date.parse("2026-12-03T01:01:00.000Z"));
      mock.timers.tick(40_000);
      assert.equal(cronEvents(runtime, "every-minute").length, 2);
    } finally {
      runtime.close();
      rmSync(dir, { recursive: true, force: true });
      mock.timers.reset();
    }
  });

  it("does not run a daily rule that already passed when the hub starts", () => {
    const start = Date.parse("2026-12-03T07:30:00.000Z");
    mock.timers.enable({ apis: ["setTimeout", "Date"], now: start });
    const dir = mkdtempSync(join(tmpdir(), "autoloop-cron-"));
    const runtime = new Runtime({ dataDir: dir, clock: () => Date.now() });
    try {
      runtime.setRules({
        rules: [cronRule("morning", "0 9 * * *", { trigger: { type: "cron", cron: "0 9 * * *", timezone: "Asia/Shanghai" } })],
      });
      runtime.start();
      mock.timers.tick(60 * 60 * 1000);
      assert.equal(cronEvents(runtime, "morning").length, 0);

      const due = Date.parse("2026-12-04T01:00:00.000Z");
      mock.timers.tick(due + 1_500 - Date.now());
      const fired = cronEvents(runtime, "morning");
      assert.equal(fired.length, 1);
      assert.equal((fired[0]?.payload as { scheduledAt?: number }).scheduledAt, due);
    } finally {
      runtime.close();
      rmSync(dir, { recursive: true, force: true });
      mock.timers.reset();
    }
  });
});
