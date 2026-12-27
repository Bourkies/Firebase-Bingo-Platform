import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import { TypedConfirmModal } from '../../components/ui/TypedConfirmModal';
import type { BoardImportWarning } from '../../domain/boardEditor';
import {
  CHECKPOINT_SECTIONS,
  parseEventCheckpoint,
  sectionsRequireOnline,
  type CheckpointImportMode,
  type CheckpointSectionKey,
  type CheckpointTargetState,
  type ParsedEventCheckpoint,
  type SectionDiff,
} from '../../domain/eventCheckpoint';
import type { EventStatus } from '../../types';
import type {
  CompletedImportSummary,
  ImportCheckpointParams,
  PrepareCheckpointPreviewParams,
  PreparedCheckpointPreview,
} from './useBoardEditor';

interface ImportExportTabProps {
  eventId: string;
  eventStatus: EventStatus;
  isOnline: boolean;
  isReadOnly: boolean;
  isExporting: boolean;
  isImporting: boolean;
  importWarnings: BoardImportWarning[];
  onLoadStarterTemplate: () => void;
  onExportCheckpoint: (sections: CheckpointSectionKey[]) => Promise<boolean>;
  onPreparePreview: (
    params: PrepareCheckpointPreviewParams
  ) => Promise<PreparedCheckpointPreview | null>;
  onImportCheckpoint: (
    params: ImportCheckpointParams
  ) => Promise<CompletedImportSummary | null>;
  onFileError: (fileName: string) => void;
}

const SECTION_META: Record<
  CheckpointSectionKey,
  { label: string; exportHint: string }
> = {
  config: {
    label: 'Event Config & Styles',
    exportHint: 'Rules, theme, scoring/ranking, status styles & board index',
  },
  boards: {
    label: 'Boards & Tiles',
    exportHint: 'All boards, artwork, backdrop colors, dimensions & tile definitions',
  },
  teams: {
    label: 'Teams',
    exportHint: 'Names, colorways, icons/banners, crop framing & voted MVPs',
  },
  members: {
    label: 'Members & Roles',
    exportHint: 'Discord roster, roles, Admin Names & bundled legacy_* player names',
  },
  progress: {
    label: 'Progress',
    exportHint: 'Submissions, score adjustments (active + revoked) & manual board overrides',
  },
};

const TEMPLATE_SECTIONS: CheckpointSectionKey[] = ['config', 'boards'];

const readFileAsText = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('File read error'));
    reader.readAsText(file);
  });

function formatSectionCount(
  section: CheckpointSectionKey,
  parsed: ParsedEventCheckpoint
): string {
  const c = parsed.counts;
  switch (section) {
    case 'config':
      return 'event settings';
    case 'boards':
      return `${c.tileCount} tile${c.tileCount === 1 ? '' : 's'}${
        c.boardCount > 1 ? `, ${c.boardCount} boards` : ''
      }`;
    case 'teams':
      return `${c.teamCount} team${c.teamCount === 1 ? '' : 's'}`;
    case 'members':
      return `${c.memberCount} member${c.memberCount === 1 ? '' : 's'}${
        c.legacyUserCount > 0 ? ` (${c.legacyUserCount} legacy)` : ''
      }`;
    case 'progress': {
      const parts = [`${c.submissionCount} sub${c.submissionCount === 1 ? '' : 's'}`];
      if (c.adjustmentCount > 0) {
        parts.push(
          `${c.adjustmentCount} adj${
            c.revokedAdjustmentCount > 0 ? ` (${c.revokedAdjustmentCount} revoked)` : ''
          }`
        );
      }
      if (c.overrideCount > 0) {
        parts.push(`${c.overrideCount} override${c.overrideCount === 1 ? '' : 's'}`);
      }
      return parts.join(', ');
    }
  }
}

function formatDiffSummary(diff: SectionDiff): string {
  const parts: string[] = [];
  if (diff.add > 0) parts.push(`+${diff.add} add`);
  if (diff.update > 0) parts.push(`~${diff.update} update`);
  if (diff.remove > 0) parts.push(`-${diff.remove} remove`);
  if (diff.revoke > 0) parts.push(`${diff.revoke} revoke`);
  if (diff.skip > 0) parts.push(`${diff.skip} skip`);
  return parts.length > 0 ? parts.join(' · ') : 'no changes';
}

