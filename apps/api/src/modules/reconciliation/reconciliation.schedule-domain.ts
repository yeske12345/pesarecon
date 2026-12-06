import type { ReconciliationScheduleCadence } from "@ujumu/shared";

export interface ScheduleTiming {
  cadence: ReconciliationScheduleCadence;
  /** Business-local 24-hour time, HH:MM. */
  timeOfDay: string;
  /** ISO weekday, 1 = Monday ... 7 = Sunday. Required for WEEKLY. */
  dayOfWeek?: number | null;
  /** 1-28. Required for MONTHLY. */
  dayOfMonth?: number | null;
}

interface LocalParts { year: number; month: number; day: number; hour: number; minute: number; }

const TIME_PATTERN = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

function localParts(instant: Date, timeZone: string): LocalParts {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  const values: Record<string, number> = {};
  for (const part of formatter.formatToParts(instant)) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }
  return { year: values.year!, month: values.month!, day: values.day!, hour: values.hour!, minute: values.minute! };
}

/** Converts a wall-clock time in a time zone to the corresponding UTC instant. */
function zonedTimeToUtc(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = new Date(target);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = localParts(guess, timeZone);
    const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    const difference = target - asUtc;
    if (difference === 0) break;
    guess = new Date(guess.getTime() + difference);
  }
  // A nonexistent wall time (DST spring-forward gap) is shifted forward by an
  // hour at a time. This keeps the schedule deterministic instead of skipping.
  for (let shift = 0; shift <= 2; shift += 1) {
    const candidate = new Date(guess.getTime() + shift * 3_600_000);
    const parts = localParts(candidate, timeZone);
    if (parts.hour === hour && parts.minute === minute && parts.day === day) return candidate;
  }
  return guess;
}

export function assertValidScheduleTiming(timing: ScheduleTiming): void {
  if (!TIME_PATTERN.test(timing.timeOfDay)) throw new RangeError("Schedule time must use 24-hour HH:MM format.");
  if (timing.cadence === "DAILY") {
    if (timing.dayOfWeek != null || timing.dayOfMonth != null) throw new RangeError("Daily schedules do not use a weekday or month day.");
  } else if (timing.cadence === "WEEKLY") {
    if (timing.dayOfWeek == null || timing.dayOfWeek < 1 || timing.dayOfWeek > 7) throw new RangeError("Weekly schedules require an ISO weekday from 1 (Monday) to 7 (Sunday).");
    if (timing.dayOfMonth != null) throw new RangeError("Weekly schedules do not use a month day.");
  } else if (timing.cadence === "MONTHLY") {
    if (timing.dayOfMonth == null || timing.dayOfMonth < 1 || timing.dayOfMonth > 28) throw new RangeError("Monthly schedules require a day from 1 to 28.");
    if (timing.dayOfWeek != null) throw new RangeError("Monthly schedules do not use a weekday.");
  }
}

/**
 * Returns the first occurrence strictly after `from`. Missed occurrences are
 * intentionally collapsed into one catch-up run: the caller computes from
 * "now" rather than replaying every missed interval.
 */
export function computeNextRunAt(timing: ScheduleTiming, timeZone: string, from: Date): Date {
  assertValidScheduleTiming(timing);
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone }).format(from);
  } catch {
    throw new RangeError("Schedule time zone is not a valid IANA time zone.");
  }
  const [hour, minute] = timing.timeOfDay.split(":").map(Number) as [number, number];
  const start = localParts(from, timeZone);
  for (let offset = 0; offset <= 62; offset += 1) {
    const calendar = new Date(Date.UTC(start.year, start.month - 1, start.day + offset));
    const year = calendar.getUTCFullYear(), month = calendar.getUTCMonth() + 1, day = calendar.getUTCDate();
    if (timing.cadence === "WEEKLY") {
      const isoWeekday = ((calendar.getUTCDay() + 6) % 7) + 1;
      if (isoWeekday !== timing.dayOfWeek) continue;
    }
    if (timing.cadence === "MONTHLY" && day !== timing.dayOfMonth) continue;
    const candidate = zonedTimeToUtc(year, month, day, hour, minute, timeZone);
    if (candidate.getTime() > from.getTime()) return candidate;
  }
  throw new RangeError("Unable to compute the next schedule occurrence within 62 days.");
}
