/**
 * Market sessions, NYSE holidays and the FX weekend. These lock the UTC bucket
 * boundaries and the label vocabulary, which callers may store.
 */
import { describe, it, expect } from "vitest";
import {
  marketSessionIdFromUtcHour,
  marketSessionId,
  marketSessionLabel,
  nyseHoliday,
  fxWeekendReopen,
  SESSION_LABELS,
  SESSION_UTC_WINDOWS,
  type MarketSessionId,
} from "../src/sessions.js";

describe("marketSessionIdFromUtcHour", () => {
  it("maps every boundary hour to its session", () => {
    expect(marketSessionIdFromUtcHour(0)).toBe("asian");
    expect(marketSessionIdFromUtcHour(6)).toBe("asian");
    expect(marketSessionIdFromUtcHour(7)).toBe("london");
    expect(marketSessionIdFromUtcHour(11)).toBe("london");
    expect(marketSessionIdFromUtcHour(12)).toBe("new_york");
    expect(marketSessionIdFromUtcHour(16)).toBe("new_york");
    expect(marketSessionIdFromUtcHour(17)).toBe("late_ny");
    expect(marketSessionIdFromUtcHour(20)).toBe("late_ny");
    expect(marketSessionIdFromUtcHour(21)).toBe("off_hours");
    expect(marketSessionIdFromUtcHour(23)).toBe("off_hours");
  });

  it("covers all 24 hours with a real session (no catch-all gap)", () => {
    for (let h = 0; h < 24; h++) {
      expect(SESSION_LABELS[marketSessionIdFromUtcHour(h)]).toBeTruthy();
    }
  });
});

describe("marketSessionId", () => {
  it("derives from the UTC hour only, not a local wall clock", () => {
    // Same UTC hour on both sides of the European DST switch (Mar 29 2026):
    // 08:00 UTC is 09:00 CET in winter and 10:00 CEST in summer, yet both are
    // London.
    expect(marketSessionId(new Date("2026-03-28T08:00:00Z"))).toBe("london");
    expect(marketSessionId(new Date("2026-03-30T08:00:00Z"))).toBe("london");
  });

  it("buckets a late-evening UTC instant as off-hours", () => {
    expect(marketSessionId(new Date("2026-06-06T22:15:00Z"))).toBe("off_hours");
  });
});

describe("SESSION_LABELS", () => {
  it("covers every MarketSessionId", () => {
    const ids: MarketSessionId[] = ["asian", "london", "new_york", "late_ny", "off_hours"];
    for (const id of ids) {
      expect(typeof SESSION_LABELS[id]).toBe("string");
      expect(SESSION_LABELS[id].length).toBeGreaterThan(0);
    }
    expect(Object.keys(SESSION_LABELS).sort()).toEqual([...ids].sort());
  });

  it("keeps the stable English session names", () => {
    expect(SESSION_LABELS.london).toBe("London");
    expect(SESSION_LABELS.new_york).toBe("New York");
    expect(SESSION_LABELS.asian).toBe("Asian");
  });
});

describe("marketSessionLabel", () => {
  it("labels 08:00 UTC as London", () => {
    expect(marketSessionLabel(new Date("2026-06-06T08:00:00Z"))).toBe("London");
  });

  it("labels a 13:00 UTC trade New York", () => {
    expect(marketSessionLabel(new Date("2026-06-06T13:00:00Z"))).toBe("New York");
  });
});

describe("SESSION_UTC_WINDOWS", () => {
  it("windows agree with marketSessionIdFromUtcHour for every hour", () => {
    for (let h = 0; h < 24; h++) {
      const id = marketSessionIdFromUtcHour(h);
      const w = SESSION_UTC_WINDOWS[id];
      expect(h >= w.start && h < w.end).toBe(true);
    }
  });
});

describe("nyseHoliday", () => {
  const at = (ymd: string) => new Date(`${ymd}T15:00:00Z`);
  it("matches the published NYSE full-day closures for 2026 and 2027", () => {
    const published = [
      "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19",
      "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
      "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18",
      "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
    ];
    for (const d of published) expect(nyseHoliday(at(d)), d).not.toBeNull();
    // Every other weekday of both years is a trading day.
    const set = new Set(published);
    for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2028, 0, 1); t += 86_400_000) {
      const d = new Date(t);
      const ymd = d.toISOString().slice(0, 10);
      const wd = d.getUTCDay();
      if (wd === 0 || wd === 6 || set.has(ymd)) continue;
      expect(nyseHoliday(at(ymd)), ymd).toBeNull();
    }
  });

  it("finds Good Friday via the Easter rule in later years", () => {
    for (const d of ["2028-04-14", "2029-03-30", "2030-04-19", "2031-04-11", "2032-03-26", "2033-04-15", "2034-04-07", "2035-03-23"]) {
      expect(nyseHoliday(at(d)), d).toBe("Good Friday");
    }
  });

  it("observes a Sunday New Year's Day on the Monday after", () => {
    expect(nyseHoliday(at("2023-01-02"))).toBe("New Year's Day (observed)");
    expect(nyseHoliday(at("2034-01-02"))).toBe("New Year's Day (observed)");
  });

  it("does not observe a Saturday New Year's Day on the Friday before", () => {
    expect(nyseHoliday(at("2021-12-31"))).toBeNull(); // 2022-01-01 was a Saturday
    expect(nyseHoliday(at("2026-12-24"))).toBeNull(); // early close, not a full closure
  });
});

describe("fxWeekendReopen", () => {
  it("closes Friday 17:00 New York and reopens Sunday 17:00 New York (EDT)", () => {
    expect(fxWeekendReopen(new Date("2026-09-25T20:59:00Z"))).toBeNull();
    expect(fxWeekendReopen(new Date("2026-09-25T21:00:00Z"))?.toISOString()).toBe("2026-09-27T21:00:00.000Z");
    expect(fxWeekendReopen(new Date("2026-09-27T20:59:00Z"))?.toISOString()).toBe("2026-09-27T21:00:00.000Z");
    expect(fxWeekendReopen(new Date("2026-09-27T21:00:00Z"))).toBeNull();
  });

  it("handles the Sundays when the US clocks change", () => {
    // Closed on Friday under EST, reopens on the Sunday already under EDT.
    expect(fxWeekendReopen(new Date("2026-03-06T22:00:00Z"))?.toISOString()).toBe("2026-03-08T21:00:00.000Z");
    // Closed on Friday under EDT, reopens on the Sunday already under EST.
    expect(fxWeekendReopen(new Date("2026-10-30T21:00:00Z"))?.toISOString()).toBe("2026-11-01T22:00:00.000Z");
  });

  it("follows US standard time in winter (22:00 UTC)", () => {
    expect(fxWeekendReopen(new Date("2026-12-04T21:30:00Z"))).toBeNull();
    expect(fxWeekendReopen(new Date("2026-12-04T22:00:00Z"))?.toISOString()).toBe("2026-12-06T22:00:00.000Z");
  });
});
