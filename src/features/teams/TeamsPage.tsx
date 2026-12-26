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
  Image as ImageIcon,
  RotateCcw,
} from 'lucide-react';
import { useTeamStore } from '../../stores/teamStore';
import { useAuthStore } from '../../stores/authStore';
import { useEventStore } from '../../stores/eventStore';
import { useUIStore } from '../../stores/uiStore';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import { extractEventIdentityConfig } from '../../domain/roster';
import {
  TEAM_COLOR_PALETTE,
  UNASSIGNED_TEAM_COLOR,
  colorPairKey,
  getPaletteLabel,
  getTakenColorPairs,
  resolveTeamColors,
  TeamColorConflictError,
} from '../../domain/teamColors';
import { TeamColorSwatch, TeamIcon } from '../../components/ui/TeamSwatch';
import { isValidDiscordSnowflake, type UserProfile } from '../../types/user';
import {
  subscribeUsers,
  createTeam,
  updateTeamBranding,
  deleteTeam,
  assignUserToTeam,
  removeUserFromTeam,
  preRegisterAndAssignMember,
} from '../../services/firestore/roster';
import type { TeamDefinition } from '../../types';

export const TeamsPage: React.FC = () => {
  const { eventMember } = useAuthStore();
  const { eventId, config } = useEventStore();
  const { teams, selectedTeamId, setSelectedTeamId } = useTeamStore();
  const addToast = useUIStore((s) => s.addToast);
  const policy = useEventAccessPolicy();

  const eventAdmin = policy.teamsHub.canManageAllTeams;
  const hasAccess = policy.teamsHub.canAccess;
  const isArchived = policy.isArchived;
  const isOffline = policy.isOffline;
  const canEditBranding = policy.teamsHub.canEditBranding;
  const canMutateRoster = policy.teamsHub.canMutateRoster;
  const identityConfig = useMemo(() => extractEventIdentityConfig(config), [config]);

  const [allUsers, setAllUsers] = useState<UserProfile[]>([]);
  const [selectedExistingUid, setSelectedExistingUid] = useState('');
  const [preDiscordId, setPreDiscordId] = useState('');
  const [preAdminName, setPreAdminName] = useState('');

  // Controlled team branding state
  const [editName, setEditName] = useState('');
  const [editPrimary, setEditPrimary] = useState<string | null>(null);
  const [editSecondary, setEditSecondary] = useState<string | null>(null);
  const [editIconUrl, setEditIconUrl] = useState('');
  const [editBannerUrl, setEditBannerUrl] = useState('');
  const [bannerPreviewFailed, setBannerPreviewFailed] = useState(false);
  const [isSavingTeam, setIsSavingTeam] = useState(false);

  // Admin Create Team state
  const [newTeamId, setNewTeamId] = useState('');
  const [newTeamName, setNewTeamName] = useState('');

  const allTeamsList = useMemo(() => Object.values(teams), [teams]);

  const activeTeam: TeamDefinition | undefined = useMemo(() => {
    if (!eventAdmin && eventMember?.teamId && teams[eventMember.teamId]) {
      return teams[eventMember.teamId];
    }
    if (selectedTeamId && teams[selectedTeamId]) {
      return teams[selectedTeamId];
    }
    return allTeamsList[0];
  }, [eventAdmin, eventMember?.teamId, selectedTeamId, teams, allTeamsList]);

  useEffect(() => {
    if (!eventAdmin) return;
    const unsub = subscribeUsers((list) => setAllUsers(list));
    return () => unsub();
  }, [eventAdmin]);

  useEffect(() => {
    if (!activeTeam) return;
    setEditName(activeTeam.name);
    setEditPrimary(activeTeam.primaryColor ?? null);
    setEditSecondary(activeTeam.secondaryColor ?? null);
    setEditIconUrl(activeTeam.iconUrl || '');
    setEditBannerUrl(activeTeam.bannerUrl || '');
    setBannerPreviewFailed(false);
  }, [
    activeTeam?.id,
    activeTeam?.name,
    activeTeam?.primaryColor,
    activeTeam?.secondaryColor,
    activeTeam?.iconUrl,
    activeTeam?.bannerUrl,
  ]);

  useEffect(() => {
    setBannerPreviewFailed(false);
  }, [editBannerUrl]);

  const takenPairs = useMemo(
    () => getTakenColorPairs(allTeamsList, activeTeam?.id),
    [allTeamsList, activeTeam?.id]
  );

  if (!hasAccess) {
    return (
      <div style={{ padding: '3rem 1.5rem', maxWidth: '800px', margin: '0 auto', textAlign: 'center' }}>
        <div className="card">
          <ShieldAlert size={48} color="var(--danger)" style={{ marginBottom: '1rem' }} />
          <h2 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>Captain or Admin Access Required</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Only Team Captains or Event Admins for this event can access Team Branding &amp; Management.
          </p>
        </div>
      </div>
    );
  }

  const previewColors = resolveTeamColors({
    primaryColor: editPrimary,
    secondaryColor: editSecondary,
  });

  const isSelectedPairTaken = Boolean(
    editPrimary && takenPairs.has(colorPairKey(editPrimary, editSecondary ?? editPrimary))
  );

  const handleSelectPrimary = (hex: string) => {
    if (!canEditBranding) return;
    setEditPrimary(hex);
    if (!editSecondary) {
      setEditSecondary(hex);
    }
  };

  const handleSelectSecondary = (hex: string) => {
    if (!canEditBranding) return;
    setEditSecondary(hex);
  };

  const handleSaveTeamBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !canEditBranding) return;
    setIsSavingTeam(true);
    try {
      await updateTeamBranding({
        eventId,
        teamId: activeTeam.id,
        updates: {
          name: editName.trim() || activeTeam.name,
          primaryColor: editPrimary,
          secondaryColor: editPrimary ? editSecondary ?? editPrimary : editSecondary,
          iconUrl: editIconUrl.trim() || null,
          bannerUrl: editBannerUrl.trim() || null,
        },
      });
      addToast({
        type: 'success',
        title: 'Team Branding Saved',
        message: `Updated "${editName.trim() || activeTeam.name}".`,
      });
    } catch (err: unknown) {
      if (err instanceof TeamColorConflictError) {
        addToast({ type: 'warning', title: 'Colorway Already Taken', message: err.message });
      } else {
        addToast({
          type: 'error',
          title: 'Save Failed',
          message: err instanceof Error ? err.message : 'Unable to save team branding.',
        });
      }
    } finally {
      setIsSavingTeam(false);
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policy.teamsHub.canCreateTeam) return;
    const cleanId = (newTeamId || newTeamName)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_');
    if (!cleanId) return;

    try {
      const created = await createTeam({
        eventId,
        id: cleanId,
        name: newTeamName.trim() || cleanId,
      });
      setSelectedTeamId(created.id);
      setNewTeamId('');
      setNewTeamName('');
      addToast({
        type: 'success',
        title: 'Team Created',
        message: `Created "${created.name}" with unassigned gray + ${getPaletteLabel(created.secondaryColor)} trim.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Create Failed',
        message: err instanceof Error ? err.message : 'Unable to create team.',
      });
    }
  };

  const handleDeleteTeam = async () => {
    if (!activeTeam || !policy.teamsHub.canDeleteTeam) return;
    if (!confirm(`Delete team "${activeTeam.name}" and unassign all its members?`)) return;
    try {
      await deleteTeam(eventId, activeTeam.id);
      addToast({ type: 'info', title: 'Team Deleted', message: `Removed "${activeTeam.name}".` });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Unable to delete team.',
      });
    }
  };

  const handleAddExistingUser = async () => {
    if (!activeTeam || !selectedExistingUid || !canMutateRoster) return;
    const u = allUsers.find((usr) => usr.uid === selectedExistingUid);
    if (!u) return;
    try {
      await assignUserToTeam({
        eventId,
        user: u,
        teamId: activeTeam.id,
        isCaptain: false,
        eventConfig: identityConfig,
      });
      setSelectedExistingUid('');
      addToast({
        type: 'success',
        title: 'Member Added',
        message: `${u.displayName} added to ${activeTeam.name}.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Assign Failed',
        message: err instanceof Error ? err.message : 'Unable to assign member.',
      });
    }
  };

  const handlePreRegisterIntoTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !canMutateRoster) return;
    const cleanId = preDiscordId.trim();
    if (!isValidDiscordSnowflake(cleanId)) {
      addToast({
        type: 'error',
        title: 'Invalid Snowflake',
        message: 'Discord ID must be 17–20 digits.',
      });
      return;
    }
    try {
      const user = await preRegisterAndAssignMember({
        eventId,
        discordId: cleanId,
        adminName: preAdminName.trim() || null,
        teamId: activeTeam.id,
        isCaptain: false,
        eventConfig: identityConfig,
      });
      setPreDiscordId('');
      setPreAdminName('');
      addToast({
        type: 'success',
        title: 'Pre-Registered to Team',
        message: `${preAdminName.trim() || user.displayName} added to ${activeTeam.name}.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Pre-Join Failed',
        message: err instanceof Error ? err.message : 'Unable to pre-register member.',
      });
    }
  };

  const handleRemoveFromTeam = async (uid: string, displayName: string) => {
    if (!activeTeam || !canMutateRoster) return;
    try {
      await removeUserFromTeam(eventId, uid);
      addToast({
        type: 'info',
        title: 'Member Removed',
        message: `${displayName} removed from roster.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Remove Failed',
        message: err instanceof Error ? err.message : 'Unable to remove member.',
      });
    }
  };

  const handleMakeCaptain = async (uid: string, displayName: string) => {
    if (!activeTeam || !policy.teamsHub.canPromoteCaptain) return;
    const u = allUsers.find((usr) => usr.uid === uid);
    if (!u) return;
    try {
      await assignUserToTeam({
        eventId,
        user: u,
        teamId: activeTeam.id,
        isCaptain: true,
        eventConfig: identityConfig,
      });
      addToast({
        type: 'success',
        title: 'Captain Updated',
        message: `${displayName} is now Captain of ${activeTeam.name}.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Captain Update Failed',
        message: err instanceof Error ? err.message : 'Unable to update captain.',
      });
    }
  };

  const availableUsersToAdd = allUsers.filter(
    (u) => !u.isLegacyAccount && !activeTeam?.roster.some((r) => r.uid === u.uid)
  );

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1280px', margin: '0 auto', width: '100%' }}>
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
            <h1 style={{ fontSize: '1.45rem', margin: 0 }}>
              {eventAdmin ? 'Teams, Branding & Rosters' : 'Team Branding & Roster'}
            </h1>
            <span className="badge badge-unlocked">{eventAdmin ? 'Admin' : 'Captain'}</span>
            {isArchived && <span className="badge badge-locked">Read-Only</span>}
            {isOffline && <span className="badge badge-needs-action">Offline (Read-Only)</span>}
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: 0, fontSize: '0.88rem' }}>
            {eventAdmin
              ? 'Manage team names, unique 10×10 colorways, icons, banners, and team rosters.'
              : 'Customize your team name, unique colorway, icon, and banner. Roster assignments are managed by Event Admins.'}
          </p>
        </div>

        {eventAdmin && allTeamsList.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>Managing Team:</span>
            <select
              className="input"
              style={{ width: 'auto', minWidth: '200px' }}
              value={activeTeam?.id || ''}
              onChange={(e) => setSelectedTeamId(e.target.value)}
            >
              {allTeamsList.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Admin: Create Team */}
      {policy.teamsHub.canCreateTeam && (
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
              style={{ flex: '1 1 180px' }}
            />
            <input
              type="text"
              className="input"
              placeholder="Team Display Name"
              value={newTeamName}
              onChange={(e) => setNewTeamName(e.target.value)}
              required
              style={{ flex: '2 1 220px' }}
            />
            <button type="submit" className="btn btn-primary">
              <Plus size={15} />
              <span>Create Team</span>
            </button>
          </form>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '6px' }}>
            New teams start in neutral gray with an auto-cycling trim color so no colorway slot is reserved until chosen.
          </div>
        </div>
      )}

      {!activeTeam ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem' }}>
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            No teams registered in this event yet.
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(360px, 100%), 1fr))', gap: '1.25rem' }}>
          {/* Team Branding & 10×10 Colorway Editor */}
          <form onSubmit={handleSaveTeamBranding} className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              <h2 style={{ fontSize: '1.15rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Palette size={18} color="var(--accent-primary)" />
                <span>Team Branding &amp; Colorway</span>
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <TeamIcon
                  team={{
                    name: editName || activeTeam.name,
                    primaryColor: editPrimary,
                    secondaryColor: editSecondary,
                    iconUrl: editIconUrl || null,
                  }}
                  size={24}
                />
                <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                  {previewColors.isAssigned
                    ? previewColors.isSolid
                      ? `${getPaletteLabel(previewColors.primary)} (Solid)`
                      : `${getPaletteLabel(previewColors.primary)} / ${getPaletteLabel(previewColors.secondary)}`
                    : 'Unassigned Gray'}
                </span>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Team Name
              </label>
              <input
                type="text"
                className="input"
                disabled={!canEditBranding}
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </div>

            {/* Primary Color Picker */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Primary Color ({editPrimary ? getPaletteLabel(editPrimary) : 'Unassigned Gray'})
                </label>
                {canEditBranding && editPrimary && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: '0.72rem', padding: '2px 6px' }}
                    onClick={() => setEditPrimary(null)}
                  >
                    <RotateCcw size={12} />
                    <span>Reset to Gray</span>
                  </button>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: '6px' }}>
                {TEAM_COLOR_PALETTE.map((c) => {
                  const selected = editPrimary?.toLowerCase() === c.hex.toLowerCase();
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={!canEditBranding}
                      title={c.label}
                      onClick={() => handleSelectPrimary(c.hex)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 8px',
                        borderRadius: '6px',
                        cursor: canEditBranding ? 'pointer' : 'not-allowed',
                        backgroundColor: selected ? 'rgba(255,255,255,0.12)' : 'var(--bg-surface-elevated)',
                        border: selected ? `2px solid ${c.hex}` : '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                        fontSize: '0.72rem',
                      }}
                    >
                      <span
                        style={{
                          width: '14px',
                          height: '14px',
                          borderRadius: '50%',
                          backgroundColor: c.hex,
                          flexShrink: 0,
                        }}
                      />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Secondary / Trim Color Picker */}
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Secondary / Trim Color ({editSecondary ? getPaletteLabel(editSecondary) : 'Same as Primary'})
                <span style={{ color: 'var(--text-muted)', marginLeft: '6px', fontSize: '0.72rem' }}>
                  Pick same as primary for solid color
                </span>
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))', gap: '6px' }}>
                {TEAM_COLOR_PALETTE.map((c) => {
                  const effectiveSecondary = editSecondary ?? editPrimary;
                  const selected = effectiveSecondary?.toLowerCase() === c.hex.toLowerCase();
                  const wouldConflict = Boolean(
                    editPrimary && takenPairs.has(colorPairKey(editPrimary, c.hex))
                  );
                  return (
                    <button
                      key={c.id}
                      type="button"
                      disabled={!canEditBranding || wouldConflict}
                      title={
                        wouldConflict
                          ? `${getPaletteLabel(editPrimary)} / ${c.label} is already taken`
                          : c.label
                      }
                      onClick={() => handleSelectSecondary(c.hex)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '6px 8px',
                        borderRadius: '6px',
                        cursor: canEditBranding && !wouldConflict ? 'pointer' : 'not-allowed',
                        opacity: wouldConflict ? 0.35 : 1,
                        textDecoration: wouldConflict ? 'line-through' : 'none',
                        backgroundColor: selected ? 'rgba(255,255,255,0.12)' : 'var(--bg-surface-elevated)',
                        border: selected ? `2px solid ${c.hex}` : '1px solid var(--border-subtle)',
                        color: 'var(--text-primary)',
                        fontSize: '0.72rem',
                      }}
                    >
                      <TeamColorSwatch
                        primary={editPrimary || UNASSIGNED_TEAM_COLOR}
                        secondary={c.hex}
                        size={14}
                      />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.label}
                      </span>
                    </button>
                  );
                })}
              </div>
              {isSelectedPairTaken && (
                <div style={{ fontSize: '0.76rem', color: 'var(--danger)', marginTop: '6px' }}>
                  This (Primary, Secondary) pair is already claimed by another team. Choose a different trim or primary color.
                </div>
              )}
            </div>

            {/* Icon URL */}
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Team Icon URL (Optional — small emblem in Scoreboard &amp; Feed)
              </label>
              <input
                type="url"
                className="input"
                disabled={!canEditBranding}
                placeholder="https://..."
                value={editIconUrl}
                onChange={(e) => setEditIconUrl(e.target.value)}
              />
            </div>

            {/* Banner URL */}
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Team Banner URL (Optional — wide banner above Board)
              </label>
              <input
                type="url"
                className="input"
                disabled={!canEditBranding}
                placeholder="https://..."
                value={editBannerUrl}
                onChange={(e) => setEditBannerUrl(e.target.value)}
              />
              {editBannerUrl.trim() && !bannerPreviewFailed && (
                <div
                  style={{
                    marginTop: '8px',
                    borderRadius: '8px',
                    overflow: 'hidden',
                    border: `2px solid ${previewColors.primary}`,
                    boxShadow: `inset 0 0 0 2px ${previewColors.secondary}`,
                    maxHeight: '110px',
                    position: 'relative',
                  }}
                >
                  <img
                    src={editBannerUrl.trim()}
                    alt="Team banner preview"
                    onError={() => setBannerPreviewFailed(true)}
                    style={{ width: '100%', height: '100px', objectFit: 'cover', display: 'block' }}
                  />
                </div>
              )}
              {editBannerUrl.trim() && bannerPreviewFailed && (
                <div style={{ fontSize: '0.74rem', color: 'var(--warning)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <ImageIcon size={12} />
                  <span>Could not load banner preview from this URL.</span>
                </div>
              )}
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

            {canEditBranding && (
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'space-between', marginTop: 'auto' }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSavingTeam || isSelectedPairTaken}
                >
                  <Save size={15} />
                  <span>{isSavingTeam ? 'Saving...' : 'Save Branding'}</span>
                </button>
                {policy.teamsHub.canDeleteTeam && (
                  <button type="button" className="btn btn-danger" onClick={handleDeleteTeam}>
                    <Trash2 size={15} />
                    <span>Delete Team</span>
                  </button>
                )}
              </div>
            )}
          </form>

          {/* Roster Panel (Viewable by Captains, Mutable by Event Admins only) */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ fontSize: '1.15rem', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Users size={18} color="var(--accent-primary)" />
                <span>Roster ({activeTeam.roster.length})</span>
              </h2>
              {!eventAdmin && (
                <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  Managed by Event Admins
                </span>
              )}
            </div>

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
                    placeholder="Admin Name (optional)"
                    value={preAdminName}
                    onChange={(e) => setPreAdminName(e.target.value)}
                    style={{ flex: '1 1 130px' }}
                  />
                  <button type="submit" className="btn btn-primary">
                    <span>Pre-Join</span>
                  </button>
                </form>
              </>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '460px', overflowY: 'auto' }}>
              {activeTeam.roster.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                  No members on this team yet.
                </div>
              ) : (
                activeTeam.roster.map((member) => {
                  const canRemove = policy.teamsHub.canRemoveMember();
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
                        {policy.teamsHub.canPromoteCaptain && !member.isCaptain && !member.isLegacyAccount && (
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
