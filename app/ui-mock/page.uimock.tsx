// /ui-mock: index of the design check pages, grouped by zone. It renders UI_MOCK_ZONES
// from ./_data/zones and nothing else, so a zone ticket adds its pages there and never
// edits this file. Class strings follow app/imprint/page.tsx; the extra top padding
// keeps the heading clear of the fixed light/dark switch the root layout mounts.
import Link from "next/link";
import { FOCUS_OUTLINE_INSET as focusRing } from "@/lib/ui-classes";
import { UI_MOCK_ZONES, type UiMockPageKind } from "./_data/zones";

const KIND_GROUPS: readonly { kind: UiMockPageKind; title: string }[] = [
  { kind: "palette", title: "Palette" },
  { kind: "layout", title: "Layouts" },
  { kind: "component", title: "Components" },
];

const linkClass = `text-sm underline underline-offset-2 ${focusRing}`;

/** Root index of the UI mock: what the pages are for, then every zone and its built pages. */
export default function UiMockIndexPage() {
  return (
    <article className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pt-14 pb-8">
      <h1 className="text-xl font-semibold">Design check pages</h1>
      <p className="text-sm leading-relaxed">
        Each page shows one part of the Unpause screens inside the frame it really runs in, so
        that look and feel can be checked in light and dark mode. The pages hold only made-up
        data and are never part of the version investors see.
      </p>

      {UI_MOCK_ZONES.map((zone) => (
        <section key={zone.id} className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">
            {zone.href !== null ? (
              <Link href={zone.href} className={`underline underline-offset-2 ${focusRing}`}>
                {zone.name}
              </Link>
            ) : (
              zone.name
            )}
          </h2>

          {zone.pages.length === 0 ? (
            <p className="text-sm leading-relaxed">No pages built yet.</p>
          ) : (
            KIND_GROUPS.map(({ kind, title }) => {
              const pages = zone.pages.filter((page) => page.kind === kind);
              if (pages.length === 0) return null;
              return (
                <div key={kind} className="flex flex-col gap-2">
                  <h3 className="text-sm font-semibold">{title}</h3>
                  <ul className="flex flex-col gap-1">
                    {pages.map((page) => (
                      <li key={page.id}>
                        <Link href={page.href} className={linkClass}>
                          {page.id}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })
          )}
        </section>
      ))}
    </article>
  );
}
