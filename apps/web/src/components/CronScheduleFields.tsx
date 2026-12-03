import { useEffect, useId, useRef, useState } from "react";
import { Field } from "./ui";
import { ruleHelp } from "../fieldHelp";
import {
  cronFromSchedule,
  describeSchedule,
  formatClock,
  parseClock,
  scheduleFromCron,
  type ScheduleDraft,
  type ScheduleMode,
} from "../schedule";

const MODES: Array<{ value: ScheduleMode; label: string }> = [
  { value: "everyMinute", label: "每分钟" },
  { value: "everyNMinutes", label: "每几分钟" },
  { value: "hourly", label: "每小时" },
  { value: "daily", label: "每天" },
  { value: "weekdays", label: "工作日" },
  { value: "weekly", label: "每周" },
  { value: "custom", label: "自定义" },
];

const WEEKDAYS: Array<{ value: number; label: string }> = [
  { value: 1, label: "周一" },
  { value: 2, label: "周二" },
  { value: 3, label: "周三" },
  { value: 4, label: "周四" },
  { value: 5, label: "周五" },
  { value: 6, label: "周六" },
  { value: 0, label: "周日" },
];

const COMMON_TIMES = [
  "08:00",
  "09:00",
  "10:00",
  "12:00",
  "14:00",
  "18:00",
  "20:00",
  "21:00",
];

export function CronScheduleFields({
  cron,
  error,
  onChange,
}: {
  cron: string;
  error?: string;
  onChange: (cron: string) => void;
}) {
  const parsed = scheduleFromCron(cron);
  const emitted = useRef(cron);
  const [mode, setMode] = useState<ScheduleMode>(parsed.mode);
  const [timeText, setTimeText] = useState(parsed.time);
  const [timeFocused, setTimeFocused] = useState(false);
  const listId = useId();

  useEffect(() => {
    if (cron === emitted.current) return;
    emitted.current = cron;
    setMode(scheduleFromCron(cron).mode);
  }, [cron]);

  useEffect(() => {
    if (!timeFocused) setTimeText(parsed.time);
  }, [parsed.time, timeFocused]);

  const apply = (patch: Partial<ScheduleDraft>) => {
    const nextMode = patch.mode ?? mode;
    const next = cronFromSchedule({ ...scheduleFromCron(cron), ...patch, mode: nextMode });
    setMode(nextMode);
    emitted.current = next;
    onChange(next);
  };

  const commitTime = (value: string) => {
    const clock = parseClock(value);
    if (!clock) return;
    apply({ time: formatClock(clock) });
  };

  const showTime = mode === "daily" || mode === "weekdays" || mode === "weekly";

  return (
    <>
      <Field label="重复" help={ruleHelp.cron} error={error} hint={describeSchedule(cron)}>
        <select
          data-rule-field="cron"
          value={mode}
          onChange={(event) => apply({ mode: event.target.value as ScheduleMode })}
        >
          {MODES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </Field>
      {mode === "everyNMinutes" ? (
        <Field label="间隔" hint="填写 1 到 59 的分钟数">
          <input
            type="number"
            min={1}
            max={59}
            inputMode="numeric"
            value={parsed.interval}
            onChange={(event) => {
              const interval = Number(event.target.value);
              if (!Number.isInteger(interval) || interval < 1 || interval > 59) return;
              apply({ interval });
            }}
          />
        </Field>
      ) : null}
      {mode === "hourly" ? (
        <Field label="分钟" hint="填 0 到 59，0 表示整点">
          <input
            type="number"
            min={0}
            max={59}
            inputMode="numeric"
            value={parsed.minute}
            onChange={(event) => {
              const minute = Number(event.target.value);
              if (!Number.isInteger(minute) || minute < 0 || minute > 59) return;
              apply({ minute });
            }}
          />
        </Field>
      ) : null}
      {showTime ? (
        <Field label="时间" className="time-field" hint="输入 09:00，或从列表、右侧时钟里选">
          <input
            type="text"
            inputMode="numeric"
            placeholder="09:00"
            list={listId}
            autoComplete="off"
            spellCheck={false}
            value={timeText}
            onFocus={() => setTimeFocused(true)}
            onBlur={() => {
              setTimeFocused(false);
              const clock = parseClock(timeText);
              setTimeText(clock ? formatClock(clock) : parsed.time);
            }}
            onChange={(event) => {
              const value = event.target.value;
              setTimeText(value);
              commitTime(value);
            }}
          />
          <datalist id={listId}>
            {COMMON_TIMES.map((time) => (
              <option key={time} value={time} />
            ))}
          </datalist>
          <input
            type="time"
            step={60}
            value={parseClock(parsed.time) ? parsed.time : ""}
            aria-label="选择时间"
            onChange={(event) => {
              const value = event.target.value;
              setTimeText(value);
              commitTime(value);
            }}
          />
        </Field>
      ) : null}
      {mode === "weekly" ? (
        <Field label="星期" className="span-2">
          <div className="option-row">
            {WEEKDAYS.map((day) => {
              const selected = parsed.weekdays.includes(day.value);
              return (
                <button
                  key={day.value}
                  type="button"
                  className={`option-btn${selected ? " selected" : ""}`}
                  aria-pressed={selected}
                  onClick={() => {
                    const weekdays = selected
                      ? parsed.weekdays.filter((item) => item !== day.value)
                      : [...parsed.weekdays, day.value];
                    if (weekdays.length === 0) return;
                    apply({ weekdays });
                  }}
                >
                  {day.label}
                </button>
              );
            })}
          </div>
        </Field>
      ) : null}
      {mode === "custom" ? (
        <Field label="cron" className="span-2" hint="分 时 日 月 周，例如 0 9 * * *。一般规则用上面的时间和重复即可。">
          <input
            className="mono"
            type="text"
            value={cron}
            spellCheck={false}
            placeholder="0 9 * * *"
            onChange={(event) => apply({ custom: event.target.value, mode: "custom" })}
          />
        </Field>
      ) : null}
    </>
  );
}
