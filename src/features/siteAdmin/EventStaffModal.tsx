import React, { useMemo, useState } from 'react';
import { Users, UserPlus } from 'lucide-react';
import { ModalDialog } from '@/components/ui/ModalDialog';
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

export const EventStaffModal: React.FC<EventStaffModalProps> = ({
  event,
  staffMembers,
  users,
  canManage,
  onClose,
}) => {
  const addToast = useUIStore((s) => s.addToast);
  const upsertUser = useUsersStore((s) => s.upsertUser);

  const [assignExistingUid, setAssignExistingUid] = useState('');
  const [assignRole, setAssignRole] = useState<'event_admin' | 'event_mod'>('event_admin');
  const [preRegStaffDiscordId, setPreRegStaffDiscordId] = useState('');
  const [preRegStaffRole, setPreRegStaffRole] = useState<'event_admin' | 'event_mod'>('event_admin');
  const [isUpdatingStaff, setIsUpdatingStaff] = useState(false);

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

  const handleAssignExistingStaff = async () => {
    if (!event || !assignExistingUid || !canManage) return;
    const targetUser = users.find((u) => u.uid === assignExistingUid);
    if (!targetUser) return;

    setIsUpdatingStaff(true);
    try {
      const { member } = await assignEventStaff({
        eventId: event.id,
        user: targetUser,
        role: assignRole,
      });
      setAssignExistingUid('');
      addToast({
        type: 'success',
        title: 'Staff Assigned',
        message: `${member.displayName} is now ${assignRole === 'event_admin' ? 'Event Admin' : 'Event Mod'} on "${event.title}".`,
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
    if (!event || !canManage) return;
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
      const { user } = await assignEventStaff({
        eventId: event.id,
        discordId: cleanId,
        role: preRegStaffRole,
      });
      upsertUser(user);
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
    if (!event || !canManage) return;
    const user = users.find((u) => u.uid === member.uid);
    if (!user) return;
    setIsUpdatingStaff(true);
    try {
      await assignEventStaff({
        eventId: event.id,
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
    if (!event || !canManage) return;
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

        <div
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
          <strong style={{ fontSize: '0.86rem' }}>Assign Existing User</strong>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <select
              className="input"
              style={{ flex: '1 1 200px' }}
              disabled={!canManage || isUpdatingStaff}
              value={assignExistingUid}
              onChange={(e) => setAssignExistingUid(e.target.value)}
            >
              <option value="">Select user...</option>
              {users.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.displayName} ({u.discordId})
                </option>
              ))}
            </select>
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
              type="button"
              className="btn btn-primary"
              disabled={!canManage || isUpdatingStaff || !assignExistingUid}
              onClick={() => void handleAssignExistingStaff()}
            >
              Assign
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => void handlePreRegisterStaff(e)}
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
          <strong style={{ fontSize: '0.86rem' }}>Pre-Register Staff by Discord ID</strong>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <input
              type="text"
              className="input"
              style={{ flex: '1 1 200px' }}
              disabled={!canManage || isUpdatingStaff}
              placeholder="17–20 digit Discord snowflake"
              value={preRegStaffDiscordId}
              onChange={(e) => setPreRegStaffDiscordId(e.target.value)}
            />
            <select
              className="input"
              style={{ width: 'auto' }}
              disabled={!canManage || isUpdatingStaff}
              value={preRegStaffRole}
              onChange={(e) => setPreRegStaffRole(e.target.value as 'event_admin' | 'event_mod')}
            >
              <option value="event_admin">Event Admin</option>
              <option value="event_mod">Event Mod</option>
            </select>
            <button type="submit" className="btn btn-secondary" disabled={!canManage || isUpdatingStaff}>
              <UserPlus size={14} />
              <span>Add</span>
            </button>
          </div>
        </form>
      </div>
    </ModalDialog>
  );
};
