import React, { useState } from 'react';
import { CalendarPlus, Archive, Plus, Image as ImageIcon } from 'lucide-react';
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
  eventId: string;
  defaultSiteEventId: string;
  eventMeta?: EventMeta;
  config: EventConfig;
  showMultiEventManager: boolean;
  canManageEvents: boolean;
  isReadOnly: boolean;
  imageDims: { width: number; height: number } | null;
  onDispatch: (command: BoardEditorCommand) => void;
  onCreateEvent: (id: string, title: string) => Promise<void>;
  onEventStatusChange: (status: EventStatus) => Promise<void>;
  onSetDefaultEvent: () => Promise<void>;
}

export const EventRulesTab: React.FC<EventRulesTabProps> = ({
  eventId,
  defaultSiteEventId,
  eventMeta,
  config,
  showMultiEventManager,
  canManageEvents,
  isReadOnly,
  imageDims,
  onDispatch,
  onCreateEvent,
  onEventStatusChange,
  onSetDefaultEvent,
}) => {
  const [newEventId, setNewEventId] = useState('');
  const [newEventTitle, setNewEventTitle] = useState('');
  const [isCreatingEvent, setIsCreatingEvent] = useState(false);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventId.trim()) return;
    setIsCreatingEvent(true);
    try {
      await onCreateEvent(newEventId, newEventTitle);
      setNewEventId('');
      setNewEventTitle('');
    } finally {
      setIsCreatingEvent(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {showMultiEventManager && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <h2 style={{ fontSize: '1.05rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <CalendarPlus size={16} color="var(--accent-primary)" />
            <span>Multi-Event Manager (Site Admin)</span>
          </h2>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              className="input"
              style={{ flex: 1, minWidth: '140px' }}
              disabled={!canManageEvents}
              value={eventMeta?.status || 'active'}
              onChange={(e) => void onEventStatusChange(e.target.value as EventStatus)}
            >
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              <option value="archived">Archived (Read-Only)</option>
            </select>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!canManageEvents || defaultSiteEventId === eventId}
              onClick={() => void onSetDefaultEvent()}
            >
              <Archive size={14} />
              <span>{defaultSiteEventId === eventId ? 'Default Event' : 'Set Site Default'}</span>
            </button>
          </div>
          <form onSubmit={(e) => void handleCreateSubmit(e)} style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="input"
              disabled={!canManageEvents}
              placeholder="New event ID (e.g. summer_2026)"
              value={newEventId}
              onChange={(e) => setNewEventId(e.target.value)}
              style={{ flex: '1 1 130px' }}
            />
            <input
              type="text"
              className="input"
              disabled={!canManageEvents}
              placeholder="Event Title"
              value={newEventTitle}
              onChange={(e) => setNewEventTitle(e.target.value)}
              style={{ flex: '1 1 150px' }}
            />
            <button type="submit" className="btn btn-primary" disabled={!canManageEvents || isCreatingEvent}>
              <Plus size={14} />
              <span>Create</span>
            </button>
          </form>
        </div>
      )}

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
            Board Background Image URL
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