export const ImportExportTab: React.FC<ImportExportTabProps> = ({
  eventId,
  eventStatus,
  isOnline,
  isReadOnly,
  isExporting,
  isImporting,
  importWarnings,
  onLoadStarterTemplate,
  onExportCheckpoint,
  onPreparePreview,
  onImportCheckpoint,
  onFileError,
}) => {
  // Export state (defaults to Full Event Checkpoint — all 5 sections checked)
  const [exportSections, setExportSections] = useState<CheckpointSectionKey[]>([
    ...CHECKPOINT_SECTIONS,
  ]);

  // Import state
  const [fileName, setFileName] = useState<string | null>(null);
  const [rawText, setRawText] = useState('');
  const [importSections, setImportSections] = useState<CheckpointSectionKey[]>([]);
  const [importMode, setImportMode] = useState<CheckpointImportMode>('merge');
  const [includeStaffRoles, setIncludeStaffRoles] = useState(false);
  const [preview, setPreview] = useState<PreparedCheckpointPreview | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [lastCompletedImport, setLastCompletedImport] =
    useState<CompletedImportSummary | null>(null);

  const previewRequestIdRef = useRef(0);
  const lastParsedKeyRef = useRef<string>('');
  const cachedTargetRef = useRef<{
    cacheKey: string;
    fetchedTeams: boolean;
    fetchedMembers: boolean;
    fetchedProgress: boolean;
    fetchedCandidateUids: boolean;
    state: CheckpointTargetState;
  } | null>(null);

  // Clear last import banner & cached target state when switching events
  useEffect(() => {
    setLastCompletedImport(null);
    cachedTargetRef.current = null;
  }, [eventId]);

  const parsedResult = useMemo<{
    checkpoint: ParsedEventCheckpoint | null;
    error: string | null;
  }>(() => {
    const trimmed = rawText.trim();
    if (!trimmed) return { checkpoint: null, error: null };
    try {
      return { checkpoint: parseEventCheckpoint(trimmed), error: null };
    } catch (err) {
      return {
        checkpoint: null,
        error: err instanceof Error ? err.message : 'Unable to parse checkpoint JSON.',
      };
    }
  }, [rawText]);

  const parsedCheckpoint = parsedResult.checkpoint;

  // Auto-initialize selected sections & smart staff-role toggle when a new file is loaded
  useEffect(() => {
    if (!parsedCheckpoint) {
      lastParsedKeyRef.current = '';
      setImportSections([]);
      setIncludeStaffRoles(false);
      setImportMode('merge');
      setPreview(null);
      setPreviewError(null);
      return;
    }

    const key = [
      fileName ?? 'paste',
      parsedCheckpoint.formatVersion,
      parsedCheckpoint.sourceEventId ?? '',
      parsedCheckpoint.exportedAt ?? '',
      rawText.length,
    ].join('|');

    if (lastParsedKeyRef.current !== key) {
      lastParsedKeyRef.current = key;
      cachedTargetRef.current = null;
      setImportSections([...parsedCheckpoint.availableSections]);
      setImportMode('merge');
      setIncludeStaffRoles(
        Boolean(
          parsedCheckpoint.sourceEventId && parsedCheckpoint.sourceEventId === eventId
        )
      );
    }
  }, [parsedCheckpoint, fileName, rawText.length, eventId]);

  const hasCollectionImportSelected = sectionsRequireOnline(importSections);
  const exportNeedsOnline = sectionsRequireOnline(exportSections);

  // Compute live dry-run diff preview whenever selections change
  useEffect(() => {
    if (isReadOnly || !parsedCheckpoint || importSections.length === 0) {
      setPreview(null);
      setPreviewError(null);
      setIsLoadingPreview(false);
      return;
    }

    if (hasCollectionImportSelected && !isOnline) {
      setPreview(null);
      setPreviewError(
        'Reconnect to Firebase to preview and import teams, members, or progress.'
      );
      setIsLoadingPreview(false);
      return;
    }

    const reqId = ++previewRequestIdRef.current;
    const cacheKey = `${eventId}::${lastParsedKeyRef.current}`;
    const existingCache =
      cachedTargetRef.current && cachedTargetRef.current.cacheKey === cacheKey
        ? cachedTargetRef.current
        : null;

    const needTeams =
      importSections.includes('teams') ||
      importSections.includes('members') ||
      importSections.includes('progress');
    const needMembers =
      importSections.includes('teams') || importSections.includes('members');
    const needProgress = importSections.includes('progress');
    const needCandidateUids = hasCollectionImportSelected;

    const cacheCoversSelection =
      Boolean(existingCache) &&
      (!needTeams || existingCache!.fetchedTeams) &&
      (!needMembers || existingCache!.fetchedMembers) &&
      (!needProgress || existingCache!.fetchedProgress) &&
      (!needCandidateUids || existingCache!.fetchedCandidateUids);

    if (cacheCoversSelection) {
      setPreviewError(null);
      setIsLoadingPreview(false);
      void onPreparePreview({
        checkpoint: parsedCheckpoint,
        sections: importSections,
        mode: importMode,
        includeStaffRoles,
        prefetchedTargetState: existingCache!.state,
      })
        .then((res) => {
          if (previewRequestIdRef.current !== reqId) return;
          setPreview(res);
        })
        .catch((err) => {
          if (previewRequestIdRef.current !== reqId) return;
          setPreview(null);
          setPreviewError(
            err instanceof Error ? err.message : 'Could not compute import preview.'
          );
        });
      return;
    }

    setIsLoadingPreview(true);
    setPreviewError(null);

    void onPreparePreview({
      checkpoint: parsedCheckpoint,
      sections: importSections,
      mode: importMode,
      includeStaffRoles,
    })
      .then((res) => {
        if (previewRequestIdRef.current !== reqId) return;
        if (res && hasCollectionImportSelected) {
          cachedTargetRef.current = {
            cacheKey,
            fetchedTeams: needTeams,
            fetchedMembers: needMembers,
            fetchedProgress: needProgress,
            fetchedCandidateUids: needCandidateUids,
            state: res.targetState,
          };
        }
        setPreview(res);
        setIsLoadingPreview(false);
      })
      .catch((err) => {
        if (previewRequestIdRef.current !== reqId) return;
        setPreview(null);
        setPreviewError(
          err instanceof Error ? err.message : 'Could not compute import preview.'
        );
        setIsLoadingPreview(false);
      });
  }, [
    eventId,
    isReadOnly,
    parsedCheckpoint,
    importSections,
    importMode,
    includeStaffRoles,
    hasCollectionImportSelected,
    isOnline,
    onPreparePreview,
  ]);

  const toggleExportSection = (section: CheckpointSectionKey) => {
    setExportSections((prev) =>
      prev.includes(section) ? prev.filter((s) => s !== section) : [...prev, section]
    );
  };

  const toggleImportSection = (section: CheckpointSectionKey) => {
    setImportSections((prev) =>
      prev.includes(section) ? prev.filter((s) => s !== section) : [...prev, section]
    );
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      setLastCompletedImport(null);
      setFileName(file.name);
      setRawText(text);
    } catch {
      onFileError(file.name);
    }
  };

  const clearImport = () => {
    cachedTargetRef.current = null;
    setFileName(null);
    setRawText('');
    setPreview(null);
    setPreviewError(null);
  };

  const runImport = async () => {
    if (!parsedCheckpoint || importSections.length === 0) return;
    const summary = await onImportCheckpoint({
      checkpoint: parsedCheckpoint,
      sections: importSections,
      mode: importMode,
      includeStaffRoles,
      sourceLabel: fileName ?? undefined,
      prefetchedTargetState: preview?.targetState,
    });
    if (summary) {
      setConfirmOpen(false);
      setLastCompletedImport(summary);
      clearImport();
    }
  };

  const destructiveCount = preview?.plan.diff.totalDestructiveCount ?? 0;

  const handleImportSubmit = () => {
    if (!parsedCheckpoint || importSections.length === 0 || isImporting || isLoadingPreview) {
      return;
    }
    if (destructiveCount > 0) {
      setConfirmOpen(true);
      return;
    }
    void runImport();
  };

  const isImportBlockedOffline = hasCollectionImportSelected && !isOnline;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Export Card (always usable, including on Archived events) */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            flexWrap: 'wrap',
            marginBottom: '0.35rem',
          }}
        >
          <h2 style={{ fontSize: '1.05rem', margin: 0 }}>Export v2.1 Checkpoint</h2>
          <span className="badge badge-unlocked">JSON v2.1</span>
        </div>
        <p
          style={{
            fontSize: '0.76rem',
            color: 'var(--text-secondary)',
            marginBottom: '0.75rem',
          }}
        >
          Save a full checkpoint backup or reusable board template as a single JSON file.
          Works on <strong>draft, active, and archived</strong> events.
        </p>

        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '0.65rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '4px 10px', fontSize: '0.74rem' }}
            onClick={() => setExportSections([...CHECKPOINT_SECTIONS])}
          >
            Full Checkpoint
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '4px 10px', fontSize: '0.74rem' }}
            onClick={() => setExportSections([...TEMPLATE_SECTIONS])}
          >
            Board Template
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '4px 10px', fontSize: '0.74rem' }}
            disabled={isReadOnly}
            onClick={onLoadStarterTemplate}
          >
            <Sparkles size={13} />
            <span>Load 6-Tile Starter</span>
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            marginBottom: '0.75rem',
          }}
        >
          {CHECKPOINT_SECTIONS.map((section) => {
            const meta = SECTION_META[section];
            const checked = exportSections.includes(section);
            return (
              <label
                key={section}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                  padding: '6px 8px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  border: `1px solid ${
                    checked ? 'rgba(99, 102, 241, 0.45)' : 'var(--border-subtle)'
                  }`,
                  backgroundColor: checked
                    ? 'rgba(99, 102, 241, 0.08)'
                    : 'var(--bg-surface-elevated)',
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleExportSection(section)}
                  style={{ marginTop: '2px', flexShrink: 0 }}
                />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {meta.label}
                  </div>
                  <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                    {meta.exportHint}
                  </div>
                </div>
              </label>
            );
          })}
        </div>

        {exportNeedsOnline && !isOnline && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              marginBottom: '0.65rem',
              padding: '6px 8px',
              borderRadius: '6px',
              fontSize: '0.74rem',
              color: '#f59e0b',
              border: '1px solid rgba(245, 158, 11, 0.4)',
              backgroundColor: 'rgba(245, 158, 11, 0.08)',
            }}
          >
            <WifiOff size={14} style={{ flexShrink: 0 }} />
            <span>
              Offline — uncheck Teams, Members, and Progress to export the local board draft.
            </span>
          </div>
        )}

        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%' }}
          disabled={
            isExporting ||
            exportSections.length === 0 ||
            (exportNeedsOnline && !isOnline)
          }
          onClick={() => void onExportCheckpoint(exportSections)}
        >
          {isExporting ? (
            <Loader2 size={14} className="spin-icon" />
          ) : (
            <Download size={14} />
          )}
          <span>{isExporting ? 'Exporting...' : 'Export v2.1 JSON'}</span>
        </button>
      </div>

      {/* Import Card */}
      <div className="card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            flexWrap: 'wrap',
            marginBottom: '0.35rem',
          }}
        >
          <h2 style={{ fontSize: '1.05rem', margin: 0 }}>Import Checkpoint</h2>
          <span className="badge badge-locked">v2.1 / v2.0 JSON</span>
        </div>
        <p
          style={{
            fontSize: '0.76rem',
            color: 'var(--text-secondary)',
            marginBottom: '0.75rem',
          }}
        >
          Restore from a <strong>v2.1 Checkpoint</strong> or import an older{' '}
          <strong>v2.0 Board JSON</strong>. Choose exactly which sections to apply and review
          the dry-run diff before saving. Event lifecycle status is never overwritten.
        </p>

        {isReadOnly && (
          <div
            style={{
              padding: '8px 10px',
              borderRadius: '6px',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              backgroundColor: 'var(--bg-surface-elevated)',
              fontSize: '0.76rem',
              color: 'var(--text-secondary)',
              marginBottom: '0.75rem',
            }}
          >
            This event is archived (read-only). You can still export checkpoints above, or
            switch to a draft/active event to import.
          </div>
        )}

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
          <input
            type="file"
            accept=".json,application/json"
            disabled={isReadOnly || isImporting}
            style={{ fontSize: '0.78rem', maxWidth: '100%' }}
            onChange={(e) => void handleFileSelected(e)}
          />
          {(fileName || rawText) && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: '2px 6px', fontSize: '0.74rem' }}
              disabled={isImporting}
              onClick={clearImport}
            >
              <X size={13} />
              <span>Clear</span>
            </button>
          )}
        </div>

        <textarea
          className="input"
          rows={3}
          disabled={isReadOnly || isImporting}
          placeholder="Or paste a v2.1 Checkpoint JSON or v2.0 Board JSON..."
          value={rawText}
          onChange={(e) => {
            setLastCompletedImport(null);
            setFileName(null);
            setRawText(e.target.value);
          }}
          style={{
            marginBottom: '8px',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.73rem',
          }}
        />

        {parsedResult.error && (
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '6px',
              padding: '8px 10px',
              borderRadius: '6px',
              marginBottom: '8px',
              fontSize: '0.75rem',
              border: '1px solid rgba(239, 68, 68, 0.5)',
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              color: '#fca5a5',
            }}
          >
            <AlertTriangle size={14} color="#ef4444" style={{ flexShrink: 0, marginTop: '1px' }} />
            <span>{parsedResult.error}</span>
          </div>
        )}

        {parsedCheckpoint && !isReadOnly && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {/* Parsed File Metadata Banner */}
            <div
              style={{
                padding: '8px 10px',
                borderRadius: '6px',
                border: '1px solid rgba(16, 185, 129, 0.4)',
                backgroundColor: 'rgba(16, 185, 129, 0.08)',
                fontSize: '0.75rem',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontWeight: 600,
                  color: 'var(--text-primary)',
                }}
              >
                <FileJson size={14} color="#10b981" />
                <span>
                  {parsedCheckpoint.formatVersion === '2.1'
                    ? 'v2.1 Event Checkpoint'
                    : 'v2.0 Board Export'}
                  {fileName ? ` — ${fileName}` : ''}
                </span>
              </div>
              <div style={{ color: 'var(--text-secondary)', marginTop: '2px' }}>
                {parsedCheckpoint.sourceEventTitle && (
                  <>
                    Source: <strong>{parsedCheckpoint.sourceEventTitle}</strong>
                    {parsedCheckpoint.sourceEventId ? ` (${parsedCheckpoint.sourceEventId})` : ''}
                  </>
                )}
                {parsedCheckpoint.exportedAt && (
                  <>
                    {parsedCheckpoint.sourceEventTitle ? ' · ' : ''}
                    Exported {new Date(parsedCheckpoint.exportedAt).toLocaleString()}
                  </>
                )}
              </div>
            </div>

            {/* Section Selection Checkboxes (only sections present in the file) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              <div style={{ fontSize: '0.73rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                Sections to Import
              </div>
              {parsedCheckpoint.availableSections.map((section) => {
                const checked = importSections.includes(section);
                const sectionDiff = preview?.plan.diff[section];
                return (
                  <div
                    key={section}
                    style={{
                      padding: '6px 8px',
                      borderRadius: '6px',
                      border: `1px solid ${
                        checked ? 'rgba(16, 185, 129, 0.45)' : 'var(--border-subtle)'
                      }`,
                      backgroundColor: checked
                        ? 'rgba(16, 185, 129, 0.06)'
                        : 'var(--bg-surface-elevated)',
                    }}
                  >
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        cursor: 'pointer',
                        fontSize: '0.79rem',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={isImporting}
                          onChange={() => toggleImportSection(section)}
                        />
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                          {SECTION_META[section].label}
                        </span>
                      </span>
                      <span style={{ fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                        {formatSectionCount(section, parsedCheckpoint)}
                      </span>
                    </label>

                    {checked && sectionDiff && (
                      <div
                        style={{
                          marginLeft: '22px',
                          marginTop: '2px',
                          fontSize: '0.7rem',
                          color:
                            sectionDiff.remove > 0 || sectionDiff.revoke > 0
                              ? '#fbbf24'
                              : 'var(--text-secondary)',
                        }}
                      >
                        {formatDiffSummary(sectionDiff)}
                      </div>
                    )}

                    {section === 'members' && checked && (
                      <div
                        style={{
                          marginLeft: '22px',
                          marginTop: '6px',
                          paddingTop: '6px',
                          borderTop: '1px solid var(--border-subtle)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '3px',
                        }}
                      >
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            fontSize: '0.73rem',
                            color: 'var(--text-secondary)',
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={includeStaffRoles}
                            disabled={isImporting}
                            onChange={(e) => setIncludeStaffRoles(e.target.checked)}
                          />
                          <span>
                            Restore staff roles (<code>event_admin</code> / <code>event_mod</code>)
                          </span>
                        </label>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '0.69rem',
                            color: 'var(--text-muted)',
                          }}
                        >
                          <ShieldCheck size={12} color="#10b981" />
                          <span>Your own Event Admin access is always protected.</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Import Mode Toggle (Merge vs Replace) when collection sections are selected */}
            {hasCollectionImportSelected && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: '6px',
                  border: '1px solid var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface-elevated)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px',
                }}
              >
                <div style={{ fontSize: '0.73rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                  Import Mode (Teams, Members &amp; Progress)
                </div>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '7px',
                    fontSize: '0.76rem',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="radio"
                    name="checkpoint-import-mode"
                    checked={importMode === 'merge'}
                    disabled={isImporting}
                    onChange={() => setImportMode('merge')}
                    style={{ marginTop: '2px' }}
                  />
                  <span>
                    <strong>Merge / Upsert</strong> — adds missing records and updates matching
                    IDs. Never deletes existing records.
                  </span>
                </label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '7px',
                    fontSize: '0.76rem',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="radio"
                    name="checkpoint-import-mode"
                    checked={importMode === 'replace'}
                    disabled={isImporting}
                    onChange={() => setImportMode('replace')}
                    style={{ marginTop: '2px' }}
                  />
                  <span>
                    <strong>Replace Selected Sections</strong> — exact checkpoint restore; removes
                    records not in the file
                    {eventStatus === 'active'
                      ? ' (extra adjustments are revoked to preserve live audit records).'
                      : '.'}
                  </span>
                </label>
              </div>
            )}

            {/* Dry-Run Status & Warnings */}
            {isLoadingPreview && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.74rem',
                  color: 'var(--text-muted)',
                }}
              >
                <RefreshCw size={13} className="spin-icon" />
                <span>Calculating dry-run diff preview...</span>
              </div>
            )}

            {previewError && (
              <div
                style={{
                  padding: '6px 8px',
                  borderRadius: '6px',
                  fontSize: '0.74rem',
                  border: '1px solid rgba(245, 158, 11, 0.45)',
                  backgroundColor: 'rgba(245, 158, 11, 0.1)',
                  color: '#fbbf24',
                }}
              >
                {previewError}
              </div>
            )}

            {preview && preview.plan.warnings.length > 0 && (
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: '6px',
                  border: '1px solid rgba(245, 158, 11, 0.45)',
                  backgroundColor: 'rgba(245, 158, 11, 0.08)',
                  fontSize: '0.73rem',
                  color: 'var(--text-secondary)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontWeight: 600,
                    color: '#f59e0b',
                    marginBottom: '4px',
                  }}
                >
                  <AlertTriangle size={13} />
                  <span>Preview Notes ({preview.plan.warnings.length})</span>
                </div>
                <ul style={{ margin: 0, paddingLeft: '1.15rem', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  {preview.plan.warnings.map((w, idx) => (
                    <li key={`${w.code}_${idx}`}>
                      <div>{w.message}</div>
                      {w.code === 'board_prerequisite' &&
                        preview.plan.boardWarnings.length > 0 && (
                          <ul
                            style={{
                              margin: '3px 0 0',
                              paddingLeft: '1.1rem',
                              fontSize: '0.71rem',
                              color: 'var(--text-muted)',
                            }}
                          >
                            {preview.plan.boardWarnings.slice(0, 12).map((bw, bIdx) => (
                              <li key={`${bw.code}_${bw.tileId}_${bIdx}`}>{bw.message}</li>
                            ))}
                            {preview.plan.boardWarnings.length > 12 && (
                              <li>
                                …and {preview.plan.boardWarnings.length - 12} more warning(s).
                              </li>
                            )}
                          </ul>
                        )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {preview && !isLoadingPreview && preview.plan.warnings.length === 0 && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.74rem',
                  color: '#10b981',
                }}
              >
                <CheckCircle2 size={13} />
                <span>Dry-run passed with no warnings.</span>
              </div>
            )}

            <button
              type="button"
              className={destructiveCount > 0 ? 'btn btn-danger' : 'btn btn-primary'}
              style={{ width: '100%' }}
              disabled={
                isImporting ||
                isLoadingPreview ||
                importSections.length === 0 ||
                isImportBlockedOffline
              }
              onClick={handleImportSubmit}
            >
              {isImporting ? (
                <Loader2 size={14} className="spin-icon" />
              ) : (
                <Upload size={14} />
              )}
              <span>
                {isImporting
                  ? 'Importing & Saving...'
                  : destructiveCount > 0
                    ? `Review & Replace (${destructiveCount} removal/revoke)`
                    : 'Import & Save'}
              </span>
            </button>
          </div>
        )}

        {lastCompletedImport && (
          <div
            role="status"
            style={{
              marginTop: '0.75rem',
              padding: '9px 10px',
              borderRadius: '6px',
              border: `1px solid ${
                lastCompletedImport.warningCount > 0 || !lastCompletedImport.boardSaved
                  ? 'rgba(245, 158, 11, 0.5)'
                  : 'rgba(16, 185, 129, 0.5)'
              }`,
              backgroundColor:
                lastCompletedImport.warningCount > 0 || !lastCompletedImport.boardSaved
                  ? 'rgba(245, 158, 11, 0.1)'
                  : 'rgba(16, 185, 129, 0.1)',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '6px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color:
                    lastCompletedImport.warningCount > 0 || !lastCompletedImport.boardSaved
                      ? '#fbbf24'
                      : '#34d399',
                }}
              >
                <CheckCircle2 size={14} />
                <span>
                  {lastCompletedImport.boardSaved
                    ? 'Import Complete'
                    : 'Imported to Local Draft (Offline)'}
                </span>
              </div>
              <button
                type="button"
                aria-label="Dismiss import summary"
                className="btn btn-ghost"
                style={{ padding: '1px 4px', fontSize: '0.7rem' }}
                onClick={() => setLastCompletedImport(null)}
              >
                <X size={12} />
              </button>
            </div>
            <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
              Imported <strong>{lastCompletedImport.sourceLabel}</strong> into{' '}
              <strong>{lastCompletedImport.eventId}</strong> ({lastCompletedImport.mode}) at{' '}
              {new Date(lastCompletedImport.completedAt).toLocaleTimeString()}
              {lastCompletedImport.warningCount > 0
                ? ` · ${lastCompletedImport.warningCount} warning(s)`
                : ''}
              .
            </div>
            {lastCompletedImport.items.length > 0 && (
              <ul
                style={{
                  margin: '2px 0 0',
                  paddingLeft: '1.15rem',
                  fontSize: '0.72rem',
                  color: 'var(--text-secondary)',
                }}
              >
                {lastCompletedImport.items.map((item, idx) => (
                  <li key={`${item}_${idx}`}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        {importWarnings.length > 0 && (
          <div
            style={{
              marginTop: '0.75rem',
              padding: '8px 10px',
              borderRadius: '6px',
              border: '1px solid rgba(245, 158, 11, 0.5)',
              backgroundColor: 'rgba(245, 158, 11, 0.1)',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.78rem',
                fontWeight: 600,
                color: '#f59e0b',
              }}
            >
              <AlertTriangle size={14} />
              <span>Import Prerequisite Warnings ({importWarnings.length})</span>
            </div>
            <ul
              style={{
                margin: 0,
                paddingLeft: '1.15rem',
                fontSize: '0.74rem',
                color: 'var(--text-secondary)',
              }}
            >
              {importWarnings.slice(0, 12).map((w, idx) => (
                <li key={`${w.code}_${w.tileId}_${idx}`}>{w.message}</li>
              ))}
              {importWarnings.length > 12 && (
                <li>…and {importWarnings.length - 12} more warning(s).</li>
              )}
            </ul>
          </div>
        )}
      </div>

      {/* Typed confirmation required whenever Replace mode removes/revokes existing records */}
      <TypedConfirmModal
        isOpen={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm Checkpoint Replace"
        description={
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <p style={{ margin: 0 }}>
              Replace mode will modify event <strong>{eventId}</strong> to match the selected
              checkpoint sections and remove/revoke records not present in the file:
            </p>
            <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
              {preview && preview.plan.diff.teams.remove > 0 && (
                <li>
                  Delete <strong>{preview.plan.diff.teams.remove}</strong> team(s) (and their
                  cached progress)
                </li>
              )}
              {preview && preview.plan.diff.members.remove > 0 && (
                <li>
                  Remove <strong>{preview.plan.diff.members.remove}</strong> event member(s)
                </li>
              )}
              {preview && preview.plan.diff.progress.remove > 0 && (
                <li>
                  Delete <strong>{preview.plan.diff.progress.remove}</strong> progress record(s)
                </li>
              )}
              {preview && preview.plan.diff.progress.revoke > 0 && (
                <li>
                  Revoke <strong>{preview.plan.diff.progress.revoke}</strong> score adjustment(s)
                </li>
              )}
            </ul>
          </div>
        }
        expectedText={eventId}
        expectedLabel="the event ID"
        confirmButtonLabel="Replace & Save"
        isBusy={isImporting}
        onConfirm={() => void runImport()}
      />
    </div>
  );
};
