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

  const controllerRef = useRef<PostimgResolutionController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = createPostimgResolutionController({
      initialContextKey: contextKey,
      resolveFn: resolveBoardImageUrl,
      onStateChange: setPrimaryState,
    });
  }

  useEffect(() => {
    controllerRef.current?.setContext(contextKey);
  }, [contextKey]);

  useEffect(() => {
    const controller = controllerRef.current;
    return () => {
      controller?.dispose();
    };
  }, []);

  const clearNotice = useCallback(() => {
    controllerRef.current?.clearNotice();
  }, []);

  const scheduleResolve = useCallback(
    (rawUrl: string, applyUrl: (resolved: ResolvedPostimgApplyPayload) => void) => {
      controllerRef.current?.schedulePrimary(rawUrl, applyUrl);
    },
    []
  );

  const triggerResolve = useCallback(
    (
      rawUrl: string,
      applyUrl: (resolved: ResolvedPostimgApplyPayload) => void,
      options?: { force?: boolean }
    ) => {
      controllerRef.current?.triggerPrimary(rawUrl, applyUrl, options);
    },
    []
  );

  const markFieldInput = useCallback((fieldKey: string, rawUrl: string) => {
    controllerRef.current?.markFieldInput(fieldKey, rawUrl);
  }, []);

  const cancelField = useCallback((fieldKey: string) => {
    controllerRef.current?.cancelField(fieldKey);
  }, []);

  const resolveField = useCallback(
    (
      fieldKey: string,
      rawUrl: string,
      onUpgrade: (resolved: ResolvedPostimgApplyPayload) => void
    ) => {
      controllerRef.current?.resolveField(fieldKey, rawUrl, onUpgrade);
    },
    []
  );

  const resolveOneShot = useCallback(
    (fieldKey: string, rawUrl: string, callbacks: PostimgOneShotCallbacks) => {
      controllerRef.current?.resolveOneShot(fieldKey, rawUrl, callbacks);
    },
    []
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
