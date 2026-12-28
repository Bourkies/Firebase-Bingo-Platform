import React, { useEffect, useMemo, useState } from 'react';
import { Check, Info, Link2, ShieldCheck } from 'lucide-react';
import { HelpTip } from '../../components/ui/HelpTip';
import type { BoardEditorCommand } from '../../domain/boardEditor';
import {
  cloneEvidenceLinkPolicy,
  describeEvidenceLinkPolicy,
  detectEvidencePolicyPreset,
  EVIDENCE_CLIP_HOSTS,
  EVIDENCE_IMAGE_HOSTS,
  EVIDENCE_POLICY_PRESET_ORDER,
  EVIDENCE_POLICY_PRESETS,
  getEffectiveAllowedDiscordGuildIds,
  parseCustomDomainList,
  parseDiscordGuildIdList,
  resolveEvidenceLinkPolicy,
} from '../../domain/evidenceLinks';
import type { EventConfig, EvidenceLinkPolicy } from '../../types';

interface SubmissionsTabProps {
  config: EventConfig;
  isReadOnly: boolean;
  onDispatch: (command: BoardEditorCommand) => void;
}

export const SubmissionsTab: React.FC<SubmissionsTabProps> = ({
  config,
  isReadOnly,
  onDispatch,
}) => {
  const isLegacyUnset = config.evidenceLinkPolicy == null;
  const policy = useMemo(
    () => resolveEvidenceLinkPolicy(config.evidenceLinkPolicy),
    [config.evidenceLinkPolicy]
  );
  const activePreset = useMemo(() => detectEvidencePolicyPreset(policy), [policy]);
  const summary = useMemo(
    () => describeEvidenceLinkPolicy(policy, config.discordGuildId),
    [policy, config.discordGuildId]
  );
  const effectiveGuildInfo = useMemo(
    () => getEffectiveAllowedDiscordGuildIds(policy, config.discordGuildId),
    [policy, config.discordGuildId]
  );

  // Local text drafts so users can type trailing commas / spaces cleanly while editing lists
  const [guildOverrideDraft, setGuildOverrideDraft] = useState<string>(() =>
    policy.discordGuildIds.join(', ')
  );
  const [customDomainsDraft, setCustomDomainsDraft] = useState<string>(() =>
    policy.customDomains.join(', ')
  );

  useEffect(() => {
    const parsed = parseDiscordGuildIdList(guildOverrideDraft);
    const same =
      parsed.length === policy.discordGuildIds.length &&
      parsed.every((id, i) => id === policy.discordGuildIds[i]);
    if (!same) {
      setGuildOverrideDraft(policy.discordGuildIds.join(', '));
    }
    // Sync only when external policy changes (e.g., preset click or remote load)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [policy.discordGuildIds.join(',')]);

  useEffect(() => {
    const parsed = parseCustomDomainList(customDomainsDraft);
    const same =
      parsed.length === policy.customDomains.length &&
      parsed.every((d, i) => d === policy.customDomains[i]);
    if (!same) {
      setCustomDomainsDraft(policy.customDomains.join(', '));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [policy.customDomains.join(',')]);

  const updatePolicy = (partial: Partial<EvidenceLinkPolicy>) => {
    const next: EvidenceLinkPolicy = cloneEvidenceLinkPolicy({
      ...policy,
      ...partial,
    });
    onDispatch({
      type: 'update_config',
      partial: { evidenceLinkPolicy: next },
    });
  };

  const toggleHost = (field: 'imageHosts' | 'clipHosts', hostId: string) => {
    const current = new Set(policy[field]);
    if (current.has(hostId)) {
      current.delete(hostId);
    } else {
      current.add(hostId);
    }
    updatePolicy({ [field]: Array.from(current) });
  };

  const granularDisabled = isReadOnly || policy.allowAny;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Card 1: Submission Options */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <ShieldCheck size={17} color="var(--accent-primary)" />
          <h2 style={{ fontSize: '1rem', margin: 0 }}>Submission Options</h2>
        </div>

        <div>
          <label
            htmlFor="submissions-evidence-label"
            style={{
              display: 'block',
              fontSize: '0.8rem',
              color: 'var(--text-secondary)',
              marginBottom: '4px',
            }}
          >
            Evidence Field Label
          </label>
          <input
            id="submissions-evidence-label"
            type="text"
            className="input"
            disabled={isReadOnly}
            value={config.evidenceFieldLabel || 'Evidence links:'}
            placeholder="Evidence links:"
            onChange={(e) =>
              onDispatch({
                type: 'update_config',
                partial: { evidenceFieldLabel: e.target.value },
              })
            }
          />
          <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Shown above the URL inputs inside the player submission modal.
          </div>
        </div>

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            padding: '10px 12px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
            cursor: isReadOnly ? 'not-allowed' : 'pointer',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.84rem', fontWeight: 600 }}>
            <span>Captain-Only Submissions</span>
            <HelpTip
              label="About Captain-Only Submissions"
              text="Only designated team captains can submit or edit evidence (enforced in security rules)."
            />
          </div>
          <input
            type="checkbox"
            disabled={isReadOnly}
            style={{ accentColor: 'var(--accent-primary)' }}
            checked={Boolean(config.captainOnlySubmissions)}
            onChange={(e) =>
              onDispatch({
                type: 'update_config',
                partial: { captainOnlySubmissions: e.target.checked },
              })
            }
          />
        </label>
      </div>

      {/* Card 2: Evidence Link Validation */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Link2 size={17} color="var(--accent-primary)" />
            <h2 style={{ fontSize: '1rem', margin: 0 }}>Evidence Link Validation</h2>
          </div>
          {activePreset === 'custom' && (
            <span className="badge badge-unlocked">Custom</span>
          )}
        </div>

        {isLegacyUnset && (
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              padding: '8px 10px',
              borderRadius: '8px',
              backgroundColor: 'var(--status-submitted-bg)',
              border: '1px solid color-mix(in oklab, var(--status-submitted-border) 35%, var(--border-subtle))',
              fontSize: '0.76rem',
              color: 'var(--text-primary)',
            }}
          >
            <Info size={14} style={{ flexShrink: 0, marginTop: '2px', color: 'var(--status-submitted-text)' }} />
            <span>
              No link policy is saved on this event yet, so it defaults to{' '}
              <strong>Any Valid Link</strong> (still rejects malformed URLs like{' '}
              <code>https://sgfsdg</code>). Pick a preset or toggle rules below to restrict links.
            </span>
          </div>
        )}

        {/* Quick Presets */}
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend
            style={{
              fontSize: '0.74rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: 'var(--text-muted)',
              marginBottom: '6px',
            }}
          >
            Quick Presets
          </legend>
          <div className="ev-preset-row">
            {EVIDENCE_POLICY_PRESET_ORDER.map((presetKey) => {
              const preset = EVIDENCE_POLICY_PRESETS[presetKey];
              const isSelected = activePreset === presetKey;
              return (
                <button
                  key={presetKey}
                  type="button"
                  disabled={isReadOnly}
                  className={`ev-chip${isSelected ? ' is-selected' : ''}`}
                  aria-pressed={isSelected}
                  title={preset.description}
                  onClick={() =>
                    onDispatch({
                      type: 'update_config',
                      partial: {
                        evidenceLinkPolicy: cloneEvidenceLinkPolicy(preset.policy),
                      },
                    })
                  }
                >
                  {isSelected && <Check size={12} aria-hidden="true" />}
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {/* Master Toggle */}
        <label
          className="ev-policy-section"
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: '10px',
            cursor: isReadOnly ? 'not-allowed' : 'pointer',
          }}
        >
          <input
            type="checkbox"
            disabled={isReadOnly}
            checked={policy.allowAny}
            style={{ marginTop: '3px', accentColor: 'var(--accent-primary)' }}
            onChange={(e) => updatePolicy({ allowAny: e.target.checked })}
          />
          <div>
            <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>
              Allow Any Valid http(s):// Link
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Skips domain allowlists while still requiring a real domain (rejects broken URLs like{' '}
              <code>https://sgfsdg</code>).
            </div>
          </div>
        </label>

        {/* Granular Category Controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {/* 1. Discord Message Links */}
          <div className={`ev-policy-section${granularDisabled ? ' is-disabled' : ''}`}>
            <label className="ev-policy-check">
              <input
                type="checkbox"
                disabled={granularDisabled}
                checked={policy.allowDiscord}
                onChange={(e) => updatePolicy({ allowDiscord: e.target.checked })}
              />
              <div>
                <strong>Discord Message Links</strong>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                  Requires a message jump link (<code>/channels/server/channel/message</code>).
                  Channel-only links are rejected.
                </div>
              </div>
            </label>

            {policy.allowDiscord && (
              <div className="ev-policy-nest">
                <label className="ev-policy-check">
                  <input
                    type="checkbox"
                    disabled={granularDisabled}
                    checked={policy.discordRestrictGuilds}
                    onChange={(e) => updatePolicy({ discordRestrictGuilds: e.target.checked })}
                  />
                  <span>Restrict to allowed Discord server(s)</span>
                </label>

                {policy.discordRestrictGuilds && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                      Event Rules main Discord Server ID:{' '}
                      {config.discordGuildId?.trim() ? (
                        <code>{config.discordGuildId.trim()}</code>
                      ) : (
                        <span style={{ color: 'var(--status-partially-complete-text)' }}>
                          Not set in Event Rules
                        </span>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="ev-discord-override-guilds"
                        style={{
                          display: 'block',
                          fontSize: '0.76rem',
                          fontWeight: 600,
                          color: 'var(--text-secondary)',
                          marginBottom: '4px',
                        }}
                      >
                        Override Allowed Server ID(s) (Optional, comma-separated)
                      </label>
                      <input
                        id="ev-discord-override-guilds"
                        type="text"
                        className="input"
                        disabled={granularDisabled}
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        placeholder="e.g. 1292097775319908364, 987654321098765432"
                        value={guildOverrideDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setGuildOverrideDraft(raw);
                          updatePolicy({ discordGuildIds: parseDiscordGuildIdList(raw) });
                        }}
                        onBlur={() => {
                          setGuildOverrideDraft(policy.discordGuildIds.join(', '));
                        }}
                      />
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                        Leave blank to use the main Discord Server ID from Event Rules. Enter one or
                        more comma-separated Server IDs here to override allowed submission servers
                        without changing your event&apos;s main Discord server.
                      </div>
                    </div>

                    {effectiveGuildInfo.source === 'none' && (
                      <div
                        style={{
                          fontSize: '0.72rem',
                          color: 'var(--status-partially-complete-text)',
                        }}
                      >
                        No Server ID is configured yet — all valid Discord message links will pass
                        until you add one here or in Event Rules.
                      </div>
                    )}
                    {effectiveGuildInfo.source === 'override' && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--status-verified-text)' }}>
                        Override active: accepting {effectiveGuildInfo.ids.length} server
                        {effectiveGuildInfo.ids.length > 1 ? 's' : ''} ({effectiveGuildInfo.ids.join(', ')}).
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 2. Image Links */}
          <div className={`ev-policy-section${granularDisabled ? ' is-disabled' : ''}`}>
            <label className="ev-policy-check">
              <input
                type="checkbox"
                disabled={granularDisabled}
                checked={policy.allowImages}
                onChange={(e) => updatePolicy({ allowImages: e.target.checked })}
              />
              <div>
                <strong>Image Links</strong>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                  Screenshots from trusted image hosts or direct image files.
                </div>
              </div>
            </label>

            {policy.allowImages && (
              <div className="ev-policy-nest">
                <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <legend style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '2px' }}>
                    Allowed image domains
                  </legend>
                  <label className="ev-policy-check">
                    <input
                      type="radio"
                      name="ev-image-scope"
                      disabled={granularDisabled}
                      checked={policy.imageScope === 'trusted'}
                      onChange={() => updatePolicy({ imageScope: 'trusted' })}
                    />
                    <span>Trusted hosts only</span>
                  </label>
                  <label className="ev-policy-check">
                    <input
                      type="radio"
                      name="ev-image-scope"
                      disabled={granularDisabled}
                      checked={policy.imageScope === 'any'}
                      onChange={() => updatePolicy({ imageScope: 'any' })}
                    />
                    <span>
                      Any domain (direct <code>.png</code>, <code>.jpg</code>, <code>.webp</code>,{' '}
                      <code>.gif</code> files)
                    </span>
                  </label>
                </fieldset>

                {policy.imageScope === 'trusted' && (
                  <fieldset className="ev-chip-group">
                    <legend className="visually-hidden">Trusted image hosts</legend>
                    {EVIDENCE_IMAGE_HOSTS.map((host) => {
                      const active = policy.imageHosts.includes(host.id);
                      return (
                        <button
                          key={host.id}
                          type="button"
                          disabled={granularDisabled}
                          aria-pressed={active}
                          className={`ev-chip${active ? ' is-selected' : ''}`}
                          onClick={() => toggleHost('imageHosts', host.id)}
                        >
                          {active && <Check size={12} aria-hidden="true" />}
                          <span>{host.label}</span>
                        </button>
                      );
                    })}
                  </fieldset>
                )}

                <label className="ev-policy-check">
                  <input
                    type="checkbox"
                    disabled={granularDisabled}
                    checked={policy.allowGalleries}
                    onChange={(e) => updatePolicy({ allowGalleries: e.target.checked })}
                  />
                  <span>
                    Allow gallery / page links on trusted hosts (e.g.{' '}
                    <code>postimg.cc/...</code>, <code>imgur.com/a/...</code>,{' '}
                    <code>gyazo.com/...</code>)
                  </span>
                </label>
              </div>
            )}
          </div>

          {/* 3. Video & Clip Sites */}
          <div className={`ev-policy-section${granularDisabled ? ' is-disabled' : ''}`}>
            <label className="ev-policy-check">
              <input
                type="checkbox"
                disabled={granularDisabled}
                checked={policy.allowClips}
                onChange={(e) => updatePolicy({ allowClips: e.target.checked })}
              />
              <div>
                <strong>Video &amp; Clip Sites</strong>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                  Allow gameplay clips and video proof links.
                </div>
              </div>
            </label>

            {policy.allowClips && (
              <div className="ev-policy-nest">
                <fieldset className="ev-chip-group">
                  <legend className="visually-hidden">Allowed video and clip sites</legend>
                  {EVIDENCE_CLIP_HOSTS.map((host) => {
                    const active = policy.clipHosts.includes(host.id);
                    return (
                      <button
                        key={host.id}
                        type="button"
                        disabled={granularDisabled}
                        aria-pressed={active}
                        className={`ev-chip${active ? ' is-selected' : ''}`}
                        onClick={() => toggleHost('clipHosts', host.id)}
                      >
                        {active && <Check size={12} aria-hidden="true" />}
                        <span>{host.label}</span>
                      </button>
                    );
                  })}
                </fieldset>
              </div>
            )}
          </div>

          {/* 4. Custom Allowed Domains */}
          <div className={`ev-policy-section${granularDisabled ? ' is-disabled' : ''}`}>
            <label className="ev-policy-check">
              <input
                type="checkbox"
                disabled={granularDisabled}
                checked={policy.allowCustomDomains}
                onChange={(e) => updatePolicy({ allowCustomDomains: e.target.checked })}
              />
              <div>
                <strong>Custom Allowed Domains</strong>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary)' }}>
                  Allow additional sites (e.g. Wise Old Man, TempleOSRS, clan tracker).
                </div>
              </div>
            </label>

            {policy.allowCustomDomains && (
              <div className="ev-policy-nest">
                <label
                  htmlFor="ev-custom-domains"
                  style={{ fontSize: '0.76rem', fontWeight: 600, color: 'var(--text-secondary)' }}
                >
                  Domains (comma-separated)
                </label>
                <input
                  id="ev-custom-domains"
                  type="text"
                  className="input"
                  disabled={granularDisabled}
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="wiseoldman.net, templeosrs.com"
                  value={customDomainsDraft}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setCustomDomainsDraft(raw);
                    updatePolicy({ customDomains: parseCustomDomainList(raw) });
                  }}
                  onBlur={() => {
                    setCustomDomainsDraft(policy.customDomains.join(', '));
                  }}
                />
                {policy.customDomains.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                    {policy.customDomains.map((d) => (
                      <span key={d} className="sub-evidence-pill">
                        {d}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Active Rule Summary */}
        <div
          style={{
            padding: '10px 12px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-strong)',
            fontSize: '0.78rem',
            lineHeight: 1.45,
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: '4px', color: 'var(--text-primary)' }}>
            Active Rule:{' '}
            <span style={{ color: 'var(--accent-primary)', fontWeight: 600 }}>
              {summary.headline}
            </span>
          </div>
          <ul style={{ margin: '0 0 6px 0', paddingInlineStart: '1.1rem', color: 'var(--text-secondary)' }}>
            {summary.bullets.map((b, i) => (
              <li key={i}>{b}</li>
            ))}
          </ul>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            Drafts always save even if a link needs fixing. Submitting for verification enforces
            this policy.
          </div>
        </div>
      </div>
    </div>
  );
};
