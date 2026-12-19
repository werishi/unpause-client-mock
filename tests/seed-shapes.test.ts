/**
 * Seed shape sweep: every row of all 14 `data/*.json` seed files is checked at
 * runtime against the field table its declared type owns in
 * `./seed-shape-tables`. The tables module is the type-level half (it is a
 * non-test file, so `next build` type-checks it against the declared types);
 * this file is the runtime half. Being a `*.test.ts` file, `next build` ignores
 * type errors here, so nothing in this file carries a type-level guarantee —
 * only the runtime assertions below.
 *
 * The fixture cases exist because a checker that accepts everything would keep
 * the sweep green and prove nothing: each failure kind is shown to be rejected
 * by a row written inside this file. No fixture is ever written into `data/`.
 */
import { describe, it, expect } from "vitest";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import {
  type Table,
  isString,
  isNumber,
  optional,
  nullable,
  oneOf,
  objectOf,
  recordOf,
  findProblems,
  formatProblem,
  rowLabel,
  activityTable,
  personaTable,
  checkInTable,
  logEntryTable,
  swapTable,
  digestItemTable,
  reasonTable,
  reasonTemplateTable,
  templateTable,
  templateItemTable,
  valueTable,
  sourceTable,
  safetyPlanStepTable,
  personaMediaTable,
} from "./seed-shape-tables";
import activities from "../data/activities.json";
import templates from "../data/templates.json";
import templateItems from "../data/template-items.json";
import reasonTemplates from "../data/reason-templates.json";
import reasons from "../data/reasons.json";
import values from "../data/values.json";
import sources from "../data/sources.json";
import personas from "../data/personas.json";
import personaCheckins from "../data/persona-checkins.json";
import personaLog from "../data/persona-log.json";
import digestItems from "../data/digest-items.json";
import swaps from "../data/swaps.json";
import personaMedia from "../data/persona-media.json";
import safetyPlan from "../data/safety-plan.json";

function isObject(v: unknown): boolean {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

// ─── Seed sweep ───────────────────────────────────────────────────────────────

/** One array seed file: its repo-relative name, its imported content and the table of its row type. */
type SeedCase = { file: string; rows: unknown; table: Table<unknown> };

const arrayCases: SeedCase[] = [
  { file: "data/activities.json", rows: activities, table: activityTable },
  { file: "data/templates.json", rows: templates, table: templateTable },
  { file: "data/template-items.json", rows: templateItems, table: templateItemTable },
  { file: "data/reason-templates.json", rows: reasonTemplates, table: reasonTemplateTable },
  { file: "data/reasons.json", rows: reasons, table: reasonTable },
  { file: "data/values.json", rows: values, table: valueTable },
  { file: "data/sources.json", rows: sources, table: sourceTable },
  { file: "data/personas.json", rows: personas, table: personaTable },
  { file: "data/persona-checkins.json", rows: personaCheckins, table: checkInTable },
  { file: "data/persona-log.json", rows: personaLog, table: logEntryTable },
  { file: "data/digest-items.json", rows: digestItems, table: digestItemTable },
  { file: "data/swaps.json", rows: swaps, table: swapTable },
  // Safety plan steps carry no id, so rowLabel falls back to the index (`#3`).
  { file: "data/safety-plan.json", rows: safetyPlan, table: safetyPlanStepTable },
];

describe("seed files match their declared shapes", () => {
  it.each(arrayCases)("$file", ({ file, rows, table }) => {
    if (!Array.isArray(rows)) {
      expect([formatProblem(file, "(top level)", "file is not an array")]).toEqual([]);
      return;
    }
    // An empty or wrongly imported file would otherwise pass trivially.
    expect(rows.length).toBeGreaterThan(0);
    const failures = rows.flatMap((row, i) =>
      findProblems(table, row).map((p) => formatProblem(file, rowLabel(row, i), p)),
    );
    expect(failures).toEqual([]);
  });

  it("data/persona-media.json", () => {
    const file = "data/persona-media.json";
    // A top-level object keyed by persona id, not an array.
    expect(isObject(personaMedia)).toBe(true);
    const entries = Object.entries(personaMedia);
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.filter(([, value]) => !isObject(value)).map(([key]) => key)).toEqual([]);
    const failures = entries.flatMap(([key, value]) =>
      findProblems(personaMediaTable, value).map((p) => formatProblem(file, key, p)),
    );
    expect(failures).toEqual([]);
  });
});

// ─── The checker's own cases ──────────────────────────────────────────────────

/** Placeholder row type covering each guard kind: string, number, union, nullable, optional. */
type Fixture = {
  name: string;
  count: number;
  mood: "calm" | "busy";
  note: string | null;
  tag?: string;
};

