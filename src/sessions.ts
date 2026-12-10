/**
 * Market sessions, NYSE holidays and the FX weekend.
 *
 * Sessions are fixed UTC buckets, not local wall-clock hours. In this model
 * London starts at 07:00 UTC all year; bucketing by a European or US wall clock
 * instead would move trades across a session boundary whenever daylight saving
 * time changes.
 *
 *   asian      00:00-07:00 UTC
 *   london     07:00-12:00 UTC
 *   new_york   12:00-17:00 UTC
 *   late_ny    17:00-21:00 UTC
 *   off_hours  21:00-24:00 UTC
 *
 * nyseHoliday() and fxWeekendReopen() follow New York time, including US DST.
 */

export type MarketSessionId = "asian" | "london" | "new_york" | "late_ny" | "off_hours";

/** Bucket a UTC hour (0-23) into its market session. */
export function marketSessionIdFromUtcHour(hour: number): MarketSessionId {
  if (hour < 7) return "asian";
  if (hour < 12) return "london";
  if (hour < 17) return "new_york";
  if (hour < 21) return "late_ny";
  return "off_hours";
}

/** Bucket an instant into its market session, by its UTC hour. */
export function marketSessionId(date: Date): MarketSessionId {
  return marketSessionIdFromUtcHour(new Date(date).getUTCHours());
}

/** English session names. Stable values, safe to store and to compare. */
export const SESSION_LABELS: Record<MarketSessionId, string> = {
  asian: "Asian",
  london: "London",
  new_york: "New York",
  late_ny: "Late NY",
  off_hours: "Off-hours",
};

/** Session label for an instant. */
export function marketSessionLabel(date: Date): string {
  return SESSION_LABELS[marketSessionId(date)];
}

/**
 * [start, end) UTC hours of each session: the same boundaries as
 * marketSessionIdFromUtcHour (the tests keep the two in lockstep). end 24 =
 * midnight UTC.
 */
export const SESSION_UTC_WINDOWS: Record<MarketSessionId, { start: number; end: number }> = {
  asian: { start: 0, end: 7 },
  london: { start: 7, end: 12 },
  new_york: { start: 12, end: 17 },
  late_ny: { start: 17, end: 21 },
  off_hours: { start: 21, end: 24 },
};

/** End of the London/New York overlap in this session model, fixed in UTC like every boundary. */
export const LONDON_OVERLAP_END_UTC_HOUR = 16;

const NEW_YORK_TZ = "America/New_York";

/** Calendar date and weekday (0 = Sunday) of the instant in `timeZone`. */
function zonedDate(d: Date, timeZone: string): { y: number; m: number; day: number; weekday: number } {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "numeric", day: "numeric", weekday: "short",
  }).formatToParts(d);
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { y: parseInt(get("year"), 10), m: parseInt(get("month"), 10), day: parseInt(get("day"), 10), weekday };
}

/** Offset of `timeZone` against UTC in ms at the instant. */
function zoneOffsetMs(d: Date, timeZone: string): number {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parseInt(p.find((x) => x.type === t)?.value ?? "0", 10);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return asUtc - Math.floor(d.getTime() / 1000) * 1000;
}

/**
 * The instant of a wall-clock time in `timeZone` on the given local date
 * (month 1-12; day may overflow, Date.UTC normalizes it). Second pass with the
 * offset at the candidate itself, so a DST switch day does not slip it.
 */
function wallTimeToInstant(timeZone: string, y: number, m: number, day: number, hour: number, minute: number): Date {
  const naive = Date.UTC(y, m - 1, day, hour, minute);
  let ts = naive - zoneOffsetMs(new Date(naive), timeZone);
  ts = naive - zoneOffsetMs(new Date(ts), timeZone);
  return new Date(ts);
}

function nthWeekdayOfMonth(y: number, m: number, weekday: number, n: number): number {
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return 1 + ((weekday - first + 7) % 7) + (n - 1) * 7;
}

function lastWeekdayOfMonth(y: number, m: number, weekday: number): number {
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const last = new Date(Date.UTC(y, m - 1, lastDay)).getUTCDay();
  return lastDay - ((last - weekday + 7) % 7);
}

/** Gregorian Easter Sunday (anonymous Gregorian algorithm), as [month, day]. */
function easterSunday(y: number): [number, number] {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const mm = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * mm + 114) / 31);
  return [month, ((h + l - 7 * mm + 114) % 31) + 1];
}

/**
 * NYSE full-day closure on the New York calendar date of `now`, by the
 * exchange's standing holiday rules (a Saturday holiday is observed on
 * Friday, a Sunday one on Monday; New Year's Day on a Saturday is not
 * observed). Unscheduled closures (national mourning, emergencies) cannot be
 * known here. Returns the holiday name or null.
 */
export function nyseHoliday(now: Date): string | null {
  const { y, m, day, weekday } = zonedDate(now, NEW_YORK_TZ);
  if (weekday === 0 || weekday === 6) return null;
  const fixed = (month: number, date: number, name: string, observeSaturday = true): string | null => {
    const wd = new Date(Date.UTC(y, month - 1, date)).getUTCDay();
    if (m === month && day === date && wd >= 1 && wd <= 5) return name;
    if (observeSaturday && wd === 6 && m === month && day === date - 1) return `${name} (observed)`;
    if (wd === 0 && m === month && day === date + 1) return `${name} (observed)`;
    return null;
  };
  const [em, ed] = easterSunday(y);
  const goodFriday = new Date(Date.UTC(y, em - 1, ed - 2));
  return (
    fixed(1, 1, "New Year's Day", false) ??
    (m === 1 && day === nthWeekdayOfMonth(y, 1, 1, 3) ? "Martin Luther King Jr. Day" : null) ??
    (m === 2 && day === nthWeekdayOfMonth(y, 2, 1, 3) ? "Washington's Birthday" : null) ??
    (m === goodFriday.getUTCMonth() + 1 && day === goodFriday.getUTCDate() ? "Good Friday" : null) ??
    (m === 5 && day === lastWeekdayOfMonth(y, 5, 1) ? "Memorial Day" : null) ??
    fixed(6, 19, "Juneteenth") ??
    fixed(7, 4, "Independence Day") ??
    (m === 9 && day === nthWeekdayOfMonth(y, 9, 1, 1) ? "Labor Day" : null) ??
    (m === 11 && day === nthWeekdayOfMonth(y, 11, 4, 4) ? "Thanksgiving Day" : null) ??
    fixed(12, 25, "Christmas Day")
  );
}

/**
 * The FX week runs from Sunday 17:00 to Friday 17:00 New York time (21:00 or
 * 22:00 UTC depending on US DST). Returns the next reopen instant while the
 * market is closed, else null.
 */
export function fxWeekendReopen(now: Date): Date | null {
  const { y, m, day, weekday } = zonedDate(now, NEW_YORK_TZ);
  const fridayClose = weekday === 5 ? wallTimeToInstant(NEW_YORK_TZ, y, m, day, 17, 0) : null;
  const sundayOpen = weekday === 0 ? wallTimeToInstant(NEW_YORK_TZ, y, m, day, 17, 0) : null;
  const closed =
    weekday === 6 ||
    (fridayClose !== null && now.getTime() >= fridayClose.getTime()) ||
    (sundayOpen !== null && now.getTime() < sundayOpen.getTime());
  if (!closed) return null;
  const daysToSunday = weekday === 5 ? 2 : weekday === 6 ? 1 : 0;
  return wallTimeToInstant(NEW_YORK_TZ, y, m, day + daysToSunday, 17, 0);
}
