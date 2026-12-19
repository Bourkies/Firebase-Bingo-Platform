import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldAlert,
  CheckCircle,
  AlertTriangle,
  ExternalLink,
  Eye,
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
} from 'lucide-react';
import { useAuthStore } from '../../stores/authStore';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useUIStore } from '../../stores/uiStore';
import { isEventMod } from '../../types/user';
import { subscribeReviewQueue, moderateSubmission } from '../../services/firestore';
import { ModalDialog } from '../../components/ui/ModalDialog';
import type { Submission, SubmissionStatus } from '../../types';
import { createLogger } from '../../utils/logger';

const log = createLogger('Admin');

const PRESET_FEEDBACK_REASONS = [
  'Missing in-game timestamp or chat log verification',
  'Incorrect item / kill count / challenge criteria',
  'Evidence image / link is broken or unreadable',
  'Insufficient UI context (please include full client view)',
  'Please verify contributing team members',
];

type SortColumn = 'status' | 'tileId' | 'tileName' | 'teamName' | 'submittedAt' | 'lastEdited';
type SortDirection = 'ascending' | 'descending';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function getLastEditedMs(sub: Submission): number {
  if (!sub.history || sub.history.length === 0) return sub.submittedAt;
  return sub.history.reduce((max, h) => (h.timestamp > max ? h.timestamp : max), sub.submittedAt);
}

function formatDateTime(ts: number | null | undefined, useUtc: boolean): string {
  if (!ts) return 'N/A';
  const d = new Date(ts);
  return useUtc ? d.toUTCString() : d.toLocaleString();
}

