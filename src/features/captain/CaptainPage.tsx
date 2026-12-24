import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  UserPlus,
  Trash2,
  Palette,
  Shield,
  Save,
  Plus,
  ShieldAlert,
  Crown,
} from 'lucide-react';
import { useTeamStore } from '../../stores/teamStore';
import { useAuthStore } from '../../stores/authStore';
import { useEventStore } from '../../stores/eventStore';
import { useUIStore } from '../../stores/uiStore';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import {
  isValidDiscordSnowflake,
  type UserProfile,
} from '../../types/user';
import {
  subscribeUsers,
  saveTeam,
  deleteTeam,
  assignUserToTeam,
  preRegisterUser,
} from '../../services/firestore';
import type { TeamDefinition } from '../../types';

export const CaptainPage: React.FC = () => {
  const { eventMember } = useAuthStore();
  const { eventId } = useEventStore();
  const { teams, selectedTeamId, setSelectedTeamId } = useTeamStore();
  const addToast = useUIStore((s) => s.addToast);
  const policy = useEventAccessPolicy();

  const eventAdmin = policy.captainHub.canManageAllTeams;
  const captainAccess = policy.captainHub.canAccess;
  const isArchived = policy.isArchived;
  const isOffline = policy.isOffline;
  const canMutateRoster = policy.captainHub.canMutateRoster;

  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [selectedExistingUid, setSelectedExistingUid] = useState('');
  const [preDiscordId, setPreDiscordId] = useState('');
  const [preName, setPreName] = useState('');

  // Controlled team config state
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('#f59e0b');
  const [editAvatar, setEditAvatar] = useState('');
  const [isSavingTeam, setIsSavingTeam] = useState(false);

  // Admin Create Team state
  const [newTeamId, setNewTeamId] = useState('');
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamColor, setNewTeamColor] = useState('#3b82f6');

  const activeTeam: TeamDefinition | undefined = useMemo(() => {
    if (!eventAdmin && eventMember?.teamId && teams[eventMember.teamId]) {
      return teams[eventMember.teamId];
    }
    if (selectedTeamId && teams[selectedTeamId]) {
      return teams[selectedTeamId];
    }
    return Object.values(teams)[0];
  }, [eventAdmin, eventMember?.teamId, selectedTeamId, teams]);

  useEffect(() => {
    if (!captainAccess) return;
    const unsub = subscribeUsers((list) => setAllUsers(list));
    return () => unsub();
  }, [captainAccess]);

  useEffect(() => {
    if (!activeTeam) return;
    setEditName(activeTeam.name);
    setEditColor(activeTeam.color || '#f59e0b');
    setEditAvatar(activeTeam.avatarUrl || '');
  }, [activeTeam?.id, activeTeam?.name, activeTeam?.color, activeTeam?.avatarUrl]);

  if (!captainAccess) {
    return (
      <div style={{ padding: '3rem 1.5rem', maxWidth: '800px', margin: '0 auto', textAlign: 'center' }}>
        <div className="card">
          <ShieldAlert size={48} color="var(--danger)" style={{ marginBottom: '1rem' }} />
          <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Captain or Admin Access Required</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Only Team Captains, Event Admins, or Site Admins can manage team rosters.
          </p>
        </div>
      </div>
    );
  }

  const handleSaveTeamDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !canMutateRoster) return;
    setIsSavingTeam(true);
    try {
      await saveTeam(
        {
          ...activeTeam,
          name: editName.trim() || activeTeam.name,
          color: editColor,
          avatarUrl: editAvatar.trim() || null,
        },
        eventId
      );
      addToast({ type: 'success', title: 'Team Saved', message: `Updated "${editName.trim()}".` });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Save Failed', message: err?.message });
    } finally {
      setIsSavingTeam(false);
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policy.captainHub.canCreateTeam) return;
    const cleanId = (newTeamId || newTeamName)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_');
    if (!cleanId) return;

    const team: TeamDefinition = {
      id: cleanId,
      name: newTeamName.trim() || cleanId,
      color: newTeamColor,
      captainId: null,
      captainName: null,
      avatarUrl: null,
      members: [],
      roster: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await saveTeam(team, eventId);
    setSelectedTeamId(cleanId);
    setNewTeamId('');
    setNewTeamName('');
    addToast({ type: 'success', title: 'Team Created', message: `Created "${team.name}".` });
  };

  const handleDeleteTeam = async () => {
    if (!activeTeam || !policy.captainHub.canDeleteTeam) return;
    if (!confirm(`Delete team "${activeTeam.name}" and unassign all its members?`)) return;
    await deleteTeam(eventId, activeTeam.id);
    addToast({ type: 'info', title: 'Team Deleted', message: `Removed "${activeTeam.name}".` });
  };

  const handleAddExistingUser = async () => {
    if (!activeTeam || !selectedExistingUid || !canMutateRoster) return;
    const u = allUsers.find((usr) => usr.uid === selectedExistingUid);
    if (!u) return;
    await assignUserToTeam(eventId, u, activeTeam.id, false);
    setSelectedExistingUid('');
    addToast({ type: 'success', title: 'Member Added', message: `${u.displayName} added to ${activeTeam.name}.` });
  };

  const handlePreRegisterIntoTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !canMutateRoster) return;
    const cleanId = preDiscordId.trim();
    if (!isValidDiscordSnowflake(cleanId)) {
      addToast({ type: 'error', title: 'Invalid Snowflake', message: 'Discord ID must be 17–20 digits.' });
      return;
    }
    const stub = await preRegisterUser({
      discordId: cleanId,
      preJoinName: preName.trim() || null,
      createdForEventId: eventId,
    });
    await assignUserToTeam(eventId, stub, activeTeam.id, false);
    setPreDiscordId('');
    setPreName('');
    addToast({ type: 'success', title: 'Pre-Registered to Team', message: `${stub.displayName} added to ${activeTeam.name}.` });
  };

  const handleRemoveFromTeam = async (uid: string, displayName: string) => {
    if (!activeTeam || !canMutateRoster) return;
    const u = allUsers.find((usr) => usr.uid === uid) || {
      uid,
      discordId: uid.replace(/^discord_/, ''),
      isLegacyAccount: uid.startsWith('legacy_'),
      hasLoggedIn: false,
      isSiteAdmin: false,
      preJoinName: displayName,
      discordUsername: null,
      discordDisplayName: null,
      discordGuildNickname: null,
      userDisplayNameOverride: null,
      adminDisplayNameOverride: null,
      username: '',
      displayName,
      avatarUrl: null,
      isNameLocked: false,
      hasSetDisplayName: true,
      privilegedViewMode: 'competitor',
      createdForEventId: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await assignUserToTeam(eventId, u, null, false);
    addToast({ type: 'info', title: 'Member Removed', message: `${displayName} removed from roster.` });
  };

  const handleMakeCaptain = async (uid: string, displayName: string) => {
    if (!activeTeam || !policy.captainHub.canPromoteCaptain) return;
    const u = allUsers.find((usr) => usr.uid === uid);
    if (!u) return;
    await assignUserToTeam(eventId, u, activeTeam.id, true);
    addToast({ type: 'success', title: 'Captain Updated', message: `${displayName} is now Captain of ${activeTeam.name}.` });
  };

  const availableUsersToAdd = allUsers.filter(
    (u) => !u.isLegacyAccount && !activeTeam?.roster.some((r) => r.uid === u.uid)
  );

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1250px', margin: '0 auto', width: '100%' }}>
      {/* Header */}
      <div
        className="card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
            <h1 style={{ fontSize: '1.45rem', margin: 0 }}>Captain & Team Management</h1>
            <span className="badge badge-unlocked">{eventAdmin ? 'Admin' : 'Captain'}</span>
            {isArchived && <span className="badge badge-locked">Read-Only</span>}
            {isOffline && <span className="badge badge-needs-action">Offline (Read-Only)</span>}
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.88rem' }}>
            Manage team branding, assign Discord members, and designate captains for this event.
          </p>
        </div>

        {eventAdmin && Object.keys(teams).length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>Managing Team:</span>
            <select
              className="input"
              style={{ width: 'auto', minWidth: '190px' }}
              value={activeTeam?.id || ''}
              onChange={(e) => setSelectedTeamId(e.target.value)}
            >
              {Object.values(teams).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Admin: Create Team */}
      {policy.captainHub.canCreateTeam && (
        <div className="card" style={{ marginBottom: '1.25rem' }}>
          <h2 style={{ fontSize: '1.05rem', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Plus size={16} color="var(--accent-primary)" />
            <span>Create New Team</span>
          </h2>
          <form onSubmit={handleCreateTeam} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              className="input"
              placeholder="Team ID (e.g. team_bandos)"
              value={newTeamId}
              onChange={(e) => setNewTeamId(e.target.value)}
              style={{ flex: '1 1 160px' }}
            />
            <input
              type="text"
              className="input"
              placeholder="Team Display Name"
              value={newTeamName}
              onChange={(e) => setNewTeamName(e.target.value)}
              required
              style={{ flex: '2 1 200px' }}
            />
            <input
              type="color"
              value={newTeamColor}
              onChange={(e) => setNewTeamColor(e.target.value)}
              style={{ width: '44px', height: '38px', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
            />
            <button type="submit" className="btn btn-primary">
              <Plus size={15} />
              <span>Create Team</span>
            </button>
          </form>
        </div>
      )}

      {!activeTeam ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            No teams registered in this event yet.
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1.25rem' }}>
          {/* Team Settings */}
          <form onSubmit={handleSaveTeamDetails} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h2 style={{ fontSize: '1.15rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Palette size={18} color="var(--accent-primary)" />
              <span>Team Configuration</span>
            </h2>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Team Name
              </label>
              <input
                type="text"
                className="input"
                disabled={!canMutateRoster}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Team Banner / Avatar URL (Optional)
              </label>
              <input
                type="url"
                className="input"
                disabled={!canMutateRoster}
                placeholder="https://..."
                value={editAvatar}
                onChange={(e) => setEditAvatar(e.target.value)}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Team Color
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <input
                  type="color"
                  disabled={!canMutateRoster}
                  value={editColor}
                  onChange={(e) => setEditColor(e.target.value)}
                  style={{ width: '48px', height: '36px', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
                />
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}>{editColor}</span>
              </div>
            </div>

            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-surface-elevated)',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <Shield size={16} color="var(--accent-primary)" />
              <span>
                Captain: <strong>{activeTeam.captainName || 'Unassigned'}</strong>
              </span>
            </div>

            {canMutateRoster && (
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'space-between', marginTop: 'auto' }}>
                <button type="submit" className="btn btn-primary" disabled={isSavingTeam}>
                  <Save size={15} />
                  <span>{isSavingTeam ? 'Saving...' : 'Save Team'}</span>
                </button>
                {policy.captainHub.canDeleteTeam && (
                  <button type="button" className="btn btn-danger" onClick={handleDeleteTeam}>
                    <Trash2 size={15} />
                    <span>Delete Team</span>
                  </button>
                )}
              </div>
            )}
          </form>

          {/* Roster Editor */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h2 style={{ fontSize: '1.15rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Users size={18} color="var(--accent-primary)" />
              <span>Roster ({activeTeam.roster.length})</span>
            </h2>

            {canMutateRoster && (
              <>
                {/* Assign Existing Registered User */}
                <div style={{ display: 'flex', gap: '8px' }}>
                  <select
                    className="input"
                    value={selectedExistingUid}
                    onChange={(e) => setSelectedExistingUid(e.target.value)}
                    style={{ flex: 1 }}
                  >
                    <option value="">Add existing user...</option>
                    {availableUsersToAdd.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} ({u.discordId})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!selectedExistingUid}
                    onClick={handleAddExistingUser}
                  >
                    <UserPlus size={15} />
                    <span>Add</span>
                  </button>
                </div>

                {/* Or Pre-Register New Snowflake directly into this team */}
                <form onSubmit={handlePreRegisterIntoTeam} style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    className="input"
                    placeholder="Discord ID (17–20 digits)"
                    value={preDiscordId}
                    onChange={(e) => setPreDiscordId(e.target.value)}
                    style={{ flex: '1 1 150px' }}
                  />
                  <input
                    type="text"
                    className="input"
                    placeholder="Temp name (optional)"
                    value={preName}
                    onChange={(e) => setPreName(e.target.value)}
                    style={{ flex: '1 1 130px' }}
                  />
                  <button type="submit" className="btn btn-primary">
                    <span>Pre-Join</span>
                  </button>
                </form>
              </>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '340px', overflowY: 'auto' }}>
              {activeTeam.roster.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                  No members on this team yet.
                </div>
              ) : (
                activeTeam.roster.map((member) => {
                  const canRemove = policy.captainHub.canRemoveMember(member);
                  return (
                    <div
                      key={member.uid}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        backgroundColor: 'var(--bg-surface-elevated)',
                        border: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        {member.avatarUrl && (
                          <img
                            src={member.avatarUrl}
                            alt=""
                            style={{ width: '24px', height: '24px', borderRadius: '50%' }}
                          />
                        )}
                        <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>{member.displayName}</span>
                        {member.isCaptain && <span className="badge badge-unlocked">Captain</span>}
                        {!member.hasLoggedIn && !member.isLegacyAccount && (
                          <span className="badge badge-partially-complete">Pre-Join</span>
                        )}
                        {member.isLegacyAccount && <span className="badge badge-locked">Legacy</span>}
                      </div>

                      <div style={{ display: 'flex', gap: '4px' }}>
                        {policy.captainHub.canPromoteCaptain && !member.isCaptain && !member.isLegacyAccount && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-icon"
                            title="Make Captain"
                            onClick={() => handleMakeCaptain(member.uid, member.displayName)}
                          >
                            <Crown size={14} color="#f59e0b" />
                          </button>
                        )}
                        {canRemove && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-icon"
                            style={{ color: 'var(--danger)' }}
                            title="Remove from team"
                            onClick={() => handleRemoveFromTeam(member.uid, member.displayName)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
