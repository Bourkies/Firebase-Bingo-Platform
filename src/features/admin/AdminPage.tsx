import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  ShieldAlert,
  CheckCircle,
  AlertTriangle,
  ExternalLink,
  History,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Send,
  Clock,
  User,
  Search,
  Archive,
  Users,
  ArrowUpDown,
  RefreshCw,
  Scale,
  ClipboardCheck,
} from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useUIStore } from '../../stores/uiStore';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import { useLiveSubmissionGuard } from '../../hooks/useLiveSubmissionGuard';
import {
  subscribeReviewQueue,
  subscribeArchivedSubmissions,
  moderateSubmission,
} from '../../services/firestore/submission';
import {
  MODERATION_FEEDBACK_PRESETS,
  filterAndSortReviewQueue,
  formatTimestampForDateTimeInput,
  getSubmissionLastEditedAt,
  isSelfTeamReview,
  parseDateTimeInputToTimestamp,
  resolveContributors,
  SubmissionConflictError,
  type CompletionTimePolicy,
  type ReviewSortColumn,
  type ReviewSortDirection,
} from '../../domain/submission';
import { REVIEW_QUEUE_STATUS_ORDER, TILE_STATUS_META } from '../../domain/tileStyle';
import { HelpTip } from '../../components/ui/HelpTip';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { ScoreAdjustmentsTab } from './ScoreAdjustmentsTab';
import type { Submission, SubmissionStatus } from '../../types';
import { createLogger } from '../../utils/logger';

const log = createLogger('Admin');

const MINOR_FIX_PRESETS = MODERATION_FEEDBACK_PRESETS.filter((p) => p.category === 'minor_fix');
const INCOMPLETE_PRESETS = MODERATION_FEEDBACK_PRESETS.filter((p) => p.category === 'incomplete');
const DEFAULT_PRESET = MODERATION_FEEDBACK_PRESETS[0];

function formatDateTime(ts: number | null | undefined, useUtc: boolean): string {
  if (!ts) return 'N/A';
  const d = new Date(ts);
  return useUtc ? d.toUTCString() : d.toLocaleString();
}

