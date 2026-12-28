import React, { useEffect, useMemo, useState } from 'react';
import { Archive, BookOpen, Eye, EyeOff, Layers, Megaphone, Plus, Presentation, RotateCcw, Save } from 'lucide-react';
import { HelpTip } from '../../components/ui/HelpTip';
import { BufferedNumberInput } from '../../components/ui/BufferedNumberInput';
import { MarkdownEditorField } from '../../components/ui/MarkdownEditorField';
import { RulesDocModal } from '../../components/ui/RulesDocModal';
import { TypedConfirmModal } from '../../components/ui/TypedConfirmModal';
import { WelcomeAnnouncementModal } from '../../components/ui/WelcomeAnnouncementModal';
import type { ResetCleanupMode } from '../../domain/progressReset';
import {
  getRulesProviderLabel,
  resolveRecapButtonLabel,
  resolveRulesButtonLabel,
  resolveRulesEmbed,
} from '../../utils/rulesEmbed';
import { resolveDefaultTileLabelMode } from '../../components/board/SvgTile';
import type { BoardImageStatus } from '../../components/board/VirtualCanvas';
import {
  EVENT_ACCENT_PRESETS,
  buildCanvasBackgroundThemeUpdate,
  buildThemeOverridesUpdate,
  getEventAccentPresetId,
  getEventCanvasBackground,
  isEventSurfaceTintEnabled,
} from '../../domain/eventTheme';
import { resolveEventBoards, resolveUseTilePoints } from '../../domain/conditions';
import type {
  DisplayNamePreference,
  EventConfig,
  EventMeta,
  EventStatus,
  RecapVisibility,
  TileLabelMode,
} from '../../types';
import {
  MAX_VIRTUAL_DIM,
  MIN_VIRTUAL_DIM,
  type BoardEditorCommand,
} from '../../domain/boardEditor';
import { BoardImageStatusBar } from './BoardImageStatusBar';
import { BackdropColorField } from './BackdropColorField';
import { usePostimgResolver } from './usePostimgResolver';

