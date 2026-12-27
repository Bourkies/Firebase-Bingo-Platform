import { useCallback, useEffect, useRef, useState } from 'react';
import { resolveBoardImageUrl } from '../../services/imageResolver';
import {
  createPostimgResolutionController,
  type PostimgOneShotCallbacks,
  type PostimgPrimaryState,
  type PostimgResolutionController,
  type ResolvedPostimgApplyPayload,
} from './postimgResolutionController';

export type { PostimgOneShotCallbacks, PostimgPrimaryState, ResolvedPostimgApplyPayload };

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
 * Thin React adapter over `createPostimgResolutionController`.
 * Guards primary board art, auxiliary fields, and one-shot image inserts against stale
 * responses after switching events, boards, or tiles, editing inputs, cancelling, or unmounting.
 */
export function usePostimgResolver(contextKey: string): PostimgResolverState {
  const [primaryState, setPrimaryState] = useState<PostimgPrimaryState>({
    isResolving: false,
    notice: null,
    resolveError: null,
  });

  const contextKeyRef = useRef(contextKey);
  contextKeyRef.current = contextKey;

  const controllerRef = useRef<PostimgResolutionController | null>(null);
  const ensureController = useCallback((): PostimgResolutionController => {
    if (!controllerRef.current) {
      controllerRef.current = createPostimgResolutionController({
        initialContextKey: contextKeyRef.current,
        resolveFn: resolveBoardImageUrl,
        onStateChange: setPrimaryState,
      });
    }
    return controllerRef.current;
  }, []);

  useEffect(() => {
    ensureController().setContext(contextKey);
  }, [contextKey, ensureController]);

  useEffect(() => {
    const controller = ensureController();
    return () => {
      controller.dispose();
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    };
  }, [ensureController]);

  const clearNotice = useCallback(() => {
    ensureController().clearNotice();
  }, [ensureController]);

  const scheduleResolve = useCallback(
    (rawUrl: string, applyUrl: (resolved: ResolvedPostimgApplyPayload) => void) => {
      ensureController().schedulePrimary(rawUrl, applyUrl);
    },
    [ensureController]
  );

  const triggerResolve = useCallback(
    (
      rawUrl: string,
      applyUrl: (resolved: ResolvedPostimgApplyPayload) => void,
      options?: { force?: boolean }
    ) => {
      ensureController().triggerPrimary(rawUrl, applyUrl, options);
    },
    [ensureController]
  );

  const markFieldInput = useCallback(
    (fieldKey: string, rawUrl: string) => {
      ensureController().markFieldInput(fieldKey, rawUrl);
    },
    [ensureController]
  );

  const cancelField = useCallback(
    (fieldKey: string) => {
      ensureController().cancelField(fieldKey);
    },
    [ensureController]
  );

  const resolveField = useCallback(
    (
      fieldKey: string,
      rawUrl: string,
      onUpgrade: (resolved: ResolvedPostimgApplyPayload) => void
    ) => {
      ensureController().resolveField(fieldKey, rawUrl, onUpgrade);
    },
    [ensureController]
  );

  const resolveOneShot = useCallback(
    (fieldKey: string, rawUrl: string, callbacks: PostimgOneShotCallbacks) => {
      ensureController().resolveOneShot(fieldKey, rawUrl, callbacks);
    },
    [ensureController]
  );

  return {
    isResolving: primaryState.isResolving,
    notice: primaryState.notice,
    resolveError: primaryState.resolveError,
    clearNotice,
    scheduleResolve,
    triggerResolve,
    markFieldInput,
    cancelField,
    resolveField,
    resolveOneShot,
  };
}
