import { inspectPostimgUrl } from '../../../functions/src/shared/postimg';
import type { ResolveBoardImageUrlResponse } from '../../services/imageResolver';

const DEFAULT_DEBOUNCE_MS = 450;

export interface ResolvedPostimgApplyPayload {
  url: string;
  lowResUrl: string | null;
}

export interface PostimgPrimaryState {
  isResolving: boolean;
  notice: string | null;
  resolveError: string | null;
}

export interface PostimgOneShotCallbacks {
  onStart?: () => void;
  onResolved: (result: ResolveBoardImageUrlResponse) => void;
  onSettled?: () => void;
}

export interface PostimgResolutionControllerOptions {
  initialContextKey: string;
  resolveFn: (url: string) => Promise<ResolveBoardImageUrlResponse>;
  debounceMs?: number;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
  onStateChange?: (state: PostimgPrimaryState) => void;
}

interface FieldSlot {
  requestId: number;
  latestInput: string;
  isResolving: boolean;
}

export interface PostimgResolutionController {
  getState: () => PostimgPrimaryState;
  setContext: (nextContextKey: string) => void;
  dispose: () => void;
  clearNotice: () => void;
  schedulePrimary: (
    rawUrl: string,
    applyUrl: (resolved: ResolvedPostimgApplyPayload) => void
  ) => void;
  triggerPrimary: (
    rawUrl: string,
    applyUrl: (resolved: ResolvedPostimgApplyPayload) => void,
    options?: { force?: boolean }
  ) => void;
  markFieldInput: (fieldKey: string, rawUrl: string) => void;
  cancelField: (fieldKey: string) => void;
  resolveField: (
    fieldKey: string,
    rawUrl: string,
    onUpgrade: (resolved: ResolvedPostimgApplyPayload) => void
  ) => void;
  resolveOneShot: (
    fieldKey: string,
    rawUrl: string,
    callbacks: PostimgOneShotCallbacks
  ) => void;
}

/**
 * Framework-agnostic Postimg resolution coordinator.
 * Guards primary board art, silent auxiliary fields, and one-shot image inserts against
 * stale promises after context (event/board/tile) changes, input edits, cancellation, or unmount.
 */
