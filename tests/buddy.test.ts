import { describe, it, expect } from "vitest";
import { eligibleDays } from "../lib/domain/buddy";

// Pins the full result of eligibleDays (dates and weekday labels) so a later
// rewrite onto the shared day helpers cannot change it unnoticed. No TZ is
// forced: the dates are built from a local-constructor Date and come out the
// same in every zone, so the assertions hold wherever the suite runs.
describe("eligibleDays", () => {
  it("offers the six days after today with their weekday labels", () => {
    // 2026-12-10 is a Thursday.
    expect(eligibleDays("2026-12-10")).toEqual([
      { date: "2026-12-11", label: "Fri" },
      { date: "2026-12-12", label: "Sat" },
      { date: "2026-12-13", label: "Sun" },
      { date: "2026-12-14", label: "Mon" },
      { date: "2026-12-15", label: "Tue" },
      { date: "2026-12-16", label: "Wed" },
    ]);
  });

  it("crosses a month and year end", () => {
    expect(eligibleDays("2026-12-29")).toEqual([
      { date: "2026-12-30", label: "Wed" },
      { date: "2026-12-31", label: "Thu" },
      { date: "2027-01-01", label: "Fri" },
      { date: "2027-01-02", label: "Sat" },
      { date: "2027-01-03", label: "Sun" },
      { date: "2027-01-04", label: "Mon" },
    ]);
  });
});
