// The list of UI mock zones and the design check pages each zone has built. The root
// index page (app/ui-mock/page.uimock.tsx) renders this list and nothing else, so the
// list holds only pages a ticket has actually built: the index must never link to a
// page that answers 404, which is why every zone starts with `href: null` and no pages.
//
// Each zone ticket fills its own entry here (its `href` and its `pages`) and touches no
// other zone's entry. The list is data rather than markup so that a zone ticket edits
// one array entry and never the index page itself.
//
// The zone names come from `ZONES.md` in the product's design folder. The app never
// reads `PAGES.md` at run time: copying its 38 planned rows in here was refused,
// because it would have produced 38 dead links and a snapshot that drifts from the plan.
import { UI_MOCK_ROOT } from "@/lib/domain/routes";

/** What a design check page shows: the colour palette, a page layout or one component. */
export type UiMockPageKind = "palette" | "layout" | "component";

/**
 * One built design check page. `href` is stored per entry rather than derived from the
 * zone and the id, because a zone ticket may nest a page below a sub-path.
 */
export type UiMockPageEntry = { id: string; kind: UiMockPageKind; href: string };

/**
 * One zone of the UI mock. `href` stays `null` until the zone ticket has built the
 * zone's own index page; the root index then renders the name as plain text.
 */
export type UiMockZone = {
  id: "app" | "public";
  name: string;
  href: string | null;
  pages: readonly UiMockPageEntry[];
};

export const UI_MOCK_ZONES: readonly UiMockZone[] = [
  { id: "app", name: "The app shell", href: null, pages: [] },
  { id: "public", name: "Investor page, sign-in and legal pages", href: null, pages: [] },
];

/** The URL of a zone's index page below the UI mock root, e.g. `/ui-mock/app`. */
export function uiMockZoneHref(zoneId: string): string {
  return `${UI_MOCK_ROOT}/${zoneId}`;
}
