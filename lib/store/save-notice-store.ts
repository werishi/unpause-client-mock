/**
 * Save-notice store — whether the person has been told, on this page load, that a save was refused.
 *
 * When the browser refuses to write the demo state (storage full, blocked site data, private
 * window), `user-store.tsx` calls `reportSaveRefused()`. The notice is shown once per page load and,
 * once dismissed, never comes back on the same load: the app must not nag a person whose storage
 * keeps refusing. That rule lives here, not in `user-store.tsx`, because the React store has no unit
 * test and no jsdom (profile `## Testing`), while this module has no React import and no
 * `"use client"` directive, so a Node test can import it. The shape copies `gate-store.ts`.
 *
 * No stored record exists. Nothing about a refused save is written to storage and the app adds no
 * storage key for it; the phase is module-level memory and resets on every page load by design, so
 * a person whose storage recovers is not reminded of an old refusal.
 *
 * Listeners are notified only when the phase actually changes, and always through `queueMicrotask`:
 *  - `update()` in `user-store.tsx` can call `reportSaveRefused()` on every small change while
 *    storage keeps refusing; an unchanged phase must not wake React for nothing.
 *  - `reportSaveRefused()` is called from inside a `setState` updater, which React may run during
 *    render. A synchronous listener call there would schedule a `useSyncExternalStore` update while
 *    rendering, which React reports as an error. The microtask moves the notification after render.
 *
 * The client snapshot is a primitive string, so it is referentially stable for
 * `useSyncExternalStore`. The server snapshot is always `'idle'`: no save can have been refused
 * before the client runs.
 */

/** `idle`: nothing refused yet. `shown`: the notice is visible. `dismissed`: closed for this load. */
export type SaveNoticePhase = 'idle' | 'shown' | 'dismissed';

/** The two things that can happen to the notice. */
export type SaveNoticeEvent = 'save-refused' | 'dismissed';

/**
 * Pure transition. `save-refused` moves `idle` to `shown` and changes nothing else, so a dismissed
 * notice stays dismissed however often storage refuses again (the no-repeat rule). `dismissed` moves
 * `shown` to `dismissed` and changes nothing else.
 */
export function nextSaveNoticePhase(phase: SaveNoticePhase, event: SaveNoticeEvent): SaveNoticePhase {
  switch (event) {
    case 'save-refused':
      return phase === 'idle' ? 'shown' : phase;
    case 'dismissed':
      return phase === 'shown' ? 'dismissed' : phase;
  }
}

let phase: SaveNoticePhase = 'idle';
const listeners = new Set<() => void>();

/** Applies one event; notifies listeners in a microtask, and only when the phase changed. */
function apply(event: SaveNoticeEvent): void {
  const next = nextSaveNoticePhase(phase, event);
  if (next === phase) return;
  phase = next;
  queueMicrotask(() => {
    listeners.forEach((listener) => listener());
  });
}

/** Client snapshot: the current phase. */
export function getSaveNoticePhase(): SaveNoticePhase {
  return phase;
}

/** Server snapshot: nothing can have been refused before the client runs. */
export function getServerSaveNoticePhase(): 'idle' {
  return 'idle';
}

/** `useSyncExternalStore` subscribe function; returns the unsubscribe callback. */
export function subscribeSaveNotice(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Records that a save was refused. Idempotent; safe to call from inside a `setState` updater because
 * it never notifies synchronously.
 */
export function reportSaveRefused(): void {
  apply('save-refused');
}

/** Closes the notice for the rest of this page load. Writes nothing to storage. */
export function dismissSaveNotice(): void {
  apply('dismissed');
}

/** Test-only: back to `idle` without notifying. Does not touch listeners. */
export function resetSaveNotice(): void {
  phase = 'idle';
}
