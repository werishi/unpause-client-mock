/**
 * Seed shape tables: one field table per declared seed type, plus the small
 * checker toolkit the tables are built from. `tests/seed-shapes.test.ts` runs
 * every seed row in `data/` through the matching table.
 *
 * Why this is a separate module and not part of the test file: `next build`
 * drops every type diagnostic in a file whose name matches `*.test.*`
 * (`runTypeCheck.js:114-121` in Next), Vitest strips types without checking
 * them, and CI runs only lint, test and build. A table inside the test file
 * would therefore never fail the build when a field is added to a type. This
 * module's name does not match that pattern, so `next build` type-checks it as
 * long as `tsconfig.json` includes it (it does through `**\/*.ts`; the test file
 * asserts that placement, because the build cannot prove it — see the alias
 * proofs below).
 *
 * How the two halves of the check split:
 * - The compiler holds every table to its declared type through `Table<T>`:
 *   a missing key or an entry looser than its field fails the build.
 * - The test holds the seed rows to the tables: a row with a wrong kind, a
 *   missing required field or an undeclared key fails the test.
 *
 * Only type imports from the repo: loading this module must not load any repo
 * module or seed JSON.
 */
import type { EnergyLevel } from "../lib/domain/energy";
import type {
  Activity,
  ActivityCategory,
  Persona,
  PersonaProfile,
  Reason,
  Source,
  Template,
  TemplateItem,
  Value,
} from "../lib/domain/types";
import type { DigestItem } from "../lib/repo/digest-repo";
import type { PersonaMediaSeed, RawCheckIn, RawLogEntry } from "../lib/repo/persona-repo";
import type { ReasonTemplateRow } from "../lib/repo/reason-repo";
import type { SafetyPlanStep } from "../lib/repo/safety-plan-repo";
import type { SwapEntry } from "../lib/repo/swap-repo";

// ─── Checker types ────────────────────────────────────────────────────────────

/**
 * A type guard for one field value. Guards are used instead of plain boolean
 * checks because type-predicate assignability is covariant: `Check<string |
 * undefined>` is rejected where `Check<string>` is expected (a looser entry for
 * a required field fails the build), while `Check<"a">` is accepted where
 * `Check<"a" | "b">` is expected (a stricter entry compiles and then fails the
 * test on real rows, which is loud).
 */
export type Check<V> = (v: unknown) => v is V;

/**
 * One guard per key of `T`, every key mandatory. `-?` makes an optional field's
 * key mandatory in the table, while `T[K]` still carries `undefined` for that
 * field, so `x?: string` demands an entry of type `Check<string | undefined>`
 * (written `optional(isString)`). `-?` strips `undefined` only from the
 * resulting property type, which is the function type `Check<…>`, not from the
 * `T[K]` inside it.
 */
export type Table<T> = { [K in keyof T]-?: Check<T[K]> };

// ─── Primitive guards ─────────────────────────────────────────────────────────

export const isString: Check<string> = (v): v is string => typeof v === "string";

/** Finite numbers only: `NaN` and `Infinity` never come from valid seed JSON. */
export const isNumber: Check<number> = (v): v is number =>
  typeof v === "number" && Number.isFinite(v);

export const isBoolean: Check<boolean> = (v): v is boolean => typeof v === "boolean";

// ─── Combinators ──────────────────────────────────────────────────────────────

/** Identity; exists so a table can say "required" explicitly where it helps reading. */
export function required<V>(c: Check<V>): Check<V> {
  return c;
}

/** Accepts an absent field (`undefined`) or a value passing `c`. */
export function optional<V>(c: Check<V>): Check<V | undefined> {
  return (v): v is V | undefined => v === undefined || c(v);
}

/** Accepts `null` or a value passing `c`. */
export function nullable<V>(c: Check<V>): Check<V | null> {
  return (v): v is V | null => v === null || c(v);
}

