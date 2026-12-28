import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Send,
  Save,
  Plus,
  Trash2,
  Users,
  ExternalLink,
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle,
  RotateCcw,
  WifiOff,
  Archive,
  RefreshCw,
  Lock,
  Film,
  MessageSquare,
} from 'lucide-react';
import type { EvidenceItem, Submission, TileDefinition, TileProgressStatus } from '../../types';
import { useAuthStore } from '../../stores/authStore';
import { useTeamStore } from '../../stores/teamStore';
import { useEventStore } from '../../stores/eventStore';
import { useUIStore } from '../../stores/uiStore';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import { usePreviewMutationGuard } from '../../hooks/usePreviewMutationGuard';
import { useLiveSubmissionGuard } from '../../hooks/useLiveSubmissionGuard';
import { PreviewReadOnlyBanner } from '../../components/layout/ViewAsControls';
import { subscribeTeamTileSubmission, saveTeamSubmission } from '../../services/firestore/submission';
import { resolveUseTilePoints } from '../../domain/conditions';
import {
  describeEvidenceLinkPolicy,
  getEvidenceUrlPlaceholder,
  resolveEvidenceLinkPolicy,
  validateSingleEvidenceUrl,
} from '../../domain/evidenceLinks';
import {
  isPreviewableImageUrl,
  resolveContributors,
  shouldPromptMissingContributors,
  SubmissionConflictError,
  validateSubmissionEvidence,
} from '../../domain/submission';
import { resolveContributorDisplays } from '../../domain/roster';
import { resolveTeamColors } from '../../domain/teamColors';
import { TeamColorSwatch } from '../../components/ui/TeamSwatch';
import { PlayerAvatar } from '../../components/ui/PlayerAvatar';
import { StatusBanner } from '../../components/ui/StatusBanner';
import { HelpTip } from '../../components/ui/HelpTip';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { ImageLightboxModal } from '../../components/ui/ImageLightboxModal';
import { TileDescriptionMarkdown } from '../../components/board/TileDescriptionMarkdown';
import { TileIdentityEmblem } from '../../components/board/TileIdentityEmblem';
import { resolveTileIdentityStamp } from '../../utils/tileIconStamp';
import { createLogger } from '../../utils/logger';

const log = createLogger('Board');

interface SubmissionModalProps {
  tile: TileDefinition | null;
  teamId: string | null;
  status: TileProgressStatus;
  isOpen: boolean;
  onClose: () => void;
}

const makeEmptyEvidence = (index: number): EvidenceItem => ({
  id: `ev_${Date.now().toString(36)}_${index}`,
  label: '',
  url: '',
});

