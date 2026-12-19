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
import { useAuthStore } from '../../stores/authStore';
import { useEventStore } from '../../stores/eventStore';
import { useTeamStore } from '../../stores/teamStore';
import { useUIStore } from '../../stores/uiStore';
import {
  isSiteAdmin,
  isEventAdmin,
  isEventCaptain,
  isValidDiscordSnowflake,
  resolveDisplayNameWithSource,
  type EventMember,
  type EventRole,
  type UserProfile,
} from '../../types/user';
import {
  subscribeUsers,
  subscribeEventMembers,
  preRegisterUser,
  updateUserSiteProfile,
  updateEventMemberRole,
  assignUserToTeam,
} from '../../services/firestore';

type SortCol = 'displayName' | 'status' | 'team' | 'role';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export const UsersPage: React.FC = () => {
  const { userProfile, eventMember } = useAuthStore();
  const { eventId, events } = useEventStore();
  const { teams } = useTeamStore();
  const addToast = useUIStore((s) => s.addToast);

  const siteAdmin = isSiteAdmin(userProfile);
  const eventAdmin = isEventAdmin(userProfile, eventMember);
  const captainAccess = isEventCaptain(userProfile, eventMember);
  const hasAccess = siteAdmin || eventAdmin || captainAccess;

  const eventMeta = events.find((e) => e.id === eventId);
  const isArchived = eventMeta?.status === 'archived';
  const myCaptainTeamId = !eventAdmin ? eventMember?.teamId ?? null : null;

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [members, setMembers] = useState<EventMember[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [teamFilter, setTeamFilter] = useState('all');
  const [sortCol, setSortCol] = useState<SortCol>('displayName');
  const [sortDir, setSortDir] = useState<'ascending' | 'descending'>('ascending');

  // Pre-registration form
  const [preDiscordId, setPreDiscordId] = useState('');
  const [preName, setPreName] = useState('');
  const [preRole, setPreRole] = useState<EventRole>('player');
  const [preTeamId, setPreTeamId] = useState<string>('');
  const [preCaptain, setPreCaptain] = useState(false);
  const [isPreRegistering, setIsPreRegistering] = useState(false);

  // Admin Override Inline Edit State
  const [overrideDrafts, setOverrideDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!hasAccess) return;
    const unsubUsers = subscribeUsers((list) => setUsers(list));
    const unsubMembers = subscribeEventMembers(eventId, (list) => setMembers(list));
    return () => {
      unsubUsers();
      unsubMembers();
    };
  }, [hasAccess, eventId]);

  useEffect(() => {
    if (myCaptainTeamId) {
      setPreTeamId(myCaptainTeamId);
    }
  }, [myCaptainTeamId]);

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
        const hay = `${u.displayName} ${u.discordId} ${u.preJoinName || ''} ${u.discordUsername || ''} ${u.adminDisplayNameOverride || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const factor = sortDir === 'ascending' ? 1 : -1;
    return filtered.sort((a, b) => {
      const ma = memberByUid[a.uid];
      const mb = memberByUid[b.uid];
      let va = a.displayName;
      let vb = b.displayName;
      if (sortCol === 'team') {
        va = ma?.teamId ? teams[ma.teamId]?.name || ma.teamId : 'Unassigned';
        vb = mb?.teamId ? teams[mb.teamId]?.name || mb.teamId : 'Unassigned';
      } else if (sortCol === 'role') {
        va = a.isSiteAdmin ? '0_site_admin' : ma?.role || 'player';
        vb = b.isSiteAdmin ? '0_site_admin' : mb?.role || 'player';
      } else if (sortCol === 'status') {
        va = a.isLegacyAccount ? 'legacy' : a.hasLoggedIn ? 'linked' : 'prejoin';
        vb = b.isLegacyAccount ? 'legacy' : b.hasLoggedIn ? 'linked' : 'prejoin';
      }
      return factor * collator.compare(va, vb);
    });
  }, [users, memberByUid, teamFilter, searchTerm, sortCol, sortDir, teams]);

  if (!hasAccess) {
    return (
      <div style={{ padding: '3rem 1.5rem', maxWidth: '800px', margin: '0 auto', textAlign: 'center' }}>
        <div className="card">
          <ShieldAlert size={48} color="var(--danger)" style={{ marginBottom: '1rem' }} />
          <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Restricted Access</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Only Site Admins, Event Admins, or Team Captains can access Users & Roles management.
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
      const createdUser = await preRegisterUser({
        discordId: cleanId,
        preJoinName: preName.trim() || null,
        createdForEventId: eventId,
      });

      if (eventAdmin && preRole !== 'player') {
        await updateEventMemberRole(eventId, createdUser, preRole);
      }

      const targetTeam = myCaptainTeamId || preTeamId || null;
      if (targetTeam) {
        await assignUserToTeam(eventId, createdUser, targetTeam, eventAdmin ? preCaptain : false);
      }

      setPreDiscordId('');
      setPreName('');
      setPreCaptain(false);
      addToast({
        type: 'success',
        title: 'User Pre-Registered',
        message: `${createdUser.displayName} (${cleanId}) ready for event.`,
      });
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Pre-Registration Failed',
        message: err?.message || 'Could not register user.',
      });
    } finally {
      setIsPreRegistering(false);
    }
  };

  const handleSaveAdminOverride = async (u: UserProfile) => {
    const draft = overrideDrafts[u.uid] ?? u.adminDisplayNameOverride ?? '';
    try {
      await updateUserSiteProfile(
        u.uid,
        { adminDisplayNameOverride: draft.trim() || null },
        eventId
      );
      addToast({
        type: 'success',
        title: 'Name Override Saved',
        message: `Updated site-wide name for ${u.discordId}.`,
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Error', message: err?.message });
    }
  };

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1450px', margin: '0 auto', width: '100%' }}>
      {/* Header */}
      <div className="card" style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.25rem' }}>
          <UserCog size={24} color="var(--accent-primary)" />
          <h1 style={{ fontSize: '1.45rem', margin: 0 }}>Users, Discord IDs & Event Roles</h1>
          {isArchived && <span className="badge badge-locked">Event Archived</span>}
        </div>
        <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.88rem' }}>
          Pre-register Discord members before first login, manage site-wide name overrides, and assign per-event Admins, Mods, Teams, and Captains.
        </p>
      </div>

      {/* Pre-Register Discord User Card */}
      {!isArchived && (
        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <h2 style={{ fontSize: '1.1rem', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <UserPlus size={18} color="var(--accent-primary)" />
            <span>Pre-Register User by Discord Snowflake</span>
          </h2>
          <form
            onSubmit={handlePreRegister}
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem', alignItems: 'end' }}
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
                Temp / Pre-Join Name (Optional)
              </label>
              <input
                type="text"
                className="input"
                placeholder="Updated when they log in"
                value={preName}
                onChange={(e) => setPreName(e.target.value)}
              />
            </div>

            {eventAdmin && (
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
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.76rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Assign Team
              </label>
              <select
                className="input"
                value={myCaptainTeamId || preTeamId}
                disabled={Boolean(myCaptainTeamId)}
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

            {eventAdmin && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', paddingBottom: '8px', fontSize: '0.84rem' }}>
                <input
                  type="checkbox"
                  checked={preCaptain}
                  onChange={(e) => setPreCaptain(e.target.checked)}
                />
                <span>Team Captain</span>
              </label>
            )}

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
            placeholder="Search name or Discord ID..."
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
                <th scope="col">Discord ID</th>
                {siteAdmin && <th scope="col">Site Admin</th>}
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
                {siteAdmin && <th scope="col">Admin Name Override & Lock</th>}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={siteAdmin ? 8 : 6} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                    No users match your filters.
                  </td>
                </tr>
              ) : (
                rows.map((u) => {
                  const m = memberByUid[u.uid];
                  const nameMeta = resolveDisplayNameWithSource(u);
                  const canCaptainEditThisRow =
                    !isArchived &&
                    !u.isLegacyAccount &&
                    (eventAdmin ||
                      (captainAccess &&
                        myCaptainTeamId &&
                        (!m?.teamId || m.teamId === myCaptainTeamId) &&
                        (m?.role || 'player') === 'player' &&
                        !m?.isCaptain));

                  return (
                    <tr key={u.uid}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {u.avatarUrl ? (
                            <img
                              src={u.avatarUrl}
                              alt=""
                              style={{ width: '28px', height: '28px', borderRadius: '50%' }}
                            />
                          ) : null}
                          <div>
                            <div style={{ fontWeight: 600 }}>{u.displayName}</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                              Source: {nameMeta.source.replace('_', ' ')}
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
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                        {u.discordId}
                      </td>
                      {siteAdmin && (
                        <td>
                          <input
                            type="checkbox"
                            checked={u.isSiteAdmin}
                            disabled={u.isLegacyAccount || u.uid === userProfile?.uid}
                            title={u.uid === userProfile?.uid ? 'Cannot remove your own Site Admin status' : 'Toggle Site Admin'}
                            onChange={async (e) => {
                              await updateUserSiteProfile(u.uid, { isSiteAdmin: e.target.checked }, eventId);
                            }}
                          />
                        </td>
                      )}
                      <td>
                        <select
                          className="input"
                          style={{ width: 'auto', padding: '4px 8px', fontSize: '0.8rem' }}
                          disabled={!eventAdmin || isArchived || u.isLegacyAccount}
                          value={m?.role || 'player'}
                          onChange={async (e) => {
                            await updateEventMemberRole(eventId, u, e.target.value as EventRole);
                            addToast({ type: 'success', title: 'Role Updated', message: `${u.displayName} → ${e.target.value}` });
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
                          disabled={!canCaptainEditThisRow}
                          value={m?.teamId || ''}
                          onChange={async (e) => {
                            const targetTeam = e.target.value || null;
                            await assignUserToTeam(eventId, u, targetTeam, false);
                            addToast({
                              type: 'success',
                              title: 'Team Updated',
                              message: targetTeam
                                ? `${u.displayName} assigned to ${teams[targetTeam]?.name || targetTeam}.`
                                : `${u.displayName} unassigned.`,
                            });
                          }}
                        >
                          <option value="">Unassigned</option>
                          {Object.values(teams)
                            .filter((t) => eventAdmin || t.id === myCaptainTeamId)
                            .map((t) => (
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
                          disabled={!eventAdmin || isArchived || !m?.teamId || u.isLegacyAccount}
                          onChange={async (e) => {
                            if (!m?.teamId) return;
                            await assignUserToTeam(eventId, u, m.teamId, e.target.checked);
                          }}
                        />
                      </td>
                      {siteAdmin && (
                        <td>
                          <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                            <input
                              type="text"
                              className="input"
                              style={{ width: '130px', padding: '4px 8px', fontSize: '0.78rem' }}
                              placeholder="Admin override"
                              value={overrideDrafts[u.uid] ?? u.adminDisplayNameOverride ?? ''}
                              onChange={(e) =>
                                setOverrideDrafts((prev) => ({ ...prev, [u.uid]: e.target.value }))
                              }
                            />
                            <button
                              type="button"
                              className="btn btn-secondary btn-icon"
                              style={{ padding: '4px' }}
                              title="Save Admin Name Override"
                              onClick={() => handleSaveAdminOverride(u)}
                            >
                              <Save size={14} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary btn-icon"
                              style={{ padding: '4px', color: u.isNameLocked ? '#f59e0b' : 'var(--text-muted)' }}
                              title={u.isNameLocked ? 'Name Locked (Click to unlock)' : 'Lock Name Override'}
                              onClick={async () => {
                                await updateUserSiteProfile(u.uid, { isNameLocked: !u.isNameLocked }, eventId);
                              }}
                            >
                              {u.isNameLocked ? <Lock size={14} /> : <Unlock size={14} />}
                            </button>
                          </div>
                        </td>
                      )}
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
