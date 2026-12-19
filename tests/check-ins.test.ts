import { describe, it, expect } from "vitest";
import { energyPerDay } from "../lib/domain/check-ins";
import type { CheckIn } from "../lib/domain/types";

function row(date: string, energy: CheckIn["energy"]): CheckIn {
  return { date, energy };
}

describe("energyPerDay", () => {
  it("returns [] for an empty history", () => {
    expect(energyPerDay([])).toEqual([]);
  });

  it("returns one row per date unchanged and sorted ascending when every date occurs once", () => {
    const input = [
      row("2026-03-01", "low"),
      row("2026-03-02", "medium"),
      row("2026-03-03", "high"),
    ];
    expect(energyPerDay(input)).toEqual([
      { date: "2026-03-01", energy: "low" },
      { date: "2026-03-02", energy: "medium" },
      { date: "2026-03-03", energy: "high" },
    ]);
  });

  it("counts two check-ins on one day as one day, the later answer winning", () => {
    const input = [
      row("2026-03-01", "medium"),
      row("2026-03-02", "low"),
      row("2026-03-02", "high"),
    ];
    const result = energyPerDay(input);
    expect(result).toEqual([
      { date: "2026-03-01", energy: "medium" },
      { date: "2026-03-02", energy: "high" },
    ]);
    expect(result.length).toBe(new Set(input.map((c) => c.date)).size);

    const withThird = [...input, row("2026-03-02", "medium")];
    expect(energyPerDay(withThird)).toEqual([
      { date: "2026-03-01", energy: "medium" },
      { date: "2026-03-02", energy: "medium" },
    ]);
  });

  it("lets a live answer override a seeded day-0 row and copies only date and energy", () => {
    const seeded = {
      ...row("2026-03-05", "low"),
      id: "chk-x",
      personaId: "per-x",
    } as CheckIn;
    const live = row("2026-03-05", "high");

    const result = energyPerDay([seeded, live]);
    expect(result).toEqual([{ date: "2026-03-05", energy: "high" }]);
    expect(Object.keys(result[0]).sort()).toEqual(["date", "energy"]);

    const seededOnly = energyPerDay([seeded]);
    expect(seededOnly).toEqual([{ date: "2026-03-05", energy: "low" }]);
    expect(Object.keys(seededOnly[0]).sort()).toEqual(["date", "energy"]);
  });

  it("resolves each date to its later row in array order, not the higher level or the first row", () => {
    const input = [
      row("2026-03-10", "high"),
      row("2026-03-08", "medium"),
      row("2026-03-09", "low"),
      row("2026-03-10", "low"),
      row("2026-03-08", "high"),
      row("2026-03-07", "medium"),
    ];
    expect(energyPerDay(input)).toEqual([
      { date: "2026-03-07", energy: "medium" },
      { date: "2026-03-08", energy: "high" },
      { date: "2026-03-09", energy: "low" },
      { date: "2026-03-10", energy: "low" },
    ]);
  });

  it("does not mutate the input and returns new objects", () => {
    const input = [
      row("2026-03-12", "high"),
      row("2026-03-11", "low"),
      row("2026-03-12", "medium"),
    ];
    const before = structuredClone(input);

    const result = energyPerDay(input);

    expect(input).toEqual(before);
    expect(result).toEqual([
      { date: "2026-03-11", energy: "low" },
      { date: "2026-03-12", energy: "medium" },
    ]);
    expect(result[0]).not.toBe(input[1]);
    expect(result[1]).not.toBe(input[2]);
    expect(result).not.toBe(input);
  });
});
