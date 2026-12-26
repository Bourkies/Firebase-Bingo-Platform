import { useCallback, useEffect, useRef, useState } from 'react';
import { inspectPostimgUrl, resolveBoardImageUrl } from '../../services/imageResolver';

const DEBOUNCE_MS = 450;

export interface ResolvedPostimgApplyPayload {
  url: string;
  lowResUrl: string | null;
}

export interface PostimgResolverState {
  isResolving: boolean;
  notice: string | null;
  resolveError: string | null;
  clearNotice: () => void;
  scheduleResolve: (
    rawUrl: string,
    applyUrl: (resolved: ResolvedPostimgApplyPayload) => void
  ) => void;
  triggerResolve: (
    rawUrl: string,
    applyUrl: (resolved: ResolvedPostimgApplyPayload) => void,
    options?: { force?: boolean }
  ) => void;
}

/**
 * Manages debounced and on-blur Postimg full-resolution URL upgrading with stale-response
 * guards so switching boards or typing mid-request never overwrites newer input.
 */
export function usePostimgResolver(contextKey: string): PostimgResolverState {
  const [isResolving, setIsResolving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [resolveError, setResolveError] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestIdRef = useRef(0);
  const resolvedCanonicalsRef = useRef<Set<string>>(new Set());
  const activeContextRef = useRef(contextKey);
  const latestInputRef = useRef('');

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearNotice = useCallback(() => {
    clearTimer();
    requestIdRef.current += 1;
    setIsResolving(false);
    setNotice(null);
    setResolveError(null);
  }, [clearTimer]);

  // Reset transient feedback & invalidate in-flight lookups when switching event/board
  useEffect(() => {
    if (activeContextRef.current !== contextKey) {
      activeContextRef.current = contextKey;
      clearTimer();
      requestIdRef.current += 1;
      latestInputRef.current = '';
      setIsResolving(false);
      setNotice(null);
      setResolveError(null);
    }
  }, [contextKey, clearTimer]);

  useEffect(() => {
    return () => {
      clearTimer();
      requestIdRef.current += 1;
    };
  }, [clearTimer]);

  const runResolve = useCallback(
    (
      rawUrl: string,
      applyUrl: (resolved: ResolvedPostimgApplyPayload) => void,
      options?: { force?: boolean; silent?: boolean }
    ) => {
      const trimmed = rawUrl.trim();
      latestInputRef.current = trimmed;
      if (!trimmed) {
        setResolveError(null);
        setNotice(null);
        return;
      }

      const info = inspectPostimgUrl(trimmed);
      if (!info.isPostimg) {
        setResolveError(null);
        setNotice(null);
        return;
      }

      if (!options?.force && resolvedCanonicalsRef.current.has(trimmed)) {
        return;
      }

      const reqId = ++requestIdRef.current;
      const reqContext = activeContextRef.current;
      if (!options?.silent) {
        setIsResolving(true);
        setResolveError(null);
        setNotice(null);
      }

      void resolveBoardImageUrl(trimmed).then((res) => {
        if (requestIdRef.current !== reqId || activeContextRef.current !== reqContext) {
          return;
        }
        if (latestInputRef.current !== trimmed) {
          return;
        }
        if (!options?.silent) {
          setIsResolving(false);
        }

        if (res.resolvedUrl) {
          const nextLowRes = res.lowResUrl ?? null;
          resolvedCanonicalsRef.current.add(res.resolvedUrl);
          if (res.upgraded && res.resolvedUrl !== trimmed) {
            latestInputRef.current = res.resolvedUrl;
            applyUrl({ url: res.resolvedUrl, lowResUrl: nextLowRes });
            if (!options?.silent) {
              setNotice(
                res.infoLabel
                  ? `Full-res Postimg applied (${res.infoLabel})`
                  : 'Full-res Postimg link applied'
              );
            }
          } else {
            if (nextLowRes) {
              applyUrl({ url: res.resolvedUrl, lowResUrl: nextLowRes });
            }
            if (!options?.silent) {
              setNotice(
                res.infoLabel
                  ? `Already full-res Postimg (${res.infoLabel})`
                  : 'Already using full-res Postimg link'
              );
            }
          }
          if (!options?.silent) {
            setResolveError(null);
          }
        } else if (res.error && !options?.silent) {
          setResolveError(res.error);
          setNotice(null);
        }
      });
    },
    []
  );

  const scheduleResolve = useCallback(
    (rawUrl: string, applyUrl: (resolved: ResolvedPostimgApplyPayload) => void) => {
      clearTimer();
      const trimmed = rawUrl.trim();
      latestInputRef.current = trimmed;
      setNotice(null);
      setResolveError(null);

      if (!trimmed) {
        setIsResolving(false);
        return;
      }
      const info = inspectPostimgUrl(trimmed);
      if (!info.isPostimg || resolvedCanonicalsRef.current.has(trimmed)) {
        return;
      }

      timerRef.current = setTimeout(() => {
        runResolve(trimmed, applyUrl);
      }, DEBOUNCE_MS);
    },
    [clearTimer, runResolve]
  );

  const triggerResolve = useCallback(
    (
      rawUrl: string,
      applyUrl: (resolved: ResolvedPostimgApplyPayload) => void,
      options?: { force?: boolean }
    ) => {
      clearTimer();
      runResolve(rawUrl, applyUrl, { force: options?.force });
    },
    [clearTimer, runResolve]
  );

  return {
    isResolving,
    notice,
    resolveError,
    clearNotice,
    scheduleResolve,
    triggerResolve,
  };
}