export function createPostimgResolutionController(
  options: PostimgResolutionControllerOptions
): PostimgResolutionController {
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const setTimerFn = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimerFn = options.clearTimer ?? ((id) => clearTimeout(id));
  const resolveFn = options.resolveFn;
  const onStateChange = options.onStateChange;

  let activeContextKey = options.initialContextKey;
  let disposed = false;

  let primaryState: PostimgPrimaryState = {
    isResolving: false,
    notice: null,
    resolveError: null,
  };
  let primaryTimer: ReturnType<typeof setTimeout> | null = null;
  let primaryRequestId = 0;
  let primaryLatestInput = '';

  const resolvedCanonicals = new Set<string>();
  const fieldSlots = new Map<string, FieldSlot>();

  function emitPrimaryState(patch: Partial<PostimgPrimaryState>): void {
    const next: PostimgPrimaryState = { ...primaryState, ...patch };
    if (
      next.isResolving === primaryState.isResolving &&
      next.notice === primaryState.notice &&
      next.resolveError === primaryState.resolveError
    ) {
      return;
    }
    primaryState = next;
    onStateChange?.(primaryState);
  }

  function clearPrimaryTimer(): void {
    if (primaryTimer !== null) {
      clearTimerFn(primaryTimer);
      primaryTimer = null;
    }
  }

  function getOrCreateSlot(fieldKey: string): FieldSlot {
    let slot = fieldSlots.get(fieldKey);
    if (!slot) {
      slot = { requestId: 0, latestInput: '', isResolving: false };
      fieldSlots.set(fieldKey, slot);
    }
    return slot;
  }

  function invalidateAllFields(): void {
    for (const slot of fieldSlots.values()) {
      slot.requestId += 1;
      slot.latestInput = '';
      slot.isResolving = false;
    }
  }

  function runPrimaryResolve(
    rawUrl: string,
    applyUrl: (resolved: ResolvedPostimgApplyPayload) => void,
    resolveOptions?: { force?: boolean }
  ): void {
    if (disposed) return;
    const trimmed = rawUrl.trim();
    primaryLatestInput = trimmed;

    if (!trimmed) {
      emitPrimaryState({ isResolving: false, resolveError: null, notice: null });
      return;
    }

    const info = inspectPostimgUrl(trimmed);
    if (!info.isPostimg) {
      emitPrimaryState({ isResolving: false, resolveError: null, notice: null });
      return;
    }

    if (!resolveOptions?.force && resolvedCanonicals.has(trimmed)) {
      return;
    }

    const reqId = ++primaryRequestId;
    const reqContext = activeContextKey;
    emitPrimaryState({ isResolving: true, resolveError: null, notice: null });

    void resolveFn(trimmed).then(
      (res) => {
        if (
          disposed ||
          primaryRequestId !== reqId ||
          activeContextKey !== reqContext ||
          primaryLatestInput !== trimmed
        ) {
          return;
        }

        if (res.resolvedUrl) {
          const nextLowRes = res.lowResUrl ?? null;
          resolvedCanonicals.add(res.resolvedUrl);
          if (res.upgraded && res.resolvedUrl !== trimmed) {
            primaryLatestInput = res.resolvedUrl;
            applyUrl({ url: res.resolvedUrl, lowResUrl: nextLowRes });
            emitPrimaryState({
              isResolving: false,
              notice: res.infoLabel
                ? `Full-res Postimg applied (${res.infoLabel})`
                : 'Full-res Postimg link applied',
              resolveError: null,
            });
          } else {
            if (nextLowRes) {
              applyUrl({ url: res.resolvedUrl, lowResUrl: nextLowRes });
            }
            emitPrimaryState({
              isResolving: false,
              notice: res.infoLabel
                ? `Already full-res Postimg (${res.infoLabel})`
                : 'Already using full-res Postimg link',
              resolveError: null,
            });
          }
        } else {
          emitPrimaryState({
            isResolving: false,
            resolveError: res.error ?? null,
            notice: res.error ? null : primaryState.notice,
          });
        }
      },
      () => {
        if (
          disposed ||
          primaryRequestId !== reqId ||
          activeContextKey !== reqContext ||
          primaryLatestInput !== trimmed
        ) {
          return;
        }
        emitPrimaryState({
          isResolving: false,
          resolveError: 'Could not resolve this Postimg link right now.',
          notice: null,
        });
      }
    );
  }

  return {
    getState: () => primaryState,

    setContext(nextContextKey: string): void {
      if (activeContextKey === nextContextKey) return;
      activeContextKey = nextContextKey;
      clearPrimaryTimer();
      primaryRequestId += 1;
      primaryLatestInput = '';
      invalidateAllFields();
      emitPrimaryState({ isResolving: false, notice: null, resolveError: null });
    },

    dispose(): void {
      disposed = true;
      clearPrimaryTimer();
      primaryRequestId += 1;
      primaryLatestInput = '';
      invalidateAllFields();
    },

    clearNotice(): void {
      clearPrimaryTimer();
      primaryRequestId += 1;
      emitPrimaryState({ isResolving: false, notice: null, resolveError: null });
    },

    schedulePrimary(rawUrl, applyUrl): void {
      if (disposed) return;
      clearPrimaryTimer();
      const trimmed = rawUrl.trim();
      primaryLatestInput = trimmed;
      primaryRequestId += 1;
      emitPrimaryState({ isResolving: false, notice: null, resolveError: null });

      if (!trimmed) return;

      const info = inspectPostimgUrl(trimmed);
      if (!info.isPostimg || resolvedCanonicals.has(trimmed)) {
        return;
      }

      primaryTimer = setTimerFn(() => {
        primaryTimer = null;
        runPrimaryResolve(trimmed, applyUrl);
      }, debounceMs);
    },

    triggerPrimary(rawUrl, applyUrl, triggerOptions): void {
      clearPrimaryTimer();
      runPrimaryResolve(rawUrl, applyUrl, { force: triggerOptions?.force });
    },

    markFieldInput(fieldKey: string, rawUrl: string): void {
      const slot = getOrCreateSlot(fieldKey);
      slot.requestId += 1;
      slot.latestInput = rawUrl.trim();
      slot.isResolving = false;
    },

    cancelField(fieldKey: string): void {
      const slot = getOrCreateSlot(fieldKey);
      slot.requestId += 1;
      slot.isResolving = false;
    },

    resolveField(fieldKey, rawUrl, onUpgrade): void {
      if (disposed) return;
      const trimmed = rawUrl.trim();
      const slot = getOrCreateSlot(fieldKey);
      slot.latestInput = trimmed;

      if (!trimmed) {
        slot.requestId += 1;
        slot.isResolving = false;
        return;
      }

      const info = inspectPostimgUrl(trimmed);
      if (!info.isPostimg || resolvedCanonicals.has(trimmed)) {
        return;
      }

      const reqId = ++slot.requestId;
      const reqContext = activeContextKey;
      slot.isResolving = true;

      void resolveFn(trimmed).then(
        (res) => {
          if (
            disposed ||
            activeContextKey !== reqContext ||
            slot.requestId !== reqId ||
            slot.latestInput !== trimmed
          ) {
            return;
          }
          slot.isResolving = false;

          if (res.resolvedUrl) {
            resolvedCanonicals.add(res.resolvedUrl);
            if (res.upgraded && res.resolvedUrl !== trimmed) {
              slot.latestInput = res.resolvedUrl;
              onUpgrade({ url: res.resolvedUrl, lowResUrl: res.lowResUrl ?? null });
            }
          }
        },
        () => {
          if (
            disposed ||
            activeContextKey !== reqContext ||
            slot.requestId !== reqId ||
            slot.latestInput !== trimmed
          ) {
            return;
          }
          slot.isResolving = false;
        }
      );
    },

    resolveOneShot(fieldKey, rawUrl, callbacks): void {
      if (disposed) return;
      const trimmed = rawUrl.trim();
      const slot = getOrCreateSlot(fieldKey);
      slot.latestInput = trimmed;

      if (!trimmed) {
        slot.requestId += 1;
        slot.isResolving = false;
        return;
      }

      const info = inspectPostimgUrl(trimmed);
      if (!info.isPostimg) {
        callbacks.onResolved({
          resolvedUrl: trimmed,
          lowResUrl: null,
          provider: null,
          upgraded: false,
          infoLabel: null,
          error: null,
        });
        callbacks.onSettled?.();
        return;
      }

      const reqId = ++slot.requestId;
      const reqContext = activeContextKey;
      slot.isResolving = true;
      callbacks.onStart?.();

      void resolveFn(trimmed).then(
        (res) => {
          if (
            disposed ||
            activeContextKey !== reqContext ||
            slot.requestId !== reqId ||
            slot.latestInput !== trimmed
          ) {
            return;
          }
          slot.isResolving = false;
          if (res.resolvedUrl) {
            resolvedCanonicals.add(res.resolvedUrl);
          }
          callbacks.onResolved(res);
          callbacks.onSettled?.();
        },
        () => {
          if (
            disposed ||
            activeContextKey !== reqContext ||
            slot.requestId !== reqId ||
            slot.latestInput !== trimmed
          ) {
            return;
          }
          slot.isResolving = false;
          callbacks.onResolved({
            resolvedUrl: null,
            lowResUrl: null,
            provider: 'postimg',
            upgraded: false,
            infoLabel: null,
            error: 'Could not resolve this Postimg link right now.',
          });
          callbacks.onSettled?.();
        }
      );
    },
  };
}
