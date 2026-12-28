import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Film,
  FlaskConical,
  Lock,
  MessageSquare,
  Monitor,
  Plus,
  Save,
  Send,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { HelpTip } from '../../components/ui/HelpTip';
import {
  describeEvidenceLinkPolicy,
  getEffectiveAllowedDiscordGuildIds,
  getEvidenceUrlPlaceholder,
  resolveEvidenceLinkPolicy,
  validateSingleEvidenceUrl,
} from '../../domain/evidenceLinks';
import { validateSubmissionEvidence } from '../../domain/submission';
import type { EventConfig, EvidenceItem } from '../../types';

interface SubmissionsPreviewPaneProps {
  config: EventConfig;
}

interface SampleLinkItem {
  id: string;
  label: string;
  buildUrl: (eventGuildId: string) => string;
}

const SAMPLE_LINKS: readonly SampleLinkItem[] = [
  {
    id: 'discord_event',
    label: 'Discord (event server)',
    buildUrl: (gid) => `https://discord.com/channels/${gid}/1292097775781285903/1587069457761701991`,
  },
  {
    id: 'discord_other',
    label: 'Discord (other server)',
    buildUrl: () => 'https://discord.com/channels/999999999999999999/123456789012345678/1587069457761701991',
  },
  {
    id: 'discord_channel',
    label: 'Discord (channel only)',
    buildUrl: (gid) => `https://discord.com/channels/${gid}/1292097775781285903`,
  },
  {
    id: 'postimg_direct',
    label: 'Postimg direct',
    buildUrl: () => 'https://i.postimg.cc/vg5LktNp/drop.png',
  },
  {
    id: 'postimg_gallery',
    label: 'Postimg gallery',
    buildUrl: () => 'https://postimg.cc/vg5LktNp',
  },
  {
    id: 'kick',
    label: 'Kick clip',
    buildUrl: () => 'https://kick.com/streamer/clips/clip_01EXAMPLE',
  },
  {
    id: 'medal',
    label: 'Medal.tv clip',
    buildUrl: () => 'https://medal.tv/games/osrs/clips/abc123XYZ',
  },
  {
    id: 'custom_wom',
    label: 'wiseoldman.net',
    buildUrl: () => 'https://wiseoldman.net/players/zezima',
  },
  {
    id: 'broken',
    label: 'Broken (https://sgfsdg)',
    buildUrl: () => 'https://sgfsdg',
  },
];

