import { useCallback, useEffect, useReducer, useRef } from 'react';
import {
  createInitialLiveSubmissionGuardState,
  reduceLiveSubmissionGuard,
  type LiveSubmissionGuardMode,
  type LiveSubmissionGuardState,
  type LiveSubmissionHydrationKind,
} from '../domain/submission';
import type { Submission } from '../types';

export interface UseLiveSubmissionGuardOptions {
  mode?: LiveSubmissionGuardMode;
  onHydrate?: (submission: Submission | null, kind: Exclude<LiveSubmissionHydrationKind, 'none'>) => void;
}

export interface LiveSubmissionGuardController {
  state: LiveSubmissionGuardState;
  receiveSnapshot: (entityKey: string, submission: Submission | null) => void;
  receiveFallbackSnapshot: (entityKey: string, submission: Submission | null) => void;
  markDirty: () => void;
  recordSaveConflict: (latestSubmission: Submission | null, actorName?: string) => void;
  acceptRemote: () => void;
  commitSaved: (submission: Submission) => void;
  reset: (entityKey?: string | null) => void;
}

export function useLiveSubmissionGuard(
  options: UseLiveSubmissionGuardOptions = {}
): LiveSubmissionGuardController {
  const mode = options.mode ?? 'allow_empty';
  const [state, dispatch] = useReducer(
    reduceLiveSubmissionGuard,
    mode,
    createInitialLiveSubmissionGuardState
  );

  const onHydrateRef = useRef(options.onHydrate);
  onHydrateRef.current = options.onHydrate;

  const lastHydratedVersionRef = useRef(0);

  useEffect(() => {
    if (
      state.lastHydrationKind !== 'none' &&
      state.hydrationVersion > lastHydratedVersionRef.current
    ) {
      lastHydratedVersionRef.current = state.hydrationVersion;
      onHydrateRef.current?.(state.loadedSubmission, state.lastHydrationKind);
    }
  }, [state.hydrationVersion, state.lastHydrationKind, state.loadedSubmission]);

  const receiveSnapshot = useCallback((entityKey: string, submission: Submission | null) => {
    dispatch({ type: 'receive_snapshot', entityKey, submission });
  }, []);

  const receiveFallbackSnapshot = useCallback(
    (entityKey: string, submission: Submission | null) => {
      dispatch({ type: 'receive_fallback_snapshot', entityKey, submission });
    },
    []
  );

  const markDirty = useCallback(() => {
    dispatch({ type: 'mark_dirty' });
  }, []);

  const recordSaveConflict = useCallback(
    (latestSubmission: Submission | null, actorName?: string) => {
      dispatch({ type: 'save_conflict', latestSubmission, actorName });
    },
    []
  );

  const acceptRemote = useCallback(() => {
    dispatch({ type: 'accept_remote' });
  }, []);

  const commitSaved = useCallback((submission: Submission) => {
    dispatch({ type: 'commit_saved', submission });
  }, []);

  const reset = useCallback((entityKey?: string | null) => {
    dispatch({ type: 'reset', entityKey });
  }, []);

  return {
    state,
    receiveSnapshot,
    receiveFallbackSnapshot,
    markDirty,
    recordSaveConflict,
    acceptRemote,
    commitSaved,
    reset,
  };
}