export const AdminPage: React.FC = () => {
  const { userProfile } = useAuthStore();
  const { eventId, tiles } = useEventStore();
  const { teams } = useTeamStore();
  const addToast = useUIStore((s) => s.addToast);
  const policy = useEventAccessPolicy();

  const modAccess = policy.reviewQueue.canAccess;
  const canModerate = policy.reviewQueue.canModerate;
  const isArchived = policy.isArchived;
  const isOffline = policy.isOffline;

  const [submissionsList, setSubmissionsList] = useState<Submission[]>([]);
  const [archivedSubmissionsList, setArchivedSubmissionsList] = useState<Submission[]>([]);
  const [showArchived, setShowArchived] = useState<boolean>(false);
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [useUtc, setUseUtc] = useState<boolean>(false);
  const [statusFilters, setStatusFilters] = useState<Record<SubmissionStatus, boolean>>({
    submitted: true,
    needs_action: true,
    partially_complete: false,
    verified: false,
  });

  const [activeTab, setActiveTab] = useState<'queue' | 'adjustments'>('queue');
  const [activeAdjustmentsCount, setActiveAdjustmentsCount] = useState<number>(0);

  const [sortCol, setSortCol] = useState<ReviewSortColumn>('lastEdited');
  const [sortDir, setSortDir] = useState<ReviewSortDirection>('descending');

  // Active review modal state (live-synced with dirty-guard)
  const [reviewSubId, setReviewSubId] = useState<string | null>(null);
  const [editedPlayerIds, setEditedPlayerIds] = useState<string[]>([]);
  const [editedCompletedAtMs, setEditedCompletedAtMs] = useState<number | null>(null);
  const [feedbackPresetId, setFeedbackPresetId] = useState<string>(DEFAULT_PRESET.id);
  const [completionTimePolicy, setCompletionTimePolicy] = useState<CompletionTimePolicy>(
    DEFAULT_PRESET.defaultCompletionTimePolicy
  );
  const [feedbackNotes, setFeedbackNotes] = useState<string>('');
  const [showNeedsActionForm, setShowNeedsActionForm] = useState<boolean>(false);
  const [actionInProgress, setActionInProgress] = useState<boolean>(false);

  const selfArchivingRef = useRef<boolean>(false);

  // Lightbox State
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxZoom, setLightboxZoom] = useState<number>(1);

  useEffect(() => {
    if (!modAccess) return;
    log.debug(`Subscribing to review queue for event [${eventId}]...`);
    const unsubscribe = subscribeReviewQueue(
      eventId,
      (subs) => setSubmissionsList(subs),
      (err) => log.warn('Review queue subscription error:', err)
    );
    return () => unsubscribe();
  }, [modAccess, eventId]);

  useEffect(() => {
    if (!modAccess || !showArchived) {
      setArchivedSubmissionsList([]);
      return;
    }
    log.debug(`Subscribing to archived submissions for event [${eventId}]...`);
    const unsubscribe = subscribeArchivedSubmissions(
      eventId,
      (subs) => setArchivedSubmissionsList(subs),
      (err) => log.warn('Archived submissions subscription error:', err)
    );
    return () => unsubscribe();
  }, [modAccess, showArchived, eventId]);

  useEffect(() => {
    setReviewSubId(null);
  }, [eventId, showArchived]);

  const activeSourceList = showArchived ? archivedSubmissionsList : submissionsList;

  const activeReviewSub = useMemo(
    () => activeSourceList.find((s) => s.id === reviewSubId) || null,
    [activeSourceList, reviewSubId]
  );

  const applyReviewSubmission = useCallback(
    (sub: Submission | null, kind: 'initial' | 'refresh') => {
      if (!sub) return;
      setEditedPlayerIds(sub.contributingPlayerIds || []);
      setEditedCompletedAtMs(sub.completedAt ?? null);
      setFeedbackNotes(sub.adminFeedback || '');
      if (kind === 'initial') {
        setFeedbackPresetId(DEFAULT_PRESET.id);
        setCompletionTimePolicy(DEFAULT_PRESET.defaultCompletionTimePolicy);
        setShowNeedsActionForm(false);
      }
    },
    []
  );

  const guard = useLiveSubmissionGuard({
    mode: 'require_existing',
    onHydrate: applyReviewSubmission,
  });

  const { receiveSnapshot, reset: resetGuard } = guard;
  const loadedRevision = guard.state.loadedRevision;
  const remoteConflict = guard.state.remoteConflict;
  const isRemotelyRemoved = guard.state.isRemotelyRemoved;
  const displayReviewSub = reviewSubId ? guard.state.loadedSubmission ?? activeReviewSub : null;

  // Hydrate or live-refresh active review modal without clobbering unsaved edits
  useEffect(() => {
    if (!reviewSubId) {
      resetGuard();
      return;
    }

    if (selfArchivingRef.current && !activeReviewSub) {
      return;
    }

    receiveSnapshot(reviewSubId, activeReviewSub);
  }, [reviewSubId, activeReviewSub, receiveSnapshot, resetGuard]);

  const filteredAndSorted = useMemo(
    () =>
      filterAndSortReviewQueue({
        submissions: activeSourceList,
        statusFilters,
        teamFilter,
        searchTerm,
        tiles,
        teams,
        sortCol,
        sortDir,
      }),
    [activeSourceList, statusFilters, teamFilter, searchTerm, tiles, teams, sortCol, sortDir]
  );

  const pendingQueueCount = useMemo(
    () =>
      submissionsList.filter((s) => s.status === 'submitted' || s.status === 'needs_action')
        .length,
    [submissionsList]
  );

  if (!modAccess) {
    return (
      <div style={{ padding: '3rem 1.5rem', maxWidth: '800px', margin: '0 auto', textAlign: 'center' }}>
        <div className="card">
          <ShieldAlert size={48} color="var(--danger)" style={{ marginBottom: '1rem' }} />
          <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Moderator Access Required</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            You need Event Mod or Event Admin permissions for this event to review submissions.
          </p>
        </div>
      </div>
    );
  }

  const markDirty = () => {
    guard.markDirty();
  };

  const handleSort = (col: ReviewSortColumn) => {
    if (sortCol === col) {
      setSortDir((prev) => (prev === 'ascending' ? 'descending' : 'ascending'));
    } else {
      setSortCol(col);
      setSortDir(col === 'submittedAt' || col === 'lastEdited' ? 'descending' : 'ascending');
    }
  };

  const toggleRosterContributor = (uid: string) => {
    markDirty();
    setEditedPlayerIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handlePresetChange = (presetId: string) => {
    markDirty();
    setFeedbackPresetId(presetId);
    const preset = MODERATION_FEEDBACK_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      setCompletionTimePolicy(preset.defaultCompletionTimePolicy);
    }
  };

  const handleLoadLatest = () => {
    guard.acceptRemote();
  };

  const isViewingArchivedSub = Boolean(displayReviewSub?.isArchived);
  const canActOnReview = canModerate && !isRemotelyRemoved && !isViewingArchivedSub;
  const activeTeamRoster = displayReviewSub ? teams[displayReviewSub.teamId]?.roster || [] : [];
  const selectedPreset =
    MODERATION_FEEDBACK_PRESETS.find((p) => p.id === feedbackPresetId) || DEFAULT_PRESET;
  const selfTeamWarning = isSelfTeamReview({ teamId: policy.userTeamId }, displayReviewSub);

  const handleCloseReview = () => {
    selfArchivingRef.current = false;
    resetGuard();
    setReviewSubId(null);
  };

  const handleModerate = async (
    targetStatus?: SubmissionStatus,
    options?: {
      archive?: boolean;
      feedback?: string | null;
      completionTimePolicy?: CompletionTimePolicy;
    }
  ) => {
    if (!displayReviewSub || !userProfile || !canActOnReview) return;
    if (policy.preview.isReadOnly) {
      addToast({
        type: 'info',
        title: 'Preview Mode',
        message: 'No changes were saved while in View As preview mode.',
      });
      return;
    }
    setActionInProgress(true);
    if (options?.archive) {
      selfArchivingRef.current = true;
    }
    try {
      const { ids, names } = resolveContributors(editedPlayerIds, activeTeamRoster, {
        existing: displayReviewSub,
      });

      const originalCompletedAt = displayReviewSub.completedAt ?? null;
      const hasCompletedAtEdit =
        displayReviewSub.status !== 'partially_complete' &&
        editedCompletedAtMs !== originalCompletedAt;
      const shouldApplyOverride =
        hasCompletedAtEdit &&
        targetStatus !== 'partially_complete' &&
        !(targetStatus === 'needs_action' && options?.completionTimePolicy === 'reset');

      await moderateSubmission({
        submissionId: displayReviewSub.id,
        eventId,
        reviewer: {
          uid: userProfile.uid,
          discordId: userProfile.discordId,
          displayName: userProfile.displayName,
        },
        newStatus: targetStatus,
        feedback: options?.feedback,
        completionTimePolicy: options?.completionTimePolicy,
        completedAtOverride: shouldApplyOverride ? editedCompletedAtMs : undefined,
        contributingPlayerIds: ids,
        contributingPlayers: names,
        archive: options?.archive,
        expectedRevision: loadedRevision,
      });

      addToast({
        type: 'success',
        title: options?.archive ? 'Submission Archived' : 'Submission Updated',
        message: options?.archive
          ? `${displayReviewSub.tileId} archived.`
          : `${displayReviewSub.tileId} updated to ${targetStatus || displayReviewSub.status}.`,
      });
      resetGuard();
      setReviewSubId(null);
    } catch (err: unknown) {
      if (err instanceof SubmissionConflictError) {
        guard.recordSaveConflict(err.latestSubmission, err.actorName);
        addToast({
          type: 'error',
          title: 'Conflict Detected',
          message: err.message,
        });
      } else {
        addToast({
          type: 'error',
          title: 'Moderation Failed',
          message: err instanceof Error ? err.message : 'Could not update submission.',
        });
      }
    } finally {
      selfArchivingRef.current = false;
      setActionInProgress(false);
    }
  };

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1450px', margin: '0 auto', width: '100%' }}>
      {/* Header */}
      <div
        className="card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <h1 style={{ fontSize: '1.45rem', margin: 0 }}>Moderation & Review Hub</h1>
            <span className="badge badge-unlocked">Mod Queue</span>
            {isArchived && <span className="badge badge-locked">Archived (Read-Only)</span>}
            {isOffline && <span className="badge badge-needs-action">Offline (Read-Only)</span>}
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.88rem' }}>
            Review multi-link evidence, adjust completion times, issue feedback, and manage manual score adjustments.
          </p>
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={useUtc}
            onChange={(e) => setUseUtc(e.target.checked)}
          />
          <span>UTC Timestamps</span>
        </label>
      </div>

      {/* Tab Bar */}
      {policy.preview.isReadOnly && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.7rem 1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(245, 158, 11, 0.14)',
            border: '1px solid rgba(245, 158, 11, 0.45)',
            color: '#fbbf24',
            fontSize: '0.86rem',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <AlertTriangle size={16} />
          <span>
            <strong>Preview Mode:</strong> Moderation &amp; score adjustment controls are interactive for testing, but actions will not be saved.
          </span>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn ${activeTab === 'queue' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('queue')}
        >
          <ClipboardCheck size={15} />
          <span>Review Queue ({pendingQueueCount})</span>
        </button>
        <button
          type="button"
          className={`btn ${activeTab === 'adjustments' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('adjustments')}
        >
          <Scale size={15} />
          <span>
            Score Adjustments{activeAdjustmentsCount > 0 ? ` (${activeAdjustmentsCount})` : ''}
          </span>
        </button>
      </div>

      {activeTab === 'adjustments' ? (
        <ScoreAdjustmentsTab
          eventId={eventId}
          useUtc={useUtc}
          canManageAdjustments={policy.reviewQueue.canManageAdjustments}
          isEventAdmin={policy.isEventAdmin}
          isArchived={isArchived}
          isOffline={isOffline}
          isPreviewReadOnly={policy.preview.isReadOnly}
          onActiveCountChange={setActiveAdjustmentsCount}
        />
      ) : (
        <>
          {/* Filter Bar */}
          <div
            className="card"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '1rem',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '1.25rem',
            }}
          >
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center', flex: 1 }}>
              <div style={{ position: 'relative', minWidth: '220px', flex: '1 1 220px', maxWidth: '320px' }}>
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
                <input
                  type="search"
                  className="input"
                  style={{ paddingLeft: '32px' }}
                  placeholder="Search tile, team, player..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>

              <select
                className="input"
                style={{ width: 'auto', minWidth: '170px' }}
                value={teamFilter}
                onChange={(e) => setTeamFilter(e.target.value)}
                aria-label="Filter by team"
              >
                <option value="all">All Teams</option>
                {Object.values(teams).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                className={`btn ${showArchived ? 'btn-primary' : 'btn-secondary'}`}
                aria-pressed={showArchived}
                style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                onClick={() => setShowArchived((prev) => !prev)}
                title="Load and inspect archived submissions in read-only mode (no extra reads until enabled)"
              >
                <Archive size={14} />
                <span>{showArchived ? 'Showing Archived' : 'Show Archived'}</span>
              </button>
            </div>

        {/* Status Checkboxes */}
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          {REVIEW_QUEUE_STATUS_ORDER.map((key) => {
            const count = activeSourceList.filter((s) => s.status === key).length;
            return (
              <label
                key={key}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 10px',
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: statusFilters[key]
                    ? 'rgba(0, 210, 255, 0.1)'
                    : 'var(--bg-surface-elevated)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={statusFilters[key]}
                  onChange={(e) =>
                    setStatusFilters((prev) => ({ ...prev, [key]: e.target.checked }))
                  }
                />
                <span>
                  {TILE_STATUS_META[key].filterLabel} ({count})
                </span>
              </label>
            );
          })}
        </div>
      </div>

      {showArchived && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.65rem 1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(100, 116, 139, 0.16)',
            border: '1px solid var(--border-strong)',
            color: 'var(--text-secondary)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.84rem',
          }}
        >
          <Archive size={16} />
          <span>
            <strong>Viewing Archived Submissions (Read-Only):</strong> Evidence and full audit history are preserved here. Toggle <em>Showing Archived</em> off to return to the active queue.
          </span>
        </div>
      )}

      {/* Sortable Review Table */}
      <div className="card">
        <div
          className="table-scroll-region"
          role="region"
          aria-labelledby="review-queue-caption"
          tabIndex={0}
        >
          <table className="sortable-table">
            <caption id="review-queue-caption" className="sr-only-live">
              Submissions moderation queue
            </caption>
            <thead>
              <tr>
                {(
                  [
                    { key: 'status', label: 'Status' },
                    { key: 'tileId', label: 'Tile ID' },
                    { key: 'tileName', label: 'Tile Name' },
                    { key: 'teamName', label: 'Team' },
                    { key: 'submittedAt', label: 'Created' },
                    { key: 'lastEdited', label: 'Last Edited' },
                  ] as const
                ).map((col) => (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={sortCol === col.key ? sortDir : undefined}
                  >
                    <button type="button" onClick={() => handleSort(col.key)}>
                      <span>{col.label}</span>
                      <ArrowUpDown size={13} aria-hidden="true" />
                    </button>
                  </th>
                ))}
                <th scope="col">Players</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
                    No submissions match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((sub) => {
                  const tileTitle = tiles[sub.tileId]?.name || sub.tileName || sub.tileId;
                  const teamObj = teams[sub.teamId];
                  return (
                    <tr key={sub.id}>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                          <span className={`badge badge-${sub.status.replace('_', '-')}`}>
                            {sub.status.replace('_', ' ')}
                          </span>
                          {sub.isArchived && (
                            <span className="badge badge-locked" style={{ fontSize: '0.62rem' }}>
                              Archived
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}>{sub.tileId}</td>
                      <td>
                        <strong>{tileTitle}</strong>
                      </td>
                      <td>
                        <span style={{ color: teamObj?.color || 'var(--text-primary)', fontWeight: 600 }}>
                          {teamObj?.name || sub.teamName || sub.teamId}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {formatDateTime(sub.submittedAt, useUtc)}
                      </td>
                      <td style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {formatDateTime(getSubmissionLastEditedAt(sub), useUtc)}
                      </td>
                      <td style={{ fontSize: '0.82rem' }}>
                        {(() => {
                          const roster = teamObj?.roster || [];
                          const byUid = new Map(roster.map((m) => [m.uid, m.displayName]));
                          const ids = sub.contributingPlayerIds || [];
                          const fallbackNames = sub.contributingPlayers || [];
                          const names =
                            ids.length > 0
                              ? ids.map((id, idx) => byUid.get(id) || fallbackNames[idx] || id)
                              : fallbackNames;
                          return names.length ? names.join(', ') : '—';
                        })()}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                          onClick={() => setReviewSubId(sub.id)}
                        >
                          Review
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Detailed Review Modal */}
      {displayReviewSub && (
        <ModalDialog
          isOpen={Boolean(displayReviewSub)}
          onClose={handleCloseReview}
          maxWidth="760px"
          title={
            <>
              <span className={`badge badge-${displayReviewSub.status.replace('_', '-')}`}>
                {displayReviewSub.status.replace('_', ' ')}
              </span>
              {displayReviewSub.isArchived && (
                <span className="badge badge-locked">Archived</span>
              )}
              <span>
                {displayReviewSub.tileId}:{' '}
                {tiles[displayReviewSub.tileId]?.name || displayReviewSub.tileName || displayReviewSub.tileId}
              </span>
            </>
          }
          subtitle={
            <span>
              Team:{' '}
              <strong>
                {teams[displayReviewSub.teamId]?.name || displayReviewSub.teamName || displayReviewSub.teamId}
              </strong>{' '}
              • Submitted by{' '}
              <strong>
                {(() => {
                  const roster = teams[displayReviewSub.teamId]?.roster || [];
                  const match = roster.find(
                    (m) =>
                      (displayReviewSub.submittedBy.uid &&
                        m.uid === displayReviewSub.submittedBy.uid) ||
                      m.discordId === displayReviewSub.submittedBy.discordId
                  );
                  return match?.displayName || displayReviewSub.submittedBy.displayName;
                })()}
              </strong>
              {displayReviewSub.completedAt && (
                <>
                  {' '}
                  • Completed: <strong>{formatDateTime(displayReviewSub.completedAt, useUtc)}</strong>
                </>
              )}
            </span>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
            {isViewingArchivedSub && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(100, 116, 139, 0.16)',
                  border: '1px solid var(--border-strong)',
                  color: 'var(--text-secondary)',
                  fontSize: '0.85rem',
                }}
              >
                <Archive size={16} />
                <span>
                  <strong>Archived Submission (Read-Only):</strong> Evidence and audit history are preserved for reference. Moderation actions are disabled.
                </span>
              </div>
            )}

            {selfTeamWarning && !isViewingArchivedSub && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(245, 158, 11, 0.14)',
                  border: '1px solid #f59e0b',
                  color: '#fbbf24',
                  fontSize: '0.85rem',
                }}
              >
                <AlertTriangle size={16} />
                <span>
                  <strong>Your Team&apos;s Submission:</strong> Avoid moderating your own team&apos;s
                  submission when another moderator is available.
                </span>
              </div>
            )}

            {isRemotelyRemoved && remoteConflict && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(239, 68, 68, 0.16)',
                  border: '1px solid #ef4444',
                  color: '#fca5a5',
                  fontSize: '0.85rem',
                }}
              >
                <Archive size={16} />
                <span>
                  This submission was archived or removed by{' '}
                  <strong>{remoteConflict.actorName}</strong> while this review was open.
                  Moderation actions are disabled.
                </span>
              </div>
            )}

            {!isRemotelyRemoved && remoteConflict && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(245, 158, 11, 0.16)',
                  border: '1px solid #f59e0b',
                  color: '#fbbf24',
                  fontSize: '0.85rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertTriangle size={16} />
                  <span>
                    Updated by <strong>{remoteConflict.actorName}</strong> while this review was open.
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                  onClick={handleLoadLatest}
                >
                  <RefreshCw size={13} />
                  <span>Load Latest</span>
                </button>
              </div>
            )}

            {/* Evidence List */}
            <div>
              <h3 style={{ fontSize: '0.92rem', marginBottom: '0.5rem' }}>Submitted Evidence</h3>
              {displayReviewSub.evidence && displayReviewSub.evidence.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {displayReviewSub.evidence.map((ev, idx) => (
                    <div
                      key={ev.id || idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        padding: '8px 12px',
                        borderRadius: '6px',
                        backgroundColor: 'var(--bg-surface-elevated)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>
                          {ev.label || `Evidence ${idx + 1}`}
                        </div>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                          {ev.url || '(no URL)'}
                        </div>
                      </div>
                      {ev.url && (
                        <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                            onClick={() => {
                              setLightboxUrl(ev.url);
                              setLightboxZoom(1);
                            }}
                          >
                            <ZoomIn size={14} />
                            <span>Zoom</span>
                          </button>
                          <a
                            href={ev.url}
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-secondary"
                            style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                          >
                            <ExternalLink size={14} />
                          </a>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>No evidence attached.</div>
              )}
            </div>

            {displayReviewSub.notes && (
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--bg-surface-elevated)',
                  fontSize: '0.85rem',
                }}
              >
                <strong>Player Notes:</strong> {displayReviewSub.notes}
              </div>
            )}

            {/* Edit Contributing Players */}
            <div>
              <h3 style={{ fontSize: '0.92rem', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Users size={15} />
                <span>Contributing Players (Editable by Mod)</span>
              </h3>
              {activeTeamRoster.length > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                  {activeTeamRoster.map((m) => {
                    const active = editedPlayerIds.includes(m.uid);
                    return (
                      <button
                        key={m.uid}
                        type="button"
                        disabled={!canActOnReview}
                        onClick={() => toggleRosterContributor(m.uid)}
                        className={`btn ${active ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ padding: '4px 10px', fontSize: '0.78rem', borderRadius: 'var(--radius-full)' }}
                      >
                        {m.displayName}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  {displayReviewSub.contributingPlayers?.length
                    ? displayReviewSub.contributingPlayers.join(', ')
                    : 'None'}
                </div>
              )}
            </div>

            {/* Completion Time Editor (non-draft submissions only) */}
            {displayReviewSub.status !== 'partially_complete' && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'var(--bg-surface-elevated)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <label
                  htmlFor="mod-completed-at-input"
                  style={{ fontSize: '0.85rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  <Clock size={14} />
                  <span>Completion Time ({useUtc ? 'UTC' : 'Local'})</span>
                  <HelpTip
                    label="About Completion Time"
                    text="Used for tie-breakers and Race Finish timing. Edit to match Discord screenshot post time; changes are recorded in the audit log."
                  />
                </label>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    id="mod-completed-at-input"
                    type="datetime-local"
                    step="1"
                    className="input"
                    style={{ maxWidth: '280px' }}
                    disabled={!canActOnReview}
                    value={formatTimestampForDateTimeInput(editedCompletedAtMs, useUtc)}
                    onChange={(e) => {
                      markDirty();
                      setEditedCompletedAtMs(
                        parseDateTimeInputToTimestamp(e.target.value, useUtc)
                      );
                    }}
                  />
                  {editedCompletedAtMs !== (displayReviewSub.completedAt ?? null) && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                      onClick={() => setEditedCompletedAtMs(displayReviewSub.completedAt ?? null)}
                    >
                      <RotateCcw size={13} />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Needs Action Feedback Form */}
            {showNeedsActionForm && canActOnReview && (
              <div
                style={{
                  padding: '12px',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(245, 158, 11, 0.1)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <strong style={{ fontSize: '0.88rem', color: '#fbbf24' }}>
                  Request Changes (Needs Action)
                </strong>
                <select
                  className="input"
                  value={feedbackPresetId}
                  onChange={(e) => handlePresetChange(e.target.value)}
                  aria-label="Feedback reason"
                >
                  <optgroup label="Minor Fix — Keeps Completion Time">
                    {MINOR_FIX_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Incomplete / Invalid — Resets Completion Time">
                    {INCOMPLETE_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </optgroup>
                </select>

                {/* Explicit overridable Completion Time policy toggle */}
                <fieldset
                  style={{
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '6px',
                    padding: '8px 10px',
                    margin: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  <legend style={{ fontSize: '0.78rem', fontWeight: 600, padding: '0 4px', color: 'var(--text-secondary)' }}>
                    Completion Time Policy
                  </legend>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="completionTimePolicy"
                      value="keep"
                      checked={completionTimePolicy === 'keep'}
                      onChange={() => {
                        markDirty();
                        setCompletionTimePolicy('keep');
                      }}
                    />
                    <span>
                      Keep original Completion Time{' '}
                      <span style={{ color: 'var(--text-muted)' }}>
                        (
                        {displayReviewSub.completedAt
                          ? formatDateTime(displayReviewSub.completedAt, useUtc)
                          : displayReviewSub.status === 'submitted' || displayReviewSub.status === 'verified'
                            ? formatDateTime(displayReviewSub.submittedAt, useUtc)
                            : 'none set'}
                        )
                      </span>
                    </span>
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="completionTimePolicy"
                      value="reset"
                      checked={completionTimePolicy === 'reset'}
                      onChange={() => {
                        markDirty();
                        setCompletionTimePolicy('reset');
                      }}
                    />
                    <span>Reset Completion Time (records new time when resubmitted)</span>
                  </label>
                </fieldset>

                <textarea
                  className="input"
                  rows={2}
                  placeholder="Optional extra instructions for the team..."
                  value={feedbackNotes}
                  onChange={(e) => {
                    markDirty();
                    setFeedbackNotes(e.target.value);
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setShowNeedsActionForm(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={actionInProgress}
                    style={{ background: '#f59e0b', color: '#0f172a' }}
                    onClick={() => {
                      const full = feedbackNotes.trim()
                        ? `${selectedPreset.label}: ${feedbackNotes.trim()}`
                        : selectedPreset.label;
                      handleModerate('needs_action', {
                        feedback: full,
                        completionTimePolicy,
                      });
                    }}
                  >
                    <Send size={14} />
                    <span>Send Feedback</span>
                  </button>
                </div>
              </div>
            )}

            {/* Moderation Actions */}
            {canModerate && !isViewingArchivedSub && (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ background: '#10b981', color: '#042f2e' }}
                    disabled={actionInProgress || !canActOnReview}
                    onClick={() => handleModerate('verified', { feedback: null })}
                  >
                    <CheckCircle size={15} />
                    <span>Verify & Award Points</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ color: '#f59e0b' }}
                    disabled={actionInProgress || !canActOnReview}
                    onClick={() => setShowNeedsActionForm((v) => !v)}
                  >
                    <AlertTriangle size={15} />
                    <span>Needs Action</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={actionInProgress || !canActOnReview}
                    onClick={() => handleModerate('partially_complete')}
                  >
                    <RotateCcw size={15} />
                    <span>Revert to Draft</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={actionInProgress || !canActOnReview}
                    onClick={() => handleModerate(undefined)}
                  >
                    <span>Save Edits</span>
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={actionInProgress || !canActOnReview}
                  onClick={() => handleModerate(undefined, { archive: true })}
                >
                  <Archive size={15} />
                  <span>Archive</span>
                </button>
              </div>
            )}

            {/* Structured Audit History */}
            <div>
              <h3 style={{ fontSize: '0.92rem', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <History size={15} />
                <span>Audit Trail ({displayReviewSub.history?.length || 0})</span>
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '240px', overflowY: 'auto' }}>
                {[...(displayReviewSub.history || [])]
                  .sort((a, b) => b.timestamp - a.timestamp)
                  .map((entry, idx) => (
                    <div
                      key={idx}
                      style={{
                        padding: '10px',
                        borderRadius: '6px',
                        backgroundColor: 'var(--bg-surface-elevated)',
                        border: '1px solid var(--border-subtle)',
                        fontSize: '0.8rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px', marginBottom: '4px' }}>
                        <strong>{entry.action}</strong>
                        <span style={{ color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <Clock size={12} />
                          {formatDateTime(entry.timestamp, useUtc)}
                        </span>
                      </div>
                      <div style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '4px' }}>
                        <User size={12} />
                        <span>
                          {entry.actorName} ({entry.actorId})
                        </span>
                      </div>
                      {entry.changes && entry.changes.length > 0 && (
                        <ul style={{ margin: '4px 0 0 1rem', padding: 0 }}>
                          {entry.changes.map((c, ci) => (
                            <li key={ci} style={{ marginBottom: '2px' }}>
                              <strong>{c.field}:</strong>{' '}
                              <span style={{ color: '#f87171' }}>{c.from || '(empty)'}</span> →{' '}
                              <span style={{ color: '#34d399' }}>{c.to || '(empty)'}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {entry.notes && (
                        <div style={{ marginTop: '4px', fontStyle: 'italic', color: 'var(--text-muted)' }}>
                          Note: &quot;{entry.notes}&quot;
                        </div>
                      )}
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </ModalDialog>
      )}

      {/* Evidence Lightbox */}
      <ModalDialog
        isOpen={Boolean(lightboxUrl)}
        onClose={() => setLightboxUrl(null)}
        maxWidth="900px"
        title="Evidence Preview"
      >
        {lightboxUrl && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setLightboxZoom((z) => Math.min(3, z + 0.25))}
              >
                <ZoomIn size={15} />
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setLightboxZoom((z) => Math.max(0.5, z - 0.25))}
              >
                <ZoomOut size={15} />
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => setLightboxZoom(1)}>
                <RotateCcw size={15} />
              </button>
              <span style={{ fontSize: '0.85rem' }}>{Math.round(lightboxZoom * 100)}%</span>
              <a href={lightboxUrl} target="_blank" rel="noreferrer" className="btn btn-secondary">
                <ExternalLink size={14} />
                <span>Open Original</span>
              </a>
            </div>
            <div style={{ overflow: 'auto', maxHeight: '70vh', maxWidth: '100%' }}>
              <img
                src={lightboxUrl}
                alt="Evidence Full View"
                style={{
                  transform: `scale(${lightboxZoom})`,
                  transformOrigin: 'top center',
                  maxWidth: '100%',
                  maxHeight: '65vh',
                  borderRadius: '8px',
                }}
              />
            </div>
          </div>
        )}
      </ModalDialog>
        </>
      )}
    </div>
  );
};
