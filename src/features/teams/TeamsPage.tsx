import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Users,
  UserPlus,
  Trash2,
  Palette,
  Shield,
  Save,
  Plus,
  ShieldAlert,
  Crown,
  RotateCcw,
  Search,
  Loader2,
  X,
  Star,
} from 'lucide-react';
import { useTeamStore } from '../../stores/teamStore';
import { useAuthStore } from '../../stores/authStore';
import { useEventStore } from '../../stores/eventStore';
import { useUIStore } from '../../stores/uiStore';
import { useUsersStore } from '../../stores/usersStore';
import { useEventAccessPolicy } from '../../hooks/useEventAccessPolicy';
import { useActiveEventMember } from '../../hooks/useActiveEventMember';
import { usePreviewMutationGuard } from '../../hooks/usePreviewMutationGuard';
import { PreviewReadOnlyBanner } from '../../components/layout/ViewAsControls';
import {
  DEFAULT_EXEMPT_TEAM_ICON,
  buildTeamAssignableUserGroups,
  extractEventIdentityConfig,
  getClaimedTeamIconMap,
  getTeamCaptainNames,
  type TeamAssignableUserOption,
} from '../../domain/roster';
import {
  DEFAULT_TEAM_IMAGE_CROP,
  TEAM_COLOR_PALETTE,
  UNASSIGNED_TEAM_COLOR,
  colorPairKey,
  getPaletteLabel,
  getTakenColorPairs,
  getTeamBannerMetrics,
  resolveTeamColors,
  resolveTeamImageCrop,
  TeamColorConflictError,
} from '../../domain/teamColors';
import {
  TEAM_ICON_CATEGORIES,
  TEAM_ICON_EXPRESSION_META,
  TeamColorSwatch,
  TeamIcon,
  TeamMascotSvg,
  getTeamIconPresetMeta,
} from '../../components/ui/TeamSwatch';
import { TeamImageCropEditor } from '../../components/teams/TeamImageCropEditor';
import { TeamIconPresetModal } from '../../components/teams/TeamIconPresetModal';
import { TeamPicker } from '../../components/ui/TeamPicker';
import { TypedConfirmModal } from '../../components/ui/TypedConfirmModal';
import { resetTeamProgress } from '../../services/firestore/progressReset';
import type { ResetCleanupMode } from '../../domain/progressReset';
import { isValidDiscordSnowflake, type EventMember } from '../../types/user';
import type { TeamDefinition, TeamIconExpression, TeamImageCrop } from '../../types';
import {
  subscribeEventMembers,
  createTeam,
  updateTeamBranding,
  deleteTeam,
  assignUserToTeam,
  removeUserFromTeam,
  preRegisterAndAssignMember,
} from '../../services/firestore/roster';