export const SubmissionsPreviewPane: React.FC<SubmissionsPreviewPaneProps> = ({ config }) => {
  const [previewWidth, setPreviewWidth] = useState<'desktop' | 'mobile'>('desktop');
  const [rows, setRows] = useState<EvidenceItem[]>([
    {
      id: 'preview_1',
      label: 'Drop #1',
      url: 'https://discord.com/channels/1292097775319908364/1292097775781285903/1587069457761701991',
    },
  ]);
  const [actionResult, setActionResult] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const policy = useMemo(
    () => resolveEvidenceLinkPolicy(config.evidenceLinkPolicy),
    [config.evidenceLinkPolicy]
  );
  const policySummary = useMemo(
    () => describeEvidenceLinkPolicy(policy, config.discordGuildId),
    [policy, config.discordGuildId]
  );
  const placeholder = useMemo(() => getEvidenceUrlPlaceholder(policy), [policy]);

  const sampleEventGuildId = useMemo(() => {
    const info = getEffectiveAllowedDiscordGuildIds(policy, config.discordGuildId);
    return info.ids[0] ?? '1292097775319908364';
  }, [policy, config.discordGuildId]);

  const addRow = (label = '', url = '') => {
    setActionResult(null);
    setRows((prev) => [
      ...prev,
      { id: `preview_${Date.now().toString(36)}_${prev.length}`, label, url },
    ]);
  };

  const updateRow = (id: string, field: 'label' | 'url', value: string) => {
    setActionResult(null);
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, [field]: value } : r)));
  };

  const removeRow = (id: string) => {
    setActionResult(null);
    setRows((prev) => (prev.length <= 1 ? [{ id: 'preview_empty', label: '', url: '' }] : prev.filter((r) => r.id !== id)));
  };

  const applySample = (sample: SampleLinkItem) => {
    setActionResult(null);
    const url = sample.buildUrl(sampleEventGuildId);
    setRows((prev) => {
      if (prev.length === 1 && !prev[0].url.trim()) {
        return [{ ...prev[0], label: sample.label, url }];
      }
      return [
        ...prev,
        { id: `preview_${Date.now().toString(36)}_${prev.length}`, label: sample.label, url },
      ];
    });
  };

  const testAction = (targetStatus: 'partially_complete' | 'submitted') => {
    const res = validateSubmissionEvidence(rows, targetStatus, {
      policy: config.evidenceLinkPolicy,
      eventGuildId: config.discordGuildId,
    });
    if (!res.ok) {
      setActionResult({ tone: 'error', text: `Submit blocked: ${res.error}` });
      return;
    }
    if (targetStatus === 'partially_complete') {
      const invalidCount = res.evidence.filter(
        (item) =>
          item.url.trim().length > 0 &&
          !validateSingleEvidenceUrl(item.url, config.evidenceLinkPolicy, config.discordGuildId).ok
      ).length;
      if (invalidCount > 0) {
        setActionResult({
          tone: 'warning',
          text: `Draft saved! (${invalidCount} link${invalidCount > 1 ? 's' : ''} need${invalidCount === 1 ? 's' : ''} fixing before submitting.)`,
        });
      } else {
        setActionResult({ tone: 'success', text: 'Draft saved cleanly.' });
      }
      return;
    }
    setActionResult({
      tone: 'success',
      text: `Ready to submit (${res.evidence.filter((e) => e.url).length} valid link${res.evidence.filter((e) => e.url).length === 1 ? '' : 's'}).`,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Top Preview Toolbar */}
      <div
        className="card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          padding: '10px 14px',
        }}
      >
        <div>
          <div style={{ fontSize: '0.9rem', fontWeight: 700 }}>Live Submission Modal Preview</div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
            Synced live with your Submissions settings. Type or use the Quick Link Tester below.
          </div>
        </div>
        <div
          style={{
            display: 'inline-flex',
            gap: '4px',
            padding: '3px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <button
            type="button"
            className={`btn ${previewWidth === 'desktop' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ padding: '4px 10px', fontSize: '0.76rem' }}
            onClick={() => setPreviewWidth('desktop')}
          >
            <Monitor size={13} />
            <span>Desktop</span>
          </button>
          <button
            type="button"
            className={`btn ${previewWidth === 'mobile' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ padding: '4px 10px', fontSize: '0.76rem' }}
            onClick={() => setPreviewWidth('mobile')}
          >
            <Smartphone size={13} />
            <span>Mobile (375px)</span>
          </button>
        </div>
      </div>

      {/* Player Submission Modal Preview */}
      <div className={`ev-preview-frame${previewWidth === 'mobile' ? ' ev-preview-frame--mobile' : ''}`}>
        <div className="ev-preview-modal">
          <div className="ev-preview-modal-header">
            <div style={{ minWidth: 0 }}>
              <div style={{ fontFamily: 'var(--font-heading)', fontSize: '0.98rem', fontWeight: 700 }}>
                T12: Obtain a Dragon Warhammer
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                <span className="badge badge-unlocked">Unlocked</span>
                {config.captainOnlySubmissions && (
                  <span className="badge badge-submitted" style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <Lock size={10} aria-hidden="true" />
                    <span>CAPT-ONLY</span>
                  </span>
                )}
                <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                  Sample Team • 3 pts
                </span>
              </div>
            </div>
            <span aria-hidden="true" style={{ color: 'var(--text-muted)', padding: '4px' }}>
              <X size={16} />
            </span>
          </div>

          <div className="ev-preview-modal-body">
            {actionResult && (
              <div
                role="status"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  fontSize: '0.78rem',
                  backgroundColor:
                    actionResult.tone === 'success'
                      ? 'var(--status-verified-bg)'
                      : actionResult.tone === 'warning'
                        ? 'var(--status-partially-complete-bg)'
                        : 'var(--status-rejected-bg)',
                  color:
                    actionResult.tone === 'success'
                      ? 'var(--status-verified-text)'
                      : actionResult.tone === 'warning'
                        ? 'var(--status-partially-complete-text)'
                        : 'var(--status-rejected-text)',
                  border: `1px solid ${
                    actionResult.tone === 'success'
                      ? 'var(--status-verified-border)'
                      : actionResult.tone === 'warning'
                        ? 'var(--status-partially-complete-border)'
                        : 'var(--status-rejected-border)'
                  }`,
                }}
              >
                {actionResult.tone === 'success' && <CheckCircle2 size={14} style={{ flexShrink: 0 }} />}
                {actionResult.tone === 'warning' && <AlertTriangle size={14} style={{ flexShrink: 0 }} />}
                {actionResult.tone === 'error' && <AlertCircle size={14} style={{ flexShrink: 0 }} />}
                <span>{actionResult.text}</span>
              </div>
            )}

            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  marginBottom: '8px',
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                    {config.evidenceFieldLabel || 'Evidence links:'}
                  </span>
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
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '4px 10px', fontSize: '0.76rem' }}
                  onClick={() => addRow(`Drop #${rows.length + 1}`, '')}
                >
                  <Plus size={13} />
                  <span>Add Link</span>
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {rows.map((row, idx) => {
                  const trimmed = row.url.trim();
                  const rawValidation = trimmed
                    ? validateSingleEvidenceUrl(trimmed, config.evidenceLinkPolicy, config.discordGuildId)
                    : null;
                  const validation =
                    rawValidation && (!rawValidation.ok || !rawValidation.empty)
                      ? rawValidation
                      : null;
                  const stateClass = validation
                    ? validation.ok
                      ? ' is-valid'
                      : ' is-invalid'
                    : '';
                  return (
                    <div key={row.id} className={`sub-evidence-row${stateClass}`}>
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          className="input"
                          aria-label={`Preview evidence label ${idx + 1}`}
                          placeholder={`Label (e.g. Drop #${idx + 1})`}
                          value={row.label}
                          onChange={(e) => updateRow(row.id, 'label', e.target.value)}
                          style={{ flex: '1 1 130px' }}
                        />
                        <input
                          type="url"
                          className="input"
                          aria-label={`Preview evidence URL ${idx + 1}`}
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          placeholder={placeholder}
                          value={row.url}
                          onChange={(e) => updateRow(row.id, 'url', e.target.value)}
                          style={{ flex: '2 1 200px' }}
                        />
                        <button
                          type="button"
                          className="btn btn-secondary btn-icon"
                          title="Remove preview row"
                          aria-label={`Remove preview row ${idx + 1}`}
                          onClick={() => removeRow(row.id)}
                          style={{ color: 'var(--danger)' }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>

                      {validation && (
                        <div className={`sub-evidence-feedback${validation.ok ? ' is-valid' : ' is-invalid'}`}>
                          <span className="sub-evidence-feedback-text">
                            {validation.ok ? (
                              <>
                                <Check size={13} aria-hidden="true" />
                                <span>{validation.tag}</span>
                              </>
                            ) : (
                              <>
                                <AlertCircle size={13} aria-hidden="true" />
                                <span>{validation.reason} (Drafts still save.)</span>
                              </>
                            )}
                          </span>
                          {validation.ok && validation.previewKind === 'discord' && (
                            <span className="sub-evidence-pill sub-evidence-pill--discord">
                              <MessageSquare size={11} aria-hidden="true" />
                              <span>Discord jump link</span>
                            </span>
                          )}
                          {validation.ok && validation.previewKind === 'clip' && (
                            <span className="sub-evidence-pill sub-evidence-pill--clip">
                              <Film size={11} aria-hidden="true" />
                              <span>Video clip link</span>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="ev-preview-modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              style={{ fontSize: '0.8rem' }}
              onClick={() => testAction('partially_complete')}
            >
              <Save size={14} />
              <span>Save Draft</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ fontSize: '0.8rem' }}
              onClick={() => testAction('submitted')}
            >
              <Send size={14} />
              <span>Submit for Verification</span>
            </button>
          </div>
        </div>
      </div>

      {/* Clearly Separated Quick Link Tester (NOT part of the player modal) */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
            <FlaskConical size={15} color="var(--accent-primary)" />
            <span style={{ fontSize: '0.86rem', fontWeight: 700 }}>
              Quick Link Tester{' '}
              <span style={{ fontWeight: 500, color: 'var(--text-muted)', fontSize: '0.74rem' }}>
                (Designer Only — not shown to players)
              </span>
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '4px 9px', fontSize: '0.74rem' }}
            onClick={() => {
              setActionResult(null);
              setRows([{ id: 'preview_empty', label: '', url: '' }]);
            }}
          >
            Clear Rows
          </button>
        </div>

        <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)' }}>
          Click any sample URL to append it to the preview modal above and test your rules live:
        </div>

        <div className="ev-preset-row">
          {SAMPLE_LINKS.map((sample) => {
            const sampleUrl = sample.buildUrl(sampleEventGuildId);
            const result = validateSingleEvidenceUrl(
              sampleUrl,
              config.evidenceLinkPolicy,
              config.discordGuildId
            );
            return (
              <button
                key={sample.id}
                type="button"
                className="ev-chip"
                onClick={() => applySample(sample)}
                title={sampleUrl}
                style={{
                  borderColor: result.ok
                    ? 'color-mix(in oklab, var(--status-verified-border) 45%, var(--border-subtle))'
                    : 'color-mix(in oklab, var(--status-rejected-border) 45%, var(--border-subtle))',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    color: result.ok ? 'var(--status-verified-text)' : 'var(--status-rejected-text)',
                    fontWeight: 700,
                  }}
                >
                  {result.ok ? '✓' : '✕'}
                </span>
                <span>{sample.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