function toDateTimeLocalString(ts: number | null | undefined): string {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

interface EventRulesTabProps {
  eventMeta?: EventMeta;
  config: EventConfig;
  canManageLifecycle: boolean;
  canResetEventProgress: boolean;
  isReadOnly: boolean;
  imageStatus: BoardImageStatus;
  onResolvingChange?: (resolving: boolean) => void;
  onDispatch: (command: BoardEditorCommand) => void;
  onLifecycleChange: (nextStatus: EventStatus, nextHidden?: boolean) => Promise<void>;
  onSaveArchivedRecap?: (params: {
    recapUrl: string | null;
    recapLabel: string | null;
    recapVisibility: RecapVisibility;
  }) => Promise<void>;
  onResetEventProgress: (mode: ResetCleanupMode) => Promise<void>;
}

export const EventRulesTab: React.FC<EventRulesTabProps> = ({
  eventMeta,
  config,
  canManageLifecycle,
  canResetEventProgress,
  isReadOnly,
  imageStatus,
  onResolvingChange,
  onDispatch,
  onLifecycleChange,
  onSaveArchivedRecap,
  onResetEventProgress,
}) => {
  const boardArtResolver = usePostimgResolver(`${config.id}:primary`);
  const [isRulesPreviewOpen, setIsRulesPreviewOpen] = useState(false);
  const [isRecapPreviewOpen, setIsRecapPreviewOpen] = useState(false);
  const [isWelcomePreviewOpen, setIsWelcomePreviewOpen] = useState(false);
  const [isResetEventModalOpen, setIsResetEventModalOpen] = useState(false);
  const [isResettingEvent, setIsResettingEvent] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [archivedRecapUrl, setArchivedRecapUrl] = useState<string>(config.recapUrl || '');
  const [archivedRecapLabel, setArchivedRecapLabel] = useState<string>(config.recapLabel || '');
  const [archivedRecapVisibility, setArchivedRecapVisibility] = useState<RecapVisibility>(
    config.recapVisibility || 'archived_only'
  );
  const [isSavingArchivedRecap, setIsSavingArchivedRecap] = useState(false);

  useEffect(() => {
    setArchivedRecapUrl(config.recapUrl || '');
    setArchivedRecapLabel(config.recapLabel || '');
    setArchivedRecapVisibility(config.recapVisibility || 'archived_only');
  }, [config.id, config.recapUrl, config.recapLabel, config.recapVisibility]);

  const handleConfirmResetEvent = async (mode: ResetCleanupMode) => {
    if (!canResetEventProgress || isResettingEvent) return;
    setIsResettingEvent(true);
    setResetError(null);
    try {
      await onResetEventProgress(mode);
      setIsResetEventModalOpen(false);
    } catch (err: unknown) {
      setResetError(
        err instanceof Error ? err.message : 'Unable to reset event progress.'
      );
    } finally {
      setIsResettingEvent(false);
    }
  };

  const rulesEmbedInfo = useMemo(
    () => resolveRulesEmbed(config.rulesUrl),
    [config.rulesUrl]
  );
  const hasInvalidRulesUrl = Boolean(config.rulesUrl?.trim() && !rulesEmbedInfo);

  useEffect(() => {
    onResolvingChange?.(boardArtResolver.isResolving);
  }, [boardArtResolver.isResolving, onResolvingChange]);

  const applyResolvedPrimaryBoardArt = (resolved: {
    url: string;
    lowResUrl: string | null;
  }) => {
    const currentUrl = config.boardImageUrl || '';
    const currentLowRes = config.boardImageLowResUrl ?? null;
    if (resolved.url === currentUrl && resolved.lowResUrl === currentLowRes) {
      return;
    }
    onDispatch({
      type: 'update_config',
      partial: {
        boardImageUrl: resolved.url,
        boardImageLowResUrl: resolved.lowResUrl,
      },
    });
  };

  const resolveAuxImageOnBlur = (
    rawUrl: string,
    field: 'coverImageUrl' | 'censoredBoardImageUrl'
  ) => {
    boardArtResolver.resolveField(field, rawUrl, ({ url }) => {
      onDispatch({
        type: 'update_config',
        partial: { [field]: url },
      });
    });
  };
  const currentStatus: EventStatus = eventMeta?.status || 'active';
  const isHiddenFromHome = Boolean(eventMeta?.isHiddenFromHome);
  const boards = useMemo(
    () => resolveEventBoards(config.boards, config.boardTitle || 'Main Board'),
    [config.boards, config.boardTitle]
  );
  const isMultiBoard = boards.length > 1;
  const useTilePoints = resolveUseTilePoints(config);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <h2 style={{ fontSize: '1.05rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Archive size={16} color="var(--accent-primary)" />
          <span>Event Status &amp; Home Visibility</span>
        </h2>

        <div>
          <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
            Event Lifecycle Status
          </label>
          <select
            className="input"
            disabled={!canManageLifecycle}
            value={currentStatus}
            onChange={(e) => {
              const nextStatus = e.target.value as EventStatus;
              if (currentStatus === 'archived' && nextStatus !== 'archived') {
                const confirmed = window.confirm(
                  `Unarchive this event and switch it back to "${nextStatus}"? Editing and submissions will be re-enabled.`
                );
                if (!confirmed) return;
              }
              void onLifecycleChange(nextStatus, nextStatus === 'archived' ? isHiddenFromHome : false);
            }}
          >
            <option value="draft">Draft (Staff Only)</option>
            <option value="active">Active (Live / Scheduled)</option>
            <option value="archived">Archived (Read-Only)</option>
          </select>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            {currentStatus === 'draft'
              ? 'Draft events are hidden from players, spectators, and non-staff Site Admins.'
              : currentStatus === 'archived'
                ? 'Archived events are read-only. You can still update the Event Presentation / Recap below, hide/unhide from Home, or unarchive above.'
                : 'Active events appear on Home unless Setup Mode is enabled below.'}
          </div>
        </div>

        {currentStatus === 'archived' && (
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              cursor: canManageLifecycle ? 'pointer' : 'not-allowed',
              padding: '10px 12px',
              backgroundColor: 'var(--bg-surface-elevated)',
              borderRadius: '8px',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div>
              <div style={{ fontSize: '0.84rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <EyeOff size={14} color="var(--text-secondary)" />
                <span>Hide Archived Event from Home</span>
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Hides this archived bingo from Home, Event Switcher, and direct links for non-staff.
              </div>
            </div>
            <input
              type="checkbox"
              disabled={!canManageLifecycle}
              checked={isHiddenFromHome}
              onChange={(e) => void onLifecycleChange('archived', e.target.checked)}
              style={{ width: '18px', height: '18px' }}
            />
          </label>
        )}
      </div>

      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <h2 style={{ fontSize: '1.1rem', margin: 0 }}>Event Rules & Configuration</h2>

        <div>
          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
            Event Title
          </label>
          <input
            type="text"
            className="input"
            disabled={isReadOnly}
            value={config.pageTitle || ''}
            onChange={(e) =>
              onDispatch({ type: 'update_config', partial: { pageTitle: e.target.value } })
            }
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
            Clan / Organization Name
          </label>
          <input
            type="text"
            className="input"
            disabled={isReadOnly}
            value={config.organizationName || ''}
            onChange={(e) =>
              onDispatch({ type: 'update_config', partial: { organizationName: e.target.value } })
            }
          />
        </div>

        <MarkdownEditorField
          id="event-description"
          label="Event Description (Optional — shown on Home Page cards)"
          value={config.description || ''}
          disabled={isReadOnly}
          allowImages={false}
          rows={3}
          maxLength={1000}
          showCharCount
          placeholder="Brief description of the event format, prizes, or theme..."
          emptyPreviewText="No event description entered yet."
          onChange={(next) =>
            onDispatch({
              type: 'update_config',
              partial: { description: next || null },
            })
          }
        />

        {/* Event Rules Document (Optional — Navbar Modal) */}
        <div
          style={{
            padding: '12px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', fontWeight: 600 }}>
              <BookOpen size={15} color="var(--accent-primary)" />
              <span>Event Rules Document (Optional)</span>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!rulesEmbedInfo}
              onClick={() => setIsRulesPreviewOpen(true)}
              style={{ padding: '4px 10px', fontSize: '0.74rem' }}
            >
              <Eye size={13} />
              <span>Preview Rules Modal</span>
            </button>
          </div>

          <div>
            <label
              htmlFor="event-rules-url"
              style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
            >
              Rules Document URL (Google Docs / Sheets / Slides / Drive or external HTTPS link)
            </label>
            <input
              id="event-rules-url"
              type="url"
              className="input"
              maxLength={500}
              disabled={isReadOnly}
              placeholder="https://docs.google.com/document/d/.../edit"
              value={config.rulesUrl || ''}
              onChange={(e) =>
                onDispatch({
                  type: 'update_config',
                  partial: { rulesUrl: e.target.value || null },
                })
              }
            />
            {rulesEmbedInfo && (
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                {getRulesProviderLabel(rulesEmbedInfo.provider)}
              </div>
            )}
            {hasInvalidRulesUrl && (
              <div style={{ fontSize: '0.72rem', color: 'var(--danger)', marginTop: '4px' }}>
                Enter a valid http:// or https:// URL.
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="event-rules-label"
              style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
            >
              Navbar Button Label (Optional — defaults to &ldquo;Rules&rdquo;)
            </label>
            <input
              id="event-rules-label"
              type="text"
              className="input"
              maxLength={40}
              disabled={isReadOnly}
              placeholder="Rules"
              value={config.rulesLabel || ''}
              onChange={(e) =>
                onDispatch({
                  type: 'update_config',
                  partial: { rulesLabel: e.target.value || null },
                })
              }
            />
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              cursor: isReadOnly ? 'not-allowed' : 'pointer',
            }}
          >
            <input
              type="checkbox"
              disabled={isReadOnly}
              checked={Boolean(config.showRulesWhenCensored)}
              onChange={(e) =>
                onDispatch({
                  type: 'update_config',
                  partial: { showRulesWhenCensored: e.target.checked },
                })
              }
              style={{ marginTop: '3px', width: '16px', height: '16px', flexShrink: 0 }}
            />
            <div>
              <div style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                Show Rules link during Censor Mode
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                Leave unchecked if your rules document lists tiles or spoilers before launch. Always hidden during Draft &amp; Setup Mode for non-staff.
              </div>
            </div>
          </label>

          <RulesDocModal
            isOpen={isRulesPreviewOpen}
            onClose={() => setIsRulesPreviewOpen(false)}
            rulesUrl={config.rulesUrl}
            title={`${config.pageTitle || 'Event'} — ${resolveRulesButtonLabel(config.rulesLabel)}`}
          />
        </div>

        {/* Optional Event Presentation / Recap Document */}
        {(() => {
          const isArchivedRecapMode =
            currentStatus === 'archived' && Boolean(onSaveArchivedRecap) && canManageLifecycle;
          const activeRecapUrl = isArchivedRecapMode ? archivedRecapUrl : config.recapUrl || '';
          const activeRecapLabel = isArchivedRecapMode
            ? archivedRecapLabel
            : config.recapLabel || '';
          const activeRecapVisibility = isArchivedRecapMode
            ? archivedRecapVisibility
            : config.recapVisibility || 'archived_only';
          const isRecapFieldDisabled = isArchivedRecapMode ? isSavingArchivedRecap : isReadOnly;
          const isArchivedRecapDirty =
            isArchivedRecapMode &&
            ((archivedRecapUrl.trim() || null) !== (config.recapUrl?.trim() || null) ||
              (archivedRecapLabel.trim() || null) !== (config.recapLabel?.trim() || null) ||
              archivedRecapVisibility !== (config.recapVisibility || 'archived_only'));
          const expectedMetaRecapUrl =
            activeRecapVisibility === 'staff_only' ? null : activeRecapUrl.trim() || null;
          const expectedMetaRecapLabel = expectedMetaRecapUrl
            ? activeRecapLabel.trim().slice(0, 40) || null
            : null;
          const isArchivedMetaOutOfSync =
            isArchivedRecapMode &&
            ((eventMeta?.recapUrl ?? null) !== expectedMetaRecapUrl ||
              (eventMeta?.recapLabel ?? null) !== expectedMetaRecapLabel);
          const canSaveArchivedRecap =
            isArchivedRecapMode && (isArchivedRecapDirty || isArchivedMetaOutOfSync);
          const recapEmbed = activeRecapUrl.trim() ? resolveRulesEmbed(activeRecapUrl) : null;
          const isRecapUrlInvalid = Boolean(activeRecapUrl.trim()) && !recapEmbed;

          const handleSaveArchivedRecapClick = async () => {
            if (!onSaveArchivedRecap || isSavingArchivedRecap || isRecapUrlInvalid) return;
            setIsSavingArchivedRecap(true);
            try {
              await onSaveArchivedRecap({
                recapUrl: archivedRecapUrl.trim() || null,
                recapLabel: archivedRecapLabel.trim() || null,
                recapVisibility: archivedRecapVisibility,
              });
            } finally {
              setIsSavingArchivedRecap(false);
            }
          };

          return (
            <div
              style={{
                padding: '0.75rem',
                borderRadius: '8px',
                border: isArchivedRecapMode
                  ? '1px solid var(--accent-glow)'
                  : '1px solid var(--border-subtle)',
                backgroundColor: 'var(--bg-surface-elevated)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.6rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.84rem', fontWeight: 600 }}>
                  <Presentation size={15} color="var(--accent-primary)" />
                  <span>Event Presentation / Recap (Optional)</span>
                  <HelpTip
                    label="About Presentation / Recap"
                    text="Attach a Google Slides deck, doc, or external recap link (e.g. post-event presentation). Can be added or updated even after the event is archived. Stored in staff-only private config whenever hidden."
                  />
                  {isArchivedRecapMode && (
                    <span className="badge badge-submitted" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
                      Editable while archived
                    </span>
                  )}
                </div>
                {activeRecapUrl.trim() && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                    onClick={() => setIsRecapPreviewOpen(true)}
                  >
                    <Eye size={13} />
                    <span>Preview</span>
                  </button>
                )}
              </div>

              <input
                type="url"
                className="input"
                disabled={isRecapFieldDisabled}
                value={activeRecapUrl}
                placeholder="https://docs.google.com/presentation/d/..."
                onChange={(e) => {
                  if (isArchivedRecapMode) {
                    setArchivedRecapUrl(e.target.value);
                  } else {
                    onDispatch({
                      type: 'update_config',
                      partial: { recapUrl: e.target.value || null },
                    });
                  }
                }}
              />
              {activeRecapUrl.trim() &&
                (recapEmbed ? (
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {getRulesProviderLabel(recapEmbed.provider)}
                  </div>
                ) : (
                  <div style={{ fontSize: '0.72rem', color: 'var(--status-partially-complete-text)' }}>
                    Enter a valid https:// or http:// URL.
                  </div>
                ))}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '8px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                    Button Label
                  </label>
                  <input
                    type="text"
                    className="input"
                    maxLength={40}
                    disabled={isRecapFieldDisabled}
                    value={activeRecapLabel}
                    placeholder="Presentation"
                    onChange={(e) => {
                      if (isArchivedRecapMode) {
                        setArchivedRecapLabel(e.target.value);
                      } else {
                        onDispatch({
                          type: 'update_config',
                          partial: { recapLabel: e.target.value || null },
                        });
                      }
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                    Visibility
                  </label>
                  <select
                    className="input"
                    disabled={isRecapFieldDisabled}
                    value={activeRecapVisibility}
                    onChange={(e) => {
                      const nextVis = e.target.value as RecapVisibility;
                      if (isArchivedRecapMode) {
                        setArchivedRecapVisibility(nextVis);
                      } else {
                        onDispatch({
                          type: 'update_config',
                          partial: { recapVisibility: nextVis },
                        });
                      }
                    }}
                  >
                    <option value="archived_only">Archived Only (Default)</option>
                    <option value="always">Always Visible (When Live)</option>
                    <option value="staff_only">Staff Only</option>
                  </select>
                </div>
              </div>

              {isArchivedRecapMode && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', paddingTop: '2px' }}>
                  <span
                    style={{
                      fontSize: '0.72rem',
                      color: canSaveArchivedRecap
                        ? 'var(--status-partially-complete-text)'
                        : 'var(--text-muted)',
                    }}
                  >
                    {isArchivedRecapDirty
                      ? 'Unsaved presentation changes'
                      : isArchivedMetaOutOfSync
                        ? 'Not yet synced to Home card — click Save Presentation to publish.'
                        : 'Saved directly without unarchiving this event.'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ padding: '5px 12px', fontSize: '0.78rem' }}
                    disabled={isSavingArchivedRecap || !canSaveArchivedRecap || isRecapUrlInvalid}
                    onClick={() => void handleSaveArchivedRecapClick()}
                  >
                    <Save size={13} />
                    <span>{isSavingArchivedRecap ? 'Saving...' : 'Save Presentation'}</span>
                  </button>
                </div>
              )}

              <RulesDocModal
                isOpen={isRecapPreviewOpen}
                onClose={() => setIsRecapPreviewOpen(false)}
                rulesUrl={activeRecapUrl}
                title={`${config.pageTitle || 'Event'} — ${resolveRecapButtonLabel(activeRecapLabel)}`}
              />
            </div>
          );
        })()}

        {/* Welcome Announcement Popup (Optional — Navbar Megaphone + First-Visit Modal) */}
        <div
          style={{
            padding: '0.75rem',
            borderRadius: '8px',
            border: '1px solid var(--border-subtle)',
            backgroundColor: 'var(--bg-surface-elevated)',
          }}
        >
          <MarkdownEditorField
            id="event-welcome-message"
            label={
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600, color: 'var(--text-primary)' }}>
                <Megaphone size={14} color="var(--accent-primary)" />
                <span>Welcome Announcement Popup (Optional)</span>
              </span>
            }
            value={config.welcomeMessage || ''}
            disabled={isReadOnly}
            allowImages
            resolverKey={`${config.id}:welcome`}
            rows={3}
            placeholder="Shown as a popup on first visit (re-opens automatically if updated mid-event)..."
            emptyPreviewText="No welcome announcement entered yet."
            extraToolbarAction={
              config.welcomeMessage?.trim() ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '2px 7px', fontSize: '0.7rem' }}
                  onClick={() => setIsWelcomePreviewOpen(true)}
                >
                  <Eye size={11} />
                  <span>Preview Popup</span>
                </button>
              ) : undefined
            }
            onChange={(next) =>
              onDispatch({
                type: 'update_config',
                partial: { welcomeMessage: next || null },
              })
            }
          />
          <WelcomeAnnouncementModal
            isOpen={isWelcomePreviewOpen}
            onClose={() => setIsWelcomePreviewOpen(false)}
            eventTitle={config.pageTitle || 'Event'}
            message={config.welcomeMessage || ''}
          />
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
            Cover Image URL (Optional — spoiler-safe Home card preview)
          </label>
          <input
            type="text"
            className="input"
            disabled={isReadOnly}
            value={config.coverImageUrl || ''}
            placeholder="https://i.postimg.cc/..."
            onChange={(e) => {
              const val = e.target.value;
              boardArtResolver.markFieldInput('coverImageUrl', val);
              onDispatch({
                type: 'update_config',
                partial: { coverImageUrl: val || null },
              });
            }}
            onBlur={(e) => resolveAuxImageOnBlur(e.target.value, 'coverImageUrl')}
          />
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Always used on the Home Page event card when set, even during Setup or Censor Mode.
          </div>
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
            Censored Board Image URL (Optional — shown during Censor Mode)
          </label>
          <input
            type="text"
            className="input"
            disabled={isReadOnly}
            value={config.censoredBoardImageUrl || ''}
            placeholder="https://i.postimg.cc/..."
            onChange={(e) => {
              const val = e.target.value;
              boardArtResolver.markFieldInput('censoredBoardImageUrl', val);
              onDispatch({
                type: 'update_config',
                partial: { censoredBoardImageUrl: val || null },
              });
            }}
            onBlur={(e) => resolveAuxImageOnBlur(e.target.value, 'censoredBoardImageUrl')}
          />
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Shown on the Board (and Home if no Cover Image is set) while Censor Tiles Before Event is enabled.
          </div>
        </div>

        {isMultiBoard ? (
          <div
            style={{
              padding: '10px 12px',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-surface-elevated)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.8rem',
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <Layers size={15} color="var(--accent-primary)" />
            <span>
              Multi-board mode active ({boards.length} boards). Edit each board&apos;s artwork, dimensions, and unlock rules in the <strong>Boards</strong> strip above.
            </span>
          </div>
        ) : (
          <>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Board Background Image URL (Real Board Artwork)
              </label>
              <input
                type="text"
                className="input"
                disabled={isReadOnly}
                value={config.boardImageUrl || ''}
                placeholder="https://i.postimg.cc/..."
                onChange={(e) => {
                  const val = e.target.value;
                  onDispatch({
                    type: 'update_config',
                    partial: { boardImageUrl: val || null },
                  });
                  boardArtResolver.scheduleResolve(val, applyResolvedPrimaryBoardArt);
                }}
                onBlur={(e) =>
                  boardArtResolver.triggerResolve(e.target.value, applyResolvedPrimaryBoardArt)
                }
              />
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                Stored in a staff-only private document while Draft, Setup Mode, or Censor Mode is enabled so the URL cannot leak. Postimg links auto-upgrade to full resolution.
              </div>
              <BoardImageStatusBar
                url={config.boardImageUrl}
                imageStatus={imageStatus}
                isResolving={boardArtResolver.isResolving}
                notice={boardArtResolver.notice}
                resolveError={boardArtResolver.resolveError}
                isReadOnly={isReadOnly}
                onMatchAspectRatio={(dims) =>
                  onDispatch({
                    type: 'match_image_aspect',
                    imageWidth: dims.width,
                    imageHeight: dims.height,
                  })
                }
                onRetryResolve={() =>
                  boardArtResolver.triggerResolve(
                    config.boardImageUrl || '',
                    applyResolvedPrimaryBoardArt,
                    { force: true }
                  )
                }
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div>
                  <label
                    htmlFor="event-virtual-width"
                    style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
                  >
                    Virtual Width (px)
                  </label>
                  <BufferedNumberInput
                    id="event-virtual-width"
                    className="input"
                    min={MIN_VIRTUAL_DIM}
                    max={MAX_VIRTUAL_DIM}
                    disabled={isReadOnly}
                    aria-describedby="event-virtual-dims-hint"
                    value={config.virtualWidth || 3000}
                    onCommit={(nextWidth) =>
                      onDispatch({
                        type: 'update_config',
                        partial: { virtualWidth: nextWidth },
                      })
                    }
                  />
                </div>
                <div>
                  <label
                    htmlFor="event-virtual-height"
                    style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
                  >
                    Virtual Height (px)
                  </label>
                  <BufferedNumberInput
                    id="event-virtual-height"
                    className="input"
                    min={MIN_VIRTUAL_DIM}
                    max={MAX_VIRTUAL_DIM}
                    disabled={isReadOnly}
                    aria-describedby="event-virtual-dims-hint"
                    value={config.virtualHeight || 2000}
                    onCommit={(nextHeight) =>
                      onDispatch({
                        type: 'update_config',
                        partial: { virtualHeight: nextHeight },
                      })
                    }
                  />
                </div>
              </div>
              <div id="event-virtual-dims-hint" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                {MIN_VIRTUAL_DIM.toLocaleString()}–{MAX_VIRTUAL_DIM.toLocaleString()} px. Press Enter or click outside to apply.
              </div>
            </div>

            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-surface-elevated)',
                border: '1px solid var(--border-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ fontSize: '0.82rem', fontWeight: 600, display: 'flex', alignItems: 'center' }}>
                <span>Multi-Board Progression</span>
                <HelpTip
                  label="About Multi-Board Progression"
                  text="Split an event into ordered hidden boards like a progression race. Single-board events keep all multi-board controls hidden."
                />
              </div>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ fontSize: '0.76rem', padding: '4px 10px' }}
                disabled={isReadOnly}
                onClick={() => onDispatch({ type: 'add_board' })}
              >
                <Plus size={13} />
                <span>Add Second Board</span>
              </button>
            </div>
          </>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
            gap: '8px',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
              Event Start Time
            </label>
            <input
              type="datetime-local"
              className="input"
              style={{ width: '100%', boxSizing: 'border-box' }}
              disabled={isReadOnly}
              value={toDateTimeLocalString(config.startTime)}
              onChange={(e) =>
                onDispatch({
                  type: 'update_config',
                  partial: {
                    startTime: e.target.value ? new Date(e.target.value).getTime() : null,
                  },
                })
              }
            />
          </div>
          <div style={{ minWidth: 0 }}>
            <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
              Event End Time
            </label>
            <input
              type="datetime-local"
              className="input"
              style={{ width: '100%', boxSizing: 'border-box' }}
              disabled={isReadOnly}
              value={toDateTimeLocalString(config.endTime)}
              onChange={(e) =>
                onDispatch({
                  type: 'update_config',
                  partial: {
                    endTime: e.target.value ? new Date(e.target.value).getTime() : null,
                  },
                })
              }
            />
          </div>
        </div>

        {/* Curated Event Accent Theme */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <div style={{ fontSize: '0.84rem', fontWeight: 700, display: 'flex', alignItems: 'center' }}>
            <span>Page Accent Theme</span>
            <HelpTip
              label="About Page Accent Theme"
              text="Choose a curated accent palette matched to your board artwork. All presets are pre-tuned for contrast across Dark, Light, and Aussie modes."
            />
          </div>
          {(() => {
            const activePresetId = getEventAccentPresetId(config.themeOverrides);
            const surfaceTintOn = isEventSurfaceTintEnabled(config.themeOverrides);
            return (
              <>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))',
                    gap: '6px',
                  }}
                >
                  {EVENT_ACCENT_PRESETS.map((preset) => {
                    const isSelected = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        disabled={isReadOnly}
                        onClick={() =>
                          onDispatch({
                            type: 'update_config',
                            partial: {
                              themeOverrides: buildThemeOverridesUpdate(
                                config.themeOverrides,
                                preset.id,
                                preset.id === 'default' ? false : surfaceTintOn
                              ),
                            },
                          })
                        }
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '7px',
                          padding: '6px 8px',
                          borderRadius: '6px',
                          border: isSelected
                            ? '1.5px solid var(--accent-primary)'
                            : '1px solid var(--border-subtle)',
                          backgroundColor: isSelected
                            ? 'var(--accent-glow)'
                            : 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                          fontSize: '0.76rem',
                          fontWeight: isSelected ? 700 : 500,
                          cursor: isReadOnly ? 'not-allowed' : 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: '14px',
                            height: '14px',
                            borderRadius: '50%',
                            flexShrink: 0,
                            background: `linear-gradient(135deg, ${preset.swatchPrimary} 0%, ${preset.swatchSecondary} 100%)`,
                            border: '1px solid rgba(255, 255, 255, 0.25)',
                          }}
                        />
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {preset.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '0.78rem',
                    color:
                      activePresetId === 'default' ? 'var(--text-muted)' : 'var(--text-secondary)',
                    cursor:
                      isReadOnly || activePresetId === 'default' ? 'not-allowed' : 'pointer',
                    marginTop: '2px',
                  }}
                >
                  <input
                    type="checkbox"
                    disabled={isReadOnly || activePresetId === 'default'}
                    checked={activePresetId !== 'default' && surfaceTintOn}
                    onChange={(e) =>
                      onDispatch({
                        type: 'update_config',
                        partial: {
                          themeOverrides: buildThemeOverridesUpdate(
                            config.themeOverrides,
                            activePresetId,
                            e.target.checked
                          ),
                        },
                      })
                    }
                  />
                  <span>Subtle background surface tint</span>
                </label>

                <div
                  style={{
                    borderTop: '1px solid var(--border-subtle)',
                    paddingTop: '8px',
                    marginTop: '2px',
                  }}
                >
                  <BackdropColorField
                    id="event-canvas-backdrop-color"
                    label={
                      isMultiBoard
                        ? 'Default Board Backdrop (Optional)'
                        : 'Board Backdrop Colour (Optional)'
                    }
                    helpText={
                      isMultiBoard
                        ? 'Default colour behind all boards when zoomed out. Automatically matches Dark/Light/Aussie theme when blank; individual boards can override this in Board Settings.'
                        : 'Colour behind the board when zoomed out. Leave blank to automatically follow the active Dark/Light/Aussie and Event Accent theme.'
                    }
                    value={getEventCanvasBackground(config.themeOverrides)}
                    placeholder="Auto (Matches Theme)"
                    disabled={isReadOnly}
                    onChange={(nextColor) =>
                      onDispatch({
                        type: 'update_config',
                        partial: {
                          themeOverrides: buildCanvasBackgroundThemeUpdate(
                            config.themeOverrides,
                            nextColor
                          ),
                        },
                      })
                    }
                  />
                </div>
              </>
            );
          })()}
        </div>

        <div>
          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
            Evidence Label
          </label>
          <input
            type="text"
            className="input"
            disabled={isReadOnly}
            value={config.evidenceFieldLabel || 'Evidence links:'}
            onChange={(e) =>
              onDispatch({
                type: 'update_config',
                partial: { evidenceFieldLabel: e.target.value },
              })
            }
          />
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            padding: '12px',
            backgroundColor: 'var(--bg-surface-elevated)',
            borderRadius: '8px',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ fontSize: '0.86rem', fontWeight: 700 }}>Discord Server &amp; Player Names</div>
          <div>
            <label
              htmlFor="event-discord-guild-id"
              style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
            >
              Discord Server (Guild) ID (Optional)
            </label>
            <input
              id="event-discord-guild-id"
              type="text"
              className="input"
              disabled={isReadOnly}
              placeholder="Optional 17–20 digit server ID"
              value={config.discordGuildId || ''}
              onChange={(e) =>
                onDispatch({
                  type: 'update_config',
                  partial: { discordGuildId: e.target.value.trim() || null },
                })
              }
            />
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              Pulls each player&apos;s nickname &amp; avatar from this Discord server on login/refresh. Leave blank for global Discord profile or server default.
            </div>
          </div>
          <div>
            <label
              htmlFor="event-display-name-preference"
              style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
            >
              Display Name Priority
            </label>
            <select
              id="event-display-name-preference"
              className="input"
              disabled={isReadOnly}
              value={config.displayNamePreference || 'discord'}
              onChange={(e) =>
                onDispatch({
                  type: 'update_config',
                  partial: {
                    displayNamePreference: e.target.value as DisplayNamePreference,
                  },
                })
              }
            >
              <option value="discord">Discord Name first (Admin Name as pre-join fallback)</option>
              <option value="admin">Admin Name first (Discord Name as fallback)</option>
            </select>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              Per-player &quot;Force Admin Name&quot; toggles in Users &amp; Roles always take top priority.
            </div>
          </div>
        </div>

        {/* Board Tile Display Defaults */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            padding: '12px',
            backgroundColor: 'var(--bg-surface-elevated)',
            borderRadius: '8px',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ fontSize: '0.86rem', fontWeight: 700 }}>Board Tile Display</div>

          <div>
            <label
              htmlFor="event-default-tile-labels"
              style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
            >
              Default Tile Labels
              <HelpTip
                label="About Default Tile Labels"
                text="Controls what text overlay draws on tiles by default. Players can override this locally on the Board page."
              />
            </label>
            <select
              id="event-default-tile-labels"
              className="input"
              disabled={isReadOnly}
              value={resolveDefaultTileLabelMode(config)}
              onChange={(e) =>
                onDispatch({
                  type: 'update_config',
                  partial: { defaultTileLabelMode: e.target.value as TileLabelMode },
                })
              }
            >
              <option value="none">Hidden</option>
              <option value="id">IDs Only</option>
              <option value="name">Names Only</option>
              <option value="both">ID + Name</option>
            </select>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label
              htmlFor="event-tile-label-size-mode"
              style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)' }}
            >
              Tile Label Font Size
              <HelpTip
                label="About Tile Label Font Size"
                text="Auto scales text per tile size. Fixed applies the same virtual-pixel font size across every tile (useful when tile sizes vary)."
              />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '8px', alignItems: 'center' }}>
              <select
                id="event-tile-label-size-mode"
                className="input"
                disabled={isReadOnly}
                value={config.tileLabelFontSize ? 'fixed' : 'auto'}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_config',
                    partial: {
                      tileLabelFontSize: e.target.value === 'fixed' ? 28 : null,
                    },
                  })
                }
              >
                <option value="auto">Auto (Scale per tile)</option>
                <option value="fixed">Fixed (Uniform px)</option>
              </select>
              {config.tileLabelFontSize ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <BufferedNumberInput
                    id="event-tile-label-size-px"
                    aria-label="Fixed tile label font size in pixels"
                    className="input"
                    style={{ width: '78px' }}
                    min={8}
                    max={120}
                    disabled={isReadOnly}
                    value={config.tileLabelFontSize}
                    onCommit={(nextSize) =>
                      onDispatch({
                        type: 'update_config',
                        partial: { tileLabelFontSize: nextSize },
                      })
                    }
                  />
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>px</span>
                </div>
              ) : null}
            </div>
          </div>

          {useTilePoints && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                cursor: 'pointer',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.84rem', fontWeight: 600 }}>
                <span>Show Tile Points Badge</span>
                <HelpTip
                  label="About Show Tile Points Badge"
                  text="Shows or hides the corner points pill on each tile. Hover tooltips still show points unless Tile Count Only mode is enabled."
                />
              </div>
              <input
                type="checkbox"
                disabled={isReadOnly}
                checked={config.showTilePointsBadge !== false}
                onChange={(e) =>
                  onDispatch({
                    type: 'update_config',
                    partial: { showTilePointsBadge: e.target.checked },
                  })
                }
                style={{ width: '18px', height: '18px' }}
              />
            </label>
          )}
        </div>

        {/* Gameplay Toggles */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            padding: '12px',
            backgroundColor: 'var(--bg-surface-elevated)',
            borderRadius: '8px',
            border: '1px solid var(--border-subtle)',
          }}
        >
          {(
            [
              {
                key: 'setupModeEnabled' as const,
                label: 'Setup Mode Enabled',
                tip: 'Hides board and scoreboard from non-moderators while you prepare the event.',
                show: true,
              },
              {
                key: 'censorTilesBeforeEvent' as const,
                label: 'Censor Tiles Before Event',
                tip: 'Shows board layout while masking tile names & criteria until launch.',
                show: true,
              },
              {
                key: 'unlockOnVerifiedOnly' as const,
                label: 'Unlock Tile Prerequisites On Verified Only',
                tip: 'Require moderator verification before unlocking downstream tiles on the same board.',
                show: true,
              },
              {
                key: 'captainOnlySubmissions' as const,
                label: 'Captain-Only Submissions',
                tip: 'Only designated team captains can submit or edit screenshots (enforced in security rules).',
                show: true,
              },
            ]
          )
            .filter((item) => item.show)
            .map((item) => (
              <label
                key={item.key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.84rem', fontWeight: 600 }}>
                  <span>{item.label}</span>
                  <HelpTip label={`About ${item.label}`} text={item.tip} />
                </div>
                <input
                  type="checkbox"
                  disabled={isReadOnly}
                  checked={Boolean(config[item.key])}
                  onChange={(e) =>
                    onDispatch({
                      type: 'update_config',
                      partial: { [item.key]: e.target.checked },
                    })
                  }
                  style={{ width: '18px', height: '18px' }}
                />
              </label>
            ))}
        </div>
      </div>

      {/* Danger Zone: Draft-Only Whole-Event Progress Reset */}
      <div
        className="card"
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
          borderColor: 'rgba(239, 68, 68, 0.35)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <h2 style={{ fontSize: '1rem', margin: 0, color: '#fca5a5', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <RotateCcw size={16} />
            <span>Danger Zone — Reset All Event Progress</span>
          </h2>
          <span className="badge badge-locked" style={{ fontSize: '0.68rem' }}>
            Draft Only
          </span>
        </div>

        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Clears all teams&apos; tile submissions, progress caches, multi-board unlock overrides, score adjustments,
          and standings summary while keeping <strong>boards, tiles, event config, teams, and rosters</strong> intact.
        </p>

        {!canResetEventProgress && (
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
            {eventMeta?.status !== 'draft'
              ? 'Whole-event progress reset is only available while the event is in Draft status to protect live and archived bingos. To reset or remove a single team during an active event, use Teams → Reset Progress / Delete Team.'
              : 'Reconnect to Firebase before resetting event progress.'}
          </div>
        )}

        <div>
          <button
            type="button"
            className="btn btn-danger"
            disabled={!canResetEventProgress || isResettingEvent}
            onClick={() => {
              setResetError(null);
              setIsResetEventModalOpen(true);
            }}
          >
            <RotateCcw size={15} />
            <span>{isResettingEvent ? 'Resetting...' : 'Reset All Event Progress'}</span>
          </button>
        </div>

        <TypedConfirmModal
          isOpen={isResetEventModalOpen}
          onClose={() => setIsResetEventModalOpen(false)}
          title="Reset All Event Progress"
          description={
            <>
              This will clear all test submissions, team progress, board unlock overrides, score adjustments,
              and standings summary for <strong>{config.pageTitle || config.id}</strong>. Boards, tiles, config,
              teams, and rosters will be preserved.
            </>
          }
          expectedText={config.id}
          expectedLabel="Event ID"
          confirmButtonLabel="Reset All Progress"
          showCleanupModeToggle
          hardDeleteDeletesAdjustments
          isBusy={isResettingEvent}
          errorMessage={resetError}
          onConfirm={handleConfirmResetEvent}
        />
      </div>
    </div>
  );
};
