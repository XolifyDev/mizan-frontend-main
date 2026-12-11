import type { RefinementCtx } from "zod";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

const prayers = ["fajr", "dhuhr", "asr", "maghrib", "isha"];
const slots = ["jumuahI", "jumuahII", "jumuahIII"];

function clockMinutes(value: unknown) {
  const match = typeof value === "string" && /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const suffix = match[3]?.toLowerCase();
  if (minute > 59 || (suffix ? hour < 1 || hour > 12 : hour > 23)) return null;
  return (suffix ? hour % 12 + (suffix === "pm" ? 12 : 0) : hour) * 60 + minute;
}

export function isContentScheduled(
  content: Record<string, unknown>,
  now: Date,
  timezone: string,
  timings: { day: string; prayers: Record<string, unknown> | null; iqamah: Record<string, unknown> | null }[],
) {
  const type = String(content.timeType || "Fixed").toLowerCase().trim();
  const weekday = String(content.dayType || "Daily").toLowerCase();
  const dateKey = (value: unknown) => {
    if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString().slice(0, 10);
    return typeof value === "string" ? /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0] : undefined;
  };
  const startDate = dateKey(content.startDate);
  const endDate = dateKey(content.endDate);
  const withinDates = (day: string) => (!startDate || day >= startDate) && (!endDate || day <= endDate);
  const matchesDay = (date: Date) => weekday === "daily" || weekday === "all"
    || formatInTimeZone(date, timezone, "EEEE").toLowerCase() === weekday;
  const atMinute = (day: string, minute: number) => fromZonedTime(
    `${day}T${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}:00`,
    timezone,
  );
  if (type === "fixed") {
    const start = clockMinutes(content.startTime);
    const end = clockMinutes(content.endTime);
    if (start === null || end === null || start === end) return withinDates(formatInTimeZone(now, timezone, "yyyy-MM-dd")) && matchesDay(now);
    return timings.some(({ day }, index) => {
      const begins = atMinute(day, start);
      const endDay = end < start ? timings[index + 1]?.day : day;
      return endDay && withinDates(day) && matchesDay(begins) && now >= begins && now < atMinute(endDay, end);
    });
  }

  const start = Number(content.startTime);
  const end = Number(content.endTime);
  if (!/^[-+]?\d+$/.test(String(content.startTime)) || !/^[-+]?\d+$/.test(String(content.endTime))
    || start < -1440 || end > 1440 || end <= start) return false;

  const jumuah = /^(?:salah|iqamah?) jumuah ([1-3])$/.exec(type);
  const iqamah = type.includes("iqama");
  const names = type.startsWith("every ") ? prayers : [type.split(" ")[1]?.replace("dhuhur", "dhuhr")];
  return timings.some(({ day, prayers: daily, iqamah: schedule }) => {
    const localDay = atMinute(day, 720);
    if (!withinDates(day) || !matchesDay(localDay) || (jumuah && formatInTimeZone(localDay, timezone, "EEEE") !== "Friday")) return false;
    const keys = jumuah ? [slots[Number(jumuah[1]) - 1]] : names.filter((name) => prayers.includes(name));
    return keys.some((key) => {
      const minutes = jumuah || iqamah ? clockMinutes(schedule?.[key]) : null;
      const storedKey = jumuah || iqamah ? `iqamah${key[0].toUpperCase()}${key.slice(1)}` : key;
      const stored = daily?.[storedKey];
      const anchor = minutes !== null ? atMinute(day, minutes)
        : stored instanceof Date ? stored
        : key === "maghrib" && iqamah && /^(0|sunset|at adhan)$/i.test(String(schedule?.maghrib)) && daily?.maghrib instanceof Date ? daily.maghrib
        : null;
      if (!anchor) return false;
      const elapsed = (now.getTime() - anchor.getTime()) / 60000;
      return elapsed >= start && elapsed < end;
    });
  });
}

export function validateContentSchedule(
  values: { timeType?: string; startTime?: string; endTime?: string },
  ctx: RefinementCtx,
) {
  if (!values.timeType || values.timeType === "Fixed") return;
  const offset = (value?: string) => /^[-+]?\d+$/.test(value ?? "") && Math.abs(Number(value)) <= 1440;
  const issue = (field: string, message: string) =>
    ctx.addIssue({ code: "custom", path: [field], message });

  if (!offset(values.startTime)) issue("startTime", "Enter minutes from -1440 to 1440.");
  if (!offset(values.endTime)) issue("endTime", "Enter minutes from -1440 to 1440.");
  else if (offset(values.startTime) && Number(values.endTime) <= Number(values.startTime)) {
    issue("endTime", "End must be after start. Use negative minutes for before prayer.");
  }
}