const fixtureTable: Table<Fixture> = {
  name: isString,
  count: isNumber,
  mood: oneOf(["calm", "busy"] as const),
  note: nullable(isString),
  tag: optional(isString),
};

const validRow: Fixture = { name: "placeholder", count: 3, mood: "calm", note: "a note", tag: "t" };

describe("findProblems rejects each failure kind", () => {
  it("a required field that is absent", () => {
    const problems = findProblems(fixtureTable, { count: 3, mood: "calm", note: "a note", tag: "t" });
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join()).toContain("name");
  });

  it("an undeclared extra key", () => {
    const problems = findProblems(fixtureTable, { ...validRow, extra: 1 });
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join()).toContain("extra");
  });

  it("a misspelled union value", () => {
    const problems = findProblems(fixtureTable, { ...validRow, mood: "clam" });
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join()).toContain("mood");
  });

  it("a string where a number is declared", () => {
    const problems = findProblems(fixtureTable, { ...validRow, count: "3" });
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join()).toContain("count");
  });

  it("null where the type does not allow it", () => {
    const problems = findProblems(fixtureTable, { ...validRow, count: null });
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join()).toContain("count");
  });
});

describe("findProblems accepts valid rows", () => {
  it("a fully valid row", () => {
    expect(findProblems(fixtureTable, validRow)).toEqual([]);
  });

  it("a row that omits the optional field", () => {
    expect(findProblems(fixtureTable, { name: "placeholder", count: 3, mood: "calm", note: "a note" })).toEqual([]);
  });

  it("a row holding null in the nullable field", () => {
    expect(findProblems(fixtureTable, { ...validRow, note: null })).toEqual([]);
  });
});

describe("recordOf and objectOf", () => {
  it("recordOf checks every value whatever its keys", () => {
    const minutes = recordOf(isNumber);
    expect(minutes({ "-6": 120, "0": 5 })).toBe(true);
    expect(minutes({ "0": "5" })).toBe(false);
  });

  it("objectOf rejects an undeclared key, recordOf does not apply that rule", () => {
    expect(objectOf<Fixture>(fixtureTable)({ ...validRow, extra: 1 })).toBe(false);
    expect(recordOf(isNumber)({ anyKey: 1, otherKey: 2 })).toBe(true);
  });
});

describe("formatProblem", () => {
  it("names the file, the row id and the field", () => {
    const message = formatProblem("data/x.json", "act-1", 'field "category" has invalid value "x"');
    expect(message).toContain("data/x.json");
    expect(message).toContain("act-1");
    expect(message).toContain("category");
  });
});

// ─── Tables module placement ──────────────────────────────────────────────────
//
// Failing this block means `tests/seed-shape-tables.ts` is no longer
// type-checked by `next build`: a field added to a declared seed type would no
// longer fail the build, and the tables would silently stop guarding the seed.
// The fix is to restore the module's file name, location or tsconfig entry —
// never to loosen this test.

describe("tables module placement", () => {
  // Restated verbatim from node_modules/next/dist/lib/typescript/runTypeCheck.js:114-121,
  // the filter `next build` applies to type-check diagnostics.
  const ignoreRegex = [
    // matches **/__(tests|mocks)__/**
    /[\\/]__(?:tests|mocks)__[\\/]/,
    // matches **/*.(spec|test).*
    /(?<=[\\/.])(?:spec|test)\.[^\\/]+$/,
  ];
  const regexIgnoredFile = new RegExp(ignoreRegex.map((r) => r.source).join("|"));

  it("the restated Next ignore pattern behaves like Next's", () => {
    expect(regexIgnoredFile.test("tests/seed-shapes.test.ts")).toBe(true);
    expect(regexIgnoredFile.test("tests/__tests__/x.ts")).toBe(true);
    expect(regexIgnoredFile.test("tests/banned-words.ts")).toBe(false);
  });

  it("the tables module is not ignored by next build's type check", () => {
    expect(regexIgnoredFile.test("tests/seed-shape-tables.ts")).toBe(false);
  });

  it("tsconfig.json includes the tables module and does not exclude it", () => {
    // Resolved from this file because the cwd of a Vitest run is not guaranteed.
    const path = fileURLToPath(new URL("../tsconfig.json", import.meta.url));
    // ts.readConfigFile, not JSON.parse: a tsconfig may legally hold comments and trailing commas.
    const result = ts.readConfigFile(path, ts.sys.readFile);
    expect(result.error).toBeUndefined();
    const include: string[] = result.config?.include ?? [];
    const exclude: string[] = result.config?.exclude ?? [];
    expect(include).toContain("**/*.ts");
    const excluding = exclude.filter((entry) => {
      const e = entry.replace(/^\.\//, "");
      return e === "tests" || e.startsWith("tests/") || e.includes("seed-shape-tables") || e === "**/*.ts";
    });
    expect(excluding).toEqual([]);
  });
});
