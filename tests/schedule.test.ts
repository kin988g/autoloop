import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseCron } from "../packages/protocol/cron.ts";
import { CRON_PRESETS } from "../apps/web/src/types.ts";
import { cronFromSchedule, describeSchedule, parseClock, scheduleFromCron } from "../apps/web/src/schedule.ts";

describe("schedule clock", () => {
  it("accepts a normal 24-hour time and rejects invented text", () => {
    assert.deepEqual(parseClock("09:00"), { hour: 9, minute: 0 });
    assert.deepEqual(parseClock("9:30"), { hour: 9, minute: 30 });
    assert.deepEqual(parseClock("18：00"), { hour: 18, minute: 0 });
    assert.deepEqual(parseClock("09:00:00"), { hour: 9, minute: 0 });
    assert.equal(parseClock("09* * *"), undefined);
    assert.equal(parseClock("24:00"), undefined);
    assert.equal(parseClock("9"), undefined);
  });
});

describe("schedule cron conversion", () => {
  it("keeps the shortcut presets stable", () => {
    for (const preset of CRON_PRESETS) {
      const roundTrip = cronFromSchedule(scheduleFromCron(preset.value));
      assert.equal(roundTrip, preset.value);
      assert.equal(describeSchedule(preset.value), preset.label);
    }
  });

  it("turns a normal clock time into a daily cron", () => {
    const daily = scheduleFromCron("0 9 * * *");
    assert.equal(daily.mode, "daily");
    assert.equal(daily.time, "09:00");
    assert.equal(cronFromSchedule({ ...daily, time: "18:30" }), "30 18 * * *");
    assert.equal(cronFromSchedule({ ...daily, time: "9:05" }), "5 9 * * *");
  });

  it("maps the broken shorthand back to 每天 09:00 when the repeat mode changes", () => {
    const broken = scheduleFromCron("09* * *");
    assert.equal(broken.mode, "custom");
    assert.equal(cronFromSchedule({ ...broken, mode: "daily" }), "0 9 * * *");
  });

  it("round-trips weekdays, a single weekday, and an hour minute", () => {
    assert.equal(cronFromSchedule(scheduleFromCron("0 9 * * 1,3")), "0 9 * * 1,3");
    assert.equal(describeSchedule("0 9 * * 1,3"), "每周一、三 09:00");
    assert.equal(cronFromSchedule(scheduleFromCron("15 * * * *")), "15 * * * *");
    assert.equal(cronFromSchedule(scheduleFromCron("0 9 * * 7")), "0 9 * * 0");
    assert.ok(parseCron("0 9 * * 0"));
  });

  it("emits cron the scheduler can parse", () => {
    const samples = [
      "* * * * *",
      "*/5 * * * *",
      "0 * * * *",
      "0 9 * * *",
      "0 9 * * 1-5",
      "0 9 * * 1",
    ];
    for (const sample of samples) {
      const cron = cronFromSchedule(scheduleFromCron(sample));
      assert.ok(parseCron(cron), cron);
    }
  });
});
