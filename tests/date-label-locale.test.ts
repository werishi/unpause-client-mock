import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { DATE_LABEL_LOCALE } from "../lib/domain/day";

/*
 * Date label locale guard. The weekday and date labels are formatted with one locale constant,
 * DATE_LABEL_LOCALE in lib/domain/day.ts. The three label tests (day, buddy, buddy-today) pin the
 * English words they expect, but a module that re-types the locale string by hand would still
 * produce those words and pass them, so they would not notice the second copy. This file closes
 * that gap: it scans the source folders for the locale literal outside day.ts, and pins the
 * constant's value so changing it is a deliberate test edit.
 *
 * The scan covers app/, components/ and lib/ only. tests/ is not walked, so the literals in this
 * file do not trip the guard.
 */

// Resolved from this file's location, not process.cwd(), so the scan does not depend on where
// vitest is started from.
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SCANNED_FOLDERS = ["app", "components", "lib"];
const LOCALE_OWNER = "lib/domain/day.ts";

function collectSources(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...collectSources(full));
    else if (entry.isFile() && (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx"))) {
      found.push(full);
    }
  }
  return found;
}

function toRel(file: string): string {
  return path.relative(ROOT, file).replace(/\\/g, "/");
}

describe("date label locale", () => {
  it("keeps the en-GB locale literal only in lib/domain/day.ts", () => {
    const files = SCANNED_FOLDERS.flatMap((folder) =>
      collectSources(path.join(ROOT, folder)).map(toRel),
    );

    // A wrong root would scan nothing and pass; require files from every folder.
    for (const folder of SCANNED_FOLDERS) {
      expect(files.some((rel) => rel.startsWith(`${folder}/`))).toBe(true);
    }

    const offenders = files.filter(
      (rel) =>
        rel !== LOCALE_OWNER && fs.readFileSync(path.join(ROOT, rel), "utf8").includes("en-GB"),
    );
    expect(offenders).toEqual([]);
  });

  it("exports en-GB as the date label locale", () => {
    expect(DATE_LABEL_LOCALE).toBe("en-GB");
  });
});
