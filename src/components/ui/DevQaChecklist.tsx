import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  SkipForward,
  RotateCcw,
  Copy,
  Check,
  ExternalLink,
  Star,
  ClipboardList,
  ChevronDown,
  FileText,
  Database,
  Layers,
} from 'lucide-react';
import {
  MULTI_BOARD_SEED_EVENT_ID,
  STANDARD_SEED_EVENT_ID,
  seedFullTestDatabase,
  seedMultiBoardRaceEvent,
} from '@/dev/seedFirestore';
import {
  SMOKE_TEST_ITEMS,
  formatQaMarkdownReport,
  getQaChecklistState,
  resetQaChecklist,
  setQaGeneralNotes,
  subscribeQaChecklist,
  updateQaCheckItem,
  type QaCheckItem,
  type QaCheckStatus,
  type QaChecklistState,
} from '@/dev/smokeTestChecklist';
import {
  DEV_PERSONAS,
  buildDevPersonaSignInPayload,
} from '@/dev/personas';
import {
  formatDevSessionReport,
  getDevLogs,
  subscribeDevLogs,
  type CapturedLogEntry,
} from '@/utils/devConsoleCapture';
import { useAuthStore } from '@/stores/authStore';
import { useActiveEventMember } from '@/hooks/useActiveEventMember';
import { useConnectionStore } from '@/stores/connectionStore';
import { useEventStore } from '@/stores/eventStore';
import { navigate } from '@/stores/navigation';
import { useUIStore } from '@/stores/uiStore';
import { isUsingEmulators } from '@/services/firebase';
import { isEventRoute } from '@/types/ui';

type QaFilter = 'all' | 'pending' | 'fail' | 'multiboard' | 'standard';

interface DevQaChecklistProps {
  mode: 'full' | 'compact';
  onClose?: () => void;
}

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below if clipboard permission is blocked
    }
  }
  if (typeof document !== 'undefined') {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    } finally {
      document.body.removeChild(ta);
    }
  }
  return false;
}

const STATUS_BUTTONS: Array<{
  status: QaCheckStatus;
  label: string;
  color: string;
  activeBg: string;
  icon: React.ReactNode;
}> = [
  {
    status: 'pass',
    label: 'Pass',
    color: '#10b981',
    activeBg: 'rgba(16, 185, 129, 0.2)',
    icon: <CheckCircle2 size={13} />,
  },
  {
    status: 'fail',
    label: 'Fail',
    color: '#ef4444',
    activeBg: 'rgba(239, 68, 68, 0.2)',
    icon: <XCircle size={13} />,
  },
  {
    status: 'skip',
    label: 'Skip',
    color: '#94a3b8',
    activeBg: 'rgba(148, 163, 184, 0.2)',
    icon: <SkipForward size={13} />,
  },
];

