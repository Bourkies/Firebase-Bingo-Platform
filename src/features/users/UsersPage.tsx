import React, { useEffect, useMemo, useState } from 'react';
import {
  UserCog,
  UserPlus,
  Search,
  ShieldAlert,
  Lock,
  Unlock,
  ArrowUpDown,
  Save,
} from 'lucide-react';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useUIStore } from '../../stores/uiStore';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import { extractEventIdentityConfig } from '../../domain/roster';
import {
  isValidDiscordSnowflake,
  resolveEventDisplayNameWithSource,
  type EventMember,
  type EventRole,
  type UserProfile,
} from '../../types/user';
import {
  subscribeUsers,
  subscribeEventMembers,
  preRegisterAndAssignMember,
  updateEventMemberRole,
  updateEventMemberIdentity,
  assignUserToTeam,
} from '../../services/firestore/roster';

type SortCol = 'displayName' | 'status' | 'discord' | 'team' | 'role';

interface DiscordIdentityDisplay {
  guildNick: string | null;
  globalDisplay: string | null;
  username: string | null;
  primaryName: string | null;
  showHandle: string | null;
  isGuildNick: boolean;
}

function getDiscordIdentityDisplay(
  user: UserProfile,
  eventGuildId?: string | null
): DiscordIdentityDisplay {
  const clean = (val?: string | null): string | null => {
    if (typeof val !== 'string') return null;
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  const guildId = clean(eventGuildId);
  const guildNick = guildId ? clean(user.discordGuildProfiles?.[guildId]?.nickname) : null;
  const globalDisplay = clean(user.discordDisplayName);
  const username = clean(user.discordUsername) || clean(user.username);
  const primaryName = guildNick || globalDisplay || username || null;
  const showHandle =
    username && username.toLowerCase() !== (primaryName ?? '').toLowerCase()
      ? username
      : null;

  return {
    guildNick,
    globalDisplay,
    username,
    primaryName,
    showHandle,
    isGuildNick: Boolean(guildNick),
  };
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export const UsersPage: React.FC = () => {
  const { eventId, config } = useEventStore();
  const { teams } = useTeamStore();
  const addToast = useUIStore((s) => s.addToast);
  const policy = useEventAccessPolicy();

  const hasAccess = policy.usersHub.canAccess;
  const isArchived = policy.isArchived;
  const isOffline = policy.isOffline;
  const identityConfig = useMemo(() => extractEventIdentityConfig(config), [config]);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [members, setMembers] = useState<EventMember[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [teamFilter, setTeamFilter] = useState('all');
  const [sortCol, setSortCol] = useState<SortCol>('displayName');
  const [sortDir, setSortDir] = useState<'ascending' | 'descending'>('ascending');

  // Pre-registration form
  const [preDiscordId, setPreDiscordId] = useState('');
  const [preAdminName, setPreAdminName] = useState('');
  const [preForceAdminName, setPreForceAdminName] = useState(false);
  const [preRole, setPreRole] = useState<EventRole>('player');
  const [preTeamId, setPreTeamId] = useState<string>('');
  const [preCaptain, setPreCaptain] = useState(false);
  const [isPreRegistering, setIsPreRegistering] = useState(false);

  // Per-event Admin Name Inline Edit State
  const [adminNameDrafts, setAdminNameDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!hasAccess) return;
    const unsubUsers = subscribeUsers((list) => setUsers(list));
    const unsubMembers = subscribeEventMembers(eventId, (list) => setMembers(list));
    return () => {
      unsubUsers();
      unsubMembers();
    };
  }, [hasAccess, eventId]);

  const memberByUid = useMemo(() => {
    const map: Record<string, EventMember> = {};
    members.forEach((m) => {
      map[m.uid] = m;
    });
    return map;
  }, [members]);

  const rows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = users.filter((u) => {
      const m = memberByUid[u.uid];
      if (teamFilter === 'unassigned' && m?.teamId) return false;
      if (teamFilter !== 'all' && teamFilter !== 'unassigned' && m?.teamId !== teamFilter) {
        return false;
      }
      if (q) {
        const discordInfo = getDiscordIdentityDisplay(u, config.discordGuildId);
        const hay = `${m?.displayName || u.displayName} ${u.discordId} ${m?.adminName || ''} ${discordInfo.guildNick || ''} ${discordInfo.globalDisplay || ''} ${discordInfo.username || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const factor = sortDir === 'ascending' ? 1 : -1;
    return filtered.sort((a, b) => {
      const ma = memberByUid[a.uid];
      const mb = memberByUid[b.uid];
      let va = ma?.displayName || a.displayName;
      let vb = mb?.displayName || b.displayName;
      if (sortCol === 'discord') {
        va = getDiscordIdentityDisplay(a, config.discordGuildId).primaryName || a.discordId;
        vb = getDiscordIdentityDisplay(b, config.discordGuildId).primaryName || b.discordId;
      } else if (sortCol === 'team') {
        va = ma?.teamId ? teams[ma.teamId]?.name || ma.teamId : 'Unassigned';
        vb = mb?.teamId ? teams[mb.teamId]?.name || mb.teamId : 'Unassigned';
      } else if (sortCol === 'role') {
        va = ma?.role || 'player';
        vb = mb?.role || 'player';
      } else if (sortCol === 'status') {
        va = a.isLegacyAccount ? 'legacy' : a.hasLoggedIn ? 'linked' : 'prejoin';
        vb = b.isLegacyAccount ? 'legacy' : b.hasLoggedIn ? 'linked' : 'prejoin';
      }
      return factor * collator.compare(va, vb);
    });
  }, [users, memberByUid, teamFilter, searchTerm, sortCol, sortDir, teams, config.discordGuildId]);

  if (!hasAccess) {
    return (
      <div style={{ padding: '3rem 1.5rem', maxWidth: '800px', margin: '0 auto', textAlign: 'center' }}>
        <div className="card">
          <ShieldAlert size={48} color="var(--danger)" style={{ marginBottom: '1rem' }} />
          <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Event Admin Access Required</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Only Event Admins assigned to this event can access Users &amp; Roles management.
          </p>
        </div>
      </div>
    );
  }

  const handleSort = (col: SortCol) => {
    if (sortCol === col) setSortDir((d) => (d === 'ascending' ? 'descending' : 'ascending'));
    else {
      setSortCol(col);
      setSortDir('ascending');
    }
  };

  const handlePreRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policy.usersHub.canPreRegister) return;
    const cleanId = preDiscordId.trim();
    if (!isValidDiscordSnowflake(cleanId)) {
      addToast({
        type: 'error',
        title: 'Invalid Discord ID',
        message: 'Discord snowflake must be 17–20 digits.',
      });
      return;
    }

    setIsPreRegistering(true);
    try {
      const createdUser = await preRegisterAndAssignMember({
        eventId,
        discordId: cleanId,
        adminName: preAdminName.trim() || null,
        forceAdminName: preForceAdminName,
        role: preRole,
        teamId: preTeamId || null,
        isCaptain: Boolean(preTeamId && preCaptain),
        eventConfig: identityConfig,
      });

      setPreDiscordId('');
      setPreAdminName('');
      setPreForceAdminName(false);
      setPreCaptain(false);
      addToast({
        type: 'success',
        title: 'User Pre-Registered',
        message: `${preAdminName.trim() || createdUser.displayName} (${cleanId}) ready for event.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Pre-Registration Failed',
        message: err instanceof Error ? err.message : 'Could not register user.',
      });
    } finally {
      setIsPreRegistering(false);
    }
  };

  const handleSaveAdminName = async (u: UserProfile, m?: EventMember) => {
    if (!policy.usersHub.canEditMemberAdminName(u)) return;
    const draft = (adminNameDrafts[u.uid] ?? m?.adminName ?? '').trim() || null;
    try {
      if (!m) {
        await preRegisterAndAssignMember({
          eventId,
          discordId: u.discordId,
          adminName: draft,
          forceAdminName: false,
          role: 'player',
          teamId: null,
          isCaptain: false,
          eventConfig: identityConfig,
        });
      } else {
        await updateEventMemberIdentity({
          eventId,
          uid: u.uid,
          adminName: draft,
          eventConfig: identityConfig,
        });
      }
      addToast({
        type: 'success',
        title: 'Admin Name Saved',
        message: draft
          ? `Set event Admin Name for ${u.discordId} to "${draft}".`
          : `Cleared event Admin Name for ${u.discordId}.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Error',
        message: err instanceof Error ? err.message : 'Unable to save Admin Name.',
      });
    }
  };

  const handleToggleForceAdminName = async (u: UserProfile, m?: EventMember) => {
    if (!policy.usersHub.canEditMemberAdminName(u)) return;
    const nextForce = !Boolean(m?.forceAdminName);
    const currentAdminName = (adminNameDrafts[u.uid] ?? m?.adminName ?? '').trim() || null;
    if (nextForce && !currentAdminName) {
      addToast({
        type: 'warning',
        title: 'Admin Name Required',
        message: 'Enter an Admin Name before forcing it.',
      });
      return;
    }
    try {
      if (!m) {
        await preRegisterAndAssignMember({
          eventId,
          discordId: u.discordId,
          adminName: currentAdminName,
          forceAdminName: nextForce,
          role: 'player',
          teamId: null,
          isCaptain: false,
          eventConfig: identityConfig,
        });
      } else {
        await updateEventMemberIdentity({
          eventId,
          uid: u.uid,
          adminName: currentAdminName,
          forceAdminName: nextForce,
          eventConfig: identityConfig,
        });
      }
      addToast({
        type: 'info',
        title: nextForce ? 'Admin Name Forced' : 'Admin Name Unforced',
        message: nextForce
          ? `Event will always display "${currentAdminName}" for this player.`
          : 'Event now follows the global Display Name Priority setting.',
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Error',
        message: err instanceof Error ? err.message : 'Unable to update Force Admin Name.',
      });
    }
  };

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1450px', margin: '0 auto', width: '100%' }}>
      {/* Header */}
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.25rem' }}>
          <UserCog size={24} color="var(--accent-primary)" />
          <h1 style={{ fontSize: '1.45rem', margin: 0 }}>Users, Discord IDs &amp; Event Roles</h1>
          {isArchived && <span className="badge badge-locked">Event Archived</span>}
          {isOffline && <span className="badge badge-needs-action">Offline (Read-Only)</span>}
        </div>
        <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.88rem' }}>
          Pre-register Discord members before first login, set per-event Admin Names &amp; Force Overrides, and assign roles, teams, and captains.
          Current event priority:{' '}
          <strong>
            {config.displayNamePreference === 'admin' ? 'Admin Name first' : 'Discord Name first'}
          </strong>
          {config.discordGuildId ? ` (Guild ${config.discordGuildId})` : ' (Global Discord profile)'}.
        </p>
      </div>

      {/* Pre-Register Discord User Card */}
      {policy.usersHub.canPreRegister && (
        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <h2 style={{ fontSize: '1.1rem', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <UserPlus size={18} color="var(--accent-primary)" />
            <span>Pre-Register User by Discord Snowflake</span>
          </h2>
          <form
            onSubmit={handlePreRegister}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: '0.75rem',
              alignItems: 'end',
            }}
          >
            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Discord User ID (17–20 digits)
              </label>
              <input
                type="text"
                className="input"
                placeholder="e.g. 214567890123456789"
                value={preDiscordId}
                onChange={(e) => setPreDiscordId(e.target.value)}
                required
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Admin Name (Optional)
              </label>
              <input
                type="text"
                className="input"
                placeholder="Pre-join / roster name"
                value={preAdminName}
                onChange={(e) => setPreAdminName(e.target.value)}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Event Role
              </label>
              <select
                className="input"
                value={preRole}
                onChange={(e) => setPreRole(e.target.value as EventRole)}
              >
                <option value="player">Player</option>
                <option value="event_mod">Event Mod</option>
                <option value="event_admin">Event Admin</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Assign Team
              </label>
              <select
                className="input"
                value={preTeamId}
                onChange={(e) => setPreTeamId(e.target.value)}
              >
                <option value="">Unassigned</option>
                {Object.values(teams).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', paddingBottom: '4px' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}>
                <input
                  type="checkbox"
                  checked={preCaptain}
                  disabled={!preTeamId}
                  onChange={(e) => setPreCaptain(e.target.checked)}
                />
                <span>Team Captain</span>
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem' }}>
                <input
                  type="checkbox"
                  checked={preForceAdminName}
                  onChange={(e) => setPreForceAdminName(e.target.checked)}
                />
                <span>Force Admin Name</span>
              </label>
            </div>

            <button type="submit" className="btn btn-primary" disabled={isPreRegistering}>
              <UserPlus size={15} />
              <span>{isPreRegistering ? 'Adding...' : 'Pre-Register User'}</span>
            </button>
          </form>
        </div>
      )}

      {/* Search & Filters */}
      <div className="card" style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
        <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '340px' }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            type="search"
            className="input"
            style={{ paddingLeft: '32px' }}
            placeholder="Search name, Discord, or ID..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <select
          className="input"
          style={{ width: 'auto', minWidth: '180px' }}
          value={teamFilter}
          onChange={(e) => setTeamFilter(e.target.value)}
        >
          <option value="all">All Teams</option>
          <option value="unassigned">Unassigned</option>
          {Object.values(teams).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      {/* Users Table */}
      <div className="card">
        <div className="table-scroll-region" role="region" aria-labelledby="users-table-caption" tabIndex={0}>
          <table className="sortable-table">
            <caption id="users-table-caption" className="sr-only-live">
              Registered and pre-registered platform users
            </caption>
            <thead>
              <tr>
                <th scope="col" aria-sort={sortCol === 'displayName' ? sortDir : undefined}>
                  <button type="button" onClick={() => handleSort('displayName')}>
                    <span>Effective Name</span>
                    <ArrowUpDown size={13} aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" aria-sort={sortCol === 'status' ? sortDir : undefined}>
                  <button type="button" onClick={() => handleSort('status')}>
                    <span>Account Status</span>
                    <ArrowUpDown size={13} aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" aria-sort={sortCol === 'discord' ? sortDir : undefined}>
                  <button type="button" onClick={() => handleSort('discord')}>
                    <span>Discord</span>
                    <ArrowUpDown size={13} aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" aria-sort={sortCol === 'role' ? sortDir : undefined}>
                  <button type="button" onClick={() => handleSort('role')}>
                    <span>Event Role</span>
                    <ArrowUpDown size={13} aria-hidden="true" />
                  </button>
                </th>
                <th scope="col" aria-sort={sortCol === 'team' ? sortDir : undefined}>
                  <button type="button" onClick={() => handleSort('team')}>
                    <span>Event Team</span>
                    <ArrowUpDown size={13} aria-hidden="true" />
                  </button>
                </th>
                <th scope="col">Captain</th>
                <th scope="col">Event Admin Name &amp; Force</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                    No users match your filters.
                  </td>
                </tr>
              ) : (
                rows.map((u) => {
                  const m = memberByUid[u.uid];
                  const nameMeta = u.isLegacyAccount
                    ? { name: m?.displayName || u.displayName, source: 'admin_name' as const }
                    : resolveEventDisplayNameWithSource({
                        discordId: u.discordId,
                        discordDisplayName: u.discordDisplayName,
                        discordUsername: u.discordUsername,
                        username: u.username,
                        avatarUrl: u.avatarUrl,
                        discordGuildProfiles: u.discordGuildProfiles,
                        eventGuildId: config.discordGuildId,
                        adminName: m?.adminName ?? null,
                        forceAdminName: Boolean(m?.forceAdminName),
                        preference: config.displayNamePreference ?? 'discord',
                      });

                  const discordInfo = getDiscordIdentityDisplay(u, config.discordGuildId);
                  const canEditName = policy.usersHub.canEditMemberAdminName(u);
                  const displayAvatar = m?.avatarUrl || u.avatarUrl;

                  return (
                    <tr key={u.uid}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {displayAvatar ? (
                            <img
                              src={displayAvatar}
                              alt=""
                              style={{ width: '28px', height: '28px', borderRadius: '50%' }}
                            />
                          ) : null}
                          <div>
                            <div style={{ fontWeight: 600 }}>{m?.displayName || nameMeta.name}</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                              Source: {nameMeta.source.replace(/_/g, ' ')}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>
                        {u.isLegacyAccount ? (
                          <span className="badge badge-locked">Legacy</span>
                        ) : u.hasLoggedIn ? (
                          <span className="badge badge-verified">Discord Linked</span>
                        ) : (
                          <span className="badge badge-partially-complete">Pre-Join</span>
                        )}
                      </td>
                      <td>
                        {u.isLegacyAccount ? (
                          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                            Legacy account
                          </div>
                        ) : !u.hasLoggedIn && !discordInfo.primaryName ? (
                          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                            Not linked yet
                          </div>
                        ) : (
                          <div
                            style={{
                              fontSize: '0.84rem',
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'baseline',
                              gap: '4px',
                            }}
                          >
                            <span
                              style={{ fontWeight: 500 }}
                              title={discordInfo.isGuildNick ? 'Server nickname' : undefined}
                            >
                              {discordInfo.primaryName || '—'}
                            </span>
                            {discordInfo.showHandle && (
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                                @{discordInfo.showHandle}
                              </span>
                            )}
                          </div>
                        )}
                        <div
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: '0.73rem',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {u.discordId}
                        </div>
                      </td>
                      <td>
                        <select
                          className="input"
                          style={{ width: 'auto', padding: '4px 8px', fontSize: '0.8rem' }}
                          disabled={!policy.usersHub.canEditEventRole(u)}
                          value={m?.role || 'player'}
                          onChange={async (e) => {
                            await updateEventMemberRole({
                              eventId,
                              user: u,
                              role: e.target.value as EventRole,
                              eventConfig: identityConfig,
                            });
                            addToast({
                              type: 'success',
                              title: 'Role Updated',
                              message: `${m?.displayName || u.displayName} → ${e.target.value}`,
                            });
                          }}
                        >
                          <option value="player">Player</option>
                          <option value="event_mod">Event Mod</option>
                          <option value="event_admin">Event Admin</option>
                        </select>
                      </td>
                      <td>
                        <select
                          className="input"
                          style={{ width: 'auto', padding: '4px 8px', fontSize: '0.8rem' }}
                          disabled={!policy.usersHub.canEditTeamAssignment(u)}
                          value={m?.teamId || ''}
                          onChange={async (e) => {
                            const targetTeam = e.target.value || null;
                            await assignUserToTeam({
                              eventId,
                              user: u,
                              teamId: targetTeam,
                              isCaptain: false,
                              eventConfig: identityConfig,
                            });
                            addToast({
                              type: 'success',
                              title: 'Team Updated',
                              message: targetTeam
                                ? `${m?.displayName || u.displayName} assigned to ${teams[targetTeam]?.name || targetTeam}.`
                                : `${m?.displayName || u.displayName} unassigned.`,
                            });
                          }}
                        >
                          <option value="">Unassigned</option>
                          {Object.values(teams).map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td>
                        <input
                          type="checkbox"
                          checked={Boolean(m?.isCaptain)}
                          disabled={!policy.usersHub.canToggleCaptain(u, m)}
                          onChange={async (e) => {
                            if (!m?.teamId) return;
                            await assignUserToTeam({
                              eventId,
                              user: u,
                              teamId: m.teamId,
                              isCaptain: e.target.checked,
                              eventConfig: identityConfig,
                            });
                          }}
                        />
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                          <input
                            type="text"
                            className="input"
                            disabled={!canEditName}
                            style={{ width: '140px', padding: '4px 8px', fontSize: '0.78rem' }}
                            placeholder="Event Admin Name"
                            value={adminNameDrafts[u.uid] ?? m?.adminName ?? ''}
                            onChange={(e) =>
                              setAdminNameDrafts((prev) => ({ ...prev, [u.uid]: e.target.value }))
                            }
                          />
                          <button
                            type="button"
                            className="btn btn-secondary btn-icon"
                            disabled={!canEditName}
                            style={{ padding: '4px' }}
                            title="Save Event Admin Name"
                            onClick={() => void handleSaveAdminName(u, m)}
                          >
                            <Save size={14} />
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-icon"
                            disabled={!canEditName}
                            style={{
                              padding: '4px',
                              color: m?.forceAdminName ? '#f59e0b' : 'var(--text-muted)',
                            }}
                            title={
                              m?.forceAdminName
                                ? 'Admin Name Forced (Click to unforce)'
                                : 'Force Admin Name over Discord'
                            }
                            onClick={() => void handleToggleForceAdminName(u, m)}
                          >
                            {m?.forceAdminName ? <Lock size={14} /> : <Unlock size={14} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
