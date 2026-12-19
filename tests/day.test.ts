import { describe, it, expect } from "vitest";
import {
  daysBetween,
  isWelcomeBackDue,
  localDateString,
  latestDate,
  isMonday,
  isFirstOfMonth,
  formatDayLabel,
  addDays,
  dayNumber,
  recentDays,
} from "../lib/domain/day";

describe("daysBetween", () => {
  it("crosses a month boundary", () => {
    expect(daysBetween("2025-01-28", "2025-02-03")).toBe(6);
  });

  it("crosses a year boundary", () => {
    expect(daysBetween("2024-12-30", "2025-01-02")).toBe(3);
  });

  it("same date returns 0", () => {
    expect(daysBetween("2025-06-01", "2025-06-01")).toBe(0);
  });

  it("is order-independent", () => {
    // reversed argument order must return the same non-negative value
    expect(daysBetween("2025-02-03", "2025-01-28")).toBe(6);
  });
});

describe("isWelcomeBackDue", () => {
  it("returns false when the gap has not been reached (3 days, threshold 4)", () => {
    // daysBetween("2025-06-01", "2025-06-04") === 3, which is < 4
    expect(isWelcomeBackDue("2025-06-01", "2025-06-04", 4)).toBe(false);
  });

  it("returns true when the gap is exactly met (4 days, threshold 4)", () => {
    // daysBetween("2025-06-01", "2025-06-05") === 4, which is >= 4
    expect(isWelcomeBackDue("2025-06-01", "2025-06-05", 4)).toBe(true);
  });

  it("returns false when lastOpened is null", () => {
    expect(isWelcomeBackDue(null, "2025-06-10", 4)).toBe(false);
  });
});

describe("localDateString", () => {
  it("returns the local calendar date for a time just after local midnight", () => {
    // new Date(2025, 5, 15, 0, 1) is 2025-06-15 at 00:01 local time.
    // toISOString() would return the previous UTC date (2025-06-14) in any
    // timezone east of UTC+00:01 — the bug this helper exists to prevent.
    // In the node test environment the timezone is UTC, so toISOString() and
    // localDateString happen to agree here; the test still documents the
    // contract and guards against regressions if the runner timezone is set.
    const d = new Date(2025, 5, 15, 0, 1); // month is 0-indexed
    expect(localDateString(d)).toBe("2025-06-15");
  });
});

describe("latestDate", () => {
  it("returns null for an empty array", () => {
    expect(latestDate([])).toBeNull();
  });

  it("returns the single element for a one-element array", () => {
    expect(latestDate(["2025-04-20"])).toBe("2025-04-20");
  });

  it("returns the latest date from a multi-element array", () => {
    expect(
      latestDate(["2025-01-10", "2025-03-01", "2025-02-15"])
    ).toBe("2025-03-01");
  });
});

describe("isMonday", () => {
  it("returns true for 2026-10-19 (Monday — the look-back test anchor date)", () => {
    expect(isMonday("2026-10-19")).toBe(true);
  });

  it("returns false for 2026-10-20 (Tuesday)", () => {
    expect(isMonday("2026-10-20")).toBe(false);
  });

  it("returns false for 2026-10-18 (Sunday)", () => {
    expect(isMonday("2026-10-18")).toBe(false);
  });
});

describe("isFirstOfMonth", () => {
  it("returns true for 2026-10-01", () => {
    expect(isFirstOfMonth("2026-10-01")).toBe(true);
  });

  it("returns false for 2026-10-02", () => {
    expect(isFirstOfMonth("2026-10-02")).toBe(false);
  });

  it("returns false for 2026-09-30 (last day of previous month)", () => {
    expect(isFirstOfMonth("2026-09-30")).toBe(false);
  });
});

// October and January only: newer ICU builds abbreviate September as "Sept"
// in en-GB, so a September case would make the result depend on the Node version.
describe("formatDayLabel", () => {
  it("formats 2026-10-20 as 20 Oct 2026", () => {
    expect(formatDayLabel("2026-10-20")).toBe("20 Oct 2026");
  });

  it("formats a single-digit day without padding (2026-01-05 -> 5 Jan 2026)", () => {
    expect(formatDayLabel("2026-01-05")).toBe("5 Jan 2026");
  });
});

describe("addDays", () => {
  it("crosses a month boundary forward (2026-01-31 + 1)", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
  });

  it("crosses a year boundary forward (2025-12-31 + 1)", () => {
    expect(addDays("2025-12-31", 1)).toBe("2026-01-01");
  });

  it("crosses a year boundary backward (2026-01-01 - 1)", () => {
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("reaches the leap day in a leap year (2024-02-28 + 1)", () => {
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
  });

  it("leaves the leap day for March (2024-02-29 + 1)", () => {
    expect(addDays("2024-02-29", 1)).toBe("2024-03-01");
  });

  it("skips from 28 February to March in a non-leap year (2025-02-28 + 1)", () => {
    expect(addDays("2025-02-28", 1)).toBe("2025-03-01");
  });

  it("returns the same date for offset 0", () => {
    expect(addDays("2026-06-15", 0)).toBe("2026-06-15");
  });

  it("is unaffected by the 2026 European spring-forward date (2026-03-29)", () => {
    expect(addDays("2026-03-29", 1)).toBe("2026-03-30");
    expect(addDays("2026-03-29", -1)).toBe("2026-03-28");
  });

  it("is unaffected by the 2026 European fall-back date (2026-10-25)", () => {
    expect(addDays("2026-10-25", 1)).toBe("2026-10-26");
    expect(addDays("2026-10-25", -1)).toBe("2026-10-24");
  });

  // Copied, not moved, from tests/planner.test.ts while planner.ts still
  // exports its own addDays.
  it("UTC safety across DST boundary", () => {
    // 2024-03-10 crosses the US spring-forward DST boundary. A wall-clock
    // implementation would lose the "missing hour" and return '2024-03-10'.
    expect(addDays("2024-03-10", 1)).toBe("2024-03-11");
  });
});

describe("dayNumber", () => {
  it("returns 0 for the epoch day 1970-01-01", () => {
    expect(dayNumber("1970-01-01")).toBe(0);
  });

  it("returns 20089 for 2025-01-01", () => {
    expect(dayNumber("2025-01-01")).toBe(20089);
  });

  it.each([
    "2026-01-31",
    "2025-12-31",
    "2024-02-28",
    "2024-02-29",
    "2026-03-29",
    "2026-10-25",
  ])("advances by exactly 1 across addDays(%s, 1)", (d) => {
    expect(dayNumber(addDays(d, 1))).toBe(dayNumber(d) + 1);
  });
});

describe("recentDays", () => {
  it("returns the last 7 days newest first, crossing into February", () => {
    expect(recentDays("2026-03-02", 7)).toEqual([
      "2026-03-02",
      "2026-03-01",
      "2026-02-28",
      "2026-02-27",
      "2026-02-26",
      "2026-02-25",
      "2026-02-24",
    ]);
  });

  it("returns an empty array for count 0", () => {
    expect(recentDays("2026-03-02", 0)).toEqual([]);
  });

  it("returns only today for count 1", () => {
    expect(recentDays("2026-03-02", 1)).toEqual(["2026-03-02"]);
  });
});
