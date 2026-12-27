import React, { useEffect, useMemo, useState } from 'react';
import {
  Terminal,
  Copy,
  Check,
  Trash2,
  ChevronUp,
  ChevronDown,
  Download,
  ClipboardList,
} from 'lucide-react';
import {
  clearDevLogs,
  formatDevSessionReport,
  getDevLogs,
  subscribeDevLogs,
  type CapturedLogEntry,
  type CapturedLogLevel,
  type DevSessionContext,
} from '@/utils/devConsoleCapture';
import {
  SMOKE_TEST_ITEMS,
  getQaChecklistState,
  subscribeQaChecklist,
  type QaChecklistState,
} from '@/dev/smokeTestChecklist';
import { DevQaChecklist } from './DevQaChecklist';
import { useUIStore } from '@/stores/uiStore';
import { useEventStore } from '@/stores/eventStore';
import { useAuthStore } from '@/stores/authStore';
import { useActiveEventMember } from '@/hooks/useActiveEventMember';
import { useConnectionStore } from '@/stores/connectionStore';
import { isUsingEmulators } from '@/services/firebase';

type LevelFilter = 'ALL' | 'WARN' | 'ERROR';

async function copyTextToClipboard(text: string): Promise<boolean> {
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

const LEVEL_COLORS: Record<CapturedLogLevel, { text: string; bg: string }> = {
  DEBUG: { text: '#94a3b8', bg: 'rgba(148, 163, 184, 0.14)' },
  LOG: { text: '#cbd5e1', bg: 'rgba(148, 163, 184, 0.14)' },
  INFO: { text: '#38bdf8', bg: 'rgba(56, 189, 248, 0.16)' },
  WARN: { text: '#fbbf24', bg: 'rgba(245, 158, 11, 0.18)' },
  ERROR: { text: '#f87171', bg: 'rgba(239, 68, 68, 0.2)' },
};

export const DevLogDock: React.FC = () => {
  const [logs, setLogs] = useState<CapturedLogEntry[]>(() => getDevLogs());
  const [qaState, setQaState] = useState<QaChecklistState>(() => getQaChecklistState());
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'logs' | 'qa'>('none');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [copied, setCopied] = useState(false);

  const currentRoute = useUIStore((s) => s.currentRoute);
  const addToast = useUIStore((s) => s.addToast);
  const eventId = useEventStore((s) => s.eventId);
  const eventsCount = useEventStore((s) => s.events.length);
  const tileCount = useEventStore((s) => s.tileOrder.length);
  const isEventLoaded = useEventStore((s) => s.isLoaded);
  const userProfile = useAuthStore((s) => s.userProfile);
  const eventMember = useActiveEventMember();
  const isOnline = useConnectionStore((s) => s.isOnline);
  const isDbConnected = useConnectionStore((s) => s.isDbConnected);

  useEffect(() => {
    setLogs(getDevLogs());
    return subscribeDevLogs(() => {
      setLogs(getDevLogs());
    });
  }, []);

  useEffect(() => {
    setQaState(getQaChecklistState());
    return subscribeQaChecklist(() => {
      setQaState(getQaChecklistState());
    });
  }, []);

  const buildContext = (): DevSessionContext => {
    const userSummary = userProfile
      ? `${eventMember?.displayName || userProfile.displayName} (${userProfile.uid}, siteAdmin=${Boolean(
          userProfile.isSiteAdmin
        )}, eventRole=${eventMember?.role || 'none'}, team=${eventMember?.teamId || 'none'})`
      : 'Spectator (signed out)';

    return {
      route: currentRoute,
      url: typeof window !== 'undefined' ? window.location.href : '',
      eventId,
      eventCount: eventsCount,
      tileCount,
      isEventLoaded,
      userSummary,
      connectionSummary: `online=${isOnline}, db=${isDbConnected}, emulators=${isUsingEmulators}`,
    };
  };

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const w = window as unknown as { __copyBingoLogs?: () => Promise<string> };
    w.__copyBingoLogs = async () => {
      const report = formatDevSessionReport(buildContext(), getDevLogs());
      await copyTextToClipboard(report);
      return report;
    };
    return () => {
      delete w.__copyBingoLogs;
    };
  });

  const filteredLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return logs.filter((entry) => {
      if (levelFilter === 'ERROR' && entry.level !== 'ERROR') return false;
      if (levelFilter === 'WARN' && entry.level !== 'WARN' && entry.level !== 'ERROR') return false;
      if (q && !entry.message.toLowerCase().includes(q) && !entry.level.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [logs, levelFilter, searchTerm]);

  if (!import.meta.env.DEV) {
    return null;
  }

  const errorCount = logs.filter((e) => e.level === 'ERROR').length;
  const warnCount = logs.filter((e) => e.level === 'WARN').length;
  const qaCheckedCount = SMOKE_TEST_ITEMS.filter((item) => {
    const status = qaState.items[item.id]?.status;
    return status === 'pass' || status === 'fail' || status === 'skip';
  }).length;
  const qaFailCount = SMOKE_TEST_ITEMS.filter(
    (item) => qaState.items[item.id]?.status === 'fail'
  ).length;

  const handleCopySession = async (entriesToCopy: CapturedLogEntry[]) => {
    const report = formatDevSessionReport(buildContext(), entriesToCopy);
    const ok = await copyTextToClipboard(report);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      addToast({
        type: 'success',
        title: 'Dev Session Copied',
        message: `Copied diagnostic header + ${entriesToCopy.length} log entries to clipboard.`,
        duration: 2800,
      });
    } else {
      addToast({
        type: 'error',
        title: 'Clipboard Blocked',
        message: 'Browser blocked clipboard access — use Download .log instead.',
      });
    }
  };

  const handleDownloadLog = () => {
    const report = formatDevSessionReport(buildContext(), filteredLogs);
    const blob = new Blob([report], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bingo-dev-session-${new Date().toISOString().replace(/[:.]/g, '-')}.log.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside
      aria-label="Dev Console Log Capture"
      style={{
        position: 'fixed',
        bottom: '1rem',
        left: '1rem',
        zIndex: 9998,
        maxWidth: 'calc(100vw - 2rem)',
        width: activeDrawer !== 'none' ? 'min(780px, calc(100vw - 2rem))' : 'auto',
      }}
    >
      {activeDrawer === 'none' ? (
        <div
          className="glass-panel"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '0.35rem 0.55rem',
            boxShadow: 'var(--shadow-lg)',
            borderColor:
              errorCount > 0 || qaFailCount > 0 ? 'rgba(239, 68, 68, 0.55)' : 'var(--border-strong)',
          }}
        >
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '0.25rem 0.45rem', fontSize: '0.76rem' }}
            onClick={() => setActiveDrawer('logs')}
            title="Expand captured console feed"
          >
            <Terminal size={14} color="var(--accent-primary)" />
            <span>Dev Logs ({logs.length})</span>
            {errorCount > 0 && (
              <span
                style={{
                  backgroundColor: '#ef4444',
                  color: '#fff',
                  borderRadius: '999px',
                  padding: '0 6px',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                }}
              >
                {errorCount} err
              </span>
            )}
            {errorCount === 0 && warnCount > 0 && (
              <span
                style={{
                  backgroundColor: 'rgba(245, 158, 11, 0.25)',
                  color: '#fbbf24',
                  borderRadius: '999px',
                  padding: '0 6px',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                }}
              >
                {warnCount} warn
              </span>
            )}
            <ChevronUp size={13} />
          </button>

          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '0.25rem 0.45rem', fontSize: '0.76rem' }}
            onClick={() => setActiveDrawer('qa')}
            title="Open local QA smoke test checklist"
          >
            <ClipboardList size={14} color="var(--accent-primary)" />
            <span>
              QA ({qaCheckedCount}/{SMOKE_TEST_ITEMS.length})
            </span>
            {qaFailCount > 0 && (
              <span
                style={{
                  backgroundColor: '#ef4444',
                  color: '#fff',
                  borderRadius: '999px',
                  padding: '0 6px',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                }}
              >
                {qaFailCount} fail
              </span>
            )}
            <ChevronUp size={13} />
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: '0.25rem 0.55rem', fontSize: '0.75rem' }}
            onClick={() => handleCopySession(logs)}
            title="Copy full session diagnostics & console log feed to clipboard"
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? 'Copied!' : 'Copy Log'}</span>
          </button>
        </div>
      ) : activeDrawer === 'qa' ? (
        <div
          className="glass-panel"
          style={{
            display: 'flex',
            flexDirection: 'column',
            maxHeight: '62vh',
            boxShadow: 'var(--shadow-lg)',
            borderColor: 'var(--border-strong)',
            overflow: 'hidden',
          }}
        >
          <DevQaChecklist mode="compact" onClose={() => setActiveDrawer('none')} />
        </div>
      ) : (
        <div
          className="glass-panel"
          style={{
            display: 'flex',
            flexDirection: 'column',
            maxHeight: '52vh',
            boxShadow: 'var(--shadow-lg)',
            borderColor: 'var(--border-strong)',
            overflow: 'hidden',
          }}
        >
          {/* Toolbar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '6px',
              padding: '0.5rem 0.75rem',
              borderBottom: '1px solid var(--border-subtle)',
              backgroundColor: 'var(--bg-surface)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Terminal size={15} color="var(--accent-primary)" />
              <strong style={{ fontSize: '0.82rem' }}>Dev Console Feed</strong>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                ({filteredLogs.length}/{logs.length})
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
              {(['ALL', 'WARN', 'ERROR'] as LevelFilter[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={`btn ${levelFilter === lvl ? 'btn-primary' : 'btn-ghost'}`}
                  style={{ padding: '2px 7px', fontSize: '0.72rem' }}
                  onClick={() => setLevelFilter(lvl)}
                >
                  {lvl === 'ALL' ? 'All' : lvl === 'WARN' ? `Warn+ (${warnCount + errorCount})` : `Err (${errorCount})`}
                </button>
              ))}

              <input
                type="text"
                className="input"
                placeholder="Filter logs..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ width: '125px', padding: '2px 7px', fontSize: '0.74rem' }}
              />

              <button
                type="button"
                className="btn btn-primary"
                style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                onClick={() => handleCopySession(filteredLogs)}
                title="Copy visible session report to clipboard"
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                <span>{copied ? 'Copied' : 'Copy Session'}</span>
              </button>

              <button
                type="button"
                className="btn btn-secondary btn-icon"
                style={{ padding: '4px' }}
                onClick={handleDownloadLog}
                title="Download .log.md report"
                aria-label="Download session log"
              >
                <Download size={13} />
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-icon"
                style={{ padding: '4px' }}
                onClick={() => clearDevLogs()}
                title="Clear captured log buffer"
                aria-label="Clear captured logs"
              >
                <Trash2 size={13} />
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-icon"
                style={{ padding: '4px' }}
                onClick={() => setActiveDrawer('none')}
                title="Collapse log drawer"
                aria-label="Collapse log drawer"
              >
                <ChevronDown size={14} />
              </button>
            </div>
          </div>

          {/* Feed Body */}
          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '0.5rem 0.75rem',
              backgroundColor: 'rgba(10, 14, 20, 0.92)',
              fontFamily: 'var(--font-mono)',
              fontSize: '0.73rem',
              lineHeight: 1.45,
              display: 'flex',
              flexDirection: 'column',
              gap: '3px',
            }}
          >
            {filteredLogs.length === 0 ? (
              <div style={{ color: 'var(--text-muted)', padding: '1rem 0', textAlign: 'center' }}>
                No matching console entries captured yet.
              </div>
            ) : (
              filteredLogs.map((entry) => {
                const palette = LEVEL_COLORS[entry.level];
                const d = new Date(entry.timestamp);
                const timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(
                  d.getMinutes()
                ).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
                return (
                  <div
                    key={entry.id}
                    style={{
                      display: 'flex',
                      gap: '6px',
                      alignItems: 'flex-start',
                      wordBreak: 'break-word',
                    }}
                  >
                    <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>{timeStr}</span>
                    <span
                      style={{
                        color: palette.text,
                        backgroundColor: palette.bg,
                        padding: '0 5px',
                        borderRadius: '3px',
                        fontSize: '0.67rem',
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                    >
                      {entry.level}
                    </span>
                    {entry.repeatCount > 1 && (
                      <span
                        style={{
                          color: '#cbd5e1',
                          backgroundColor: 'rgba(148, 163, 184, 0.22)',
                          padding: '0 5px',
                          borderRadius: '999px',
                          fontSize: '0.65rem',
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        x{entry.repeatCount}
                      </span>
                    )}
                    <span style={{ color: entry.level === 'ERROR' ? '#fecaca' : '#e2e8f0' }}>
                      {entry.message}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </aside>
  );
};
