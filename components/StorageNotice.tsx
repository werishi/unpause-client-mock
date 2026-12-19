"use client";

/**
 * StorageNotice — the one kind line telling the person that a saved entry the
 * app could not read was kept aside (under `SET_ASIDE_STORAGE_KEY`) instead of
 * being lost, and that the app started fresh.
 *
 * Rendered by `ShellFrame` in the content column, in flow, directly above the
 * page content of every non-bare route; it is never fixed and has no z-index.
 * A second fixed overlay was refused: `NotificationBanner` already sits fixed
 * at z-20 under the header, so another overlay would cover it (or force a change
 * to the shared top-offset calc) and could cover the safety-plan link, which a
 * person in crisis must reach from every screen.
 *
 * Parent contract: mounted below `UserDataProvider`. Renders `null` until the
 * boot has set `setAsideNotice`, and again once dismissed. The flag is page-load
 * state only, so a reload never shows the notice a second time.
 */

import { STORAGE_NOTICE } from "@/lib/copy";
import { useUserData } from "@/lib/store/user-store";

export default function StorageNotice() {
  const { setAsideNotice, dismissSetAsideNotice } = useUserData();

  if (!setAsideNotice) return null;

  return (
    <div
      role="status"
      className="mb-4 flex items-stretch rounded-2xl border border-gray-200 bg-white dark:border-gray-600 dark:bg-gray-800"
    >
      <p className="flex-1 min-w-0 px-4 py-3 text-gray-900 dark:text-gray-100">
        {STORAGE_NOTICE.message}
      </p>
      <button
        type="button"
        onClick={dismissSetAsideNotice}
        className="shrink-0 min-h-[44px] px-4 text-sm text-gray-500 dark:text-gray-400"
      >
        {STORAGE_NOTICE.dismissLabel}
      </button>
    </div>
  );
}
