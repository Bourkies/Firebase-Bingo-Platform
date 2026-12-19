import React, { useState, useEffect } from 'react';
import {
  Send,
  Save,
  Plus,
  Trash2,
  Image as ImageIcon,
  Users,
  ExternalLink,
  AlertCircle,
  AlertTriangle,
  CheckCircle,
  RotateCcw,
  WifiOff,
  Archive,
} from 'lucide-react';
import type { EvidenceItem, Submission, TileDefinition, TileProgressStatus } from '../../types';
import { isEventMod } from '../../types/user';
import { useAuthStore } from '../../stores/authStore';
import { useTeamStore } from '../../stores/teamStore';
import { useEventStore } from '../../stores/eventStore';
import { useConnectionStore } from '../../stores/connectionStore';
import { useUIStore } from '../../stores/uiStore';
import { getTeamTileSubmission, saveTeamSubmission } from '../../services/firestore';
import { ModalDialog } from '../../components/ui/ModalDialog';
import { createLogger } from '../../utils/logger';

const log = createLogger('Board');

interface SubmissionModalProps {
  tile: TileDefinition | null;
  teamId: string;
  status: TileProgressStatus;
  isOpen: boolean;
  onClose: () => void;
}

const makeEmptyEvidence = (index: number): EvidenceItem => ({
  id: `ev_${Date.now().toString(36)}_${index}`,
  label: '',
  url: '',
});

const isPreviewableImageUrl = (url: string): boolean => {
  if (!url) return false;
  return Boolean(
    url.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i) ||
      url.includes('imgur.com') ||
      url.includes('gyazo.com') ||
      url.includes('discordapp.com') ||
      url.includes('postimg.cc')
  );
};