export const TeamsPage: React.FC = () => {
  const userProfile = useAuthStore((s) => s.userProfile);
  const eventMember = useActiveEventMember();
  const { eventId, events, config } = useEventStore();
  const { teams, selectedTeamId, setSelectedTeamId } = useTeamStore();
  const addToast = useUIStore((s) => s.addToast);
  const policy = useEventAccessPolicy();
  const { isPreviewReadOnly, blockIfPreview } = usePreviewMutationGuard();
  const activeEventStatus = events.find((ev) => ev.id === eventId)?.status ?? 'active';

  const eventAdmin = policy.teamsHub.canManageAllTeams;
  const hasAccess = policy.teamsHub.canAccess;
  const isArchived = policy.isArchived;
  const isOffline = policy.isOffline;
  const canEditBranding = policy.teamsHub.canEditBranding;
  const canMutateRoster = policy.teamsHub.canMutateRoster;
  const identityConfig = useMemo(() => extractEventIdentityConfig(config), [config]);

  const allUsers = useUsersStore((s) => s.users);
  const ensureUsersLoaded = useUsersStore((s) => s.ensureUsersLoaded);
  const upsertUser = useUsersStore((s) => s.upsertUser);
  const [eventMembers, setEventMembers] = useState<EventMember[]>([]);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [isUserPickerOpen, setIsUserPickerOpen] = useState(false);
  const [selectedExistingOption, setSelectedExistingOption] =
    useState<TeamAssignableUserOption | null>(null);
  const [preDiscordId, setPreDiscordId] = useState('');
  const [preAdminName, setPreAdminName] = useState('');

  // Controlled team branding state
  const [editName, setEditName] = useState('');
  const [editPrimary, setEditPrimary] = useState<string | null>(null);
  const [editSecondary, setEditSecondary] = useState<string | null>(null);
  const [editIconUrl, setEditIconUrl] = useState('');
  const [editIconExpression, setEditIconExpression] = useState<TeamIconExpression>('classic');
  const [isIconPickerOpen, setIsIconPickerOpen] = useState(false);
  const [editBannerUrl, setEditBannerUrl] = useState('');
  const [editIconCrop, setEditIconCrop] = useState<TeamImageCrop>({ ...DEFAULT_TEAM_IMAGE_CROP });
  const [editBannerCrop, setEditBannerCrop] = useState<TeamImageCrop>({ ...DEFAULT_TEAM_IMAGE_CROP });

  // Mutation busy states (prevents double-click race conditions)
  const [isSavingTeam, setIsSavingTeam] = useState(false);
  const [isCreatingTeam, setIsCreatingTeam] = useState(false);
  const [isDeletingTeam, setIsDeletingTeam] = useState(false);
  const [isResettingTeam, setIsResettingTeam] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isAddingMember, setIsAddingMember] = useState(false);
  const [isPreRegistering, setIsPreRegistering] = useState(false);
  const [busyMemberUid, setBusyMemberUid] = useState<string | null>(null);
  const [busyVotedMvpUid, setBusyVotedMvpUid] = useState<string | null>(null);

  // Admin Create Team state
  const [newTeamId, setNewTeamId] = useState('');
  const [newTeamName, setNewTeamName] = useState('');
  const [managedTeamId, setManagedTeamId] = useState<string | null>(null);

  const allTeamsList = useMemo(() => Object.values(teams), [teams]);
  const ownTeamId = policy.userTeamId;
  const ownTeam = ownTeamId ? teams[ownTeamId] : undefined;

  const selectManagedTeam = (teamId: string) => {
    setManagedTeamId(teamId);
    setSelectedTeamId(teamId);
  };

  useEffect(() => {
    setManagedTeamId(null);
  }, [eventId]);

  const activeTeam: TeamDefinition | undefined = useMemo(() => {
    if (!eventAdmin) {
      return policy.teamsHub.myCaptainTeamId
        ? teams[policy.teamsHub.myCaptainTeamId]
        : undefined;
    }
    if (managedTeamId && teams[managedTeamId]) {
      return teams[managedTeamId];
    }
    if (ownTeam) {
      return ownTeam;
    }
    if (selectedTeamId && teams[selectedTeamId]) {
      return teams[selectedTeamId];
    }
    return allTeamsList[0];
  }, [
    eventAdmin,
    policy.teamsHub.myCaptainTeamId,
    managedTeamId,
    ownTeam,
    selectedTeamId,
    teams,
    allTeamsList,
  ]);

  useEffect(() => {
    if (!eventAdmin) {
      setEventMembers([]);
      return;
    }
    void ensureUsersLoaded().catch(() => {});
    const unsubMembers = subscribeEventMembers(eventId, (list) => setEventMembers(list));
    return () => {
      unsubMembers();
    };
  }, [eventAdmin, eventId, ensureUsersLoaded]);

  useEffect(() => {
    setSelectedExistingOption(null);
    setUserSearchQuery('');
    setIsUserPickerOpen(false);
    setIsDeleteModalOpen(false);
    setIsResetModalOpen(false);
  }, [activeTeam?.id, eventId]);

  useEffect(() => {
    if (!activeTeam) return;
    setEditName(activeTeam.name);
    setEditPrimary(activeTeam.primaryColor ?? null);
    setEditSecondary(activeTeam.secondaryColor ?? null);
    setEditIconUrl(activeTeam.iconUrl || '');
    setEditIconExpression(activeTeam.iconExpression ?? 'classic');
    setEditBannerUrl(activeTeam.bannerUrl || '');
    setEditIconCrop(resolveTeamImageCrop(activeTeam.iconCrop));
    setEditBannerCrop(resolveTeamImageCrop(activeTeam.bannerCrop));
  }, [
    activeTeam?.id,
    activeTeam?.name,
    activeTeam?.primaryColor,
    activeTeam?.secondaryColor,
    activeTeam?.iconUrl,
    activeTeam?.iconExpression,
    activeTeam?.bannerUrl,
    activeTeam?.iconCrop,
    activeTeam?.bannerCrop,
  ]);

  const takenPairs = useMemo(
    () => getTakenColorPairs(allTeamsList, activeTeam?.id),
    [allTeamsList, activeTeam?.id]
  );

  const claimedIcons = useMemo(
    () => getClaimedTeamIconMap(allTeamsList, activeTeam?.id),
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

  const hasCustomIconUrl = Boolean(editIconUrl.trim());
  const takenIconOwner =
    !hasCustomIconUrl && editIconExpression !== DEFAULT_EXEMPT_TEAM_ICON
      ? claimedIcons.get(editIconExpression) ?? null
      : null;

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
    if (blockIfPreview()) return;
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
          iconExpression: editIconUrl.trim() ? DEFAULT_EXEMPT_TEAM_ICON : editIconExpression,
          bannerUrl: editBannerUrl.trim() || null,
          iconCrop: editIconUrl.trim() ? editIconCrop : null,
          bannerCrop: editBannerUrl.trim() ? editBannerCrop : null,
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
    if (!policy.teamsHub.canCreateTeam || isCreatingTeam) return;
    if (blockIfPreview()) return;
    const cleanId = (newTeamId || newTeamName)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_');
    if (!cleanId) return;

    setIsCreatingTeam(true);
    try {
      const created = await createTeam({
        eventId,
        id: cleanId,
        name: newTeamName.trim() || cleanId,
      });
      selectManagedTeam(created.id);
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
    } finally {
      setIsCreatingTeam(false);
    }
  };

  const handleConfirmDeleteTeam = async (mode: ResetCleanupMode) => {
    if (!activeTeam || !policy.teamsHub.canDeleteTeam || isDeletingTeam) return;
    if (blockIfPreview()) return;
    setIsDeletingTeam(true);
    try {
      const actor = {
        uid: userProfile?.uid || 'system',
        discordId: userProfile?.discordId || 'system',
        displayName: eventMember?.displayName || userProfile?.displayName || 'Event Admin',
      };
      await deleteTeam(eventId, activeTeam.id, {
        mode,
        actor,
        eventStatus: activeEventStatus,
      });
      setIsDeleteModalOpen(false);
      addToast({
        type: 'info',
        title: 'Team Deleted',
        message: `Removed "${activeTeam.name}" and cleaned up team data (${mode === 'hard_delete' ? 'hard-deleted submissions' : 'archived submissions'}).`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Unable to delete team.',
      });
    } finally {
      setIsDeletingTeam(false);
    }
  };

  const handleConfirmResetTeam = async (mode: ResetCleanupMode) => {
    if (!activeTeam || !policy.teamsHub.canResetTeamProgress || isResettingTeam) return;
    if (blockIfPreview()) return;
    setIsResettingTeam(true);
    try {
      const actor = {
        uid: userProfile?.uid || 'system',
        discordId: userProfile?.discordId || 'system',
        displayName: eventMember?.displayName || userProfile?.displayName || 'Event Admin',
      };
      const summary = await resetTeamProgress({
        eventId,
        teamId: activeTeam.id,
        mode,
        actor,
        reason: `Team "${activeTeam.name}" progress reset by ${actor.displayName}.`,
      });
      setIsResetModalOpen(false);
      addToast({
        type: 'success',
        title: 'Team Progress Reset',
        message: `Cleared progress for "${activeTeam.name}" (${summary.submissionsAffected} submission(s), ${summary.adjustmentsDeleted + summary.adjustmentsRevoked} adjustment(s)).`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Reset Failed',
        message: err instanceof Error ? err.message : 'Unable to reset team progress.',
      });
    } finally {
      setIsResettingTeam(false);
    }
  };

  const handleAddExistingUser = async () => {
    if (!activeTeam || !selectedExistingOption || !canMutateRoster || isAddingMember) return;
    if (blockIfPreview()) return;
    if (
      selectedExistingOption.currentTeamId &&
      selectedExistingOption.currentTeamId !== activeTeam.id &&
      !confirm(
        `Move ${selectedExistingOption.effectiveName} from "${selectedExistingOption.currentTeamName}" to "${activeTeam.name}"?`
      )
    ) {
      return;
    }
    setIsAddingMember(true);
    try {
      await assignUserToTeam({
        eventId,
        user: selectedExistingOption.user,
        teamId: activeTeam.id,
        isCaptain: false,
        eventConfig: identityConfig,
      });
      addToast({
        type: 'success',
        title: 'Member Added',
        message: `${selectedExistingOption.effectiveName} added to ${activeTeam.name}.`,
      });
      setSelectedExistingOption(null);
      setUserSearchQuery('');
      setIsUserPickerOpen(false);
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Assign Failed',
        message: err instanceof Error ? err.message : 'Unable to assign member.',
      });
    } finally {
      setIsAddingMember(false);
    }
  };

  const handlePreRegisterIntoTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTeam || !canMutateRoster || isPreRegistering) return;
    if (blockIfPreview()) return;
    const cleanId = preDiscordId.trim();
    if (!isValidDiscordSnowflake(cleanId)) {
      addToast({
        type: 'error',
        title: 'Invalid Snowflake',
        message: 'Discord ID must be 17–20 digits.',
      });
      return;
    }
    setIsPreRegistering(true);
    try {
      const user = await preRegisterAndAssignMember({
        eventId,
        discordId: cleanId,
        adminName: preAdminName.trim() || null,
        teamId: activeTeam.id,
        isCaptain: false,
        eventConfig: identityConfig,
      });
      upsertUser(user);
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
    } finally {
      setIsPreRegistering(false);
    }
  };

  const handleRemoveFromTeam = async (uid: string, displayName: string) => {
    if (!activeTeam || !canMutateRoster || busyMemberUid) return;
    if (blockIfPreview()) return;
    setBusyMemberUid(uid);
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
    } finally {
      setBusyMemberUid(null);
    }
  };

  const handleToggleCaptain = async (
    uid: string,
    displayName: string,
    nextIsCaptain: boolean
  ) => {
    if (!activeTeam || !policy.teamsHub.canPromoteCaptain || busyMemberUid) return;
    if (blockIfPreview()) return;
    const u = allUsers.find((usr) => usr.uid === uid);
    const fallbackMember = eventMembers.find((m) => m.uid === uid) ?? null;
    setBusyMemberUid(uid);
    try {
      await assignUserToTeam({
        eventId,
        ...(u ? { user: u } : { uid, fallbackMember }),
        teamId: activeTeam.id,
        isCaptain: nextIsCaptain,
        eventConfig: identityConfig,
      });
      addToast({
        type: 'success',
        title: 'Captain Updated',
        message: nextIsCaptain
          ? `${displayName} is now a Captain of ${activeTeam.name}.`
          : `${displayName} is no longer a Captain of ${activeTeam.name}.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Captain Update Failed',
        message: err instanceof Error ? err.message : 'Unable to update captain.',
      });
    } finally {
      setBusyMemberUid(null);
    }
  };

  const handleToggleVotedMvp = async (uid: string, displayName: string) => {
    if (!activeTeam || !policy.teamsHub.canSetVotedMvps || busyVotedMvpUid) return;
    if (blockIfPreview()) return;
    const currentVoted = activeTeam.votedMvpIds || [];
    const isCurrentlyVoted = currentVoted.includes(uid);
    const nextVoted = isCurrentlyVoted
      ? currentVoted.filter((id) => id !== uid)
      : [...currentVoted, uid];
    setBusyVotedMvpUid(uid);
    try {
      await updateTeamBranding({
        eventId,
        teamId: activeTeam.id,
        updates: { votedMvpIds: nextVoted },
      });
      addToast({
        type: 'success',
        title: 'Voted MVP Updated',
        message: isCurrentlyVoted
          ? `Removed ${displayName} as Team Voted MVP.`
          : `Marked ${displayName} as Team Voted MVP.`,
      });
    } catch (err: unknown) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err instanceof Error ? err.message : 'Unable to update Team Voted MVP.',
      });
    } finally {
      setBusyVotedMvpUid(null);
    }
  };

  const activeTeamRosterUids = new Set(activeTeam?.roster.map((r) => r.uid) ?? []);
  const assignableGroups = activeTeam
    ? buildTeamAssignableUserGroups({
        users: allUsers,
        members: eventMembers,
        teams,
        activeTeamId: activeTeam.id,
        activeTeamRosterUids,
        query: selectedExistingOption ? '' : userSearchQuery,
        eventConfig: identityConfig,
        limitPerGroup: 25,
      })
    : { inEvent: [], otherSiteUsers: [] };
  const hasAssignableMatches =
    assignableGroups.inEvent.length > 0 || assignableGroups.otherSiteUsers.length > 0;

  const isEditingOtherTeam = Boolean(
    eventAdmin && ownTeam && activeTeam && activeTeam.id !== ownTeam.id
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
            <label
              htmlFor="teams-hub-team-select"
              style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}
            >
              Managing Team:
            </label>
            <TeamPicker
              id="teams-hub-team-select"
              ariaLabel="Managing team"
              teams={allTeamsList}
              value={activeTeam?.id || ''}
              onChange={selectManagedTeam}
              ownTeamId={ownTeamId}
              maxTriggerWidth="240px"
              align="end"
            />
          </div>
        )}
      </div>

      {isEditingOtherTeam && ownTeam && activeTeam && (
        <div
          role="status"
          style={{
            marginBottom: '1rem',
            padding: '0.65rem 1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.45)',
            color: '#fbbf24',
            fontSize: '0.86rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.65rem',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <AlertTriangle size={16} />
            <span>
              <strong>Admin Mode — Editing &ldquo;{activeTeam.name}&rdquo;</strong> (your team is{' '}
              <em>{ownTeam.name}</em>)
            </span>
          </span>
          <button
            type="button"
            className="btn btn-secondary"
            style={{
              fontSize: '0.78rem',
              padding: '0.32rem 0.7rem',
              borderColor: 'rgba(245, 158, 11, 0.55)',
            }}
            onClick={() => selectManagedTeam(ownTeam.id)}
          >
            Switch to My Team
          </button>
        </div>
      )}

      {isPreviewReadOnly && (
        <PreviewReadOnlyBanner
          icon="shield"
          message={
            <>
              <strong>Preview Mode:</strong> Captain branding &amp; Voted MVP controls are interactive for testing, but edits will not be saved.
            </>
          }
        />
      )}

      {!activeTeam ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem', marginBottom: '1.25rem' }}>
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>
            {policy.preview.isActive
              ? 'No team selected. Pick a team in the View As banner above (or create a team first) to preview its Captain dashboard.'
              : 'No teams registered in this event yet.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(360px, 100%), 1fr))', gap: '1.25rem', marginBottom: '1.25rem' }}>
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
                    iconExpression: editIconExpression,
                    iconCrop: editIconCrop,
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
                {canEditBranding && (editPrimary || editSecondary) && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: '0.72rem', padding: '2px 6px' }}
                    onClick={() => {
                      setEditPrimary(null);
                      setEditSecondary(null);
                    }}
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
                Secondary / Trim Color ({editSecondary ? getPaletteLabel(editSecondary) : editPrimary ? 'Same as Primary' : 'Unassigned Gray'})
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

            {/* Default Team Icon Preset Selector (opens modal browser) */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Default Team Icon
                </label>
                {editIconUrl.trim() && (
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                    Shown as fallback if custom URL fails
                  </span>
                )}
              </div>
              {(() => {
                const activePreset = getTeamIconPresetMeta(editIconExpression);
                const categoryLabel =
                  TEAM_ICON_CATEGORIES.find((c) => c.id === activePreset.category)?.label ??
                  activePreset.category;
                return (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      flexWrap: 'wrap',
                      gap: '10px',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--bg-surface-elevated)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <TeamMascotSvg
                        primary={previewColors.primary}
                        secondary={previewColors.secondary}
                        expression={activePreset.id}
                        size={40}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                          {activePreset.label}
                        </div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                          {categoryLabel} · Dual-color emblem
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={!canEditBranding}
                      onClick={() => setIsIconPickerOpen(true)}
                      style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                    >
                      Browse Icons ({TEAM_ICON_EXPRESSION_META.length})
                    </button>
                  </div>
                );
              })()}
              {takenIconOwner && (
                <div style={{ fontSize: '0.76rem', color: 'var(--danger)', marginTop: '6px' }}>
                  This default icon is already used by <strong>{takenIconOwner.teamName}</strong>. Pick another icon or Classic.
                </div>
              )}
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                {hasCustomIconUrl
                  ? 'Custom Icon URL active — default icon reset to Classic so presets stay free for other teams.'
                  : 'Each non-Classic icon is unique per team (first-come, first-served). Classic can always be shared.'}
              </div>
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
                onChange={(e) => {
                  const nextUrl = e.target.value;
                  setEditIconUrl(nextUrl);
                  if (nextUrl.trim()) {
                    setEditIconExpression(DEFAULT_EXEMPT_TEAM_ICON);
                  } else {
                    setEditIconCrop({ ...DEFAULT_TEAM_IMAGE_CROP });
                  }
                }}
              />
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                Recommended: square 1:1 image (e.g. 256×256px). Drag &amp; zoom below to frame.
              </div>
              <TeamImageCropEditor
                kind="icon"
                imageUrl={editIconUrl}
                teamName={editName || activeTeam.name}
                crop={editIconCrop}
                colors={previewColors}
                disabled={!canEditBranding}
                onChange={setEditIconCrop}
              />
            </div>

            {/* Banner URL */}
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Team Banner URL (Optional — wide banner above Board &amp; Scorecard)
              </label>
              <input
                type="url"
                className="input"
                disabled={!canEditBranding}
                placeholder="https://..."
                value={editBannerUrl}
                onChange={(e) => {
                  const nextUrl = e.target.value;
                  setEditBannerUrl(nextUrl);
                  if (!nextUrl.trim()) {
                    setEditBannerCrop({ ...DEFAULT_TEAM_IMAGE_CROP });
                  }
                }}
              />
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                {(() => {
                  const bm = getTeamBannerMetrics();
                  return `Recommended: ~5:1 wide image (e.g. 1500×300px). Adjust Narrow (${bm.narrow.ar.toFixed(1)}:1) and Wide (${bm.wide.ar.toFixed(1)}:1) framing below.`;
                })()}
              </div>
              <TeamImageCropEditor
                kind="banner"
                imageUrl={editBannerUrl}
                teamName={editName || activeTeam.name}
                crop={editBannerCrop}
                colors={previewColors}
                disabled={!canEditBranding}
                onChange={setEditBannerCrop}
              />
            </div>

            {(() => {
              const activeTeamCaptains = getTeamCaptainNames(activeTeam);
              return (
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
                    {activeTeamCaptains.length > 1 ? 'Captains' : 'Captain'}:{' '}
                    <strong>
                      {activeTeamCaptains.length > 0 ? activeTeamCaptains.join(', ') : 'Unassigned'}
                    </strong>
                  </span>
                </div>
              );
            })()}

            {canEditBranding && (
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'space-between', flexWrap: 'wrap', marginTop: 'auto' }}>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSavingTeam || isSelectedPairTaken || Boolean(takenIconOwner)}
                >
                  <Save size={15} />
                  <span>{isSavingTeam ? 'Saving...' : 'Save Branding'}</span>
                </button>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {policy.teamsHub.canResetTeamProgress && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={isResettingTeam || isDeletingTeam || isSavingTeam}
                      style={{ color: '#f59e0b', borderColor: 'rgba(245, 158, 11, 0.4)' }}
                      onClick={() => setIsResetModalOpen(true)}
                    >
                      {isResettingTeam ? (
                        <Loader2 size={15} className="spin-icon" />
                      ) : (
                        <RotateCcw size={15} />
                      )}
                      <span>{isResettingTeam ? 'Resetting...' : 'Reset Progress'}</span>
                    </button>
                  )}
                  {policy.teamsHub.canDeleteTeam && (
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={isDeletingTeam || isResettingTeam || isSavingTeam}
                      onClick={() => setIsDeleteModalOpen(true)}
                    >
                      {isDeletingTeam ? (
                        <Loader2 size={15} className="spin-icon" />
                      ) : (
                        <Trash2 size={15} />
                      )}
                      <span>{isDeletingTeam ? 'Deleting...' : 'Delete Team'}</span>
                    </button>
                  )}
                </div>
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
                  Select Team Voted MVP(s) below · Roster managed by Event Admins
                </span>
              )}
            </div>

            {canMutateRoster && (
              <>
                {/* Assign Existing Registered User (Searchable, Event-Aware Combobox) */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                      <Search
                        size={14}
                        color="var(--text-muted)"
                        style={{
                          position: 'absolute',
                          left: '10px',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          pointerEvents: 'none',
                        }}
                      />
                      <input
                        type="text"
                        role="combobox"
                        aria-expanded={isUserPickerOpen}
                        aria-label="Search existing users to add"
                        className="input"
                        disabled={isAddingMember}
                        placeholder="Search event members or site users..."
                        style={{ paddingLeft: '32px', paddingRight: selectedExistingOption || userSearchQuery ? '30px' : undefined }}
                        value={
                          selectedExistingOption
                            ? selectedExistingOption.effectiveName
                            : userSearchQuery
                        }
                        onFocus={() => setIsUserPickerOpen(true)}
                        onBlur={() => setIsUserPickerOpen(false)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setIsUserPickerOpen(false);
                          }
                        }}
                        onChange={(e) => {
                          setSelectedExistingOption(null);
                          setUserSearchQuery(e.target.value);
                          setIsUserPickerOpen(true);
                        }}
                      />
                      {(selectedExistingOption || userSearchQuery) && (
                        <button
                          type="button"
                          aria-label="Clear selected user"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setSelectedExistingOption(null);
                            setUserSearchQuery('');
                          }}
                          style={{
                            position: 'absolute',
                            right: '6px',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            background: 'transparent',
                            border: 'none',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            padding: '2px',
                            display: 'inline-flex',
                          }}
                        >
                          <X size={14} />
                        </button>
                      )}

                      {isUserPickerOpen && (
                        <div
                          role="listbox"
                          className="glass-panel"
                          style={{
                            position: 'absolute',
                            top: 'calc(100% + 4px)',
                            left: 0,
                            right: 0,
                            maxHeight: '260px',
                            overflowY: 'auto',
                            zIndex: 50,
                            padding: '4px',
                            backgroundColor: 'var(--bg-surface)',
                            border: '1px solid var(--border-strong)',
                            boxShadow: 'var(--shadow-lg)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '2px',
                          }}
                        >
                          {!hasAssignableMatches ? (
                            <div style={{ padding: '10px', fontSize: '0.8rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                              No matching users found.
                            </div>
                          ) : (
                            <>
                              {assignableGroups.inEvent.length > 0 && (
                                <>
                                  <div
                                    style={{
                                      fontSize: '0.68rem',
                                      fontWeight: 700,
                                      textTransform: 'uppercase',
                                      letterSpacing: '0.05em',
                                      color: 'var(--accent-primary)',
                                      padding: '6px 8px 3px',
                                    }}
                                  >
                                    In This Event ({assignableGroups.inEvent.length})
                                  </div>
                                  {assignableGroups.inEvent.map((opt) => (
                                    <button
                                      key={opt.uid}
                                      type="button"
                                      role="option"
                                      aria-selected={selectedExistingOption?.uid === opt.uid}
                                      onMouseDown={(e) => e.preventDefault()}
                                      onClick={() => {
                                        setSelectedExistingOption(opt);
                                        setUserSearchQuery(opt.effectiveName);
                                        setIsUserPickerOpen(false);
                                      }}
                                      className="btn btn-ghost"
                                      style={{
                                        width: '100%',
                                        justifyContent: 'space-between',
                                        padding: '6px 8px',
                                        textAlign: 'left',
                                        fontWeight: 400,
                                      }}
                                    >
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                        {opt.avatarUrl && (
                                          <img
                                            src={opt.avatarUrl}
                                            alt=""
                                            style={{ width: '20px', height: '20px', borderRadius: '50%', flexShrink: 0 }}
                                          />
                                        )}
                                        <div style={{ minWidth: 0 }}>
                                          <div style={{ fontSize: '0.82rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            {opt.effectiveName}
                                          </div>
                                          {opt.secondaryLabel && (
                                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                              {opt.secondaryLabel}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                      <span
                                        className={`badge ${opt.currentTeamName ? 'badge-partially-complete' : 'badge-locked'}`}
                                        style={{ fontSize: '0.62rem', padding: '1px 6px', flexShrink: 0 }}
                                      >
                                        {opt.currentTeamName ? `On: ${opt.currentTeamName}` : 'Spectator'}
                                      </span>
                                    </button>
                                  ))}
                                </>
                              )}

                              {assignableGroups.otherSiteUsers.length > 0 && (
                                <>
                                  <div
                                    style={{
                                      fontSize: '0.68rem',
                                      fontWeight: 700,
                                      textTransform: 'uppercase',
                                      letterSpacing: '0.05em',
                                      color: 'var(--text-muted)',
                                      padding: '8px 8px 3px',
                                      borderTop:
                                        assignableGroups.inEvent.length > 0
                                          ? '1px solid var(--border-subtle)'
                                          : undefined,
                                      marginTop: assignableGroups.inEvent.length > 0 ? '4px' : undefined,
                                    }}
                                  >
                                    Other Site Users ({assignableGroups.otherSiteUsers.length})
                                  </div>
                                  {assignableGroups.otherSiteUsers.map((opt) => (
                                    <button
                                      key={opt.uid}
                                      type="button"
                                      role="option"
                                      aria-selected={selectedExistingOption?.uid === opt.uid}
                                      onMouseDown={(e) => e.preventDefault()}
                                      onClick={() => {
                                        setSelectedExistingOption(opt);
                                        setUserSearchQuery(opt.effectiveName);
                                        setIsUserPickerOpen(false);
                                      }}
                                      className="btn btn-ghost"
                                      style={{
                                        width: '100%',
                                        justifyContent: 'space-between',
                                        padding: '6px 8px',
                                        textAlign: 'left',
                                        fontWeight: 400,
                                      }}
                                    >
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                        {opt.avatarUrl && (
                                          <img
                                            src={opt.avatarUrl}
                                            alt=""
                                            style={{ width: '20px', height: '20px', borderRadius: '50%', flexShrink: 0 }}
                                          />
                                        )}
                                        <div style={{ minWidth: 0 }}>
                                          <div style={{ fontSize: '0.82rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            {opt.effectiveName}
                                          </div>
                                          {opt.secondaryLabel && (
                                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                              {opt.secondaryLabel}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                      <span
                                        className="badge badge-locked"
                                        style={{ fontSize: '0.62rem', padding: '1px 6px', flexShrink: 0 }}
                                      >
                                        Site User
                                      </span>
                                    </button>
                                  ))}
                                </>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={!selectedExistingOption || isAddingMember}
                      onClick={() => void handleAddExistingUser()}
                    >
                      {isAddingMember ? (
                        <Loader2 size={15} className="spin-icon" />
                      ) : (
                        <UserPlus size={15} />
                      )}
                      <span>{isAddingMember ? 'Adding...' : 'Add'}</span>
                    </button>
                  </div>

                  {selectedExistingOption?.currentTeamName && (
                    <div style={{ fontSize: '0.72rem', color: 'var(--warning)' }}>
                      Will move from <strong>{selectedExistingOption.currentTeamName}</strong> to{' '}
                      <strong>{activeTeam.name}</strong>.
                    </div>
                  )}
                </div>

                {/* Or Pre-Register New Snowflake directly into this team */}
                <form onSubmit={handlePreRegisterIntoTeam} style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                  <input
                    type="text"
                    className="input"
                    disabled={isPreRegistering}
                    placeholder="Discord ID (17–20 digits)"
                    value={preDiscordId}
                    onChange={(e) => setPreDiscordId(e.target.value)}
                    style={{ flex: '1 1 150px' }}
                  />
                  <input
                    type="text"
                    className="input"
                    disabled={isPreRegistering}
                    placeholder="Admin Name (optional)"
                    value={preAdminName}
                    onChange={(e) => setPreAdminName(e.target.value)}
                    style={{ flex: '1 1 130px' }}
                  />
                  <button type="submit" className="btn btn-primary" disabled={isPreRegistering}>
                    {isPreRegistering && <Loader2 size={14} className="spin-icon" />}
                    <span>{isPreRegistering ? 'Pre-Joining...' : 'Pre-Join'}</span>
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
                  const isVotedMvp = (activeTeam.votedMvpIds || []).includes(member.uid);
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
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flexWrap: 'wrap' }}>
                        {member.avatarUrl && (
                          <img
                            src={member.avatarUrl}
                            alt=""
                            style={{ width: '24px', height: '24px', borderRadius: '50%' }}
                          />
                        )}
                        <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>{member.displayName}</span>
                        {member.isCaptain && <span className="badge badge-unlocked">Captain</span>}
                        {isVotedMvp && (
                          <span
                            className="badge"
                            style={{
                              backgroundColor: 'rgba(245, 158, 11, 0.2)',
                              borderColor: 'rgba(245, 158, 11, 0.45)',
                              color: '#fbbf24',
                            }}
                          >
                            <Star size={10} /> Voted MVP
                          </span>
                        )}
                        {!member.hasLoggedIn && !member.isLegacyAccount && (
                          <span className="badge badge-partially-complete">Pre-Join</span>
                        )}
                        {member.isLegacyAccount && <span className="badge badge-locked">Legacy</span>}
                      </div>

                      <div style={{ display: 'flex', gap: '4px' }}>
                        {policy.teamsHub.canSetVotedMvps && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-icon"
                            disabled={busyVotedMvpUid === member.uid}
                            aria-pressed={isVotedMvp}
                            style={
                              isVotedMvp
                                ? {
                                    borderColor: '#f59e0b',
                                    backgroundColor: 'rgba(245, 158, 11, 0.18)',
                                    color: '#fbbf24',
                                  }
                                : undefined
                            }
                            title={
                              isVotedMvp
                                ? 'Remove Team Voted MVP'
                                : 'Mark as Team Voted MVP'
                            }
                            onClick={() => void handleToggleVotedMvp(member.uid, member.displayName)}
                          >
                            {busyVotedMvpUid === member.uid ? (
                              <Loader2 size={14} className="spin-icon" />
                            ) : (
                              <Star
                                size={14}
                                color={isVotedMvp ? '#fbbf24' : 'var(--text-secondary)'}
                                fill={isVotedMvp ? '#fbbf24' : 'none'}
                              />
                            )}
                          </button>
                        )}
                        {policy.teamsHub.canPromoteCaptain && !member.isLegacyAccount && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-icon"
                            disabled={Boolean(busyMemberUid)}
                            aria-pressed={member.isCaptain}
                            style={
                              member.isCaptain
                                ? {
                                    borderColor: '#f59e0b',
                                    backgroundColor: 'rgba(245, 158, 11, 0.18)',
                                    color: '#fbbf24',
                                  }
                                : undefined
                            }
                            title={member.isCaptain ? 'Remove Captain' : 'Make Captain'}
                            onClick={() =>
                              void handleToggleCaptain(
                                member.uid,
                                member.displayName,
                                !member.isCaptain
                              )
                            }
                          >
                            {busyMemberUid === member.uid ? (
                              <Loader2 size={14} className="spin-icon" />
                            ) : (
                              <Crown
                                size={14}
                                color={member.isCaptain ? '#fbbf24' : '#f59e0b'}
                                fill={member.isCaptain ? '#fbbf24' : 'none'}
                              />
                            )}
                          </button>
                        )}
                        {canRemove && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-icon"
                            disabled={Boolean(busyMemberUid)}
                            style={{ color: 'var(--danger)' }}
                            title="Remove from team"
                            onClick={() => void handleRemoveFromTeam(member.uid, member.displayName)}
                          >
                            {busyMemberUid === member.uid ? (
                              <Loader2 size={14} className="spin-icon" />
                            ) : (
                              <Trash2 size={14} />
                            )}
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

      {/* Admin: Create New Team (placed below selected team management) */}
      {policy.teamsHub.canCreateTeam && (
        <div className="card">
          <h2 style={{ fontSize: '1.05rem', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Plus size={16} color="var(--accent-primary)" />
            <span>Create New Team</span>
          </h2>
          <form onSubmit={handleCreateTeam} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              type="text"
              className="input"
              disabled={isCreatingTeam}
              placeholder="Team ID (e.g. team_bandos)"
              value={newTeamId}
              onChange={(e) => setNewTeamId(e.target.value)}
              style={{ flex: '1 1 180px' }}
            />
            <input
              type="text"
              className="input"
              disabled={isCreatingTeam}
              placeholder="Team Display Name"
              value={newTeamName}
              onChange={(e) => setNewTeamName(e.target.value)}
              required
              style={{ flex: '2 1 220px' }}
            />
            <button type="submit" className="btn btn-primary" disabled={isCreatingTeam}>
              {isCreatingTeam ? <Loader2 size={15} className="spin-icon" /> : <Plus size={15} />}
              <span>{isCreatingTeam ? 'Creating...' : 'Create Team'}</span>
            </button>
          </form>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '6px' }}>
            New teams start in neutral gray with an auto-cycling trim color so no colorway slot is reserved until chosen.
          </div>
        </div>
      )}

      {activeTeam && (
        <>
          <TeamIconPresetModal
            isOpen={isIconPickerOpen && canEditBranding}
            onClose={() => setIsIconPickerOpen(false)}
            value={editIconExpression}
            onChange={setEditIconExpression}
            colors={previewColors}
            teamName={editName || activeTeam.name}
            claimedIcons={claimedIcons}
            selectionDisabledReason={
              hasCustomIconUrl
                ? 'Clear your Custom Icon URL to select a default emblem.'
                : null
            }
          />

          <TypedConfirmModal
            isOpen={isResetModalOpen}
            onClose={() => setIsResetModalOpen(false)}
            title={`Reset Progress: ${activeTeam.name}`}
            description={
              <>
                This will clear all tile progress, multi-board unlock overrides, and score adjustments for{' '}
                <strong>{activeTeam.name}</strong>. The team name, branding, and roster will be kept intact.
              </>
            }
            expectedText={activeTeam.name}
            expectedLabel="team name"
            confirmButtonLabel="Reset Team Progress"
            showCleanupModeToggle
            hardDeleteDeletesAdjustments={activeEventStatus === 'draft'}
            isBusy={isResettingTeam}
            onConfirm={handleConfirmResetTeam}
          />

          <TypedConfirmModal
            isOpen={isDeleteModalOpen}
            onClose={() => setIsDeleteModalOpen(false)}
            title={`Delete Team: ${activeTeam.name}`}
            description={
              <>
                This will delete <strong>{activeTeam.name}</strong>, unassign all{' '}
                <strong>{activeTeam.roster.length}</strong> roster member(s), and clean up its progress,
                board unlock overrides, submissions, and score adjustments.
              </>
            }
            expectedText={activeTeam.name}
            expectedLabel="team name"
            confirmButtonLabel="Delete Team"
            showCleanupModeToggle
            hardDeleteDeletesAdjustments={activeEventStatus === 'draft'}
            isBusy={isDeletingTeam}
            onConfirm={handleConfirmDeleteTeam}
          />
        </>
      )}
    </div>
  );
};