export const SubmissionModal: React.FC<SubmissionModalProps> = ({
  tile,
  teamId,
  status,
  isOpen,
  onClose,
}) => {
  const { userProfile } = useAuthStore();
  const { eventId, config } = useEventStore();
  const { teams, teamProgress } = useTeamStore();
  const addToast = useUIStore((s) => s.addToast);
  const policy = useEventAccessPolicy();
  const { isPreviewReadOnly, blockIfPreview } = usePreviewMutationGuard();

  const isArchived = policy.isArchived;
  const isOffline = policy.isOffline;
  const hasTeam = Boolean(teamId);
  const isMyTeam = Boolean(teamId && policy.submission.isOwnTeam(teamId));
  const hidePoints = !resolveUseTilePoints(config);

  const currentTeam = teamId ? teams[teamId] || null : null;
  const currentTeamColors = currentTeam ? resolveTeamColors(currentTeam) : null;
  const currentProgress = teamId ? teamProgress[teamId] || null : null;
  const tileState = tile && currentProgress ? currentProgress.tileStates[tile.id] : null;

  const [evidenceItems, setEvidenceItems] = useState<EvidenceItem[]>([makeEmptyEvidence(1)]);
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; alt: string } | null>(null);
  const [showNoContributorsConfirm, setShowNoContributorsConfirm] = useState(false);
  const [pendingSubmitActionLabel, setPendingSubmitActionLabel] = useState<string | undefined>(
    undefined
  );

  const tileStateRef = useRef(tileState);
  tileStateRef.current = tileState;

  const applySubmissionToForm = useCallback(
    (sub: Submission | null, kind: 'initial' | 'refresh') => {
      setError(null);

      const stateFallback = kind === 'initial' ? tileStateRef.current : null;

      if (sub) {
        setEvidenceItems(
          sub.evidence && sub.evidence.length > 0
            ? sub.evidence
            : sub.evidenceUrl
              ? [{ id: 'ev_1', label: 'Evidence 1', url: sub.evidenceUrl }]
              : [makeEmptyEvidence(1)]
        );
        setSelectedPlayerIds(
          sub.contributingPlayerIds && sub.contributingPlayerIds.length > 0
            ? sub.contributingPlayerIds
            : []
        );
        setNotes(sub.notes || '');
      } else if (stateFallback) {
        setEvidenceItems(
          stateFallback.evidence && stateFallback.evidence.length > 0
            ? stateFallback.evidence
            : stateFallback.evidenceUrl
              ? [{ id: 'ev_1', label: 'Evidence 1', url: stateFallback.evidenceUrl }]
              : [makeEmptyEvidence(1)]
        );
        setSelectedPlayerIds(stateFallback.playerIds || []);
        setNotes('');
      } else {
        setEvidenceItems([makeEmptyEvidence(1)]);
        setSelectedPlayerIds([]);
        setNotes('');
      }
    },
    []
  );

  const guard = useLiveSubmissionGuard({
    mode: 'allow_empty',
    onHydrate: applySubmissionToForm,
  });

  const existingSub = guard.state.loadedSubmission;
  const loadingSub = !guard.state.hydrated;
  const loadedRevision = guard.state.loadedRevision;
  const remoteConflict = guard.state.remoteConflict;
  const { receiveSnapshot, receiveFallbackSnapshot, reset: resetGuard } = guard;

  const effectiveStatus: TileProgressStatus = existingSub?.status ?? status;
  const allowEdit = Boolean(teamId && policy.submission.canEdit(teamId, effectiveStatus));
  // Only members of the viewed team and Event Admins in God View see full evidence, feedback, and notes
  // on the Board modal (Mods/Admins always have full access in Review Queue).
  const canViewDetails = policy.submission.canViewDetails(teamId);

  const entityKey = isOpen && tile ? `${eventId}:${teamId ?? 'no-team'}:${tile.id}` : null;

  // Live 1-doc subscription while modal is open (only when authorized to view full details)
  useEffect(() => {
    if (!entityKey || !tile) {
      resetGuard();
      setLightbox(null);
      setShowNoContributorsConfirm(false);
      setPendingSubmitActionLabel(undefined);
      return;
    }
    let active = true;
    resetGuard(entityKey);
    setError(null);
    setLightbox(null);
    setShowNoContributorsConfirm(false);
    setPendingSubmitActionLabel(undefined);

    if (!canViewDetails || !teamId) {
      receiveFallbackSnapshot(entityKey, null);
      return;
    }

    const unsubscribe = subscribeTeamTileSubmission(
      eventId,
      teamId,
      tile.id,
      (sub) => {
        if (!active) return;
        receiveSnapshot(entityKey, sub);
      },
      (err) => {
        if (!active) return;
        log.warn('Could not subscribe to tile submission:', err);
        receiveFallbackSnapshot(entityKey, null);
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [
    entityKey,
    eventId,
    teamId,
    tile?.id,
    canViewDetails,
    resetGuard,
    receiveSnapshot,
    receiveFallbackSnapshot,
  ]);

  const effectiveEvidencePolicy = useMemo(
    () => resolveEvidenceLinkPolicy(config.evidenceLinkPolicy),
    [config.evidenceLinkPolicy]
  );
  const policySummary = useMemo(
    () => describeEvidenceLinkPolicy(effectiveEvidencePolicy, config.discordGuildId),
    [effectiveEvidencePolicy, config.discordGuildId]
  );
  const evidenceUrlPlaceholder = useMemo(
    () => getEvidenceUrlPlaceholder(effectiveEvidencePolicy),
    [effectiveEvidencePolicy]
  );

  if (!isOpen || !tile) return null;

  const roster = currentTeam?.roster || [];

  const markDirty = () => {
    guard.markDirty();
  };

  const togglePlayerId = (uid: string) => {
    markDirty();
    setSelectedPlayerIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleAddEvidence = () => {
    markDirty();
    setEvidenceItems((prev) => [...prev, makeEmptyEvidence(prev.length + 1)]);
  };

  const handleUpdateEvidence = (id: string, field: 'label' | 'url', value: string) => {
    markDirty();
    setEvidenceItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const handleRemoveEvidence = (id: string) => {
    markDirty();
    setEvidenceItems((prev) =>
      prev.length <= 1 ? [makeEmptyEvidence(1)] : prev.filter((item) => item.id !== id)
    );
  };

  const handleLoadLatest = () => {
    guard.acceptRemote();
  };

  const handleSave = async (
    targetStatus: 'partially_complete' | 'submitted',
    actionLabel?: string,
    options?: {
      overridePlayerIds?: string[];
      skipEmptyContributorsCheck?: boolean;
    }
  ) => {
    setError(null);
    if (!teamId) {
      setError('Select a team before submitting.');
      return;
    }
    if (!userProfile) {
      setError('Please sign in with Discord before submitting.');
      return;
    }

    const validation = validateSubmissionEvidence(evidenceItems, targetStatus, {
      policy: config.evidenceLinkPolicy,
      eventGuildId: config.discordGuildId,
    });
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    const effectiveSelectedIds = options?.overridePlayerIds ?? selectedPlayerIds;
    if (
      !options?.skipEmptyContributorsCheck &&
      shouldPromptMissingContributors(targetStatus, effectiveSelectedIds)
    ) {
      setPendingSubmitActionLabel(actionLabel);
      setShowNoContributorsConfirm(true);
      return;
    }

    if (blockIfPreview()) return;

    setIsSaving(true);
    try {
      const { ids, names } = resolveContributors(effectiveSelectedIds, roster, {
        actor: { uid: userProfile.uid, displayName: userProfile.displayName },
        existing: existingSub,
      });

      const saved = await saveTeamSubmission({
        eventId,
        tileId: tile.id,
        tileName: tile.name || tile.id,
        teamId,
        teamName: currentTeam?.name || teamId,
        actor: {
          uid: userProfile.uid,
          discordId: userProfile.discordId,
          displayName: userProfile.displayName,
          avatarUrl: userProfile.avatarUrl,
        },
        contributingPlayerIds: ids,
        contributingPlayers: names,
        evidence: validation.evidence,
        notes: notes.trim() || null,
        targetStatus,
        actionLabel,
        existingSubmissionId: existingSub?.id ?? null,
        expectedRevision: loadedRevision,
        evidenceLinkPolicy: config.evidenceLinkPolicy,
        eventGuildId: config.discordGuildId,
      });

      guard.commitSaved(saved);
      const invalidDraftLinks =
        targetStatus === 'partially_complete'
          ? validation.evidence.filter(
              (item) =>
                item.url.trim().length > 0 &&
                !validateSingleEvidenceUrl(
                  item.url,
                  config.evidenceLinkPolicy,
                  config.discordGuildId
                ).ok
            ).length
          : 0;
      addToast({
        type: invalidDraftLinks > 0 ? 'warning' : 'success',
        title: targetStatus === 'submitted' ? 'Evidence Submitted' : 'Draft Saved',
        message:
          targetStatus === 'submitted'
            ? `${tile.id} submitted for review.`
            : invalidDraftLinks > 0
              ? `${tile.id} saved as draft (${invalidDraftLinks} link${invalidDraftLinks > 1 ? 's' : ''} need${invalidDraftLinks === 1 ? 's' : ''} fixing before submitting).`
              : `${tile.id} saved as draft (Partially Complete).`,
      });
      onClose();
    } catch (err: unknown) {
      if (err instanceof SubmissionConflictError) {
        guard.recordSaveConflict(err.latestSubmission, err.actorName);
        setError(err.message);
      } else {
        log.error('Submission save failed:', err);
        setError(err instanceof Error ? err.message : 'Failed to save submission.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const isAlreadyVerified = effectiveStatus === 'verified';
  const isNeedsAction = effectiveStatus === 'needs_action';
  const activeFeedback = existingSub?.adminFeedback || tileState?.adminFeedback || null;
  const showFeedbackBanner = hasTeam && canViewDetails && (isNeedsAction || Boolean(activeFeedback));
  const preservedCompletedAt = existingSub?.completedAt ?? tileState?.completedAt ?? null;
  const recordedPlayers =
    existingSub?.contributingPlayers && existingSub.contributingPlayers.length > 0
      ? existingSub.contributingPlayers
      : tileState?.players ?? [];
  const creditedContributors = resolveContributorDisplays({
    playerIds: tileState?.playerIds,
    fallbackNames: tileState?.players,
    roster,
  });
  const hasRecordedEvidence = Boolean(
    existingSub || tileState?.evidence?.length || tileState?.evidenceUrl
  );
  const hideSubmissionSection =
    !hasTeam ||
    !canViewDetails ||
    (!allowEdit && effectiveStatus === 'locked' && !hasRecordedEvidence);
  const tileStamp = resolveTileIdentityStamp(tile);

  const openLightbox = (url: string, alt: string) => {
    setLightbox({ url, alt });
  };

  return (
    <>
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="680px"
      leadingVisual={tileStamp ? <TileIdentityEmblem stamp={tileStamp} size={64} /> : undefined}
      accentColors={
        currentTeamColors
          ? {
              primary: currentTeamColors.primary,
              secondary: currentTeamColors.secondary,
              isSolid: currentTeamColors.isSolid,
            }
          : null
      }
      title={`${tile.id}: ${tile.name}`}
      subtitle={
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '0.15rem' }}>
          <span className={`badge badge-${effectiveStatus.replace('_', '-')}`}>
            {effectiveStatus.replace('_', ' ')}
          </span>
          {!hidePoints && (
            <span className="badge badge-unlocked">{tile.points} pts</span>
          )}
          {hasTeam ? (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              {currentTeamColors && (
                <TeamColorSwatch
                  primary={currentTeamColors.primary}
                  secondary={currentTeamColors.secondary}
                  size={12}
                />
              )}
              <strong style={{ color: 'var(--text-primary)' }}>
                {currentTeam?.name || teamId}
              </strong>
            </span>
          ) : (
            <span>Read-Only Tile Info</span>
          )}
          {tile.tier && <span>• Tier: {tile.tier}</span>}
          {tile.wikiUrl && (
            <a
              href={tile.wikiUrl}
              target="_blank"
              rel="noreferrer"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <span>OSRS Wiki</span>
              <ExternalLink size={12} />
            </a>
          )}
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {tile.description && (
          <TileDescriptionMarkdown
            content={tile.description}
            variant="modal"
            onImageClick={openLightbox}
          />
        )}

        {hasTeam && canViewDetails && remoteConflict && (
          <StatusBanner
            tone="warning"
            icon={<AlertTriangle size={16} />}
            action={
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                onClick={handleLoadLatest}
              >
                <RefreshCw size={13} />
                <span>Load Latest</span>
              </button>
            }
          >
            {remoteConflict.isRemoteRemoved ? (
              'This submission was archived or removed while you were editing.'
            ) : (
              <>
                Updated by <strong>{remoteConflict.actorName}</strong> while you were editing.
              </>
            )}
          </StatusBanner>
        )}

        {hasTeam && canViewDetails && isPreviewReadOnly && allowEdit && (
          <PreviewReadOnlyBanner
            marginBottom="0"
            message={
              <>
                <strong>Preview Mode:</strong> Form is interactive for testing, but submissions will not be saved.
              </>
            }
          />
        )}

        {hasTeam && canViewDetails && isOffline && (
          <StatusBanner tone="warning" icon={<WifiOff size={16} />}>
            Offline Mode: Submissions are disabled until connection is restored.
          </StatusBanner>
        )}

        {isArchived && (
          <StatusBanner tone="neutral" icon={<Archive size={16} />}>
            This event is archived and read-only.
          </StatusBanner>
        )}

        {effectiveStatus === 'locked' && (
          <StatusBanner tone="neutral" icon={<Lock size={16} />}>
            {hasTeam
              ? 'Read-Only View: This tile is locked until its prerequisites are completed.'
              : 'This tile is locked until its prerequisites are completed.'}
          </StatusBanner>
        )}

        {hasTeam &&
          canViewDetails &&
          !allowEdit &&
          policy.isAuthenticated &&
          !isArchived &&
          !isOffline &&
          effectiveStatus !== 'verified' &&
          effectiveStatus !== 'locked' && (
            <StatusBanner tone="neutral" icon={<AlertCircle size={16} />}>
              {policy.board.isBlockedBySetupMode
                ? 'Read-Only View: Board is in Setup Mode.'
                : policy.board.isCensored
                  ? 'Read-Only View: Tile details are censored before the event starts.'
                  : config.captainOnlySubmissions && isMyTeam && !policy.isEventCaptain
                    ? 'Captain-only submissions are enabled — ask your team captain to submit or edit screenshots.'
                    : 'Read-Only View: Only members of this team can submit or edit evidence from the board. Use Review Queue to moderate.'}
            </StatusBanner>
          )}

        {showFeedbackBanner && (
          <StatusBanner
            tone="danger"
            icon={<AlertTriangle size={18} />}
            style={{ padding: '12px 14px' }}
          >
            <div style={{ fontWeight: 700, marginBottom: '4px' }}>
              Moderator Feedback — Action Required
            </div>
            <div style={{ color: 'var(--text-primary)', fontSize: '0.88rem' }}>
              {activeFeedback || 'Moderator requested changes before verifying this tile.'}
            </div>
            <div
              style={{
                marginTop: '6px',
                fontSize: '0.78rem',
                fontWeight: 600,
                color: preservedCompletedAt
                  ? 'var(--status-verified-text)'
                  : 'var(--status-partially-complete-text)',
              }}
            >
              {preservedCompletedAt
                ? `Original Completion Time preserved (${new Date(preservedCompletedAt).toLocaleString()}).`
                : 'Completion Time was reset — submitting again will record a new Completion Time.'}
            </div>
          </StatusBanner>
        )}

        {isAlreadyVerified && (
          <StatusBanner
            tone="success"
            icon={<CheckCircle size={20} />}
            style={{ padding: '12px 14px' }}
          >
            <strong>Tile Verified &amp; Locked</strong>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
              {hidePoints ? 'Completed' : `${tile.points} points awarded`}
              {canViewDetails && tileState?.verifiedBy ? ` • Verified by ${tileState.verifiedBy}` : ''}
            </div>
          </StatusBanner>
        )}

        {error && (
          <StatusBanner tone="danger" icon={<AlertCircle size={16} />} role="alert">
            {error}
          </StatusBanner>
        )}

        {hasTeam && !canViewDetails && creditedContributors.length > 0 && (
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.85rem',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                marginBottom: '8px',
              }}
            >
              <Users size={15} />
              <span>Contributors</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {creditedContributors.map((c) => (
                <span
                  key={c.key}
                  className="sub-contrib-pill"
                  style={{ cursor: 'default' }}
                >
                  <PlayerAvatar name={c.displayName} avatarUrl={c.avatarUrl} size={20} />
                  <span>{c.displayName}</span>
                </span>
              ))}
            </div>
          </div>
        )}

        {hideSubmissionSection ? null : loadingSub ? (
          <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            Loading submission details...
          </div>
        ) : (
          <>
            {/* Multiple Named Evidence Links */}
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '8px',
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <label
                    style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}
                  >
                    {config.evidenceFieldLabel || 'Evidence Links:'}
                  </label>
                  <HelpTip
                    size="wide"
                    label="Accepted evidence links"
                    content={
                      <div className="sub-policy-tip">
                        <div className="sub-policy-tip-title">Accepted Evidence Links</div>
                        <ul className="sub-policy-tip-list">
                          {policySummary.bullets.map((b, i) => (
                            <li key={i}>{b}</li>
                          ))}
                        </ul>
                        {policySummary.discordTip && (
                          <div className="sub-policy-tip-note">
                            <strong>Tip:</strong> In Discord, right-click a message (or tap &amp; hold on mobile) and choose <strong>Copy Message Link</strong>.
                          </div>
                        )}
                        <div className="sub-policy-tip-footnote">
                          You can save a draft anytime, even if a link needs fixing. Submitting for review requires valid links.
                        </div>
                      </div>
                    }
                  />
                </div>
                {allowEdit && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                    onClick={handleAddEvidence}
                  >
                    <Plus size={14} />
                    <span>Add Link</span>
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {evidenceItems.map((ev, idx) => {
                  const trimmedUrl = ev.url.trim();
                  const rawValidation = trimmedUrl
                    ? validateSingleEvidenceUrl(
                        trimmedUrl,
                        effectiveEvidencePolicy,
                        config.discordGuildId
                      )
                    : null;
                  const rowValidation =
                    rawValidation && (!rawValidation.ok || !rawValidation.empty)
                      ? rawValidation
                      : null;
                  const rowStateClass = rowValidation
                    ? rowValidation.ok
                      ? ' is-valid'
                      : ' is-invalid'
                    : '';
                  const rowErrorId = `sub-ev-err-${ev.id}`;
                  const showRowError = Boolean(rowValidation && !rowValidation.ok);
                  const showThumb =
                    Boolean(trimmedUrl) &&
                    isPreviewableImageUrl(trimmedUrl) &&
                    (!rowValidation || rowValidation.ok);

                  return (
                    <div
                      key={ev.id}
                      className={`sub-evidence-row${rowStateClass}`}
                    >
                      <div
                        style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}
                      >
                        <input
                          type="text"
                          className="input"
                          aria-label={`Evidence label ${idx + 1}`}
                          placeholder={`Label (e.g. Drop #${idx + 1})`}
                          value={ev.label}
                          disabled={!allowEdit}
                          onChange={(e) => handleUpdateEvidence(ev.id, 'label', e.target.value)}
                          style={{ flex: '1 1 160px' }}
                        />
                        <input
                          type="url"
                          className="input"
                          aria-label={`Evidence URL ${idx + 1}`}
                          aria-invalid={showRowError ? 'true' : 'false'}
                          aria-describedby={showRowError ? rowErrorId : undefined}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          placeholder={evidenceUrlPlaceholder}
                          value={ev.url}
                          disabled={!allowEdit}
                          onChange={(e) => handleUpdateEvidence(ev.id, 'url', e.target.value)}
                          style={{ flex: '2 1 260px' }}
                        />
                        {allowEdit && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-icon"
                            onClick={() => handleRemoveEvidence(ev.id)}
                            title="Remove evidence link"
                            aria-label={`Remove evidence link ${idx + 1}`}
                            style={{ color: 'var(--danger)' }}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>

                      {rowValidation && (
                        <div
                          id={showRowError ? rowErrorId : undefined}
                          className={`sub-evidence-feedback${rowValidation.ok ? ' is-valid' : ' is-invalid'}`}
                        >
                          <span className="sub-evidence-feedback-text">
                            {rowValidation.ok ? (
                              <>
                                <Check size={13} aria-hidden="true" />
                                <span>{rowValidation.tag}</span>
                              </>
                            ) : (
                              <>
                                <AlertCircle size={13} aria-hidden="true" />
                                <span>
                                  {rowValidation.reason}
                                  {allowEdit ? ' (Drafts still save.)' : ''}
                                </span>
                              </>
                            )}
                          </span>

                          {rowValidation.ok && rowValidation.previewKind === 'discord' && (
                            <span className="sub-evidence-pill sub-evidence-pill--discord">
                              <MessageSquare size={11} aria-hidden="true" />
                              <span>Discord jump link</span>
                            </span>
                          )}
                          {rowValidation.ok && rowValidation.previewKind === 'clip' && (
                            <span className="sub-evidence-pill sub-evidence-pill--clip">
                              <Film size={11} aria-hidden="true" />
                              <span>Video clip link</span>
                            </span>
                          )}
                        </div>
                      )}

                      {showThumb && (
                        <div>
                          <button
                            type="button"
                            className="sub-evidence-thumb"
                            onClick={() => openLightbox(trimmedUrl, ev.label || 'Evidence')}
                            title="Click to zoom image"
                          >
                            <img
                              src={trimmedUrl}
                              alt={ev.label || 'Evidence'}
                              style={{ maxHeight: '72px', maxWidth: '128px', borderRadius: '4px', display: 'block', objectFit: 'cover' }}
                              onError={(e) => {
                                (e.currentTarget.parentElement as HTMLElement | null)?.style.setProperty('display', 'none');
                              }}
                            />
                            <div style={{ fontSize: '0.74rem', lineHeight: 1.35 }}>
                              <strong style={{ color: 'var(--text-primary)', display: 'block' }}>
                                Preview ready
                              </strong>
                              <span>Click thumbnail to zoom</span>
                            </div>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Team Roster Contributors Picker */}
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  flexWrap: 'wrap',
                  marginBottom: '8px',
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Users size={15} />
                  <span>
                    Contributing Team Members
                    {roster.length > 0 && (
                      <span style={{ fontWeight: 500, color: 'var(--text-muted)', marginLeft: '5px' }}>
                        ({selectedPlayerIds.length}/{roster.length})
                      </span>
                    )}
                  </span>
                </label>

                {allowEdit && roster.length > 1 && (
                  <div style={{ display: 'inline-flex', gap: '4px' }}>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                      onClick={() => {
                        markDirty();
                        setSelectedPlayerIds(roster.map((m) => m.uid));
                      }}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: '2px 8px', fontSize: '0.72rem' }}
                      disabled={selectedPlayerIds.length === 0}
                      onClick={() => {
                        markDirty();
                        setSelectedPlayerIds([]);
                      }}
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              {roster.length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  No roster members assigned to this team yet. Admins can assign players
                  in Teams / Users & Roles.
                  {recordedPlayers.length > 0 ? (
                    <div style={{ marginTop: '4px', color: 'var(--text-secondary)' }}>
                      Recorded players: {recordedPlayers.join(', ')}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {roster.map((member) => {
                    const checked = selectedPlayerIds.includes(member.uid);
                    return (
                      <button
                        key={member.uid}
                        type="button"
                        disabled={!allowEdit}
                        aria-pressed={checked}
                        onClick={() => togglePlayerId(member.uid)}
                        className={`sub-contrib-pill${checked ? ' is-selected' : ''}`}
                      >
                        <PlayerAvatar name={member.displayName} avatarUrl={member.avatarUrl} size={20} />
                        <span>{member.displayName}</span>
                        {!member.hasLoggedIn && !member.isLegacyAccount && (
                          <span style={{ fontSize: '0.68rem', opacity: 0.72 }}>(Pre-join)</span>
                        )}
                        {checked && (
                          <span className="sub-contrib-check" aria-hidden="true">
                            <Check size={12} strokeWidth={3} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Notes */}
            <div>
              <label
                htmlFor="submission-notes"
                style={{
                  display: 'block',
                  fontSize: '0.85rem',
                  color: 'var(--text-secondary)',
                  marginBottom: '6px',
                }}
              >
                Notes (Optional)
              </label>
              <textarea
                id="submission-notes"
                className="input"
                rows={3}
                disabled={!allowEdit}
                placeholder="Drop details, KC, timestamps, or comments..."
                value={notes}
                onChange={(e) => {
                  markDirty();
                  setNotes(e.target.value);
                }}
              />
            </div>

            {/* Action Buttons */}
            {allowEdit && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                  gap: '8px',
                  flexWrap: 'wrap',
                  paddingTop: '0.65rem',
                  borderTop: '1px solid var(--border-subtle)',
                }}
              >
                {effectiveStatus === 'submitted' ? (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={isSaving}
                    onClick={() => handleSave('partially_complete', 'Revert to Draft')}
                  >
                    <RotateCcw size={15} />
                    <span>Revert to Draft</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={isSaving}
                    onClick={() => handleSave('partially_complete')}
                  >
                    <Save size={15} />
                    <span>Save Draft</span>
                  </button>
                )}

                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isSaving}
                  onClick={() => handleSave('submitted')}
                >
                  <Send size={15} />
                  <span>
                    {isSaving
                      ? 'Saving...'
                      : isNeedsAction
                        ? 'Resubmit for Verification'
                        : effectiveStatus === 'submitted'
                          ? 'Update Submission'
                          : 'Submit for Verification'}
                  </span>
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </ModalDialog>

    <ModalDialog
      isOpen={showNoContributorsConfirm}
      onClose={() => setShowNoContributorsConfirm(false)}
      maxWidth="480px"
      title="No Contributing Members Selected"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <StatusBanner tone="warning" icon={<AlertTriangle size={18} />}>
          No contributing team members are selected for this submission. MVP credit is split across selected contributors — are you sure you want to submit with no members selected?
        </StatusBanner>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowNoContributorsConfirm(false)}
          >
            Back
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              const label = pendingSubmitActionLabel;
              setShowNoContributorsConfirm(false);
              void handleSave('submitted', label, { skipEmptyContributorsCheck: true });
            }}
          >
            Continue
          </button>
          {roster.length > 0 && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                const label = pendingSubmitActionLabel;
                const allIds = roster.map((m) => m.uid);
                markDirty();
                setSelectedPlayerIds(allIds);
                setShowNoContributorsConfirm(false);
                void handleSave('submitted', label, {
                  overridePlayerIds: allIds,
                  skipEmptyContributorsCheck: true,
                });
              }}
            >
              <Users size={15} />
              <span>Select All ({roster.length}) &amp; Continue</span>
            </button>
          )}
        </div>
      </div>
    </ModalDialog>

    <ImageLightboxModal
      imageUrl={lightbox?.url ?? null}
      alt={lightbox?.alt}
      maxWidth="920px"
      onClose={() => setLightbox(null)}
    />
    </>
  );
};
