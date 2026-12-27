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
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useUIStore } from '../../stores/uiStore';
import { useUsersStore } from '../../stores/usersStore';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import { ModalDialog } from '../../components/ui/ModalDialog';
import {
  buildFallbackUserForEventMember,
  classifyDiscordMemberAddInput,
  extractEventIdentityConfig,
  filterAddableDiscordUsers,
  getDiscordIdentityDisplay,
} from '../../domain/roster';
import {
  isValidDiscordSnowflake,
  resolveEventDisplayNameWithSource,
  type EventMember,
  type EventRole,
  type UserProfile,
} from '../../types/user';
import {
  subscribeEventMembers,
  preRegisterAndAssignMember,
  removeMemberFromEvent,
  updateEventMemberRole,
  updateEventMemberIdentity,
  assignUserToTeam,
} from '../../services/firestore/roster';

type SortCol = 'displayName' | 'status' | 'discord' | 'team' | 'role';

interface JoinedMemberRow {
  member: EventMember;
  user: UserProfile;
  cachedUser: UserProfile | null;
}

function formatEventRoleLabel(role: EventRole): string {
  if (role === 'event_admin') return 'Event Admin';
  if (role === 'event_mod') return 'Event Mod';
  return 'None';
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

  const users = useUsersStore((s) => s.users);
  const ensureUsersLoaded = useUsersStore((s) => s.ensureUsersLoaded);
  const upsertUser = useUsersStore((s) => s.upsertUser);
  const [members, setMembers] = useState<EventMember[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [teamFilter, setTeamFilter] = useState('all');
  const [sortCol, setSortCol] = useState<SortCol>('displayName');
  const [sortDir, setSortDir] = useState<'ascending' | 'descending'>('ascending');

  // Unified Add Member form (search Discord-linked users OR enter Discord ID)
  const [addInput, setAddInput] = useState('');
  const [isAddDropdownOpen, setIsAddDropdownOpen] = useState(false);
  const [preAdminName, setPreAdminName] = useState('');
  const [preForceAdminName, setPreForceAdminName] = useState(false);
  const [preRole, setPreRole] = useState<EventRole>('player');
  const [preTeamId, setPreTeamId] = useState<string>('');
  const [preCaptain, setPreCaptain] = useState(false);
  const [isPreRegistering, setIsPreRegistering] = useState(false);

  // Per-event Admin Name Inline Edit State & per-row busy guards
  const [adminNameDrafts, setAdminNameDrafts] = useState<Record<string, string>>({});
  const [busyRowUids, setBusyRowUids] = useState<Record<string, boolean>>({});

  // Remove member confirmation modal state
  const [memberToRemove, setMemberToRemove] = useState<JoinedMemberRow | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  useEffect(() => {
    setAdminNameDrafts({});
    setMemberToRemove(null);
    setBusyRowUids({});
  }, [eventId]);

  const runRowMutation = async (uid: string, action: () => Promise<void>, errorTitle: string) => {
    if (busyRowUids[uid]) return;
    setBusyRowUids((prev) => ({ ...prev, [uid]: true }));
    try {
      await action();
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: errorTitle,
        message: err instanceof Error ? err.message : 'Unable to save change.',
      });
    } finally {
      setBusyRowUids((prev) => {
        if (!prev[uid]) return prev;
        const next = { ...prev };
        delete next[uid];
        return next;
      });
    }
  };

  useEffect(() => {
    if (!hasAccess) return;
    void ensureUsersLoaded().catch(() => {});
    const unsubMembers = subscribeEventMembers(eventId, (list) => setMembers(list));
    return () => {
      unsubMembers();
    };
  }, [hasAccess, eventId, ensureUsersLoaded]);

  const userByUid = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    users.forEach((u) => {
      map[u.uid] = u;
    });
    return map;
  }, [users]);

  const usersByDiscordId = useMemo(() => {
    const map = new Map<string, UserProfile>();
    users.forEach((u) => {
      if (!u.isLegacyAccount) {
        map.set(u.discordId, u);
      }
    });
    return map;
  }, [users]);

  const existingMemberUids = useMemo(
    () => new Set(members.map((m) => m.uid)),
    [members]
  );

  const eventAdminCount = useMemo(
    () => members.filter((m) => m.role === 'event_admin').length,
    [members]
  );

  const addInputClassification = useMemo(
    () =>
      classifyDiscordMemberAddInput({
        rawInput: addInput,
        usersByDiscordId,
        existingMemberUids,
      }),
    [addInput, usersByDiscordId, existingMemberUids]
  );

  const addSuggestions = useMemo(
    () =>
      filterAddableDiscordUsers({
        users,
        existingMemberUids,
        query: addInput,
        eventGuildId: config.discordGuildId,
        limit: 8,
      }),
    [users, existingMemberUids, addInput, config.discordGuildId]
  );

  const joinedMembers = useMemo<JoinedMemberRow[]>(
    () =>
      members.map((m) => {
        const cachedUser = userByUid[m.uid] ?? null;
        return {
          member: m,
          user: cachedUser ?? buildFallbackUserForEventMember(m),
          cachedUser,
        };
      }),
    [members, userByUid]
  );

  const rows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filtered = joinedMembers.filter(({ member: m, user: u }) => {
      if (teamFilter === 'unassigned' && m.teamId) return false;
      if (teamFilter !== 'all' && teamFilter !== 'unassigned' && m.teamId !== teamFilter) {
        return false;
      }
      if (q) {
        const discordInfo = getDiscordIdentityDisplay(u, config.discordGuildId);
        const hay = `${m.displayName || u.displayName} ${u.discordId} ${m.adminName || ''} ${discordInfo.guildNick || ''} ${discordInfo.globalDisplay || ''} ${discordInfo.username || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const factor = sortDir === 'ascending' ? 1 : -1;
    return filtered.sort((a, b) => {
      let va = a.member.displayName || a.user.displayName;
      let vb = b.member.displayName || b.user.displayName;
      if (sortCol === 'discord') {
        va = getDiscordIdentityDisplay(a.user, config.discordGuildId).primaryName || a.user.discordId;
        vb = getDiscordIdentityDisplay(b.user, config.discordGuildId).primaryName || b.user.discordId;
      } else if (sortCol === 'team') {
        va = a.member.teamId ? teams[a.member.teamId]?.name || a.member.teamId : 'Spectator';
        vb = b.member.teamId ? teams[b.member.teamId]?.name || b.member.teamId : 'Spectator';
      } else if (sortCol === 'role') {
        va = formatEventRoleLabel(a.member.role);
        vb = formatEventRoleLabel(b.member.role);
      } else if (sortCol === 'status') {
        va = a.user.isLegacyAccount ? 'legacy' : a.user.hasLoggedIn ? 'linked' : 'prejoin';
        vb = b.user.isLegacyAccount ? 'legacy' : b.user.hasLoggedIn ? 'linked' : 'prejoin';
      }
      return factor * collator.compare(va, vb);
    });
  }, [joinedMembers, teamFilter, searchTerm, sortCol, sortDir, teams, config.discordGuildId]);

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
    const cleanId = addInput.trim();
    if (!isValidDiscordSnowflake(cleanId)) {
      addToast({
        type: 'error',
        title: 'Invalid Discord ID',
        message: 'Select a matching Discord-linked user or enter a 17–20 digit Discord snowflake.',
      });
      return;
    }
    if (addInputClassification.kind === 'already_member') {
      addToast({
        type: 'warning',
        title: 'Already Registered',
        message: 'This user is already registered in this event.',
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
      upsertUser(createdUser);

      setAddInput('');
      setIsAddDropdownOpen(false);
      setPreAdminName('');
      setPreForceAdminName(false);
      setPreCaptain(false);
      addToast({
        type: 'success',
        title: 'Member Added to Event',
        message: `${preAdminName.trim() || createdUser.displayName} (${cleanId}) added to event.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Add Member Failed',
        message: err instanceof Error ? err.message : 'Could not add user to event.',
      });
    } finally {
      setIsPreRegistering(false);
    }
  };

  const handleSaveAdminName = async (u: UserProfile, m: EventMember) => {
    if (!policy.usersHub.canEditMemberAdminName(u)) return;
    const draft = (adminNameDrafts[u.uid] ?? m.adminName ?? '').trim() || null;
    await runRowMutation(
      u.uid,
      async () => {
        await updateEventMemberIdentity({
          eventId,
          uid: u.uid,
          adminName: draft,
          eventConfig: identityConfig,
        });
        setAdminNameDrafts((prev) => {
          if (!(u.uid in prev)) return prev;
          const next = { ...prev };
          delete next[u.uid];
          return next;
        });
        addToast({
          type: 'success',
          title: 'Admin Name Saved',
          message: draft
            ? `Set event Admin Name for ${u.discordId} to "${draft}".`
            : `Cleared event Admin Name for ${u.discordId}.`,
        });
      },
      'Error'
    );
  };

  const handleToggleForceAdminName = async (u: UserProfile, m: EventMember) => {
    if (!policy.usersHub.canEditMemberAdminName(u)) return;
    const nextForce = !Boolean(m.forceAdminName);
    const currentAdminName = (adminNameDrafts[u.uid] ?? m.adminName ?? '').trim() || null;
    if (nextForce && !currentAdminName) {
      addToast({
        type: 'warning',
        title: 'Admin Name Required',
        message: 'Enter an Admin Name before forcing it.',
      });
      return;
    }
    await runRowMutation(
      u.uid,
      async () => {
        await updateEventMemberIdentity({
          eventId,
          uid: u.uid,
          adminName: currentAdminName,
          forceAdminName: nextForce,
          eventConfig: identityConfig,
        });
        addToast({
          type: 'info',
          title: nextForce ? 'Admin Name Forced' : 'Admin Name Unforced',
          message: nextForce
            ? `Event will always display "${currentAdminName}" for this player.`
            : 'Event now follows the global Display Name Priority setting.',
        });
      },
      'Error'
    );
  };

  const handleConfirmRemove = async () => {
    if (!memberToRemove) return;
    setIsRemoving(true);
    try {
      const targetName = memberToRemove.member.displayName || memberToRemove.user.displayName;
      await removeMemberFromEvent(eventId, memberToRemove.member.uid);
      addToast({
        type: 'success',
        title: 'Member Removed',
        message: `${targetName} was removed from this event.`,
      });
      setMemberToRemove(null);
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Remove Failed',
        message: err instanceof Error ? err.message : 'Could not remove member from event.',
      });
    } finally {
      setIsRemoving(false);
    }
  };

  const getRemoveDisabledReason = (m: EventMember): string | undefined => {
    if (isArchived) return 'Event is archived';
    if (isOffline) return 'Offline';
    if (m.uid === policy.uid) return 'You cannot remove yourself';
    if (m.role === 'event_admin' && eventAdminCount <= 1) {
      return 'Cannot remove the last Event Admin';
    }
    if (!policy.usersHub.canRemoveEventMember(m, eventAdminCount)) {
      return 'Removal not permitted';
    }
    return undefined;
  };

  const matchedInputDiscordInfo = addInputClassification.matchedUser
    ? getDiscordIdentityDisplay(addInputClassification.matchedUser, config.discordGuildId)
    : null;

  const showSuggestionsDropdown =
    isAddDropdownOpen &&
    addInputClassification.kind !== 'already_member' &&
    addInputClassification.kind !== 'existing_linked' &&
    addInputClassification.kind !== 'existing_prejoin' &&
    addSuggestions.length > 0;

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1450px', margin: '0 auto', width: '100%' }}>
      {/* Header */}
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '0.25rem' }}>
          <UserCog size={24} color="var(--accent-primary)" />
          <h1 style={{ fontSize: '1.45rem', margin: 0 }}>Users, Discord IDs &amp; Event Roles</h1>
          <span className="badge badge-unlocked">
            {members.length} {members.length === 1 ? 'Member' : 'Members'}
          </span>
          {isArchived && <span className="badge badge-locked">Event Archived</span>}
          {isOffline && <span className="badge badge-needs-action">Offline (Read-Only)</span>}
        </div>
        <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.88rem' }}>
          Manage players, spectators, and staff registered in this event. Unassigned members act as spectators until placed on a team.
          Current name priority:{' '}
          <strong>
            {config.displayNamePreference === 'admin' ? 'Admin Name first' : 'Discord Name first'}
          </strong>
          {config.discordGuildId ? ` (Guild ${config.discordGuildId})` : ' (Global Discord profile)'}.
        </p>
      </div>

      {/* Add Member to Event Card */}
      {policy.usersHub.canPreRegister && (
        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <h2 style={{ fontSize: '1.1rem', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <UserPlus size={18} color="var(--accent-primary)" />
            <span>Add Member to Event</span>
          </h2>
          <form
            onSubmit={handlePreRegister}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
              gap: '0.75rem',
              alignItems: 'end',
            }}
          >
            <div style={{ position: 'relative', gridColumn: 'span 1' }}>
              <label
                htmlFor="add-member-discord-input"
                style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
              >
                Find Discord User or Enter Discord ID
              </label>
              <input
                id="add-member-discord-input"
                type="text"
                className="input"
                autoComplete="off"
                placeholder="Search name/@handle or paste 17–20 digit ID..."
                value={addInput}
                onFocus={() => setIsAddDropdownOpen(true)}
                onBlur={() => setIsAddDropdownOpen(false)}
                onChange={(e) => {
                  setAddInput(e.target.value);
                  setIsAddDropdownOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setIsAddDropdownOpen(false);
                  }
                }}
                required
              />

              {showSuggestionsDropdown && (
                <div
                  role="listbox"
                  aria-label="Matching Discord-linked users"
                  style={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    zIndex: 40,
                    marginTop: '4px',
                    maxHeight: '260px',
                    overflowY: 'auto',
                    backgroundColor: 'var(--bg-surface-elevated)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 'var(--radius-sm)',
                    boxShadow: 'var(--shadow-lg)',
                  }}
                >
                  {addSuggestions.map((candidate) => {
                    const info = getDiscordIdentityDisplay(candidate, config.discordGuildId);
                    return (
                      <button
                        key={candidate.uid}
                        type="button"
                        role="option"
                        aria-selected={false}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setAddInput(candidate.discordId);
                          setIsAddDropdownOpen(false);
                        }}
                        style={{
                          width: '100%',
                          padding: '8px 10px',
                          background: 'transparent',
                          border: 'none',
                          borderBottom: '1px solid var(--border-subtle)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        {candidate.avatarUrl ? (
                          <img
                            src={candidate.avatarUrl}
                            alt=""
                            style={{ width: '24px', height: '24px', borderRadius: '50%', flexShrink: 0 }}
                          />
                        ) : null}
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: '0.84rem', fontWeight: 600, display: 'flex', gap: '5px', alignItems: 'baseline', flexWrap: 'wrap' }}>
                            <span>{info.primaryName || candidate.discordId}</span>
                            {info.showHandle && (
                              <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                                @{info.showHandle}
                              </span>
                            )}
                          </div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.71rem', color: 'var(--text-muted)' }}>
                            {candidate.discordId}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="add-member-admin-name"
                style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
              >
                Admin Name (Optional)
              </label>
              <input
                id="add-member-admin-name"
                type="text"
                className="input"
                placeholder="Event-only roster name"
                value={preAdminName}
                onChange={(e) => setPreAdminName(e.target.value)}
              />
            </div>

            <div>
              <label
                htmlFor="add-member-role"
                style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
              >
                Event Role
              </label>
              <select
                id="add-member-role"
                className="input"
                value={preRole}
                onChange={(e) => setPreRole(e.target.value as EventRole)}
              >
                <option value="player">None</option>
                <option value="event_mod">Event Mod</option>
                <option value="event_admin">Event Admin</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="add-member-team"
                style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '4px' }}
              >
                Assign Team
              </label>
              <select
                id="add-member-team"
                className="input"
                value={preTeamId}
                onChange={(e) => setPreTeamId(e.target.value)}
              >
                <option value="">Spectator (No Team)</option>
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

            <button
              type="submit"
              className="btn btn-primary"
              disabled={isPreRegistering || addInputClassification.kind === 'already_member'}
            >
              <UserPlus size={15} />
              <span>{isPreRegistering ? 'Adding...' : 'Add Member'}</span>
            </button>
          </form>

          {addInputClassification.kind !== 'empty' && (
            <div
              style={{
                marginTop: '0.6rem',
                fontSize: '0.78rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                color:
                  addInputClassification.kind === 'already_member'
                    ? '#fbbf24'
                    : addInputClassification.kind === 'existing_linked'
                      ? '#34d399'
                      : 'var(--text-muted)',
              }}
            >
              {addInputClassification.kind === 'already_member' && (
                <>
                  <AlertTriangle size={13} />
                  <span>Already registered in this event — edit their row in the table below.</span>
                </>
              )}
              {addInputClassification.kind === 'existing_linked' && (
                <>
                  <CheckCircle2 size={13} />
                  <span>
                    Discord Linked —{' '}
                    <strong>{matchedInputDiscordInfo?.primaryName || addInputClassification.discordId}</strong>
                    {matchedInputDiscordInfo?.showHandle ? ` (@${matchedInputDiscordInfo.showHandle})` : ''}
                    {' '}ready to add.
                  </span>
                </>
              )}
              {addInputClassification.kind === 'existing_prejoin' && (
                <>
                  <Info size={13} />
                  <span>Existing pre-join Discord ID — ready to add to this event.</span>
                </>
              )}
              {addInputClassification.kind === 'new_prejoin' && (
                <>
                  <Info size={13} />
                  <span>New pre-join Discord ID — will be created when added.</span>
                </>
              )}
              {addInputClassification.kind === 'search_only' && (
                <>
                  <Info size={13} />
                  <span>
                    Select a matching Discord-linked user from the list or enter a 17–20 digit Discord ID.
                  </span>
                </>
              )}
            </div>
          )}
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
          style={{ width: 'auto', minWidth: '200px' }}
          value={teamFilter}
          onChange={(e) => setTeamFilter(e.target.value)}
        >
          <option value="all">All Members</option>
          <option value="unassigned">Spectators (No Team)</option>
          {Object.values(teams).map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      {/* Event Members Table */}
      <div className="card">
        <div className="table-scroll-region" role="region" aria-labelledby="users-table-caption" tabIndex={0}>
          <table className="sortable-table">
            <caption id="users-table-caption" className="sr-only-live">
              Members registered in this event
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
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {members.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                    No members are registered in this event yet. Use &ldquo;Add Member to Event&rdquo; above to add players, spectators, or staff.
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                    No event members match your filters.
                  </td>
                </tr>
              ) : (
                rows.map(({ member: m, user: u, cachedUser }) => {
                  const nameMeta = u.isLegacyAccount
                    ? { name: m.displayName || u.displayName, source: 'admin_name' as const }
                    : resolveEventDisplayNameWithSource({
                        discordId: u.discordId,
                        discordDisplayName: u.discordDisplayName,
                        discordUsername: u.discordUsername,
                        username: u.username,
                        avatarUrl: u.avatarUrl,
                        discordGuildProfiles: u.discordGuildProfiles,
                        eventGuildId: config.discordGuildId,
                        adminName: m.adminName ?? null,
                        forceAdminName: Boolean(m.forceAdminName),
                        preference: config.displayNamePreference ?? 'discord',
                      });

                  const discordInfo = getDiscordIdentityDisplay(u, config.discordGuildId);
                  const isRowBusy = Boolean(busyRowUids[m.uid]);
                  const canEditName = policy.usersHub.canEditMemberAdminName(u) && !isRowBusy;
                  const canRemove = policy.usersHub.canRemoveEventMember(m, eventAdminCount) && !isRowBusy;
                  const removeDisabledReason = getRemoveDisabledReason(m);
                  const displayAvatar = m.avatarUrl || u.avatarUrl;

                  return (
                    <tr key={m.uid}>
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
                            <div style={{ fontWeight: 600 }}>{m.displayName || nameMeta.name}</div>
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
                          disabled={!policy.usersHub.canEditEventRole(u) || isRowBusy}
                          value={m.role}
                          onChange={(e) => {
                            const nextRole = e.target.value as EventRole;
                            void runRowMutation(
                              m.uid,
                              async () => {
                                await updateEventMemberRole({
                                  eventId,
                                  ...(cachedUser ? { user: cachedUser } : { uid: m.uid, fallbackMember: m }),
                                  role: nextRole,
                                  eventConfig: identityConfig,
                                });
                                addToast({
                                  type: 'success',
                                  title: 'Role Updated',
                                  message: `${m.displayName || u.displayName} → ${formatEventRoleLabel(nextRole)}`,
                                });
                              },
                              'Role Update Failed'
                            );
                          }}
                        >
                          <option value="player">None</option>
                          <option value="event_mod">Event Mod</option>
                          <option value="event_admin">Event Admin</option>
                        </select>
                      </td>
                      <td>
                        <select
                          className="input"
                          style={{ width: 'auto', padding: '4px 8px', fontSize: '0.8rem' }}
                          disabled={!policy.usersHub.canEditTeamAssignment(u) || isRowBusy}
                          value={m.teamId || ''}
                          onChange={(e) => {
                            const targetTeam = e.target.value || null;
                            void runRowMutation(
                              m.uid,
                              async () => {
                                await assignUserToTeam({
                                  eventId,
                                  ...(cachedUser ? { user: cachedUser } : { uid: m.uid, fallbackMember: m }),
                                  teamId: targetTeam,
                                  isCaptain: false,
                                  eventConfig: identityConfig,
                                });
                                addToast({
                                  type: 'success',
                                  title: 'Team Updated',
                                  message: targetTeam
                                    ? `${m.displayName || u.displayName} assigned to ${teams[targetTeam]?.name || targetTeam}.`
                                    : `${m.displayName || u.displayName} set to Spectator (No Team).`,
                                });
                              },
                              'Team Update Failed'
                            );
                          }}
                        >
                          <option value="">Spectator (No Team)</option>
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
                          checked={Boolean(m.isCaptain)}
                          disabled={!policy.usersHub.canToggleCaptain(u, m) || isRowBusy}
                          onChange={(e) => {
                            if (!m.teamId) return;
                            const nextCaptain = e.target.checked;
                            const teamId = m.teamId;
                            void runRowMutation(
                              m.uid,
                              async () => {
                                await assignUserToTeam({
                                  eventId,
                                  ...(cachedUser ? { user: cachedUser } : { uid: m.uid, fallbackMember: m }),
                                  teamId,
                                  isCaptain: nextCaptain,
                                  eventConfig: identityConfig,
                                });
                                addToast({
                                  type: 'success',
                                  title: 'Captain Updated',
                                  message: nextCaptain
                                    ? `${m.displayName || u.displayName} is now Captain.`
                                    : `${m.displayName || u.displayName} is no longer Captain.`,
                                });
                              },
                              'Captain Update Failed'
                            );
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
                            value={adminNameDrafts[u.uid] ?? m.adminName ?? ''}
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
                              color: m.forceAdminName ? '#f59e0b' : 'var(--text-muted)',
                            }}
                            title={
                              m.forceAdminName
                                ? 'Admin Name Forced (Click to unforce)'
                                : 'Force Admin Name over Discord'
                            }
                            onClick={() => void handleToggleForceAdminName(u, m)}
                          >
                            {m.forceAdminName ? <Lock size={14} /> : <Unlock size={14} />}
                          </button>
                        </div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-danger btn-icon"
                          style={{ padding: '5px' }}
                          disabled={!canRemove}
                          title={removeDisabledReason || 'Remove from event'}
                          aria-label={`Remove ${m.displayName || u.displayName} from event`}
                          onClick={() => setMemberToRemove({ member: m, user: u, cachedUser })}
                        >
                          <Trash2 size={14} />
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

      {/* Confirm Remove Member Modal */}
      <ModalDialog
        isOpen={memberToRemove !== null}
        onClose={() => {
          if (!isRemoving) setMemberToRemove(null);
        }}
        title="Remove Member from Event?"
        maxWidth="460px"
        dismissible={!isRemoving}
      >
        {memberToRemove && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <p style={{ margin: 0, fontSize: '0.9rem', lineHeight: 1.5 }}>
              Remove{' '}
              <strong>
                {memberToRemove.member.displayName || memberToRemove.user.displayName}
              </strong>{' '}
              (<span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem' }}>
                {memberToRemove.user.discordId}
              </span>
              ) from this event?
            </p>

            {memberToRemove.member.teamId && (
              <div
                style={{
                  padding: '0.65rem 0.85rem',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  fontSize: '0.82rem',
                  color: '#fbbf24',
                }}
              >
                They will also be removed from{' '}
                <strong>
                  {teams[memberToRemove.member.teamId]?.name || memberToRemove.member.teamId}
                </strong>
                {memberToRemove.member.isCaptain ? ' and lose team captaincy.' : '.'}
              </div>
            )}

            <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Their platform account, memberships in other events, and any past submissions will not be deleted.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={isRemoving}
                onClick={() => setMemberToRemove(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={isRemoving}
                onClick={() => void handleConfirmRemove()}
              >
                <Trash2 size={14} />
                <span>{isRemoving ? 'Removing...' : 'Remove from Event'}</span>
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
};
