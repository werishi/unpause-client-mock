/**
 * ui-classes.ts - the shared Tailwind class strings for focus indicators and standard buttons.
 *
 * This is a leaf module, like lib/copy.ts: no import from any local file and no React. Importing a
 * component or lib/domain here would bring back forbidden layering, and a cycle through
 * components/ would break the independence of InvestorSections and SiteFooter.
 *
 * It holds the class strings for the three keyboard-focus indicators and the two standard buttons
 * that used to be copied into thirteen files. Every value stays byte-identical to the string it
 * replaced until a ticket that changes appearance says otherwise; that ticket edits
 * tests/ui-classes.test.ts on purpose, because the test pins each value to its old literal.
 *
 * The three focus variants are three exports on purpose. Merging them into one would change how
 * focus looks on some pages, which is a visible design decision of its own and not a refactor.
 * tests/dark-mode.test.ts scans this file by explicit path, so its dark-mode rules still apply here.
 */

/** Outside outline focus indicator, used by the flow pages and their filled and bordered buttons. */
export const FOCUS_OUTLINE =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400";

/** Inset outline focus indicator, used by the legal pages, the You page and BackLink. */
export const FOCUS_OUTLINE_INSET =
  "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-400";

/** Indigo ring focus indicator, used by the shell, footer, menu, login and investor components. */
export const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 dark:focus-visible:ring-indigo-400 dark:focus-visible:ring-offset-gray-900";

/** Filled primary button, indigo fill in both themes, with the outside outline focus indicator. */
export const BUTTON_PRIMARY = `inline-flex min-h-12 items-center justify-center rounded-xl bg-indigo-600 px-5 text-sm font-medium text-white hover:bg-indigo-700 ${FOCUS_OUTLINE}`;

/** Bordered secondary button with its dark pair, with the outside outline focus indicator. */
export const BUTTON_SECONDARY = `inline-flex min-h-12 items-center justify-center rounded-xl border border-gray-300 bg-white px-5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 ${FOCUS_OUTLINE}`;