export const SubmissionModal: React.FC<SubmissionModalProps> = ({
  tile,
  teamId,
  status,
  isOpen,
  onClose,
}) => {
  const { userProfile, eventMember, privilegedViewMode } = useAuthStore();
  const { eventId, events, config } = useEventStore();
  const { teams, teamProgress } = useTeamStore();
  const isOnline = useConnectionStore((s) => s.isOnline);
  const isDbConnected = useConnectionStore((s) => s.isDbConnected);
  const addToast = useUIStore((s) => s.addToast);

  const eventMeta = events.find((e) => e.id === eventId);
  const isArchived = eventMeta?.status === 'archived';
  const isOffline = !isOnline || !isDbConnected;
  const isMod = isEventMod(userProfile, eventMember);
  const isMyTeam = Boolean(userProfile && eventMember?.teamId === teamId);
  const canEditTeamSubmission =
    !isArchived &&
    !isOffline &&
    status !== 'verified' &&
    Boolean(userProfile) &&
    (isMyTeam || (isMod && privilegedViewMode === 'god_view'));

  const currentTeam = teams[teamId] || null;
  const currentProgress = teamProgress[teamId] || null;
  const tileState = tile && currentProgress ? currentProgress.tileStates[tile.id] : null;

  const [existingSub, setExistingSub] = useState<Submission | null>(null);
  const [loadingSub, setLoadingSub] = useState(false);
  const [evidenceItems, setEvidenceItems] = useState<EvidenceItem[]>([makeEmptyEvidence(1)]);
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load full active submission document from Firestore when opened
  useEffect(() => {
    if (!isOpen || !tile || !teamId) return;
    let active = true;
    setLoadingSub(true);
    setError(null);

    getTeamTileSubmission(eventId, teamId, tile.id)
      .then((sub) => {
        if (!active) return;
        setExistingSub(sub);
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
        } else if (tileState) {
          setEvidenceItems(
            tileState.evidence && tileState.evidence.length > 0
              ? tileState.evidence
              : tileState.evidenceUrl
              ? [{ id: 'ev_1', label: 'Evidence 1', url: tileState.evidenceUrl }]
              : [makeEmptyEvidence(1)]
          );
          setSelectedPlayerIds(tileState.playerIds || []);
          setNotes('');
        } else {
          setEvidenceItems([makeEmptyEvidence(1)]);
          setSelectedPlayerIds(userProfile && isMyTeam ? [userProfile.uid] : []);
          setNotes('');
        }
      })
      .catch((err) => {
        if (!active) return;
        log.warn('Could not load existing tile submission:', err);
        setEvidenceItems([makeEmptyEvidence(1)]);
        setSelectedPlayerIds(userProfile && isMyTeam ? [userProfile.uid] : []);
      })
      .finally(() => {
        if (active) setLoadingSub(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, eventId, teamId, tile?.id]);

  if (!isOpen || !tile) return null;

  const roster = currentTeam?.roster || [];

  const togglePlayerId = (uid: string) => {
    setSelectedPlayerIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleAddEvidence = () => {
    setEvidenceItems((prev) => [...prev, makeEmptyEvidence(prev.length + 1)]);
  };

  const handleUpdateEvidence = (id: string, field: 'label' | 'url', value: string) => {
    setEvidenceItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const handleRemoveEvidence = (id: string) => {
    setEvidenceItems((prev) =>
      prev.length <= 1 ? [makeEmptyEvidence(1)] : prev.filter((item) => item.id !== id)
    );
  };

  const resolveContributors = (): { ids: string[]; names: string[] } => {
    const names: string[] = [];
    const ids: string[] = [];
    selectedPlayerIds.forEach((uid) => {
      const rosterMatch = roster.find((r) => r.uid === uid);
      if (rosterMatch) {
        ids.push(rosterMatch.uid);
        names.push(rosterMatch.displayName);
      } else if (userProfile && userProfile.uid === uid) {
        ids.push(userProfile.uid);
        names.push(userProfile.displayName);
      }
    });
    // Preserve any legacy/existing player names if roster had no IDs
    if (names.length === 0 && existingSub?.contributingPlayers?.length) {
      return { ids, names: existingSub.contributingPlayers };
    }
    return { ids, names };
  };

  const handleSave = async (targetStatus: 'partially_complete' | 'submitted', actionLabel?: string) => {
    setError(null);
    if (!userProfile) {
      setError('Please sign in with Discord before submitting.');
      return;
    }

    const nonEmptyEvidence = evidenceItems.filter((e) => e.url.trim() || e.label.trim());

    if (targetStatus === 'submitted') {
      const validUrls = nonEmptyEvidence.filter((e) => e.url.trim().length > 0);
      if (validUrls.length === 0) {
        setError('Please provide at least one evidence URL before submitting for verification.');
        return;
      }
      for (const item of validUrls) {
        try {
          new URL(item.url.trim());
        } catch {
          setError(`Invalid URL format: "${item.url}". Must start with http:// or https://`);
          return;
        }
      }
    }

    setIsSaving(true);
    try {
      const { ids, names } = resolveContributors();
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
        evidence: nonEmptyEvidence.map((e) => ({
          id: e.id,
          label: e.label.trim(),
          url: e.url.trim(),
        })),
        notes: notes.trim() || null,
        targetStatus,
        actionLabel,
        existingSubmission: existingSub,
      });

      setExistingSub(saved);
      addToast({
        type: 'success',
        title: targetStatus === 'submitted' ? 'Evidence Submitted' : 'Draft Saved',
        message:
          targetStatus === 'submitted'
            ? `${tile.id} submitted for review.`
            : `${tile.id} saved as draft (Partially Complete).`,
      });
      onClose();
    } catch (err: any) {
      log.error('Submission save failed:', err);
      setError(err?.message || 'Failed to save submission.');
    } finally {
      setIsSaving(false);
    }
  };

  const isAlreadyVerified = status === 'verified';
  const isNeedsAction = status === 'needs_action';

  return (
    <ModalDialog
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="680px"
      title={
        <>
          <span className={`badge badge-${status.replace('_', '-')}`}>{status.replace('_', ' ')}</span>
          <span>
            {tile.id}: {tile.name}
          </span>
          <span className="badge badge-unlocked">{tile.points} pts</span>
        </>
      }
      subtitle={
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span>
            Team: <strong style={{ color: currentTeam?.color || 'var(--text-primary)' }}>{currentTeam?.name || teamId}</strong>
          </span>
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
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', margin: 0 }}>
            {tile.description}
          </p>
        )}

        {isOffline && (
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
            <WifiOff size={16} />
            <span>Offline Mode: Submissions are disabled until connection is restored.</span>
          </div>
        )}

        {isArchived && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 12px',
              borderRadius: '8px',
              backgroundColor: 'rgba(100, 116, 139, 0.15)',
              border: '1px solid var(--border-strong)',
              color: 'var(--text-secondary)',
              fontSize: '0.85rem',
            }}
          >
            <Archive size={16} />
            <span>This event is archived and read-only.</span>
          </div>
        )}

        {isNeedsAction && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: '8px',
              backgroundColor: 'rgba(239, 68, 68, 0.14)',
              border: '1px solid #ef4444',
              color: '#fca5a5',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, marginBottom: '4px' }}>
              <AlertTriangle size={18} />
              <span>Moderator Feedback — Action Required</span>
            </div>
            <div style={{ color: 'var(--text-primary)', fontSize: '0.88rem' }}>
              {existingSub?.adminFeedback ||
                tileState?.adminFeedback ||
                'Moderator requested changes before verifying this tile.'}
            </div>
          </div>
        )}

        {isAlreadyVerified && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '12px 14px',
              borderRadius: '8px',
              backgroundColor: 'rgba(16, 185, 129, 0.15)',
              border: '1px solid #10b981',
              color: '#34d399',
            }}
          >
            <CheckCircle size={20} />
            <div>
              <strong>Tile Verified & Locked</strong>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                {tile.points} points awarded
                {tileState?.verifiedBy ? ` • Verified by ${tileState.verifiedBy}` : ''}
              </div>
            </div>
          </div>
        )}

        {error && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '10px 12px',
              borderRadius: '8px',
              backgroundColor: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid #ef4444',
              color: '#f87171',
              fontSize: '0.85rem',
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {loadingSub ? (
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
                <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                  {config.evidenceFieldLabel || 'Evidence Links:'}
                </label>
                {canEditTeamSubmission && (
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
                {evidenceItems.map((ev, idx) => (
                  <div
                    key={ev.id}
                    style={{
                      padding: '10px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--bg-surface-elevated)',
                      border: '1px solid var(--border-subtle)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        className="input"
                        placeholder={`Label (e.g. Drop #${idx + 1})`}
                        value={ev.label}
                        disabled={!canEditTeamSubmission}
                        onChange={(e) => handleUpdateEvidence(ev.id, 'label', e.target.value)}
                        style={{ flex: '1 1 160px' }}
                      />
                      <input
                        type="url"
                        className="input"
                        placeholder="https://imgur.com/... or Discord link"
                        value={ev.url}
                        disabled={!canEditTeamSubmission}
                        onChange={(e) => handleUpdateEvidence(ev.id, 'url', e.target.value)}
                        style={{ flex: '2 1 260px' }}
                      />
                      {canEditTeamSubmission && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-icon"
                          onClick={() => handleRemoveEvidence(ev.id)}
                          title="Remove evidence link"
                          style={{ color: 'var(--danger)' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    {ev.url && isPreviewableImageUrl(ev.url) && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <ImageIcon size={14} color="var(--text-muted)" />
                        <img
                          src={ev.url}
                          alt={ev.label || 'Evidence'}
                          style={{ maxHeight: '130px', maxWidth: '100%', borderRadius: '6px' }}
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = 'none';
                          }}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Team Roster Contributors Picker */}
            <div>
              <label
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
                <span>Contributing Team Members</span>
              </label>

              {roster.length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  No roster members assigned to this team yet. Admins or captains can assign players in Captains / Users & Roles.
                  {existingSub?.contributingPlayers?.length ? (
                    <div style={{ marginTop: '4px', color: 'var(--text-secondary)' }}>
                      Recorded players: {existingSub.contributingPlayers.join(', ')}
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
                        disabled={!canEditTeamSubmission}
                        onClick={() => togglePlayerId(member.uid)}
                        className={`btn ${checked ? 'btn-primary' : 'btn-secondary'}`}
                        style={{
                          padding: '5px 10px',
                          fontSize: '0.8rem',
                          borderRadius: 'var(--radius-full)',
                        }}
                      >
                        {member.avatarUrl && (
                          <img
                            src={member.avatarUrl}
                            alt=""
                            style={{ width: '18px', height: '18px', borderRadius: '50%' }}
                          />
                        )}
                        <span>{member.displayName}</span>
                        {!member.hasLoggedIn && !member.isLegacyAccount && (
                          <span style={{ fontSize: '0.68rem', opacity: 0.75 }}>(Pre-join)</span>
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
                style={{ display: 'block', fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '6px' }}
              >
                Notes (Optional)
              </label>
              <textarea
                id="submission-notes"
                className="input"
                rows={3}
                disabled={!canEditTeamSubmission}
                placeholder="Drop details, KC, timestamps, or comments..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', paddingTop: '0.5rem' }}>
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Close
              </button>

              {canEditTeamSubmission && (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {status === 'submitted' ? (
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
                        : status === 'submitted'
                        ? 'Update Submission'
                        : 'Submit for Verification'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </ModalDialog>
  );
};
