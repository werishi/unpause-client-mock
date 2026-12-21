"use client";

/**
 * StorageNotice — the kind lines that tell the person what happened to their
 * stored data on this device. Two notices, in this order:
 *
 * 1. Set-aside: a saved entry the app could not read was kept aside (under
 *    `SET_ASIDE_STORAGE_KEY`) instead of being lost, and the app started fresh.
 * 2. Save refused: a change the person made was not saved on this device (the
 *    browser refused the write). Shown at most once per page load, from the
 *    first refused write until dismissed; the app keeps working in memory.
 *
 * Rendered by `ShellFrame` in the content column, in flow, directly above the
 * page content of every non-bare route; it is never fixed and has no z-index.
 * A second fixed overlay was refused: `NotificationBanner` already sits fixed
 * at z-20 under the header, so another overlay would cover it (or force a change
 * to the shared top-offset calc) and could cover the safety-plan link, which a
 * person in crisis must reach from every screen.
 *
 * Because the line is in flow, the save-refused line can appear above the
 * viewport when the person has scrolled down to the control they changed. It
 * therefore scrolls itself into view once when it mounts, with a scroll margin
 * of the fixed header's height (`h-14` plus the safe-area inset, the value
 * `ShellFrame` uses for its top padding) so the header does not hide it.
 *
 * Parent contract: mounted below `UserDataProvider`. Renders `null` while both
 * flags are false. Both flags are page-load state only, so a reload never shows
 * a notice a second time.
 */

import { useEffect, useRef } from "react";
import { SAVE_FAILED_NOTICE, STORAGE_NOTICE } from "@/lib/copy";
import { useUserData } from "@/lib/store/user-store";

type NoticeLineProps = {
  message: string;
  dismissLabel: string;
  onDismiss: () => void;
  /**
   * Scroll the line into view once on mount. True only for the save-refused
   * line, which is mounted exactly when the notice turns on and unmounted when
   * it is dismissed, so the empty-dependency effect runs once per showing.
   */
  bringIntoView: boolean;
};

/** One notice line: message plus a 44 px dismiss button. */
function NoticeLine({ message, dismissLabel, onDismiss, bringIntoView }: NoticeLineProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // `bringIntoView` is fixed per line, so this runs once, on mount.
    if (bringIntoView) ref.current?.scrollIntoView({ block: "nearest" });
  }, [bringIntoView]);

  return (
    <div
      ref={ref}
      role="status"
      className={`mb-4 flex items-stretch rounded-2xl border border-gray-200 bg-white dark:border-gray-600 dark:bg-gray-800${
        bringIntoView ? " scroll-mt-[calc(3.5rem+env(safe-area-inset-top))]" : ""
      }`}
    >
      <p className="flex-1 min-w-0 px-4 py-3 text-gray-900 dark:text-gray-100">{message}</p>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 min-h-[44px] px-4 text-sm text-gray-500 dark:text-gray-400"
      >
        {dismissLabel}
      </button>
    </div>
  );
}

export default function StorageNotice() {
  const { setAsideNotice, dismissSetAsideNotice, saveFailedNotice, dismissSaveFailedNotice } =
    useUserData();

  if (!setAsideNotice && !saveFailedNotice) return null;

  return (
    <>
      {setAsideNotice && (
        <NoticeLine
          message={STORAGE_NOTICE.message}
          dismissLabel={STORAGE_NOTICE.dismissLabel}
          onDismiss={dismissSetAsideNotice}
          bringIntoView={false}
        />
      )}
      {saveFailedNotice && (
        <NoticeLine
          message={SAVE_FAILED_NOTICE.message}
          dismissLabel={SAVE_FAILED_NOTICE.dismissLabel}
          onDismiss={dismissSaveFailedNotice}
          bringIntoView
        />
      )}
    </>
  );
}
