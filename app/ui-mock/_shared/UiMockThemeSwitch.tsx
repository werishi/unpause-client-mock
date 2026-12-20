"use client";

// The light/dark switch shown on every UI mock page. It is mounted once, by the root
// layout app/ui-mock/layout.uimock.tsx; zone layouts never mount a second one.
//
// The scheme is written as `data-ui-mock-scheme` on <html>, which the rules in
// app/globals.css read. A `?scheme=light|dark` query forces a scheme; without one the
// switch follows the system setting until the first click.
//
// Deliberately not used:
// - `useSearchParams`: it bails the page out to client rendering and fails the static
//   export, so the query is read from `window.location` in an effect instead.
// - a `usePathname` effect: it would clear a forced scheme on a client navigation to a
//   URL without the query.
// - a cookie or localStorage: the scheme lives in the URL only, so a link reproduces it.
// - `className`: the inline style keeps the overlay identical on every page and outside
//   the class rules of tests/dark-mode.test.ts.
import { useEffect, useRef, useState } from "react";

type Scheme = "light" | "dark";

type SystemListener = {
  query: MediaQueryList;
  onChange: (event: MediaQueryListEvent) => void;
};

/**
 * Fixed top-right button that toggles the UI mock pages between light and dark. Its
 * label names the scheme a click switches to, never an icon alone. Takes no props; the
 * parent only has to mount it once per document.
 */
export function UiMockThemeSwitch() {
  // "light" on the first render so the server and the client first render agree.
  const [scheme, setScheme] = useState<Scheme>("light");
  // The media query list and its listener, shared by the click handler and the cleanup.
  const systemRef = useRef<SystemListener | null>(null);

  function apply(next: Scheme): void {
    document.documentElement.dataset.uiMockScheme = next;
    setScheme(next);
  }

  function detachSystemListener(): void {
    const system = systemRef.current;
    if (system !== null) {
      system.query.removeEventListener("change", system.onChange);
      systemRef.current = null;
    }
  }

  useEffect(() => {
    const forced = new URLSearchParams(window.location.search).get("scheme");
    if (forced === "light" || forced === "dark") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate: the query is only readable after mount, and the server render must stay "light"
      apply(forced);
    } else {
      const query = window.matchMedia("(prefers-color-scheme: dark)");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberate: matchMedia is only readable after mount, and the server render must stay "light"
      apply(query.matches ? "dark" : "light");
      const onChange = (event: MediaQueryListEvent) => apply(event.matches ? "dark" : "light");
      query.addEventListener("change", onChange);
      systemRef.current = { query, onChange };
    }
    return () => {
      detachSystemListener();
      // <html> outlives this layout, so the attribute must not survive leaving /ui-mock.
      delete document.documentElement.dataset.uiMockScheme;
    };
  }, []);

  function toggle(): void {
    const next: Scheme = scheme === "dark" ? "light" : "dark";
    detachSystemListener();
    apply(next);
    const params = new URLSearchParams(window.location.search);
    params.set("scheme", next);
    // The App Router keeps its bookkeeping in history.state; passing null instead would
    // make the next client navigation reload the page.
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}?${params}${window.location.hash}`,
    );
  }

  return (
    <button
      type="button"
      data-ui-mock-theme-switch
      onClick={toggle}
      style={{
        position: "fixed",
        top: 8,
        right: 8,
        zIndex: 9999,
        fontSize: 14,
        padding: "4px 10px",
        background: "#374151",
        color: "#ffffff",
        border: "1px solid #6b7280",
        borderRadius: 6,
        cursor: "pointer",
      }}
    >
      {scheme === "dark" ? "Light" : "Dark"}
    </button>
  );
}