/** Accepts exactly the strings of an `as const` list. */
export function oneOf<const L extends readonly string[]>(list: L): Check<L[number]> {
  return (v): v is L[number] => typeof v === "string" && (list as readonly string[]).includes(v);
}

/** Accepts an array whose every element passes `c`. */
export function arrayOf<V>(c: Check<V>): Check<V[]> {
  return (v): v is V[] => Array.isArray(v) && v.every((el) => c(el));
}

/**
 * Accepts an object that passes its field table, undeclared keys included
 * (an undeclared key is a failure). Pass the type argument explicitly at call
 * sites so the result is held to the declared type, not to an inferred one.
 */
export function objectOf<T>(table: Table<T>): Check<T> {
  return (v): v is T => findProblems(table, v).length === 0;
}

/**
 * Accepts a plain object whose every value passes `c`, whatever its keys.
 * Exists for `PersonaMediaSeed.mediaMinutesByDayOffset`, whose keys are day
 * offsets such as `"-6"` that a field table cannot list.
 */
export function recordOf<V>(c: Check<V>): Check<Record<string, V>> {
  return (v): v is Record<string, V> =>
    isPlainObject(v) && Object.values(v).every((el) => c(el));
}

// ─── Row checking and reporting ───────────────────────────────────────────────

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function render(value: unknown): string {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

/**
 * Lists every way `row` breaks `table`: each field whose guard rejects its
 * value (an absent field "is missing"), then each key of the row the table
 * does not declare. The undeclared-key rule is what catches a renamed field
 * whose old name was optional. A nested failure is reported against its
 * top-level field with the offending value printed; no recursive path.
 */
export function findProblems<T>(table: Table<T>, row: unknown): string[] {
  if (!isPlainObject(row)) {
    return [`row is not an object: ${render(row)}`];
  }
  // Indexing a generic mapped type by a runtime string key needs one cast; the
  // compiler cannot relate `Table<T>` to a string-keyed record directly.
  const entries = table as unknown as Record<string, Check<unknown>>;
  const problems: string[] = [];
  for (const key of Object.keys(entries)) {
    if (entries[key](row[key])) continue;
    problems.push(
      key in row ? `field "${key}" has invalid value ${render(row[key])}` : `field "${key}" is missing`,
    );
  }
  for (const key of Object.keys(row)) {
    if (!(key in entries)) problems.push(`unexpected key "${key}"`);
  }
  return problems;
}

export function formatProblem(file: string, rowLabel: string, problem: string): string {
  return `${file}, row ${rowLabel}: ${problem}`;
}

/** The row's string `id`, or its position (`#3`) for rows without one, such as safety plan steps. */
export function rowLabel(row: unknown, index: number): string {
  return isPlainObject(row) && typeof row.id === "string" ? row.id : `#${index}`;
}

// ─── Union lists and their exhaustiveness assertions ──────────────────────────
//
// A table entry alone catches a list with an extra literal (the wider guard
// fails `Table<T>`), but a list missing a literal gives a stricter guard that
// still compiles. The equality assertions make the build fail when a union
// gains a member. They are exported only so no-unused-vars does not flag them.

type Equal<A, B> =
  (<X>() => X extends A ? 1 : 2) extends (<X>() => X extends B ? 1 : 2) ? true : false;
type Assert<T extends true> = T;

export const ENERGY_LEVELS = ["low", "medium", "high"] as const;
export type EnergyLevelsComplete = Assert<Equal<(typeof ENERGY_LEVELS)[number], EnergyLevel>>;

export const ACTIVITY_CATEGORIES = [
  "anchor",
  "movement",
  "routine",
  "mastery",
  "pleasant",
  "social",
  "media",
] as const;
export type ActivityCategoriesComplete = Assert<
  Equal<(typeof ACTIVITY_CATEGORIES)[number], ActivityCategory>
>;

export const PARTS_OF_DAY = ["morning", "afternoon", "evening", "any"] as const;
// Two assertions: TemplateItem and SwapEntry declare two inline unions that happen to match.
export type TemplatePartsOfDayComplete = Assert<
  Equal<(typeof PARTS_OF_DAY)[number], TemplateItem["partOfDay"]>
>;
export type SwapPartsOfDayComplete = Assert<
  Equal<(typeof PARTS_OF_DAY)[number], SwapEntry["partOfDay"]>
>;

export const SOURCE_STRENGTHS = ["strong", "moderate", "thin", "design-judgment"] as const;
export type SourceStrengthsComplete = Assert<
  Equal<(typeof SOURCE_STRENGTHS)[number], Source["strength"]>
>;

export const LOG_OUTCOMES = ["done", "skip"] as const;
export type LogOutcomesComplete = Assert<
  Equal<(typeof LOG_OUTCOMES)[number], RawLogEntry["outcome"]>
>;

export const LOG_VERSIONS = ["full", "twoMinute"] as const;
export type LogVersionsComplete = Assert<
  Equal<(typeof LOG_VERSIONS)[number], NonNullable<RawLogEntry["version"]>>
>;

// ─── Alias proofs ─────────────────────────────────────────────────────────────
//
// What these prove: only that the `Table<T>` alias rejects a table that omits a
// key and an entry looser than its field. What they do NOT prove: that the
// build reads this module. Next filters every diagnostic of a file it ignores,
// the unused-directive error included, and a module excluded in tsconfig.json
// is never checked at all, so a green build is no evidence either way. That
// case is guarded by the placement assertion in tests/seed-shapes.test.ts.

// @ts-expect-error alias must reject a table that omits key b
export const proofOmittedKey: Table<{ a: string; b: number }> = { a: isString };
// @ts-expect-error alias must reject an entry looser than its field
export const proofLooserEntry: Table<{ a: string; b: number }> = { a: isString, b: optional(isNumber) };

// ─── Tables ───────────────────────────────────────────────────────────────────
//
// Each table carries an explicit `Table<DeclaredType>` annotation and mirrors
// its interface field by field. Never loosen an entry to make a seed row pass:
// the type is what the readers were written against, so a disagreeing row is a
// data finding, not a table fix.

/** `data/activities.json`. `Activity` extends `Task`, so the Task fields are here too. */
export const activityTable: Table<Activity> = {
  id: isString,
  title: isString,
  cue: isString,
  twoMinuteVersion: isString,
  energyRequired: oneOf(ENERGY_LEVELS),
  minutes: isNumber,
  category: oneOf(ACTIVITY_CATEGORIES),
  valueIds: arrayOf(isString),
  strenuous: isBoolean,
  sourceIds: arrayOf(isString),
  starters: optional(arrayOf(isString)),
};

// Nested persona shapes, derived from Persona so they cannot drift from it.
type PersonaBuddy = NonNullable<Persona["buddy"]>;
type PersonaTherapist = NonNullable<Persona["therapist"]>;
type PersonaDayActivity = NonNullable<Persona["sharedActivities"]>[number];
type PersonaSharing = NonNullable<Persona["sharing"]>;

export const personaProfileTable: Table<PersonaProfile> = {
  stage: isString,
  tryThis: isString,
};

export const buddyTable: Table<PersonaBuddy> = { name: isString };

export const therapistTable: Table<PersonaTherapist> = { name: isString };

/** Serves both `sharedActivities` and `homework`: their element types are the same shape. */
export const dayActivityTable: Table<PersonaDayActivity> = {
  activityId: isString,
  dayOffset: isNumber,
};

/**
 * `Partial<Record<ShareType, boolean>>`: the compiler forces one entry per
 * share type in `SHARE_TYPES`, so no second runtime list is needed.
 */
export const sharingTable: Table<PersonaSharing> = {
  moodRatings: optional(isBoolean),
  activityLog: optional(isBoolean),
  weekSummary: optional(isBoolean),
  safetyPlan: optional(isBoolean),
};

/** `data/personas.json`. A persona may omit every optional key (`per-new` has no profile). */
export const personaTable: Table<Persona> = {
  id: isString,
  displayName: isString,
  blurb: isString,
  wakeTime: isString,
  reasonIds: arrayOf(isString),
  templateIds: arrayOf(isString),
  valueIds: arrayOf(isString),
  profile: optional(objectOf<PersonaProfile>(personaProfileTable)),
  buddy: optional(objectOf<PersonaBuddy>(buddyTable)),
  sharedActivities: optional(arrayOf(objectOf<PersonaDayActivity>(dayActivityTable))),
  therapist: optional(objectOf<PersonaTherapist>(therapistTable)),
  sharing: optional(objectOf<PersonaSharing>(sharingTable)),
  homework: optional(arrayOf(objectOf<PersonaDayActivity>(dayActivityTable))),
};

/** `data/persona-checkins.json`. */
export const checkInTable: Table<RawCheckIn> = {
  id: isString,
  personaId: isString,
  dayOffset: isNumber,
  energy: oneOf(ENERGY_LEVELS),
};

/** `data/persona-log.json`. Skip rows hold `null` moods, which the type allows. */
export const logEntryTable: Table<RawLogEntry> = {
  id: isString,
  personaId: isString,
  activityId: isString,
  templateId: isString,
  dayOffset: isNumber,
  outcome: oneOf(LOG_OUTCOMES),
  version: optional(oneOf(LOG_VERSIONS)),
  moodBefore: optional(nullable(isNumber)),
  moodAfter: optional(nullable(isNumber)),
};

/** `data/swaps.json`. */
export const swapTable: Table<SwapEntry> = {
  id: isString,
  activityId: isString,
  partOfDay: oneOf(PARTS_OF_DAY),
};

/** `data/digest-items.json`. */
export const digestItemTable: Table<DigestItem> = {
  id: isString,
  title: isString,
  source: isString,
  tags: arrayOf(isString),
  minutesToRead: isNumber,
};

/** `data/reasons.json`. */
export const reasonTable: Table<Reason> = {
  id: isString,
  label: isString,
  helper: isString,
  sortOrder: isNumber,
  supportPointer: isBoolean,
};

/** `data/reason-templates.json`. */
export const reasonTemplateTable: Table<ReasonTemplateRow> = {
  reasonId: isString,
  templateId: isString,
  rank: isNumber,
};

/** `data/templates.json`. Most rows hold `nextTemplateId: null` (end of a ladder). */
export const templateTable: Table<Template> = {
  id: isString,
  title: isString,
  summary: isString,
  level: isNumber,
  nextTemplateId: optional(nullable(isString)),
  sourceIds: arrayOf(isString),
};

/** `data/template-items.json`. */
export const templateItemTable: Table<TemplateItem> = {
  id: isString,
  activityId: isString,
  templateId: isString,
  timesPerWeek: isNumber,
  partOfDay: oneOf(PARTS_OF_DAY),
};

/** `data/values.json`. */
export const valueTable: Table<Value> = {
  id: isString,
  label: isString,
  emoji: isString,
};

/** `data/sources.json`. */
export const sourceTable: Table<Source> = {
  id: isString,
  citation: isString,
  url: isString,
  strength: oneOf(SOURCE_STRENGTHS),
  note: optional(isString),
};

/** The seeded safety plan steps; rows carry no id, so `rowLabel` falls back to `#index`. */
export const safetyPlanStepTable: Table<SafetyPlanStep> = {
  title: isString,
  prompt: isString,
  entries: arrayOf(isString),
};

/** The per-persona media seed; `mediaMinutesByDayOffset` keys are day offsets such as `"-6"`. */
export const personaMediaTable: Table<PersonaMediaSeed> = {
  interests: arrayOf(isString),
  digestTimes: arrayOf(isString),
  estimateMinutes: isNumber,
  budgetMinutes: isNumber,
  mediaMinutesByDayOffset: recordOf(isNumber),
};
