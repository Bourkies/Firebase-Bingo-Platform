import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Search,
  UserPlus,
  Users,
} from 'lucide-react';
import { ModalDialog } from '@/components/ui/ModalDialog';
import {
  classifyEventStaffAddInput,
  filterAssignableStaffUsers,
  getDiscordIdentityDisplay,
} from '@/domain/roster';
import { assignEventStaff, removeEventStaff } from '@/services/firestore/eventLifecycle';
import { useUIStore } from '@/stores/uiStore';
import { useUsersStore } from '@/stores/usersStore';
import {
  isValidDiscordSnowflake,
  type EventMember,
  type EventMeta,
  type EventRole,
  type UserProfile,
} from '@/types';

interface EventStaffModalProps {
  event: EventMeta | null;
  staffMembers: EventMember[];
  users: UserProfile[];
  canManage: boolean;
  onClose: () => void;
}

function formatStaffRoleLabel(role: EventRole): string {
  if (role === 'event_admin') return 'Event Admin';
  if (role === 'event_mod') return 'Event Mod';
  return 'Player';
}

export const EventStaffModal: React.FC<EventStaffModalProps> = ({
  event,
  staffMembers,
  users,
  canManage,
  onClose,
}) => {
  const addToast = useUIStore((s) => s.addToast);
  const upsertUser = useUsersStore((s) => s.upsertUser);

  const [staffInput, setStaffInput] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [assignRole, setAssignRole] = useState<'event_admin' | 'event_mod'>('event_admin');
  const [isUpdatingStaff, setIsUpdatingStaff] = useState(false);

  useEffect(() => {
    setStaffInput('');
    setIsDropdownOpen(false);
    setAssignRole('event_admin');
  }, [event?.id]);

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

  const staffByUid = useMemo(() => {
    const map = new Map<string, EventMember>();
    for (const m of assignedStaffList) {
      map.set(m.uid, m);
    }
    return map;
  }, [assignedStaffList]);

  const usersByDiscordId = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of users) {
      if (!u.isLegacyAccount) {
        map.set(u.discordId, u);
      }
    }
    return map;
  }, [users]);

  const classification = useMemo(
    () =>
      classifyEventStaffAddInput({
        rawInput: staffInput,
        usersByDiscordId,
        staffByUid,
      }),
    [staffInput, usersByDiscordId, staffByUid]
  );

  const suggestions = useMemo(
    () =>
      filterAssignableStaffUsers({
        users,
        eventMembers: staffMembers,
        query: staffInput,
        limit: 12,
      }),
    [users, staffMembers, staffInput]
  );

  const handleAssignStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event || !canManage || isUpdatingStaff) return;

    const cleanId = staffInput.trim();
    if (!isValidDiscordSnowflake(cleanId)) {
      addToast({
        type: 'error',
        title: 'Invalid Discord ID',
        message: 'Select a matching user or enter a valid 17–20 digit Discord snowflake.',
      });
      return;
    }
    if (classification.kind === 'already_staff') {
      addToast({
        type: 'warning',
        title: 'Already Assigned',
        message: 'This user is already event staff — change their role in the list above.',
      });
      return;
    }

    setIsUpdatingStaff(true);
    try {
      const matchedUser = classification.matchedUser;
      const { user, member } = await assignEventStaff({
        eventId: event.id,
        ...(matchedUser ? { user: matchedUser } : { discordId: cleanId }),
        role: assignRole,
      });
      upsertUser(user);
      setStaffInput('');
      setIsDropdownOpen(false);
      addToast({
        type: 'success',
        title: matchedUser ? 'Staff Assigned' : 'Staff Pre-Registered',
        message: `${member.displayName || cleanId} is now ${formatStaffRoleLabel(assignRole)} on "${event.title}".`,
      });
    } catch (err) {
      addToast({
        type: 'error',
        title: 'Assign Failed',
        message: err instanceof Error ? err.message : 'Unable to assign staff role.',
      });
    } finally {
      setIsUpdatingStaff(false);
    }
  };

  const handleChangeStaffRole = async (member: EventMember, role: EventRole) => {
    if (!event || !canManage || isUpdatingStaff) return;
    const cachedUser = users.find((u) => u.uid === member.uid);
    setIsUpdatingStaff(true);
    try {
      const { user: resolvedUser } = await assignEventStaff({
        eventId: event.id,
        ...(cachedUser
          ? { user: cachedUser }
          : { uid: member.uid, fallbackMember: member }),
        role,
      });
      upsertUser(resolvedUser);
      addToast({
        type: 'success',
        title: 'Role Updated',
        message: `${member.displayName || member.discordId} → ${formatStaffRoleLabel(role)}.`,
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
    if (!event || !canManage || isUpdatingStaff) return;
    setIsUpdatingStaff(true);
    try {
      const outcome = await removeEventStaff(event.id, member.uid);
      if (outcome !== 'not_found') {
        addToast({
          type: 'info',
          title: 'Staff Role Removed',
          message:
            outcome === 'demoted'
              ? `${member.displayName || member.discordId} demoted to Player.`
              : `${member.displayName || member.discordId} removed from event staff.`,
        });
      }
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

  const matchedDiscordInfo = classification.matchedUser
    ? getDiscordIdentityDisplay(classification.matchedUser)
    : null;

  const showSuggestionsDropdown =
    isDropdownOpen &&
    canManage &&
    classification.kind !== 'already_staff' &&
    classification.kind !== 'existing_linked' &&
    classification.kind !== 'existing_prejoin' &&
    suggestions.length > 0;

  return (
    <ModalDialog
      isOpen={Boolean(event)}
      onClose={onClose}
      maxWidth="620px"
      title={
        <>
          <Users size={20} color="var(--accent-primary)" />
          <span>Manage Staff — {event?.title}</span>
        </>
      }
      subtitle="Assign or remove Event Admins and Event Mods for this event."
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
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
                      disabled={!canManage || isUpdatingStaff}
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
                      disabled={!canManage || isUpdatingStaff}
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

        <form
          onSubmit={(e) => void handleAssignStaff(e)}
          style={{
            padding: '0.85rem',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface-elevated)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem',
          }}
        >
          <strong style={{ fontSize: '0.86rem' }}>Assign / Pre-Register Event Staff</strong>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'stretch' }}>
            <div style={{ position: 'relative', flex: '1 1 240px', minWidth: 0 }}>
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
                aria-expanded={showSuggestionsDropdown}
                aria-label="Search user or enter Discord ID"
                className="input"
                autoComplete="off"
                style={{ paddingLeft: '32px' }}
                disabled={!canManage || isUpdatingStaff}
                placeholder="Search name/@handle or paste 17–20 digit ID..."
                value={staffInput}
                onFocus={() => setIsDropdownOpen(true)}
                onBlur={() => setIsDropdownOpen(false)}
                onChange={(e) => {
                  setStaffInput(e.target.value);
                  setIsDropdownOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setIsDropdownOpen(false);
                  }
                }}
              />

              {showSuggestionsDropdown && (
                <div
                  role="listbox"
                  aria-label="Assignable staff candidates"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 4px)',
                    left: 0,
                    right: 0,
                    zIndex: 50,
                    maxHeight: '240px',
                    overflowY: 'auto',
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 'var(--radius-sm)',
                    boxShadow: 'var(--shadow-lg)',
                  }}
                >
                  {suggestions.map((opt) => (
                    <button
                      key={opt.user.uid}
                      type="button"
                      role="option"
                      aria-selected={false}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setStaffInput(opt.user.discordId);
                        setIsDropdownOpen(false);
                      }}
                      style={{
                        width: '100%',
                        padding: '7px 10px',
                        background: 'transparent',
                        border: 'none',
                        borderBottom: '1px solid var(--border-subtle)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                        {opt.user.avatarUrl ? (
                          <img
                            src={opt.user.avatarUrl}
                            alt=""
                            style={{ width: '22px', height: '22px', borderRadius: '50%', flexShrink: 0 }}
                          />
                        ) : null}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.83rem', fontWeight: 600, display: 'flex', gap: '5px', alignItems: 'baseline', flexWrap: 'wrap' }}>
                            <span>{opt.primaryLabel}</span>
                            {opt.secondaryHandle && (
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                                @{opt.secondaryHandle}
                              </span>
                            )}
                          </div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                            {opt.user.discordId}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '4px', flexShrink: 0 }}>
                        {opt.hasTeam && (
                          <span className="badge badge-partially-complete" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
                            On team
                          </span>
                        )}
                        {!opt.hasTeam && opt.isInEvent && (
                          <span className="badge badge-unlocked" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
                            In event
                          </span>
                        )}
                        {opt.isPreJoin && (
                          <span className="badge badge-locked" style={{ fontSize: '0.62rem', padding: '1px 6px' }}>
                            Pre-Join
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <select
              className="input"
              style={{ width: 'auto' }}
              disabled={!canManage || isUpdatingStaff}
              value={assignRole}
              onChange={(e) => setAssignRole(e.target.value as 'event_admin' | 'event_mod')}
            >
              <option value="event_admin">Event Admin</option>
              <option value="event_mod">Event Mod</option>
            </select>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!canManage || isUpdatingStaff || classification.kind === 'already_staff'}
            >
              <UserPlus size={14} />
              <span>{isUpdatingStaff ? 'Saving...' : 'Assign'}</span>
            </button>
          </div>

          {classification.kind !== 'empty' && (
            <div
              style={{
                fontSize: '0.76rem',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                color:
                  classification.kind === 'already_staff'
                    ? '#fbbf24'
                    : classification.kind === 'existing_linked'
                      ? '#34d399'
                      : 'var(--text-muted)',
              }}
            >
              {classification.kind === 'already_staff' && (
                <>
                  <AlertTriangle size={13} />
                  <span>
                    Already assigned as{' '}
                    <strong>{formatStaffRoleLabel(classification.existingRole ?? 'event_mod')}</strong>{' '}
                    — edit their role in the list above.
                  </span>
                </>
              )}
              {classification.kind === 'existing_linked' && (
                <>
                  <CheckCircle2 size={13} />
                  <span>
                    Discord Linked —{' '}
                    <strong>{matchedDiscordInfo?.primaryName || classification.discordId}</strong>
                    {matchedDiscordInfo?.showHandle ? ` (@${matchedDiscordInfo.showHandle})` : ''}
                    {' '}ready to assign.
                  </span>
                </>
              )}
              {classification.kind === 'existing_prejoin' && (
                <>
                  <Info size={13} />
                  <span>Existing Pre-Join Discord ID — ready to assign as staff.</span>
                </>
              )}
              {classification.kind === 'new_prejoin' && (
                <>
                  <Info size={13} />
                  <span>New Pre-Join Discord ID — will be created and assigned as staff.</span>
                </>
              )}
              {classification.kind === 'search_only' && (
                <>
                  <Info size={13} />
                  <span>Select a matching user from the list or paste a 17–20 digit Discord snowflake.</span>
                </>
              )}
            </div>
          )}
        </form>
      </div>
    </ModalDialog>
  );
};
