/**
 * Data-access layer for evidence sources.
 *
 * This is the only permitted importer of `@/data/sources.json` outside
 * `tests/`: `eslint.config.mjs` exempts `tests/**` from the `data/` import ban,
 * and `tests/data-integrity.test.ts` uses that exemption to read the rows
 * directly. Pages and feature modules must use this module as their single
 * import path; importing from `@/data` or relative `data/` paths is banned by
 * the project ESLint rule.
 *
 * The module has no consumer yet: no page or component imports it, and sources
 * are referenced only by id, from the `sourceIds` lists of activities and
 * templates.
 *
 * Two tests read the sources. `tests/seed-shapes.test.ts` checks the field
 * shape of every row (required fields, undeclared keys, `strength` values), and
 * `tests/data-integrity.test.ts` checks the link form, the citation and the
 * uniqueness of every row, offline. Neither checks that a link resolves or
 * names the right article.
 *
 * The first feature that shows a source therefore owns two things before it
 * ships: verifying every row that carries a `note` (today four rows whose DOI
 * was given from memory), or leaving those rows out of what it shows, and
 * deciding how a source is presented to the person.
 *
 * Sources are intentionally kept in a separate file from `value-repo.ts`
 * because each serves a different caller; a future slice that adds filtering or
 * sorting to one does not need to touch the other.
 */

import sourcesJson from "@/data/sources.json";
import type { Source } from "@/lib/domain/types";

/**
 * Returns all evidence sources in the order stored in `data/sources.json`
 * (31 rows). No caller exists yet. A future caller filters the returned array
 * rather than requesting a pre-filtered subset. Rows reach activities and
 * templates only through their `sourceIds` lists.
 */
export function getSources(): Source[] {
  return sourcesJson as Source[];
}
