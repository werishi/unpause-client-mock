import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { upcomingSharedActivities, weekdayName } from "../lib/domain/buddy-today";
import { localDateString } from "../lib/domain/day";
import { eligibleDays } from "../lib/domain/buddy";

// The bug only shows between local midnight and UTC midnight in a zone east of
// UTC, so the suite sets that zone itself. Node re-reads process.env.TZ on
// assignment; a runner that ignored it would fail the guard test below, which
// must stay a hard failure: a test silently running in UTC proves nothing.
describe("buddy pages use the local date", () => {
  let savedTz: string | undefined;
  let now: Date;

  beforeAll(() => {
    savedTz = process.env.TZ;
    process.env.TZ = "Europe/Berlin";
    // 00:30 on 15 January in Berlin (UTC+1) is 23:30 UTC on 14 January.
    now = new Date(2026, 0, 15, 0, 30);
  });

  afterAll(() => {
    if (savedTz === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = savedTz;
    }
  });

  it("runs at 00:30 Berlin, where the UTC date is still the previous day", () => {
    expect(now.toISOString().slice(0, 10)).toBe("2026-01-14");
    expect(localDateString(now)).toBe("2026-01-15");
  });

  it("drops an activity dated yesterday and keeps one dated the day after tomorrow", () => {
    const items = [
      { id: "past", date: "2026-01-14" },
      { id: "future", date: "2026-01-16" },
    ];
    expect(upcomingSharedActivities(items, now).map((i) => i.id)).toEqual(["future"]);
  });

  it("keeps an activity dated today as upcoming", () => {
    const items = [{ id: "today", date: "2026-01-15" }];
    expect(upcomingSharedActivities(items, now).map((i) => i.id)).toEqual(["today"]);
  });

  it("offers six share days starting the day after the local today", () => {
    const chips = eligibleDays(localDateString(now));
    expect(chips).toHaveLength(6);
    expect(chips[0].date).toBe("2026-01-16");
  });

  it("names the weekday of a date string the same east and west of UTC", () => {
    expect(weekdayName("2026-01-15")).toBe("Thursday");
    process.env.TZ = "America/Los_Angeles";
    try {
      // new Date("2026-01-15") would be UTC midnight, i.e. Wednesday evening here.
      expect(weekdayName("2026-01-15")).toBe("Thursday");
    } finally {
      process.env.TZ = "Europe/Berlin";
    }
  });
});
