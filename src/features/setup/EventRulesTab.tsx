import React from 'react';
import { Archive, Image as ImageIcon, EyeOff } from 'lucide-react';
import type { BoardEditorCommand } from '../../domain/boardEditor';
import type {
  AdminPrivateViewPolicy,
  DisplayNamePreference,
  EventConfig,
  EventMeta,
  EventStatus,
} from '../../types';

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
  isReadOnly: boolean;
  imageDims: { width: number; height: number } | null;
  onDispatch: (command: BoardEditorCommand) => void;
  onLifecycleChange: (nextStatus: EventStatus, nextHidden?: boolean) => Promise<void>;
}

export const EventRulesTab: React.FC<EventRulesTabProps> = ({
  eventMeta,
  config,
  canManageLifecycle,
  isReadOnly,
  imageDims,
  onDispatch,
  onLifecycleChange,
}) => {
  const currentStatus: EventStatus = eventMeta?.status || 'active';
  const isHiddenFromHome = Boolean(eventMeta?.isHiddenFromHome);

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
                ? 'Archived events are read-only. You can still hide/unhide them or unarchive above.'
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

        <div>
          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
            Event Description (Optional — shown on Home Page cards)
          </label>
          <textarea
            className="input"
            rows={2}
            disabled={isReadOnly}
            placeholder="Brief description of the event format, prizes, or theme..."
            value={config.description || ''}
            onChange={(e) =>
              onDispatch({
                type: 'update_config',
                partial: { description: e.target.value || null },
              })
            }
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
            onChange={(e) =>
              onDispatch({
                type: 'update_config',
                partial: { coverImageUrl: e.target.value || null },
              })
            }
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
            onChange={(e) =>
              onDispatch({
                type: 'update_config',
                partial: { censoredBoardImageUrl: e.target.value || null },
              })
            }
          />
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Shown on the Board (and Home if no Cover Image is set) while Censor Tiles Before Event is enabled.
          </div>
        </div>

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
            onChange={(e) =>
              onDispatch({
                type: 'update_config',
                partial: { boardImageUrl: e.target.value || null },
              })
            }
          />
          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Stored in a staff-only private document while Draft, Setup Mode, or Censor Mode is enabled so the URL cannot leak.
          </div>
          {imageDims && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '6px', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
              <span>
                <ImageIcon size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                Image: {imageDims.width}×{imageDims.height}px
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ padding: '2px 8px', fontSize: '0.74rem' }}
                disabled={isReadOnly}
                onClick={() =>
                  onDispatch({
                    type: 'match_image_aspect',
                    imageWidth: imageDims.width,
                    imageHeight: imageDims.height,
                  })
                }
              >
                Match Canvas Aspect Ratio
              </button>
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
              Virtual Width (px)
            </label>
            <input
              type="number"
              className="input"
              disabled={isReadOnly}
              value={config.virtualWidth || 3000}
              onChange={(e) =>
                onDispatch({
                  type: 'update_config',
                  partial: { virtualWidth: Number(e.target.value) },
                })
              }
            />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
              Virtual Height (px)
            </label>
            <input
              type="number"
              className="input"
              disabled={isReadOnly}
              value={config.virtualHeight || 2000}
              onChange={(e) =>
                onDispatch({
                  type: 'update_config',
                  partial: { virtualHeight: Number(e.target.value) },
                })
              }
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
              Event Start Time
            </label>
            <input
              type="datetime-local"
              className="input"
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
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
              Event End Time
            </label>
            <input
              type="datetime-local"
              className="input"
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

        <div>
          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
            Board Visibility
          </label>
          <select
            className="input"
            disabled={isReadOnly}
            value={config.boardVisibility}
            onChange={(e) =>
              onDispatch({
                type: 'update_config',
                partial: { boardVisibility: e.target.value as 'public' | 'private' },
              })
            }
          >
            <option value="public">Public (All teams visible)</option>
            <option value="private">Private (Teams only see own progress)</option>
          </select>
        </div>

        {config.boardVisibility === 'private' && (
          <div>
            <label
              htmlFor="admin-private-view-policy"
              style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
            >
              Admin Private Board View Policy
            </label>
            <select
              id="admin-private-view-policy"
              className="input"
              disabled={isReadOnly}
              value={config.adminPrivateViewPolicy || 'allow_toggle'}
              onChange={(e) =>
                onDispatch({
                  type: 'update_config',
                  partial: {
                    adminPrivateViewPolicy: e.target.value as AdminPrivateViewPolicy,
                  },
                })
              }
            >
              <option value="allow_toggle">Allow Toggle (Fair Play ↔ God View)</option>
              <option value="force_own_team_if_player">Force Own Team If Admin Is Playing</option>
              <option value="all_teams">Always Show All Teams To Admins</option>
            </select>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              Applies to Event Admins &amp; Site Admins only. Event Mods always view only their own team on private boards.
            </div>
          </div>
        )}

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

        <div>
          <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
            Welcome Announcement
          </label>
          <textarea
            className="input"
            rows={2}
            disabled={isReadOnly}
            value={config.welcomeMessage || ''}
            onChange={(e) =>
              onDispatch({
                type: 'update_config',
                partial: { welcomeMessage: e.target.value || null },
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
                key: 'setupModeEnabled',
                label: 'Setup Mode Enabled',
                desc: 'Hides board and scoreboard from non-moderators',
              },
              {
                key: 'censorTilesBeforeEvent',
                label: 'Censor Tiles Before Event',
                desc: 'Shows board layout while masking tile names & criteria',
              },
              {
                key: 'scoreOnVerifiedOnly',
                label: 'Score On Verified Only',
                desc: 'Only count points after moderator verification',
              },
              {
                key: 'unlockOnVerifiedOnly',
                label: 'Unlock Prerequisites On Verified Only',
                desc: 'Require mod verification before unlocking downstream tiles',
              },
              {
                key: 'enableOverviewPage',
                label: 'Enable Scoreboard / Overview',
                desc: 'Allows public/team viewing of the Scoreboard page',
              },
              {
                key: 'showTileNames',
                label: 'Show Tile Names by Default',
                desc: 'Draws text labels on tiles',
              },
            ] as const
          ).map((item) => (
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
              <div>
                <div style={{ fontSize: '0.84rem', fontWeight: 600 }}>{item.label}</div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{item.desc}</div>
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
    </div>
  );
};
