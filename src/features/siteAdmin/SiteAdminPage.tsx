import React, { useEffect, useMemo, useState } from 'react';
import {
  Shield,
  ShieldAlert,
  CalendarPlus,
  Users,
  Settings,
  Plus,
  Trash2,
  Star,
  UserPlus,
  ExternalLink,
  Search,
  Home,
  Archive,
  EyeOff,
  Lock,
  Wrench,
  Save,
} from 'lucide-react';
import { useEventStore } from '@/stores/eventStore';
import { useAuthStore } from '@/stores/authStore';
import { useConnectionStore } from '@/stores/connectionStore';
import { useUIStore } from '@/stores/uiStore';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { slugifyEventId } from '@/domain/eventDirectory';
import {
  createEvent,
  deleteDraftEvent,
  preRegisterUser,
  removeEventStaffRole,
  subscribeEventMembers,
  subscribeUsers,
  updateAppRegistry,
  updateEventMemberRole,
  updateUserSiteProfile,
} from '@/services/firestore';
import {
  isValidDiscordSnowflake,
  type EventMember,
  type EventMeta,
  type EventRole,
  type UserProfile,
} from '@/types';

type SiteAdminTab = 'events' | 'admins' | 'settings';

export const SiteAdminPage: React.FC = () => {
  const userProfile = useAuthStore((s) => s.userProfile);
  const events = useEventStore((s) => s.events);
  const siteTitle = useEventStore((s) => s.siteTitle);
  const defaultSiteEventId = useEventStore((s) => s.defaultSiteEventId);
  const switchEvent = useEventStore((s) => s.switchEvent);
  const setCurrentRoute = useUIStore((s) => s.setCurrentRoute);
  const addToast = useUIStore((s) => s.addToast);
  const isOnline = useConnectionStore((s) => s.isOnline);
  const isDbConnected = useConnectionStore((s) => s.isDbConnected);

  const isSiteAdmin = Boolean(userProfile?.isSiteAdmin);
  const isOffline = !isOnline || !isDbConnected;

  const [activeTab, setActiveTab] = useState<SiteAdminTab>('events');
  const [users, setUsers] = useState<UserProfile[]>([]);

  // Create Event Form
  const [newTitle, setNewTitle] = useState('');
  const [newId, setNewId] = useState('');
  const [idEditedManually, setIdEditedManually] = useState(false);
  const [newOrg, setNewOrg] = useState('Community Platform');
  const [newDescription, setNewDescription] = useState('');
  const [selectedInitialAdminUids, setSelectedInitialAdminUids] = useState<string[]>([]);
  const [assignSelfAsAdmin, setAssignSelfAsAdmin] = useState(false);
  const [isCreating, setIsCreating] = useState(false);

  // Manage Staff Modal
  const [staffModalEvent, setStaffModalEvent] = useState<EventMeta | null>(null);
  const [staffMembers, setStaffMembers] = useState<EventMember[]>([]);
  const [assignExistingUid, setAssignExistingUid] = useState('');
  const [assignRole, setAssignRole] = useState<'event_admin' | 'event_mod'>('event_admin');
  const [preRegStaffDiscordId, setPreRegStaffDiscordId] = useState('');
  const [preRegStaffRole, setPreRegStaffRole] = useState<'event_admin' | 'event_mod'>('event_admin');
  const [isUpdatingStaff, setIsUpdatingStaff] = useState(false);

  // Delete Draft Modal
  const [deleteTargetEvent, setDeleteTargetEvent] = useState<EventMeta | null>(null);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  // Global Site Admins Tab
  const [adminSearch, setAdminSearch] = useState('');
  const [preRegSiteAdminId, setPreRegSiteAdminId] = useState('');
  const [isPromotingSiteAdmin, setIsPromotingSiteAdmin] = useState(false);

  // Site Settings Tab
  const [draftSiteTitle, setDraftSiteTitle] = useState(siteTitle);
  const [draftFeaturedEventId, setDraftFeaturedEventId] = useState(defaultSiteEventId);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  useEffect(() => {
    setDraftSiteTitle(siteTitle);
  }, [siteTitle]);

  useEffect(() => {
    setDraftFeaturedEventId(defaultSiteEventId);
  }, [defaultSiteEventId]);

  useEffect(() => {
    if (!isSiteAdmin) return;
    const unsub = subscribeUsers((list) => setUsers(list));
    return () => unsub();
  }, [isSiteAdmin]);

  useEffect(() => {
    if (!isSiteAdmin || !staffModalEvent) {
      setStaffMembers([]);
      return;
    }
    const unsub = subscribeEventMembers(staffModalEvent.id, (list) => {
      setStaffMembers(list);
    });
    return () => unsub();
  }, [isSiteAdmin, staffModalEvent]);

  const nonLegacyUsers = useMemo(
    () =>
      users
        .filter((u) => !u.isLegacyAccount)
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [users]
  );

  const filteredSiteAdminUsers = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    if (!q) return nonLegacyUsers;
    return nonLegacyUsers.filter((u) =>
      `${u.displayName} ${u.discordId} ${u.discordUsername || ''}`.toLowerCase().includes(q)
    );
  }, [nonLegacyUsers, adminSearch]);

  const assignedStaffList = useMemo(
    () =>
      staffMembers
        .filter((m) => m.role === 'event_admin' || m.role === 'event_mod')
        .sort((a, b) => {
          if (a.role !== b.role) return a.role === 'event_admin' ? -1 : 1;
          return (a.displayName || a.uid).localeCompare(b.displayName || b.uid);
        }),
    [staffMembers]
  );

  if (!isSiteAdmin) {
    return (
      <div style={{ padding: '3rem 1.5rem', maxWidth: '720px', margin: '0 auto', textAlign: 'center' }}>
        <div className="card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem' }}>
          <ShieldAlert size={46} color="var(--danger)" />
          <h1 style={{ fontSize: '1.45rem', margin: 0 }}>Site Admin Access Required</h1>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            Only global Site Admins can manage events, assign event staff, and configure site settings.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setCurrentRoute('home')}
          >
            <Home size={15} />
            <span>Back to Home</span>
          </button>
        </div>
      </div>
    );
  }

  const handleTitleChange = (value: string) => {
    setNewTitle(value);
    if (!idEditedManually) {
      setNewId(slugifyEventId(value));
    }
  };

  const toggleInitialAdmin = (uid: string) => {
    setSelectedInitialAdminUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isOffline) return;

    const cleanId = slugifyEventId(newId || newTitle);
    if (!cleanId) {
      addToast({
        type: 'error',
        title: 'Invalid Event ID',
        message: 'Enter a valid title or slug ID (letters, numbers, dashes, underscores).',
      });
      return;
    }

    const initialAdminSet = new Set(selectedInitialAdminUids);
    if (assignSelfAsAdmin && userProfile) {
      initialAdminSet.add(userProfile.uid);
    }

    const initialAdmins = Array.from(initialAdminSet)
      .map((uid) => (uid === userProfile?.uid ? userProfile : users.find((u) => u.uid === uid)))
      .filter((u): u is UserProfile => Boolean(u))
      .map((u) => ({
        uid: u.uid,
        discordId: u.discordId,
        displayName: u.displayName,
        avatarUrl: u.avatarUrl ?? null,
      }));

    setIsCreating(true);
    try {
      const created = await createEvent({
        id: cleanId,
        title: newTitle.trim() || cleanId,
        organizationName: newOrg.trim() || 'Community Platform',
        description: newDescription.trim() || null,
        status: 'draft',
        initialAdmins,
      });

      setNewTitle('');
      setNewId('');
      setIdEditedManually(false);
      setNewDescription('');
      setSelectedInitialAdminUids([]);
      setAssignSelfAsAdmin(false);

      addToast({
        type: 'success',
        title: 'Draft Event Created',
        message: `"${created.title}" created in Draft + Setup Mode (${initialAdmins.length} initial admin(s)).`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Create Event Failed',
        message: err instanceof Error ? err.message : 'Unable to create event.',
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleAssignExistingStaff = async () => {
    if (!staffModalEvent || !assignExistingUid || isOffline) return;
    const targetUser = users.find((u) => u.uid === assignExistingUid);
    if (!targetUser) return;

    setIsUpdatingStaff(true);
    try {
      await updateEventMemberRole({
        eventId: staffModalEvent.id,
        user: targetUser,
        role: assignRole,
      });
      setAssignExistingUid('');
      addToast({
        type: 'success',
        title: 'Staff Assigned',
        message: `${targetUser.displayName} is now ${assignRole === 'event_admin' ? 'Event Admin' : 'Event Mod'} on "${staffModalEvent.title}".`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Assign Failed',
        message: err instanceof Error ? err.message : 'Unable to assign role.',
      });
    } finally {
      setIsUpdatingStaff(false);
    }
  };

  const handlePreRegisterStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffModalEvent || isOffline) return;
    const cleanId = preRegStaffDiscordId.trim();
    if (!isValidDiscordSnowflake(cleanId)) {
      addToast({
        type: 'error',
        title: 'Invalid Discord ID',
        message: 'Discord snowflake must be 17–20 digits.',
      });
      return;
    }

    setIsUpdatingStaff(true);
    try {
      const user = await preRegisterUser({
        discordId: cleanId,
        createdForEventId: staffModalEvent.id,
      });
      await updateEventMemberRole({
        eventId: staffModalEvent.id,
        user,
        role: preRegStaffRole,
      });
      setPreRegStaffDiscordId('');
      addToast({
        type: 'success',
        title: 'Staff Pre-Registered',
        message: `${cleanId} assigned as ${preRegStaffRole === 'event_admin' ? 'Event Admin' : 'Event Mod'}.`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Pre-Registration Failed',
        message: err instanceof Error ? err.message : 'Unable to pre-register staff member.',
      });
    } finally {
      setIsUpdatingStaff(false);
    }
  };

  const handleChangeStaffRole = async (member: EventMember, role: EventRole) => {
    if (!staffModalEvent || isOffline) return;
    const user = users.find((u) => u.uid === member.uid);
    if (!user) return;
    setIsUpdatingStaff(true);
    try {
      await updateEventMemberRole({
        eventId: staffModalEvent.id,
        user,
        role,
      });
      addToast({
        type: 'success',
        title: 'Role Updated',
        message: `${member.displayName || member.discordId} → ${role}.`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err instanceof Error ? err.message : 'Unable to update role.',
      });
    } finally {
      setIsUpdatingStaff(false);
    }
  };

  const handleRemoveStaff = async (member: EventMember) => {
    if (!staffModalEvent || isOffline) return;
    setIsUpdatingStaff(true);
    try {
      await removeEventStaffRole(staffModalEvent.id, member.uid);
      addToast({
        type: 'info',
        title: 'Staff Role Removed',
        message: member.teamId
          ? `${member.displayName || member.discordId} demoted to Player.`
          : `${member.displayName || member.discordId} removed from event staff.`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Remove Failed',
        message: err instanceof Error ? err.message : 'Unable to remove staff role.',
      });
    } finally {
      setIsUpdatingStaff(false);
    }
  };

  const handleConfirmDeleteDraft = async () => {
    if (!deleteTargetEvent || isOffline) return;
    if (deleteConfirmText.trim() !== deleteTargetEvent.id) return;

    setIsDeleting(true);
    try {
      await deleteDraftEvent(deleteTargetEvent.id);
      addToast({
        type: 'success',
        title: 'Draft Deleted',
        message: `Permanently deleted draft event "${deleteTargetEvent.title}".`,
      });
      setDeleteTargetEvent(null);
      setDeleteConfirmText('');
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Delete Failed',
        message: err instanceof Error ? err.message : 'Unable to delete draft event.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handlePreRegisterSiteAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isOffline) return;
    const cleanId = preRegSiteAdminId.trim();
    if (!isValidDiscordSnowflake(cleanId)) {
      addToast({
        type: 'error',
        title: 'Invalid Discord ID',
        message: 'Discord snowflake must be 17–20 digits.',
      });
      return;
    }

    setIsPromotingSiteAdmin(true);
    try {
      await preRegisterUser({
        discordId: cleanId,
        createdForEventId: defaultSiteEventId || 'default',
        isSiteAdmin: true,
      });
      setPreRegSiteAdminId('');
      addToast({
        type: 'success',
        title: 'Site Admin Added',
        message: `Discord ID ${cleanId} now has global Site Admin access.`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Failed',
        message: err instanceof Error ? err.message : 'Unable to grant Site Admin.',
      });
    } finally {
      setIsPromotingSiteAdmin(false);
    }
  };

  const handleSaveSiteSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isOffline) return;
    setIsSavingSettings(true);
    try {
      await updateAppRegistry({
        siteTitle: draftSiteTitle.trim() || 'OSRS Clan Bingo',
        activeEventId: draftFeaturedEventId || defaultSiteEventId,
      });
      addToast({
        type: 'success',
        title: 'Site Settings Saved',
        message: 'Updated global site title and featured event.',
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Save Failed',
        message: err instanceof Error ? err.message : 'Unable to update site settings.',
      });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleSetFeatured = async (eventId: string, title: string) => {
    if (isOffline) return;
    try {
      await updateAppRegistry({ activeEventId: eventId });
      addToast({
        type: 'success',
        title: 'Featured Event Updated',
        message: `"${title}" is now pinned as the Featured Event on Home.`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: err instanceof Error ? err.message : 'Unable to set featured event.',
      });
    }
  };

  return (
    <div
      style={{
        padding: '1.5rem',
        maxWidth: '1320px',
        margin: '0 auto',
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.25rem',
      }}
    >
      {/* Header */}
      <div
        className="card"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <Shield size={24} color="var(--accent-primary)" />
            <h1 style={{ fontSize: '1.45rem', margin: 0 }}>Site Administration</h1>
            {isOffline && <span className="badge badge-needs-action">Offline (Read-Only)</span>}
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: '0.25rem 0 0', fontSize: '0.88rem' }}>
            Create events, assign Event Admins &amp; Mods, manage global Site Admins, and configure site settings.
            Site Admins do not automatically receive Event Admin permissions inside events.
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '4px',
            backgroundColor: 'var(--bg-surface-elevated)',
            padding: '4px',
            borderRadius: '8px',
          }}
        >
          {(
            [
              { id: 'events', label: 'Events', icon: <CalendarPlus size={14} /> },
              { id: 'admins', label: 'Site Admins', icon: <Users size={14} /> },
              { id: 'settings', label: 'Site Settings', icon: <Settings size={14} /> },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`btn ${activeTab === tab.id ? 'btn-primary' : 'btn-ghost'}`}
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.84rem' }}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* EVENTS TAB */}
      {activeTab === 'events' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Create Event Form */}
          <form className="card" onSubmit={(e) => void handleCreateEvent(e)} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div>
              <h2 style={{ fontSize: '1.1rem', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Plus size={17} color="var(--accent-primary)" />
                <span>Create New Bingo Event</span>
              </h2>
              <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                New events start in Draft + Setup Mode so Event Admins can configure tiles privately before launch.
              </p>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  Event Title *
                </label>
                <input
                  type="text"
                  className="input"
                  required
                  disabled={isOffline}
                  placeholder="e.g. Summer Clan Bingo 2026"
                  value={newTitle}
                  onChange={(e) => handleTitleChange(e.target.value)}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  Event ID (URL slug) *
                </label>
                <input
                  type="text"
                  className="input"
                  required
                  disabled={isOffline}
                  placeholder="summer_clan_bingo_2026"
                  value={newId}
                  onChange={(e) => {
                    setIdEditedManually(true);
                    setNewId(e.target.value);
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  Organization / Clan Name
                </label>
                <input
                  type="text"
                  className="input"
                  disabled={isOffline}
                  placeholder="Community Platform"
                  value={newOrg}
                  onChange={(e) => setNewOrg(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Description (Optional — shown on Home Page event cards)
              </label>
              <textarea
                className="input"
                rows={2}
                disabled={isOffline}
                placeholder="Short overview of the event format, prizes, or dates..."
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
              />
            </div>

            <div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Initial Event Admins (Optional — you can also add/edit staff later)
              </div>
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '6px',
                  maxHeight: '120px',
                  overflowY: 'auto',
                  padding: '8px',
                  borderRadius: '8px',
                  border: '1px solid var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface-elevated)',
                }}
              >
                {nonLegacyUsers.filter((u) => u.uid !== userProfile?.uid).length === 0 ? (
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    No other users registered yet — use &quot;Manage Staff&quot; after creating the event to pre-register by Discord ID.
                  </span>
                ) : (
                  nonLegacyUsers
                    .filter((u) => u.uid !== userProfile?.uid)
                    .map((u) => {
                      const checked = selectedInitialAdminUids.includes(u.uid);
                      return (
                        <label
                          key={u.uid}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '4px 10px',
                            borderRadius: '999px',
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                            border: checked
                              ? '1px solid var(--accent-primary)'
                              : '1px solid var(--border-subtle)',
                            backgroundColor: checked ? 'rgba(0, 210, 255, 0.14)' : 'transparent',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={isOffline}
                            onChange={() => toggleInitialAdmin(u.uid)}
                          />
                          <span>{u.displayName}</span>
                        </label>
                      );
                    })
                )}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={assignSelfAsAdmin}
                  disabled={isOffline}
                  onChange={(e) => setAssignSelfAsAdmin(e.target.checked)}
                />
                <span>Also assign myself as Event Admin</span>
              </label>

              <button type="submit" className="btn btn-primary" disabled={isOffline || isCreating}>
                <Plus size={15} />
                <span>{isCreating ? 'Creating...' : 'Create Draft Event'}</span>
              </button>
            </div>
          </form>

          {/* All Events Directory */}
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <h2 style={{ fontSize: '1.1rem', margin: 0 }}>All Platform Events ({events.length})</h2>
            {events.length === 0 ? (
              <p style={{ color: 'var(--text-muted)', margin: 0 }}>No events created yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {events.map((ev) => {
                  const isFeatured = ev.id === defaultSiteEventId;
                  return (
                    <div
                      key={ev.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '0.85rem',
                        padding: '0.85rem 1rem',
                        borderRadius: 'var(--radius-sm)',
                        border: isFeatured
                          ? '1px solid var(--accent-primary)'
                          : '1px solid var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface-elevated)',
                      }}
                    >
                      <div style={{ minWidth: '220px', flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: '0.98rem' }}>{ev.title}</strong>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            {ev.id}
                          </span>
                          {ev.status === 'draft' && (
                            <span className="badge badge-partially-complete">
                              <Wrench size={11} />
                              <span>Draft</span>
                            </span>
                          )}
                          {ev.status === 'active' && (
                            <span className="badge badge-verified">Active</span>
                          )}
                          {ev.status === 'archived' && (
                            <span className="badge badge-locked">
                              {ev.isHiddenFromHome ? <EyeOff size={11} /> : <Archive size={11} />}
                              <span>{ev.isHiddenFromHome ? 'Archived · Hidden' : 'Archived'}</span>
                            </span>
                          )}
                          {ev.setupModeEnabled && ev.status !== 'draft' && (
                            <span className="badge badge-needs-action">Setup Mode</span>
                          )}
                          {ev.censorTilesBeforeEvent && (
                            <span className="badge badge-partially-complete">
                              <Lock size={11} />
                              <span>Censored</span>
                            </span>
                          )}
                          {isFeatured && (
                            <span className="badge" style={{ borderColor: 'var(--accent-primary)', color: 'var(--accent-primary)' }}>
                              <Star size={11} />
                              <span>Featured</span>
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          {ev.organizationName}
                          {ev.description ? ` — ${ev.description}` : ''}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '0.38rem 0.7rem', fontSize: '0.8rem' }}
                          onClick={() => setStaffModalEvent(ev)}
                        >
                          <Users size={14} />
                          <span>Manage Staff</span>
                        </button>

                        {!isFeatured && ev.status === 'active' && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{ padding: '0.38rem 0.7rem', fontSize: '0.8rem' }}
                            disabled={isOffline}
                            onClick={() => void handleSetFeatured(ev.id, ev.title)}
                          >
                            <Star size={14} />
                            <span>Set Featured</span>
                          </button>
                        )}

                        <button
                          type="button"
                          className="btn btn-ghost"
                          style={{ padding: '0.38rem 0.7rem', fontSize: '0.8rem' }}
                          onClick={() => {
                            switchEvent(ev.id);
                            setCurrentRoute('board', ev.id);
                          }}
                        >
                          <ExternalLink size={14} />
                          <span>Open</span>
                        </button>

                        {ev.status === 'draft' && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            style={{
                              padding: '0.38rem 0.7rem',
                              fontSize: '0.8rem',
                              color: 'var(--danger)',
                              borderColor: 'rgba(239, 68, 68, 0.35)',
                            }}
                            disabled={isOffline}
                            onClick={() => {
                              setDeleteTargetEvent(ev);
                              setDeleteConfirmText('');
                            }}
                          >
                            <Trash2 size={14} />
                            <span>Delete Draft</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SITE ADMINS TAB */}
      {activeTab === 'admins' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <form className="card" onSubmit={(e) => void handlePreRegisterSiteAdmin(e)} style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ flex: '1 1 240px' }}>
              <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                Grant Site Admin by Discord ID (Pre-Register or Existing)
              </label>
              <input
                type="text"
                className="input"
                disabled={isOffline}
                placeholder="17–20 digit Discord snowflake"
                value={preRegSiteAdminId}
                onChange={(e) => setPreRegSiteAdminId(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={isOffline || isPromotingSiteAdmin}>
              <UserPlus size={15} />
              <span>{isPromotingSiteAdmin ? 'Granting...' : 'Grant Site Admin'}</span>
            </button>
          </form>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
              <h2 style={{ fontSize: '1.1rem', margin: 0 }}>Global Site Admin Permissions</h2>
              <div style={{ position: 'relative', width: '260px' }}>
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    left: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
                <input
                  type="search"
                  className="input"
                  style={{ paddingLeft: '32px' }}
                  placeholder="Search users..."
                  value={adminSearch}
                  onChange={(e) => setAdminSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="table-scroll-region" role="region" tabIndex={0}>
              <table className="sortable-table">
                <thead>
                  <tr>
                    <th scope="col">User</th>
                    <th scope="col">Discord ID</th>
                    <th scope="col">Status</th>
                    <th scope="col">Site Admin</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSiteAdminUsers.map((u) => {
                    const isSelf = u.uid === userProfile?.uid;
                    return (
                      <tr key={u.uid}>
                        <td style={{ fontWeight: 600 }}>{u.displayName}</td>
                        <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                          {u.discordId}
                        </td>
                        <td>
                          {u.hasLoggedIn ? (
                            <span className="badge badge-verified">Discord Linked</span>
                          ) : (
                            <span className="badge badge-partially-complete">Pre-Join</span>
                          )}
                        </td>
                        <td>
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', cursor: isSelf || isOffline ? 'not-allowed' : 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={u.isSiteAdmin}
                              disabled={isSelf || isOffline}
                              title={isSelf ? 'Cannot remove your own Site Admin status' : 'Toggle Site Admin'}
                              onChange={async (e) => {
                                await updateUserSiteProfile(u.uid, { isSiteAdmin: e.target.checked });
                                addToast({
                                  type: 'success',
                                  title: 'Site Admin Updated',
                                  message: `${u.displayName} is ${e.target.checked ? 'now a Site Admin' : 'no longer a Site Admin'}.`,
                                });
                              }}
                            />
                            <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                              {isSelf ? 'You (locked)' : u.isSiteAdmin ? 'Enabled' : 'Disabled'}
                            </span>
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SITE SETTINGS TAB */}
      {activeTab === 'settings' && (
        <form className="card" onSubmit={(e) => void handleSaveSiteSettings(e)} style={{ maxWidth: '640px', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 style={{ fontSize: '1.1rem', margin: 0 }}>Global Site Settings</h2>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
              Site Title (shown on Home Page &amp; Navbar)
            </label>
            <input
              type="text"
              className="input"
              required
              disabled={isOffline}
              value={draftSiteTitle}
              onChange={(e) => setDraftSiteTitle(e.target.value)}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
              Featured Event (Hero card on Home &amp; bare #board fallback)
            </label>
            <select
              className="input"
              disabled={isOffline}
              value={draftFeaturedEventId}
              onChange={(e) => setDraftFeaturedEventId(e.target.value)}
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title} ({ev.status}{ev.setupModeEnabled ? ', setup' : ''})
                </option>
              ))}
            </select>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '4px' }}>
              If the pinned event is Draft, Setup Mode, or Hidden Archived, non-staff visitors automatically see the newest visible Active event instead.
            </div>
          </div>

          <div>
            <button type="submit" className="btn btn-primary" disabled={isOffline || isSavingSettings}>
              <Save size={15} />
              <span>{isSavingSettings ? 'Saving...' : 'Save Site Settings'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Manage Event Staff Modal */}
      <ModalDialog
        isOpen={Boolean(staffModalEvent)}
        onClose={() => setStaffModalEvent(null)}
        maxWidth="620px"
        title={
          <>
            <Users size={20} color="var(--accent-primary)" />
            <span>Manage Staff — {staffModalEvent?.title}</span>
          </>
        }
        subtitle="Assign or remove Event Admins and Event Mods for this event."
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          {/* Current Staff */}
          <div>
            <h3 style={{ fontSize: '0.92rem', margin: '0 0 0.5rem' }}>
              Assigned Staff ({assignedStaffList.length})
            </h3>
            {assignedStaffList.length === 0 ? (
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', margin: 0 }}>
                No Event Admins or Event Mods assigned yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {assignedStaffList.map((m) => (
                  <div
                    key={m.uid}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                      padding: '0.55rem 0.8rem',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: 'var(--bg-surface-elevated)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                        {m.displayName || m.discordId}
                      </div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {m.discordId}
                        {m.teamId ? ' · On a team' : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <select
                        className="input"
                        style={{ width: 'auto', padding: '4px 8px', fontSize: '0.8rem' }}
                        disabled={isOffline || isUpdatingStaff}
                        value={m.role}
                        onChange={(e) => void handleChangeStaffRole(m, e.target.value as EventRole)}
                      >
                        <option value="event_admin">Event Admin</option>
                        <option value="event_mod">Event Mod</option>
                      </select>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: '4px 8px', fontSize: '0.78rem', color: 'var(--danger)' }}
                        disabled={isOffline || isUpdatingStaff}
                        onClick={() => void handleRemoveStaff(m)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Assign Existing User */}
          <div style={{ padding: '0.85rem', borderRadius: '8px', backgroundColor: 'var(--bg-surface-elevated)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <strong style={{ fontSize: '0.86rem' }}>Assign Existing User</strong>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <select
                className="input"
                style={{ flex: '1 1 200px' }}
                disabled={isOffline || isUpdatingStaff}
                value={assignExistingUid}
                onChange={(e) => setAssignExistingUid(e.target.value)}
              >
                <option value="">Select user...</option>
                {nonLegacyUsers.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {u.displayName} ({u.discordId})
                  </option>
                ))}
              </select>
              <select
                className="input"
                style={{ width: 'auto' }}
                disabled={isOffline || isUpdatingStaff}
                value={assignRole}
                onChange={(e) => setAssignRole(e.target.value as 'event_admin' | 'event_mod')}
              >
                <option value="event_admin">Event Admin</option>
                <option value="event_mod">Event Mod</option>
              </select>
              <button
                type="button"
                className="btn btn-primary"
                disabled={isOffline || isUpdatingStaff || !assignExistingUid}
                onClick={() => void handleAssignExistingStaff()}
              >
                Assign
              </button>
            </div>
          </div>

          {/* Pre-Register Staff by Discord ID */}
          <form
            onSubmit={(e) => void handlePreRegisterStaff(e)}
            style={{ padding: '0.85rem', borderRadius: '8px', backgroundColor: 'var(--bg-surface-elevated)', border: '1px solid var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}
          >
            <strong style={{ fontSize: '0.86rem' }}>Pre-Register Staff by Discord ID</strong>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              <input
                type="text"
                className="input"
                style={{ flex: '1 1 200px' }}
                disabled={isOffline || isUpdatingStaff}
                placeholder="17–20 digit Discord snowflake"
                value={preRegStaffDiscordId}
                onChange={(e) => setPreRegStaffDiscordId(e.target.value)}
              />
              <select
                className="input"
                style={{ width: 'auto' }}
                disabled={isOffline || isUpdatingStaff}
                value={preRegStaffRole}
                onChange={(e) => setPreRegStaffRole(e.target.value as 'event_admin' | 'event_mod')}
              >
                <option value="event_admin">Event Admin</option>
                <option value="event_mod">Event Mod</option>
              </select>
              <button type="submit" className="btn btn-secondary" disabled={isOffline || isUpdatingStaff}>
                <UserPlus size={14} />
                <span>Add</span>
              </button>
            </div>
          </form>
        </div>
      </ModalDialog>

      {/* Delete Draft Confirmation Modal */}
      <ModalDialog
        isOpen={Boolean(deleteTargetEvent)}
        onClose={() => setDeleteTargetEvent(null)}
        maxWidth="480px"
        title={
          <>
            <Trash2 size={18} color="var(--danger)" />
            <span>Delete Draft Event</span>
          </>
        }
        subtitle="This permanently deletes the draft event, its config, board, members, and teams."
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
            Type <strong>{deleteTargetEvent?.id}</strong> to confirm permanent deletion of{' '}
            <strong>{deleteTargetEvent?.title}</strong>.
          </p>
          <input
            type="text"
            className="input"
            placeholder={deleteTargetEvent?.id}
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setDeleteTargetEvent(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ background: 'var(--danger)', borderColor: 'var(--danger)' }}
              disabled={isDeleting || deleteConfirmText.trim() !== deleteTargetEvent?.id}
              onClick={() => void handleConfirmDeleteDraft()}
            >
              {isDeleting ? 'Deleting...' : 'Delete Permanently'}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
};
