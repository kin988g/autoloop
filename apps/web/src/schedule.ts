export type ScheduleMode =
  | "everyMinute"
  | "everyNMinutes"
  | "hourly"
  | "daily"
  | "weekdays"
  | "weekly"
  | "custom";

export interface ScheduleDraft {
  mode: ScheduleMode;
  /** 24-hour clock, `HH:mm`. */
  time: string;
  /** 1–59, used by everyNMinutes. */
  interval: number;
  /** 0–59, used by hourly. */
  minute: number;
  /** 0 = Sunday … 6 = Saturday. */
  weekdays: number[];
  custom: string;
}

const WEEKDAY_NAMES = ["日", "一", "二", "三", "四", "五", "六"] as const;

export function parseClock(value: string): { hour: number; minute: number } | undefined {
  const match = /^(\d{1,2})[:：](\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return undefined;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] === undefined ? 0 : Number(match[3]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || !Number.isInteger(second)) return undefined;
  if (hour > 23 || minute > 59 || second > 59) return undefined;
  return { hour, minute };
}

export function formatClock(clock: { hour: number; minute: number }): string {
  return `${String(clock.hour).padStart(2, "0")}:${String(clock.minute).padStart(2, "0")}`;
}

function weekdayField(field: string): number[] | undefined {
  if (!field || field === "*") return undefined;
  const days = new Set<number>();
  for (const part of field.split(",")) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!match) return undefined;
    let start = Number(match[1]);
    let end = match[2] === undefined ? start : Number(match[2]);
    if (start === 7) start = 0;
    if (end === 7) end = 0;
    if (start > 6 || end > 6 || start > end) return undefined;
    for (let day = start; day <= end; day += 1) days.add(day);
  }
  if (days.size === 0) return undefined;
  return [...days].sort((a, b) => a - b);
}

function formatWeekdays(days: number[]): string {
  const sorted = [...new Set(days)].filter((day) => day >= 0 && day <= 6).sort((a, b) => a - b);
  if (sorted.length === 0) return "";
  let contiguous = true;
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index] !== sorted[index - 1] + 1) contiguous = false;
  }
  if (sorted.length > 1 && contiguous) return `${sorted[0]}-${sorted[sorted.length - 1]}`;
  return sorted.join(",");
}

function clockCron(minute: number, hour: number): string {
  return `${minute} ${hour}`;
}

export function scheduleFromCron(cron: string | undefined): ScheduleDraft {
  const text = cron?.trim() ?? "";
  const draft: ScheduleDraft = {
    mode: "daily",
    time: "09:00",
    interval: 5,
    minute: 0,
    weekdays: [1],
    custom: text,
  };
  const parts = text.split(/\s+/);
  if (parts.length !== 5) return { ...draft, mode: text ? "custom" : "daily" };
  const [minuteField, hourField, dayField, monthField, weekField] = parts;
  if (dayField !== "*" || monthField !== "*") return { ...draft, mode: "custom" };

  if (minuteField === "*" && hourField === "*" && weekField === "*") {
    return { ...draft, mode: "everyMinute" };
  }

  const step = /^\*\/(\d+)$/.exec(minuteField);
  if (step && hourField === "*" && weekField === "*") {
    const interval = Number(step[1]);
    if (interval >= 1 && interval <= 59) return { ...draft, mode: "everyNMinutes", interval };
  }

  if (/^\d{1,2}$/.test(minuteField) && hourField === "*" && weekField === "*") {
    const minute = Number(minuteField);
    if (minute <= 59) return { ...draft, mode: "hourly", minute };
  }

  if (/^\d{1,2}$/.test(minuteField) && /^\d{1,2}$/.test(hourField)) {
    const minute = Number(minuteField);
    const hour = Number(hourField);
    if (minute > 59 || hour > 23) return { ...draft, mode: "custom" };
    const time = formatClock({ hour, minute });
    if (weekField === "*") return { ...draft, mode: "daily", time };
    const days = weekdayField(weekField);
    if (!days) return { ...draft, mode: "custom" };
    if (days.join(",") === "1,2,3,4,5") return { ...draft, mode: "weekdays", time, weekdays: days };
    return { ...draft, mode: "weekly", time, weekdays: days };
  }

  return { ...draft, mode: "custom" };
}

export function cronFromSchedule(draft: ScheduleDraft): string {
  if (draft.mode === "custom") return draft.custom.trim();
  if (draft.mode === "everyMinute") return "* * * * *";
  if (draft.mode === "everyNMinutes") {
    if (!Number.isInteger(draft.interval) || draft.interval < 1 || draft.interval > 59) return "";
    return `*/${draft.interval} * * * *`;
  }
  if (draft.mode === "hourly") {
    if (!Number.isInteger(draft.minute) || draft.minute < 0 || draft.minute > 59) return "";
    return `${draft.minute} * * * *`;
  }
  const clock = parseClock(draft.time);
  if (!clock) return "";
  const time = clockCron(clock.minute, clock.hour);
  if (draft.mode === "daily") return `${time} * * *`;
  if (draft.mode === "weekdays") return `${time} * * 1-5`;
  const days = formatWeekdays(draft.weekdays);
  if (!days) return "";
  return `${time} * * ${days}`;
}

export function describeSchedule(cron: string): string {
  const text = cron.trim();
  if (!text) return "请填写时间";
  const schedule = scheduleFromCron(text);
  if (schedule.mode === "custom") return "自定义 cron";
  if (schedule.mode === "everyMinute") return "每分钟";
  if (schedule.mode === "everyNMinutes") return `每 ${schedule.interval} 分钟`;
  if (schedule.mode === "hourly") {
    return schedule.minute === 0 ? "每小时整点" : `每小时的第 ${schedule.minute} 分钟`;
  }
  if (schedule.mode === "daily") return `每天 ${schedule.time}`;
  if (schedule.mode === "weekdays") return `工作日 ${schedule.time}`;
  const names = schedule.weekdays.map((day) => WEEKDAY_NAMES[day]).filter(Boolean);
  return `每周${names.join("、")} ${schedule.time}`;
}