export const AdminPage: React.FC = () => {
  const { userProfile, eventMember, privilegedViewMode, togglePrivilegedViewMode } = useAuthStore();
  const { eventId, events, tiles } = useEventStore();
  const { teams } = useTeamStore();
  const addToast = useUIStore((s) => s.addToast);

  const modAccess = isEventMod(userProfile, eventMember);
  const eventMeta = events.find((e) => e.id === eventId);
  const isArchived = eventMeta?.status === 'archived';
  const isAdminGodView = privilegedViewMode === 'god_view';

  const [submissionsList, setSubmissionsList] = useState<Submission[]>([]);
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [useUtc, setUseUtc] = useState<boolean>(false);
  const [statusFilters, setStatusFilters] = useState<Record<SubmissionStatus, boolean>>({
    submitted: true,
    needs_action: true,
    partially_complete: false,
    verified: false,
  });

  const [sortCol, setSortCol] = useState<SortColumn>('lastEdited');
  const [sortDir, setSortDir] = useState<SortDirection>('descending');

  // Active review modal submission ID (live-synced with snapshot)
  const [reviewSubId, setReviewSubId] = useState<string | null>(null);
  const [editedPlayerIds, setEditedPlayerIds] = useState<string[]>([]);
  const [editedPlayerNames, setEditedPlayerNames] = useState<string[]>([]);
  const [feedbackPreset, setFeedbackPreset] = useState<string>(PRESET_FEEDBACK_REASONS[0]);
  const [feedbackNotes, setFeedbackNotes] = useState<string>('');
  const [showNeedsActionForm, setShowNeedsActionForm] = useState<boolean>(false);
  const [actionInProgress, setActionInProgress] = useState<boolean>(false);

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

  const activeReviewSub = useMemo(
    () => submissionsList.find((s) => s.id === reviewSubId) || null,
    [submissionsList, reviewSubId]
  );

  // Sync player editor state when opening a submission
  useEffect(() => {
    if (!activeReviewSub) return;
    setEditedPlayerIds(activeReviewSub.contributingPlayerIds || []);
    setEditedPlayerNames(activeReviewSub.contributingPlayers || []);
    setFeedbackNotes(activeReviewSub.adminFeedback || '');
    setShowNeedsActionForm(false);
  }, [activeReviewSub?.id]);

  const filteredAndSorted = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = submissionsList.filter((sub) => {
      if (!statusFilters[sub.status]) return false;
      if (teamFilter !== 'all' && sub.teamId !== teamFilter) return false;
      if (q) {
        const tileName = (tiles[sub.tileId]?.name || sub.tileName || '').toLowerCase();
        const teamName = (teams[sub.teamId]?.name || sub.teamName || '').toLowerCase();
        const players = (sub.contributingPlayers || []).join(' ').toLowerCase();
        const hay = `${sub.tileId} ${tileName} ${teamName} ${players} ${sub.submittedBy.displayName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const factor = sortDir === 'ascending' ? 1 : -1;
    return filtered.sort((a, b) => {
      if (sortCol === 'submittedAt') return factor * (a.submittedAt - b.submittedAt);
      if (sortCol === 'lastEdited') return factor * (getLastEditedMs(a) - getLastEditedMs(b));
      const valA =
        sortCol === 'tileName'
          ? tiles[a.tileId]?.name || a.tileName || a.tileId
          : sortCol === 'teamName'
          ? teams[a.teamId]?.name || a.teamName || a.teamId
          : sortCol === 'status'
          ? a.status
          : a.tileId;
      const valB =
        sortCol === 'tileName'
          ? tiles[b.tileId]?.name || b.tileName || b.tileId
          : sortCol === 'teamName'
          ? teams[b.teamId]?.name || b.teamName || b.teamId
          : sortCol === 'status'
          ? b.status
          : b.tileId;
      return factor * collator.compare(valA, valB);
    });
  }, [submissionsList, statusFilters, teamFilter, searchTerm, tiles, teams, sortCol, sortDir]);

  if (!modAccess) {
    return (
      <div style={{ padding: '3rem 1.5rem', maxWidth: '800px', margin: '0 auto', textAlign: 'center' }}>
        <div className="card">
          <ShieldAlert size={48} color="var(--danger)" style={{ marginBottom: '1rem' }} />
          <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Moderator Access Required</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            You need Event Mod, Event Admin, or Site Admin permissions for this event to review submissions.
          </p>
        </div>
      </div>
    );
  }

  const handleSort = (col: SortColumn) => {
    if (sortCol === col) {
      setSortDir((prev) => (prev === 'ascending' ? 'descending' : 'ascending'));
    } else {
      setSortCol(col);
      setSortDir(col === 'submittedAt' || col === 'lastEdited' ? 'descending' : 'ascending');
    }
  };

  const toggleRosterContributor = (uid: string, displayName: string) => {
    setEditedPlayerIds((prev) => {
      if (prev.includes(uid)) {
        setEditedPlayerNames((names) => names.filter((n) => n !== displayName));
        return prev.filter((id) => id !== uid);
      }
      setEditedPlayerNames((names) => (names.includes(displayName) ? names : [...names, displayName]));
      return [...prev, uid];
    });
  };

  const handleModerate = async (
    targetStatus?: SubmissionStatus,
    options?: { archive?: boolean; feedback?: string | null }
  ) => {
    if (!activeReviewSub || !userProfile) return;
    setActionInProgress(true);
    try {
      await moderateSubmission({
        submissionId: activeReviewSub.id,
        eventId,
        reviewer: {
          uid: userProfile.uid,
          discordId: userProfile.discordId,
          displayName: userProfile.displayName,
        },
        newStatus: targetStatus,
        feedback: options?.feedback,
        contributingPlayerIds: editedPlayerIds,
        contributingPlayers: editedPlayerNames,
        archive: options?.archive,
      });

      addToast({
        type: 'success',
        title: options?.archive ? 'Submission Archived' : 'Submission Updated',
        message: options?.archive
          ? `${activeReviewSub.tileId} archived.`
          : `${activeReviewSub.tileId} updated to ${targetStatus || activeReviewSub.status}.`,
      });
      setReviewSubId(null);
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Moderation Failed',
        message: err?.message || 'Could not update submission.',
      });
    } finally {
      setActionInProgress(false);
    }
  };

  const activeTeamRoster = activeReviewSub ? teams[activeReviewSub.teamId]?.roster || [] : [];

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
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <h1 style={{ fontSize: '1.45rem', margin: 0 }}>Moderation & Review Hub</h1>
            <span className="badge badge-unlocked">Mod Queue</span>
            {isArchived && <span className="badge badge-locked">Archived (Read-Only)</span>}
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.88rem' }}>
            Review multi-link evidence, edit contributing players, issue feedback, and inspect structured audit diffs.
          </p>
        </div>

        <button
          type="button"
          className={`btn ${isAdminGodView ? 'btn-primary' : 'btn-secondary'}`}
          onClick={togglePrivilegedViewMode}
        >
          <Eye size={16} />
          <span>{isAdminGodView ? 'God-View ON' : 'Competitor View'}</span>
        </button>
      </div>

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
              style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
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

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={useUtc}
              onChange={(e) => setUseUtc(e.target.checked)}
            />
            <span>UTC Timestamps</span>
          </label>
        </div>

        {/* Status Checkboxes */}
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          {(
            [
              { key: 'submitted', label: 'Submitted' },
              { key: 'needs_action', label: 'Needs Action' },
              { key: 'partially_complete', label: 'Drafts' },
              { key: 'verified', label: 'Verified' },
            ] as const
          ).map((st) => {
            const count = submissionsList.filter((s) => s.status === st.key).length;
            return (
              <label
                key={st.key}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 10px',
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: statusFilters[st.key] ? 'rgba(0, 210, 255, 0.1)' : 'var(--bg-surface-elevated)',
                  border: '1px solid var(--border-subtle)',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={statusFilters[st.key]}
                  onChange={(e) =>
                    setStatusFilters((prev) => ({ ...prev, [st.key]: e.target.checked }))
                  }
                />
                <span>
                  {st.label} ({count})
                </span>
              </label>
            );
          })}
        </div>
      </div>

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
                        <span className={`badge badge-${sub.status.replace('_', '-')}`}>
                          {sub.status.replace('_', ' ')}
                        </span>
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
                        {formatDateTime(getLastEditedMs(sub), useUtc)}
                      </td>
                      <td style={{ fontSize: '0.82rem' }}>
                        {sub.contributingPlayers?.length ? sub.contributingPlayers.join(', ') : '—'}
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
      {activeReviewSub && (
        <ModalDialog
          isOpen={Boolean(activeReviewSub)}
          onClose={() => setReviewSubId(null)}
          maxWidth="760px"
          title={
            <>
              <span className={`badge badge-${activeReviewSub.status.replace('_', '-')}`}>
                {activeReviewSub.status.replace('_', ' ')}
              </span>
              <span>
                {activeReviewSub.tileId}: {tiles[activeReviewSub.tileId]?.name || activeReviewSub.tileName || activeReviewSub.tileId}
              </span>
            </>
          }
          subtitle={
            <span>
              Team: <strong>{teams[activeReviewSub.teamId]?.name || activeReviewSub.teamName || activeReviewSub.teamId}</strong> • Submitted by{' '}
              <strong>{activeReviewSub.submittedBy.displayName}</strong>
            </span>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
            {/* Evidence List */}
            <div>
              <h3 style={{ fontSize: '0.92rem', marginBottom: '0.5rem' }}>Submitted Evidence</h3>
              {activeReviewSub.evidence && activeReviewSub.evidence.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  {activeReviewSub.evidence.map((ev, idx) => (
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

            {activeReviewSub.notes && (
              <div
                style={{
                  padding: '8px 12px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--bg-surface-elevated)',
                  fontSize: '0.85rem',
                }}
              >
                <strong>Player Notes:</strong> {activeReviewSub.notes}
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
                    const active = editedPlayerIds.includes(m.uid) || editedPlayerNames.includes(m.displayName);
                    return (
                      <button
                        key={m.uid}
                        type="button"
                        disabled={isArchived}
                        onClick={() => toggleRosterContributor(m.uid, m.displayName)}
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
                  {editedPlayerNames.length > 0 ? editedPlayerNames.join(', ') : 'None'}
                </div>
              )}
            </div>

            {/* Needs Action Feedback Form */}
            {showNeedsActionForm && !isArchived && (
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
                  value={feedbackPreset}
                  onChange={(e) => setFeedbackPreset(e.target.value)}
                >
                  {PRESET_FEEDBACK_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <textarea
                  className="input"
                  rows={2}
                  placeholder="Optional extra instructions for the team..."
                  value={feedbackNotes}
                  onChange={(e) => setFeedbackNotes(e.target.value)}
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
                        ? `${feedbackPreset}: ${feedbackNotes.trim()}`
                        : feedbackPreset;
                      handleModerate('needs_action', { feedback: full });
                    }}
                  >
                    <Send size={14} />
                    <span>Send Feedback</span>
                  </button>
                </div>
              </div>
            )}

            {/* Moderation Actions */}
            {!isArchived && (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ background: '#10b981', color: '#042f2e' }}
                    disabled={actionInProgress}
                    onClick={() => handleModerate('verified', { feedback: null })}
                  >
                    <CheckCircle size={15} />
                    <span>Verify & Award Points</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ color: '#f59e0b' }}
                    disabled={actionInProgress}
                    onClick={() => setShowNeedsActionForm((v) => !v)}
                  >
                    <AlertTriangle size={15} />
                    <span>Needs Action</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={actionInProgress}
                    onClick={() => handleModerate('partially_complete')}
                  >
                    <RotateCcw size={15} />
                    <span>Revert to Draft</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={actionInProgress}
                    onClick={() => handleModerate(undefined)}
                  >
                    <span>Save Player Edits</span>
                  </button>
                </div>

                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={actionInProgress}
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
                <span>Audit Trail ({activeReviewSub.history?.length || 0})</span>
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '240px', overflowY: 'auto' }}>
                {[...(activeReviewSub.history || [])]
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
                          Note: "{entry.notes}"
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
    </div>
  );
};
