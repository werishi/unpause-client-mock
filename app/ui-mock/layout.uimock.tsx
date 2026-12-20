// Root layout of the UI mock pages under /ui-mock. This is the one place the light/dark
// switch is mounted; every zone layout sits inside it and never mounts a second switch.
//
// It is no longer the production guard: the `pageExtensions` list in next.config.ts is,
// because it drops every `.uimock.tsx` file from a build without the UI_MOCK flag. The
// `.uimock.tsx` suffix of this file name is therefore load-bearing and must stay.
//
// No wrapper element: it would sit between a zone's full-page frame and the viewport and
// skew every measurement. No metadata export and no robots setting either: the root
// layout and nginx already cover noindex, and tests/robots.test.ts forbids one here.
import { UiMockThemeSwitch } from "./_shared/UiMockThemeSwitch";

export default function UiMockLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <UiMockThemeSwitch />
    </>
  );
}