export const DevQaChecklist: React.FC<DevQaChecklistProps> = ({ mode, onClose }) => {
  const [qaState, setQaState] = useState<QaChecklistState>(() => getQaChecklistState());
  const [logs, setLogs] = useState<CapturedLogEntry[]>(() => getDevLogs());
  const [filter, setFilter] = useState<QaFilter>('all');
  const [copiedMode, setCopiedMode] = useState<'qa' | 'both' | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [seedingPreset, setSeedingPreset] = useState<'standard' | 'multiboard' | null>(null);

  const eventId = useEventStore((s) => s.eventId);
  const events = useEventStore((s) => s.events);
  const switchEvent = useEventStore((s) => s.switchEvent);
  const tileCount = useEventStore((s) => s.tileOrder.length);
  const isEventLoaded = useEventStore((s) => s.isLoaded);

  const userProfile = useAuthStore((s) => s.userProfile);
  const eventMember = useActiveEventMember();
  const signInAsDevUser = useAuthStore((s) => s.signInAsDevUser);
  const logout = useAuthStore((s) => s.logout);

  const currentRoute = useUIStore((s) => s.currentRoute);
  const addToast = useUIStore((s) => s.addToast);
  const isOnline = useConnectionStore((s) => s.isOnline);
  const isDbConnected = useConnectionStore((s) => s.isDbConnected);

  useEffect(() => {
    setQaState(getQaChecklistState());
    return subscribeQaChecklist(() => setQaState(getQaChecklistState()));
  }, []);

  useEffect(() => {
    setLogs(getDevLogs());
    return subscribeDevLogs(() => setLogs(getDevLogs()));
  }, []);

  const stats = useMemo(() => {
    let pass = 0;
    let fail = 0;
    let skip = 0;
    let pending = 0;
    let multiBoardChecked = 0;
    let multiBoardTotal = 0;
    let standardChecked = 0;
    let standardTotal = 0;
    const ratings: number[] = [];

    for (const item of SMOKE_TEST_ITEMS) {
      const res = qaState.items[item.id];
      const status = res?.status ?? 'pending';
      const isChecked = status === 'pass' || status === 'fail' || status === 'skip';
      if (status === 'pass') pass += 1;
      else if (status === 'fail') fail += 1;
      else if (status === 'skip') skip += 1;
      else pending += 1;

      if (item.preset === 'multiboard') {
        multiBoardTotal += 1;
        if (isChecked) multiBoardChecked += 1;
      } else if (item.preset === 'standard') {
        standardTotal += 1;
        if (isChecked) standardChecked += 1;
      }

      if (typeof res?.rating === 'number') ratings.push(res.rating);
    }

    const avgRating =
      ratings.length > 0
        ? (ratings.reduce((sum, n) => sum + n, 0) / ratings.length).toFixed(1)
        : null;

    return {
      total: SMOKE_TEST_ITEMS.length,
      checked: pass + fail + skip,
      pass,
      fail,
      skip,
      pending,
      avgRating,
      multiBoard: { checked: multiBoardChecked, total: multiBoardTotal },
      standard: { checked: standardChecked, total: standardTotal },
    };
  }, [qaState]);

  const groupedItems = useMemo(() => {
    const filtered = SMOKE_TEST_ITEMS.filter((item) => {
      const status = qaState.items[item.id]?.status ?? 'pending';
      if (filter === 'pending') return status === 'pending';
      if (filter === 'fail') return status === 'fail';
      if (filter === 'multiboard') return item.preset === 'multiboard';
      if (filter === 'standard') return item.preset === 'standard';
      return true;
    });

    const groups = new Map<string, QaCheckItem[]>();
    for (const item of filtered) {
      const existing = groups.get(item.section);
      if (existing) existing.push(item);
      else groups.set(item.section, [item]);
    }
    return Array.from(groups.entries());
  }, [qaState, filter]);

  if (!import.meta.env.DEV) {
    return null;
  }

  const errorCount = logs.filter((e) => e.level === 'ERROR').length;
  const warnCount = logs.filter((e) => e.level === 'WARN').length;
  const hasStandardSeed = events.some((e) => e.id === STANDARD_SEED_EVENT_ID);
  const hasMultiBoardSeed = events.some((e) => e.id === MULTI_BOARD_SEED_EVENT_ID);

  const handleSeedPreset = async (kind: 'standard' | 'multiboard') => {
    setSeedingPreset(kind);
    try {
      const params = {
        isCurrentUserSiteAdmin: Boolean(userProfile?.isSiteAdmin),
        signInAsDevUser,
      };
      const { seedEventId } =
        kind === 'multiboard'
          ? await seedMultiBoardRaceEvent(params)
          : await seedFullTestDatabase(params);
      switchEvent(seedEventId);
      addToast({
        type: 'success',
        title: kind === 'multiboard' ? 'Multi-Board Race Ready' : 'Standard Event Ready',
        message: `Seeded "${seedEventId}". You can now use Switch & Go on ${
          kind === 'multiboard' ? 'Multi-Board' : 'Standard'
        } checks.`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Seeder Error',
        message:
          err instanceof Error
            ? err.message
            : 'Make sure Firebase Emulators (Auth, Firestore, Functions) are running.',
      });
    } finally {
      setSeedingPreset(null);
    }
  };

  const handleCopyReport = async (includeLogs: boolean) => {
    const qaReport = formatQaMarkdownReport(qaState, {
      errorCount,
      warnCount,
      activeEventId: eventId,
    });

    let payload = qaReport;
    if (includeLogs) {
      const userSummary = userProfile
        ? `${eventMember?.displayName || userProfile.displayName} (${userProfile.uid}, siteAdmin=${Boolean(
            userProfile.isSiteAdmin
          )}, eventRole=${eventMember?.role || 'none'}, team=${eventMember?.teamId || 'none'})`
        : 'Spectator (signed out)';

      const sessionReport = formatDevSessionReport(
        {
          route: currentRoute,
          url: typeof window !== 'undefined' ? window.location.href : '',
          eventId,
          eventCount: events.length,
          tileCount,
          isEventLoaded,
          userSummary,
          connectionSummary: `online=${isOnline}, db=${isDbConnected}, emulators=${isUsingEmulators}`,
        },
        logs
      );
      payload = `${qaReport}\n\n---\n\n${sessionReport}`;
    }

    const ok = await copyText(payload);
    if (ok) {
      setCopiedMode(includeLogs ? 'both' : 'qa');
      setTimeout(() => setCopiedMode(null), 2000);
      addToast({
        type: 'success',
        title: includeLogs ? 'QA Report + Logs Copied' : 'QA Report Copied',
        message: includeLogs
          ? 'Copied checklist ratings, notes, and captured dev session logs.'
          : 'Copied checklist progress, UX ratings, and notes.',
        duration: 2800,
      });
    } else {
      addToast({
        type: 'error',
        title: 'Clipboard Blocked',
        message: 'Browser blocked clipboard access.',
      });
    }
  };

  const handleGoToStep = async (item: QaCheckItem) => {
    if (item.targetEventId && !events.some((e) => e.id === item.targetEventId)) {
      const buttonLabel =
        item.preset === 'multiboard' ? 'Seed Multi-Board Race' : 'Seed Standard Event';
      addToast({
        type: 'warning',
        title: 'Seed Preset First',
        message: `Event "${item.targetEventId}" isn't seeded yet. Click "${buttonLabel}" above before jumping to this check.`,
      });
      return;
    }

    setBusyItemId(item.id);
    try {
      const nextEventId = item.targetEventId ?? eventId;

      if (item.targetEventId && eventId !== nextEventId) {
        switchEvent(nextEventId);
      }

      if (item.persona === 'spectator') {
        await logout();
      } else if (item.persona) {
        await signInAsDevUser(
          buildDevPersonaSignInPayload(item.persona, nextEventId),
          item.persona
        );
      }

      if (item.route) {
        if (isEventRoute(item.route)) {
          navigate(item.route, { eventId: nextEventId });
        } else {
          navigate(item.route);
        }
      }
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Quick Jump Failed',
        message: err instanceof Error ? err.message : 'Unable to switch persona/view.',
      });
    } finally {
      setBusyItemId(null);
    }
  };

  const handleReset = () => {
    resetQaChecklist();
    addToast({
      type: 'info',
      title: 'QA Checklist Reset',
      message: 'Cleared all smoke test statuses, ratings, and notes.',
      duration: 2200,
    });
  };

  const isCompact = mode === 'compact';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        maxHeight: isCompact ? '62vh' : 'none',
        overflow: isCompact ? 'hidden' : 'visible',
      }}
    >
      {/* Header / Actions */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          padding: isCompact ? '0.55rem 0.75rem' : '0 0 0.85rem',
          borderBottom: '1px solid var(--border-subtle)',
          backgroundColor: isCompact ? 'var(--bg-surface)' : 'transparent',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <ClipboardList size={isCompact ? 15 : 18} color="var(--accent-primary)" />
          <strong style={{ fontSize: isCompact ? '0.84rem' : '1.08rem' }}>
            Local QA Smoke Checklist
          </strong>
          <span
            className="badge badge-unlocked"
            style={{ fontSize: '0.7rem', padding: '2px 7px' }}
          >
            {stats.checked}/{stats.total} checked
          </span>
          {stats.fail > 0 && (
            <span
              className="badge"
              style={{
                fontSize: '0.7rem',
                padding: '2px 7px',
                backgroundColor: 'rgba(239, 68, 68, 0.2)',
                color: '#f87171',
              }}
            >
              {stats.fail} fail
            </span>
          )}
          {stats.avgRating && (
            <span
              className="badge"
              style={{
                fontSize: '0.7rem',
                padding: '2px 7px',
                backgroundColor: 'rgba(245, 158, 11, 0.18)',
                color: '#fbbf24',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px',
              }}
            >
              <Star size={11} />
              <span>{stats.avgRating}/5</span>
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: isCompact ? '3px 8px' : '5px 10px', fontSize: '0.74rem' }}
            onClick={() => void handleCopyReport(false)}
          >
            {copiedMode === 'qa' ? <Check size={13} /> : <Copy size={13} />}
            <span>{copiedMode === 'qa' ? 'Copied!' : 'Copy QA Report'}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: isCompact ? '3px 8px' : '5px 10px', fontSize: '0.74rem' }}
            onClick={() => void handleCopyReport(true)}
            title="Copy QA report along with captured Dev Log Dock output"
          >
            {copiedMode === 'both' ? <Check size={13} /> : <FileText size={13} />}
            <span>{copiedMode === 'both' ? 'Copied!' : 'Report + Logs'}</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: isCompact ? '3px 6px' : '5px 8px', fontSize: '0.74rem' }}
            onClick={handleReset}
            title="Clear all statuses, ratings, and notes"
          >
            <RotateCcw size={13} />
            {!isCompact && <span>Reset</span>}
          </button>
          {onClose && (
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ padding: '4px' }}
              onClick={onClose}
              title="Collapse QA checklist"
              aria-label="Collapse QA checklist"
            >
              <ChevronDown size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Step 0: Seed Presets */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '6px',
          padding: isCompact ? '0.45rem 0.75rem' : '0.6rem 0.75rem',
          marginTop: isCompact ? 0 : '0.6rem',
          borderBottom: '1px solid var(--border-subtle)',
          borderRadius: isCompact ? 0 : 'var(--radius-sm)',
          border: isCompact ? undefined : '1px solid var(--border-subtle)',
          backgroundColor: 'var(--bg-surface-elevated)',
        }}
      >
        <div style={{ fontSize: isCompact ? '0.72rem' : '0.76rem', color: 'var(--text-secondary)' }}>
          <strong>Step 0:</strong> 1. Seed the preset(s) below first. 2. Click{' '}
          <strong>Switch &amp; Go</strong> on any check to auto-switch event, persona, and page.
        </div>
        <div style={{ display: 'flex', gap: '5px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn ${hasStandardSeed ? 'btn-secondary' : 'btn-primary'}`}
            disabled={seedingPreset !== null}
            style={{ padding: '2px 8px', fontSize: '0.72rem' }}
            onClick={() => void handleSeedPreset('standard')}
          >
            <Database size={12} />
            <span>
              {seedingPreset === 'standard'
                ? 'Seeding...'
                : hasStandardSeed
                  ? '✓ Standard Ready (Re-seed)'
                  : 'Seed Standard Event'}
            </span>
          </button>
          <button
            type="button"
            className={`btn ${hasMultiBoardSeed ? 'btn-secondary' : 'btn-primary'}`}
            disabled={seedingPreset !== null}
            style={{ padding: '2px 8px', fontSize: '0.72rem' }}
            onClick={() => void handleSeedPreset('multiboard')}
          >
            <Layers size={12} />
            <span>
              {seedingPreset === 'multiboard'
                ? 'Seeding...'
                : hasMultiBoardSeed
                  ? '✓ Multi-Board Ready (Re-seed)'
                  : 'Seed Multi-Board Race'}
            </span>
          </button>
        </div>
      </div>

      {/* Filter Pills */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          flexWrap: 'wrap',
          padding: isCompact ? '0.45rem 0.75rem' : '0.65rem 0',
          borderBottom: isCompact ? '1px solid var(--border-subtle)' : 'none',
          backgroundColor: isCompact ? 'var(--bg-surface-elevated)' : 'transparent',
        }}
      >
        {(
          [
            { id: 'all', label: `All (${stats.checked}/${stats.total})` },
            { id: 'pending', label: `Pending (${stats.pending})` },
            { id: 'fail', label: `Failed (${stats.fail})` },
            {
              id: 'multiboard',
              label: `Multi-Board (${stats.multiBoard.checked}/${stats.multiBoard.total})`,
            },
            {
              id: 'standard',
              label: `Standard (${stats.standard.checked}/${stats.standard.total})`,
            },
          ] as Array<{ id: QaFilter; label: string }>
        ).map((pill) => (
          <button
            key={pill.id}
            type="button"
            className={`btn ${filter === pill.id ? 'btn-primary' : 'btn-ghost'}`}
            style={{ padding: '2px 8px', fontSize: '0.72rem' }}
            onClick={() => setFilter(pill.id)}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {/* Checklist Body */}
      <div
        style={{
          flex: 1,
          overflowY: isCompact ? 'auto' : 'visible',
          padding: isCompact ? '0.65rem 0.75rem' : '0.25rem 0 0',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
        }}
      >
        {groupedItems.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: '0.82rem', padding: '1rem 0', textAlign: 'center' }}>
            No checklist items match this filter.
          </div>
        ) : (
          groupedItems.map(([section, items]) => {
            const sectionChecked = items.filter((it) => {
              const st = qaState.items[it.id]?.status;
              return st === 'pass' || st === 'fail' || st === 'skip';
            }).length;
            return (
            <div key={section} style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  color: 'var(--text-muted)',
                }}
              >
                <span>{section}</span>
                <span style={{ fontSize: '0.7rem', fontWeight: 600 }}>
                  {sectionChecked}/{items.length}
                </span>
              </div>

              {items.map((item) => {
                const res = qaState.items[item.id] ?? {
                  status: 'pending' as QaCheckStatus,
                  rating: null,
                  notes: '',
                  updatedAt: 0,
                };
                const personaLabel = item.persona ? DEV_PERSONAS[item.persona]?.badge : null;
                const borderColor =
                  res.status === 'pass'
                    ? 'rgba(16, 185, 129, 0.45)'
                    : res.status === 'fail'
                      ? 'rgba(239, 68, 68, 0.5)'
                      : res.status === 'skip'
                        ? 'rgba(148, 163, 184, 0.35)'
                        : 'var(--border-subtle)';

                return (
                  <div
                    key={item.id}
                    className="card"
                    style={{
                      padding: isCompact ? '0.6rem 0.7rem' : '0.8rem 0.95rem',
                      borderColor,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ flex: 1, minWidth: '180px' }}>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            flexWrap: 'wrap',
                            fontWeight: 600,
                            fontSize: isCompact ? '0.82rem' : '0.9rem',
                          }}
                        >
                          <span>{item.title}</span>
                          <span
                            style={{
                              fontSize: '0.64rem',
                              fontWeight: 600,
                              padding: '1px 5px',
                              borderRadius: '999px',
                              border: '1px solid var(--border-subtle)',
                              color:
                                item.preset === 'multiboard'
                                  ? 'var(--accent-primary)'
                                  : item.preset === 'standard'
                                    ? '#fbbf24'
                                    : 'var(--text-muted)',
                              backgroundColor: 'var(--bg-surface-elevated)',
                            }}
                          >
                            {item.preset === 'multiboard'
                              ? 'Multi-Board'
                              : item.preset === 'standard'
                                ? 'Standard'
                                : 'Any'}
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: isCompact ? '0.73rem' : '0.8rem',
                            color: 'var(--text-secondary)',
                            marginTop: '2px',
                          }}
                        >
                          {item.instructions}
                        </div>
                      </div>

                      {(item.persona || item.route) && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={busyItemId === item.id}
                          style={{
                            padding: '3px 8px',
                            fontSize: '0.72rem',
                            flexShrink: 0,
                            whiteSpace: 'nowrap',
                          }}
                          onClick={() => void handleGoToStep(item)}
                          title="Auto-switch event, persona, and navigate to this screen"
                        >
                          <ExternalLink size={12} />
                          <span>
                            {busyItemId === item.id
                              ? 'Switching...'
                              : `${item.persona ? 'Switch & Go' : 'Go'}${
                                  personaLabel ? ` · ${personaLabel}` : ''
                                }${item.route ? ` · #${item.route}` : ''}`}
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Controls row: Status + optional UX rating */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                        {STATUS_BUTTONS.map((btn) => {
                          const active = res.status === btn.status;
                          return (
                            <button
                              key={btn.status}
                              type="button"
                              className="btn btn-ghost"
                              style={{
                                padding: '2px 7px',
                                fontSize: '0.72rem',
                                border: `1px solid ${active ? btn.color : 'var(--border-subtle)'}`,
                                backgroundColor: active ? btn.activeBg : 'transparent',
                                color: active ? btn.color : 'var(--text-secondary)',
                              }}
                              onClick={() =>
                                updateQaCheckItem(item.id, {
                                  status: active ? 'pending' : btn.status,
                                })
                              }
                            >
                              {btn.icon}
                              <span>{btn.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {item.rateUx && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginRight: '2px' }}>
                            UX:
                          </span>
                          {[1, 2, 3, 4, 5].map((n) => {
                            const active = res.rating === n;
                            return (
                              <button
                                key={n}
                                type="button"
                                className="btn btn-ghost"
                                style={{
                                  minWidth: '22px',
                                  height: '22px',
                                  padding: '0 4px',
                                  fontSize: '0.7rem',
                                  fontWeight: active ? 700 : 500,
                                  border: `1px solid ${
                                    active ? '#f59e0b' : 'var(--border-subtle)'
                                  }`,
                                  backgroundColor: active
                                    ? 'rgba(245, 158, 11, 0.22)'
                                    : 'transparent',
                                  color: active ? '#fbbf24' : 'var(--text-secondary)',
                                }}
                                onClick={() =>
                                  updateQaCheckItem(item.id, {
                                    rating: active ? null : n,
                                  })
                                }
                                title={`Rate UX ${n}/5`}
                              >
                                {n}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <input
                      type="text"
                      className="input"
                      placeholder="Notes (bugs, confusing labels, spacing tweaks)..."
                      value={res.notes}
                      onChange={(e) =>
                        updateQaCheckItem(item.id, { notes: e.target.value })
                      }
                      style={{
                        padding: '4px 8px',
                        fontSize: isCompact ? '0.74rem' : '0.78rem',
                      }}
                    />
                  </div>
                );
              })}
            </div>
            );
          })
        )}

        {/* General Notes */}
        <div className="card" style={{ padding: isCompact ? '0.6rem 0.7rem' : '0.85rem 1rem' }}>
          <label
            style={{
              display: 'block',
              fontSize: '0.76rem',
              fontWeight: 600,
              color: 'var(--text-secondary)',
              marginBottom: '4px',
            }}
          >
            Overall UX & Polish Notes
          </label>
          <textarea
            className="input"
            rows={isCompact ? 2 : 3}
            placeholder="General impressions, polish ideas, or anything else to hand back..."
            value={qaState.generalNotes}
            onChange={(e) => setQaGeneralNotes(e.target.value)}
            style={{ fontSize: '0.78rem', resize: 'vertical' }}
          />
        </div>
      </div>
    </div>
  );
};
